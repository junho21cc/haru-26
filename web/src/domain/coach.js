// 맞춤 제안(6-10): 최근 4주 실천율·기록으로 규칙 기반 제안을 만듭니다. 순수 함수만 둡니다.
// 모든 규칙은 [제품 규칙]입니다. 제안은 스스로 아무것도 바꾸지 않습니다.
// 재조정 제안(7단계): 일부 제안에는 apply(바꿀 내용)가 붙고, 사용자가 미리보기를 보고 확인해야 새 계획 버전·새 목표가 생깁니다.
//   { type: 'rest-weekday', weekday, from, date }  그 요일을 date(다음 주 그 요일)부터 쉬는 날로. from은 다음 주 월요일
//   { type: 'kcal', from, to }                목표 열량을 from → to로(나머지 목표 값은 그대로)
// 결과의 sig(조건 서명)가 같으면 거절한 제안을 다시 띄우지 않습니다.
import { addDays, weekday } from './dates.js'
import { workout, diet } from './stats.js'
import { dayStatus } from './log.js'
import { plannedSlotsOf, slotState } from './meals.js'
import { nutrition, foodSpending, stockEconomy, prices, targetOn } from './insights.js'
import { baseGoal } from './nutrition.js'
import { num } from './records.js'

export const ENGINE = 'coach-2'
/** 열량 재조정 [제품 규칙]: 늘릴 때 +150, 줄일 때 −100kcal. 줄인 결과가 이보다 낮으면 제안하지 않습니다. */
export const KCAL_UP = 150, KCAL_DOWN = 100, KCAL_FLOOR = 1200
export const WINDOW = 28
const DAYS = ['월', '화', '수', '목', '금', '토', '일']
const pct = x => Math.round(x * 100)
const avg = xs => xs.reduce((s, x) => s + x, 0) / xs.length
const won = x => Math.round(x).toLocaleString('ko-KR') + '원'

/** 체중 4주 변화. 첫 주·마지막 주 측정이 3회 이상일 때만 { first, last, perWeek } */
export function weightTrend(days, [from, to]) {
  const pick = (a, b) => Object.keys(days).filter(d => d >= a && d <= b && num(days[d].kg) > 0).map(d => num(days[d].kg))
  const first = pick(from, addDays(from, 6)), last = pick(addDays(to, -6), to)
  if (first.length < 3 || last.length < 3) return null
  const a = avg(first), b = avg(last)
  return { first: a, last: b, perWeek: (b - a) / 3, counts: [first.length, last.length] }
}

/** 오늘 뒤 첫 월요일 (계획 재조정은 다음 주부터 적용해 이번 주 계획이 갑자기 바뀌지 않게 합니다) */
export const nextMonday = today => addDays(today, 7 - weekday(today))

/** 요일별 운동 실천 { 요일: { planned, done } } (휴식일·미래 제외, 오늘은 기록했을 때만) */
export function weekdayAttendance({ dates, dayOf, days, today }, [from, to]) {
  const out = {}
  for (const d of dates.filter(d => d >= from && d <= to && d <= today)) {
    const s = dayStatus(days[d] || {}, dayOf(d), d, today)
    if (s === 'rest' || s === 'future' || (d === today && s === 'none')) continue
    const w = (out[weekday(d)] ??= { planned: 0, done: 0 })
    w.planned++
    if (s === 'done' || s === 'partial') w.done++
  }
  return out
}

/** 끼니별 "계획대로" 비율 [{ k, name, plan, past }]. 그 끼니를 계획한 날만 셉니다. k는 아침·점심·저녁 0~2, 그 밖은 끼니 id */
export function mealAdherence({ dates, days, today, items = {} }, [from, to]) {
  const slotsOn = plannedSlotsOf(items), out = new Map()
  for (const d of dates.filter(d => d >= from && d <= to && d < today)) {
    for (const { id, name } of slotsOn(d)) {
      const m = out.get(id) || { k: /^meal[0-2]$/.test(id) ? +id[4] : id, name, past: 0, plan: 0 }
      m.past++
      if (slotState(days[d] || {}, id) === 'plan') m.plan++
      out.set(id, m)
    }
  }
  return [...out.values()]
}

