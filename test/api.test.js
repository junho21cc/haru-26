// API 테스트. PGlite(WASM으로 돌아가는 실제 PostgreSQL)에 db/001_init.sql을 적용하고 Google 응답은 흉내 냅니다.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { createApp } from '../api/src/app.js'
import { pgliteDb } from '../api/src/db.js'
import { unsign } from '../api/src/auth.js'

const ORIGIN = 'https://haru.test'
const config = { origin: ORIGIN, googleClientId: 'cid', googleClientSecret: 'secret', authSecret: 'a'.repeat(40), allowedEmails: ['me@example.com', 'fam@example.com'] }
let pg, db, app, clock = Date.parse('2027-01-05T00:00:00Z'), claims

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const fakeGoogle = async (url, init) => {
  assert.equal(url, 'https://oauth2.googleapis.com/token')
  const p = new URLSearchParams(init.body)
  assert.ok(p.get('code_verifier'), 'PKCE 검증값을 보냄')
  return Response.json({ id_token: `x.${b64(claims)}.y` })
}

before(async () => {
  pg = new PGlite()
  await pg.exec(readFileSync(new URL('../db/001_init.sql', import.meta.url), 'utf8'))
  db = pgliteDb(pg)
  app = createApp({ db, config, fetchImpl: fakeGoogle, now: () => clock })
})

const req = (path, { method = 'GET', cookie, body, origin = method === 'GET' ? null : ORIGIN } = {}) => app(new Request(ORIGIN + '/api/v1' + path, {
  method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
}))
const cookieOf = (res, name) => res.headers.getSetCookie().find(c => c.startsWith(name + '='))?.split(';')[0]

async function login(email, sub = email) {
  const start = await req('/auth/google/start')
  const state = new URL(start.headers.get('Location')).searchParams.get('state')
  claims = { iss: 'https://accounts.google.com', aud: 'cid', exp: clock / 1000 + 600, sub, email, email_verified: true }
  const res = await req(`/auth/google/callback?code=c&state=${state}`, { cookie: cookieOf(start, '__Host-haru_oauth') })
  return { res, cookie: cookieOf(res, '__Host-haru_session') }
}
async function consentAll(cookie) {
  for (const kind of ['health', 'overseas']) await req('/consents', { method: 'PUT', cookie, body: { kind, granted: true } })
}
let n = 0
const op = (key, changes, baseRevision = 0, kind = 'day') => ({ operationId: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, kind, key, baseRevision, changes })
const pushOps = async (cookie, operations) => (await (await req('/sync/push', { method: 'POST', cookie, body: { operations } })).json()).results

