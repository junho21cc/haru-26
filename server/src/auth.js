// 아이디·비밀번호 가입과 로그인, 세션 (결정 D2 변경 2026-12-17: Google 대신 아이디·비밀번호, 초대 코드로 가입 제한)
// - 비밀번호는 PostgreSQL pgcrypto의 bcrypt(cost 10)로 해시합니다. Workers 무료 요금제는 요청당 CPU 10ms라
//   Worker 안에서 느린 해시를 계산할 수 없어 DB에서 계산합니다. 원문은 어디에도 저장·기록하지 않습니다.
// - 가입은 서버 비밀 값 SIGNUP_CODE를 아는 사람만 합니다.
// - 같은 아이디로 15분에 5번, 같은 IP에서 1시간에 10번까지만 시도할 수 있습니다(auth_throttle).
// - 세션 토큰은 HttpOnly·Secure·SameSite=Lax 쿠키에만 두고, DB에는 SHA-256 해시만 저장합니다.

export const SESSION_COOKIE = '__Host-haru_session'
export const SESSION_DAYS = 30
export const PASSWORD_MIN = 10
export const PASSWORD_MAX = 72 // bcrypt는 72바이트까지만 씁니다.
export const LIMITS = { login: { max: 5, minutes: 15 }, ip: { max: 10, minutes: 60 } }
const USERNAME = /^[a-z0-9_]{4,20}$/
const COST = 10

const enc = new TextEncoder()
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
export const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)))
export const sha256 = async s => b64url(await crypto.subtle.digest('SHA-256', enc.encode(s)))

/** 길이가 같을 때 시간 차이 없이 비교 */
function same(a, b) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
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

export const normalizeName = s => String(s ?? '').trim().toLowerCase()
export const validName = s => USERNAME.test(s)
/** 비밀번호 규칙. 맞으면 null, 아니면 이유 */
export function passwordProblem(pw, username = '') {
  if (typeof pw !== 'string' || pw.length < PASSWORD_MIN) return `비밀번호는 ${PASSWORD_MIN}자 이상이어야 해요.`
  if (enc.encode(pw).length > PASSWORD_MAX) return '비밀번호가 너무 길어요.'
  if (username && pw.toLowerCase().includes(username)) return '비밀번호에 아이디를 넣지 마세요.'
  return null
}

/** 시도 횟수를 하나 늘리고 한도 안이면 true. 실패해도 남도록 따로 커밋합니다. */
async function allow(db, key, { max, minutes }) {
  const [row] = await db.tx(null, q => q(`INSERT INTO auth_throttle (key, count, window_start) VALUES ($1, 1, now())
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN auth_throttle.window_start < now() - make_interval(mins => $2) THEN 1 ELSE auth_throttle.count + 1 END,
      window_start = CASE WHEN auth_throttle.window_start < now() - make_interval(mins => $2) THEN now() ELSE auth_throttle.window_start END
    RETURNING count`, [key, minutes]))
  return row.count <= max
}
const ipKey = async ip => 'ip:' + await sha256(String(ip || 'unknown'))

/**
 * 가입. 결과 { userId, username } 또는 { error: 'limit' | 'code' | 'username' | 'password' | 'taken' }
 * 초대 코드는 해시끼리 비교해 길이와 시간으로 추측할 수 없게 합니다.
 */
export async function signup(db, { username, password, code }, signupCode, ip) {
  if (!await allow(db, await ipKey(ip), LIMITS.ip)) return { error: 'limit' }
  if (!same(await sha256(String(code ?? '')), await sha256(signupCode))) return { error: 'code' }
  const name = normalizeName(username)
  if (!validName(name)) return { error: 'username' }
  const problem = passwordProblem(password, name)
  if (problem) return { error: 'password', message: problem }
  const [row] = await db.tx(null, q => q(`INSERT INTO app_users (username, password_hash) VALUES ($1, crypt($2, gen_salt('bf', ${COST})))
    ON CONFLICT (username) DO NOTHING RETURNING id`, [name, password]))
  return row ? { userId: row.id, username: name } : { error: 'taken' }
}

/** 로그인. 결과 { userId, username } 또는 { error: 'limit' | 'wrong' } */
export async function login(db, { username, password }, ip) {
  const name = normalizeName(username)
  if (!validName(name) || typeof password !== 'string' || !password) return { error: 'wrong' }
  if (!await allow(db, await ipKey(ip), LIMITS.ip) || !await allow(db, 'login:' + name, LIMITS.login)) return { error: 'limit' }
  const userId = await checkPassword(db, { username: name }, password)
  if (!userId) return { error: 'wrong' }
  await db.tx(null, q => q('DELETE FROM auth_throttle WHERE key = $1', ['login:' + name]))
  return { userId, username: name }
}

/** 비밀번호가 맞으면 사용자 ID. 없는 아이디도 같은 시간이 걸리게 해시를 한 번 계산합니다. */
export async function checkPassword(db, { username, userId }, password) {
  if (typeof password !== 'string' || !password || enc.encode(password).length > PASSWORD_MAX) return null
  return db.tx(null, async q => {
    const [row] = await q(`SELECT id, password_hash = crypt($2, password_hash) AS ok FROM app_users WHERE ${userId ? 'id = $1::uuid' : 'username = $1'}`, [userId || username, password])
    if (!row) { await q(`SELECT crypt($1, gen_salt('bf', ${COST}))`, [password]); return null }
    return row.ok ? row.id : null
  })
}

/** 비밀번호를 바꾸고 지금 세션을 뺀 다른 세션을 모두 끝냅니다. */
export async function changePassword(db, userId, next, keepHash) {
  await db.tx(null, async q => {
    await q(`UPDATE app_users SET password_hash = crypt($2, gen_salt('bf', ${COST})) WHERE id = $1`, [userId, next])
    await q('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [userId, keepHash || ''])
  })
}

/** 새 세션을 만들고 쿠키에 넣을 토큰을 돌려줍니다. */
export async function createSession(db, userId, now = Date.now()) {
  const token = randomToken(32), hash = await sha256(token)
  await db.tx(null, async q => {
    await q('DELETE FROM sessions WHERE user_id = $1 AND expires_at < now()', [userId])
    await q('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4)',
      [hash, userId, new Date(now).toISOString(), new Date(now + SESSION_DAYS * 864e5).toISOString()])
  })
  return token
}

/** 쿠키의 세션을 확인합니다. 결과 { userId, username, hash } 또는 null */
export async function readSession(db, req) {
  const token = cookies(req)[SESSION_COOKIE]
  if (!token || token.length > 100) return null
  const hash = await sha256(token)
  const [row] = await db.tx(null, q => q(`SELECT s.user_id, u.username FROM sessions s JOIN app_users u ON u.id = s.user_id
    WHERE s.token_hash = $1 AND s.expires_at > now()`, [hash]))
  return row ? { userId: row.user_id, username: row.username, hash } : null
}

export async function endSession(db, hash) {
  await db.tx(null, q => q('DELETE FROM sessions WHERE token_hash = $1', [hash]))
}
