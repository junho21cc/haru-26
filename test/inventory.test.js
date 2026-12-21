// 식재료 재고 (domain/inventory.js). 식품·금액은 테스트용 가상 값입니다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { locations, batchState, stock, byFood, plan, countDelta, batchProblems, moveProblems, deltaOf, batchIdFor, linkableLines } from '../web/src/domain/inventory.js'
import { categories, quickTxn, periodTotals } from '../web/src/domain/ledger.js'
import { isItemField } from '../web/src/domain/entities.js'

const T = '2027-01-10'
const rice = (id, extra) => ['batch:' + id, { food: 'food:rice', name: '즉석밥', unit: '개', qty: 24, cost: 24000, bought: '2027-01-01', location: 'location:pantry', ...extra }]
const mv = (id, batch, delta, kind = 'eat', extra = {}) => ['move:' + id, { batch, kind, delta, date: '2027-01-05', ...extra }]

test('구매 → 재고, 변동 합으로 현재 수량·가치(저장하지 않음)', () => {
  const items = Object.fromEntries([rice('a'), mv('1', 'batch:a', -2), mv('2', 'batch:a', -1, 'discard'), mv('3', 'batch:a', -5, 'eat', { deleted: true })])
  const [b] = stock(items, T)
  assert.equal(b.state.left, 21)
  assert.equal(b.state.used, 3)
  assert.equal(b.state.unitCost, 1000)
  assert.equal(b.state.value, 21000)
  assert.equal(b.moves.length, 2, '되돌린 변동은 빠짐')
  // 결제액과 재고 가치는 섞이지 않음: 지출 합계는 결제액만
  const buy = quickTxn({ amount: 24000, cat: 'category:food.grocery', date: '2027-01-01' })
  assert.equal(periodTotals([buy], () => true).expense, 24000)
})

test('소비기한: 지남·임박·다 쓴 배치·음수·최소 수량', () => {
  const s = (extra, moves = []) => batchState({ qty: 10, unit: '개', ...extra }, moves, T)
  assert.equal(s({ expires: '2027-01-09' }).expired, true)
  assert.deepEqual([s({ expires: '2027-01-13' }).soon, s({ expires: '2027-01-14' }).soon], [true, false])
  assert.equal(s({}, [{ delta: -10 }]).empty, true)
  assert.equal(s({}, [{ delta: -12 }]).negative, true, '두 기기가 동시에 빼면 음수 → 재고 확인 필요')
  assert.equal(s({ minQty: 5 }, [{ delta: -6 }]).low, true)
  assert.equal(s({}).value, null, '금액 모름')
  const items = Object.fromEntries([rice('a'), mv('1', 'batch:a', -24), rice('b', { expires: '2027-02-01' }), ['batch:c', { name: '우유', unit: 'ml', qty: 900, bought: '2027-01-02', expires: '2027-01-12' }]])
  assert.deepEqual(stock(items, T).map(b => b.key), ['batch:c', 'batch:b'], '다 쓴 배치는 빠지고 임박 먼저')
  assert.equal(stock(items, T, { includeEmpty: true }).length, 3)
  const f = byFood(stock(items, T))
  assert.equal(f['food:rice|개'].left, 24)
  assert.equal(f['우유|ml'].unknownValue, true)
})

