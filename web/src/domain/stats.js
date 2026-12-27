// 기간별 통계. 계산 기준은 doc/requirements.md 4절입니다.
// 입력: dates(날짜 축), dayOf(날짜 → 계획 하루), days(기록), today. 모든 결과에 기록 일수를 함께 돌려줍니다.
import { num } from './records.js'
import { dayStatus, setCount, setDone, intake, MAX_SETS } from './log.js'
import { plannedSlotsOf, slotState } from './meals.js'
import { addDays, weekday } from './dates.js'
import { bodyComposition } from './nutrition.js'
import { byName, MUSCLES } from './exercises.js'

/** 기간 → [시작, 끝] (끝은 오늘을 넘지 않음). kind: week | month | all | custom */
export function period(kind, today, dates, custom = {}) {
  const first = dates[0], last = dates.at(-1) < today ? dates.at(-1) : today
  if (kind === 'week') return [addDays(today, -weekday(today)), today]
  if (kind === 'month') return [today.slice(0, 8) + '01', today]
  if (kind === 'custom' && custom.from && custom.to && custom.from <= custom.to) return [custom.from, custom.to < today ? custom.to : today]
  return [first, last]
}

const inRange = (dates, [a, b]) => dates.filter(d => d >= a && d <= b)

/** 운동 출석률·세트 달성률·시간·연속 실천 */
export function workout({ dates, dayOf, days, today }, range) {
  const list = inRange(dates, range).filter(d => d <= today)
  const c = { done: 0, partial: 0, skip: 0, none: 0, planned: 0, setsDone: 0, setsPlanned: 0, minutes: 0, minuteDays: 0 }
  for (const d of list) {
    const day = dayOf(d), e = days[d] || {}, s = dayStatus(e, day, d, today)
    if (num(e.min) > 0) { c.minutes += num(e.min); c.minuteDays++ }
    if (s === 'rest') continue
    // 오늘은 기록했을 때만 셉니다. 아직 하는 중일 수 있어서입니다.
    if (d === today && s === 'none') continue
    c.planned++
    c[s === 'future' ? 'none' : s]++
    const sc = setCount(e, day)
    c.setsDone += sc.done; c.setsPlanned += sc.planned
  }
  const attendance = c.planned ? (c.done + c.partial) / c.planned : null
  const sets = c.setsPlanned ? c.setsDone / c.setsPlanned : null
  return { ...c, attendance, sets, streak: streak({ dates, dayOf, days, today }) }
}

/** 연속 실천: 계획 운동일을 이어서 완료(일부 포함)한 횟수. 휴식일은 건너뛰고, 오늘 미기록은 끊지 않습니다. */
export function streak({ dates, dayOf, days, today }) {
  let n = 0
  for (const d of dates.filter(d => d <= today).reverse()) {
    const s = dayStatus(days[d] || {}, dayOf(d), d, today)
    if (s === 'rest') continue
    if (s === 'done' || s === 'partial') { n++; continue }
    if (d === today && s === 'none') continue
    break
  }
  return n
}

/** 종목별 최고 중량, 볼륨(Σ 중량 × 반복), 맨몸 반복, 기록한 날 수 */
export function exercises({ dates, dayOf, days, today }, range) {
  const out = {}
  for (const d of inRange(dates, range).filter(d => d <= today)) {
    const day = dayOf(d), e = days[d]
    if (!day || !e) continue
    day.items.forEach((it, j) => {
      let any = false
      const o = (out[it.name] ??= { name: it.name, best: 0, volume: 0, bodyReps: 0, days: 0, last: null })
      for (let k = 0; k < MAX_SETS; k++) {
        const kg = num(e['w' + j + k]), reps = num(e['r' + j + k])
        if (!(reps > 0)) continue
        any = true
        if (kg > 0) { o.volume += kg * reps; o.best = Math.max(o.best, kg) } else o.bodyReps += reps
      }
      if (any) { o.days++; o.last = d }
    })
  }
  return Object.values(out).filter(o => o.days).sort((a, b) => b.days - a.days || a.name.localeCompare(b.name))
}

/**
 * 부위별 수행량: 해낸 세트(완료나 반복을 적은 세트)를 종목의 주로 쓰는 근육마다 한 세트씩 셉니다. 함께 쓰는 근육은 따로 셉니다.
 * 결과 { list: [{ key, name, sets, helped, days }] 모든 부위(세트 많은 순), sets 센 세트 수, other 근육 정보가 없는 종목의 세트 수 }
 */
