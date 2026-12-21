// 기간별 통계 화면. 계산은 domain/stats.js, 기준은 doc/requirements.md 4절.
import { S, dates, ctx, P } from '../state.js'
import { period, workout, exercises, diet, body, goalProgress, segments } from '../domain/stats.js'
import { daysBetween } from '../domain/dates.js'
import { dietFor } from '../domain/meals.js'
import { esc } from './html.js'

const pct = x => (x === null ? '—' : Math.round(x * 100) + '%')
const n1 = x => (Math.round(x * 10) / 10).toLocaleString('ko-KR')
const n0 = x => Math.round(x).toLocaleString('ko-KR')
const md = d => `${+d.slice(5, 7)}월 ${+d.slice(8)}일`
const how = text => `<details class=how><summary>계산 방식</summary><p class=sub>${text}</p></details>`

const KINDS = { week: '이번 주', month: '이번 달', all: '전체', custom: '직접 고르기' }
const BODY = [['kg', '체중', 'kg'], ['fat', '체지방률', '%'], ['fatKg', '체지방량', 'kg'], ['muscle', '골격근량', 'kg'], ['waist', '허리둘레', 'cm']]

// 내 식단을 쓰는 날은 "계획대로"가 음식을 복사하므로 기본 계획 추정치를 넣지 않습니다.
export const planOf = d => {
  if (dietFor(S.items, d)) return {}
  const j = dates.indexOf(d)
  const meal = P.food[(j < 0 ? 0 : j) % 7]
  return { kcal: meal[7], protein: meal[8] }
}

