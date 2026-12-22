// 루틴 나누기 선택(전신·상하체·PPL)과 좋아하는 운동. (recommendation.md 루틴 선택)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recommend, SPLITS } from '../web/src/domain/recommend.js'
import { byName } from '../web/src/domain/exercises.js'

const base = (o = {}) => ({ age: 35, health: {}, goal: 'gain', level: 2, weekdays: [0, 1, 2, 3, 4, 5], minutes: 75, place: 'gym', excluded: [], injuries: [], weeks: 4, start: '2027-03-01', ...o })
const slots = r => r.draft.pattern.filter(s => s.type === 'strength')

test('PPL: 중급 주 6일이면 밀기·당기기·하체를 두 바퀴, 날마다 맞는 동작만', () => {
  const r = recommend(base({ split: 'ppl' }))
  assert.equal(r.status, 'ok')
  assert.deepEqual(slots(r).map(s => s.title), ['밀기', '당기기', '하체', '밀기', '당기기', '하체'])
  const pat = s => s.items.map(i => byName(i.name).pattern)
  const [push, pull, legs] = slots(r)
  assert.ok(pat(push).includes('push') && !pat(push).some(p => ['pull', 'squat', 'hinge'].includes(p)), pat(push).join())
  assert.ok(pat(pull).includes('pull') && !pat(pull).some(p => ['push', 'squat', 'hinge'].includes(p)), pat(pull).join())
  assert.ok(pat(legs).includes('squat') && pat(legs).includes('hinge') && !pat(legs).some(p => ['push', 'pull'].includes(p)), pat(legs).join())
  for (const i of legs.items.filter(i => byName(i.name).pattern === 'accessory')) assert.equal(byName(i.name).region, 'lower')
  assert.ok(r.reasons.some(t => t.includes('PPL')))
})

test('PPL: 주 3~5일은 한 바퀴(3일)만 근력, 나머지는 유산소', () => {
  const r = recommend(base({ split: 'ppl', weekdays: [0, 1, 2, 3, 4] }))
  assert.deepEqual(slots(r).map(s => s.title), ['밀기', '당기기', '하체'])
  assert.ok(r.draft.pattern.filter(s => s.type === 'cardio').length >= 1)
})

test('고른 분할이 조건에 맞지 않으면 알아서 정한 분할로 짜고 알려 준다', () => {
  const beginner = recommend(base({ split: 'ppl', level: 1 }))
  assert.ok(!slots(beginner).some(s => s.title === '밀기'))
  assert.ok(beginner.warnings.some(t => t.includes('밀기·당기기·하체(PPL)는 6개월 이상')), beginner.warnings.join('|'))
  const ul = recommend(base({ split: 'upperLower', weekdays: [0, 2, 4] }))
  assert.ok(ul.warnings.some(t => t.includes('상·하체 분할은')))
  assert.ok(slots(ul).every(s => s.title.startsWith('전신')))
})

test('전신을 고르면 중급 주 6일이어도 전신 3일, 이웃하지 않게', () => {
  const r = recommend(base({ split: 'full' }))
  const days = r.draft.pattern.map((s, d) => (s.type === 'strength' ? d : -1)).filter(d => d >= 0)
  assert.equal(days.length, 3)
  assert.ok(days.every((d, k) => k === 0 || d - days[k - 1] > 1), days.join())
  assert.ok(slots(r).every(s => s.title.startsWith('전신')))
})

test('알아서는 예전과 같고, 좋아하는 운동을 먼저 넣고 이유를 남긴다', () => {
  assert.deepEqual(recommend(base({ split: 'auto' })).draft.pattern, recommend(base()).draft.pattern)
  assert.ok(Object.keys(SPLITS).includes('auto'))
  const plain = recommend(base({ weekdays: [0, 2, 4], goal: 'maintain' }))
  const names = plain.draft.pattern.flatMap(s => s.items.map(i => i.name))
  const pick = ['인클라인 체스트프레스', '체스트프레스', '덤벨 벤치프레스'].find(n => byName(n) && !names.includes(n))
  assert.ok(pick, '아직 안 들어간 밀기 종목')
  const liked = recommend(base({ weekdays: [0, 2, 4], goal: 'maintain', preferred: [pick] }))
  assert.ok(liked.draft.pattern.some(s => s.items.some(i => i.name === pick)))
  assert.ok(liked.reasons.some(t => t.includes(`좋아하는 운동(${pick})`)))
})

test('근육 정보: 유산소를 뺀 모든 종목에 주로 쓰는 근육이 있고, 이름이 있는 근육만 쓴다', async () => {
  const { EXERCISES, MUSCLES, muscleText } = await import('../web/src/domain/exercises.js')
  for (const e of EXERCISES) {
    if (e.pattern === 'cardio') { assert.deepEqual(e.primary, [], e.name); continue }
    assert.ok(e.primary.length, e.name)
    for (const m of [...e.primary, ...e.secondary]) assert.ok(MUSCLES[m], `${e.name}: ${m}`)
    assert.ok(!e.secondary.some(m => e.primary.includes(m)), `${e.name}: 주·보조 겹침`)
  }
  assert.equal(muscleText(byName('체스트프레스')), '주로 쓰는 근육 가슴 · 함께 쓰는 근육 삼두(팔 뒤), 어깨')
  assert.equal(muscleText(byName('평지 걷기')), '')
})

test('부위별 4분할: 중급 주 4일+, 날마다 그 부위를 주로 쓰는 종목, 부위마다 주 1회라는 경고', () => {
  const r = recommend(base({ split: 'body' }))
  assert.deepEqual(slots(r).map(s => s.title), ['가슴·삼두', '등·이두', '하체', '어깨·몸통'])
  const prim = s => s.items.map(i => byName(i.name).primary).flat()
  const [chest, back, legs, sh] = slots(r)
  assert.ok(prim(chest).includes('chest') && prim(chest).includes('triceps'), prim(chest).join())
  assert.ok(prim(back).includes('back') && prim(back).includes('biceps'), prim(back).join())
  assert.ok(prim(legs).includes('quads') && prim(legs).includes('hamstrings'), prim(legs).join())
  assert.ok(prim(sh).includes('shoulders') && prim(sh).includes('core'), prim(sh).join())
  assert.ok(!prim(chest).some(m => ['back', 'quads', 'hamstrings'].includes(m)))
  assert.ok(r.warnings.some(t => t.includes('부위마다 주 1회')))
  const few = recommend(base({ split: 'body', weekdays: [0, 2, 4] }))
  assert.ok(few.warnings.some(t => t.includes('부위별 4분할은')))
  assert.ok(!slots(few).some(s => s.title === '가슴·삼두'))
})

test('호흡과 자주 하는 실수: 모든 종목에 있고, 근력은 숨 참지 않기 안내', async () => {
  const { EXERCISES } = await import('../web/src/domain/exercises.js')
  for (const e of EXERCISES) {
    assert.ok(e.breathing, e.name)
    assert.ok(e.mistakes.length >= 2 && e.mistakes.length <= 3, e.name)
    if (!['cardio'].includes(e.pattern)) assert.match(e.breathing, /숨을 (오래 )?참지/, e.name)
  }
  assert.match(byName('체스트프레스').breathing, /힘을 줄 때.*내쉬/)
})
