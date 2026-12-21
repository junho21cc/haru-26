// 레시피 (domain/recipe.js). 식품·금액은 테스트용 가상 값입니다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recipeFromForm, recipeSummary, eatRatio, recipeEntries } from '../web/src/domain/recipe.js'
import { linkEntry, stock } from '../web/src/domain/inventory.js'

const items = () => ({
  'food:rice': { name: '쌀', basis: 100, basisUnit: 'g', kcal: 360, protein: 6, carb: 80, fat: 1, sodium: '' },
  'food:egg': { name: '달걀', basis: 1, basisUnit: '개', kcal: 75, protein: 6, carb: 1, fat: 5, sodium: 70, units: {}, gPerMl: null },
  'food:oil': { name: '식용유', basis: 100, basisUnit: 'ml', kcal: 820, protein: 0, carb: 0, fat: 91, sodium: 0 },
  // 쌀 1kg 3,000원, 달걀 10개 3,000원. 식용유는 가격 모름
  'batch:r1': { food: 'food:rice', qty: 1000, unit: 'g', cost: 3000, bought: '2027-01-01', location: 'location:pantry' },
  'batch:e1': { food: 'food:egg', qty: 10, unit: '개', cost: 3000, bought: '2027-01-02', location: 'location:fridge', expires: '2027-01-20' },
})
const recipe = (extra = {}) => ({ name: '달걀볶음밥', servings: 2, items: [{ src: 'food:rice', amount: 200, unit: 'g' }, { src: 'food:egg', amount: 2, unit: '개' }, { src: 'food:oil', amount: 10, unit: 'ml' }], ...extra })

test('입력 검사: 이름·인분·재료, 조리 후 무게는 선택', () => {
  const ok = recipeFromForm({ name: ' 볶음밥 ', servings: '2', cooked: '', items: [{ src: 'food:rice', amount: '200', unit: 'g' }] })
  assert.deepEqual(ok.problems, [])
  assert.equal(ok.fields.name, '볶음밥')
  assert.equal(ok.fields.cooked, null)
  assert.equal(ok.fields.steps, null)
  const bad = recipeFromForm({ name: '', servings: '0', cooked: '-1', items: [{ src: 'x', amount: '0', unit: '' }] })
  assert.equal(bad.problems.length, 4)
  assert.ok(recipeFromForm({ name: 'a', servings: 1, items: [] }).problems.includes('재료를 하나 이상 넣으세요.'))
  assert.equal(recipeFromForm({ name: 'a', servings: 1, items: Array(31).fill({ src: 'food:rice', amount: 1, unit: 'g' }) }).problems.length, 1)
})

test('총 영양 = 재료 합, 1인분 = 총 ÷ 인분, 모르는 값은 더하지 않음', () => {
  const s = recipeSummary(recipe(), items())
  assert.equal(s.total.kcal.sum, 720 + 150 + 82)
  assert.equal(s.total.protein.sum, 12 + 12)
  assert.equal(s.per.kcal, 476)
  assert.equal(s.per.carb, 81)
  assert.equal(s.total.sodium.missing, 1, '쌀 나트륨 모름')
  assert.equal(s.total.sodium.sum, 140)
})

test('원가: 최근 배치 단가 × 양, 모르는 재료가 있으면 1인분 원가는 없음', () => {
  const s = recipeSummary(recipe(), items())
  assert.equal(s.lines[0].cost, 600)
  assert.equal(s.lines[1].cost, 600)
  assert.equal(s.lines[2].cost, null)
  assert.deepEqual(s.cost, { sum: 1200, unknown: 1 })
  assert.equal(s.perCost, null)
  const known = recipeSummary(recipe({ items: recipe().items.slice(0, 2) }), items())
  assert.equal(known.perCost, 600)
})

test('조리 전 무게와 1인분 무게: 조리 후 무게가 있으면 그것으로', () => {
  const s = recipeSummary(recipe(), items())
  assert.equal(s.raw.g, 200, '달걀(개)·식용유(mL)는 g으로 못 바꿈')
  assert.equal(s.raw.unknown, 2)
  assert.equal(s.perGrams, null, '조리 전 무게를 다 모르고 조리 후 무게도 없음')
  assert.equal(recipeSummary(recipe({ cooked: 500 }), items()).perGrams, 250)
  const it = items(); it['food:egg'].units = { g: 0.02 } // 1g = 0.02개 → 1개 50g
  assert.equal(recipeSummary(recipe({ items: recipe().items.slice(0, 2) }), it).raw.g, 300)
})

test('먹은 양 → 비율: 인분, 조리 후 무게를 쟀을 때만 g', () => {
  assert.equal(eatRatio(recipe(), 1, '인분'), 0.5)
  assert.equal(eatRatio(recipe(), 250, 'g'), null)
  assert.equal(eatRatio(recipe({ cooked: 500 }), 250, 'g'), 0.5)
  assert.equal(eatRatio(recipe(), 0, '인분'), null)
})

test('먹기: 재료별 음식 기록과 재료별 재고 차감, 숨긴 식품은 건너뜀', () => {
  const it = items()
  const { entries, skipped } = recipeEntries(recipe(), it, 0.5)
  assert.deepEqual(entries.map(e => [e.name, e.amount, e.unit, e.recipe]), [['쌀', '100', 'g', '달걀볶음밥'], ['달걀', '1', '개', '달걀볶음밥'], ['식용유', '5', 'mL', '달걀볶음밥']])
  assert.equal(entries.reduce((s, e) => s + e.kcal, 0), 476)
  assert.deepEqual(skipped, [])
  const egg = { ...entries[1], id: 'x1' }
  const r = linkEntry(egg, it['food:egg'], stock(it, '2027-01-10'), '2027-01-10')
  assert.equal(r.moves[0].fields.delta, -1)
  it['food:oil'].deleted = true
  assert.deepEqual(recipeEntries(recipe(), it, 0.5).skipped, ['식용유'])
  assert.equal(recipeSummary(recipe(), it).lines[2].why, '숨긴 식품')
})
