// 운동 환경 확장: 잠시 뺀 기구, 중량 범위, 메모 검사, 복사, 오늘의 환경. (exercise.md 2절)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newProfile, checkProfile, copyProfile, usableGear, maxKgFor, envFor } from '../web/src/domain/equipment.js'
import { byName, missingGear } from '../web/src/domain/exercises.js'
import { conditions, substitutes } from '../web/src/domain/recommend.js'
import { suggest } from '../web/src/domain/progress.js'

const gym = () => ({ ...newProfile({ name: '헬스장', place: 'gym' }, 1), id: 'env-gym' })
const home = () => ({ ...newProfile({ name: '집', place: 'home' }, 2), id: 'env-home', available: ['chair', 'dumbbell'] })

test('잠시 뺀 기구는 사용 가능해도 추천·대체 운동에 쓰지 않는다', () => {
  const p = { ...gym(), excluded: ['chest_press'] }
  assert.ok(p.available.includes('chest_press'))
  assert.ok(!usableGear(p).includes('chest_press'))
  const cond = conditions({ available: usableGear(p), mode: p.mode, level: 1 })
  const r = substitutes('벤치 스쿼트', 'dislike', cond)
  assert.ok(r.list.length)
  const subs = (substitutes('체스트프레스', 'dislike', cond).list || []).map(c => c.name)
  assert.ok(!subs.includes('인클라인 체스트프레스'), '같은 머신을 쓰는 종목도 빠짐')
  assert.deepEqual(missingGear(byName('체스트프레스'), usableGear(p)), [['chest_press']], '오늘 할 수 없는 칸')
  assert.deepEqual(missingGear(byName('체스트프레스'), p.available), [])
})

test('중량 범위: 최대 중량을 넘는 증량 대신 반복을 늘리고, 다시 시작 무게도 넘지 않는다', () => {
  const p = { ...home(), weights: { dumbbell: { min: '2', max: '10' } } }
  assert.equal(maxKgFor(byName('덤벨 레터럴 레이즈').gear, p), 10)
  assert.equal(maxKgFor(byName('체스트프레스').gear, p), null, '적지 않은 기구는 제한 없음')
  const h = [{ date: '2027-03-08', sets: [{ kg: 10, reps: 15 }, { kg: 10, reps: 15 }], planned: 2, reps: [10, 15], pain: false, fatigue: 2 },
    { date: '2027-03-05', sets: [{ kg: 10, reps: 15 }, { kg: 10, reps: 15 }], planned: 2, reps: [10, 15], pain: false, fatigue: 2 }]
  // 덤벨 증량 단위 2kg / 10kg = 20% 라 원래도 반복. 단위가 작은 머신으로 확인
  const m = h.map(s => ({ ...s, sets: s.sets.map(x => ({ ...x, kg: 40 })) }))
  assert.equal(suggest('체스트프레스', m, '2027-03-10').action, 'raise')
  const capped = suggest('체스트프레스', m, '2027-03-10', { maxKg: 40 })
  assert.equal(capped.action, 'reps')
  assert.equal(capped.cap, 40)
  assert.match(capped.text, /최대 중량이 40kg/)
  assert.equal(suggest('체스트프레스', m, '2027-03-10', { maxKg: 50 }).action, 'raise', '여유가 있으면 그대로 증량')
  const back = suggest('체스트프레스', [{ ...m[0], sets: [{ kg: 60, reps: 10 }] }], '2027-04-01', { maxKg: 40 })
  assert.equal(back.rule, 2)
  assert.equal(back.to, 40)
})

test('검사: 중량은 0~500kg, 최소가 최대보다 크면 안 되고, 메모는 200자까지', () => {
  const p = home()
  assert.deepEqual(checkProfile({ ...p, weights: { dumbbell: { min: '2', max: '20' } } }), [])
  assert.deepEqual(checkProfile({ ...p, weights: { dumbbell: { min: '20', max: '2' } } }), ['덤벨 최소 중량이 최대보다 커요.'])
  assert.deepEqual(checkProfile({ ...p, weights: { dumbbell: { max: '600' } } }), ['덤벨 중량은 0~500kg으로 적어 주세요.'])
  assert.deepEqual(checkProfile({ ...p, note: 'x'.repeat(201) }), ['메모는 200자 이내로 적어 주세요.'])
  const eq = { ...p, mode: 'equipment', available: ['chair', 'dumbbell'], excluded: ['dumbbell'] }
  assert.deepEqual(checkProfile(eq), ['기구 운동만 하려면 사용할 수 있는 기구를 하나 이상 골라 주세요.'], '잠시 뺀 기구는 쓸 수 없는 기구')
})