/**
 * 맞춤 제안. input = { dates, dayOf, days, today, planOf, meta, items, txns, cats }
 * 결과 { range, tips: [{ id, sig, kind, title, why, go?, goLabel? }], enough, inputsUsed, engine }
 */
export function coach(input) {
  const { dates, days, today, meta = {}, items = {}, txns = [], cats = [], planOf = () => ({}) } = input
  const to = addDays(today, -1), from = addDays(to, -(WINDOW - 1)), range = [from, to]
  const tips = [], used = []
  const ctx = { ...input, days, planOf }

  // 1. 기록이 부족하면 다른 제안보다 기록 방법을 먼저 안내합니다(미기록을 실패로 보지 않음).
  const finished = dates.filter(d => d >= from && d <= to && days[d]?.foodDone).length
  const weighed = dates.filter(d => d >= from && d <= to && num(days[d]?.kg) > 0).length
  const w = workout(ctx, range), f = diet(ctx, range)
  const enough = finished >= 7 || weighed >= 6 || (w.planned >= 4 && w.none < w.planned / 2)
  used.push(`식단 기록을 마친 날 ${finished}일`, `체중 측정 ${weighed}일`)
  if (!enough) {
    tips.push({ id: 'record', sig: 'record', kind: '기록', title: '기록이 쌓이면 맞춤 제안을 드릴게요',
      why: `최근 4주에 식단 기록을 마친 날 ${finished}일, 체중 측정 ${weighed}일이에요. 식단 탭의 "기록 마침"과 아침 체중을 주 3번 이상 적으면 열량·끼니 제안을 할 수 있어요.`, go: 2, goLabel: '식단 기록' })
    return { range, tips, enough, inputsUsed: used, engine: ENGINE }
  }

  // 2. 열량 목표 조정 (doc/recommendation.md 6절): 체중 측정·식단 기록이 충분하고 목표를 4주 안에 바꾸지 않았을 때만
  const target = targetOn(meta.targets || [], to)
  const goal = baseGoal(meta.goal?.type)
  const trend = weightTrend(days, range)
  if (target?.kcal && trend && finished >= 20 && (target.at || '') <= from && (goal === 'lose' || goal === 'gain')) {
    const limit = Math.max(0.9, trend.last * 0.01)
    used.push(`체중 첫 주 평균 ${trend.first.toFixed(1)}kg → 마지막 주 ${trend.last.toFixed(1)}kg`)
    if (goal === 'lose' && -trend.perWeek > limit) {
      tips.push({ id: 'kcal-up', sig: `kcal-up:${target.at}`, kind: '열량', title: '감량 속도가 빨라요. 하루 100~200kcal 늘려 보세요',
        why: `4주 동안 주당 ${(-trend.perWeek).toFixed(2)}kg씩 줄었어요(권장 한도 주당 ${limit.toFixed(2)}kg). 근손실과 피로를 줄이려면 목표 열량 ${target.kcal}kcal을 조금 올리는 것이 좋아요.`, go: 6, goLabel: '목표 바꾸기',
        apply: { type: 'kcal', from: target.kcal, to: target.kcal + KCAL_UP } })
    } else if (Math.abs(trend.perWeek) < 0.1) {
      const dir = goal === 'lose' ? '줄여' : '늘려'
      const to = goal === 'lose' ? target.kcal - KCAL_DOWN : target.kcal + KCAL_DOWN
      tips.push({ id: 'kcal-flat', sig: `kcal-flat:${target.at}`, kind: '열량', title: `4주 동안 체중 변화가 거의 없어요. 하루 최대 100kcal ${dir} 볼 수 있어요`,
        why: `식단 기록을 마친 날 ${finished}일, 체중은 ${trend.first.toFixed(1)} → ${trend.last.toFixed(1)}kg이에요. 바꾸기 전에 빠뜨린 음식·음료가 없는지 먼저 확인하세요. 감량 한도는 그대로 지켜요.`, go: 6, goLabel: '목표 바꾸기',
        ...(to >= KCAL_FLOOR ? { apply: { type: 'kcal', from: target.kcal, to } } : {}) })
    }
  }

  // 3. 자주 놓치는 운동 요일: 출석률이 60% 아래이고, 2번 이상 계획된 요일 중 실천이 가장 낮은 요일
  if (w.planned >= 6 && w.attendance !== null && w.attendance < 0.6) {
    const byDay = Object.entries(weekdayAttendance(ctx, range)).filter(([, x]) => x.planned >= 2)
      .map(([d, x]) => ({ d: +d, ...x, rate: x.done / x.planned })).sort((a, b) => a.rate - b.rate || b.planned - a.planned)
    const low = byDay[0]
    // 쉬는 날로 바꾸는 재조정은 주 3일 이상 운동할 때만(주 2일 아래로는 줄이지 않음: 근력운동 주 2회 권장)
    const perWeek = byDay.length
    const restIt = d => (perWeek >= 3 ? { apply: { type: 'rest-weekday', weekday: d, from: nextMonday(today), date: addDays(nextMonday(today), d) } } : {})
    if (low && low.rate < w.attendance) {
      tips.push({ id: 'workout-day', sig: `workout-day:${low.d}`, kind: '운동', title: `${DAYS[low.d]}요일 운동을 자주 놓쳐요`,
        why: `최근 4주 출석률 ${pct(w.attendance)}%, ${DAYS[low.d]}요일은 ${low.planned}번 중 ${low.done}번이에요. 그날을 쉬는 날로 바꾸거나 운동 시간을 줄이면 이어 가기 쉬워요.`, go: 7, goLabel: '계획 보기', ...restIt(low.d) })
    } else {
      tips.push({ id: 'workout-low', sig: `workout-low:${Math.round(w.attendance * 10)}`, kind: '운동', title: '운동 출석률이 낮아요. 횟수나 시간을 줄여 보세요',
        why: `최근 4주 계획 운동일 ${w.planned}일 중 ${w.done + w.partial}일(${pct(w.attendance)}%)을 했어요. 지킬 수 있는 만큼으로 줄이는 것이 꾸준함에 더 좋아요.`, go: 7, goLabel: '계획 보기', ...(low ? restIt(low.d) : {}) })
    }
  }

  // 4. 잘 안 지키는 끼니: 다른 끼니보다 30%p 이상 낮고 40% 아래
  if (f.meals >= 30) {
    const meals = mealAdherence(ctx, range).filter(m => m.past >= 10).map(m => ({ ...m, rate: m.plan / m.past }))
    const best = Math.max(...meals.map(m => m.rate)), low = meals.sort((a, b) => a.rate - b.rate)[0]
    if (low && low.rate < 0.4 && best - low.rate >= 0.3) {
      tips.push({ id: 'meal-low', sig: `meal-low:${low.k}`, kind: '식단', title: `${low.name} 계획을 지키기 어려워 보여요`,
        why: `최근 4주 ${low.name}을 계획대로 먹은 날 ${low.plan}/${low.past}일(${pct(low.rate)}%)이에요. 실제로 먹는 ${low.name}으로 내 식단을 바꾸거나 저장된 식사로 만들어 두면 기록도 쉬워져요.`, go: 2, goLabel: '내 식단 고치기' })
    }
  }

  // 5. 단백질: 목표 대비 평균 80% 아래(목표와 비교한 날 7일 이상). 단백질 1g당 싼 식품을 함께
  if (meta.targets?.length) {
    const list = dates.filter(d => d >= from && d <= to)
    const n = nutrition({ days, list, planOf, targets: meta.targets })
    if (n.goal.days >= 7 && n.goal.protein !== null && n.goal.protein < 0.8) {
      const cheap = prices(items).filter(p => p.perProtein !== null).sort((a, b) => a.perProtein - b.perProtein).slice(0, 2)
      tips.push({ id: 'protein', sig: `protein:${Math.round(n.goal.protein * 10)}`, kind: '영양', title: `단백질이 목표의 ${pct(n.goal.protein)}%예요`,
        why: `목표와 비교한 ${n.goal.days}일 평균이에요.${cheap.length ? ` 단백질 1g당 싼 내 식품: ${cheap.map(p => `${p.name} ${won(p.perProtein)}`).join(', ')}.` : ''} 식단 추천에서 단백질원을 넣은 초안을 만들 수 있어요.`, go: 2, goLabel: '식단 추천' })
    }
  }

  // 6. 식비: 최근 4주 하루 평균 × 30이 월 식비보다 10% 넘게 많을 때
  const budget = num(meta.life?.foodBudget)
  if (budget > 0) {
    const s = foodSpending(txns, cats, range, today)
    if (s.count && s.perDay !== null && s.perDay * 30 > budget * 1.1) {
      const out = s.outShare !== null && s.outShare >= 0.4 ? ` 외식·배달이 ${pct(s.outShare)}%라 장보기로 옮기면 줄이기 쉬워요.` : ''
      tips.push({ id: 'food-budget', sig: `food-budget:${Math.round(s.perDay * 30 / budget * 10)}`, kind: '지출', title: '이대로면 월 식비를 넘어요',
        why: `최근 4주 식비 하루 평균 ${won(s.perDay)}, 한 달이면 약 ${won(s.perDay * 30)}로 월 식비 ${won(budget)}보다 많아요.${out}`, go: 3, goLabel: '지출 보기' })
    }
  }

  // 7. 버린 재고: 4주에 2건 이상 또는 5,000원 이상
  const st = stockEconomy(items, range, today)
  if (st.lossCount >= 2 || st.loss >= 5000) {
    tips.push({ id: 'waste', sig: `waste:${st.lossCount}`, kind: '재고', title: '버리는 식재료를 줄일 수 있어요',
      why: `최근 4주에 버리거나 잃어버린 기록 ${st.lossCount}건, 원가 ${won(st.loss)}이에요. 장보기 목록은 식단에 필요한 만큼만 담고, 소비기한이 가까운 재고는 식단 추천이 먼저 써요.`, go: 2, goLabel: '재고 보기' })
  }

  return { range, tips, enough, inputsUsed: used, engine: ENGINE }
}

