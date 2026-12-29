import test from 'node:test'
import assert from 'node:assert/strict'
import { readSettings, dueReminders, kstTime, REMINDERS, remindersToIcs } from '../web/src/domain/reminders.js'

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

const plan = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10))
const monThu = d => [1, 4].includes(new Date(d + 'T00:00:00Z').getUTCDay())
const ics = x => remindersToIcs({ settings: on, dates: plan, today, isWorkout: monThu, now: new Date('2027-01-05T00:00:00Z'), ...x })

test('캘린더 파일: 켠 알림만, 운동은 운동하는 요일만, 계획 마지막 날까지', () => {
  const s = ics()
  assert.equal(s.match(/BEGIN:VEVENT/g).length, 3)
  assert.equal(s.match(/BEGIN:VALARM/g).length, 3)
  assert.match(s, /DTSTART;TZID=Asia\/Seoul:20270105T073000\r\n/)
  // 첫 일정은 오늘(화) 다음에 오는 운동하는 날(목)입니다. 끝은 한국 시간 3월 1일 23:59:59
  assert.match(s, /DTSTART;TZID=Asia\/Seoul:20270107T190000\r\nDURATION:PT5M\r\nRRULE:FREQ=WEEKLY;BYDAY=MO,TH;UNTIL=20270301T145959Z\r\n/)
  const one = ics({ settings: { ...readSettings(null), food: { on: true, time: '20:15' } } })
  assert.equal(one.match(/BEGIN:VEVENT/g).length, 1)
  assert.match(one, /T201500\r\n[\s\S]*RRULE:FREQ=DAILY;/)
})

test('캘린더 파일: 계획 전이면 첫날부터, 넣을 것이 없으면 없음', () => {
  assert.match(ics({ today: '2026-12-29' }), /:20270101T073000\r\n/)
  assert.equal(ics({ today: '2027-06-01' }), null)
  assert.equal(ics({ settings: readSettings(null) }), null)
  assert.equal(ics({ settings: { ...readSettings(null), workout: { on: true, time: '19:00' } }, isWorkout: () => false }), null)
})

test('캘린더 파일: 줄 끝은 CRLF, 한 줄은 75바이트 이하, UID는 다시 만들어도 같음', () => {
  const s = ics(), uid = x => x.match(/UID:.*/g)
  assert.ok(!/[^\r]\n/.test(s))
  assert.ok(s.split('\r\n').every(l => Buffer.byteLength(l) <= 75))
  assert.deepEqual(uid(ics({ now: new Date('2027-01-06T00:00:00Z') })), uid(s))
})
