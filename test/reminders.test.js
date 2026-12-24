import test from 'node:test'
import assert from 'node:assert/strict'
import { readSettings, dueReminders, kstTime, REMINDERS } from '../web/src/domain/reminders.js'

const today = '2027-01-05', strength = { type: 'strength', items: [{ name: '레그프레스', sets: 2 }] }, rest = { type: 'rest', items: [] }
const on = Object.fromEntries(REMINDERS.map(r => [r.id, { on: true, time: r.time }]))
const ids = x => dueReminders({ settings: on, today, day: strength, ...x }).map(r => r.id)

test('알림 설정: 처음에는 모두 꺼짐, 잘못된 값은 기본값', () => {
  assert.ok(Object.values(readSettings(null)).every(s => !s.on))
  assert.deepEqual(readSettings({ weight: { on: true, time: '25:00' }, food: { on: 'yes', time: '20:15' }, x: {} }),
    { weight: { on: true, time: '07:30' }, workout: { on: false, time: '19:00' }, food: { on: false, time: '20:15' } })
})

test('알림: 정한 시각부터 3시간 동안, 꺼졌거나 오늘 닫은 것은 빼기', () => {
  assert.deepEqual(ids({ time: '07:29' }), [])
  assert.deepEqual(ids({ time: '07:30' }), ['weight'])
  assert.deepEqual(ids({ time: '10:30' }), ['weight'])
  assert.deepEqual(ids({ time: '10:31' }), [])
  assert.deepEqual(ids({ time: '21:00' }), ['workout', 'food'])
  assert.deepEqual(ids({ time: '21:00', closed: ['workout'] }), ['food'])
  assert.deepEqual(ids({ time: '21:00', settings: readSettings(null) }), [])
})

test('알림: 기록했거나 쉬는 날이거나 계획 기간이 아니면 알리지 않음', () => {
  assert.deepEqual(ids({ time: '08:00', entry: { kg: '70' } }), [])
  assert.deepEqual(ids({ time: '21:00', entry: { status: 'skip', foodDone: true } }), [])
  assert.deepEqual(ids({ time: '21:00', day: rest }), ['food'])
  assert.deepEqual(ids({ time: '21:00', day: null }), [])
})

test('한국 시간으로 계산(자정은 00:00)', () => {
  assert.equal(kstTime(new Date('2027-01-04T15:00:00Z')), '00:00')
  assert.equal(kstTime(new Date('2027-01-04T22:30:00Z')), '07:30')
})
