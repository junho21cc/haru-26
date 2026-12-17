// 두 기기가 실제 API(PGlite)를 거쳐 동기화하는 흐름
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { createApp } from '../api/src/app.js'
import { pgliteDb, } from '../api/src/db.js'
import { emptyState, track, trackAll, cycle, resolve, outgoing, unsend } from '../web/src/services/sync.js'

const ORIGIN = 'https://haru.test'
let app, cookie

before(async () => {
  const pg = new PGlite()
  await pg.exec(readFileSync(new URL('../db/001_init.sql', import.meta.url), 'utf8'))
  const db = pgliteDb(pg)
  let claims
  app = createApp({ db, config: { origin: ORIGIN, googleClientId: 'cid', googleClientSecret: 's', authSecret: 'a'.repeat(40), allowedEmails: ['me@example.com'] },
    fetchImpl: async () => Response.json({ id_token: 'x.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.y' }) })
  const start = await app(new Request(ORIGIN + '/api/v1/auth/google/start'))
  const state = new URL(start.headers.get('Location')).searchParams.get('state')
  claims = { iss: 'https://accounts.google.com', aud: 'cid', exp: Date.now() / 1000 + 600, sub: 'me', email: 'me@example.com', email_verified: true }
  const cb = await app(new Request(`${ORIGIN}/api/v1/auth/google/callback?code=c&state=${state}`, { headers: { Cookie: start.headers.getSetCookie()[0].split(';')[0] } }))
  cookie = cb.headers.getSetCookie().find(c => c.startsWith('__Host-haru_session')).split(';')[0]
  for (const kind of ['health', 'overseas']) await api('/api/v1/consents', { method: 'PUT', body: JSON.stringify({ kind, granted: true }) })
})

function api(path, init = {}) {
  return app(new Request(ORIGIN + path, { ...init, headers: { ...(init.headers || {}), Cookie: cookie, Origin: ORIGIN } }))
}

/** 기기 하나: 기록과 동기화 상태 */
function device(data = {}) {
  const d = { days: {}, meta: {}, plans: [], ...structuredClone(data), sync: emptyState() }
  d.get = (kind, key, f) => kind === 'day' ? d.days[key]?.[f] : kind === 'meta' ? d.meta[f] : d.plans
  d.set = (kind, key, f, v, tracked = true) => {
    if (kind === 'day') (d.days[key] ??= {})[f] = v
    else if (kind === 'meta') d.meta[f] = v
    else d.plans = v
    if (tracked) track(d.sync, kind, key, f, v)
  }
  d.run = async () => {
    const r = await cycle(d.sync, api, d.get)
    for (const u of r.updates) d.set(u.kind, u.key, u.field, u.value, false)
    return r
  }
  return d
}

const plan = { v: 2, at: '2026-12-20', start: '2027-01-04', source: 'manual', name: '내 계획', days: [] }

test('첫 연결: 한 기기의 기록이 다른 기기로 옮겨 감', async () => {
  const a = device({ days: { '2027-01-01': { kg: '70', set0: true } }, meta: { targets: [{ at: '2026-12-20', source: 'manual', kcal: 2000 }] }, plans: [plan] })
  trackAll(a.sync, a)
  const r = await a.run()
  assert.equal(r.status, 'synced')
  assert.equal(a.sync.outbox.length, 0)
  const b = device()
  const rb = await b.run()
  assert.equal(rb.status, 'synced')
  assert.deepEqual(b.days, a.days)
  assert.deepEqual(b.meta, a.meta)
  assert.deepEqual(b.plans, [plan])
  globalThis.A = a; globalThis.B = b
})

test('서로 다른 필드는 합쳐지고, 내가 이어서 바꾼 값은 충돌이 아님', async () => {
  const { A: a, B: b } = globalThis
  a.set('day', '2027-01-01', 'kg', '71')
  b.set('day', '2027-01-01', 'sleep', '7')
  await a.run(); await b.run(); await a.run()
  assert.deepEqual(a.days['2027-01-01'], { kg: '71', set0: true, sleep: '7' })
  assert.deepEqual(b.days['2027-01-01'], a.days['2027-01-01'])
  for (const v of ['72', '73']) { a.set('day', '2027-01-01', 'kg', v); assert.equal((await a.run()).conflicts, 0) }
  // 보내는 중에 다시 바꾼 경우: 먼저 보낼 작업을 꺼낸 뒤 새 값을 기록
  a.set('day', '2027-01-01', 'kg', '74')
  outgoing(a.sync); unsend(a.sync)
  a.set('day', '2027-01-01', 'kg', '75')
  assert.equal((await a.run()).conflicts, 0)
  await b.run()
  assert.equal(b.days['2027-01-01'].kg, '75')
})

test('같은 필드를 두 기기가 다르게 바꾸면 충돌로 남기고 사용자가 고름', async () => {
  const { A: a, B: b } = globalThis
  a.set('day', '2027-01-02', 'mood', '3')
  await a.run()
  await b.run()
  b.set('day', '2027-01-02', 'mood', '4')   // 서로 모르는 사이에 바꿈
  a.set('day', '2027-01-02', 'mood', '2')
  await a.run()
  const r = await b.run()
  assert.equal(r.conflicts, 1)
  assert.deepEqual(b.sync.conflicts.map(c => [c.field, c.local, c.server]), [['mood', '4', '2']])
  assert.equal(b.days['2027-01-02'].mood, '4', '고르기 전에는 이 기기 값을 덮지 않음')
  // 이 기기 값으로 정함 → 다른 기기에도 반영
  assert.equal(resolve(b.sync, b.sync.conflicts[0], 'local'), null)
  assert.equal((await b.run()).conflicts, 0)
  await a.run()
  assert.equal(a.days['2027-01-02'].mood, '4')
  // 서버 값으로 정하는 경우
  a.set('day', '2027-01-03', 'pain', '무릎'); await a.run(); await b.run()
  b.set('day', '2027-01-03', 'pain', '허리'); a.set('day', '2027-01-03', 'pain', '없음')
  await a.run(); await b.run()
  const u = resolve(b.sync, b.sync.conflicts[0], 'server')
  b.set(u.kind, u.key, u.field, u.value, false)
  await b.run()
  assert.equal(b.days['2027-01-03'].pain, '없음')
  assert.equal(b.sync.conflicts.length, 0)
})

test('연결이 끊기면 보낼 작업을 남겨 두고 다시 보냄', async () => {
  const { A: a, B: b } = globalThis
  a.set('meta', 'meta', 'onboardHidden', true)
  const down = await cycle(a.sync, () => Promise.reject(new TypeError('offline')), a.get)
  assert.equal(down.status, 'offline')
  assert.equal(a.sync.outbox.length, 1)
  assert.equal(a.sync.outbox[0].sent, undefined)
  await a.run(); await b.run()
  assert.equal(b.meta.onboardHidden, true)
})
