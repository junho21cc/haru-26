// 계획 시작일 옮기기(PLN-02): 기록이 없으면 전체를, 있으면 남은 계획만 옮긴다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { movePlan, planStart, versionsOf, resolve, timeline, legacyDates, applyEdits, row, MOVE_RANGE } from '../web/src/domain/plan.js'
import { addDays, daysBetween } from '../web/src/domain/dates.js'
import { isField } from '../web/src/domain/migrate.js'
import { S, dates, months, mon, budgetRow, noteKey, setPlans } from '../web/src/state.js'

const base = versionsOf(), titleOf = (v, d) => resolve(v, d)?.day.title
const strip = d => { const { ...x } = d; return x }

test('시작 전: 오늘로 당기면 계획 전체가 그대로 옮겨진다', () => {
  const today = '2026-12-25', r = movePlan(base, today, { today })
  assert.equal(r.mode, 'all')
  assert.equal(r.plans.length, 1)
  const tl = timeline(r.plans)
  assert.equal(tl.length, legacyDates.length)
  assert.deepEqual([tl[0], tl.at(-1), r.end], [today, addDays(today, legacyDates.length - 1), addDays(today, legacyDates.length - 1)])
  tl.forEach((d, k) => assert.deepEqual(strip(resolve(r.plans, d).day), resolve(base, legacyDates[k]).day))
  assert.equal(row(resolve(r.plans, today).day, today, 0)[0], today, '화면 행의 날짜도 새 날짜')
  assert.ok(isField('plans', 'list', r.plans), '저장·동기화가 받는 형식')
  assert.equal(planStart(r.plans, today), today)
})

test('시작 전: 늦추기, 지난 날로 정하기, 다시 옮기기', () => {
  const today = '2026-12-25'
  const late = movePlan(base, '2027-02-01', { today })
  assert.equal(timeline(late.plans)[0], '2027-02-01', '예전 시작일이 남지 않음')
  assert.equal(timeline(movePlan(base, '2026-12-20', { today }).plans)[0], '2026-12-20')
  const back = movePlan(late.plans, '2027-01-01', { today })
  assert.deepEqual(timeline(back.plans), legacyDates)
  assert.equal(back.plans[0].v, 3)
})

test('기록이 있으면 지난 날은 그대로, 남은 계획만 미루고 사이는 쉬는 날', () => {
  const today = '2027-01-06', records = { '2027-01-01': { w00: '20', r00: '10' }, '2027-01-06': { kg: '70' } }
  const r = movePlan(base, '2027-01-13', { today, records })
  assert.equal(r.mode, 'rest')
  for (const d of legacyDates.filter(d => d < today)) assert.deepEqual(resolve(r.plans, d), resolve(base, d))
  for (let d = today; d < '2027-01-13'; d = addDays(d, 1)) assert.equal(resolve(r.plans, d).day.type, 'rest')
  assert.equal(titleOf(r.plans, '2027-01-13'), titleOf(base, today))
  assert.equal(timeline(r.plans).at(-1), addDays(legacyDates.at(-1), 7))
  assert.equal(planStart(r.plans, today), '2027-01-13')
  // 다시 당기면 미뤄 둔 쉬는 날이 쌓이지 않습니다.
  const again = movePlan(r.plans, '2027-01-08', { today, records })
  assert.equal(timeline(again.plans).at(-1), addDays(legacyDates.at(-1), 2))
  assert.equal(titleOf(again.plans, '2027-01-08'), titleOf(base, today))
  assert.ok(isField('plans', 'list', again.plans))
})

test('오늘 운동을 기록했으면 내일부터, 체중만 적었으면 새 기간 안에서 전체를 옮길 수 있다', () => {
  const today = '2027-01-03', done = { [today]: { status: 'done' } }
  const r = movePlan(base, '2027-01-10', { today, records: done })
  assert.equal(r.plans.at(-1).start, '2027-01-04')
  assert.equal(titleOf(r.plans, today), titleOf(base, today))
  assert.equal(titleOf(r.plans, '2027-01-10'), titleOf(base, '2027-01-04'))
  assert.equal(movePlan(base, '2027-01-02', { today, records: { [today]: { kg: '70' } } }).mode, 'all')
  assert.equal(movePlan(base, '2027-01-05', { today, records: { [today]: { kg: '70' } } }).mode, 'rest', '기록한 날이 계획 밖으로 빠지지 않게')
  assert.equal(movePlan(base, '2027-01-05', { today, records: { [today]: { kg: '', foods: [] } } }).mode, 'all', '빈 기록은 기록이 아님')
})

test('시작한 첫날에 미뤄도 새 시작일을 안다', () => {
  const today = '2027-01-01', r = movePlan(base, '2027-01-04', { today, records: { [today]: { kg: '70' } } })
  assert.equal(r.mode, 'rest')
  assert.equal(planStart(r.plans, today), '2027-01-04')
})

test('옮길 수 없는 경우를 알려 준다', () => {
  const today = '2027-01-06', records = { '2027-01-05': { min: '40' } }, err = (d, o = {}) => movePlan(base, d, { today, records, ...o }).error
  assert.match(err(''), /골라/)
  assert.match(err('2027-02-31'), /골라/)
  assert.match(err(addDays(today, MOVE_RANGE + 1)), /1년/)
  assert.match(err('2027-01-02'), /지난 날/)
  assert.match(err('2027-01-06'), /같아요/)
  assert.match(err('2027-08-10', { today: '2027-08-01', records: { '2027-05-01': { min: '3' } } }), /남은 계획/)
  assert.match(err(addDays(today, 300)), /길어져요/)
  assert.match(movePlan(base, '2027-01-01', { today: '2026-12-25' }).error, /같아요/)
})

test('고친 계획도 고친 내용 그대로 옮긴다', () => {
  const today = '2026-12-25', v = applyEdits(base, [{ op: 'rest', date: '2027-01-03' }], { today, records: {} })
  const r = movePlan([...base, v], today, { today })
  assert.equal(resolve(r.plans, addDays(today, daysBetween('2027-01-01', '2027-01-03'))).day.type, 'rest')
})

test('달 구분: 12월에 시작해도 6월과 섞이지 않고, 예전 메모 키는 그대로', () => {
  setPlans([])
  assert.deepEqual([mon(0), budgetRow(0)[0], budgetRow(0)[5], noteKey(0), noteKey(5)], [0, '1월', '1,393,620', 'plan0', 'plan5'])
  assert.deepEqual([months.at(-1), budgetRow(6)[5]], ['2027-07', ''], '7월 1일은 예산이 없는 달')
  setPlans(movePlan(base, '2026-12-25', { today: '2026-12-25' }).plans)
  assert.deepEqual(months, ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06'])
  assert.deepEqual([mon(0), mon(dates.length - 1), noteKey(0), noteKey(1)], [0, 6, 'plan202612', 'plan0'])
  assert.ok(isField('meta', noteKey(0), '메모', 'meta'))
  setPlans([]); assert.equal(S.plans.length, 0)
})
