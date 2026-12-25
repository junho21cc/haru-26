// /api/v1 요청 처리. Workers와 테스트가 같은 함수를 씁니다. (api.md 1절)
// - 사용자 ID는 세션에서만 얻습니다.
// - 바꾸는 요청은 Origin이 이 앱 주소일 때만 받습니다(쿠키는 SameSite=Lax).
// - 개인 응답은 Cache-Control: private, no-store. 로그에는 본문·쿠키·아이디·비밀번호를 남기지 않습니다.
import { signup, login, checkPassword, changePassword, passwordProblem, createSession, readSession, endSession, setCookie, SESSION_COOKIE, SESSION_DAYS } from './auth.js'
import { push, changes, MAX_OPS } from './sync.js'
import { searchPublic, MAP_VERIFIED } from './foods.js'

// 동의 문구 버전. 보관 위치마다 문구가 달라 버전도 따로 둡니다(결정 D14).
//   local: 운영자 PC의 우분투 VM·로컬 PostgreSQL(국내)  neon: Neon(싱가포르)·Cloudflare(보류)
// 문구를 바꾸면 그 위치의 버전을 올립니다. 그러면 사용자는 다시 동의해야 동기화됩니다.
export const CONSENT_VERSIONS = { local: '2026-12-22', neon: '2026-12-17' }
export const locationOf = config => (config.location === 'local' ? 'local' : 'neon')
const MAX_BODY = 256 * 1024
const SIGNUP_CODE_MIN = 12

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', ...headers },
})
const fail = (status, code, message) => json({ error: { code, message } }, status)

/** 환경 변수 → 설정. 초대 코드가 없거나 짧으면 가입을 막습니다(로그인은 됨). */
export function configFrom(env) {
  const clean = v => String(v || '').trim().replace(/\/$/, '')
  return { origin: clean(env.APP_ORIGIN), extraOrigin: clean(env.APP_ORIGIN_EXTRA), signupCode: String(env.SIGNUP_CODE || ''), mfdsKey: String(env.MFDS_API_KEY || '') }
}

async function body(req) {
  const text = await req.text()
  if (text.length > MAX_BODY) return { tooLarge: true }
  try { return { value: JSON.parse(text) } } catch { return { bad: true } }
}

async function consents(db, userId) {
  const rows = await db.tx(userId, q => q('SELECT kind, version, granted_at FROM consents WHERE user_id = $1 AND revoked_at IS NULL', [userId]))
  return Object.fromEntries(rows.map(r => [r.kind, { version: r.version, at: new Date(r.granted_at).toISOString() }]))
}
const grant = (db, userId, kind, version) => db.tx(userId, q => q(`INSERT INTO consents (user_id, kind, version) VALUES ($1, $2, $3)
  ON CONFLICT (user_id, kind) DO UPDATE SET version = EXCLUDED.version, granted_at = now(), revoked_at = NULL`, [userId, kind, version]))
/** 건강정보 서버 저장과 보관 위치(overseas 칸: 이름은 예전 그대로) 동의가 지금 버전으로 모두 있어야 동기화합니다. (security.md 7절) */
const canSync = (c, version) => c.health?.version === version && c.overseas?.version === version

const SIGNUP_ERRORS = {
  limit: [429, 'TOO_MANY', '시도가 너무 많아요. 잠시 뒤 다시 해 주세요.'],
  code: [403, 'SIGNUP_CODE', '초대 코드가 맞지 않아요.'],
  username: [400, 'USERNAME_INVALID', '아이디는 영문 소문자·숫자·밑줄로 4~20자예요.'],
  taken: [409, 'USERNAME_TAKEN', '이미 쓰는 아이디예요.'],
}

const FOOD_SEARCH_PER_MIN = 20
const FOOD_ERRORS = {
  EMPTY: [400, 'VALIDATION_FAILED', '찾을 이름을 입력하세요.'],
  NOT_CONFIGURED: [503, 'PUBLIC_DB_NOT_CONFIGURED', '공공 DB 연결 설정이 아직 없어요. 내 식품에서 찾거나 직접 등록할 수 있어요.'],
  UPSTREAM: [503, 'PUBLIC_DB_UNAVAILABLE', '공공 DB에 연결할 수 없어요. 직접 등록할 수 있어요.'],
}

