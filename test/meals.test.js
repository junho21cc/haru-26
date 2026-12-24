import { test } from 'node:test'
import assert from 'node:assert/strict'
import { slots, stateKey, slotState, slotProblems, diets, dietFor, nextDiet, planned, editTarget, withSlotItems, plannedSum } from '../web/src/domain/meals.js'
import { intake, copyMeals } from '../web/src/domain/log.js'
import { isField } from '../web/src/domain/migrate.js'
import { isItemKey } from '../web/src/domain/entities.js'

test('끼니: 기본 3개, 간식·운동 전후는 켜야 보임, 직접 만든 끼니와 숨기기', () => {
  assert.deepEqual(slots({}).map(s => s.id), ['meal0', 'meal1', 'meal2'])
  const items = {
    'slot:snack': { on: true },
    'slot:meal0': { name: '첫 끼', on: false }, // 기본 끼니는 끌 수 없고 이름만
    'slot:x1': { name: '야식', sort: 100, on: true },
    'slot:x2': { name: '숨김', sort: 101, on: false },
    'slot:x3': { name: '지움', deleted: true },
  }
  assert.deepEqual(slots(items).map(s => [s.id, s.name]), [['meal0', '첫 끼'], ['meal1', '점심'], ['meal2', '저녁'], ['snack', '간식'], ['x1', '야식']])
  assert.equal(slots(items, { all: true }).length, 8, '꺼진 운동 전·후와 숨긴 끼니 포함, 지운 것 제외')
  assert.deepEqual(slotProblems('야식', slots(items, { all: true })), ['같은 이름의 끼니가 있어요.'])
  assert.deepEqual(slotProblems(' ', []), ['끼니 이름을 입력하세요.'])
})

test('끼니 상태 키: 기본 3개는 예전 키, 나머지는 meal_{id}. 서버 필드 검사 통과', () => {
  assert.equal(stateKey('meal1'), 'meal1')
  assert.equal(stateKey('snack'), 'meal_snack')
  assert.equal(slotState({ 'time12:00': true }, 'meal1'), 'plan', '이전 앱 끼니 체크')
  assert.equal(slotState({ meal_snack: 'skip' }, 'snack'), 'skip')
  assert.ok(isField('day', 'meal_8f14e45f-ceea-467f-a0e6-d1b3e8a1f2c3', 'plan'))
  assert.ok(isItemKey('slot:snack') && isItemKey('diet:abc'))
  assert.deepEqual(copyMeals({ meal0: 'plan', meal_snack: 'changed', meal_pre: '' }), { meal0: 'plan', meal_snack: 'changed' })
})

const D = {
  'diet:a': { name: '내 식단', from: '2027-01-04', d0: { meal0: [{ name: '오트밀', amount: '50', unit: 'g', kcal: 190, protein: 7 }] } },
  'diet:b': { name: '내 식단', from: '2027-01-11', d0: { meal0: [{ name: '달걀', amount: '2', unit: '개', kcal: 150, protein: '' }] } },
  'diet:c': { from: '2027-01-20', off: true },
  'diet:z': { from: '2027-01-25', deleted: true },
}

test('식단 버전: 그날 이전에 시작한 가장 늦은 버전, 그만 쓰기, 지운 버전 제외', () => {
  assert.equal(dietFor(D, '2027-01-03'), null)
  assert.equal(dietFor(D, '2027-01-04').key, 'diet:a', '1/4(월)')
  assert.equal(dietFor(D, '2027-01-10').key, 'diet:a')
  assert.equal(dietFor(D, '2027-01-11').key, 'diet:b')
  assert.equal(dietFor(D, '2027-01-26'), null, '1/20부터 그만 씀')
  assert.equal(nextDiet(D, '2027-01-12').key, 'diet:c')
  assert.deepEqual(diets(D).map(d => d.key), ['diet:a', 'diet:b', 'diet:c'])
  assert.equal(planned(dietFor(D, '2027-01-04'), '2027-01-04', 'meal0')[0].name, '오트밀', '월요일 = d0')
  assert.deepEqual(planned(dietFor(D, '2027-01-05'), '2027-01-05', 'meal0'), [], '화요일 계획 없음')
})

test('이미 시작한 식단을 고치면 오늘부터 새 버전(지난 날 계획은 그대로)', () => {
  const t = editTarget(D, '2027-01-14')
  assert.equal(t.key, null)
  assert.equal(t.fields.from, '2027-01-14')
  assert.equal(t.fields.d0.meal0[0].name, '달걀', '지금 버전을 복사')
  t.fields.d0.meal0[0].name = '바뀜'
  assert.equal(D['diet:b'].d0.meal0[0].name, '달걀', '복사본이라 원래 버전은 그대로')
  assert.equal(editTarget(D, '2027-01-11').key, 'diet:b', '오늘 시작한 버전은 그대로 고침')
  assert.deepEqual(withSlotItems({ d0: { meal0: [1] } }, 'd0', 'meal0', []), null, '빈 요일은 필드를 지움')
  assert.deepEqual(withSlotItems({ d0: { meal0: [1] } }, 'd0', 'snack', [2]), { meal0: [1], snack: [2] })
  assert.deepEqual(plannedSum(D['diet:b'].d0.meal0), { kcal: 150, protein: 0, missing: 1 })
})

test('계획대로 복사한 끼니는 기본 계획 추정치를 더하지 않음(이중 계산 방지)', () => {
  const plan = { kcal: 3000, protein: 150 }
  // 아침 계획대로(추정치 1/3) + 점심 계획대로(음식 복사)
  const e = { meal0: 'plan', meal1: 'plan', foods: [{ name: '달걀', kcal: 150, protein: 12, carb: '', fat: '', sodium: '', plan: 'meal1', slot: 'meal1' }] }
  assert.equal(intake(e, plan).kcal, 1000 + 150)
  // 내 식단을 쓰는 날은 화면이 추정치를 넘기지 않음(빈 계획) → 복사한 음식만
  assert.equal(intake(e, {}).kcal, 150)
})

test('계획 초안을 고칠 때 잘못 생긴 끼니(요일 번호 id)는 보이지 않는다', () => {
  const names = x => slots(x).map(s => s.name)
  assert.deepEqual(names({ 'slot:2': { name: '8~12회' } }), names({}))
  assert.ok(names({ 'slot:abc123': { name: '야식', on: true, sort: 90 } }).includes('야식'))
})
