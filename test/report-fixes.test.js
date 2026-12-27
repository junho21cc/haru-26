// 2026-12-27 기능 점검 보고서에서 나온 사례. 값은 테스트용 가상 값입니다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { diet } from '../web/src/domain/stats.js'
import { mealAdherence } from '../web/src/domain/coach.js'
import { daySlots, plannedSlotsOf } from '../web/src/domain/meals.js'
import { dailyFoodBudget } from '../web/src/domain/insights.js'
import { recommendDay } from '../web/src/domain/recommend-diet.js'
import { EXERCISES, byName, gearFor, variantsFor } from '../web/src/domain/exercises.js'
import { defaultGear } from '../web/src/domain/equipment.js'
import { recommend } from '../web/src/domain/recommend.js'

const f = [{ name: '밥', amount: '1', unit: '개' }]
const week = day => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(n => ['d' + n, day]))
const ate = { meal0: 'plan', meal1: 'plan', meal2: 'plan' }
const D = '2027-01-05', T = '2027-01-06'
const rate = (items, e) => diet({ dates: [D, T], days: { [D]: e }, today: T, planOf: () => ({}), items }, [D, D])

test('실천율: 계획한 끼니만 분모. 간식까지 4끼면 3/4, 두 끼면 두 끼, 계획에 없던 간식은 제외', () => {
  const four = { 'slot:post': { on: true }, 'diet:a': { from: '2027-01-01', ...week({ meal0: f, meal1: f, meal2: f, post: f }) } }
  const r = rate(four, { ...ate, meal_post: 'skip' })
  assert.deepEqual([r.mealsDone, r.meals, r.adherence], [3, 4, 0.75])
  const two = { 'diet:a': { from: '2027-01-01', ...week({ meal0: f, meal2: f }) } }
  assert.deepEqual([rate(two, { meal0: 'plan' }).mealsDone, rate(two, { meal0: 'plan' }).meals], [1, 2])
  const extra = rate({ 'slot:post': { on: true } }, { ...ate, meal_post: 'skip' })
  assert.deepEqual([extra.mealsDone, extra.meals], [3, 3], '기본 계획에는 운동 후 간식이 없음')
  assert.equal(rate({}, { 'time06:30': true }).mealsDone, 1, '이전 앱의 끼니 체크')
})

test('실천율: 오늘 끼니를 끄거나 식단을 고쳐도 지난 날은 그대로', () => {
  const items = { 'slot:post': { on: true }, 'diet:a': { from: '2027-01-01', ...week({ meal0: f, meal1: f, meal2: f, post: f }) } }
  const later = { ...items, 'slot:post': { on: false }, 'diet:b': { from: T, ...week({ meal0: f }) } }
  assert.equal(rate(later, ate).meals, 4)
  assert.deepEqual(plannedSlotsOf(later)(T).map(s => s.id), ['meal0'])
  assert.deepEqual(daySlots(later, D).map(s => s.id), ['meal0', 'meal1', 'meal2', 'post'], '꺼도 계획이 있던 날에는 보임')
  assert.deepEqual(daySlots(later, T).map(s => s.id), ['meal0', 'meal1', 'meal2'])
  const m = mealAdherence({ dates: [D], days: { [D]: ate }, today: T, items }, [D, D])
  assert.deepEqual(m.map(x => [x.k, x.plan, x.past]), [[0, 1, 1], [1, 1, 1], [2, 1, 1], ['post', 0, 1]])
})

const cats = [{ key: 'category:food', name: '식비' }, { key: 'category:food.grocery', parent: 'category:food', name: '장보기' }]
const txn = (amount, more) => ({ type: 'expense', status: 'paid', date: '2027-01-10', total: amount, lines: [{ cat: 'category:food.grocery', amount }], ...more })

test('하루 식비: 고정은 월 식비 ÷ 30, 남은 식비는 이번 달 지출을 빼고 남은 날로 나눔', () => {
  const day = '2027-01-22' // 오늘 포함 10일 남음
  assert.equal(dailyFoodBudget({}, [], cats, day), null)
  assert.equal(dailyFoodBudget({ foodBudget: '300000' }, [txn(250000)], cats, day).amount, 10000)
  const left = (...t) => dailyFoodBudget({ foodBudget: '300000', foodBudgetMode: 'left' }, t, cats, day)
  assert.deepEqual([left(txn(250000)).amount, left(txn(250000)).daysLeft], [5000, 10])
  assert.equal(left(txn(250000), txn(50000, { type: 'refund' })).amount, 10000, '환불은 되돌림')
  assert.equal(left(txn(250000), txn(9000, { status: 'planned' }), txn(9000, { date: '2026-12-31' })).amount, 5000, '예정·지난달 제외')
  assert.equal(left(txn(400000)).amount, 0)
  assert.equal(dailyFoodBudget({ foodBudget: 280000, foodBudgetMode: 'left' }, [], cats, '2027-02-28').daysLeft, 1)
})