test('로그인 시작: PKCE S256과 state, HttpOnly·Secure 쿠키', async () => {
  const res = await req('/auth/google/start')
  assert.equal(res.status, 302)
  const to = new URL(res.headers.get('Location'))
  assert.equal(to.origin, 'https://accounts.google.com')
  assert.equal(to.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(to.searchParams.get('redirect_uri'), ORIGIN + '/api/v1/auth/google/callback')
  const c = res.headers.getSetCookie()[0]
  assert.match(c, /^__Host-haru_oauth=.+; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=600$/)
  assert.ok(await unsign(config.authSecret, c.split(';')[0].split('=')[1]), '서명된 쿠키')
})

test('로그인 거부: state 불일치, 허용하지 않은 계정, 다른 대상의 토큰', async () => {
  const start = await req('/auth/google/start')
  let res = await req('/auth/google/callback?code=c&state=wrong', { cookie: cookieOf(start, '__Host-haru_oauth') })
  assert.match(res.headers.get('Location'), /login=state/)
  assert.equal(cookieOf(res, '__Host-haru_session'), undefined)
  const other = await login('stranger@example.com')
  assert.match(other.res.headers.get('Location'), /login=not-allowed/)
  assert.equal(other.cookie, undefined)
  const s2 = await req('/auth/google/start'), state = new URL(s2.headers.get('Location')).searchParams.get('state')
  claims = { iss: 'https://accounts.google.com', aud: 'someone-else', exp: clock / 1000 + 600, sub: 'x', email: 'me@example.com', email_verified: true }
  res = await req(`/auth/google/callback?code=c&state=${state}`, { cookie: cookieOf(s2, '__Host-haru_oauth') })
  assert.match(res.headers.get('Location'), /login=token/)
  assert.equal((await pg.query("select count(*)::int n from app_users where email = 'stranger@example.com'")).rows[0].n, 0)
})

test('세션: 쿠키가 없으면 401, 로그인하면 내 정보, 토큰은 해시로만 저장', async () => {
  assert.equal((await req('/me')).status, 401)
  const { res, cookie } = await login('me@example.com')
  assert.match(res.headers.get('Location'), /login=ok/)
  const me = await (await req('/me', { cookie })).json()
  assert.equal(me.email, 'me@example.com')
  assert.equal(me.recentLogin, true)
  const token = cookie.split('=')[1]
  assert.equal((await pg.query('select count(*)::int n from sessions where token_hash = $1', [token])).rows[0].n, 0)
  assert.equal((await req('/me', { cookie })).headers.get('Cache-Control'), 'private, no-store')
})

test('바꾸는 요청은 이 앱 주소에서만', async () => {
  const { cookie } = await login('me@example.com')
  assert.equal((await req('/consents', { method: 'PUT', cookie, body: { kind: 'health', granted: true }, origin: 'https://evil.test' })).status, 403)
  assert.equal((await req('/auth/logout', { method: 'POST', cookie, origin: null })).status, 403)
})

test('동의가 없으면 동기화하지 않음', async () => {
  const { cookie } = await login('me@example.com')
  await req('/consents', { method: 'PUT', cookie, body: { kind: 'health', granted: true } })
  assert.equal((await req('/sync/push', { method: 'POST', cookie, body: { operations: [op('2027-01-01', { kg: '70' })] } })).status, 403, '국외 보관 동의도 필요')
  await req('/consents', { method: 'PUT', cookie, body: { kind: 'overseas', granted: true } })
  assert.equal((await pushOps(cookie, [op('2027-01-01', { kg: '70' })]))[0].status, 'applied')
  await req('/consents', { method: 'PUT', cookie, body: { kind: 'health', granted: false } })
  assert.equal((await req('/sync/push', { method: 'POST', cookie, body: { operations: [op('2027-01-01', { kg: '71' })] } })).status, 403, '철회하면 멈춤')
})

test('필드 단위 병합, 같은 필드는 충돌, 같은 작업은 한 번만', async () => {
  const a = (await login('me@example.com')).cookie, b = (await login('me@example.com')).cookie
  await consentAll(a)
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
  const { cookie } = await login('me@example.com')
  const res = await pushOps(cookie, [op('2027-01-11', { kg: { x: 1 } }), op('2027-01-11', { __proto__x: '1', ['__proto__']: '1' }), op('../x', { kg: '1' }), op('2027-01-11', { kg: '70' }),
    op('meta', { targets: [{ at: '2027-01-01', kcal: 2000 }] }, 0, 'meta'), op('plans', { list: [{ bad: true }] }, 0, 'plans'), op('2027-01-11', { foods: [{ name: '사과', kcal: 95 }] })])
  assert.deepEqual(res.map(r => r.status), ['rejected', 'rejected', 'rejected', 'applied', 'applied', 'rejected', 'applied'])
  assert.equal((await req('/sync/push', { method: 'POST', cookie, body: { operations: Array.from({ length: 101 }, () => op('2027-01-12', { kg: '1' })) } })).status, 400)
})

test('변경 내려받기는 cursor 뒤의 것만', async () => {
  const { cookie } = await login('me@example.com')
  const first = await (await req('/sync/changes', { cookie })).json()
  assert.ok(first.records.length > 0)
  const again = await (await req(`/sync/changes?cursor=${first.cursor}`, { cookie })).json()
  assert.equal(again.records.length, 0)
  await pushOps(cookie, [op('2027-01-20', { kg: '79' })])
  const next = await (await req(`/sync/changes?cursor=${first.cursor}`, { cookie })).json()
  assert.deepEqual(next.records.map(r => r.key), ['2027-01-20'])
})

test('다른 계정의 기록은 읽거나 바꿀 수 없음', async () => {
  const me = (await login('me@example.com')).cookie, fam = (await login('fam@example.com', 'fam')).cookie
  await consentAll(fam)
  assert.equal((await (await req('/sync/changes', { cookie: fam })).json()).records.length, 0, '남의 기록이 안 보임')
  // 같은 날짜를 보내도 내 기록에만 쓰임
  await pushOps(fam, [op('2027-01-10', { kg: '55' })])
  const mine = (await (await req('/sync/changes', { cookie: me })).json()).records.find(r => r.key === '2027-01-10')
  assert.equal(mine.fields.kg, '81')
  const theirs = (await (await req('/export', { cookie: fam })).json()).records
  assert.deepEqual(theirs.map(r => [r.key, r.fields.kg]), [['2027-01-10', '55']])
  // 남의 작업 ID를 다시 보내도 남의 결과를 받지 않음
  const [mineOp] = (await pg.query("select operation_id from sync_ops so join app_users u on u.id = so.user_id where u.email = 'me@example.com' limit 1")).rows
  const [r] = await pushOps(fam, [{ operationId: mineOp.operation_id, kind: 'day', key: '2027-02-01', baseRevision: 0, changes: { kg: '1' } }])
  assert.equal(r.status, 'applied')
})

test('RLS: API 역할은 사용자 설정 없이 아무 행도 못 보고, 남의 행을 쓸 수 없음', async () => {
  const [me] = (await pg.query("select id from app_users where email = 'me@example.com'")).rows
  const [fam] = (await pg.query("select id from app_users where email = 'fam@example.com'")).rows
  assert.equal((await db.tx(null, q => q('SET LOCAL ROLE haru_api').then(() => q('select * from records')))).length, 0)
  await assert.rejects(db.tx(fam.id, q => q("insert into records (user_id, kind, key) values ($1, 'day', '2027-03-01')", [me.id])), /row-level security/)
  assert.equal((await db.tx(fam.id, q => q('update records set fields = $2 where user_id = $1 returning key', [me.id, '{}']))).length, 0)
  assert.equal((await db.tx(fam.id, q => q('delete from records where user_id = $1 returning key', [me.id]))).length, 0)
  await assert.rejects(db.tx(fam.id, q => q('select * from sessions')), /permission denied/)
})

test('로그아웃하면 서버에서도 세션을 지움', async () => {
  const { cookie } = await login('me@example.com')
  assert.equal((await req('/auth/logout', { method: 'POST', cookie })).status, 200)
  assert.equal((await req('/me', { cookie })).status, 401)
})

test('계정 삭제는 최근 로그인 뒤에만, 지우면 기록과 세션이 모두 사라짐', async () => {
  const { cookie } = await login('fam@example.com', 'fam')
  clock += 11 * 60 * 1000
  assert.equal((await req('/me', { method: 'DELETE', cookie })).status, 403)
  const fresh = (await login('fam@example.com', 'fam')).cookie
  assert.equal((await req('/me', { method: 'DELETE', cookie: fresh })).status, 200)
  assert.equal((await req('/me', { cookie: fresh })).status, 401)
  const left = (await pg.query("select (select count(*) from app_users where email = 'fam@example.com')::int u, (select count(*) from records r where not exists (select 1 from app_users a where a.id = r.user_id))::int r")).rows[0]
  assert.deepEqual(left, { u: 0, r: 0 })
  assert.ok((await (await req('/sync/changes', { cookie: (await login('me@example.com')).cookie })).json()).records.length > 0, '다른 계정 기록은 그대로')
})
