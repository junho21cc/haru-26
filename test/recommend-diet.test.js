// 식단 추천·식품 대체 (domain/recommend-diet.js). 식품·금액은 테스트용 가상 값입니다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blockOf, roleOf, basisCost, expiringFoods, candidates, portionFor, recommendDay, substitutes } from '../web/src/domain/recommend-diet.js'
import { foodFromForm } from '../web/src/domain/food.js'

const F = {
  'food:chk': { name: '닭가슴살', basis: 100, basisUnit: 'g', kcal: 110, protein: 23, carb: 0, fat: 2, allergens: ['닭고기'] },
  'food:egg': { name: '달걀', basis: 1, basisUnit: '개', kcal: 75, protein: 6, carb: 1, fat: 5, allergens: ['난류'] },
  'food:tofu': { name: '두부', basis: 100, basisUnit: 'g', kcal: 80, protein: 9, carb: 2, fat: 4, allergens: ['대두'] },
  'food:rice': { name: '즉석밥', basis: 210, basisUnit: 'g', kcal: 315, protein: 5, carb: 70, fat: 1, units: { 개: 210 }, allergenChecked: true },
  'food:oat': { name: '오트밀', basis: 40, basisUnit: 'g', kcal: 150, protein: 5, carb: 27, fat: 3, allergenChecked: true },
  'food:milk': { name: '우유', basis: 200, basisUnit: 'ml', kcal: 130, protein: 6, carb: 10, fat: 7 }, // 표시 확인 안 함
}
const batch = (food, qty, unit, cost, bought = '2027-01-01', more = {}) => ({ food, qty, unit, cost, bought, ...more })
const ITEMS = {
  ...F,
  'batch:c': batch('food:chk', 1000, 'g', 11000),
  'batch:e': batch('food:egg', 30, '개', 9000),
  'batch:t': batch('food:tofu', 300, 'g', 1500, '2027-01-01', { expires: '2027-01-11' }),
  'batch:r': batch('food:rice', 24, '개', 21600),
  'batch:o': batch('food:oat', 1000, 'g', 6000),
}
const foods = Object.entries(F).map(([key, f]) => ({ key, ...f }))
const T = '2027-01-10'

test('안전 제약: 알레르기(표시·이름), 확인 안 한 식품, 식단 제한, 피하는 음식', () => {
  assert.equal(blockOf(F['food:egg'], { al_난류: true }).kind, 'allergy')
  assert.equal(blockOf({ name: '우유 식빵', allergenChecked: true }, { al_우유: true }).kind, 'allergy', '이름에 들어 있음')
  assert.equal(blockOf(F['food:milk'], { al_땅콩: true }).kind, 'unchecked', '알레르기가 있으면 표시를 확인한 식품만')
  assert.equal(blockOf(F['food:milk'], {}), null, '알레르기·제한이 없으면 확인 안 해도 됨')
  assert.equal(blockOf(F['food:chk'], { diet: 'vegetarian' }).kind, 'diet')
  assert.equal(blockOf(F['food:egg'], { diet: 'vegetarian' }), null, '채식은 달걀 허용')
  assert.equal(blockOf(F['food:egg'], { diet: 'vegan' }).kind, 'diet')
  assert.equal(blockOf(F['food:tofu'], { dislikes: '두부, 가지' }).kind, 'dislike')
  assert.equal(blockOf({ name: '땅콩버터', allergenChecked: true }, { allergyOther: '땅콩' }).kind, 'allergy', '직접 쓴 알레르기')
})

test('식품 편집의 알레르기 표시: 고르거나 확인하면 확인한 식품', () => {
  const base = { name: 'a', basis: '100', basisUnit: 'g' }
  assert.deepEqual([foodFromForm({ ...base, allergens: ['우유', '모름'] }).fields.allergens, foodFromForm({ ...base, allergens: ['우유'] }).fields.allergenChecked], [['우유'], true])
  assert.deepEqual([foodFromForm({ ...base, allergens: [], allergenChecked: true }).fields.allergens, foodFromForm({ ...base, allergens: [], allergenChecked: true }).fields.allergenChecked], [null, true])
  assert.equal('allergens' in foodFromForm(base).fields, false, '편집 칸이 아닌 곳(직접 입력 저장)은 건드리지 않음')
})