export function statsView(tail) {
  const c = ctx(), range = period(S.period, S.today, dates, S.custom)
  const span = daysBetween(range[0], range[1]) + 1
  const picker = `<div class="grid four">${Object.entries(KINDS).map(([k, t]) => `<button class="soft small ${S.period === k ? 'on' : ''}" aria-pressed="${S.period === k}" data-action="period" data-kind="${k}">${t}</button>`).join('')}</div>${S.period === 'custom' ? `<div class=grid><label class=field>시작<input type=date data-action="period-from" value="${esc(S.custom.from || '')}"></label><label class=field>끝<input type=date data-action="period-to" value="${esc(S.custom.to || '')}"></label></div>` : ''}`
  if (span < 1 || range[0] > S.today) return `<h1>나의 변화</h1>${picker}<p class=muted>아직 지난 날짜가 없어요. 계획이 시작되면 통계가 쌓여요.</p>${tail}`

  const w = workout(c, range), ex = exercises(c, range), f = diet({ ...c, planOf }, range)
  const work = `<h2>운동</h2><div class=card><div class=row><b>출석률</b><strong>${pct(w.attendance)}</strong></div>${w.planned ? `<progress value="${w.done + w.partial}" max="${w.planned}"></progress>` : ''}<p class=sub>지난 계획 운동일 ${w.planned}일 · 완료 ${w.done} · 일부 ${w.partial} · 하지 않음 ${w.skip} · 미기록 ${w.none}</p>
<div class=row><b>세트 달성률</b><b>${pct(w.sets)}</b></div><p class=sub>계획 세트 ${w.setsPlanned}개 중 ${w.setsDone}개</p>
<div class=row><b>운동 시간</b><b>${n0(w.minutes)}분</b></div><p class=sub>시간을 적은 날 ${w.minuteDays}일</p>
<div class=row><b>연속 실천</b><b>${w.streak}회</b></div>
${how('출석률 = (완료 + 일부 완료) ÷ 지난 계획 운동일. 휴식일은 빼고 미기록은 분모에 넣어요. 오늘은 기록했을 때만 셉니다. 세트 달성률 = 완료·반복을 적은 계획 세트 ÷ 지난 계획 세트. 연속 실천은 계획 운동일을 이어서 해낸 횟수이고, 휴식일은 끊지도 늘리지도 않아요.')}</div>
${ex.length ? `<div class=card><b>종목별 기록</b><div class=scroll><table><thead><tr><th>종목</th><th>기록일</th><th>최고 중량</th><th>볼륨</th></tr></thead><tbody>${ex.map(e => `<tr><td>${esc(e.name)}</td><td>${e.days}</td><td>${e.best ? n1(e.best) + 'kg' : '맨몸'}</td><td>${e.volume ? n0(e.volume) + 'kg' : e.bodyReps + '회'}</td></tr>`).join('')}</tbody></table></div>${how('볼륨 = Σ(중량 kg × 반복). 중량이 없는 맨몸 세트는 볼륨에서 빼고 반복 수로 보여 줘요. 같은 종목 이름의 기록만 모아요.')}</div>` : ''}`

  const food = `<h2>식단</h2><div class=card><div class=row><b>평균 섭취</b><strong>${f.kcal === null ? '—' : n0(f.kcal) + ' kcal'}</strong></div><p class=sub>단백질 ${f.protein === null ? '—' : n0(f.protein) + 'g'} · 기록을 마친 날 ${f.finished}일 / ${f.days}일${f.missing ? ` · 영양값이 빈 음식 ${f.missing}개 제외` : ''}</p>
<div class=row><b>식단 실천율</b><b>${pct(f.adherence)}</b></div><p class=sub>계획대로 먹은 끼니 ${f.mealsDone} / ${f.meals} · 미기록 끼니 ${f.mealsNone}</p>
${how('평균 섭취 = 기록을 마친 날의 섭취 합 ÷ 그 일수. 일부만 기록한 날은 빼요. 계획대로 먹은 끼니는 계획 식단 하루 추정치의 1/3로 넣는 추정이에요. 식단 실천율 = 계획대로 먹은 끼니 ÷ 지난 끼니이고, 미기록 끼니도 분모에 넣어요.')}</div>`

  const goal = goalProgress(c, +S.meta.goal?.targetKg)
  const goalCard = goal ? `<div class=card><b>목표 체중 진행률</b><p>${goal.ratio === null ? (goal.keep ? '유지 범위 안이에요' : '유지 범위 밖이에요') : pct(Math.max(0, goal.ratio))} <small>시작 ${n1(goal.start)} → 현재 ${n1(goal.now)} → 목표 ${n1(goal.target)}kg</small></p>${how('(시작 − 현재) ÷ (시작 − 목표). 시작은 첫 체중 기록, 현재는 최근 7일 평균(3회 이상일 때) 또는 최근 값이에요. 시작과 목표가 같으면 ±1kg 안인지 보여 줘요.')}</div>` : ''
  const bodies = BODY.map(([k, name, unit]) => {
    const b = body(c, range, k)
    if (!b.points.length) return `<div class=card><b>${name}</b><p class=sub>이 기간에 기록이 없어요.</p></div>`
    return `<div class=card><div class=row><b>${name}</b><small>기록 ${b.points.length}일</small></div><p>${md(b.first[0])} ${n1(b.first[1])}${unit}${b.points.length > 1 ? ` → ${md(b.last[0])} ${n1(b.last[1])}${unit} <b>(${b.change > 0 ? '+' : ''}${n1(b.change)})</b>` : ''}</p>${k === 'kg' ? `<p class=sub>${b.trend === null ? `최근 7일 측정 ${b.recentCount}회 · 3회 이상이면 추세를 보여 줘요` : `최근 7일 평균 ${n1(b.trend)}kg`}</p>` : ''}${chart(b.points, range)}<details><summary>표로 보기</summary>${b.points.map(([d, v]) => `<p class=sub>${md(d)} · ${n1(v)}${unit}</p>`).join('')}</details>${k === 'fatKg' ? how('체지방량 = 체중 × 체지방률 ÷ 100. 같은 날 두 값이 모두 있을 때만 계산해요.') : ''}</div>`
  }).join('')

  return `<h1>나의 변화</h1>${picker}<p class=sub>${md(range[0])} ~ ${md(range[1])} · ${span}일</p>${work}${food}<h2>몸</h2>${goalCard}${bodies}<p class=sub>그래프는 측정 간격이 7일을 넘으면 선을 끊어 기록이 없는 구간을 보여 줘요.</p>${tail}`
}

/** 기간 전체를 가로축으로 쓰고, 7일 넘게 빈 구간은 선을 잇지 않습니다. */
function chart(points, [from, to]) {
  const vs = points.map(p => p[1]), lo = Math.min(...vs), hi = Math.max(...vs), span = Math.max(1, daysBetween(from, to))
  const xy = ([d, v]) => [8 + daysBetween(from, d) * 304 / span, hi === lo ? 43 : 72 - (v - lo) * 60 / (hi - lo)].map(n => Math.round(n * 10) / 10)
  const lines = segments(points).filter(s => s.length > 1).map(s => `<polyline points="${s.map(xy).join(' ')}" fill="none" stroke="#21755a" stroke-width="3"/>`).join('')
  return `<svg class=chart viewBox="0 0 320 84" role="img" aria-label="${points.length}개 측정값 그래프"><path d="M0 12H320M0 42H320M0 72H320" stroke="#e3e9df"/>${lines}${points.map(p => { const [x, y] = xy(p); return `<circle cx="${x}" cy="${y}" r="3" fill="#155641"/>` }).join('')}</svg>`
}
