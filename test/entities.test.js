// 엔티티 문서 규칙 (domain/entities.js), 백업에 담기
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TYPES, stableId, itemKey, parseKey, isItemField, isItemMap, listOf, create, tombstone } from '../web/src/domain/entities.js'
import { toBackup, parseBackup, isBackup, isField } from '../web/src/domain/migrate.js'

const ID = '3f2b8c1e-9d4a-4b6f-8e2a-1c5d7f9a0b3c'

test('키는 {종류}:{id}이고 모르는 종류나 위험한 id는 거부한다', () => {
  assert.deepEqual(parseKey('food:' + ID), { type: 'food', id: ID })
  for (const bad of ['food', 'food:', 'nope:' + ID, 'food:../etc', 'food:ABC', ':' + ID, 'food:a b', 'constructor:x', null])
    assert.equal(parseKey(bad), null, String(bad))
  assert.ok(Object.keys(TYPES).every(t => /^[a-z][a-zA-Z]{1,15}$/.test(t)), 'db/002 키 형식과 맞음')
})

test('정해진 id는 같은 입력이면 같고, 섭취·배치 id로 만들 수 있다', () => {
  const a = stableId('consume', ID, ID), b = stableId('consume', ID, ID)
  assert.equal(a, b)
  assert.ok(parseKey(itemKey('move', a)))
  assert.throws(() => stableId('bad/char'))
})

test('필드 검사: 이름 형식, 크기, 지우기 표시는 true만', () => {
  const key = 'food:' + ID
  assert.ok(isItemField(key, 'name', '즉석밥'))
  assert.ok(isItemField(key, 'kcal', 0), '0은 실제 값')
  assert.ok(isItemField(key, 'kcal', null), 'null은 필드 지우기(미입력)')
  assert.ok(isItemField(key, 'deleted', true))
  assert.equal(isItemField(key, 'deleted', false), false)
  for (const f of ['__proto__', 'constructor', '1abc', 'a-b', '', 'x'.repeat(65)]) assert.equal(isItemField(key, f, 1), false, f)
  assert.equal(isItemField(key, 'note', 'x'.repeat(20001)), false)
  assert.equal(isItemField(key, 'n', Infinity), false)
  assert.equal(isField('item', 'name', '밥', key), true, '서버가 쓰는 isField와 같은 결과')
  assert.equal(isField('item', 'name', '밥', 'nope:x'), false)
})

test('만들기는 빈 칸을 넣지 않고 at을 붙이며, 목록은 지운 문서를 빼고 만든 순서로', () => {
  const a = create('food', { name: '달걀', kcal: '', protein: 6 }, { id: 'a', at: '2026-12-21T01:00:00Z' })
  const b = create('food', { name: '밥' }, { id: 'b', at: '2026-12-21T00:00:00Z' })
  const c = create('food', { name: '지운 것' }, { id: 'c', at: '2026-12-21T02:00:00Z' })
  assert.deepEqual(a.fields, { at: '2026-12-21T01:00:00Z', name: '달걀', protein: 6 })
  const items = { [a.key]: a.fields, [b.key]: b.fields, [c.key]: { ...c.fields, ...tombstone('x') }, ['txn:z']: { at: '1' } }
  assert.deepEqual(listOf(items, 'food').map(x => x.id), ['b', 'a'])
  assert.throws(() => create('nope', {}))
})

test('백업에 엔티티 문서(지운 표시 포함)가 들어가고 그대로 복원된다', () => {
  const items = { ['food:' + ID]: { at: '2026-12-21', name: '밥', kcal: 315 }, ['txn:' + ID]: { at: '2026-12-21', deleted: true } }
  const file = JSON.parse(JSON.stringify(toBackup({ days: {}, meta: {}, plans: [], items }, '2026-12-21T00:00:00Z')))
  assert.ok(isBackup(file))
  assert.deepEqual(parseBackup(file, []).items, items)
  assert.ok(isItemMap(items))
  assert.equal(isBackup({ ...file, items: { 'nope:x': { a: 1 } } }), false)
  const old = { ...file }; delete old.items
  assert.ok(isBackup(old), 'items가 없는 이전 백업도 받음')
  assert.deepEqual(parseBackup(old, []).items, {})
})

// 내 정보 확장 (PRF-08~10, GOL-04)
import { fatFigures, baseGoal, GOALS } from '../web/src/domain/nutrition.js'
import { listFrom, allergiesOf, lifeProblems, workdaysOf } from '../web/src/domain/life.js'

test('체지방률과 체지방량은 서로 계산되고, 입력한 쪽만 측정값', () => {
  const a = fatFigures({ kg: '80', bodyFat: '25' })
  assert.deepEqual([a.fatKg, a.leanKg, a.measured], [20, 60, { pct: true, fatKg: false }])
  const b = fatFigures({ kg: 80, fatKg: 16 })
  assert.deepEqual([b.pct, b.measured], [20, { pct: false, fatKg: true }])
  const c = fatFigures({ kg: 80, bodyFat: 25, fatKg: 19 })
  assert.deepEqual([c.pct, c.fatKg, c.measured], [25, 19, { pct: true, fatKg: true }], '둘 다 있으면 둘 다 그대로')
  assert.equal(fatFigures({ kg: 80 }), null)
  assert.equal(fatFigures({ bodyFat: 20 }), null)
  assert.equal(fatFigures({ kg: 80, fatKg: 90 }), null, '체중보다 큰 체지방량은 무시')
})

test('새 목표는 기존 계산 중 하나를 쓰고, 예전 저장값은 그대로 이어진다', () => {
  assert.deepEqual(['lose', 'fatLoss', 'maintain', 'fitness', 'gain', 'strength', 'custom'].map(baseGoal), ['lose', 'lose', 'maintain', 'fitness', 'gain', 'gain', 'maintain'])
  for (const k of ['lose', 'maintain', 'fitness', 'gain']) assert.ok(GOALS[k], '예전 키 ' + k)
  assert.equal(baseGoal(undefined), undefined)
})

test('생활 환경·식품 제한: 목록 정리, 알레르기 합치기, 입력 검사', () => {
  assert.deepEqual(listFrom(' 오이, 가지 ,오이\n고수、 '), ['오이', '가지', '고수'])
  assert.deepEqual(listFrom(''), [])
  assert.deepEqual(allergiesOf({ al_땅콩: true, al_우유: false, allergyOther: '키위, 땅콩' }), ['땅콩', '키위'])
  assert.deepEqual(lifeProblems({}), [])
  assert.deepEqual(lifeProblems({ wake: '07:00', foodBudget: '400000', livingBudget: '1500000' }), [])
  assert.equal(lifeProblems({ wake: '7시' }).length, 1)
  assert.equal(lifeProblems({ foodBudget: '-1' }).length, 1)
  assert.equal(lifeProblems({ foodBudget: '12.5' }).length, 1)
  assert.match(lifeProblems({ foodBudget: '900000', livingBudget: '500000' })[0], /생활비보다/)
  assert.deepEqual(workdaysOf({ w0: true, w4: true, w6: false }), [0, 4])
})
