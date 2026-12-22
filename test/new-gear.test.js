import test from 'node:test'
import assert from 'node:assert/strict'
import { EXERCISES, byName } from '../web/src/domain/exercises.js'
import { EQUIPMENT, defaultGear } from '../web/src/domain/equipment.js'
import { recommend } from '../web/src/domain/recommend.js'

const base = o => ({ age: 35, health: {}, goal: 'gain', level: 2, weekdays: [0, 2, 4], minutes: 75, place: 'gym', excluded: [], injuries: [], weeks: 4, start: '2027-03-01', ...o })
const names = r => r.draft.pattern.flatMap(s => s.items.map(i => i.name))

test('새 기구: 폼롤러를 뺀 모든 기구를 쓰는 종목이 있다', () => {
  const used = new Set(EXERCISES.flatMap(e => [...e.required.flat(), ...e.optional]))
  assert.deepEqual(EQUIPMENT.filter(q => !used.has(q.id)).map(q => q.id), ['foam_roller'])
  for (const n of ['바벨 백스쿼트', '풀업', '로잉머신']) assert.equal(byName(n).guide[0], n)
})

test('새 기구: 기본 헬스장 추천은 그대로이고, 쓰고 싶은 기구를 고르면 그 종목이 먼저 온다', () => {
  const plain = names(recommend(base({ available: defaultGear('gym'), mode: 'mixed' })))
  assert.ok(!plain.some(n => n.startsWith('바벨')), plain.join())
  const want = names(recommend(base({ available: defaultGear('gym'), mode: 'mixed', wanted: ['barbell'] })))
  assert.ok(want.includes('바벨 백스쿼트') && want.includes('바벨 벤치프레스'), want.join())
})

test('새 기구: 맨몸 운동 + 철봉이면 중급은 풀업, 초보는 넣지 않는다', () => {
  const env = { available: ['pullup_bar', 'mat', 'chair'], mode: 'bodyweight', place: 'home' }
  assert.ok(names(recommend(base(env))).includes('풀업'))
  assert.ok(!names(recommend(base({ ...env, level: 1 }))).includes('풀업'))
  assert.ok(!names(recommend(base({ ...env, injuries: ['shoulder'] }))).includes('풀업'), '어깨 불편이면 뺌')
})
