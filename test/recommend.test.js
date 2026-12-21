import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conditions, recommend, MIN_MINUTES } from '../web/src/domain/recommend.js'
import { expand, estimate, checkDraft } from '../web/src/domain/plan.js'
import { byName, gearFor, AREAS, EXERCISES } from '../web/src/domain/exercises.js'

const input = (o = {}) => ({ age: 35, health: {}, goal: 'maintain', level: 1, weekdays: [0, 2, 4], minutes: 60, place: 'gym', gear: [], excluded: [], injuries: [], weeks: 12, start: '2027-03-01', ...o })

test('기본 추천: 월·수·금 전신 A/B', () => {
  const r = recommend(input())
  assert.equal(r.status, 'ok')
  const p = r.draft.pattern
  assert.deepEqual(p.map(s => s.type), ['strength', 'rest', 'strength', 'rest', 'strength', 'rest', 'rest'])
  assert.deepEqual([p[0].title, p[2].title, p[4].title], ['전신 A', '전신 B', '전신 A'])
  assert.ok(r.reasons.length >= 2)
  assert.deepEqual(checkDraft(r.draft, '2027-02-01'), [])
})

test('같은 입력에는 같은 결과', () => {
  assert.deepEqual(recommend(input({ weekdays: [0, 1, 3, 5], level: 2 })), recommend(input({ weekdays: [0, 1, 3, 5], level: 2 })))
})

test('추천 제한 대상에게는 추천하지 않는다', () => {
  for (const health of [{ kidney: true }, { heart: true }, { pregnant: true }, { restricted: true }, { chestPain: true }]) {
    assert.equal(recommend(input({ health })).status, 'blocked', JSON.stringify(health))
  }
  assert.equal(recommend(input({ age: 18 })).status, 'blocked')
  assert.equal(recommend(input({ minutes: MIN_MINUTES - 1 })).status, 'blocked')
  const ed = recommend(input({ goal: 'lose', health: { eatingDisorder: true } }))
  assert.equal(ed.status, 'ok')
  assert.ok(ed.reasons.some(t => t.includes('감량 대신')))
})

test('빠진 정보를 알려 준다', () => {
  assert.deepEqual(recommend(input({ weekdays: [], place: '' })).missing, ['운동 가능한 요일', '장소'])
})

test('매일 운동을 고르면 하루는 쉬게 한다', () => {
  const r = recommend(input({ weekdays: [0, 1, 2, 3, 4, 5, 6] }))
  assert.equal(r.draft.pattern[6].type, 'rest')
})

// 무작위 프로필로 한도를 검사합니다. 시드를 고정해 같은 결과가 나옵니다.
function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) }

test('무작위 프로필 500개에서 기구·시간·제외·부상·휴식일 조건을 어기지 않는다', () => {
  const rand = rng(42), pickSome = (a, p) => a.filter(() => rand() < p)
  const names = EXERCISES.map(e => e.name), areas = Object.keys(AREAS)
  let ok = 0
  for (let k = 0; k < 500; k++) {
    const place = ['gym', 'home', 'outdoor'][Math.floor(rand() * 3)]
    const inp = input({
      place, gear: pickSome(['dumbbell', 'band', 'bench', 'bike', 'machine'], 0.5), level: rand() < 0.5 ? 1 : 2,
      goal: ['lose', 'maintain', 'fitness', 'gain'][Math.floor(rand() * 4)],
      weekdays: pickSome([0, 1, 2, 3, 4, 5, 6], 0.55), minutes: 25 + Math.floor(rand() * 70),
      excluded: pickSome(names, 0.15), injuries: pickSome(areas, 0.2), cardioMin: 5 + Math.floor(rand() * 60), weeks: 1 + Math.floor(rand() * 52),
    })
    const r = recommend(inp)
    if (r.status !== 'ok') continue
    ok++
    const cond = conditions(inp)
    const days = expand(r.draft)
    assert.ok(r.draft.pattern.some(s => s.type === 'rest'), '휴식일')
    r.draft.pattern.forEach((s, d) => { if (s.type !== 'rest') assert.ok(inp.weekdays.includes(d), '고른 요일만') })
    for (const day of days) {
      assert.ok(estimate(day) <= inp.minutes, `시간 ${estimate(day)} > ${inp.minutes}`)
      for (const name of [...day.items.map(i => i.name), ...(day.cardio ? [day.cardio.name] : [])]) {
        const e = byName(name)
        assert.ok(gearFor(e, cond.available, cond.mode) !== null, `기구 ${name}`)
        assert.ok(!inp.excluded.includes(name), `제외 ${name}`)
        assert.ok(!e.areas.some(a => inp.injuries.includes(a)), `부상 ${name}`)
        assert.ok(e.level <= inp.level, `난이도 ${name}`)
      }
    }
    // 전신 근력일은 연달아 오지 않습니다(일요일→월요일 포함).
    const full = r.draft.pattern.map((s, d) => s.title?.startsWith('전신') ? d : -1).filter(d => d >= 0)
    for (const a of full) for (const b of full) if (a !== b) assert.ok(Math.abs(a - b) !== 1 && Math.abs(a - b) !== 6, '연속 전신')
  }
  assert.ok(ok > 200, `추천이 나온 경우 ${ok}`)
})

test('집에서 기구가 없으면 맨몸 종목만', () => {
  const r = recommend(input({ place: 'home', gear: [] }))
  const names = r.draft.pattern.flatMap(s => s.items.map(i => i.name))
  assert.ok(names.length)
  for (const n of names) assert.ok(gearFor(byName(n), ['chair'], 'bodyweight') !== null, n)
})
