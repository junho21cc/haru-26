// 맞춤 제안 (domain/coach.js). 기록·금액은 테스트용 가상 값입니다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { coach, weightTrend, weekdayAttendance, mealAdherence, visibleTips } from '../web/src/domain/coach.js'
import { addDays, weekday } from '../web/src/domain/dates.js'

const TODAY = '2027-02-01' // 월. 범위 2027-01-04(월) ~ 2027-01-31(일)
const dates = Array.from({ length: 59 }, (_, i) => addDays('2027-01-01', i))
// 월·수·금 운동, 나머지 휴식
const dayOf = d => ([0, 2, 4].includes(weekday(d)) ? { type: 'strength', items: [{ name: '스쿼트', sets: 2 }] } : { type: 'rest', items: [] })
const inRange = d => d >= '2027-01-04' && d <= '2027-01-31'
const base = (days = {}, meta = {}, extra = {}) => ({ dates, dayOf, days, today: TODAY, meta, items: {}, txns: [], cats: [], ...extra })

/** 범위의 날마다 fn(d) 값을 기록으로 */
function fill(fn) {
  const days = {}
  for (const d of dates.filter(inRange)) { const e = fn(d); if (e) days[d] = e }
  return days
}

test('기록이 부족하면 기록 안내 하나만', () => {
  const r = coach(base({ '2027-01-10': { foodDone: true } }))
  assert.equal(r.enough, false)
  assert.deepEqual(r.tips.map(t => t.id), ['record'])
})

test('체중 추세: 첫 주·마지막 주 3회 이상일 때만', () => {
  const days = { '2027-01-04': { kg: '80' }, '2027-01-05': { kg: '80' }, '2027-01-06': { kg: '80' }, '2027-01-29': { kg: '77' }, '2027-01-30': { kg: '77' }, '2027-01-31': { kg: '77' } }
  assert.deepEqual(weightTrend(days, ['2027-01-04', '2027-01-31']), { first: 80, last: 77, perWeek: -1, counts: [3, 3] })
  delete days['2027-01-31']
  assert.equal(weightTrend(days, ['2027-01-04', '2027-01-31']), null)
})

test('열량: 감량이 한도보다 빠르면 늘리라는 제안, 목표를 최근에 바꿨으면 제안 안 함', () => {
  const days = fill(d => ({ foodDone: true, kg: d <= '2027-01-10' ? '80' : d >= '2027-01-25' ? '76' : '' }))
  const meta = { goal: { type: 'fatLoss' }, targets: [{ at: '2026-12-01', kcal: 1800, protein: 120 }] }
  const r = coach(base(days, meta))
  const t = r.tips.find(t => t.id === 'kcal-up')
  assert.ok(t, '주당 1.33kg 감량 > 0.9kg')
  assert.equal(t.sig, 'kcal-up:2026-12-01')
  assert.equal(coach(base(days, { ...meta, targets: [{ at: '2027-01-20', kcal: 1800 }] })).tips.some(t => t.id.startsWith('kcal')), false)
  const flat = fill(() => ({ foodDone: true, kg: '80' }))
  assert.ok(coach(base(flat, meta)).tips.some(t => t.id === 'kcal-flat'))
  const few = fill(d => (d < '2027-01-20' ? { foodDone: true, kg: '80' } : { kg: '80' }))
  assert.equal(coach(base(few, meta)).tips.some(t => t.id.startsWith('kcal')), false, '식단 기록 20일 미만')
})

test('운동: 요일별 실천과 가장 자주 놓친 요일', () => {
  // 월·수는 하고, 금은 매번 하지 않음, 수는 두 번 빠짐
  const days = fill(d => { const w = weekday(d); if (w === 0) return { status: 'done' }; if (w === 2) return { status: d < '2027-01-18' ? 'skip' : 'done' }; if (w === 4) return { status: 'skip' }; return null })
  const a = weekdayAttendance(base(days), ['2027-01-04', '2027-01-31'])
  assert.deepEqual(a[0], { planned: 4, done: 4 })
  assert.deepEqual(a[4], { planned: 4, done: 0 })
  const r = coach(base(days))
  const t = r.tips.find(t => t.id === 'workout-day')
  assert.equal(t.title, '금요일 운동을 자주 놓쳐요')
  assert.equal(t.sig, 'workout-day:4')
  const good = fill(d => ([0, 2, 4].includes(weekday(d)) ? { status: 'done' } : null))
  assert.equal(coach(base(good)).tips.some(t => t.kind === '운동'), false)
})

test('끼니: 다른 끼니보다 30%p 넘게 낮고 40% 아래인 끼니', () => {
  const days = fill(d => ({ foodDone: true, meal0: d.endsWith('5') ? 'plan' : 'skip', meal1: 'plan', meal2: 'plan' }))
  const m = mealAdherence(base(days), ['2027-01-04', '2027-01-31'])
  assert.equal(m[0].past, 28)
  assert.equal(m[0].plan, 3)
  const t = coach(base(days)).tips.find(t => t.id === 'meal-low')
  assert.equal(t.title, '아침 계획을 지키기 어려워 보여요')
})

test('단백질·식비·버린 재고', () => {
  const days = fill(() => ({ foodDone: true, foods: [{ name: '밥', amount: '1', unit: '개', kcal: 1800, protein: 60, carb: '', fat: '', sodium: '' }], meal0: 'changed', meal1: 'changed', meal2: 'changed' }))
  const meta = { targets: [{ at: '2026-12-01', kcal: 1800, protein: 120 }], life: { foodBudget: 300000 } }
  const cats = [{ key: 'category:food', name: '식비' }, { key: 'category:food.grocery', name: '장보기', parent: 'category:food' }]
  const txns = [{ key: 'txn:a', type: 'expense', date: '2027-01-10', total: 400000, status: 'paid', lines: [{ cat: 'category:food.grocery', amount: 400000 }] }]
  const items = {
    'food:f': { name: '두부', basis: 100, basisUnit: 'g', kcal: 80, protein: 8 },
    'batch:b': { food: 'food:f', qty: 1000, unit: 'g', cost: 5000, bought: '2027-01-02', location: 'location:fridge' },
    'move:m1': { batch: 'batch:b', kind: 'discard', delta: -500, date: '2027-01-12' },
    'move:m2': { batch: 'batch:b', kind: 'lost', delta: -100, date: '2027-01-20' },
  }
  const r = coach(base(days, meta, { txns, cats, items }))
  const ids = r.tips.map(t => t.id)
  const p = r.tips.find(t => t.id === 'protein')
  assert.equal(p.title, '단백질이 목표의 50%예요')
  assert.match(p.why, /두부 63원/)
  assert.ok(ids.includes('food-budget'), '하루 약 14,286원 × 30 > 330,000원')
  assert.ok(ids.includes('waste'))
})

test('거절한 제안은 같은 조건이면 숨기고, 조건이 바뀌면 다시 보임', () => {
  const tips = [{ id: 'workout-day', sig: 'workout-day:4' }, { id: 'protein', sig: 'protein:5' }]
  assert.deepEqual(visibleTips(tips, { 'workout-day': 'workout-day:4' }).map(t => t.id), ['protein'])
  assert.equal(visibleTips(tips, { 'workout-day': 'workout-day:2' }).length, 2)
})
