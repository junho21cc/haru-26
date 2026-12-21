// 운동 환경 기반 추천: 기구 조건, 환경 프로필, 부족 설명, 대체 운동, 계획 보존.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EQUIPMENT, isHousehold, profilesOf, checkProfile, newProfile, defaultGear } from '../web/src/domain/equipment.js'
import { EXERCISES, byName, gearFor, blockedBy } from '../web/src/domain/exercises.js'
import { recommend, conditions, substitutes, explain } from '../web/src/domain/recommend.js'
import { versionsOf, applyEdits, planVersion, effective, itemHasRecord, expand, resolve } from '../web/src/domain/plan.js'
import { josa } from '../web/src/domain/text.js'

const input = (o = {}) => ({ age: 35, health: {}, goal: 'maintain', level: 1, weekdays: [0, 2, 4], minutes: 60, excluded: [], injuries: [], weeks: 4, start: '2027-03-01', ...o })
const names = r => r.draft.pattern.flatMap(s => s.items.map(i => i.name))

test('기구마다 이름·용도·주요 부위·그림이 있다', () => {
  for (const e of EQUIPMENT) {
    assert.ok(e.name && e.purpose && e.areas.length, e.id)
    assert.match(e.img, /^<svg/, e.id)
  }
})

test('종목마다 필수 기구의 기본·대체 기구와 선택 기구가 카탈로그에 있다', () => {
  const ids = new Set(EQUIPMENT.map(e => e.id))
  for (const e of EXERCISES) {
    for (const slot of e.required) for (const id of slot) assert.ok(ids.has(id), `${e.name} ${id}`)
    for (const id of e.optional) assert.ok(ids.has(id), `${e.name} ${id}`)
  }
})

test('필수 기구를 갖춘 종목만 후보가 된다. 대체 기구로도 채울 수 있다', () => {
  const hip = byName('힙쓰러스트')
  assert.equal(gearFor(hip, ['bench']), null, '덤벨이 없으면 안 됨')
  assert.deepEqual(gearFor(hip, ['chair', 'kettlebell']), ['chair', 'kettlebell'], '의자·케틀벨로 대체')
  assert.equal(blockedBy(byName('레그프레스'), { available: ['dumbbell'] }), 'gear')
})

test('맨몸 모드는 집 물건만, 기구 모드는 기구를 쓰는 종목만 고른다', () => {
  const all = EQUIPMENT.map(e => e.id)
  const body = recommend(input({ mode: 'bodyweight', available: all }))
  assert.equal(body.status, 'ok')
  for (const n of names(body)) assert.ok((gearFor(byName(n), all, 'bodyweight') || []).every(isHousehold), n)
  const gear = recommend(input({ mode: 'equipment', available: all }))
  assert.equal(gear.status, 'ok')
  for (const n of names(gear)) assert.ok(gearFor(byName(n), all, 'equipment').some(id => !isHousehold(id)), n)
})

test('쓰고 싶은 기구를 쓰는 종목을 먼저 고르고, 사용 가능하지 않으면 알려 준다', () => {
  const r = recommend(input({ mode: 'mixed', available: ['chair', 'dumbbell', 'band'], wanted: ['dumbbell', 'bike'] }))
  assert.equal(r.status, 'ok')
  assert.ok(names(r).some(n => byName(n).required.some(slot => slot.includes('dumbbell'))))
  assert.ok(r.warnings.some(w => w.includes('실내 자전거')))
  assert.deepEqual(r.draft.env.wanted, ['dumbbell', 'bike'])
})

test('종목이 부족하면 이유와 대안을 알려 준다', () => {
  const r = recommend(input({ mode: 'bodyweight', available: ['chair'] }))
  const pull = r.shortages.find(s => s.pattern === 'pull')
  assert.ok(pull, '당기기 부족')
  assert.ok(pull.counts.gear > 0)
  assert.ok(pull.tips.some(t => t.includes('밴드')))
  // 다쳤다고 한 부위를 쓰는 운동은 대안으로 권하지 않습니다.
  const ex = explain('push', conditions({ mode: 'mixed', available: [], injuries: ['shoulder'] }))
  assert.ok(!ex.tips.some(t => t.includes('어깨') && t.includes('빼기')))
})

test('예전 장소·기구 입력도 그대로 추천한다', () => {
  const r = recommend(input({ place: 'home', gear: [] }))
  assert.equal(r.status, 'ok')
  for (const n of names(r)) assert.ok(gearFor(byName(n), ['chair'], 'bodyweight'), n)
})

