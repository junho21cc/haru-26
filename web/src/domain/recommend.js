// 운동 계획 추천. 규칙은 doc/recommendation.md 4절에 있고 모두 [제품 규칙]입니다.
// 같은 입력에는 같은 결과를 냅니다. 조건(기구·시간·제외·부상·휴식일)을 어기는 초안은 만들지 않습니다.
import { available, byName, PATTERNS, EXERCISES, blockedBy, gearFor, isBodyweight } from './exercises.js'
import { defaultGear, equipName, isHousehold, isFacility, MODES } from './equipment.js'
// 무게를 더할 수 있는 기구: 집 물건·밴드·설치 시설(철봉 등)은 아님
const loadsWeight = id => !isHousehold(id) && !isFacility(id) && id !== 'band'
import { josa } from './text.js'
import { estimate, setsFor, MAX_WEEKS } from './plan.js'
import { screen } from './screening.js'
import { WEEKDAYS } from './dates.js'

export const ENGINE_VERSION = 'exercise-v2'
// 종목 하나를 3세트 하는 데 약 21분이 걸려 25분 미만은 추천하지 않습니다.
export const MIN_MINUTES = 25

const FULL = ['squat', 'push', 'pull', 'hinge', 'core']
// [패턴, 몇 번째 후보, 없어도 되는지]. 두 번째 밀기·당기기는 후보가 없으면 비워 둡니다.
const UPPER = ['push', 'pull', ['push', 0, true], ['pull', 0, true], 'core']
const LOWER = ['squat', 'hinge', ['squat', 0, true], ['hinge', 0, true], 'core']
// Push/Pull/Legs. 네 번째 칸은 [패턴, 몇 번째, 없어도 됨, 부위]로 보조 종목을 상체·하체에서 고릅니다.
const PUSH = ['push', ['push', 0, true], ['accessory', 0, true, 'upper'], 'core']
const PULL = ['pull', ['pull', 0, true], ['core', 0, true]]
const LEGS = ['squat', 'hinge', ['squat', 0, true], ['accessory', 0, true, 'lower']]

/** 사용자가 고를 수 있는 분할. auto는 경험·요일로 정합니다(doc/recommendation.md 루틴 선택). */
export const SPLITS = { auto: '알아서', full: '전신', upperLower: '상·하체 분할', ppl: '밀기·당기기·하체(PPL)', body: '부위별 4분할' }

// 부위별 4분할: [근육, 없어도 됨]. 종목의 주로 쓰는 근육(exercises.js primary)으로 고릅니다.
const BODY = [
  ['가슴·삼두', [['chest'], ['chest', true], ['triceps'], ['core', true]]],
  ['등·이두', [['back'], ['back', true], ['biceps'], ['core', true]]],
  ['하체', [['quads'], ['hamstrings'], ['glutes', true], ['calves', true]]],
  ['어깨·몸통', [['shoulders'], ['shoulders', true], ['core']]],
]
// 근육을 채우지 못했을 때 부족 설명(explain)에 쓸 동작 패턴
const MUSCLE_PATTERN = { chest: 'push', shoulders: 'push', back: 'pull', biceps: 'accessory', triceps: 'accessory', calves: 'accessory', quads: 'squat', hamstrings: 'hinge', glutes: 'hinge', core: 'core' }

/**
 * input = { age, health, goal, level(1|2), weekdays: [0..6], minutes, place, excluded: [], injuries: [],
 *           preferred: [종목 이름], split?: 'auto' | 'full' | 'upperLower' | 'ppl' | 'body', cardioMin, weeks, start, name?,
 *           mode: 'bodyweight' | 'equipment' | 'mixed', available: [기구 id], wanted: [기구 id], env?: { id, name } }
 *   available이 없으면 예전 입력(gear: 가진 기구)과 장소로 만듭니다.
 * 결과 { status: 'ok', draft, reasons, warnings, shortages } | { status: 'blocked', reason, shortages? } | { status: 'incomplete', missing }
 *   shortages = [{ pattern, label, counts: { gear, mode, injury, excluded, level }, tips: [문장] }]  채우지 못한 동작과 그 이유·대안
 */
