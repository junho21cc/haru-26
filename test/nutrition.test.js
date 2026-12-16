import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plan, bmr, ageFrom, kdri, bodyComposition, bmi } from '../web/src/domain/nutrition.js'
import { screen } from '../web/src/domain/screening.js'

const base = { sex: 'male', age: 35, cm: 175, kg: 78, activity: 'light', goal: 'lose', strength: true }

test('nutrition.md 8절 검산 예시와 같다', () => {
  const p = plan(base)
  assert.equal(p.status, 'ok')
  assert.equal(p.bmr, 1703.75)
  assert.ok(Math.abs(p.tdee - 2640.8125) < 1e-9)
  assert.equal(p.kcal, 2240)
  assert.equal(p.protein, 112)
  assert.ok(p.notes.includes('protein-capped'))
  assert.equal(p.fat, 62)
  assert.equal(p.carb, 308)
  assert.ok(Math.abs(p.weeklyKg - -0.36) < 0.005)
  assert.deepEqual(p.conflicts, [])
})

test('여성 공식은 161을 뺀다', () => {
  assert.equal(bmr({ sex: 'female', kg: 60, cm: 160, age: 30 }), 600 + 1000 - 150 - 161)
})

test('감량 적자는 하루 500kcal을 넘지 않는다', () => {
  const p = plan({ ...base, kg: 110, cm: 190, activity: 'very' })
  assert.equal(p.deficit, 500)
  assert.ok(p.notes.includes('deficit-capped'))
})

test('목표 열량은 추정 기초대사량보다 낮아지지 않는다', () => {
  for (const activity of ['sedentary', 'light', 'active', 'very']) {
    for (const kg of [45, 60, 80, 120]) {
      const p = plan({ ...base, kg, activity, sex: 'female', age: 70 })
      if (p.status === 'ok') assert.ok(p.kcal >= Math.round(p.bmr / 10) * 10 - 10, `${activity} ${kg}`)
    }
  }
})

test('감량 속도는 주당 0.9kg을 넘지 않는다', () => {
  for (const kg of [60, 90, 150]) assert.ok(plan({ ...base, kg, activity: 'very' }).weeklyKg >= -0.9)
})

test('현재 또는 목표 BMI가 18.5 미만이면 감량 목표를 만들지 않는다', () => {
  const cm = 170, edge = 18.5 * 1.7 ** 2 // 53.465kg
  assert.equal(plan({ ...base, cm, kg: 53.4 }).status, 'blocked')
  assert.equal(plan({ ...base, cm, kg: 53.5 }).status, 'ok')
  assert.equal(plan({ ...base, cm, kg: 60, targetKg: 53 }).status, 'blocked')
  assert.equal(plan({ ...base, cm, kg: 53.4, goal: 'maintain' }).status, 'ok', '유지는 계산')
  assert.ok(bmi(edge, cm) - 18.5 < 1e-9)
})

test('단백질은 권장섭취량과 열량 10% 이상', () => {
  const low = plan({ sex: 'female', age: 25, cm: 155, kg: 42, activity: 'sedentary', goal: 'maintain' })
  assert.equal(low.perKg, 1.0)
  assert.ok(low.protein >= 55, '여성 19~29세 권장 55g')
  assert.deepEqual(low.notes, ['protein-raised'])
  assert.deepEqual(plan({ sex: 'female', age: 75, cm: 145, kg: 45, activity: 'sedentary', goal: 'lose' }).notes, ['protein-raised'], '한도 후 올리면 올린 것만 표시')
  const p = plan({ ...base, goal: 'maintain', strength: false })
  assert.ok(p.protein * 4 >= p.kcal * 0.10 - 4)
})

test('탄수화물이 50~65% 또는 130g을 지키지 못하면 충돌로 알린다', () => {
  const ok = plan(base)
  assert.ok(ok.carbPct >= 50 && ok.carbPct <= 65)
  const small = plan({ sex: 'female', age: 78, cm: 135, kg: 34, activity: 'sedentary', goal: 'maintain' })
  assert.ok(small.carb < 130)
  assert.deepEqual(small.conflicts, ['carb-min'])
})

test('근육 증가는 TDEE의 5%를 더한다', () => {
  const p = plan({ ...base, goal: 'gain' })
  assert.equal(p.kcal, Math.round(p.tdee * 1.05 / 10) * 10)
  assert.ok(p.weeklyKg > 0)
})

test('목표 날짜가 한도보다 빠르면 가장 빠른 주수를 제안한다', () => {
  const p = plan({ ...base, targetKg: 70, weeksToTarget: 8 })
  assert.equal(p.earliestWeeks, Math.ceil(8 / (p.deficit * 7 / 7700)))
  assert.ok(p.notes.includes('target-date-too-soon'))
  assert.ok(!plan({ ...base, targetKg: 70, weeksToTarget: 40 }).notes.includes('target-date-too-soon'))
})

test('나이는 생년월로 계산한다', () => {
  assert.equal(ageFrom('1991-12', '2027-01-05'), 35)
  assert.equal(ageFrom('1991-01', '2027-01-05'), 36)
  assert.equal(ageFrom('2008-02', '2027-01-05'), 18)
})

test('섭취기준 나이 구간의 경계', () => {
  assert.equal(kdri('male', 49).proteinRda, 65)
  assert.equal(kdri('male', 50).proteinRda, 60)
  assert.equal(kdri('female', 29).proteinRda, 55)
  assert.equal(kdri('female', 30).proteinRda, 50)
  assert.equal(kdri('female', 49).fiber, 20)
  assert.equal(kdri('female', 50).fiber, 25)
  assert.equal(kdri('male', 64).sodiumMax, 2300)
  assert.equal(kdri('male', 65).sodiumMax, 1900)
  assert.equal(kdri('male', 75).sodiumMax, 1800)
  assert.equal(kdri('female', 74).water, 900)
})

test('체지방률에서 체지방량과 제지방량', () => {
  assert.deepEqual(bodyComposition(80, 25), { fatKg: 20, leanKg: 60 })
})

test('추천 제한 대상에게는 자동 열량 목표가 없다', () => {
  assert.equal(screen(35).energy, 'auto')
  assert.equal(screen(18).energy, 'none')
  assert.equal(screen(19).energy, 'auto')
  assert.equal(screen(78).energy, 'auto')
  assert.equal(screen(79).energy, 'none')
  assert.equal(screen(30, { pregnant: true }).energy, 'none')
  assert.equal(screen(30, { eatingDisorder: true }).energy, 'hidden')
  for (const k of ['kidney', 'heart', 'liver', 'diabetes']) {
    assert.equal(screen(30, { [k]: true }).energy, 'manual', k)
    assert.equal(screen(30, { [k]: true }).exercise, 'none', k)
  }
  assert.equal(screen(30, { chestPain: true }).exercise, 'stop')
  assert.equal(screen(30, { chestPain: true }).energy, 'auto')
  assert.equal(screen(30, { restricted: true }).exercise, 'none')
  assert.equal(screen(17, { eatingDisorder: true }).energy, 'none', '더 강한 제한 유지')
})