test('복사: 새 id와 겹치지 않는 이름, 원본과 배열·중량을 공유하지 않는다', () => {
  const p = { ...home(), excluded: ['dumbbell'], weights: { dumbbell: { max: '10' } }, note: '점프 금지' }
  const a = copyProfile(p, [p], 10)
  assert.notEqual(a.id, p.id)
  assert.equal(a.name, '집 복사본')
  assert.equal(a.note, '점프 금지')
  assert.equal(copyProfile(p, [p, a], 11).name, '집 복사본 2')
  a.available.push('band'); a.excluded.length = 0; a.weights.dumbbell.max = '20'
  assert.deepEqual(p.available, ['chair', 'dumbbell'])
  assert.deepEqual(p.excluded, ['dumbbell'])
  assert.equal(p.weights.dumbbell.max, '10')
})

test('오늘의 환경: 하루 기록에 고른 환경을 쓰고, 없거나 지운 환경이면 지금 쓰는 환경', () => {
  const meta = { envProfiles: [gym(), home()], envActive: 'env-gym' }
  assert.equal(envFor(meta, {}).id, 'env-gym')
  assert.equal(envFor(meta, undefined).id, 'env-gym')
  assert.equal(envFor(meta, { envToday: 'env-home' }).id, 'env-home')
  assert.equal(envFor(meta, { envToday: 'env-gone' }).id, 'env-gym')
  assert.equal(envFor({}, { envToday: 'env-home' }), null, '환경이 없으면 null')
})

test('장소 기타: 직접 적은 이름을 쓰고 20자까지, 기본 기구는 없다', async () => {
  const { placeLabel, defaultGear } = await import('../web/src/domain/equipment.js')
  const p = { ...newProfile({ name: '회사', place: 'other' }, 3), placeName: '회사 체력단련실' }
  assert.equal(placeLabel(p), '회사 체력단련실')
  assert.equal(placeLabel({ ...p, placeName: '  ' }), '기타')
  assert.equal(placeLabel(home()), '집')
  assert.deepEqual(defaultGear('other'), [])
  assert.deepEqual(checkProfile(p), [])
  assert.deepEqual(checkProfile({ ...p, placeName: 'x'.repeat(21) }), ['장소 이름은 20자 이내로 적어 주세요.'])
})

test('기구 카탈로그: 분류·영어 이름·사용법·주의가 모두 있고, 시설은 맨몸 운동에도 쓴다', async () => {
  const { EQUIPMENT, CATEGORIES, isFacility, defaultGear } = await import('../web/src/domain/equipment.js')
  const { gearFor } = await import('../web/src/domain/exercises.js')
  assert.ok(EQUIPMENT.length >= 29)
  assert.equal(new Set(EQUIPMENT.map(e => e.id)).size, EQUIPMENT.length, 'id 겹침 없음')
  for (const e of EQUIPMENT) {
    assert.ok(CATEGORIES[e.category], e.id)
    assert.ok(e.nameEn && e.howTo && e.cautions && e.img.startsWith('<svg'), e.id)
    assert.equal(e.household, e.category === 'household', e.id)
  }
  assert.ok(isFacility('pullup_bar') && isFacility('dip_bar') && !isFacility('dumbbell'))
  const hang = { required: [['pullup_bar']] }, lift = { required: [['dumbbell']] }
  assert.deepEqual(gearFor(hang, ['pullup_bar'], 'bodyweight'), ['pullup_bar'], '맨몸 + 철봉')
  assert.equal(gearFor(lift, ['dumbbell'], 'bodyweight'), null, '맨몸 모드에서 덤벨은 안 씀')
  assert.ok(!defaultGear('gym').includes('chair'), '헬스장 기본에 집 물건은 없음')
  assert.ok(defaultGear('gym').includes('rower'))
})