export function recommend(input) {
  const missing = []
  if (!input.weekdays?.length) missing.push('운동 가능한 요일')
  if (!input.minutes) missing.push('하루 운동 시간')
  // 환경 프로필은 기구 목록(available)을 직접 주므로 장소가 없어도 됩니다.
  if (!input.place && !Array.isArray(input.available)) missing.push('장소')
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
  const cond = conditions(input, level)
  const wanted = (input.wanted || []).filter(id => cond.available.includes(id))
  const notThere = (input.wanted || []).filter(id => !cond.available.includes(id))
  if (notThere.length) warnings.push(`쓰고 싶은 기구 중 ${josa(notThere.map(equipName).join(', '), '은')} 사용 가능한 기구로 고르지 않아 추천에 쓰지 않았어요.`)
  if (wanted.length) reasons.push(`쓰고 싶은 기구(${wanted.map(equipName).join(', ')})를 쓰는 종목을 먼저 골랐어요.`)
  if (cond.mode !== 'mixed') reasons.push(`운동 방식: ${MODES[cond.mode]}`)
  const rank = ranker({ preferred: input.preferred || [], wanted, goal: input.goal, cond })
  const pool = available(cond)
  const strengthPool = pool.filter(e => e.pattern !== 'cardio')
  const cardioPool = rank(pool.filter(e => e.pattern === 'cardio'))
  const shortages = []

  // 1. 근력일 수와 분할
  const n = days.length
  let strength, split = 'full'
  if (n === 1) { strength = 1; warnings.push('근력운동은 주 2회 이상을 권해요. 가능하면 하루를 더 정해 보세요.') }
  else if (n <= 3) strength = n
  else if (n === 4) { strength = level >= 2 ? 4 : 3; if (level >= 2) split = 'upperLower' }
  else { strength = level >= 2 ? 4 : 3; if (level >= 2) split = 'upperLower' }
  // 고른 분할 [제품 규칙]: 상·하체는 중급 이상 주 4일+, PPL은 중급 이상 주 3일+. 맞지 않으면 알아서 정한 분할을 쓰고 알려 줍니다.
  const want = input.split || 'auto'
  if (want === 'full' && n >= 2) { strength = Math.min(n, 3); split = 'full'; reasons.push('고른 대로 전신 루틴으로 짰어요.') }
  else if (want === 'upperLower' && level >= 2 && n >= 4) { strength = 4; split = 'upperLower'; reasons.push('고른 대로 상·하체 분할로 짰어요.') }
  else if (want === 'ppl' && level >= 2 && n >= 3) { strength = n >= 6 ? 6 : 3; split = 'ppl'; reasons.push(`고른 대로 밀기·당기기·하체(PPL)로 짰어요${n >= 6 ? '(주 6일, 두 바퀴)' : ''}.`) }
  else if (want === 'body' && level >= 2 && n >= 4) {
    strength = 4; split = 'body'
    reasons.push('고른 대로 부위별 4분할(가슴·삼두, 등·이두, 하체, 어깨·몸통)로 짰어요.')
    warnings.push('부위별 분할은 부위마다 주 1회라, 근육마다 주 2회 이상을 권하는 지침보다 적어요. 근육을 키우려면 상·하체 분할이나 PPL도 생각해 보세요.')
  }
  else if (want !== 'auto') warnings.push(`${{ full: '전신은', upperLower: '상·하체 분할은', ppl: '밀기·당기기·하체(PPL)는', body: '부위별 4분할은' }[want] || '고른 분할은'} ${want === 'full' ? '주 2일 이상' : want === 'ppl' ? '6개월 이상 운동했고 주 3일 이상' : '6개월 이상 운동했고 주 4일 이상'}일 때 써요. 대신 알맞은 분할로 짰어요.`)
  if (goal === 'fitness' && n >= 3 && want === 'auto') { strength = Math.min(strength, 2); split = 'full'; reasons.push('체력 향상이 목표라 유산소 일수를 먼저 채웠어요.') }
  if (!strengthPool.length) { strength = 0; warnings.push('조건에 맞는 근력 종목이 없어 유산소만 추천해요.'); shortages.push(explain('strength', cond)) }

  // 2. 근력일 배치: 전신 근력일은 연속으로 놓지 않습니다(일요일→월요일 포함).
  const chosen = placeStrength(days, strength, split)
  if (chosen.length < strength) reasons.push(`요일이 이어져 있어 같은 근육을 연달아 쓰지 않도록 근력일을 ${chosen.length}일로 줄였어요.`)
  strength = chosen.length

  // 3. 종목 고르기
  const pick = patterns => fill(patterns, strengthPool, rank)
  const templates = split === 'full'
    ? [{ title: '전신 A', ...pick(FULL) }, { title: '전신 B', ...pick(FULL.map(p => [p, 1])) }]
    : split === 'ppl' ? [{ title: '밀기', ...pick(PUSH) }, { title: '당기기', ...pick(PULL) }, { title: '하체', ...pick(LEGS) }]
      : split === 'body' ? BODY.map(([title, specs]) => ({ title, ...fillMuscles(specs, strengthPool, rank) }))
      : [{ title: '상체', ...pick(UPPER) }, { title: '하체', ...pick(LOWER) }]
  const liked = (input.preferred || []).filter(name => templates.some(t => t.items.some(e => e.name === name)))
  if (liked.length) reasons.push(`좋아하는 운동(${liked.join(', ')})을 먼저 넣었어요.`)
  if (strength) for (const t of templates) for (const m of t.missing) {
    warnings.push(`${t.title}: ${PATTERNS[m]} 종목을 조건에 맞게 찾지 못해 비워 두었어요.`)
    if (!shortages.some(x => x.pattern === m)) shortages.push(explain(m, cond))
  }

  const cardioName = cardioPool[0]?.name
  if (!cardioName && n > strength) { warnings.push('조건에 맞는 유산소 종목이 없어요.'); shortages.push(explain('cardio', cond)) }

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
  if (!pattern.some(p => p.type !== 'rest')) return { status: 'blocked', reason: 'nothing', shortages }

  const on = type => WEEKDAYS.filter((_, d) => pattern[d].type === type).join('·')
  reasons.unshift([on('strength') && on('strength') + ' 근력', on('cardio') && on('cardio') + ' 유산소'].filter(Boolean).join(', ') + '으로 나눴어요.')
  if (on('strength')) reasons.push('세트는 1주 차에 적게 시작해 6주 차부터 주요 종목을 3세트로 늘려요. 첫 중량은 가벼운 무게로 찾아 기록하세요.')
  if (on('cardio')) reasons.push(`유산소는 ${startCardio}분에서 시작해 주마다 최대 10%씩 늘려요.`)

  const weeks = Math.min(MAX_WEEKS, Math.max(1, Math.round(+input.weeks || 12)))
  return {
    status: 'ok', version: ENGINE_VERSION, reasons, warnings: [...new Set(warnings)], shortages,
    draft: { name: input.name || '추천 계획', start: input.start, weeks, level, progression: true, pattern, env: envSnapshot(input, cond) },
  }
}