/** 거절한 제안 빼기. dismissed = { id: sig } */
export const visibleTips = (tips, dismissed = {}) => tips.filter(t => dismissed[t.id] !== t.sig)

/** 재조정 미리보기 문장. 실제 바뀌는 날 수(계획)는 화면에서 계산해 덧붙입니다. */
export function applyText(a) {
  if (a.type === 'rest-weekday') return `${+a.date.slice(5, 7)}월 ${+a.date.slice(8)}일(${DAYS[a.weekday]})부터 ${DAYS[a.weekday]}요일을 쉬는 날로 바꾼 새 계획 버전을 만들어요. 지난 날짜와 운동을 기록한 날은 그대로이고, 계획 화면의 "계획 버전"에서 되돌릴 수 있어요.`
  if (a.type === 'kcal') return `목표 열량을 ${a.from.toLocaleString('ko-KR')} → ${a.to.toLocaleString('ko-KR')}kcal로 바꾼 새 목표를 오늘부터 써요. 단백질 등 다른 목표 값은 그대로이고, 이전 목표는 기록에 남아요.`
  return ''
}

/** 열량 재조정으로 만들 새 목표. 원래 목표를 복사하고 열량만 바꿉니다. */
export function adjustedTarget(target, a, today) {
  const { at, source, ...rest } = target
  return { ...rest, kcal: a.to, at: today, source: 'coach', from: { at, kcal: a.from } }
}
