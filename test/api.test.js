// API 테스트. PGlite(WASM으로 돌아가는 실제 PostgreSQL)에 db/001_init.sql을 적용합니다.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { applySchema } from './fixtures.js'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { createApp, CONSENT_VERSIONS } from '../server/src/app.js'
import { pgliteDb } from '../server/src/db.js'

const ORIGIN = 'https://haru.test'
const CODE = 'invite-code-1234'
const PW = 'correct horse 42'
const config = { origin: ORIGIN, signupCode: CODE }
let pg, db, app, ipN = 0

before(async () => {
  pg = new PGlite({ extensions: { pgcrypto } })
  await applySchema(pg)
  db = pgliteDb(pg)
  app = createApp({ db, config })
})

/** 요청마다 다른 IP로 보냅니다(IP 한도 테스트는 ip를 고정). */
const req = (path, { method = 'GET', cookie, body, origin = method === 'GET' ? null : ORIGIN, ip = '10.0.0.' + (++ipN % 250) } = {}) => app(new Request(ORIGIN + '/api/v1' + path, {
  method, headers: { 'CF-Connecting-IP': ip, ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
}))
const cookieOf = (res, name = '__Host-haru_session') => res.headers.getSetCookie().find(c => c.startsWith(name + '='))?.split(';')[0]
const ALL = { health: true, overseas: true }

async function signupAs(username, extra = {}) {
  const res = await req('/auth/signup', { method: 'POST', body: { username, password: PW, code: CODE, consents: ALL, ...extra } })
  return { res, cookie: cookieOf(res) }
}
const NAMES = { me: 'me_01' }
async function login(who, password = PW) {
  const res = await req('/auth/login', { method: 'POST', body: { username: NAMES[who] || who, password } })
  return { res, cookie: cookieOf(res) }
}
let n = 0
const op = (key, changes, baseRevision = 0, kind = 'day') => ({ operationId: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, kind, key, baseRevision, changes })
const pushOps = async (cookie, operations) => (await (await req('/sync/push', { method: 'POST', cookie, body: { operations } })).json()).results

test('가입: 초대 코드·동의·아이디·비밀번호를 확인하고, 비밀번호는 bcrypt 해시로만 저장', async () => {
  assert.equal((await signupAs('me_01', { code: 'wrong-code-0000' })).res.status, 403)
  assert.equal((await signupAs('me_01', { consents: { health: true } })).res.status, 400)
  assert.equal((await signupAs('Me 01')).res.status, 400, '아이디 규칙')
  assert.equal((await signupAs('me_01', { password: 'short' })).res.status, 400)
  assert.equal((await signupAs('me_01', { password: 'me_01-is-long-pw' })).res.status, 400, '비밀번호에 아이디')
  assert.equal((await pg.query('select count(*)::int n from app_users')).rows[0].n, 0)
  const { res, cookie } = await signupAs('ME_01')
  assert.equal(res.status, 200)
  const me = await res.json()
  assert.equal(me.username, 'me_01', '소문자로 저장')
  assert.equal(me.consents.health.version, me.consentVersion)
  assert.match(res.headers.getSetCookie()[0], /^__Host-haru_session=.+; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000$/)
  const [u] = (await pg.query("select password_hash from app_users where username = 'me_01'")).rows
  assert.match(u.password_hash, /^\$2a\$10\$/)
  assert.ok(!u.password_hash.includes(PW))
  assert.equal((await pg.query('select count(*)::int n from sessions where token_hash = $1', [cookie.split('=')[1]])).rows[0].n, 0, '토큰 원문은 저장 안 함')
  assert.equal((await signupAs('me_01')).res.status, 409, '같은 아이디')
})

test('초대 코드가 설정되지 않으면 가입을 막음', async () => {
  const closed = createApp({ db, config: { origin: ORIGIN, signupCode: 'short' } })
  const res = await closed(new Request(ORIGIN + '/api/v1/auth/signup', { method: 'POST', headers: { Origin: ORIGIN }, body: JSON.stringify({ username: 'x_123', password: PW, code: 'short', consents: ALL }) }))
  assert.equal(res.status, 503)
})

test('로그인: 맞으면 세션, 틀리면 같은 오류, 쿠키 없으면 401', async () => {
  assert.equal((await req('/me')).status, 401)
  const ok = await login('me')
  assert.equal(ok.res.status, 200)
  assert.equal((await (await req('/me', { cookie: ok.cookie })).json()).username, 'me_01')
  assert.equal((await req('/me', { cookie: ok.cookie })).headers.get('Cache-Control'), 'private, no-store')
  const wrong = await login('me', 'wrong password!')
  const nobody = await login('nobody_1')
  assert.equal(wrong.res.status, 401)
  assert.deepEqual(await wrong.res.json(), await nobody.res.json(), '없는 아이디와 틀린 비밀번호를 구분하지 않음')
  assert.equal(wrong.cookie, undefined)
})

test('시도 한도: 같은 아이디 5번, 같은 IP 10번. 성공하면 아이디 횟수 초기화', async () => {
  await signupAs('lock_me')
  for (let i = 0; i < 5; i++) assert.equal((await login('lock_me', 'bad password ' + i)).res.status, 401)
  assert.equal((await login('lock_me')).res.status, 429, '맞는 비밀번호도 잠시 막힘')
  await pg.query("delete from auth_throttle where key = 'login:lock_me'")
  assert.equal((await login('lock_me')).res.status, 200)
  const statuses = []
  for (let i = 0; i < 11; i++) statuses.push((await req('/auth/login', { method: 'POST', ip: '192.0.2.9', body: { username: 'nobody_' + i, password: 'x' } })).status)
  assert.deepEqual(statuses.slice(9), [401, 429])
  assert.equal((await req('/auth/signup', { method: 'POST', ip: '192.0.2.9', body: { username: 'new_user', password: PW, code: CODE, consents: ALL } })).status, 429, '가입도 같은 IP 한도')
})

test('바꾸는 요청은 이 앱 주소에서만', async () => {
  const { cookie } = await login('me')
  assert.equal((await req('/consents', { method: 'PUT', cookie, body: { kind: 'health', granted: true }, origin: 'https://evil.test' })).status, 403)
  assert.equal((await req('/auth/logout', { method: 'POST', cookie, origin: null })).status, 403)
  assert.equal((await req('/auth/login', { method: 'POST', body: { username: 'me_01', password: PW }, origin: 'https://evil.test' })).status, 403)
})

test('동의가 없으면 동기화하지 않음', async () => {
  const { cookie } = await login('me')
  await req('/consents', { method: 'PUT', cookie, body: { kind: 'overseas', granted: false } })
  assert.equal((await req('/sync/push', { method: 'POST', cookie, body: { operations: [op('2027-01-01', { kg: '70' })] } })).status, 403, '국외 보관 동의도 필요')
  await req('/consents', { method: 'PUT', cookie, body: { kind: 'overseas', granted: true } })
  assert.equal((await pushOps(cookie, [op('2027-01-01', { kg: '70' })]))[0].status, 'applied')
  await req('/consents', { method: 'PUT', cookie, body: { kind: 'health', granted: false } })
  assert.equal((await req('/sync/push', { method: 'POST', cookie, body: { operations: [op('2027-01-01', { kg: '71' })] } })).status, 403, '철회하면 멈춤')
  await req('/consents', { method: 'PUT', cookie, body: { kind: 'health', granted: true } })
})

test('보관 위치별 동의 버전: 로그인 전에도 위치를 알리고, 문구 버전이 바뀌면 다시 동의해야 동기화', async () => {
  const anon = await req('/me')
  assert.equal(anon.status, 401)
  assert.deepEqual(await anon.json(), { error: { code: 'LOGIN_REQUIRED', message: '로그인이 필요해요.' }, location: 'neon' }, '위치를 정하지 않으면 예전(Neon) 문구')
  const { cookie } = await login('me')
  const neonMe = await (await req('/me', { cookie })).json()
  assert.equal(neonMe.location, 'neon')
  assert.equal(neonMe.consentVersion, CONSENT_VERSIONS.neon)
  // 같은 DB를 VM(local) 서버로 열면 문구 버전이 달라 다시 동의해야 함
  const vm = createApp({ db, config: { ...config, location: 'local' } })
  const vreq = (path, o = {}) => vm(new Request(ORIGIN + '/api/v1' + path, { method: o.method || 'GET', headers: { 'CF-Connecting-IP': '10.1.1.1', Cookie: cookie, ...(o.body ? { 'Content-Type': 'application/json', Origin: ORIGIN } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }))
  const vmMe = await (await vreq('/me')).json()
  assert.equal(vmMe.location, 'local')
  assert.equal(vmMe.consentVersion, CONSENT_VERSIONS.local)
  assert.notEqual(vmMe.consents.health.version, vmMe.consentVersion)
  assert.equal((await vreq('/sync/push', { method: 'POST', body: { operations: [op('2027-01-02', { kg: '70' })] } })).status, 403, '예전 버전 동의로는 동기화 안 함')
  for (const kind of ['health', 'overseas']) await vreq('/consents', { method: 'PUT', body: { kind, granted: true } })
  assert.equal((await (await vreq('/sync/push', { method: 'POST', body: { operations: [op('2027-01-02', { kg: '70' })] } })).json()).results[0].status, 'applied')
  // 다른 테스트를 위해 Neon 버전 동의로 되돌림
  for (const kind of ['health', 'overseas']) await req('/consents', { method: 'PUT', cookie, body: { kind, granted: true } })
})

test('필드 단위 병합, 같은 필드는 충돌, 같은 작업은 한 번만', async () => {
  const a = (await login('me')).cookie, b = (await login('me')).cookie
  const [r1] = await pushOps(a, [op('2027-01-10', { kg: '80' })])
  assert.deepEqual([r1.status, r1.revision], ['applied', 1])
  // 다른 기기가 같은 날 다른 필드를 base 0으로 바꿈 → 합쳐짐
  const [r2] = await pushOps(b, [op('2027-01-10', { sleep: '7' })])
  assert.deepEqual([r2.status, r2.revision], ['applied', 2])
  // 같은 필드를 다른 값으로 → 충돌, 서버 값을 돌려줌. 다른 필드는 적용
  const [r3] = await pushOps(b, [op('2027-01-10', { kg: '81', mood: '4' })])
  assert.equal(r3.status, 'conflict')
  assert.deepEqual(r3.conflicts, { kg: '80' })
  assert.equal(r3.revision, 3)
  // 같은 값이면 충돌이 아님
  assert.equal((await pushOps(b, [op('2027-01-10', { kg: '80' })]))[0].status, 'applied')
  // 최신 revision을 알고 고른 값은 적용
  assert.equal((await pushOps(b, [op('2027-01-10', { kg: '81' }, 3)]))[0].status, 'applied')
  // 같은 작업 ID는 한 번만
  const same = op('2027-01-10', { pain: '무릎' }, 4)
  const [d1] = await pushOps(a, [same]), [d2] = await pushOps(a, [same])
  assert.equal(d1.status, 'applied')
  assert.equal(d2.status, 'duplicate')
  assert.equal(d2.revision, d1.revision)
  const rec = (await (await req('/sync/changes', { cookie: a })).json()).records.find(r => r.key === '2027-01-10')
  assert.deepEqual(rec.fields, { kg: '81', sleep: '7', mood: '4', pain: '무릎' })
  // null은 필드를 지움
  await pushOps(a, [op('2027-01-10', { pain: null }, rec.revision)])
  const after = (await (await req('/sync/changes', { cookie: a })).json()).records.find(r => r.key === '2027-01-10')
  assert.equal('pain' in after.fields, false)
})

test('잘못된 작업은 그 작업만 거부', async () => {
  const { cookie } = await login('me')
  const res = await pushOps(cookie, [op('2027-01-11', { kg: { x: 1 } }), op('2027-01-11', { __proto__x: '1', ['__proto__']: '1' }), op('../x', { kg: '1' }), op('2027-01-11', { kg: '70' }),
    op('meta', { targets: [{ at: '2027-01-01', kcal: 2000 }] }, 0, 'meta'), op('plans', { list: [{ bad: true }] }, 0, 'plans'), op('2027-01-11', { foods: [{ name: '사과', kcal: 95 }] })])
  assert.deepEqual(res.map(r => r.status), ['rejected', 'rejected', 'rejected', 'applied', 'applied', 'rejected', 'applied'])
  assert.equal((await req('/sync/push', { method: 'POST', cookie, body: { operations: Array.from({ length: 101 }, () => op('2027-01-12', { kg: '1' })) } })).status, 400)
})

test('변경 내려받기는 cursor 뒤의 것만', async () => {
  const { cookie } = await login('me')
  const first = await (await req('/sync/changes', { cookie })).json()
  assert.ok(first.records.length > 0)
  const again = await (await req(`/sync/changes?cursor=${first.cursor}`, { cookie })).json()
  assert.equal(again.records.length, 0)
  await pushOps(cookie, [op('2027-01-20', { kg: '79' })])
  const next = await (await req(`/sync/changes?cursor=${first.cursor}`, { cookie })).json()
  assert.deepEqual(next.records.map(r => r.key), ['2027-01-20'])
})

test('다른 계정의 기록은 읽거나 바꿀 수 없음', async () => {
  const me = (await login('me')).cookie, fam = (await signupAs('fam_1')).cookie
  assert.equal((await (await req('/sync/changes', { cookie: fam })).json()).records.length, 0, '남의 기록이 안 보임')
  // 같은 날짜를 보내도 내 기록에만 쓰임
  await pushOps(fam, [op('2027-01-10', { kg: '55' })])
  const mine = (await (await req('/sync/changes', { cookie: me })).json()).records.find(r => r.key === '2027-01-10')
  assert.equal(mine.fields.kg, '81')
  const theirs = (await (await req('/export', { cookie: fam })).json()).records
  assert.deepEqual(theirs.map(r => [r.key, r.fields.kg]), [['2027-01-10', '55']])
  // 남의 작업 ID를 다시 보내도 남의 결과를 받지 않음
  const [mineOp] = (await pg.query("select operation_id from sync_ops so join app_users u on u.id = so.user_id where u.username = 'me_01' limit 1")).rows
  const [r] = await pushOps(fam, [{ operationId: mineOp.operation_id, kind: 'day', key: '2027-02-01', baseRevision: 0, changes: { kg: '1' } }])
  assert.equal(r.status, 'applied')
})

test('RLS: API 역할은 사용자 설정 없이 아무 행도 못 보고, 남의 행을 쓸 수 없음', async () => {
  const [me] = (await pg.query("select id from app_users where username = 'me_01'")).rows
  const [fam] = (await pg.query("select id from app_users where username = 'fam_1'")).rows
  assert.equal((await db.tx(null, q => q('SET LOCAL ROLE haru_api').then(() => q('select * from records')))).length, 0)
  await assert.rejects(db.tx(fam.id, q => q("insert into records (user_id, kind, key) values ($1, 'day', '2027-03-01')", [me.id])), /row-level security/)
  assert.equal((await db.tx(fam.id, q => q('update records set fields = $2 where user_id = $1 returning key', [me.id, '{}']))).length, 0)
  assert.equal((await db.tx(fam.id, q => q('delete from records where user_id = $1 returning key', [me.id]))).length, 0)
  await assert.rejects(db.tx(fam.id, q => q('select * from sessions')), /permission denied/)
  await assert.rejects(db.tx(fam.id, q => q('select password_hash from app_users')), /permission denied/)
  await assert.rejects(db.tx(fam.id, q => q('select * from auth_throttle')), /permission denied/)
})

test('로그아웃하면 서버에서도 세션을 지움', async () => {
  const { cookie } = await login('me')
  assert.equal((await req('/auth/logout', { method: 'POST', cookie })).status, 200)
  assert.equal((await req('/me', { cookie })).status, 401)
})

test('비밀번호 변경: 지금 비밀번호 확인, 다른 세션은 끝남', async () => {
  await signupAs('pw_user')
  const a = (await login('pw_user')).cookie, b = (await login('pw_user')).cookie
  assert.equal((await req('/auth/password', { method: 'PUT', cookie: a, body: { current: 'wrong one!!', next: 'brand new pass 9' } })).status, 403)
  assert.equal((await req('/auth/password', { method: 'PUT', cookie: a, body: { current: PW, next: 'short' } })).status, 400)
  assert.equal((await req('/auth/password', { method: 'PUT', cookie: a, body: { current: PW, next: 'brand new pass 9' } })).status, 200)
  assert.equal((await req('/me', { cookie: a })).status, 200, '바꾼 기기는 유지')
  assert.equal((await req('/me', { cookie: b })).status, 401, '다른 기기는 로그아웃')
  assert.equal((await login('pw_user')).res.status, 401)
  assert.equal((await login('pw_user', 'brand new pass 9')).res.status, 200)
})

test('계정 삭제는 비밀번호 확인 뒤에만, 지우면 기록과 세션이 모두 사라짐', async () => {
  const { cookie } = await login('fam_1')
  assert.equal((await req('/me', { method: 'DELETE', cookie, body: { password: 'wrong password' } })).status, 403)
  assert.equal((await req('/me', { method: 'DELETE', cookie, body: { password: PW } })).status, 200)
  assert.equal((await req('/me', { cookie })).status, 401)
  const left = (await pg.query("select (select count(*) from app_users where username = 'fam_1')::int u, (select count(*) from records r where not exists (select 1 from app_users a where a.id = r.user_id))::int r")).rows[0]
  assert.deepEqual(left, { u: 0, r: 0 })
  assert.equal((await login('fam_1')).res.status, 401)
  assert.ok((await (await req('/sync/changes', { cookie: (await login('me')).cookie })).json()).records.length > 0, '다른 계정 기록은 그대로')
})
