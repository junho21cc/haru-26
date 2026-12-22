// 대체 이유(고장·쉬움·통증·시간)와 범위(이번 주만·오늘만 세트 줄이기). 운동 트랙 확장
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EQUIPMENT, defaultGear } from '../web/src/domain/equipment.js'
import { byName, gearFor } from '../web/src/domain/exercises.js'
import { recommend, conditions, substitutes } from '../web/src/domain/recommend.js'
import { versionsOf, applyEdits, planVersion, effective, resolve } from '../web/src/domain/plan.js'
import { setCount } from '../web/src/domain/log.js'

const all = conditions({ mode: 'mixed', available: EQUIPMENT.map(e => e.id), level: 2 })

test('통증: 대체 운동을 자동으로 내지 않고 중단 안내, 원할 때만 그 부위를 쓰지 않는 종목', () => {
  const r = substitutes('레그프레스', 'pain', all)
  assert.equal(r.status, 'pain')
  assert.deepEqual(r.areas, ['knee'])
  assert.ok(r.tips[0].includes('멈추'))
  assert.equal(r.list, undefined, '후보 없음')
  // 스쿼트 패턴은 모두 무릎을 써서, 무릎을 빼면 대체가 없다
  const after = substitutes('레그프레스', 'pain', all, { afterPain: true })
  if (after.status === 'ok') for (const x of after.list) assert.ok(!byName(x.name).areas.includes('knee'), x.name)
  else assert.ok(after.tips[0].includes('쉬세요'))
})

test('고장: 그 기구를 쓰지 않는 종목과 환경에서 뺄 기구', () => {
  const r = substitutes('레그프레스', 'broken', all)
  assert.equal(r.status, 'ok')
  assert.deepEqual(r.gear, ['leg_press'])
  for (const x of r.list) assert.ok(!(gearFor(byName(x.name), all.available, all.mode) || []).includes('leg_press'), x.name)
})

test('너무 쉬움: 더 어렵거나 부하가 큰 종목, 세트·반복 늘리기 안내', () => {
  const r = substitutes('의자 스쿼트', 'easy', all)
  assert.equal(r.status, 'ok')
  assert.ok(r.tips[0].includes('세트'))
  const cur = byName('의자 스쿼트')
  for (const x of r.list) assert.ok(byName(x.name).level >= cur.level, x.name)
  const none = substitutes('의자 스쿼트', 'easy', conditions({ mode: 'bodyweight', available: ['chair'], level: 1 }))
  assert.equal(none.status, 'none')
  assert.ok(none.tips[0].includes('세트'))
})

test('시간 부족: 대체 대신 오늘만 세트 줄이기, 계획과 세트 수는 그날만', () => {
  assert.equal(substitutes('레그프레스', 'time', all).status, 'time')
  const day = { type: 'strength', title: 'A', items: [{ name: '레그프레스', sets: 3, reps: '8~12회' }, { name: '데드버그', sets: 2, reps: '6~10회' }], cardio: null }
  const eff = effective(day, { sets0: '1' })
  assert.equal(eff.items[0].sets, 1)
  assert.equal(eff.items[0].fullSets, 3)
  assert.equal(day.items[0].sets, 3, '계획은 그대로')
  assert.equal(setCount({ c00: true }, eff).planned, 3, '1 + 2세트')
  assert.equal(effective(day, { sets0: '5' }).items[0].sets, 3, '늘리지는 않음')
  assert.equal(effective(day, { sets0: '' }), day)
})

test('이번 주만: 기간 안에서만 바뀌고 끝나면 원래 계획으로 돌아온다', () => {
  const draft = recommend({ age: 35, health: {}, goal: 'maintain', level: 1, weekdays: [0, 2, 4], minutes: 60, excluded: [], injuries: [], weeks: 4, start: '2027-03-01', mode: 'mixed', available: defaultGear('home') }).draft
  const versions = [...versionsOf(), planVersion(versionsOf(), draft, '2027-02-20', 'recommend')]
  const from = versions.at(-1).days[0].items[0].name
  const to = byName(from).pattern === 'squat' && from !== '의자 스쿼트' ? '의자 스쿼트' : '벽 푸시업'
  const next = applyEdits(versions, [{ op: 'replaceAll', date: '2027-03-01', from, name: to, until: '2027-03-07' }], { today: '2027-03-01', records: {} })
  assert.ok(next)
  const list = [...versions, next]
  const has = (d, n) => resolve(list, d).day.items.some(i => i.name === n)
  const days = Array.from({ length: 21 }, (_, i) => new Date(Date.parse('2027-03-01') + i * 864e5).toISOString().slice(0, 10))
  const before = days.filter(d => d <= '2027-03-07' && resolve(versions, d).day.items.some(i => i.name === from))
  const after = days.filter(d => d > '2027-03-07' && resolve(versions, d).day.items.some(i => i.name === from))
  assert.ok(before.length && after.length)
  for (const d of before) assert.ok(!has(d, from) && has(d, to), `기간 안 ${d}`)
  for (const d of after) assert.ok(has(d, from), `기간 뒤 원래대로 ${d}`)
})

test('정한 날까지: 오늘~84일 뒤만 되고, 그 날 다음부터 원래 종목', async () => {
  const { checkUntil } = await import('../web/src/domain/plan.js')
  const T = '2027-03-03'
  assert.equal(checkUntil('', T), '언제까지 바꿀지 날짜를 골라 주세요.')
  assert.equal(checkUntil('2027-03-02', T), '오늘이나 그 뒤 날짜를 골라 주세요.')
  assert.equal(checkUntil(T, T), '')
  assert.equal(checkUntil('2027-05-26', T), '', '84일 뒤')
  assert.match(checkUntil('2027-05-27', T), /12주 안/)
})
