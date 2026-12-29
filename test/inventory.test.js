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

// ---------- 6-5: 먹은 음식 → 재고 차감 ----------
import { amountIn, linkEntry, pickable, eatMoveId, entryMoveKeys, freshEntry, intakeCost } from '../web/src/domain/inventory.js'
import { portionOf } from '../web/src/domain/food.js'

const RICE = { name: '즉석밥', basis: 210, basisUnit: 'g', kcal: 315, units: { 개: 210 } }
const riceStock = (moves = {}) => stock({
  'batch:old': { food: 'food:rice', name: '즉석밥', unit: '개', qty: 24, cost: 24000, bought: '2027-01-01', expires: '2027-03-01' },
  'batch:new': { food: 'food:rice', name: '즉석밥', unit: '개', qty: 24, cost: 21600, bought: '2027-01-08', expires: '2027-02-01' },
  'move:x': { batch: 'batch:new', kind: 'eat', delta: -22, date: '2027-01-09' },
  ...moves,
}, T)

test('먹은 단위 → 재고 단위', () => {
  assert.equal(amountIn(RICE, 420, 'g', '개'), 2)
  assert.equal(amountIn(RICE, 1, '개', 'g'), 210)
  assert.equal(amountIn(RICE, 1, '개', '개'), 1)
  assert.equal(amountIn(RICE, 100, 'ml', '개'), null, 'g↔mL 환산 없음')
  assert.equal(amountIn({ basis: 100, basisUnit: 'g' }, 100, 'g', '개'), null)
})

test('기록 → FEFO 차감 계획, 정해진 id, 배치별 원가', () => {
  const entry = { ...portionOf(RICE, 3, '개', 'food:rice'), id: 'e1' }
  const r = linkEntry(entry, RICE, riceStock(), T, 1)
  assert.deepEqual(r.inv.take, [{ b: 'batch:new', q: 2 }, { b: 'batch:old', q: 1 }])
  assert.equal(r.inv.cost, 2 * 900 + 1000)
  assert.equal(r.inv.short, 0)
  assert.deepEqual(r.moves.map(m => m.id), ['eat.e1.1.new', 'eat.e1.1.old'])
  assert.deepEqual(r.moves.map(m => m.fields.delta), [-2, -1])
  assert.deepEqual(entryMoveKeys({ ...entry, inv: r.inv }), ['move:eat.e1.1.new', 'move:eat.e1.1.old'])
  // 같은 기록을 다시 계산해도 같은 id → 저장은 한 번(Items.add가 정해진 id면 다시 만들지 않음)
  assert.deepEqual(linkEntry(entry, RICE, riceStock(), T, 1).moves.map(m => m.id), r.moves.map(m => m.id))
  assert.equal(eatMoveId('e1', 2, 'batch:buy.t1.0'), 'eat.e1.2.buy.t1.0', '다시 뺄 때는 버전이 바뀜')
})

test('차감 적용 → 되돌리기(지움 표시)면 원래 배치로 복원', () => {
  const entry = { ...portionOf(RICE, 3, '개', 'food:rice'), id: 'e1' }
  const r = linkEntry(entry, RICE, riceStock(), T, 1)
  const applied = Object.fromEntries(r.moves.map(m => ['move:' + m.id, m.fields]))
  const after = riceStock(applied)
  assert.deepEqual(after.map(b => [b.key, b.state.left]), [['batch:old', 23]], 'new는 다 써서 목록에서 빠짐')
  const undone = Object.fromEntries(Object.entries(applied).map(([k, v]) => [k, { ...v, deleted: true }]))
  assert.deepEqual(riceStock(undone).map(b => [b.key, b.state.left]), [['batch:new', 2], ['batch:old', 24]])
})