/** 근력일을 고릅니다. 전신은 이웃한 날을 피하고, 상·하체는 같은 부위가 연달아 오지 않게 번갈아 둡니다. */
function placeStrength(days, count, split) {
  // 분할 루틴은 날마다 쓰는 근육이 달라 이어서 놓아도 됩니다.
  if (split === 'upperLower' || split === 'ppl' || split === 'body') return days.slice(0, count)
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

/** 근육마다 하나씩(그 근육을 주로 쓰는 종목). 채우지 못한 근육은 동작 패턴으로 돌려줘 부족 설명에 씁니다. */
function fillMuscles(specs, pool, rank) {
  const items = [], missing = []
  for (const [muscle, optional] of specs) {
    const e = rank(pool.filter(x => x.primary?.includes(muscle) && !items.includes(x)))[0]
    if (e) items.push(e)
    else if (!optional && !missing.includes(MUSCLE_PATTERN[muscle])) missing.push(MUSCLE_PATTERN[muscle])
  }
  return { items, missing }
}

/** 패턴마다 하나씩. [패턴, 몇 번째 후보] 형식이면 다른 종목을 먼저 고릅니다. */
function fill(patterns, pool, rank) {
  const items = [], missing = []
  for (const p of patterns) {
    const [pattern, nth, optional, region] = Array.isArray(p) ? p : [p, 0, false]
    const cands = rank(pool.filter(e => e.pattern === pattern && (!region || e.region === region) && !items.includes(e)))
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

// ---------- 운동 환경 ----------

// 예전 입력(장소 + 가진 기구)을 기구 id로 바꿉니다. '벤치·튼튼한 의자'는 둘 다 있는 것으로 봅니다.
const OLD_GEAR = { dumbbell: ['dumbbell'], band: ['band'], bench: ['bench', 'chair'], bike: ['bike'] }

/** 추천 조건. available·mode가 없으면 예전 입력으로 만듭니다. */
export function conditions(input, level = input.level >= 2 ? 2 : 1) {
  let avail = input.available
  if (!Array.isArray(avail)) {
    avail = input.place === 'gym' ? defaultGear('gym')
      : input.place === 'home' ? ['chair', ...(input.gear || []).flatMap(g => OLD_GEAR[g] || [])] : []
  }
  return { available: [...new Set(avail)], mode: input.mode || 'mixed', excluded: input.excluded || [], injuries: input.injuries || [], level }
}

// 기구 종목이 있으면 그쪽을 먼저 권하는 맨몸 종목(기구가 없을 때 빈자리를 채움)
const AFTER_GEAR = ['맨몸 스쿼트', '무릎 푸시업', '푸시업']

/**
 * 후보 순위. 같은 입력이면 같은 순서입니다.
 * 선호 운동 → 쓰고 싶은 기구를 쓰는 종목 → 목표에 맞는 종목(근육 증가면 무게를 더할 수 있는 기구 종목) → 낮은 난이도 → 사전 순서
 */
export function ranker({ preferred = [], wanted = [], goal, cond }) {
  const score = e => {
    const used = gearFor(e, cond.available, cond.mode) || []
    const loadable = used.some(loadsWeight)
    return (preferred.includes(e.name) ? 1000 : 0) + (used.some(id => wanted.includes(id)) ? 100 : 0) +
      (goal === 'gain' && loadable ? 10 : 0) + (goal !== 'gain' && isBodyweight(e) && !AFTER_GEAR.includes(e.name) && cond.mode !== 'equipment' ? 1 : 0) - e.level * 20
  }
  return list => list.map((e, k) => [e, score(e), k]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(x => x[0])
}

const LABEL = { ...PATTERNS, strength: '근력' }

/**
 * 동작을 채우지 못한 이유와 대안. pattern이 'strength'면 근력 종목 전체를 봅니다.
 * 부상 부위 때문에 빠진 종목은 대안으로 권하지 않습니다.
 */
export function explain(pattern, cond) {
  const all = EXERCISES.filter(e => pattern === 'strength' ? e.pattern !== 'cardio' : e.pattern === pattern)
  const counts = { gear: 0, mode: 0, injury: 0, excluded: 0, level: 0 }, tips = []
  const gearTips = new Map()
  for (const e of all) {
    const why = blockedBy(e, cond)
    if (!why) continue
    counts[why]++
    if (why === 'gear' && gearTips.size < 3) {
      const need = e.required.filter(slot => !slot.some(id => cond.available.includes(id))).map(slot => slot.map(equipName).join(' 또는 ')).join(', ')
      if (!gearTips.has(need)) gearTips.set(need, e.name)
    }
    if (why === 'mode' && !tips.some(t => t.includes('운동 방식'))) tips.push(`운동 방식을 '섞어서'로 바꾸면 ${e.name} 같은 종목을 할 수 있어요.`)
    if (why === 'excluded') tips.push(`빼고 싶은 운동에서 ${josa(e.name, '을')} 풀면 추천할 수 있어요.`)
  }
  for (const [need, name] of gearTips) tips.push(`${josa(need, '이')} 있으면 ${josa(name, '을')} 할 수 있어요. 사용 가능한 기구에 추가해 보세요.`)
  if (counts.level) tips.push('경험을 6개월 이상으로 바꾸면 고를 수 있는 종목이 늘어나요.')
  if (counts.injury) tips.push('불편한 부위 때문에 뺀 종목은 대안으로 권하지 않아요. 통증이 나아지면 불편한 부위를 다시 확인해 주세요.')
  if (!tips.length) tips.push('직접 만들기에서 다른 동작으로 채울 수 있어요.')
  return { pattern, label: LABEL[pattern], counts, tips }
}

/** 계획 버전에 남길 당시 환경. 프로필을 고치거나 지워도 계획에는 그대로 남습니다. */
function envSnapshot(input, cond) {
  const e = input.env || {}
  return { id: e.id || '', name: e.name || '', place: input.place || '', mode: cond.mode, available: cond.available, wanted: input.wanted || [] }
}

/**
 * 대체 운동 후보. 같은 동작 패턴에서 지금 환경과 몸 상태로 할 수 있는 종목을 고릅니다.
 * reason
 *   'absent' 기구가 없음 · 'busy' 기구를 누가 쓰는 중 → 지금 종목의 기구를 쓰지 않는 종목
 *   'hard'   너무 어려움 → 난이도가 같거나 낮고, 필수 기구가 적은 종목을 먼저
 *   'dislike' 다른 운동을 하고 싶음 → 같은 패턴의 다른 종목
 *   'broken' 기구 고장 → 사용 중과 같음 + 결과의 gear(그 기구)로 "환경에서 잠시 빼기"를 제안
 *   'easy'   너무 쉬움 → 난이도가 같거나 높고 부하가 큰 종목. 없으면 세트·반복 늘리기 안내
 *   'pain'   통증 → 대체 운동을 바로 내지 않고 { status: 'pain', areas, tips }(먼저 중단 안내).
 *            사용자가 원하면 afterPain: true로 다시 불러 그 부위(areas)를 쓰지 않는 종목만
 *   'time'   시간 부족 → 대체 대신 { status: 'time', tips }(오늘 세트 줄이기는 화면에서)
 * 결과 { status: 'ok', list: [{ name, why }], gear?, tips? } | { status: 'none', tips, gear? } | 위의 'pain'·'time'  (list는 최대 4개)
 */
export function substitutes(name, reason, cond, { exclude = [], wanted = [], afterPain = false } = {}) {
  const cur = byName(name)
  if (!cur) return { status: 'none', tips: ['사전에 없는 종목이라 대체 운동을 찾지 못했어요.'] }
  if (reason === 'pain' && !afterPain) return { status: 'pain', areas: cur.areas, tips: ['지금 동작을 멈추고 쉬세요. 아픈 동작을 참고 이어 가지 마세요.', '통증이 심하거나 계속되면 운동을 멈추고 전문가와 상담하세요.'] }
  if (reason === 'time') return { status: 'time', tips: ['오늘은 세트를 줄여도 출석으로 기록돼요. 다음 운동에서 원래 세트로 돌아가요.'] }
  const usedNow = gearFor(cur, cond.available, 'mixed') || cur.required.map(slot => slot[0])
  // 기구가 없거나 사용 중·고장이면 그 기구는 이번에 못 쓰는 것으로 봅니다.
  const blockedGear = ['absent', 'busy', 'broken'].includes(reason) ? usedNow : []
  const avail = cond.available.filter(id => !blockedGear.includes(id))
  const injuries = reason === 'pain' ? [...new Set([...(cond.injuries || []), ...cur.areas])] : cond.injuries
  const c = { ...cond, available: avail, injuries, level: reason === 'hard' ? Math.min(cond.level, cur.level) : cond.level }
  let cands = available(c).filter(e => e.pattern === cur.pattern && e.name !== name && !exclude.includes(e.name))
  if (reason === 'hard') cands = cands.filter(e => e.level <= cur.level)
  // 무게를 더하는 실제 기구 수. 의자 같은 집 물건과 밴드는 세지 않습니다.
  const load = e => (gearFor(e, c.available, c.mode) || e.required.map(slot => slot[0])).filter(loadsWeight).length
  const rank = ranker({ wanted, cond: c })
  cands = rank(cands)
  if (reason === 'hard') cands.sort((a, b) => a.level - b.level || load(a) - load(b))
  if (reason === 'easy') cands = cands.filter(e => e.level > cur.level || load(e) > load(cur)).sort((a, b) => b.level - a.level || load(b) - load(a))
  const gear = reason === 'broken' ? usedNow.filter(id => cond.available.includes(id)) : undefined
  const why = e => {
    const used = gearFor(e, c.available, c.mode) || []
    const gear = used.length ? used.map(equipName).join('·') : '맨몸'
    return { absent: `${josa(gear, '으로')} 할 수 있어요`, busy: `${josa(gear, '으로')} 바로 할 수 있어요`, broken: `${josa(gear, '으로')} 할 수 있어요`, hard: e.level < cur.level || load(e) < load(cur) ? `더 쉬운 동작이에요 (${gear})` : `비슷한 난이도예요 (${gear})`, easy: e.level > cur.level ? `더 어려운 동작이에요 (${gear})` : `부하가 더 큰 동작이에요 (${gear})`, dislike: `같은 ${PATTERNS[cur.pattern]} 동작이에요 (${gear})`, pain: `불편한 부위를 덜 쓰는 동작이에요 (${gear})` }[reason] || gear
  }
  const easyTip = '같은 종목으로 세트를 하나 늘리거나 반복을 2~3회 늘려도 돼요.'
  if (!cands.length) {
    const tips = explain(cur.pattern, c).tips
    if (reason === 'busy') tips.unshift('기구가 빌 때까지 다른 종목을 먼저 하고 돌아와도 돼요.')
    if (reason === 'hard') tips.unshift(`${cur.guide[4]}처럼 쉬운 변형으로 해 보세요.`)
    if (reason === 'easy') tips.unshift(easyTip)
    if (reason === 'pain') tips.unshift('그 부위를 쓰지 않는 대체 운동이 없어요. 오늘은 이 종목을 쉬세요.')
    return { status: 'none', tips, ...(gear ? { gear } : {}) }
  }
  return { status: 'ok', list: cands.slice(0, 4).map(e => ({ name: e.name, why: why(e) })), ...(gear ? { gear } : {}), ...(reason === 'easy' ? { tips: [easyTip] } : {}) }
}
