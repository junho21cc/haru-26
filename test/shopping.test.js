// 자동 장보기 (domain/shopping.js). 식품·금액은 테스트용 가상 값입니다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { datesOf, needs, holdings, lastPack, minStocks, draft, rangeProblems, itemExpected, listTotal, checkout } from '../web/src/domain/shopping.js'
import { txnProblems, categories, accounts } from '../web/src/domain/ledger.js'

const RICE = { name: '즉석밥', basis: 210, basisUnit: 'g', kcal: 315, units: { 개: 210 } }
const MILK = { name: '우유', basis: 200, basisUnit: 'ml', kcal: 130 }
const OAT = { name: '오트밀', basis: 40, basisUnit: 'g', kcal: 150 }
const entry = (src, amount, unit, name = src) => ({ src, amount: String(amount), unit, name })
// 2027-01-04(월)부터. d0 월 ~ d6 일
const base = () => ({
  'food:rice': RICE, 'food:milk': MILK, 'food:oat': OAT,
  'diet:a': { from: '2027-01-04', d0: { meal1: [entry('food:rice', 1, '개')], meal0: [entry('food:milk', 200, 'mL'), entry('food:oat', 40, 'g')] },
    d1: { meal1: [entry('food:rice', 2, '개')], meal0: [entry('food:milk', 1, '컵')] } },
})

test('기간 날짜와 필요량(기준 단위로, 환산 못 하면 따로)', () => {
  assert.deepEqual(datesOf('2027-01-04', '2027-01-06'), ['2027-01-04', '2027-01-05', '2027-01-06'])
  assert.deepEqual(datesOf('2027-01-06', '2027-01-04'), [])
  const n = needs(base(), '2027-01-04', '2027-01-12') // 월·화가 두 번씩
  assert.equal(n['food:rice'].need, (1 + 2) * 210 * 2)
  assert.equal(n['food:rice'].days, 4)
  assert.equal(n['food:milk'].need, 400, '"컵"은 환산 못 함')
  assert.equal(n['food:milk'].unknown, 2)
  assert.equal(n['food:oat'].need, 80)
  assert.deepEqual(needs(base(), '2027-01-01', '2027-01-03'), {}, '식단 시작 전')
})

test('보유량: 단위 환산, 기간 시작 전에 소비기한 지나는 묶음과 다 쓴 묶음 제외', () => {
  const items = { ...base(),
    'batch:r1': { food: 'food:rice', unit: '개', qty: 3, cost: 3000, bought: '2027-01-01' },
    'batch:r2': { food: 'food:rice', unit: 'g', qty: 500, bought: '2027-01-02', expires: '2027-01-03' }, // 지남
    'batch:r3': { food: 'food:rice', unit: '봉', qty: 1, bought: '2027-01-02' }, // 단위 못 바꿈
    'batch:r4': { food: 'food:rice', unit: '개', qty: 1, bought: '2027-01-02' },
    'move:1': { batch: 'batch:r1', kind: 'eat', delta: -1, date: '2027-01-02' },
    'move:2': { batch: 'batch:r4', kind: 'eat', delta: -1, date: '2027-01-02' },
  }
  const h = holdings(items, RICE, 'food:rice', '2027-01-04', '2027-01-04')
  assert.deepEqual([h.have, h.skipped], [420, 1])
})