test('차감 계획: 개봉 → 소비기한 → 먼저 산 것, 지난 배치 제외, 여러 배치 원가', () => {
  const items = Object.fromEntries([
    rice('old', { bought: '2027-01-01', cost: 24000, expires: '2027-03-01' }),          // 1,000원/개
    rice('new', { bought: '2027-01-08', cost: 21600, expires: '2027-02-01' }),          // 900원/개, 소비기한 더 빠름
    rice('gone', { bought: '2026-12-01', cost: 12000, qty: 12, expires: '2027-01-05' }), // 지남
    mv('1', 'batch:new', -22),
  ])
  const list = stock(items, T)
  const p = plan(list, 5, T)
  assert.deepEqual(p.take.map(t => [t.key, t.qty]), [['batch:new', 2], ['batch:old', 3]])
  assert.equal(p.cost, 2 * 900 + 3 * 1000, '평균 원가가 아니라 배치별 단가')
  assert.deepEqual(p.expired, ['batch:gone'])
  assert.equal(p.short, 0)
  const opened = stock({ ...items, 'batch:old': { ...items['batch:old'], opened: '2027-01-09' } }, T)
  assert.equal(plan(opened, 1, T).take[0].key, 'batch:old', '개봉한 배치 먼저')
  assert.equal(plan(list, 1, T, 'fifo').take[0].key, 'batch:old', 'FIFO는 먼저 산 것')
  const big = plan(list, 30, T)
  assert.equal(big.short, 4, '모자란 양')
  const noCost = stock({ 'batch:x': { name: '김치', unit: 'g', qty: 500, bought: '2027-01-01' } }, T)
  assert.equal(plan(noCost, 100, T).cost, null, '원가 미상')
})

test('재고 맞추기와 입력 검사', () => {
  assert.equal(countDelta(21, 18), -3)
  assert.equal(countDelta(0.1 + 0.2, 0.3), 0, '소수 오차')
  assert.equal(deltaOf('eat', 2, 21), -2)
  assert.equal(deltaOf('count', 25, 21), 4)
  assert.equal(deltaOf('adjust', -1.5, 21), -1.5)
  assert.deepEqual(moveProblems('eat', 2, T), [])
  for (const [k, a, d] of [['eat', 0, T], ['eat', -1, T], ['zzz', 1, T], ['count', -1, T], ['eat', NaN, T], ['eat', 1, '1월']]) assert.ok(moveProblems(k, a, d).length, k + a)
  const ok = { name: '즉석밥', qty: 24, unit: '개', cost: 24000, bought: '2027-01-01', expires: '2027-06-01', location: 'location:fridge' }
  assert.deepEqual(batchProblems(ok), [])
  for (const bad of [{ ...ok, name: ' ' }, { ...ok, qty: 0 }, { ...ok, cost: 10.5 }, { ...ok, expires: '2026-12-01' }, { ...ok, location: 'location:moon' }, { ...ok, bought: '' }])
    assert.ok(batchProblems(bad).length, JSON.stringify(bad))
  for (const [f, v] of Object.entries(ok)) assert.ok(isItemField('batch:x', f, v), f)
})

test('보관 장소: 기본값 + 추가·이름 바꾸기·숨기기', () => {
  const l = locations({ 'location:pantry': { name: '찬장' }, 'location:abc': { name: '김치냉장고', sort: 1.5 }, 'location:freezer': { deleted: true } })
  assert.deepEqual(l.filter(x => !x.hidden).map(x => x.name), ['냉장', '김치냉장고', '찬장'])
})

test('거래 품목 → 배치: 식비 품목만, 한 번만', () => {
  const cats = categories()
  const t = { key: 'txn:t1', ...quickTxn({ amount: 50000, cat: 'category:food.grocery', date: '2027-01-08' }), lines: [{ cat: 'category:food.grocery', amount: 27273, name: '닭가슴살' }, { cat: 'category:living.goods', amount: 22727, name: '세제' }] }
  const old = { key: 'txn:t0', ...quickTxn({ amount: 9000, cat: 'category:food.out', date: '2026-11-01' }) }
  const planned = { key: 'txn:t2', ...quickTxn({ amount: 9000, cat: 'category:food.grocery', date: '2027-01-09' }), status: 'planned' }
  assert.equal(batchIdFor('txn:t1', 0), 'buy.t1.0')
  const lines = linkableLines([t, old, planned], {}, cats, '2026-12-10')
  assert.deepEqual(lines.map(l => [l.txn, l.line, l.name, l.amount]), [['txn:t1', 0, '닭가슴살', 27273]])
  assert.equal(linkableLines([t], { 'batch:buy.t1.0': {} }, cats, '2026-12-10').length, 0, '이미 넣은 품목')
})
