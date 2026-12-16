import { test } from 'node:test'
import assert from 'node:assert/strict'
import { evaluate, recentWeight, currentTarget } from '../web/src/domain/profile.js'
import { S } from '../web/src/state.js'
import { planCard, profile } from '../web/src/ui/profile-view.js'

const today = '2027-03-01'
const full = () => ({
  profile: { birth: '1991-06', sex: 'male', cm: '175', kg: '78', activity: 'light' },
  goal: { type: 'lose', strength: true },
})

test('빠진 정보를 이름으로 알려 준다', () => {
  const e = evaluate({ profile: { cm: '175' } }, {}, today)
  assert.equal(e.status, 'incomplete')
  assert.deepEqual(e.missing, ['생년월', '계산용 성별', '체중', '활동량', '목표'])
})

test('성별이 없으면 자동 열량을 계산하지 않는다', () => {
  const m = full(); delete m.profile.sex
  assert.equal(evaluate(m, {}, today).status, 'incomplete')
})

test('범위를 벗어난 값은 계산하지 않는다', () => {
  const m = full(); m.profile.cm = '17.5'
  assert.equal(evaluate(m, {}, today).status, 'invalid')
})

test('입력이 모두 있으면 검산 예시와 같은 목표', () => {
  const e = evaluate(full(), {}, today)
  assert.equal(e.status, 'ok')
  assert.equal(e.age, 35)
  assert.equal(e.result.kcal, 2240)
})

test('최근 30일 아침 체중 기록을 내 정보 체중보다 먼저 쓴다', () => {
  const days = { '2027-02-27': { kg: '76.5' }, '2027-02-28': { kg: '' }, '2027-01-10': { kg: '80' } }
  assert.deepEqual(recentWeight(days, today), { kg: 76.5, date: '2027-02-27' })
  assert.equal(recentWeight({ '2027-01-10': { kg: '80' } }, today), null, '30일 넘은 기록은 쓰지 않음')
  assert.equal(recentWeight({ '2027-03-05': { kg: '70' } }, today), null, '미래 날짜 제외')
  assert.equal(evaluate(full(), days, today).input.kg, 76.5)
})

test('건강 확인에 해당하면 자동 목표 대신 제한 상태', () => {
  for (const [k, energy] of [['kidney', 'manual'], ['pregnant', 'none'], ['eatingDisorder', 'hidden']]) {
    const e = evaluate({ ...full(), health: { [k]: true } }, {}, today)
    assert.equal(e.status, 'restricted', k)
    assert.equal(e.screening.energy, energy, k)
    assert.equal(e.result, undefined, k)
  }
})

test('목표 날짜까지 남은 주를 계산에 넘긴다', () => {
  const m = full(); m.goal.targetKg = '70'; m.goal.targetDate = '2027-04-26'
  const e = evaluate(m, {}, today)
  assert.equal(e.input.weeksToTarget, 8)
  assert.ok(e.result.notes.includes('target-date-too-soon'))
})

test('홈 목표는 건강 확인이 바뀌면 숨긴다', () => {
  const auto = { at: today, source: 'auto', kcal: 2240, protein: 112, fat: 62, carb: 308 }
  const manual = { ...auto, source: 'manual', kcal: 1800 }
  assert.equal(currentTarget({ ...full(), targets: [auto] }, today), auto)
  assert.equal(currentTarget({ ...full(), targets: [auto], health: { eatingDisorder: true } }, today), null)
  assert.equal(currentTarget({ ...full(), targets: [auto], health: { heart: true } }, today), null)
  assert.equal(currentTarget({ ...full(), targets: [auto, manual], health: { heart: true } }, today), manual)
  assert.equal(currentTarget({ ...full(), targets: [manual], health: { pregnant: true } }, today), null)
  assert.equal(currentTarget({}, today), null)
})

test('내 정보 화면은 모든 상태에서 값 누락 없이 그린다', () => {
  const states = [
    {}, full(), { ...full(), health: { kidney: true } }, { ...full(), health: { eatingDisorder: true } },
    { ...full(), health: { pregnant: true, chestPain: true } }, { ...full(), profile: { ...full().profile, kg: '50', cm: '170' } },
    { ...full(), goal: { type: 'gain' } }, { ...full(), profile: { ...full().profile, sex: 'female', birth: '1950-01', cm: '135', kg: '34' }, goal: { type: 'maintain' } },
    { ...full(), targets: [{ at: today, source: 'auto', version: 'nutrition-v1', kcal: 2240, protein: 112, fat: 62, carb: 308 }, { at: today, source: 'manual', kcal: 2000, protein: 100, fat: 60, carb: 270 }] },
  ]
  for (const meta of states) {
    Object.assign(S, { meta, days: {}, today })
    const html = profile() + planCard()
    assert.doesNotMatch(html, /undefined|NaN|\son[a-z]+=/, JSON.stringify(meta))
  }
  Object.assign(S, { meta: { ...full(), health: { eatingDisorder: true } } })
  assert.doesNotMatch(planCard(), /kcal/, '섭식장애 응답이면 열량을 보여 주지 않음')
  const targets = [{ at: today, source: 'auto', version: 'nutrition-v1', kcal: 2240, protein: 112, fat: 62, carb: 308 }]
  Object.assign(S, { meta: { ...full(), targets, health: { eatingDisorder: true } } })
  assert.doesNotMatch(planCard(), /kcal|2,240/, '확정한 목표도 숨김')
  Object.assign(S, { meta: { ...full(), targets, health: { heart: true } } })
  assert.doesNotMatch(planCard(), /2,240/, '쓰지 않는 자동 목표의 숫자는 숨김')
  Object.assign(S, { meta: { ...full(), health: { chestPain: true } } })
  assert.match(planCard(), /119/)
})

test('직접 입력에서 비운 영양소는 표시하지 않는다', async () => {
  const { macros } = await import('../web/src/ui/profile-view.js')
  assert.equal(macros({ kcal: 1900, protein: 80 }), '1,900kcal · 단백질 80g')
  assert.equal(macros({ kcal: 2240, protein: 112, fat: 62, carb: 308 }), '2,240kcal · 단백질 112g · 지방 62g · 탄수화물 308g')
})

test('입력값은 글자로 표시한다', () => {
  Object.assign(S, { meta: { profile: { kg: '"><img src=x>' } }, days: {}, today })
  assert.ok(!profile().includes('<img src=x'))
})
