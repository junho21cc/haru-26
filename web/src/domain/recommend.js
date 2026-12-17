// 운동 계획 추천. 규칙은 doc/recommendation.md 4절에 있고 모두 [제품 규칙]입니다.
// 같은 입력에는 같은 결과를 냅니다. 조건(기구·시간·제외·부상·휴식일)을 어기는 초안은 만들지 않습니다.
import { available, gearAt, byName, PATTERNS } from './exercises.js'
import { estimate, setsFor, MAX_WEEKS } from './plan.js'
import { screen } from './screening.js'
import { WEEKDAYS } from './dates.js'

export const ENGINE_VERSION = 'exercise-v1'
// 종목 하나를 3세트 하는 데 약 21분이 걸려 25분 미만은 추천하지 않습니다.
export const MIN_MINUTES = 25

const FULL = ['squat', 'push', 'pull', 'hinge', 'core']
// [패턴, 몇 번째 후보, 없어도 되는지]. 두 번째 밀기·당기기는 후보가 없으면 비워 둡니다.
const UPPER = ['push', 'pull', ['push', 0, true], ['pull', 0, true], 'core']
const LOWER = ['squat', 'hinge', ['squat', 0, true], ['hinge', 0, true], 'core']

/**
 * input = { age, health, goal, level(1|2), weekdays: [0..6], minutes, place, gear: [], excluded: [], injuries: [],
 *           preferred: [], cardioMin, weeks, start, name? }
 * 결과 { status: 'ok', draft, reasons, warnings } | { status: 'blocked', reason } | { status: 'incomplete', missing }
 */
export function recommend(input) {
  const missing = []
  if (!input.weekdays?.length) missing.push('운동 가능한 요일')
  if (!input.minutes) missing.push('하루 운동 시간')
  if (!input.place) missing.push('장소')
  if (!input.level) missing.push('운동 경험')
  if (!input.goal) missing.push('목표')
  if (missing.length) return { status: 'incomplete', missing }

  const s = screen(input.age ?? 30, input.health)
  if (s.exercise === 'stop') return { status: 'blocked', reason: 'stop' }
  if (s.exercise === 'none') return { status: 'blocked', reason: s.reasons[0] || 'none' }
  if (input.minutes < MIN_MINUTES) return { status: 'blocked', reason: 'minutes' }

  const reasons = [], warnings = []
  // 섭식장애 응답이면 감량 목적 추천을 하지 않고 체력 향상으로 바꿉니다.
  let goal = input.goal
  if (goal === 'lose' && s.reasons.includes('eatingDisorder')) { goal = 'fitness'; reasons.push('감량 대신 체력 향상을 목표로 추천해요.') }

  const days = [...new Set(input.weekdays)].filter(d => d >= 0 && d <= 6).sort()
  if (days.length === 7) { days.pop(); reasons.push('주 1일은 완전히 쉬도록 일요일을 휴식으로 두었어요.') }

  const level = input.level >= 2 ? 2 : 1
  const pool = available({ gear: gearAt(input.place, input.gear), excluded: input.excluded, injuries: input.injuries, level })
  const strengthPool = pool.filter(e => e.pattern !== 'cardio')
  const cardioPool = pool.filter(e => e.pattern === 'cardio')

  // 1. 근력일 수와 분할
  const n = days.length
  let strength, split = 'full'
  if (n === 1) { strength = 1; warnings.push('근력운동은 주 2회 이상을 권해요. 가능하면 하루를 더 정해 보세요.') }
  else if (n <= 3) strength = n
  else if (n === 4) { strength = level >= 2 ? 4 : 3; if (level >= 2) split = 'upperLower' }
  else { strength = level >= 2 ? 4 : 3; if (level >= 2) split = 'upperLower' }
  if (goal === 'fitness' && n >= 3) { strength = Math.min(strength, 2); split = 'full'; reasons.push('체력 향상이 목표라 유산소 일수를 먼저 채웠어요.') }
  if (!strengthPool.length) { strength = 0; warnings.push('조건에 맞는 근력 종목이 없어 유산소만 추천해요.') }

  // 2. 근력일 배치: 전신 근력일은 연속으로 놓지 않습니다(일요일→월요일 포함).
  const chosen = placeStrength(days, strength, split)
  if (chosen.length < strength) reasons.push(`요일이 이어져 있어 같은 근육을 연달아 쓰지 않도록 근력일을 ${chosen.length}일로 줄였어요.`)
  strength = chosen.length

  // 3. 종목 고르기
  const pick = patterns => fill(patterns, strengthPool, input.preferred || [])
  const templates = split === 'full'
    ? [{ title: '전신 A', ...pick(FULL) }, { title: '전신 B', ...pick(FULL.map(p => [p, 1])) }]
    : [{ title: '상체', ...pick(UPPER) }, { title: '하체', ...pick(LOWER) }]
  for (const t of templates) for (const m of t.missing) warnings.push(`${t.title}: ${PATTERNS[m]} 종목을 조건에 맞게 찾지 못해 비워 두었어요.`)

  const cardioName = cardioPool[0]?.name
  if (!cardioName && n > strength) warnings.push('조건에 맞는 유산소 종목이 없어요.')

  // 4. 칸 만들기와 시간 맞추기
  const pattern = Array(7).fill(null).map(() => ({ type: 'rest', title: '휴식', items: [], cardio: null }))
  const startCardio = Math.max(10, Math.min(+input.cardioMin || 15, input.minutes - 13))
  const cardioMax = input.minutes - 13
  let si = 0
  for (const d of days) {
    if (chosen.includes(d)) {
      const t = templates[si++ % templates.length]
      pattern[d] = fit({ type: 'strength', title: t.title, items: t.items.map(e => ({ name: e.name, reps: e.reps })), cardio: null }, input.minutes, level, warnings)
    } else if (cardioName) {
      pattern[d] = { type: 'cardio', title: '유산소', items: [], cardio: { name: cardioName, min: startCardio, max: cardioMax } }
    }
  }
  if (!pattern.some(p => p.type !== 'rest')) return { status: 'blocked', reason: 'nothing' }

  const on = type => WEEKDAYS.filter((_, d) => pattern[d].type === type).join('·')
  reasons.unshift([on('strength') && on('strength') + ' 근력', on('cardio') && on('cardio') + ' 유산소'].filter(Boolean).join(', ') + '으로 나눴어요.')
  if (on('strength')) reasons.push('세트는 1주 차에 적게 시작해 6주 차부터 주요 종목을 3세트로 늘려요. 첫 중량은 가벼운 무게로 찾아 기록하세요.')
  if (on('cardio')) reasons.push(`유산소는 ${startCardio}분에서 시작해 주마다 최대 10%씩 늘려요.`)

  const weeks = Math.min(MAX_WEEKS, Math.max(1, Math.round(+input.weeks || 12)))
  return {
    status: 'ok', version: ENGINE_VERSION, reasons, warnings: [...new Set(warnings)],
    draft: { name: input.name || '추천 계획', start: input.start, weeks, level, progression: true, pattern },
  }
}