test('식단 추천: 남은 식비 기준이면 이미 산 재고는 예산에서 다시 빼지 않는다', () => {
  const items = {
    'food:chk': { name: '닭가슴살', basis: 100, basisUnit: 'g', kcal: 110, protein: 23, carb: 0 }, 'food:rice': { name: '밥', basis: 210, basisUnit: 'g', kcal: 315, protein: 5, carb: 70 },
    'batch:c': { food: 'food:chk', qty: 5000, unit: 'g', cost: 55000, bought: '2027-01-01' }, 'batch:r': { food: 'food:rice', qty: 5000, unit: 'g', cost: 20000, bought: '2027-01-01' },
  }
  const run = o => recommendDay({ items, foods: ['food:chk', 'food:rice'].map(key => ({ key, ...items[key] })), today: '2027-01-10', days: {}, slots: [{ id: 'meal0', name: '아침' }, { id: 'meal2', name: '저녁' }], target: { kcal: 1800, protein: 110 }, budget: 0, ...o })
  const over = r => r.warnings.some(w => w.includes('예산'))
  const stocked = run({ owned: { 'food:chk': 5000, 'food:rice': 5000 } })
  assert.deepEqual([stocked.totals.pay, over(stocked)], [0, false])
  assert.ok(stocked.totals.cost > 0, '먹는 원가는 따로 보여 줌')
  const empty = run({ owned: {} })
  assert.deepEqual([empty.totals.pay, over(empty)], [empty.totals.cost, true], '식비가 0원 남아도 알림')
  assert.equal(over(run({ budget: null })), false)
})

const base = o => ({ age: 30, health: {}, goal: 'lose', level: 1, weekdays: [0, 2, 4], minutes: 60, weeks: 4, start: '2027-03-01', excluded: [], injuries: [], ...o })
const names = r => [...new Set(r.draft.pattern.flatMap(s => s.items.map(i => i.name)))]

test('기구가 하나도 없어도 하체 밀기를 채우고, 당기기는 부족하다고 알려 준다', () => {
  const r = recommend(base({ available: [], mode: 'bodyweight' }))
  const got = names(r)
  assert.ok(got.includes('맨몸 스쿼트') && got.includes('벽 푸시업') && got.includes('무릎 푸시업'), got.join())
  assert.deepEqual(r.shortages.map(s => s.pattern), ['pull'])
  assert.ok(!got.includes('푸시업'), '초보에게는 권하지 않음')
  assert.ok(!names(recommend(base({ available: [], mode: 'bodyweight', injuries: ['knee'] }))).includes('맨몸 스쿼트'))
})

test('덤벨만 있으면 케틀벨 종목이 아니라 덤벨 데드리프트', () => {
  const r = names(recommend(base({ available: ['dumbbell'], mode: 'equipment' })))
  assert.ok(r.includes('덤벨 데드리프트') && !r.some(n => n.includes('케틀벨')), r.join())
  assert.equal(gearFor(byName('케틀벨 데드리프트'), ['dumbbell']), null)
})

test('헬스장에서는 새 맨몸 종목이 기구 종목을 밀어내지 않는다', () => {
  const r = names(recommend(base({ available: defaultGear('gym'), mode: 'mixed' })))
  assert.ok(r.includes('레그프레스') && !r.includes('맨몸 스쿼트') && !r.includes('무릎 푸시업'), r.join())
})

test('이름과 다른 기구로 하는 종목은 모두 그 기구의 자세 안내가 있다', () => {
  for (const e of EXERCISES) e.required.forEach((slot, k) => slot.slice(1).forEach(id => {
    const avail = e.required.map((s, j) => (j === k ? id : s[0]))
    const v = variantsFor(e, avail).find(x => x.id === id)
    if (!avail.includes(slot[0])) assert.ok(v?.how, `${e.name} · ${id}`)
  }))
  assert.deepEqual(variantsFor(byName('덤벨 컬'), ['dumbbell', 'band']), [])
  assert.equal(variantsFor(byName('덤벨 컬'), ['band'])[0].id, 'band')
})
