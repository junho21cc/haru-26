import test from 'node:test'
import assert from 'node:assert/strict'
import { lastWeeks, weeklyReport, reportText } from '../web/src/domain/report.js'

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
