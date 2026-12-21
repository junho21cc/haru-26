// 식비·영양·재고 경제성 통계 (domain/insights.js). 값은 테스트용 가상 값입니다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { targetOn, nutrition, foodSpending, prices, priceHistory, stockEconomy, intakeCosts } from '../web/src/domain/insights.js'
import { categories } from '../web/src/domain/ledger.js'

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} ≠ ${b}`)

test('목표 이력: 그날 이전의 가장 늦은 목표', () => {
  const t = [{ at: '2027-01-01', kcal: 2000 }, { at: '2027-01-10', kcal: 1800 }]
  assert.equal(targetOn(t, '2026-12-31'), null)
  assert.equal(targetOn(t, '2027-01-09').kcal, 2000)
  assert.equal(targetOn(t, '2027-01-10').kcal, 1800)
})

test('영양: 마친 날만, 미입력은 0이 아닌 빠진 값, 목표 대비·나트륨 초과·끼니별·빈도', () => {
  const days = {
    '2027-01-01': { foodDone: true, foods: [
      { name: '밥', kcal: 300, protein: 5, sodium: 10, slot: 'meal1' },
      { name: '라면', kcal: 500, protein: 10, sodium: 1800, slot: 'meal2' },
    ] },
    '2027-01-02': { foodDone: true, foods: [{ name: '밥', kcal: 300, protein: '', slot: 'meal1' }] },
    '2027-01-03': { foods: [{ name: '과자', kcal: 900 }] }, // 마치지 않은 날
  }
  const r = nutrition({ days, list: ['2027-01-01', '2027-01-02', '2027-01-03'], targets: [{ at: '2027-01-01', kcal: 1000, protein: 30, sodiumMax: 1500 }], slotName: id => ({ meal1: '점심', meal2: '저녁' })[id] })
  assert.equal(r.finished, 2)
  assert.equal(r.days, 3)
  assert.equal(r.avg.kcal.value, (800 + 300) / 2)
  assert.equal(r.avg.sodium.value, 1810, '나트륨은 값이 있는 1/1만(1/2는 빠진 값)')
  assert.equal(r.avg.sodium.days, 1)
  assert.equal(r.avg.fiber.value, null, '아무도 안 적은 영양소는 평균 없음')
  near(r.goal.kcal, (0.8 + 0.3) / 2, '열량 목표 대비')
  assert.deepEqual(r.sodium, { over: 1, days: 1 })
  assert.equal(r.missingItems, 1)
  assert.deepEqual(r.slots.map(s => [s.name, s.kcal, s.days]), [['점심', 300, 2], ['저녁', 500, 1]])
  assert.deepEqual(r.top[0], { name: '밥', count: 2 })
  assert.equal(nutrition({ days, list: ['2027-01-01'], targets: null }).goal.kcal, null, '목표를 보여 주지 않으면 계산 안 함')
})

test('식비: 식비 대분류만, 외식 비중, 일평균은 지난 날로, 이체·예정 제외, 환불 차감', () => {
  const cats = categories()
  const tx = (date, cat, amount, more = {}) => ({ type: 'expense', date, total: amount, status: 'paid', lines: [{ cat, amount }], ...more })
  const txns = [
    tx('2027-01-01', 'category:food.grocery', 30000),
    tx('2027-01-02', 'category:food.out', 20000),
    tx('2027-01-02', 'category:food.out', 5000, { type: 'refund' }),
    tx('2027-01-03', 'category:food.snack', 5000),
    tx('2027-01-03', 'category:home', 500000),
    tx('2027-01-04', 'category:food.out', 99999, { status: 'planned' }),
    tx('2027-01-20', 'category:food.out', 99999), // 아직 안 온 날
  ]
  const r = foodSpending(txns, cats, ['2027-01-01', '2027-01-31'], '2027-01-05')
  assert.equal(r.food, 30000 + 15000 + 5000)
  assert.equal(r.out, 15000)
  assert.equal(r.grocery, 30000)
  assert.equal(r.other, 5000)
  assert.equal(r.elapsed, 5)
  assert.equal(r.perDay, 50000 / 5)
  near(r.outShare, 0.3, '외식 비중')
})

const FOODS = {
  'food:rice': { name: '즉석밥', basis: 210, basisUnit: 'g', kcal: 315, protein: 5, units: { 개: 210 } },
  'food:egg': { name: '달걀', basis: 1, basisUnit: '개', kcal: 75, protein: 6 },
  'food:chk': { name: '닭가슴살', basis: 100, basisUnit: 'g', kcal: 110, protein: 23 },
}

test('가격 지표: 최근 묶음 단가, 100g·단백질 1g·100kcal당, g 환산 없으면 제외', () => {
  const items = {
    ...FOODS,
    'batch:r1': { food: 'food:rice', unit: '개', qty: 10, cost: 12000, bought: '2027-01-01' },
    'batch:r2': { food: 'food:rice', unit: '개', qty: 24, cost: 21000, bought: '2027-01-08' },
    'batch:c1': { food: 'food:chk', unit: 'g', qty: 1000, cost: 11000, bought: '2027-01-02' },
    'batch:e1': { food: 'food:egg', unit: '개', qty: 30, cost: 9000, bought: '2027-01-02' },
  }
  const r = Object.fromEntries(prices(items).map(p => [p.name, p]))
  near(r['즉석밥'].unitCost, 875, '최근(1/8) 묶음 단가')
  near(r['즉석밥'].per100g, 875 / 210 * 100, '100g당')
  near(r['즉석밥'].perProtein, (875 / 210 * 100) / (5 / 210 * 100), '단백질 1g당')
  near(r['즉석밥'].per100kcal, (875 / 210 * 100) / ((315 / 210 * 100) / 100), '100kcal당')
  near(r['닭가슴살'].perProtein, 1100 / 23, '닭가슴살 단백질 1g당')
  assert.equal(r['달걀'].per100g, null, '개 단위만 있는 식품은 100g당 제외')
  assert.equal(prices(items)[0].name, '닭가슴살', '단백질 1g당 싼 순')
  assert.deepEqual(priceHistory(items, 'food:rice').map(h => h.unitCost), [1200, 875])
})

test('재고 경제성: 기간 폐기 원가, 재고 가치, 예상 소진일(소비 3회 이상)', () => {
  const items = {
    ...FOODS,
    'batch:r1': { food: 'food:rice', name: '즉석밥', unit: '개', qty: 24, cost: 24000, bought: '2027-01-01' },
    'batch:x': { name: '두부', unit: '모', qty: 2, bought: '2027-01-01' }, // 금액 모름
    'move:1': { batch: 'batch:r1', kind: 'eat', delta: -2, date: '2027-01-05' },
    'move:2': { batch: 'batch:r1', kind: 'eat', delta: -2, date: '2027-01-08' },
    'move:3': { batch: 'batch:r1', kind: 'eat', delta: -3, date: '2027-01-10' },
    'move:4': { batch: 'batch:r1', kind: 'discard', delta: -1, date: '2027-01-10' },
    'move:5': { batch: 'batch:x', kind: 'discard', delta: -1, date: '2027-01-09' },
    'move:6': { batch: 'batch:r1', kind: 'discard', delta: -1, date: '2026-12-31', deleted: true },
  }
  const r = stockEconomy(items, ['2027-01-01', '2027-01-31'], '2027-01-10')
  assert.equal(r.loss, 1000)
  assert.equal(r.lossUnknown, 1)
  assert.equal(r.lossCount, 2)
  assert.equal(r.value, 16 * 1000)
  assert.equal(r.runOut.length, 1, '두부는 소비 기록 없음')
  near(r.runOut[0].perDay, 7 / 14, '최근 14일 일평균')
  assert.equal(r.runOut[0].days, 32)
  assert.equal(r.runOut[0].date, '2027-02-11')
})

test('섭취 원가: 끼니 = (날짜, 끼니), 원가 모름·재고 밖 분리', () => {
  const days = {
    '2027-01-01': { foods: [
      { slot: 'meal0', inv: { take: [{ b: 'a', q: 1 }], cost: 1000, short: 0 } },
      { slot: 'meal0', inv: { take: [{ b: 'b', q: 1 }], cost: 500, short: 0.5 } },
      { slot: 'meal1', inv: { take: [{ b: 'c', q: 1 }], cost: null, short: 0 } },
      { name: '외식' },
    ] },
    '2027-01-02': { foods: [{ inv: { take: [{ b: 'a', q: 1 }], cost: 900, short: 0 } }, { inv: { v: 1, skipped: true } }] },
  }
  const r = intakeCosts(days, ['2027-01-01', '2027-01-02'])
  assert.deepEqual(r, { cost: 2400, meals: 2, perMeal: 1200, unknown: 1, outside: 1 })
})