test('환경 프로필: 예전 값 옮기기, 검사, 모두 지운 뒤에는 다시 옮기지 않기', () => {
  const old = profilesOf({ env: { place: 'home', g_dumbbell: true, g_bench: true } })
  assert.equal(old.migrated, true)
  assert.deepEqual([...old.active.available].sort(), ['bench', 'chair', 'dumbbell'])
  assert.equal(profilesOf({ env: { place: 'home' }, envProfiles: [] }).active, null)
  const a = newProfile({ name: '집', place: 'home' }, 1), b = newProfile({ name: '집', place: 'gym' }, 2)
  assert.deepEqual(defaultGear('outdoor'), [])
  assert.ok(checkProfile(b, [a]).some(t => t.includes('이름')))
  assert.ok(checkProfile({ ...a, mode: 'equipment', available: ['chair'] }, []).length)
  const two = profilesOf({ envProfiles: [a, b], envActive: b.id })
  assert.equal(two.active.id, b.id)
})

test('대체 운동: 기구가 없거나 쓰는 중이면 그 기구를 쓰지 않는 종목, 없으면 이유', () => {
  const cond = conditions({ mode: 'mixed', available: EQUIPMENT.map(e => e.id), level: 2 })
  const busy = substitutes('레그프레스', 'busy', cond)
  assert.equal(busy.status, 'ok')
  for (const x of busy.list) {
    assert.equal(byName(x.name).pattern, 'squat')
    assert.ok(!(gearFor(byName(x.name), cond.available, cond.mode) || []).includes('leg_press'), x.name)
  }
  const none = substitutes('레그프레스', 'absent', conditions({ mode: 'equipment', available: ['leg_press'] }))
  assert.equal(none.status, 'none')
  assert.ok(none.tips.length)
})

test('오늘만 바꾸기는 그날 기록에만 남고 세트를 기록한 종목은 잠근다', () => {
  const day = { type: 'strength', title: 'A', items: [{ name: '레그프레스', sets: 2, reps: '8~12회' }, { name: '데드버그', sets: 2, reps: '6~10회' }], cardio: null }
  const eff = effective(day, { swap0: '의자 스쿼트' })
  assert.equal(eff.items[0].name, '의자 스쿼트')
  assert.equal(eff.items[0].orig, '레그프레스')
  assert.equal(day.items[0].name, '레그프레스', '계획은 그대로')
  assert.equal(effective(day, {}), day)
  assert.equal(itemHasRecord({ w01: '20' }, 0), true)
  assert.equal(itemHasRecord({ w11: '20', pain0: true }, 0), false)
})

test('앞으로도 바꾸기는 새 버전을 만들고, 지난 날·기록한 날·이미 있는 날은 그대로 둔다', () => {
  const draft = recommend(input({ mode: 'mixed', available: ['chair', 'dumbbell', 'band'], start: '2027-03-01', env: { id: 'e1', name: '집' } })).draft
  const versions = [...versionsOf(), planVersion(versionsOf(), draft, '2027-02-20', 'recommend')]
  assert.equal(versions.at(-1).env.name, '집', '확정한 계획에 환경 사본')
  const from = versions.at(-1).days[0].items[0].name
  const to = '의자 스쿼트'
  const records = { '2027-03-08': { w01: '10' } }
  const next = applyEdits(versions, [{ op: 'replaceAll', date: '2027-03-03', from, name: to }], { today: '2027-03-03', records })
  assert.ok(next)
  assert.equal(next.env.name, '집', '바꾼 버전도 환경 사본 유지')
  const all = [...versions, next]
  assert.equal(resolve(all, '2027-03-01').day.items[0].name, from, '지난 날')
  assert.equal(resolve(all, '2027-03-08').day.items[0].name, from, '기록한 날')
  for (const d of ['2027-03-05', '2027-03-10', '2027-03-15']) {
    const items = resolve(all, d).day.items.map(i => i.name)
    assert.ok(!items.includes(from) || items.includes(to), d)
    assert.equal(new Set(items).size, items.length, `중복 없음 ${d}`)
  }
  assert.ok(expand(draft).length)
})

test('조사: 받침 유무에 맞춘다', () => {
  assert.equal(josa('덤벨', '으로'), '덤벨로')
  assert.equal(josa('의자 스쿼트', '으로'), '의자 스쿼트로')
  assert.equal(josa('레그프레스', '을'), '레그프레스를')
  assert.equal(josa('케이블', '은'), '케이블은')
  assert.equal(josa('밴드 로우', '이'), '밴드 로우가')
})
