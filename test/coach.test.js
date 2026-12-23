// 맞춤 제안 (domain/coach.js). 기록·금액은 테스트용 가상 값입니다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { coach, weightTrend, weekdayAttendance, mealAdherence, visibleTips, nextMonday, applyText, adjustedTarget, KCAL_FLOOR } from '../web/src/domain/coach.js'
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

test('재조정: 자주 놓친 요일을 다음 주부터 쉬는 날로 (주 3일 이상일 때만)', () => {
  assert.equal(nextMonday('2027-02-01'), '2027-02-08', '월요일이면 다음 주 월요일')
  assert.equal(nextMonday('2027-02-03'), '2027-02-08')
  const days = fill(d => { const w = weekday(d); if (w === 0) return { status: 'done' }; if (w === 2) return { status: d < '2027-01-18' ? 'skip' : 'done' }; if (w === 4) return { status: 'skip' }; return null })
  const t = coach(base(days)).tips.find(t => t.id === 'workout-day')
  assert.deepEqual(t.apply, { type: 'rest-weekday', weekday: 4, from: '2027-02-08', date: '2027-02-12' })
  assert.match(applyText(t.apply), /^2월 12일\(금\)부터 금요일을 쉬는 날로/)
  // 주 2일(월·금) 계획이면 더 줄이지 않음
  const twoDays = d => ([0, 4].includes(weekday(d)) ? { type: 'strength', items: [{ name: '스쿼트', sets: 2 }] } : { type: 'rest', items: [] })
  const d2 = fill(d => { const w = weekday(d); if (w === 0) return { status: d < '2027-01-18' ? 'skip' : 'done' }; if (w === 4) return { status: 'skip' }; return null })
  const t2 = coach(base(d2, {}, { dayOf: twoDays })).tips.find(t => t.kind === '운동')
  assert.ok(t2, '제안은 보임')
  assert.equal(t2.apply, undefined, '바꾸기는 없음')
})

test('재조정: 열량 바꾸기 값과 하한, 새 목표는 열량만 바뀜', () => {
  const meta = { goal: { type: 'fatLoss' }, targets: [{ at: '2026-12-01', source: 'auto', kcal: 1800, protein: 120 }] }
  const fast = fill(d => ({ foodDone: true, kg: d <= '2027-01-10' ? '80' : d >= '2027-01-25' ? '76' : '' }))
  assert.deepEqual(coach(base(fast, meta)).tips.find(t => t.id === 'kcal-up').apply, { type: 'kcal', from: 1800, to: 1950 })
  const flat = fill(() => ({ foodDone: true, kg: '80' }))
  assert.deepEqual(coach(base(flat, meta)).tips.find(t => t.id === 'kcal-flat').apply, { type: 'kcal', from: 1800, to: 1700 })
  const low = { ...meta, targets: [{ at: '2026-12-01', kcal: KCAL_FLOOR + 50 }] }
  const tip = coach(base(flat, low)).tips.find(t => t.id === 'kcal-flat')
  assert.ok(tip && tip.apply === undefined, '하한 아래로는 바꾸기 없음')
  const next = adjustedTarget(meta.targets[0], { type: 'kcal', from: 1800, to: 1700 }, TODAY)
  assert.deepEqual(next, { kcal: 1700, protein: 120, at: TODAY, source: 'coach', from: { at: '2026-12-01', kcal: 1800 } })
  assert.match(applyText({ type: 'kcal', from: 1800, to: 1700 }), /1,800 → 1,700kcal/)
})

test('재조정 되돌리기: 마지막 버전이 맞춤 제안일 때만, 지난 날·기록한 날은 그대로', async () => {
  const { applyEdits, revertLast, resolve } = await import('../web/src/domain/plan.js')
  const wk = d => (weekday(d) === 2 ? { type: 'cardio', title: '유산소', items: [], cardio: { min: 30 } } : { type: 'rest', title: '휴식', items: [], cardio: null })
  const v1 = { v: 1, at: '2027-01-01', start: '2027-01-04', source: 'recommend', name: '내 계획', days: Array.from({ length: 56 }, (_, i) => wk(addDays('2027-01-04', i))) }
  const today = '2027-02-01'
  const v2 = applyEdits([v1], [{ op: 'rest', date: '2027-02-10', scope: 'after' }], { today, records: {} })
  v2.source = 'coach'
  const versions = [v1, v2]
  assert.equal(resolve(versions, '2027-02-17').day.type, 'rest')
  assert.equal(revertLast([v1], { today, records: {} }), null, '버전 하나면 없음')
  assert.equal(revertLast([v1, { ...v2, source: 'edit' }], { today, records: {} }), null, '맞춤 제안이 아니면 없음')
  const records = { '2027-02-17': { w0: '20' } }
  const v3 = revertLast(versions, { today, records })
  assert.equal(v3.source, 'revert')
  const after = [...versions, v3]
  assert.equal(resolve(after, '2027-02-10').day.type, 'cardio')
  assert.equal(resolve(after, '2027-02-17').day.type, 'rest', '기록한 날은 그대로')
  assert.equal(resolve(after, '2027-02-24').day.type, 'cardio')
})
