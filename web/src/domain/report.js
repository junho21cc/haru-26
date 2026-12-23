// 지난주 돌아보기. 지난 한 주(월~일)를 그 전 주와 비교합니다. 계산은 stats.js·insights.js 함수를 그대로 씁니다.
import { addDays, weekday } from './dates.js'
import { workout, diet, body } from './stats.js'
import { foodSpending } from './insights.js'

/** 오늘 기준 지난주 [월, 일]과 그 전 주 */
export function lastWeeks(today) {
  const start = addDays(today, -weekday(today) - 7)
  return { cur: [start, addDays(start, 6)], prev: [addDays(start, -7), addDays(start, -1)] }
}

function week(c, range, { planOf, txns, cats }) {
  const w = workout(c, range), f = diet({ ...c, planOf }, range), kg = body(c, range, 'kg')
  const money = foodSpending(txns, cats, range, c.today)
  return { planned: w.planned, done: w.done + w.partial, attendance: w.attendance, sets: w.sets, minutes: w.minutes,
    kcal: f.kcal, protein: f.protein, foodDays: f.finished, adherence: f.adherence, food: money.count ? money.food : null,
    kg: kg.points.length ? kg.last[1] : null, kgChange: kg.points.length > 1 ? kg.change : null }
}

/**
 * 결과 { cur: [월, 일], prev, now: 주 요약, before: 주 요약, empty, notes: [문장] }
 * c = { dates, dayOf, days, today }, more = { planOf, txns, cats }
 * 계획 시작 전 주는 empty. notes는 눈에 띄는 변화만(늘었다·줄었다), 판단 없이 사실로 적습니다.
 */
export function weeklyReport(c, more) {
  const { cur, prev } = lastWeeks(c.today)
  if (!c.dates.length || cur[1] < c.dates[0]) return { cur, prev, empty: true, notes: [] }
  const now = week(c, cur, more), before = prev[1] < c.dates[0] ? null : week(c, prev, more)
  const empty = !now.planned && !now.foodDays && now.food === null && now.kg === null
  const notes = []
  const pp = x => Math.round(x * 100)
  if (before && now.attendance !== null && before.attendance !== null) {
    const d = pp(now.attendance) - pp(before.attendance)
    if (Math.abs(d) >= 10) notes.push(`운동 출석률이 지지난주보다 ${Math.abs(d)}%p ${d > 0 ? '올랐어요' : '내렸어요'}.`)
  }
  if (before && now.adherence !== null && before.adherence !== null) {
    const d = pp(now.adherence) - pp(before.adherence)
    if (Math.abs(d) >= 10) notes.push(`식단 실천율이 ${Math.abs(d)}%p ${d > 0 ? '올랐어요' : '내렸어요'}.`)
  }
  if (before && now.food !== null && before.food) {
    const r = now.food / before.food - 1
    if (Math.abs(r) >= 0.2) notes.push(`식비가 지지난주보다 ${Math.round(Math.abs(r) * 100)}% ${r > 0 ? '늘었어요' : '줄었어요'}.`)
  }
  if (now.planned && now.done === now.planned) notes.push('계획한 운동을 모두 했어요.')
  if (!now.foodDays && now.planned) notes.push('식단 기록을 마친 날이 없어 평균 섭취를 낼 수 없어요.')
  return { cur, prev, now, before, empty, notes }
}

/**
 * 주별 추이: 지난주까지 마친 주 n개(오래된 주부터). 계획 시작 전 주는 빼고, 2주보다 적으면 빈 배열.
 * 각 주 { from, to, attendance, kcal, food } (값이 없으면 null: 계획 운동일 없음·식단 기록을 마친 날 없음·식비 거래 없음)
 */
export function weeklyTrend(c, more, n = 8) {
  if (!c.dates.length) return []
  const { cur } = lastWeeks(c.today), out = []
  for (let k = n - 1; k >= 0; k--) {
    const from = addDays(cur[0], -7 * k), to = addDays(from, 6)
    if (to < c.dates[0]) continue
    const w = week(c, [from, to], more)
    out.push({ from, to, attendance: w.attendance, kcal: w.kcal, food: w.food })
  }
  return out.length >= 2 ? out : []
}

const pct = x => (x === null || x === undefined ? '—' : Math.round(x * 100) + '%')
const n0 = x => (x === null || x === undefined ? '—' : Math.round(x).toLocaleString('ko-KR'))
const md = d => `${+d.slice(5, 7)}/${+d.slice(8)}`

/** 복사·공유용 글. withBody가 아니면 체중은 넣지 않습니다(가족 요약과 같은 규칙). */
export function reportText(r, { withBody = false } = {}) {
  if (r.empty) return `지난주(${md(r.cur[0])}~${md(r.cur[1])}) 기록이 없어요.`
  const a = r.now, b = r.before
  const vs = (x, y, f) => (b && y !== null && y !== undefined ? ` (지지난주 ${f(y)})` : '')
  const lines = [`하루씩 지난주 돌아보기 · ${md(r.cur[0])}~${md(r.cur[1])}`, '',
    `운동 출석  ${a.done} / ${a.planned}일 · ${pct(a.attendance)}${vs(a.attendance, b?.attendance, pct)}`,
    `세트 달성  ${pct(a.sets)} · 운동 시간 ${n0(a.minutes)}분`,
    `평균 섭취  ${a.kcal === null ? '—' : n0(a.kcal) + 'kcal'} · 단백질 ${a.protein === null ? '—' : n0(a.protein) + 'g'} (기록을 마친 날 ${a.foodDays}일)`,
    `식단 실천  ${pct(a.adherence)}${vs(a.adherence, b?.adherence, pct)}`,
    `식비  ${a.food === null ? '기록 없음' : n0(a.food) + '원'}${vs(a.food, b?.food, x => n0(x) + '원')}`]
  if (withBody) lines.push(`체중  ${a.kg === null ? '미기록' : a.kg + 'kg'}${a.kgChange !== null ? ` (주중 ${a.kgChange > 0 ? '+' : ''}${Math.round(a.kgChange * 10) / 10}kg)` : ''}`)
  if (r.notes.length) lines.push('', ...r.notes)
  lines.push('', '직접 기록한 항목만 셌어요.')
  return lines.join('\n')
}
