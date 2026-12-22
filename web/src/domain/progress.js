// 수행 기록에 따른 조정 제안. 규칙은 doc/recommendation.md 5절이고 모두 [제품 규칙]입니다.
// 위에서부터 검사해 처음 맞는 규칙 하나만 제안하고, 중량·세트·반복 중 한 가지만 바꿉니다.
// 같은 종목의 기록만 비교하고, 미기록은 실패로 보지 않습니다.
import { num } from './records.js'
import { byName } from './exercises.js'
import { daysBetween } from './dates.js'
import { MAX_SETS } from './log.js'

export const RULES_VERSION = 'progress-v1'

/** 기구별 최소 증량 단위(kg). 헬스장마다 다를 수 있어 기본값입니다. */
export const STEP = { leg_press: 2.5, leg_curl: 2.5, chest_press: 2.5, shoulder_press: 2.5, pec_deck: 2.5, lat_pulldown: 2.5, cable: 2.5, dumbbell: 2, kettlebell: 4, bench: 0, chair: 0, band: 0, none: 0 }

export const repRange = reps => {
  const m = String(reps || '').match(/(\d+)\s*~\s*(\d+)/)
  return m ? [+m[1], +m[2]] : null
}

/**
 * 같은 종목의 지난 수행 기록. 오늘 이전 날짜만, 최근 순서.
 * 결과 [{ date, sets: [{ kg, reps }], planned, reps: [하한, 상한], pain, fatigue }]
 */
export function sessions({ dates, dayOf, days, today }, name) {
  const out = []
  for (const d of dates.filter(d => d < today).reverse()) {
    const day = dayOf(d), e = days[d]
    if (!day || !e) continue
    const j = day.items.findIndex(i => i.name === name)
    if (j < 0) continue
    const sets = []
    for (let k = 0; k < MAX_SETS; k++) {
      const reps = num(e['r' + j + k]), kg = num(e['w' + j + k])
      if (reps > 0) sets.push({ kg, reps })
    }
    if (!sets.length && !e['pain' + j]) continue
    out.push({ date: d, sets, planned: day.items[j].sets, reps: repRange(day.items[j].reps), pain: !!e['pain' + j], fatigue: num(e.fatigue) })
  }
  return out
}

const topKg = s => Math.max(0, ...s.sets.map(x => x.kg))
const totalReps = s => s.sets.reduce((n, x) => n + x.reps, 0)

/**
 * 제안 하나. 없으면 null(유지).
 * { rule, action: 'stop' | 'restart' | 'deload-sets' | 'lower' | 'raise' | 'reps', from, to, text, basedOn }
 * maxKg: 그날 환경에 적은 기구 최대 중량. 올린 무게가 이보다 크면 증량 대신 반복을 늘리도록 제안합니다.
 */
export function suggest(name, history, today, { maxKg = null } = {}) {
  const [a, b] = history
  if (!a) return null
  const meta = byName(name)
  const step = Math.max(...(meta?.gear || ['none']).map(g => STEP[g] ?? 0))
  const kg = topKg(a)
  const base = { name, basedOn: a.date, version: RULES_VERSION }

  if (a.pain) return { ...base, rule: 1, action: 'stop', text: `${name}에서 통증을 기록했어요. 증량하지 말고 대체 운동이나 휴식을 고르세요. 통증이 계속되면 전문가와 상담하세요.` }
  if (daysBetween(a.date, today) >= 14) {
    let to = kg ? Math.round(kg * 0.9 / (step || 0.5)) * (step || 0.5) : 0
    if (maxKg != null && to > maxKg) to = maxKg
    return { ...base, rule: 2, action: 'restart', from: kg, to, text: `마지막 기록이 ${daysBetween(a.date, today)}일 전이에요. ${kg ? `${kg}kg의 약 90%인 ${to}kg, ` : ''}세트를 하나 줄여 다시 시작하세요.` }
  }
  if (!b || !a.reps) return null
  if (a.fatigue >= 4 && b.fatigue >= 4 && totalReps(a) < totalReps(b)) {
    return { ...base, rule: 3, action: 'deload-sets', text: '두 번 연속 피로도가 4 이상이고 반복 수가 줄었어요. 이번 주는 세트를 약 1/3 줄이세요.' }
  }
  const [lo, hi] = a.reps
  const all = (s, f) => s.sets.length > 0 && s.sets.every(f)
  if (all(a, x => x.reps < lo) && all(b, x => x.reps < lo) && kg > 0 && step) {
    return { ...base, rule: 4, action: 'lower', from: kg, to: Math.max(step, kg - step), text: `두 번 연속 모든 세트가 ${lo}회보다 적었어요. 중량을 ${kg} → ${Math.max(step, kg - step)}kg으로 낮춰 보세요.` }
  }
  const full = s => s.sets.length >= s.planned && s.sets.slice(0, s.planned).every(x => x.reps >= hi)
  if (full(a) && full(b) && !b.pain) {
    if (kg > 0 && step && step / kg <= 0.1 && maxKg != null && kg + step > maxKg) {
      return { ...base, rule: 5, action: 'reps', from: hi, to: hi + 2, cap: maxKg, text: `최근 두 번 모두 ${a.planned}세트를 ${hi}회 이상 마쳤어요. 운동 환경의 최대 중량이 ${maxKg}kg이라 무게 대신 목표 반복을 ${hi + 2}회까지 늘려 보세요.` }
    }
    if (kg > 0 && step && step / kg <= 0.1) {
      return { ...base, rule: 5, action: 'raise', from: kg, to: kg + step, text: `${name} ${kg} → ${kg + step}kg. 최근 두 번 모두 ${a.planned}세트를 ${hi}회 이상 마쳤고 통증 기록이 없어요.` }
    }
    return { ...base, rule: 5, action: 'reps', from: hi, to: hi + 2, text: `최근 두 번 모두 ${a.planned}세트를 ${hi}회 이상 마쳤어요. ${kg > 0 && step ? '증량 폭이 10%를 넘어서 ' : ''}다음에는 목표 반복을 ${hi + 2}회까지 늘려 보세요.` }
  }
  return null
}