export function muscles({ dates, dayOf, days, today }, range) {
  const m = Object.fromEntries(Object.entries(MUSCLES).map(([key, name]) => [key, { key, name, sets: 0, helped: 0, days: 0 }]))
  let sets = 0, other = 0
  for (const d of inRange(dates, range).filter(d => d <= today)) {
    const day = dayOf(d), e = days[d]
    if (!day || !e) continue
    const hit = new Set()
    day.items.forEach((it, j) => {
      let n = 0
      // 예전 기록의 set{j}는 종목 전체 완료라 계획 세트 수까지만 셉니다.
      for (let k = 0; k < (e['set' + j] ? it.sets : MAX_SETS); k++) if (setDone(e, j, k)) n++
      if (!n) return
      const meta = byName(it.name)
      if (!meta?.primary.length) { other += n; return }
      sets += n
      for (const x of meta.primary) { m[x].sets += n; hit.add(x) }
      for (const x of meta.secondary) m[x].helped += n
    })
    for (const x of hit) m[x].days++
  }
  return { list: Object.values(m).sort((a, b) => b.sets - a.sets || b.helped - a.helped), sets, other }
}

/** 평균 섭취(기록을 마친 날만)와 식단 실천율(계획대로 먹은 끼니 ÷ 지난 계획 끼니. 계획에 없던 끼니는 빼고 셉니다) */
export function diet({ dates, days, today, planOf, items = {} }, range) {
  const slotsOn = plannedSlotsOf(items)
  const list = inRange(dates, range).filter(d => d <= today)
  let kcal = 0, protein = 0, finished = 0, missing = 0, mealsPlan = 0, mealsDone = 0, mealsNone = 0
  for (const d of list) {
    const e = days[d] || {}
    if (e.foodDone) { const t = intake(e, planOf(d)); kcal += t.kcal; protein += t.protein; finished++; missing += t.missing }
    const plan = slotsOn(d)
    if (d === today && !plan.some(s => slotState(e, s.id))) continue
    for (const { id } of plan) { mealsPlan++; const s = slotState(e, id); if (s === 'plan') mealsDone++; if (!s) mealsNone++ }
  }
  return { finished, days: list.length, kcal: finished ? kcal / finished : null, protein: finished ? protein / finished : null, missing,
    meals: mealsPlan, mealsDone, mealsNone, adherence: mealsPlan ? mealsDone / mealsPlan : null }
}

/** 몸 측정값의 기간 내 기록, 시작 대비 변화, 최근 7일 추세(3회 이상일 때) */
export function body({ dates, days }, range, key) {
  const points = inRange(dates, range).map(d => [d, value(days[d], key)]).filter(([, v]) => v > 0)
  if (!points.length) return { points, change: null, trend: null }
  const end = points.at(-1)[0], recent = points.filter(([d]) => d > addDays(end, -7))
  return { points, first: points[0], last: points.at(-1), change: points.at(-1)[1] - points[0][1],
    trend: recent.length >= 3 ? recent.reduce((n, [, v]) => n + v, 0) / recent.length : null, recentCount: recent.length }
}

/** 체지방량은 같은 날 체중과 체지방률이 모두 있을 때만 계산합니다. */
function value(e, key) {
  if (!e) return 0
  if (key === 'fatKg') return num(e.kg) > 0 && num(e.fat) > 0 ? bodyComposition(num(e.kg), num(e.fat)).fatKg : 0
  return num(e[key])
}

/** 목표 진행률 (시작 − 현재) ÷ (시작 − 목표). 시작은 기록의 첫 체중, 현재는 추세(없으면 최근 값) */
export function goalProgress({ dates, days }, targetKg) {
  const all = body({ dates, days }, [dates[0], dates.at(-1)], 'kg')
  if (!all.points.length || !(targetKg > 0)) return null
  const start = all.first[1], now = all.trend ?? all.last[1]
  if (Math.abs(start - targetKg) < 0.05) return { start, now, target: targetKg, ratio: null, keep: Math.abs(now - targetKg) <= 1 }
  return { start, now, target: targetKg, ratio: (start - now) / (start - targetKg) }
}

/**
 * 그래프 선분: 측정 간격이 7일 이하인 점끼리만 잇습니다. 그보다 길면 선을 끊어 기록 없는 구간을 보여 줍니다. [제품 규칙]
 */
export function segments(points, maxGap = 7) {
  const out = []
  for (const p of points) {
    const seg = out.at(-1)
    if (seg && (Date.parse(p[0]) - Date.parse(seg.at(-1)[0])) / 864e5 <= maxGap) seg.push(p)
    else out.push([p])
  }
  return out
}