/** 근력일을 고릅니다. 전신은 이웃한 날을 피하고, 상·하체는 같은 부위가 연달아 오지 않게 번갈아 둡니다. */
function placeStrength(days, count, split) {
  if (split === 'upperLower') return days.slice(0, count)
  const out = []
  const near = (a, b) => Math.abs(a - b) === 1 || Math.abs(a - b) === 6
  // 가능한 한 고르게: 앞에서부터 이웃하지 않는 날을 고릅니다. 두 시작점 중 더 많이 고른 쪽을 씁니다.
  let best = []
  for (const offset of [0, 1]) {
    const pick = []
    for (const d of [...days.slice(offset), ...days.slice(0, offset)]) {
      if (pick.length < count && !pick.some(p => near(p, d))) pick.push(d)
    }
    if (pick.length > best.length) best = pick
  }
  out.push(...best.sort())
  return out
}

/** 패턴마다 하나씩. [패턴, 몇 번째 후보] 형식이면 다른 종목을 먼저 고릅니다. */
function fill(patterns, pool, preferred) {
  const items = [], missing = []
  for (const p of patterns) {
    const [pattern, nth, optional] = Array.isArray(p) ? p : [p, 0, false]
    const cands = pool.filter(e => e.pattern === pattern && !items.includes(e))
      .sort((a, b) => (preferred.includes(b.name) - preferred.includes(a.name)) || a.level - b.level)
    const e = cands[Math.min(nth, cands.length - 1)]
    if (e) items.push(e)
    else if (!optional && !missing.includes(pattern)) missing.push(pattern)
  }
  return { items, missing }
}

/**
 * 6주 차 이후 가장 긴 날을 기준으로 시간 안에 맞춥니다.
 * 작은 근육 종목 → 세트 상한(3 → 2 → 1) → 우선순위가 낮은 마지막 종목 순으로 줄입니다.
 */
function fit(slot, minutes, level, warnings) {
  const longest = s => estimate({ ...s, items: s.items.map(i => ({ ...i, sets: Math.min(s.maxSets || 3, setsFor(9, level, !byName(i.name)?.small)) })) })
  const before = slot.items.length
  let k
  while (longest(slot) > minutes && (k = slot.items.findLastIndex(i => byName(i.name)?.small)) >= 0) slot.items.splice(k, 1)
  while (longest(slot) > minutes && (slot.maxSets || 3) > 1) slot.maxSets = (slot.maxSets || 3) - 1
  while (slot.items.length > 1 && longest(slot) > minutes) slot.items.pop()
  if (slot.maxSets) warnings.push(`${minutes}분 안에 맞추려고 종목당 최대 ${slot.maxSets}세트로 정했어요.`)
  if (slot.items.length < before) warnings.push(`${slot.title}: ${minutes}분 안에 맞추려고 ${before - slot.items.length}종목을 줄였어요.`)
  return slot
}