export function createApp({ db, config, now = () => Date.now(), fetchImpl = globalThis.fetch }) {
  const searches = new Map() // 사용자별 1분 검색 수(메모리). 공공 API 호출 한도 보호
  const origins = [config.origin, config.extraOrigin].filter(Boolean) // 정확히 같은 주소만 받음
  const location = locationOf(config), version = CONSENT_VERSIONS[location]
  const me = async (userId, username) => ({ id: userId, username, consents: await consents(db, userId), consentVersion: version, location })
  const signedIn = async (userId, username) => json(await me(userId, username), 200, { 'Set-Cookie': setCookie(SESSION_COOKIE, await createSession(db, userId, now()), SESSION_DAYS * 86400) })

  return async function handle(req) {
    const url = new URL(req.url), path = url.pathname.replace(/^\/api\/v1/, ''), method = req.method
    const ip = req.headers.get('CF-Connecting-IP') || 'local'
    try {
      if (method !== 'GET' && method !== 'HEAD' && !origins.includes(req.headers.get('Origin'))) return fail(403, 'ORIGIN', '허용하지 않은 요청이에요.')

      if (path === '/health') return json({ ok: true, signup: config.signupCode.length >= SIGNUP_CODE_MIN })

      if (path === '/auth/signup' && method === 'POST') {
        if (config.signupCode.length < SIGNUP_CODE_MIN) return fail(503, 'NOT_CONFIGURED', '가입 설정이 아직 없어요.')
        const b = (await body(req)).value || {}
        if (b.consents?.health !== true || b.consents?.overseas !== true) return fail(400, 'CONSENT_REQUIRED', '두 항목에 모두 동의해야 가입할 수 있어요.')
        const r = await signup(db, b, config.signupCode, ip)
        if (r.error === 'password') return fail(400, 'PASSWORD_INVALID', r.message)
        if (r.error) return fail(...SIGNUP_ERRORS[r.error])
        await grant(db, r.userId, 'health', version)
        await grant(db, r.userId, 'overseas', version)
        return signedIn(r.userId, r.username)
      }
      if (path === '/auth/login' && method === 'POST') {
        const r = await login(db, (await body(req)).value || {}, ip)
        if (r.error === 'limit') return fail(...SIGNUP_ERRORS.limit)
        if (r.error) return fail(401, 'LOGIN_FAILED', '아이디나 비밀번호가 맞지 않아요.')
        return signedIn(r.userId, r.username)
      }

      const session = await readSession(db, req)
      // 가입 화면이 보관 위치에 맞는 동의 문구를 보이도록 위치를 함께 알려 줍니다.
      if (!session) return json({ error: { code: 'LOGIN_REQUIRED', message: '로그인이 필요해요.' }, location }, 401)
      const { userId } = session

      if (path === '/auth/logout' && method === 'POST') {
        await endSession(db, session.hash)
        return json({ ok: true }, 200, { 'Set-Cookie': setCookie(SESSION_COOKIE, '', 0) })
      }
      if (path === '/auth/password' && method === 'PUT') {
        const b = (await body(req)).value || {}
        if (!await checkPassword(db, { userId }, b.current)) return fail(403, 'PASSWORD_WRONG', '지금 비밀번호가 맞지 않아요.')
        const problem = passwordProblem(b.next, session.username)
        if (problem) return fail(400, 'PASSWORD_INVALID', problem)
        await changePassword(db, userId, b.next, session.hash)
        return json({ ok: true })
      }
      if (path === '/me' && method === 'GET') return json(await me(userId, session.username))
      if (path === '/consents' && method === 'PUT') {
        const b = await body(req)
        if (!b.value || !['health', 'overseas'].includes(b.value.kind) || typeof b.value.granted !== 'boolean') return fail(400, 'VALIDATION_FAILED', '입력값을 확인해 주세요.')
        const { kind, granted } = b.value
        if (granted) await grant(db, userId, kind, version)
        else await db.tx(userId, q => q('UPDATE consents SET revoked_at = now() WHERE user_id = $1 AND kind = $2', [userId, kind]))
        return json({ consents: await consents(db, userId) })
      }
      if (path === '/sync/push' && method === 'POST') {
        if (!canSync(await consents(db, userId), version)) return fail(403, 'CONSENT_REQUIRED', '서버 저장 동의가 필요해요.')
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
      if (path === '/foods/search' && method === 'GET') {
        const t = now(), mine = (searches.get(userId) || []).filter(x => t - x < 60_000)
        if (mine.length >= FOOD_SEARCH_PER_MIN) return fail(429, 'TOO_MANY', '검색이 너무 많아요. 잠시 뒤 다시 해 주세요.')
        searches.set(userId, [...mine, t])
        const r = await searchPublic({ db, userId, q: url.searchParams.get('q'), key: config.mfdsKey, fetchImpl, now: t })
        if (r.error) return fail(...FOOD_ERRORS[r.error])
        return json({ items: r.items, cached: r.cached, stale: r.stale, verified: MAP_VERIFIED, source: '식품의약품안전처 식품영양성분DB' })
      }
      if (path === '/export' && method === 'GET') {
        const records = await db.tx(userId, q => q('SELECT kind, key, fields, revision, updated_at FROM records WHERE user_id = $1 AND revision > 0 ORDER BY kind, key', [userId]))
        return json({ format: 'haru-server', exportedAt: new Date(now()).toISOString(), username: session.username, consents: await consents(db, userId), records },
          200, { 'Content-Disposition': 'attachment; filename="haru-server.json"' })
      }
      if (path === '/me' && method === 'DELETE') {
        const b = (await body(req)).value || {}
        if (!await checkPassword(db, { userId }, b.password)) return fail(403, 'PASSWORD_WRONG', '비밀번호가 맞지 않아요.')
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