test('최소 수량: 지금 재고와 비교하고, 다 쓴 식품·지난 묶음·단위를 구분한다', () => {
  const T = '2027-01-04', of = (food, more = {}) => minStocks({ 'food:rice': { ...RICE, ...food }, ...more }, T)
  const bag = (qty, o) => ({ food: 'food:rice', unit: '개', qty, bought: '2027-01-01', ...o })
  assert.deepEqual(of({}), [], '정하지 않으면 없음')
  assert.deepEqual(of({ minQty: 5, minUnit: '개' })[0], { key: 'food:rice', name: '즉석밥', minQty: 5, unit: '개', have: 0, low: true, skipped: 0 })
  const five = { minQty: 5, minUnit: '개' }
  assert.deepEqual([of(five, { 'batch:a': bag(5) })[0].low, of(five, { 'batch:a': bag(4) })[0].low], [false, true], '같으면 부족 아님')
  assert.equal(of(five, { 'batch:a': bag(9, { expires: '2027-01-03' }) })[0].have, 0, '소비기한 지남')
  assert.equal(of({ minQty: 1, minUnit: 'kg' }, { 'batch:a': bag(4) })[0].have, 0.84)
  assert.deepEqual([of({ minQty: 1, minUnit: '봉지' })[0].low, of({ ...five, deleted: true }).length], [null, 0])
})

test('장보기는 기간이 끝난 뒤에도 최소 수량이 남게 더하고, 식단에 없는 식품도 넣는다', () => {
  const min = { minQty: 3, minUnit: '개' }, pack = (qty, o) => ({ food: 'food:rice', unit: '개', qty, cost: 1000 * qty, bought: '2027-01-01', ...o })
  const run = items => draft(items, '2027-01-04', '2027-01-05', '2027-01-04').filter(r => r.food === 'food:rice').map(r => [r.need / 210, r.short / 210, r.keep / 210, r.packs])
  const diet = (qty, o, f = min) => run({ ...base(), 'food:rice': { ...RICE, ...f }, 'batch:a': pack(qty, o) })
  assert.deepEqual(diet(4), [[3, 2, 3, 1]], '3개 먹고 1개 남음 → 2개 더')
  assert.deepEqual(diet(6), [], '3개 먹어도 3개 남음')
  assert.deepEqual(diet(6, { expires: '2027-01-04' }), [[3, 5, 3, 1]], '남는 것이 기한이 지나면 세지 않음')
  assert.deepEqual(diet(2, {}, {}), [[3, 1, 0, 1]], '정하지 않으면 예전과 같음')
  assert.deepEqual(run({ 'food:rice': { ...RICE, ...min }, 'batch:a': pack(1) }), [[0, 2, 3, 2]], '식단이 없어도')
})

test('기간 도중 끝나는 재고는 소비기한 당일까지만 쓴다', () => {
  const diet = { from: '2027-01-04' }
  for (let d = 0; d < 7; d++) diet['d' + d] = { meal1: [entry('food:rice', 2, '개')] }
  const items = expires => ({ 'food:rice': RICE, 'diet:a': diet,
    'batch:old': { food: 'food:rice', unit: '개', qty: 12, cost: 12000, bought: '2027-01-01', ...(expires && { expires }) },
    'move:1': { batch: 'batch:old', kind: 'eat', delta: -6, date: '2027-01-02' } })
  const run = e => { const [r] = draft(items(e), '2027-01-04', '2027-01-11', '2027-01-04'); return [r.need / 210, r.have / 210, r.short / 210, r.lost / 210, r.packs, r.expected] }
  assert.deepEqual(run(null), [16, 6, 10, 0, 1, 12000], '기한 없음')
  assert.deepEqual(run('2027-01-04'), [16, 6, 14, 4, 2, 24000], '첫날까지: 2개만 쓰고 4개는 따로 알림')
  assert.deepEqual(run('2027-01-05'), [16, 6, 12, 2, 1, 12000], '둘째 날까지')
  assert.deepEqual(run('2027-01-11'), [16, 6, 10, 0, 1, 12000], '끝날까지')
})