test('역할·단가·임박·양 맞추기', () => {
  assert.deepEqual(['food:chk', 'food:rice', 'food:milk'].map(k => roleOf(F[k])), ['protein', 'staple', 'side'])
  assert.equal(roleOf({ kcal: 100 }), null, '단백질 모름')
  assert.equal(basisCost(ITEMS, 'food:chk'), 11)
  assert.equal(basisCost(ITEMS, 'food:rice'), 900 / 210, '개 → g')
  assert.deepEqual(expiringFoods(ITEMS, T), { 'food:tofu': 1 })
  assert.deepEqual(portionFor(F['food:rice'], 300), { amount: 1.5, unit: '개', basis: 315 })
  assert.deepEqual(portionFor(F['food:chk'], 123), { amount: 120, unit: 'g', basis: 120 })
})

test('후보 점수: 임박 보너스, 제약으로 뺀 수', () => {
  const c = candidates({ items: ITEMS, foods, limits: { al_난류: true }, today: T, days: {} })
  assert.deepEqual(c.blocked, { allergy: 1, unchecked: 1 })
  const proteins = c.list.filter(x => x.role === 'protein').map(x => x.key)
  assert.equal(proteins[0], 'food:tofu', '임박 재고가 먼저')
})

test('하루 추천: 목표 ±10%, 끼니마다 단백질원 → 주식, 같은 날 겹치지 않음, 안전 제약은 늘 먼저', () => {
  const slots = [{ id: 'meal0', name: '아침' }, { id: 'meal1', name: '점심' }, { id: 'meal2', name: '저녁' }]
  const r = recommendDay({ items: ITEMS, foods, limits: {}, today: T, days: {}, slots, target: { kcal: 1800, protein: 110 } })
  assert.equal(r.status, 'ok')
  assert.equal(r.draft.length, 3)
  assert.deepEqual(r.draft.map(m => m.items[0].role), ['protein', 'protein', 'protein'])
  assert.equal(new Set(r.draft.map(m => m.items[0].food)).size, 3, '단백질원 3가지')
  assert.ok(Math.abs(r.totals.kcal - 1800) / 1800 <= 0.1, `열량 ${r.totals.kcal}`)
  assert.ok(Math.abs(r.totals.protein - 110) / 110 <= 0.1, `단백질 ${r.totals.protein}`)
  assert.deepEqual(r.warnings, [])
  assert.ok(r.reasons[0].includes('두부'), '임박 재고 이유')
  // 알레르기: 어떤 점수로도 들어가지 않음
  const safe = recommendDay({ items: ITEMS, foods, limits: { al_대두: true, al_닭고기: true }, today: T, days: {}, slots, target: { kcal: 1800, protein: 110 } })
  assert.ok(safe.draft.every(m => m.items.every(it => !['food:tofu', 'food:chk', 'food:milk'].includes(it.food))))
})

test('후보 없음·목표 없음은 지어내지 않고 이유, 예산 넘으면 싼 후보로', () => {
  const slots = [{ id: 'meal1', name: '점심' }]
  assert.equal(recommendDay({ items: ITEMS, foods, slots, target: null, today: T }).status, 'incomplete')
  const none = recommendDay({ items: ITEMS, foods, limits: { diet: 'vegan', al_대두: true }, today: T, days: {}, slots, target: { kcal: 600, protein: 40 } })
  assert.equal(none.status, 'nothing')
  assert.ok(none.reasons.some(x => x.includes('식단 제한')))
  const rich = recommendDay({ items: { ...ITEMS, 'batch:t': batch('food:tofu', 300, 'g', 30000) }, foods, limits: {}, today: '2026-12-01', days: {}, slots, target: { kcal: 600, protein: 40 }, budget: 3000 })
  assert.notEqual(rich.draft[0].items[0].food, 'food:tofu', '비싼 두부 대신')
})

test('식품 대체: 같은 역할, 같은 단백질당 더 싼 것과 주간 절약액', () => {
  const s = substitutes({ items: ITEMS, foods, limits: {}, foodKey: 'food:chk', weekly: 700, today: T, days: {} })
  // 닭가슴살 단백질 1g당 11/0.23 ≈ 47.8원, 두부 5/0.09 ≈ 55.6원, 달걀 300/6 = 50원 → 더 싼 것 없음
  assert.deepEqual(s, [])
  const s2 = substitutes({ items: ITEMS, foods, limits: {}, foodKey: 'food:egg', weekly: 14, today: T, days: {} })
  assert.equal(s2[0].key, 'food:chk')
  assert.equal(s2[0].saving, Math.round((50 - 11 / 0.23) * 14 * 6))
  assert.equal(substitutes({ items: ITEMS, foods, limits: { al_닭고기: true }, foodKey: 'food:egg', weekly: 14, today: T, days: {} }).length, 0, '알레르기 식품은 대체로도 안 나옴')
})
