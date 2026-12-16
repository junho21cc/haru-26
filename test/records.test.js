import { test } from 'node:test'
import assert from 'node:assert/strict'
import { num, hasRecords, needsBackup, backupAge, lastSets, isDone, exercisesByDate } from '../web/src/domain/records.js'
import { kstDate, clampIndex, daysBetween } from '../web/src/domain/dates.js'
import { P } from '../web/src/data/plan-2027.js'
import { dates } from './fixtures.js'

test('한국 시간 자정을 기준으로 날짜가 바뀐다', () => {
  assert.equal(kstDate(new Date('2027-01-01T14:59:59Z')), '2027-01-01')
  assert.equal(kstDate(new Date('2027-01-01T15:00:00Z')), '2027-01-02')
})

test('계획 기간 밖이면 처음이나 끝 날짜를 고른다', () => {
  assert.equal(clampIndex(dates, '2026-12-16'), 0)
  assert.equal(clampIndex(dates, '2027-01-03'), 2)
  assert.equal(clampIndex(dates, '2028-01-01'), dates.length - 1)
  assert.equal(daysBetween('2027-01-01', '2027-03-01'), 59)
})

test('쉼표가 든 금액과 빈값을 숫자로 바꾼다', () => {
  assert.equal(num('12,500'), 12500)
  assert.equal(num(''), 0)
  assert.equal(num(undefined), 0)
})

test('백업 알림은 기록이 있고 7일 이상 지났을 때만', () => {
  const days = { '2027-01-01': { min: '30' } }
  assert.equal(hasRecords({ '2027-01-01': { min: '', warm: false } }), false)
  assert.equal(needsBackup({}, null, '2027-01-10'), false)
  assert.equal(needsBackup(days, null, '2027-01-10'), true)
  assert.equal(needsBackup(days, '2027-01-04', '2027-01-10'), false)
  assert.equal(needsBackup(days, '2027-01-03', '2027-01-10'), true)
  assert.equal(backupAge('2027-01-03', '2027-01-10'), 7)
})

test('같은 운동의 가장 최근 세트 기록을 찾는다', () => {
  const byDate = exercisesByDate(P.ex)
  const name = byDate[dates[0]][0]
  const later = dates.findIndex((d, j) => j > 0 && (byDate[d] || []).includes(name))
  const days = { [dates[0]]: { w00: '30', r00: '12', w01: '32.5' } }
  assert.deepEqual(lastSets({ dates, byDate, days, index: later, name }), { index: 0, sets: [['30', '12'], ['32.5', '']] })
  assert.equal(lastSets({ dates, byDate, days: {}, index: later, name }), null)
  assert.equal(lastSets({ dates, byDate, days, index: 0, name }), null, '오늘 기록은 지난 기록이 아님')
})

test('휴식일이 아니고 운동 시간이 있으면 출석', () => {
  assert.equal(isDone({ min: '30' }, '전신 A'), true)
  assert.equal(isDone({ min: '0' }, '전신 A'), false)
  assert.equal(isDone({ min: '30' }, '휴식'), false)
  assert.equal(isDone({}, '유산소'), false)
})