test('포장: 최근 묶음, 지난 구매처. 초안 = 부족분만, 포장 개수 올림·예상 금액', () => {
  const items = { ...base(),
    'txn:t1': { type: 'expense', date: '2027-01-02', store: '동네마트', total: 21600, lines: [] },
    'batch:old': { food: 'food:rice', unit: '개', qty: 10, cost: 12000, bought: '2027-01-01' },
    'batch:new': { food: 'food:rice', unit: '개', qty: 24, cost: 21600, bought: '2027-01-02', txn: 'txn:t1' },
    'move:x': { batch: 'batch:new', kind: 'eat', delta: -24, date: '2027-01-03' },
    'move:y': { batch: 'batch:old', kind: 'eat', delta: -8, date: '2027-01-03' }, // 2개 남음
    'batch:m': { food: 'food:milk', unit: 'ml', qty: 1000, cost: 2500, bought: '2027-01-02' },
  }
  assert.deepEqual(lastPack(items, 'food:rice'), { size: 24, unit: '개', price: 21600, store: '동네마트', bought: '2027-01-02' })
  const d = Object.fromEntries(draft(items, '2027-01-04', '2027-01-05', '2027-01-04').map(r => [r.name, r]))
  // 즉석밥: 필요 3개(630g) − 보유 2개(420g) = 210g → 24개 포장 1개
  assert.equal(d['즉석밥'].short, 210)
  assert.equal(d['즉석밥'].packs, 1)
  assert.equal(d['즉석밥'].expected, 21600)
  // 우유: 필요 200mL(+컵 1개 환산 못 함) − 보유 1000mL → 부족 없지만 환산 못 한 게 있어 목록에 남김
  assert.deepEqual([d['우유'].short, d['우유'].unknown], [0, 1])
  // 오트밀: 산 적 없음 → 포장·금액 모름, 필요량만
  assert.deepEqual([d['오트밀'].short, d['오트밀'].packs, d['오트밀'].expected], [40, null, null])
})

test('기간 검사와 예상 금액 합계(모르는 것은 개수만)', () => {
  assert.deepEqual(rangeProblems('2027-01-05', '2027-01-04'), ['끝 날짜가 시작보다 빨라요.'])
  assert.deepEqual(rangeProblems('2027-01-01', '2027-02-01'), ['기간은 31일까지예요.'])
  assert.deepEqual(rangeProblems('2027-01-01', '2027-01-31'), [])
  assert.equal(itemExpected({ price: 2500, packs: 2 }), 5000)
  assert.deepEqual(listTotal([{ price: 2500, packs: 2 }, { price: null, packs: 1 }, { price: 1000, packs: 0 }]), { sum: 5000, unknown: 1 })
})

test('장보기 완료 → 거래 하나(품목별) + 재고 묶음, 산 것만, 거래 검사 통과', () => {
  const rows = [
    { item: { name: '즉석밥', food: 'food:rice' }, qty: 24, unit: '개', amount: 21600 },
    { item: { name: '우유', food: 'food:milk' }, qty: 0, unit: 'ml', amount: 0 }, // 안 삼
    { item: { name: '두부' }, qty: 1, unit: '모', amount: 1500 },
  ]
  const r = checkout(rows, { date: '2027-01-04', account: 'account:card', store: ' 동네마트 ', listKey: 'shopList:l1' })
  assert.deepEqual(r.problems, [])
  assert.equal(r.txn.total, 23100)
  assert.deepEqual(r.txn.lines.map(l => [l.name, l.amount]), [['즉석밥', 21600], ['두부', 1500]])
  assert.equal(r.txn.store, '동네마트')
  assert.deepEqual(txnProblems(r.txn, categories(), accounts()), [])
  assert.deepEqual(r.batches.map(b => [b.line, b.fields.name, b.fields.qty, b.fields.cost, b.fields.food ?? null]), [[0, '즉석밥', 24, 21600, 'food:rice'], [1, '두부', 1, 1500, null]])
  assert.deepEqual(checkout([rows[1]], { date: '2027-01-04' }).problems, ['산 항목이 없어요. 금액이나 양을 적어 주세요.'])
  assert.ok(checkout([{ ...rows[0], qty: 0 }], { date: '2027-01-04' }).problems.includes('산 양을 적어 주세요.'))
})
