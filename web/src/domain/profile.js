// 저장된 내 정보(meta.profile, meta.goal, meta.health)와 기록을 계산 입력으로 바꿉니다.
import { ageFrom, plan, bmi, baseGoal } from './nutrition.js'
import { screen } from './screening.js'
import { daysBetween } from './dates.js'
import { num } from './records.js'

export const LIMITS = { cm: [100, 250], kg: [25, 300], bodyFat: [3, 70] }

const inRange = (v, [lo, hi]) => v >= lo && v <= hi

/** 오늘 기준 30일 안의 가장 최근 아침 체중 기록 */
export function recentWeight(days, today) {
  const date = Object.keys(days).filter(d => d <= today && daysBetween(d, today) <= 30 && num(days[d].kg) > 0).sort().at(-1)
  return date ? { kg: num(days[date].kg), date } : null
}

const LABELS = { birth: '생년월', sex: '계산용 성별', cm: '키', kg: '체중', activity: '활동량', goal: '목표' }

/**
 * 결과 status:
 *  'incomplete' 빠진 정보가 있음(missing)  'invalid' 범위를 벗어남(invalid)
 *  'restricted' 건강 확인 결과 자동 계산 안 함(screening)  'blocked' 감량 제한  'ok'
 */
export function evaluate(meta, days, today) {
  const p = meta.profile || {}, g = meta.goal || {}, h = meta.health || {}
  const recent = recentWeight(days, today)
  const kg = recent ? recent.kg : num(p.kg)
  const values = { birth: p.birth, sex: p.sex, cm: num(p.cm), kg, activity: p.activity, goal: g.type }
  const missing = Object.keys(LABELS).filter(k => !values[k]).map(k => LABELS[k])
  const weight = recent ? { kg, from: 'record', date: recent.date } : { kg, from: 'profile' }
  if (missing.length) return { status: 'incomplete', missing, weight }

  const invalid = []
  if (!inRange(values.cm, LIMITS.cm)) invalid.push('키는 100~250cm로 입력해 주세요.')
  if (!inRange(kg, LIMITS.kg)) invalid.push('체중은 25~300kg으로 입력해 주세요.')
  const targetKg = num(g.targetKg) || undefined
  if (targetKg && !inRange(targetKg, LIMITS.kg)) invalid.push('목표 체중은 25~300kg으로 입력해 주세요.')
  if (num(p.bodyFat) && !inRange(num(p.bodyFat), LIMITS.bodyFat)) invalid.push('체지방률은 3~70%로 입력해 주세요.')
  if (num(g.targetBodyFat) && !inRange(num(g.targetBodyFat), LIMITS.bodyFat)) invalid.push('목표 체지방률은 3~70%로 입력해 주세요.')
  const age = ageFrom(values.birth, today)
  if (!(age >= 0 && age < 130)) invalid.push('생년월을 확인해 주세요.')
  if (invalid.length) return { status: 'invalid', invalid, weight }

  const screening = screen(age, h)
  if (screening.energy !== 'auto') return { status: 'restricted', screening, age, weight }

  const weeksToTarget = g.targetDate && g.targetDate > today ? daysBetween(today, g.targetDate) / 7 : undefined
  const input = { sex: values.sex, age, cm: values.cm, kg, activity: values.activity, goal: baseGoal(values.goal), goalType: values.goal, targetKg, weeksToTarget, strength: !!g.strength || values.goal === 'strength' }
  const result = plan(input)
  return { status: result.status, input, result, screening, age, weight, bmi: bmi(kg, values.cm) }
}

/**
 * 홈에 보여 줄 확정 목표. 건강 확인이 바뀌어 자동 목표를 쓸 수 없게 되면 숨깁니다.
 *  energy 'hidden'·'none' → 없음, 'manual' → 직접 입력한 목표만
 */
export function currentTarget(meta, today) {
  const t = (meta.targets || []).at(-1)
  if (!t) return null
  const p = meta.profile || {}
  const age = p.birth ? ageFrom(p.birth, today) : NaN
  const { energy } = screen(Number.isFinite(age) ? age : 30, meta.health)
  if (energy === 'hidden' || energy === 'none') return null
  if (energy === 'manual' && t.source !== 'manual') return null
  return t
}
