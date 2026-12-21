// 하루 기록 해석. 기록은 { 필드: 문자열 | 불리언 } 이고, 식사 음식만 목록(foods)입니다.
//
// 운동  w{종목}{세트} 중량 · r{종목}{세트} 반복 · c{종목}{세트} 세트 완료 · pain{종목} 종목 통증
//       status 'done' | 'partial' | 'skip' · min 운동 시간 · intensity 강도(1~10) · cardio 유산소 분 · cardioKm 거리 · note 운동 메모
//       set{종목} 이전 앱의 종목 완료 체크
// 식단  meal0~2 'plan' | 'changed' | 'skip' (아침·점심·저녁) · meal_{끼니 id} 간식·운동 전후·직접 만든 끼니 · time06:30 등 이전 앱의 끼니 체크
//       foods [{ name, amount, unit, kcal, protein, carb, fat, sodium, id, src, slot 끼니, plan 계획에서 복사한 끼니, inv 재고 차감 }] · water mL · foodDone 기록 마침
// 몸·생활  kg · fat 체지방률 · muscle 골격근량 · waist · sleep · fatigue 피로도(1~5) · mood 컨디션(1~5) · pain 통증 메모 · dayNote 하루 메모
import { num, isFilled } from './records.js'

export const MEALS = [['meal0', 'time06:30', '아침'], ['meal1', 'time12:00', '점심'], ['meal2', 'time18:00', '저녁']]
export const MAX_SETS = 10

/** 세트 j·k를 했는지. 완료 체크, 반복 기록, 이전 앱의 종목 완료 체크 중 하나 */
export const setDone = (e, j, k) => !!e['c' + j + k] || num(e['r' + j + k]) > 0 || !!e['set' + j]

/**
 * 하루 운동 상태: 'rest' 휴식 · 'future' 아직 안 온 날 · 'done' 완료 · 'partial' 일부 완료 · 'skip' 하지 않음 · 'none' 미기록
 * 직접 고른 status가 먼저이고, 없으면 이전 앱 방식(운동 시간 > 0 완료, 0 결석)과 세트 기록으로 판단합니다.
 */
export function dayStatus(e = {}, day, date, today) {
  if (!day || day.type === 'rest') return 'rest'
  if (['done', 'partial', 'skip'].includes(e.status)) return e.status
  if (num(e.min) > 0) return 'done'
  if (e.min === '0') return 'skip'
  if (day.items.some((_, j) => Array.from({ length: MAX_SETS }, (_, k) => setDone(e, j, k)).some(Boolean))) return 'partial'
  return date > today ? 'future' : 'none'
}

export const STATUS = { done: '완료', partial: '일부 완료', skip: '하지 않음', none: '미기록', rest: '휴식', future: '예정' }

/** 계획 세트 중 한 세트 수와 계획 세트 수 */
export function setCount(e = {}, day) {
  let done = 0, planned = 0
  for (const [j, it] of (day?.items || []).entries()) {
    for (let k = 0; k < it.sets; k++) { planned++; if (setDone(e, j, k)) done++ }
  }
  return { done, planned }
}

/** 마칠 때 제안할 상태 */
export function suggestStatus(e, day) {
  const { done, planned } = setCount(e, day)
  if (day?.type === 'cardio') return num(e.cardio) > 0 ? 'done' : 'skip'
  return !planned ? 'done' : done >= planned ? 'done' : done > 0 ? 'partial' : 'skip'
}

/** 끼니 상태. 이전 앱의 끼니 체크는 '계획대로 먹음'으로 봅니다. */
export const mealState = (e, k) => e[MEALS[k][0]] || (e[MEALS[k][1]] ? 'plan' : '')

/**
 * 하루 섭취 추정. 기존 식단은 하루 합계만 있어(nutrition.md 7절) 계획대로 먹은 끼니 수 ÷ 3만큼 넣습니다. [제품 규칙]
 * planKcal·planProtein은 그날 계획 식단의 하루 추정치. 영양값이 빈 음식은 missing으로 셉니다.
 */
export function intake(e = {}, plan = {}) {
  // "계획대로" 누를 때 사용자 식단의 음식을 복사한 끼니(plan 표시가 있는 음식)는 추정치를 넣지 않습니다(이중 계산 방지).
  const copied = new Set((Array.isArray(e.foods) ? e.foods : []).map(f => f?.plan).filter(Boolean))
  const planned = [0, 1, 2].filter(k => mealState(e, k) === 'plan' && !copied.has(MEALS[k][0])).length / 3
  const sum = { kcal: num(plan.kcal) * planned, protein: num(plan.protein) * planned, carb: 0, fat: 0, sodium: 0, missing: 0, fromPlan: planned > 0 }
  for (const f of Array.isArray(e.foods) ? e.foods : []) {
    for (const k of ['kcal', 'protein', 'carb', 'fat', 'sodium']) {
      if (f[k] === '' || f[k] == null) { if (k === 'kcal' || k === 'protein') sum.missing++ } else sum[k] += num(f[k])
    }
  }
  return sum
}

/** 내 음식(기준량당 값)을 섭취량으로 바꿉니다. 값은 기록할 때 복사해 둡니다. */
export function portion(food, amount) {
  const r = num(amount) / (num(food.per) || 1), out = { name: food.name, amount: String(amount), unit: food.unit }
  for (const k of ['kcal', 'protein', 'carb', 'fat', 'sodium']) out[k] = food[k] === '' || food[k] == null ? '' : Math.round(num(food[k]) * r * 10) / 10
  return out
}

/** 다른 날의 식단 기록(끼니 상태, 음식)을 복사할 값 */
export function copyMeals(from = {}) {
  const out = {}
  for (const k of [0, 1, 2]) { const s = mealState(from, k); if (s) out[MEALS[k][0]] = s }
  for (const [k, v] of Object.entries(from)) if (k.startsWith('meal_') && v) out[k] = v // 간식·운동 전후·직접 만든 끼니
  if (Array.isArray(from.foods) && from.foods.length) out.foods = structuredClone(from.foods)
  return out
}

export const hasAny = (e, keys) => keys.some(k => isFilled(e?.[k]))
