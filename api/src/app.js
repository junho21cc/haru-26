// /api/v1 요청 처리. Workers와 테스트가 같은 함수를 씁니다. (api.md 1절)
// - 사용자 ID는 세션에서만 얻습니다.
// - 바꾸는 요청은 Origin이 이 앱 주소일 때만 받습니다(쿠키는 SameSite=Lax).
// - 개인 응답은 Cache-Control: private, no-store. 로그에는 본문·쿠키·이메일을 남기지 않습니다.
import { startLogin, finishLogin, createSession, readSession, endSession, setCookie, SESSION_COOKIE, OAUTH_COOKIE, SESSION_DAYS, RECENT_MS } from './auth.js'
import { push, changes, MAX_OPS } from './sync.js'

export const CONSENT_VERSION = '2026-12-17'
const MAX_BODY = 256 * 1024

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', ...headers },
})
const fail = (status, code, message) => json({ error: { code, message } }, status)
const redirect = (to, cookie) => new Response(null, { status: 302, headers: { Location: to, 'Cache-Control': 'no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) } })

/** 환경 변수 → 설정. 빠진 값이 있으면 로그인을 막습니다. */
export function configFrom(env) {
  return {
    origin: String(env.APP_ORIGIN || '').replace(/\/$/, ''),
    googleClientId: env.GOOGLE_CLIENT_ID || '',
    googleClientSecret: env.GOOGLE_CLIENT_SECRET || '',
    authSecret: env.AUTH_SECRET || '',
    allowedEmails: String(env.ALLOWED_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  }
}
const ready = c => c.origin && c.googleClientId && c.googleClientSecret && c.authSecret.length >= 32 && c.allowedEmails.length

async function body(req) {
  const text = await req.text()
  if (text.length > MAX_BODY) return { tooLarge: true }
  try { return { value: JSON.parse(text) } } catch { return { bad: true } }
}

async function consents(db, userId) {
  const rows = await db.tx(userId, q => q('SELECT kind, version, granted_at FROM consents WHERE user_id = $1 AND revoked_at IS NULL', [userId]))
  return Object.fromEntries(rows.map(r => [r.kind, { version: r.version, at: new Date(r.granted_at).toISOString() }]))
}
/** 건강정보 서버 저장과 국외(싱가포르) 보관 동의가 모두 있어야 동기화합니다. (security.md 7절) */
const canSync = c => c.health?.version === CONSENT_VERSION && c.overseas?.version === CONSENT_VERSION

export function createApp({ db, config, fetchImpl = fetch, now = () => Date.now() }) {
  return async function handle(req) {
    const url = new URL(req.url), path = url.pathname.replace(/^\/api\/v1/, ''), method = req.method
    try {
      if (method !== 'GET' && method !== 'HEAD' && req.headers.get('Origin') !== config.origin) return fail(403, 'ORIGIN', '허용하지 않은 요청이에요.')

      if (path === '/health') return json({ ok: true })

      if (path === '/auth/google/start' && method === 'GET') {
        if (!ready(config)) return fail(503, 'NOT_CONFIGURED', '로그인 설정이 아직 없어요.')
        const { url: to, cookie } = await startLogin(config)
        return redirect(to, cookie)
      }
      if (path === '/auth/google/callback' && method === 'GET') {
        if (!ready(config)) return fail(503, 'NOT_CONFIGURED', '로그인 설정이 아직 없어요.')
        const r = await finishLogin(config, req, fetchImpl, now())
        const clear = setCookie(OAUTH_COOKIE, '', 0)
        if (r.error) return redirect('/?login=' + r.error + '#sync', clear)
        const token = await createSession(db, r, now())
        const res = redirect('/?login=ok#sync')
        res.headers.append('Set-Cookie', clear)
        res.headers.append('Set-Cookie', setCookie(SESSION_COOKIE, token, SESSION_DAYS * 86400))
        return res
      }

      const session = await readSession(db, req)
      if (!session) return fail(401, 'LOGIN_REQUIRED', '로그인이 필요해요.')
      const { userId } = session

      if (path === '/auth/logout' && method === 'POST') {
        await endSession(db, session.hash)
        return json({ ok: true }, 200, { 'Set-Cookie': setCookie(SESSION_COOKIE, '', 0) })
      }
      if (path === '/me' && method === 'GET') {
        return json({ email: session.email, consents: await consents(db, userId), consentVersion: CONSENT_VERSION, recentLogin: now() - session.createdAt < RECENT_MS })
      }
      if (path === '/consents' && method === 'PUT') {
        const b = await body(req)
        if (!b.value || !['health', 'overseas'].includes(b.value.kind) || typeof b.value.granted !== 'boolean') return fail(400, 'VALIDATION_FAILED', '입력값을 확인해 주세요.')
        const { kind, granted } = b.value
        await db.tx(userId, q => granted
          ? q(`INSERT INTO consents (user_id, kind, version) VALUES ($1, $2, $3)
              ON CONFLICT (user_id, kind) DO UPDATE SET version = EXCLUDED.version, granted_at = now(), revoked_at = NULL`, [userId, kind, CONSENT_VERSION])
          : q('UPDATE consents SET revoked_at = now() WHERE user_id = $1 AND kind = $2', [userId, kind]))
        return json({ consents: await consents(db, userId) })
      }
      if (path === '/sync/push' && method === 'POST') {
        if (!canSync(await consents(db, userId))) return fail(403, 'CONSENT_REQUIRED', '서버 저장 동의가 필요해요.')
        const b = await body(req)
        if (b.tooLarge) return fail(413, 'TOO_LARGE', '한 번에 보내는 양이 너무 커요.')
        const ops = b.value?.operations
        if (!Array.isArray(ops) || !ops.length || ops.length > MAX_OPS) return fail(400, 'VALIDATION_FAILED', `작업은 1~${MAX_OPS}개로 보내 주세요.`)
        return json({ results: await push(db, userId, ops) })
      }
      if (path === '/sync/changes' && method === 'GET') {
        const cursor = Number(url.searchParams.get('cursor') || 0)
        if (!Number.isSafeInteger(cursor) || cursor < 0) return fail(400, 'VALIDATION_FAILED', 'cursor를 확인해 주세요.')
        return json(await changes(db, userId, cursor))
      }
      if (path === '/export' && method === 'GET') {
        const records = await db.tx(userId, q => q('SELECT kind, key, fields, revision, updated_at FROM records WHERE user_id = $1 AND revision > 0 ORDER BY kind, key', [userId]))
        return json({ format: 'haru-server', exportedAt: new Date(now()).toISOString(), email: session.email, consents: await consents(db, userId), records },
          200, { 'Content-Disposition': 'attachment; filename="haru-server.json"' })
      }
      if (path === '/me' && method === 'DELETE') {
        if (now() - session.createdAt >= RECENT_MS) return fail(403, 'RECENT_LOGIN_REQUIRED', '다시 로그인한 뒤 삭제할 수 있어요.')
        await db.tx(null, q => q('DELETE FROM app_users WHERE id = $1', [userId]))
        return json({ ok: true }, 200, { 'Set-Cookie': setCookie(SESSION_COOKIE, '', 0) })
      }
      return fail(404, 'NOT_FOUND', '없는 주소예요.')
    } catch (e) {
      // 본문과 개인정보는 남기지 않습니다.
      console.error(JSON.stringify({ path, method, error: e?.code || e?.name || 'error' }))
      return fail(503, 'UNAVAILABLE', '잠시 뒤 다시 시도해 주세요.')
    }
  }
}
