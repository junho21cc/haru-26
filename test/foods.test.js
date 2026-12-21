// 공공 식품영양성분 DB 대리 검색 (server/src/foods.js). 실제 공공 API는 부르지 않고, 저장한 모양의 가상 응답을 씁니다.
// 응답 예시의 식품·값은 테스트용으로 만든 것입니다.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { applySchema } from './fixtures.js'
import { createApp } from '../server/src/app.js'
import { pgliteDb } from '../server/src/db.js'
import { normalize, num, parseServing, normQuery, searchPublic, FIELD_MAP, MFDS_URL } from '../server/src/foods.js'
import { publicDraft, foodFromForm } from '../web/src/domain/food.js'

const SAMPLE = {
  header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' },
  body: {
    pageNo: 1, totalCount: 4, numOfRows: 30,
    items: [
      { FOOD_CD: 'T-0001', FOOD_NM_KR: '테스트 현미밥', MAKER_NM: '', FOOD_CAT1_NM: '밥류', SERVING_SIZE: '100g', AMT_NUM1: '152', AMT_NUM3: '3.10', AMT_NUM4: '0.9', AMT_NUM6: '33.2', AMT_NUM7: '-', AMT_NUM8: '', AMT_NUM13: '1,2', UPDATE_DATE: '2024-01-15' },
      { FOOD_CD: 'T-0002', FOOD_NM_KR: '테스트 두유', MAKER_NM: '가상식품', SERVING_SIZE: '100 mL', AMT_NUM1: '60', AMT_NUM3: '3.5', AMT_NUM13: '55' },
      { FOOD_CD: 'T-0003', FOOD_NM_KR: '기준량 이상', SERVING_SIZE: '1인분', AMT_NUM1: '500' },
      { FOOD_CD: '', FOOD_NM_KR: '코드 없음', SERVING_SIZE: '100g' },
    ],
  },
}

test('값 정규화: 문자열·빈 값·하이픈·쉼표·음수', () => {
  assert.equal(num('3.10'), 3.1)
  assert.equal(num('1,200'), 1200)
  for (const v of ['', '-', null, undefined, 'N/A', '-3', '1e3']) assert.equal(num(v), null, String(v))
  assert.deepEqual(parseServing('100g'), { basis: 100, basisUnit: 'g' })
  assert.deepEqual(parseServing(' 250 mL '), { basis: 250, basisUnit: 'ml' })
  for (const v of ['1인분', '0g', '', '100kg', null]) assert.equal(parseServing(v), null, String(v))
  assert.equal(normQuery('  현미   밥 '), '현미 밥')
  assert.equal(normQuery('A'.repeat(60)).length, 40)
})

test('응답 정규화: 기준량을 못 읽거나 코드가 없으면 빼고, 모르는 값은 넣지 않는다', () => {
  const items = normalize(SAMPLE)
  assert.deepEqual(items.map(x => x.code), ['T-0001', 'T-0002'])
  assert.deepEqual(items[0].values, { kcal: 152, protein: 3.1, fat: 0.9, carb: 33.2, sodium: 12 })
  assert.equal(items[1].basisUnit, 'ml')
  assert.equal(items[1].maker, '가상식품')
  assert.deepEqual(normalize({ response: { header: { resultCode: '00' }, body: { items: { item: SAMPLE.body.items[1] } } } }).length, 1, 'XML식 item 감싸기')
  assert.throws(() => normalize({ header: { resultCode: '30' } }), /MFDS_30/)
  assert.throws(() => normalize({}), /MFDS_SHAPE/)
  assert.equal(Object.keys(FIELD_MAP).length, 10)
})

test('공공 결과 → 식품 편집 초안: 사용자가 확인한 뒤 저장, 출처 유지', () => {
  const d = publicDraft(normalize(SAMPLE)[0])
  assert.equal(d.name, '테스트 현미밥')
  assert.equal(d.source, 'mfds')
  assert.equal(d.sourceCode, 'T-0001')
  const form = { ...d, units: {}, gPerMl: '' }
  for (const k of ['kcal', 'carb', 'protein', 'fat', 'sodium', 'sugar']) form[k] = d[k] === undefined ? '' : String(d[k])
  const { fields, problems } = foodFromForm(form)
  assert.deepEqual(problems, [])
  assert.equal(fields.kcal, 152)
  assert.equal(fields.sugar, null, '하이픈은 미입력')
})

let db
before(async () => {
  const pg = new PGlite({ extensions: { pgcrypto } })
  await applySchema(pg)
  db = pgliteDb(pg)
})

const fakeFetch = (calls, reply) => async (url, init) => { calls.push({ url: String(url), init }); return reply(url) }

