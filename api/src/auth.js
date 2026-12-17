// Google 로그인(OAuth 2.0 인증 코드 + PKCE)과 세션. 결정 D2·D4 (security.md 3절)
// - 비밀번호를 보관하지 않습니다. 허용한 이메일만 가입·로그인할 수 있습니다.
// - 세션 토큰은 HttpOnly·Secure·SameSite=Lax 쿠키에만 두고, DB에는 SHA-256 해시만 저장합니다.

export const SESSION_COOKIE = '__Host-haru_session'
export const OAUTH_COOKIE = '__Host-haru_oauth'
export const SESSION_DAYS = 30
/** 계정 삭제처럼 민감한 작업은 로그인한 지 이 시간 안에만 허용합니다. */
export const RECENT_MS = 10 * 60 * 1000

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token'

const enc = new TextEncoder()
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
const fromB64url = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0))
export const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)))
export const sha256 = async s => b64url(await crypto.subtle.digest('SHA-256', enc.encode(s)))

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)))
}

/** 길이가 같을 때 시간 차이 없이 비교 */
function same(a, b) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

export async function sign(secret, value) { return value + '.' + await hmac(secret, value) }
export async function unsign(secret, signed) {
  const i = signed?.lastIndexOf('.') ?? -1
  if (i < 1) return null
  const value = signed.slice(0, i)
  return same(signed.slice(i + 1), await hmac(secret, value)) ? value : null
}

export function cookies(req) {
  const out = {}
  for (const part of (req.headers.get('Cookie') || '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim()
  }
  return out
}

export const setCookie = (name, value, maxAge) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`

/** 로그인 시작: state와 PKCE 검증값을 서명한 짧은 쿠키에 두고 Google로 보냅니다. */
export async function startLogin(config) {
  const state = randomToken(16), verifier = randomToken(32)
  const challenge = b64url(await crypto.subtle.digest('SHA-256', enc.encode(verifier)))
  const url = new URL(GOOGLE_AUTH)
  url.search = new URLSearchParams({
    client_id: config.googleClientId, redirect_uri: config.origin + '/api/v1/auth/google/callback', response_type: 'code',
    scope: 'openid email', state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account',
  })
  return { url: url.toString(), cookie: setCookie(OAUTH_COOKIE, await sign(config.authSecret, state + '.' + verifier), 600) }
}

/**
 * 로그인 완료: 코드를 토큰으로 바꾸고 ID 토큰의 내용을 확인합니다.
 * ID 토큰은 Google 토큰 주소에서 TLS로 직접 받았으므로 서명 대신 발급자·대상·만료를 확인합니다(OpenID Connect Core 3.1.3.7).
 * 결과 { sub, email } 또는 { error }
 */
export async function finishLogin(config, req, fetchImpl = fetch, now = Date.now()) {
  const url = new URL(req.url)
  const saved = await unsign(config.authSecret, cookies(req)[OAUTH_COOKIE])
  const [state, verifier] = saved?.split('.') || []
  if (!state || !same(state, url.searchParams.get('state') || '')) return { error: 'state' }
  const code = url.searchParams.get('code')
  if (!code) return { error: 'denied' }
  const res = await fetchImpl(GOOGLE_TOKEN, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: config.googleClientId, client_secret: config.googleClientSecret, redirect_uri: config.origin + '/api/v1/auth/google/callback', grant_type: 'authorization_code', code_verifier: verifier }),
  })
  if (!res.ok) return { error: 'token' }
  const { id_token: idToken } = await res.json()
  let claims
  try { claims = JSON.parse(new TextDecoder().decode(fromB64url(idToken.split('.')[1]))) } catch { return { error: 'token' } }
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) || claims.aud !== config.googleClientId || !(claims.exp * 1000 > now)) return { error: 'token' }
  const email = String(claims.email || '').toLowerCase()
  if (!claims.email_verified || !config.allowedEmails.includes(email)) return { error: 'not-allowed' }
  return { sub: String(claims.sub), email }
}

/** 사용자를 만들거나 찾고 새 세션을 만듭니다. 쿠키에 넣을 토큰을 돌려줍니다. */
export async function createSession(db, { sub, email }, now = Date.now()) {
  const token = randomToken(32), hash = await sha256(token)
  await db.tx(null, async q => {
    const [user] = await q(`INSERT INTO app_users (google_sub, email) VALUES ($1, $2)
      ON CONFLICT (google_sub) DO UPDATE SET email = EXCLUDED.email RETURNING id`, [sub, email])
    await q('DELETE FROM sessions WHERE user_id = $1 AND expires_at < now()', [user.id])
    await q('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4)',
      [hash, user.id, new Date(now).toISOString(), new Date(now + SESSION_DAYS * 864e5).toISOString()])
  })
  return token
}

/** 쿠키의 세션을 확인합니다. 결과 { userId, email, createdAt } 또는 null */
export async function readSession(db, req) {
  const token = cookies(req)[SESSION_COOKIE]
  if (!token || token.length > 100) return null
  const hash = await sha256(token)
  const [row] = await db.tx(null, q => q(`SELECT s.user_id, u.email, s.created_at FROM sessions s JOIN app_users u ON u.id = s.user_id
    WHERE s.token_hash = $1 AND s.expires_at > now()`, [hash]))
  return row ? { userId: row.user_id, email: row.email, createdAt: new Date(row.created_at).getTime(), hash } : null
}

export async function endSession(db, hash) {
  await db.tx(null, q => q('DELETE FROM sessions WHERE token_hash = $1', [hash]))
}
