import test from 'node:test'
import assert from 'node:assert/strict'
import { lastWeeks, weeklyReport, reportText, weeklyTrend } from '../web/src/domain/report.js'

const dates = Array.from({ length: 28 }, (_, i) => new Date(Date.UTC(2027, 0, 4 + i)).toISOString().slice(0, 10)) // 월요일 1/4부터
const strength = { type: 'strength', items: [{ name: '레그프레스', sets: 2 }] }, rest = { type: 'rest', items: [] }
const dayOf = d => ([0, 2, 4].includes((new Date(d).getUTCDay() + 6) % 7) ? strength : rest)
const more = { planOf: () => ({}), txns: [], cats: [] }

test('지난주: 오늘이 어느 요일이든 지난 월~일과 그 전 주', () => {
  assert.deepEqual(lastWeeks('2027-01-20'), { cur: ['2027-01-11', '2027-01-17'], prev: ['2027-01-04', '2027-01-10'] })
  assert.deepEqual(lastWeeks('2027-01-18'), lastWeeks('2027-01-24'))
})

test('지난주: 출석이 오르면 알리고, 모두 하면 칭찬 대신 사실로 적는다', () => {
  const days = {}
  for (const d of ['2027-01-04']) days[d] = { status: 'done' }
  for (const d of ['2027-01-11', '2027-01-13', '2027-01-15']) days[d] = { status: 'done' }
  const r = weeklyReport({ dates, dayOf, days, today: '2027-01-20' }, more)
  assert.equal(r.now.planned, 3); assert.equal(r.now.done, 3)
  assert.ok(r.notes.some(t => t.includes('출석률이') && t.includes('올랐어요')), r.notes.join())
  assert.ok(r.notes.includes('계획한 운동을 모두 했어요.'))
  const text = reportText(r)
  assert.match(text, /운동 출석 {2}3 \/ 3일 · 100% \(지지난주 33%\)/)
  assert.ok(!text.includes('체중'), '체중은 고를 때만')
  assert.match(reportText(r, { withBody: true }), /체중 {2}미기록/)
})

test('지난주: 계획 시작 전이면 비어 있고, 첫 주는 비교 없이', () => {
  assert.ok(weeklyReport({ dates, dayOf, days: {}, today: '2027-01-06' }, more).empty)
  const first = weeklyReport({ dates, dayOf, days: { '2027-01-04': { status: 'done' } }, today: '2027-01-12' }, more)
  assert.equal(first.before, null)
  assert.ok(!reportText(first).includes('지지난주'))
})

test('주별 추이: 계획 시작 뒤 마친 주만, 오래된 주부터, 값이 없으면 null', () => {
  const days = { '2027-01-04': { status: 'done' }, '2027-01-11': { status: 'done' }, '2027-01-13': { status: 'done' }, '2027-01-15': { status: 'done' } }
  const txns = [{ date: '2027-01-12', amount: 12000, cat: 'f', type: 'out' }]
  const t = weeklyTrend({ dates, dayOf, days, today: '2027-01-27' }, { ...more, txns, cats: [{ id: 'f', name: '식비', food: true }] })
  assert.deepEqual(t.map(w => w.from), ['2027-01-04', '2027-01-11', '2027-01-18'], '이번 주(1/25~)와 계획 전 주는 뺌')
  assert.deepEqual(t.map(w => Math.round(w.attendance * 100)), [33, 100, 0])
  assert.equal(t[0].kcal, null, '식단 기록을 마친 날 없음')
  assert.equal(t[0].food, null, '거래 없음')
  assert.deepEqual(weeklyTrend({ dates, dayOf, days, today: '2027-01-13' }, more), [], '마친 주가 하나뿐이면 비움')
})
