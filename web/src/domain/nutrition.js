// 열량·영양 목표 계산. 공식과 값의 근거는 doc/nutrition.md에 있습니다.
// 값을 바꾸면 RULES_VERSION을 올리고 문서와 테스트를 함께 고칩니다.

export const RULES_VERSION = 'nutrition-v1'

/** 활동계수 선택지. 평소 운동이 포함되어 있어 운동 열량을 따로 더하지 않습니다. */
export const ACTIVITY = {
  sedentary: { pal: 1.40, label: '거의 앉아서 생활' },
  light: { pal: 1.55, label: '가벼운 활동과 가끔 운동' },
  active: { pal: 1.75, label: '많이 걷거나 규칙적으로 운동' },
  very: { pal: 2.00, label: '육체노동 또는 매우 많은 활동' },
}

export const GOALS = {
  lose: '체중·체지방 감소',
  maintain: '유지',
  fitness: '체력 향상',
  gain: '근육 증가',
}

// 2025 한국인 영양소 섭취기준. [단백질 권장 g, 식이섬유 충분 g, 나트륨 위험감소 기준 mg, 물·음료·우유 mL]
const KDRI = {
  male: [[29, 65, 30, 2300, 1200], [49, 65, 30, 2300, 1200], [64, 60, 30, 2300, 1000], [74, 60, 30, 1900, 1000], [Infinity, 60, 30, 1800, 1100]],
  female: [[29, 55, 20, 2300, 1000], [49, 50, 20, 2300, 1000], [64, 50, 25, 2300, 1000], [74, 50, 25, 1900, 900], [Infinity, 50, 25, 1800, 1000]],
}

export function kdri(sex, age) {
  const row = KDRI[sex].find(r => age <= r[0])
  return { proteinRda: row[1], fiber: row[2], sodiumMax: row[3], water: row[4] }
}

/** 생년월(YYYY-MM)과 오늘(YYYY-MM-DD)로 만 나이. 생일 날짜는 모르므로 월까지만 봅니다. */
export function ageFrom(birth, today) {
  const [by, bm] = birth.split('-').map(Number), [ty, tm] = today.split('-').map(Number)
  return ty - by - (tm < bm ? 1 : 0)
}

export const bmi = (kg, cm) => kg / (cm / 100) ** 2

/** Mifflin-St Jeor 안정 시 에너지 소비량 */
export const bmr = ({ sex, kg, cm, age }) => 10 * kg + 6.25 * cm - 5 * age + (sex === 'male' ? 5 : -161)

/** 체중과 체지방률에서 체지방량·제지방량 */
export function bodyComposition(kg, fatPct) {
  const fatKg = kg * fatPct / 100
  return { fatKg, leanKg: kg - fatKg }
}

const round10 = x => Math.round(x / 10) * 10
const KCAL_PER_KG = 7700
const MAX_DEFICIT_KCAL = 500
const MAX_DEFICIT_RATIO = 0.20
const LOSS_RATIO = 0.15
const GAIN_RATIO = 0.05
const MIN_BMI = 18.5

/**
 * 하루 목표 계산.
 * input: { sex, age, cm, kg, activity, goal, targetKg?, weeksToTarget?, strength? }
 * 결과: { status: 'ok' | 'blocked', ... } 계산 중에는 반올림하지 않고 마지막에 반올림합니다.
 */
export function plan(input) {
  const { sex, age, cm, kg, activity, goal, targetKg, weeksToTarget, strength } = input
  const notes = []
  const b = bmr({ sex, kg, cm, age })
  const pal = ACTIVITY[activity].pal
  const tdee = b * pal
  let target = tdee, deficit = 0

  if (goal === 'lose') {
    if (bmi(kg, cm) < MIN_BMI || (targetKg && bmi(targetKg, cm) < MIN_BMI)) {
      return { status: 'blocked', reason: 'underweight', bmr: b, tdee, bmi: bmi(kg, cm) }
    }
    deficit = Math.min(tdee * LOSS_RATIO, tdee * MAX_DEFICIT_RATIO, MAX_DEFICIT_KCAL)
    if (deficit < tdee * LOSS_RATIO) notes.push('deficit-capped')
    target = tdee - deficit
    if (target < b) { target = b; deficit = tdee - b; notes.push('bmr-floor') }
  } else if (goal === 'gain') {
    target = tdee * (1 + GAIN_RATIO)
  }

  const kcal = round10(target)
  const ref = kdri(sex, age)

  // 단백질: 체중당 기준 → 열량 20% 이하 → 10%·권장섭취량 이상
  const perKg = strength || goal === 'lose' || goal === 'gain' ? 1.6 : 1.0
  let protein = kg * perKg
  if (protein > kcal * 0.20 / 4) { protein = kcal * 0.20 / 4; notes.push('protein-capped') }
  const minProtein = Math.max(ref.proteinRda, kcal * 0.10 / 4)
  if (protein < minProtein) {
    protein = minProtein
    const capped = notes.indexOf('protein-capped')
    if (capped >= 0) notes.splice(capped, 1)
    notes.push('protein-raised')
  }
  const fat = kcal * 0.25 / 9
  const carb = (kcal - protein * 4 - fat * 9) / 4
  const carbPct = carb * 4 / kcal * 100
  const conflicts = []
  if (carbPct < 50 || carbPct > 65) conflicts.push('carb-ratio')
  if (carb < 130) conflicts.push('carb-min')

  const weeklyKg = -deficit * 7 / KCAL_PER_KG + (goal === 'gain' ? (target - tdee) * 7 / KCAL_PER_KG : 0)
  let earliestWeeks = null
  if (goal === 'lose' && targetKg && targetKg < kg && deficit > 0) {
    earliestWeeks = Math.ceil((kg - targetKg) / (deficit * 7 / KCAL_PER_KG))
    if (weeksToTarget && weeksToTarget < earliestWeeks) notes.push('target-date-too-soon')
  }

  return {
    status: 'ok', version: RULES_VERSION,
    bmr: b, pal, tdee, deficit, kcal, perKg,
    protein: Math.round(protein), fat: Math.round(fat), carb: Math.round(carb), carbPct,
    fiber: ref.fiber, sodiumMax: ref.sodiumMax, water: ref.water, proteinRda: ref.proteinRda,
    weeklyKg, earliestWeeks, notes, conflicts,
  }
}