test('대리 검색: 검색어만 보내고, 30일 캐시, 장애 시 오래된 캐시', async () => {
  const calls = []
  const ok = fakeFetch(calls, () => new Response(JSON.stringify(SAMPLE), { status: 200 }))
  const t0 = Date.parse('2027-01-01T00:00:00Z')
  const r1 = await searchPublic({ db, userId: null, q: ' 현미밥 ', key: 'test-key', fetchImpl: ok, now: t0 })
  assert.equal(r1.items.length, 2)
  assert.equal(r1.cached, false)
  const u = new URL(calls[0].url)
  assert.equal(u.origin + u.pathname, MFDS_URL)
  assert.deepEqual([...u.searchParams.keys()].sort(), ['FOOD_NM_KR', 'numOfRows', 'pageNo', 'serviceKey', 'type'], '검색어·페이지·키 말고는 보내지 않음')
  assert.equal(u.searchParams.get('FOOD_NM_KR'), '현미밥')
  assert.ok(calls[0].init.signal, '시간 초과 신호')
  // 캐시 적중
  const r2 = await searchPublic({ db, userId: null, q: '현미밥', key: 'test-key', fetchImpl: ok, now: t0 + 29 * 864e5 })
  assert.deepEqual([r2.cached, calls.length], [true, 1])
  // 31일 뒤 + 장애 → 오래된 캐시
  const down = fakeFetch(calls, () => { throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }) })
  const r3 = await searchPublic({ db, userId: null, q: '현미밥', key: 'test-key', fetchImpl: down, now: t0 + 31 * 864e5 })
  assert.deepEqual([r3.stale, r3.items.length], [true, 2])
  // 캐시 없음 + 장애/키 없음/빈 검색어
  assert.deepEqual(await searchPublic({ db, userId: null, q: '없는식품', key: 'k', fetchImpl: down, now: t0 }), { error: 'UPSTREAM' })
  const bad = fakeFetch(calls, () => new Response('nope', { status: 500 }))
  assert.deepEqual(await searchPublic({ db, userId: null, q: '없는식품', key: 'k', fetchImpl: bad, now: t0 }), { error: 'UPSTREAM' })
  assert.deepEqual(await searchPublic({ db, userId: null, q: '없는식품', key: '', fetchImpl: ok, now: t0 }), { error: 'NOT_CONFIGURED' })
  assert.deepEqual(await searchPublic({ db, userId: null, q: '   ', key: 'k', fetchImpl: ok, now: t0 }), { error: 'EMPTY' })
})

test('API: 로그인 필요, 키 없으면 503, 검색 한도, 키는 응답에 없음', async () => {
  const ORIGIN = 'https://haru.test', CODE = 'invite-code-1234'
  const calls = []
  const ok = fakeFetch(calls, () => new Response(JSON.stringify(SAMPLE), { status: 200 }))
  let clock = Date.parse('2027-02-01T00:00:00Z')
  const make = mfdsKey => createApp({ db, config: { origin: ORIGIN, signupCode: CODE, mfdsKey }, fetchImpl: ok, now: () => clock })
  const app = make('secret-test-key'), off = make('')
  const call = (a, path, cookie) => a(new Request(ORIGIN + '/api/v1' + path, { headers: cookie ? { Cookie: cookie } : {} }))
  assert.equal((await call(app, '/foods/search?q=두유')).status, 401)
  const s = await app(new Request(ORIGIN + '/api/v1/auth/signup', { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.9.9.9' }, body: JSON.stringify({ username: 'food_01', password: 'correct horse 42', code: CODE, consents: { health: true, overseas: true } }) }))
  const cookie = s.headers.getSetCookie()[0].split(';')[0]
  const res = await call(app, '/foods/search?q=두유', cookie)
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.items.length, 2)
  assert.equal(body.verified, false)
  assert.ok(!JSON.stringify(body).includes('secret-test-key'))
  assert.equal(res.headers.get('Cache-Control'), 'private, no-store')
  const offRes = await call(off, '/foods/search?q=새검색어', cookie)
  assert.equal(offRes.status, 503)
  assert.equal((await offRes.json()).error.code, 'PUBLIC_DB_NOT_CONFIGURED')
  assert.equal((await call(app, '/foods/search?q=', cookie)).status, 400)
  let last
  for (let n = 0; n < 20; n++) last = await call(app, '/foods/search?q=두유' + n, cookie)
  assert.equal(last.status, 429, '1분 20회 한도')
  clock += 61_000
  assert.equal((await call(app, '/foods/search?q=두유', cookie)).status, 200, '1분 뒤 다시')
})
