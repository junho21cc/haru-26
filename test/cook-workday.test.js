// 식단 추천에 직접 조리·일하는 요일·식사할 수 있는 때 반영. 식품은 테스트용 가상 값입니다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { recommendDay, substitutes, cookFits } from '../web/src/domain/recommend-diet.js'
import { mealSlotsOf } from '../web/src/domain/life.js'
import { foodFromForm } from '../web/src/domain/food.js'

const P = { basis: 100, basisUnit: 'g', kcal: 110, protein: 23, carb: 0 }, R = { basis: 100, basisUnit: 'g', kcal: 150, protein: 3, carb: 33 }
const foods = o => Object.entries({ raw: { ...P, name: '가 생닭', prep: 'cook' }, can: { ...P, name: '나 참치캔', prep: 'ready' }, rice: { ...R, name: '즉석밥', prep: 'heat' }, ...o }).map(([k, f]) => ({ key: 'food:' + k, ...f }))
const SLOTS = [{ id: 'meal0', name: '아침' }, { id: 'meal1', name: '점심' }, { id: 'meal2', name: '저녁' }]
const run = (life, o = {}, day = 0) => { const fs = foods(o); return recommendDay({ items: Object.fromEntries(fs.map(f => [f.key, f])), foods: fs, today: '2027-01-10', days: {}, slots: SLOTS, target: { kcal: 1800, protein: 110 }, life, day }) }
const used = r => new Set(r.draft.flatMap(m => m.items.map(i => i.food)))
const first = r => r.draft[0].items[0].food

test('직접 조리: 조건에 맞지 않는 식품은 빼고, 정하지 않았거나 직접 요리면 그대로', () => {
  assert.ok(used(run({})).has('food:raw'))
  assert.ok(used(run({ cook: 'full' })).has('food:raw'))
  for (const cook of ['none', 'simple']) {
    const r = run({ cook })
    assert.ok(!used(r).has('food:raw') && r.blocked.cook === 1, cook)
  }
  assert.deepEqual(['ready', 'heat', 'simple', 'cook'].map(prep => cookFits({ prep }, 'none')), [true, true, false, false])
  assert.deepEqual(['ready', 'heat', 'simple', 'cook'].map(prep => cookFits({ prep }, 'simple')), [true, true, true, false])
})

test('조리 표시가 없으면 빼지 않고 알려 준다. 조건이 없으면 알리지 않는다', () => {
  const o = { can: { ...P, name: '나 닭가슴살' } }
  const warn = r => r.warnings.some(w => w.includes('조리 방법을 표시하지 않은') && w.includes('나 닭가슴살'))
  assert.ok(used(run({ cook: 'none' }, o)).has('food:can') && warn(run({ cook: 'none' }, o)))
  assert.ok(!warn(run({}, o)))
})

test('후보가 없으면 조리 조건 때문이라고 알려 준다', () => {
  const r = run({ cook: 'none' }, { can: { ...P, name: '생고기', prep: 'simple' } })
  assert.equal(r.status, 'nothing')
  assert.ok(r.reasons.some(x => x.includes('조리 조건')))
})

test('일하는 날에만 바로 먹는 식품을 먼저 고른다', () => {
  const life = { w0: true }
  assert.equal(first(run(life, {}, 0)), 'food:can')
  assert.equal(first(run(life, {}, 5)), 'food:raw', '쉬는 날은 이름 순서 그대로')
  assert.ok(run(life, {}, 0).reasons.some(x => x.includes('일하는 날')))
  assert.ok(!run(life, {}, 5).reasons.some(x => x.includes('일하는 날')))
})

test('식사할 수 있는 때만 채우고 하루 목표를 나눈다', () => {
  assert.equal(mealSlotsOf({}), null)
  const r = run({ m_lunch: true, m_dinner: true, m_snack: true })
  assert.deepEqual(r.draft.map(m => m.slot), ['meal1', 'meal2'])
  assert.ok(Math.abs(r.totals.kcal - 1800) / 1800 < 0.1, String(r.totals.kcal))
  assert.ok(r.reasons.some(x => x.includes('아침')))
  assert.equal(run({ m_snack: true }).status, 'nothing')
})

test('더 싼 대체 식품도 조리 조건을 따른다', () => {
  const fs = foods(), items = Object.fromEntries(fs.map(f => [f.key, f]))
  items['batch:a'] = { food: 'food:can', qty: 100, unit: 'g', cost: 3000, bought: '2027-01-01' }
  items['batch:b'] = { food: 'food:raw', qty: 100, unit: 'g', cost: 1000, bought: '2027-01-01' }
  const sub = cook => substitutes({ items, foods: fs, limits: {}, foodKey: 'food:can', weekly: 700, today: '2027-01-10', days: {}, cook }).map(s => s.key)
  assert.deepEqual([sub('full'), sub('none')], [['food:raw'], []])
})

test('식품 편집의 조리 칸', () => {
  const f = prep => foodFromForm({ name: 'a', basis: '100', basisUnit: 'g', prep }).fields.prep
  assert.deepEqual([f('heat'), f(''), f('constructor')], ['heat', null, null])
})