test('묶음 직접 고르기: 고른 묶음 먼저, 모자라면 정한 순서로, 소비기한이 지난 묶음도 고르면 뺀다', () => {
  const eat = (n, o, list = riceStock()) => linkEntry({ ...portionOf(RICE, n, '개', 'food:rice'), id: 'e1' }, RICE, list, T, 1, o).inv
  assert.deepEqual([eat(3, { pick: 'batch:old' }).take, eat(3, { pick: 'batch:old' }).pick, eat(3, { pick: 'batch:old' }).cost], [[{ b: 'batch:old', q: 3 }], 'batch:old', 3000])
  assert.deepEqual(eat(25, { pick: 'batch:old' }).take, [{ b: 'batch:old', q: 24 }, { b: 'batch:new', q: 1 }])
  assert.deepEqual(eat(1, { mode: 'fifo' }).take, [{ b: 'batch:old', q: 1 }])
  assert.deepEqual(eat(1, { pick: 'batch:gone' }), eat(1), '없는 묶음은 정한 순서대로')
  const past = riceStock().map(b => (b.key === 'batch:old' ? { ...b, expires: '2020-01-01' } : b))
  assert.deepEqual([eat(5, {}, past).short, eat(5, {}, past).expired], [3, 1])
  assert.deepEqual([eat(5, { pick: 'batch:old' }, past).take, eat(5, { pick: 'batch:old' }, past).expired], [[{ b: 'batch:old', q: 5 }], undefined])
})

test('고를 수 있는 묶음: 이 기록이 다 쓴 묶음도 되돌린 양으로 보이고, 단위를 못 바꾸는 묶음은 뺀다', () => {
  const entry = { ...portionOf(RICE, 3, '개', 'food:rice'), id: 'e1' }
  const r = linkEntry(entry, RICE, riceStock(), T, 1)
  const all = riceStock().map(b => { const t = r.inv.take.find(x => x.b === b.key); return { ...b, state: { ...b.state, left: b.state.left - (t?.q || 0) } } })
  const left = list => Object.fromEntries(pickable({ ...entry, inv: r.inv }, RICE, list).map(b => [b.key, b.left]))
  assert.deepEqual(left(all), { 'batch:new': 2, 'batch:old': 24 })
  assert.deepEqual(left(all.map(b => (b.key === 'batch:old' ? { ...b, unit: '봉지' } : b))), { 'batch:new': 2 })
})

test('재고 부족·단위 불가·재고 없음·소비기한 지남', () => {
  const big = linkEntry({ ...portionOf(RICE, 30, '개', 'food:rice'), id: 'e2' }, RICE, riceStock(), T)
  assert.equal(big.inv.short, 4, '기록은 하고 모자란 양만 표시')
  const ml = linkEntry({ name: '즉석밥', amount: 100, unit: 'ml', src: 'food:rice', id: 'e3' }, RICE, riceStock(), T)
  assert.deepEqual([ml.inv.why, ml.moves.length], ['unit', 0])
  assert.equal(linkEntry({ name: '라면', amount: 1, unit: '개', src: 'food:ramen', id: 'e4' }, RICE, riceStock(), T), null)
  const late = linkEntry({ ...portionOf(RICE, 1, '개', 'food:rice'), id: 'e5' }, RICE, riceStock(), '2027-02-10')
  assert.deepEqual([late.inv.take[0].b, late.inv.expired], ['batch:old', 1], '2/1 지난 배치는 빼지 않음')
})

test('복사할 때 새 기록, 하루 섭취 원가는 결제액과 따로', () => {
  assert.deepEqual(Object.keys(freshEntry({ name: 'a', id: 'x', inv: { v: 1 } })), ['name'])
  const day = [
    { inv: { take: [{ b: 'batch:a', q: 2 }], cost: 1800, short: 0 } },
    { inv: { take: [{ b: 'batch:b', q: 1 }], cost: null, short: 0.5 } },
    { inv: { v: 1, skipped: true } }, { inv: { v: 1, why: 'unit' } }, { name: '외식' },
  ]
  assert.deepEqual(intakeCost(day), { cost: 1800, unknown: 1, short: 1, linked: 2 })
})
