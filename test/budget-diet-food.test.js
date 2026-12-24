// 매일 예산(BUD-01), 지난주 기록으로 내 식단 채우기(MEAL-01), 식품 정보(FOOD-01)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { budgetId, budgetProblems, budgetsOn, budgetStatus, overAllocated, rangeOf } from '../web/src/domain/budget.js'
import { dietFromWeek, MAX_SLOT_ITEMS } from '../web/src/domain/meals.js'
import { foodFromForm, searchFoods, publicDraft, dateText } from '../web/src/domain/food.js'
import { blockOf } from '../web/src/domain/recommend-diet.js'

test('매일 예산: 시작일부터 날마다, 바꾸면 그날부터, 지난 날은 그대로', () => {
  const list = [
    { key: 'a', period: 'day', start: '2027-03-01', amount: 20000 }, { key: 'b', period: 'day', start: '2027-03-10', amount: 15000 },
    { key: 'c', period: 'day', start: '2027-03-01', cat: 'category:food', amount: 9000 }, { key: 'm', period: 'month', start: '2027-03-01', end: '2027-03-31', amount: 500000 }]
  const on = d => budgetsOn(list, d).map(b => [b.key, b.start, b.end])
  assert.deepEqual(on('2027-02-28'), [])
  assert.deepEqual(on('2027-03-09'), [['m', '2027-03-01', '2027-03-31'], ['a', '2027-03-09', '2027-03-09'], ['c', '2027-03-09', '2027-03-09']])
  assert.deepEqual(on('2027-04-02').map(x => x[0]), ['b', 'c'])
  assert.deepEqual(budgetsOn([...list].reverse(), '2027-04-02').map(b => b.key).sort(), ['b', 'c'], '순서와 상관없음')
  assert.deepEqual(budgetsOn(list.map(b => (b.key === 'b' ? { ...b, deleted: true } : b)), '2027-04-02').map(b => b.key), ['a', 'c'])
  assert.equal(budgetsOn(list, '2027-04-02')[0].from, '2027-03-10')
  assert.deepEqual(rangeOf('day', '2027-03-05'), { start: '2027-03-05' })
  assert.equal(budgetId('day', '2027-03-05', null), 'day.2027-03-05.all')
  assert.deepEqual(budgetProblems({ period: 'day', start: '2027-03-05', amount: 10000 }), [])
  assert.equal(budgetProblems({ period: 'day', amount: 10000 }).length, 1)
  assert.equal(budgetProblems({ period: 'week', start: '2027-03-05', amount: 10000 }).length, 1)
})

test('매일 예산 현황은 그날 쓴 돈만 센다', () => {
  const cats = [{ key: 'category:food', flow: 'expense' }]
  const txn = (date, amount) => ({ date, type: 'expense', lines: [{ cat: 'category:food', amount }] })
  const [b] = budgetsOn([{ period: 'day', start: '2027-03-01', amount: 20000 }], '2027-03-05')
  const s = budgetStatus(b, [txn('2027-03-04', 7000), txn('2027-03-05', 25000)], cats, '2027-03-08')
  assert.deepEqual([s.spent, s.left, s.days, s.over], [25000, -5000, 1, 5000])
  assert.equal(overAllocated(budgetsOn([{ period: 'day', start: '2027-03-01', amount: 100 }, { period: 'day', start: '2027-03-02', cat: 'category:food', amount: 200 }], '2027-03-05')).length, 1)
})

test('지난주 기록 → 요일별 계획: 끼니가 있는 음식만, 그날만의 값은 뺀다', () => {
  const rice = { id: 'x1', name: '밥', amount: '210', unit: 'g', kcal: 300, src: 'food:rice', slot: 'meal0', plan: 'meal0', inv: { take: [1] } }
  const days = { '2027-03-01': { foods: [rice, { name: '사탕', amount: '1', unit: '개', kcal: 20 }] }, '2027-03-03': { foods: [{ name: '빵', slot: 'gone' }] },
    '2027-03-07': { foods: Array.from({ length: MAX_SLOT_ITEMS + 2 }, () => ({ name: '귤', slot: 'meal2' })) }, '2027-03-08': { foods: [rice] } }
  const r = dietFromWeek(days, '2027-03-01', ['meal0', 'meal1', 'meal2'])
  assert.deepEqual(Object.keys(r.days), ['d0', 'd6'], '기록이 없거나 쓸 음식이 없는 요일은 넣지 않음')
  assert.deepEqual(r.days.d0, { meal0: [{ name: '밥', amount: '210', unit: 'g', kcal: 300, src: 'food:rice' }] })
  assert.equal(r.days.d6.meal2.length, MAX_SLOT_ITEMS)
  assert.deepEqual([r.items, r.noSlot, r.over], [MAX_SLOT_ITEMS + 1, 2, 2])
  assert.equal(days['2027-03-01'].foods[0].id, 'x1', '기록은 바꾸지 않음')
})

test('식품 정보: 제조사·분류·보관·기준일을 저장하고 찾는다', () => {
  const base = { name: '두유', basis: '190', basisUnit: 'ml' }
  const f = foodFromForm({ ...base, maker: ' 하루식품 ', category: 'drink', storage: 'pantry', sourceDate: '2026-11-02' })
  assert.deepEqual(f.problems, [])
  assert.deepEqual([f.fields.maker, f.fields.category, f.fields.storage, f.fields.sourceDate], ['하루식품', 'drink', 'pantry', '2026-11-02'])
  const empty = foodFromForm({ ...base, maker: '', category: 'constructor', storage: 'x', sourceDate: '' }).fields
  assert.deepEqual([empty.maker, empty.category, empty.storage, empty.sourceDate], [null, null, null, null])
  assert.equal('maker' in foodFromForm(base).fields, false, '칸이 없는 입력은 지우지 않음')
  assert.equal(foodFromForm({ ...base, sourceDate: '2026-02-31' }).problems.length, 1)
  assert.equal(searchFoods([f.fields], '하루식품').length, 1)
  assert.equal(searchFoods([f.fields], '음료').length, 1)
  assert.equal(searchFoods([f.fields], '고기').length, 0)
  assert.deepEqual([dateText('20261102'), dateText('2026-11-02 10:00'), dateText('미상'), dateText(null)], ['2026-11-02', '2026-11-02', '', ''])
  const d = publicDraft({ name: '두유', maker: '하루식품', basis: 100, basisUnit: 'ml', code: 'P1', updated: '20261102', values: {} })
  assert.deepEqual([d.maker, d.sourceDate, d.brand], ['하루식품', '2026-11-02', undefined])
})

test('피하는 재료는 제조사 이름에 있어도 거른다(브랜드에서 옮긴 뒤에도 같음)', () => {
  const limits = { al_우유: true }, by = k => blockOf({ name: '음료', [k]: '서울우유', allergenChecked: true }, limits)
  assert.deepEqual(by('maker'), by('brand'))
})
