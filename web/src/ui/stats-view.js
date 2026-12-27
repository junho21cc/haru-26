// 기간별 통계 화면. 계산은 domain/stats.js, 기준은 doc/requirements.md 4절.
import { S, dates, ctx, P } from '../state.js'
import { period, workout, exercises, muscles, diet, body, goalProgress, segments } from '../domain/stats.js'
import { daysBetween } from '../domain/dates.js'
import { dietFor, slots } from '../domain/meals.js'
import { nutrition, foodSpending, prices, stockEconomy, intakeCosts } from '../domain/insights.js'
import { NUTRIENTS } from '../domain/food.js'
import { currentTarget } from '../domain/profile.js'
import { txns, cats } from '../actions/ledger.js'
import { esc } from './html.js'
import { coachCard } from './coach-view.js'
import { weeklyReport, reportText, weeklyTrend } from '../domain/report.js'

const pct = x => (x === null ? '—' : Math.round(x * 100) + '%')
const n1 = x => (Math.round(x * 10) / 10).toLocaleString('ko-KR')
const n0 = x => Math.round(x).toLocaleString('ko-KR')
const md = d => `${+d.slice(5, 7)}월 ${+d.slice(8)}일`
const won = x => Math.round(x).toLocaleString('ko-KR') + '원'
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
${ex.length ? `<div class=card><b>종목별 기록</b><div class=scroll><table><thead><tr><th>종목</th><th>기록일</th><th>최고 중량</th><th>볼륨</th></tr></thead><tbody>${ex.map(e => `<tr><td>${esc(e.name)}</td><td>${e.days}</td><td>${e.best ? n1(e.best) + 'kg' : '맨몸'}</td><td>${e.volume ? n0(e.volume) + 'kg' : e.bodyReps + '회'}</td></tr>`).join('')}</tbody></table></div>${how('볼륨 = Σ(중량 kg × 반복). 중량이 없는 맨몸 세트는 볼륨에서 빼고 반복 수로 보여 줘요. 같은 종목 이름의 기록만 모아요.')}</div>` : ''}${muscleCard(muscles(c, range), span)}`

  const food = `<h2>식단</h2><div class=card><div class=row><b>평균 섭취</b><strong>${f.kcal === null ? '—' : n0(f.kcal) + ' kcal'}</strong></div><p class=sub>단백질 ${f.protein === null ? '—' : n0(f.protein) + 'g'} · 기록을 마친 날 ${f.finished}일 / ${f.days}일${f.missing ? ` · 영양값이 빈 음식 ${f.missing}개 제외` : ''}</p>
<div class=row><b>식단 실천율</b><b>${pct(f.adherence)}</b></div><p class=sub>계획대로 먹은 끼니 ${f.mealsDone} / ${f.meals} · 미기록 끼니 ${f.mealsNone}</p>
${how('평균 섭취 = 기록을 마친 날의 섭취 합 ÷ 그 일수. 일부만 기록한 날은 빼요. 계획대로 먹은 끼니는 계획 식단 하루 추정치의 1/3로 넣는 추정이에요. 식단 실천율 = 계획대로 먹은 끼니 ÷ 그날 계획한 끼니이고, 미기록 끼니도 분모에 넣어요. 내 식단을 쓰는 날은 음식을 정해 둔 끼니(간식 포함)만, 그 밖의 날은 아침·점심·저녁을 세요. 계획에 없던 끼니는 빼요.')}</div>`

  const money = moneyStats(range, list(range))

  const goal = goalProgress(c, +S.meta.goal?.targetKg)
  const goalCard = goal ? `<div class=card><b>목표 체중 진행률</b><p>${goal.ratio === null ? (goal.keep ? '유지 범위 안이에요' : '유지 범위 밖이에요') : pct(Math.max(0, goal.ratio))} <small>시작 ${n1(goal.start)} → 현재 ${n1(goal.now)} → 목표 ${n1(goal.target)}kg</small></p>${how('(시작 − 현재) ÷ (시작 − 목표). 시작은 첫 체중 기록, 현재는 최근 7일 평균(3회 이상일 때) 또는 최근 값이에요. 시작과 목표가 같으면 ±1kg 안인지 보여 줘요.')}</div>` : ''
  const bodies = BODY.map(([k, name, unit]) => {
    const b = body(c, range, k)
    if (!b.points.length) return `<div class=card><b>${name}</b><p class=sub>이 기간에 기록이 없어요.</p></div>`
    return `<div class=card><div class=row><b>${name}</b><small>기록 ${b.points.length}일</small></div><p>${md(b.first[0])} ${n1(b.first[1])}${unit}${b.points.length > 1 ? ` → ${md(b.last[0])} ${n1(b.last[1])}${unit} <b>(${b.change > 0 ? '+' : ''}${n1(b.change)})</b>` : ''}</p>${k === 'kg' ? `<p class=sub>${b.trend === null ? `최근 7일 측정 ${b.recentCount}회 · 3회 이상이면 추세를 보여 줘요` : `최근 7일 평균 ${n1(b.trend)}kg`}</p>` : ''}${chart(b.points, range)}<details><summary>표로 보기</summary>${b.points.map(([d, v]) => `<p class=sub>${md(d)} · ${n1(v)}${unit}</p>`).join('')}</details>${k === 'fatKg' ? how('체지방량 = 체중 × 체지방률 ÷ 100. 같은 날 두 값이 모두 있을 때만 계산해요.') : ''}</div>`
  }).join('')

  return `<h1>나의 변화</h1>${coachCard(planOf)}${weekCard()}${trendCard()}${picker}<p class=sub>${md(range[0])} ~ ${md(range[1])} · ${span}일</p>${work}${food}${money}<h2>몸</h2>${goalCard}${bodies}<p class=sub>그래프는 측정 간격이 7일을 넘으면 선을 끊어 기록이 없는 구간을 보여 줘요.</p>${tail}`
}

/** 부위별 운동량. 한 주보다 짧은 기간은 주 평균을 내지 않습니다. */
function muscleCard(m, span) {
  if (!m.sets) return ''
  const max = Math.max(...m.list.map(x => x.sets)), weeks = span / 7, none = m.list.filter(x => !x.sets)
  const rows = m.list.filter(x => x.sets).map(x => `<tr><td>${x.name}<progress value="${x.sets}" max="${max}" aria-hidden="true"></progress></td><td>${x.sets}</td>${weeks >= 1 ? `<td>${n1(x.sets / weeks)}</td>` : ''}<td>${x.helped || '—'}</td><td>${x.days}</td></tr>`).join('')
  return `<div class=card id=muscles><b>부위별 운동량</b><div class=scroll><table><thead><tr><th>부위</th><th>세트</th>${weeks >= 1 ? '<th>주 평균</th>' : ''}<th>보조 세트</th><th>한 날</th></tr></thead><tbody>${rows}</tbody></table></div>${none.length ? `<p class=sub>주로 쓴 세트가 없는 부위 · ${none.map(x => x.name).join(', ')}</p>` : ''}${m.other ? `<p class=sub>근육 정보가 없는 종목 ${m.other}세트는 뺐어요.</p>` : ''}${how('완료를 누르거나 반복을 적은 세트를, 그 종목이 주로 쓰는 근육마다 한 세트로 세요. 주로 쓰는 근육이 둘이면 양쪽에 세므로 합이 전체 세트보다 많을 수 있어요. 보조 세트는 함께 쓰는 근육으로 들어간 세트예요. 주 평균 = 세트 ÷ (기간 날 수 ÷ 7). 유산소는 넣지 않아요.')}</div>`
}

const weekly = () => weeklyReport(ctx(), { planOf, txns: txns(), cats: cats() })
/** 지난주 돌아보기 복사용 글 */
export const weekText = () => reportText(weekly(), { withBody: S.health })

/** 지난주(월~일)를 지지난주와 비교. 접어 두고, 펼치면 복사할 글을 그대로 보여 줍니다. */
function weekCard() {
  const r = weekly()
  if (r.empty) return ''
  return `<details class=card ${S.weekOpen ? 'open' : ''}><summary>지난주 돌아보기 · ${md(r.cur[0])}~${md(r.cur[1])}</summary><div class=note>${esc(reportText(r, { withBody: S.health }))}</div>
<label class=ask><input type=checkbox data-action="health" ${S.health ? 'checked' : ''}>체중 포함</label><button class="soft wide" data-action="copy-week">글로 복사</button></details>`
}

const list = ([a, b]) => dates.filter(d => d >= a && d <= b && d <= S.today)

/** 영양 자세히 · 식비 · 재고와 경제성 · 섭취 원가 (doc/analytics.md 4~6절) */
function moneyStats(range, days) {
  const names = Object.fromEntries(slots(S.items, { all: true }).map(x => [x.id, x.name]))
  const showGoal = !!currentTarget(S.meta, S.today) // 건강 상태로 목표를 숨기는 경우 목표 대비도 숨김
  const n = nutrition({ days: S.days, list: days, planOf, targets: showGoal ? S.meta.targets : null, slotName: id => names[id] || '끼니' })
  const rows = NUTRIENTS.map(x => { const a = n.avg[x.key]; return a.value === null ? '' : `<tr><td>${x.label}</td><td>${n1(a.value)}${x.unit}</td><td><small>${a.days}일</small></td></tr>` }).join('')
  const nutri = n.finished ? `<div class=card><b>영양 자세히</b>${n.goal.days ? `<p class=sub>목표 대비 평균: 열량 ${pct(n.goal.kcal)} · 단백질 ${pct(n.goal.protein)} (${n.goal.days}일)${n.sodium.days ? ` · 나트륨 한도 넘은 날 ${n.sodium.over}/${n.sodium.days}일` : ''}</p>` : ''}
${rows ? `<div class=scroll><table class=nutri><thead><tr><th>영양소</th><th>하루 평균</th><th>값이 있는 날</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}
${n.slots.length ? `<p class=sub>끼니별 평균: ${n.slots.map(x => `${esc(x.name)} ${n0(x.kcal)}kcal(${x.days}일)`).join(' · ')}</p>` : ''}
${n.top.length ? `<p class=sub>자주 먹은 음식: ${n.top.map(x => `${esc(x.name)} ${x.count}회`).join(' · ')}</p>` : ''}
${n.missingItems ? `<p class=sub>열량이나 단백질을 모르는 음식 ${n.missingItems}개</p>` : ''}
${how('기록을 마친 날만 셉니다. 영양소마다 값을 적은 음식이 있는 날로만 나눠요(모르는 값은 0으로 보지 않음). 열량·단백질에는 계획대로 먹은 끼니의 추정치가 들어가요' + (n.estimated ? `(추정 포함 ${n.estimated}일)` : '') + '. 목표 대비 = 그날 섭취 ÷ 그날의 목표(목표 이력)의 평균. 끼니별 평균은 그 끼니로 넣은 음식이 있는 날의 평균이에요.')}</div>` : ''

  const f = foodSpending(txns(), cats(), range, S.today)
  const spend = `<h2>식비</h2><div class=card>${f.count ? `<div class=row><b>식비</b><strong>${won(f.food)}</strong></div><p class=sub>하루 평균 ${f.perDay === null ? '—' : won(f.perDay)} (${f.elapsed}일) · 장보기 ${won(f.grocery)} · 외식·배달 ${won(f.out)} · 그 밖 ${won(f.other)}</p>
<div class=row><b>외식·배달 비중</b><b>${pct(f.outShare)}</b></div>` : '<p class=sub>이 기간에 거래가 없어요. 생활비 탭에서 거래를 적으면 보여요.</p>'}
${how('가계부의 결제액이에요. 식비 대분류(장보기·외식·배달·간식·보충제 등)만 더하고, 이체와 예정 거래는 빼고 환불은 차감해요. 하루 평균 = 식비 ÷ 기간 중 지난 날 수(지출이 없던 날도 셈). 외식·배달 비중 = 외식·배달 ÷ 식비.')}</div>`

  const ic = intakeCosts(S.days, days), st = stockEconomy(S.items, range, S.today), pr = prices(S.items)
  const cost = ic.cost || ic.unknown ? `<div class=row><b>재고에서 먹은 원가</b><b>${won(ic.cost)}</b></div><p class=sub>끼니 평균 ${ic.perMeal === null ? '—' : won(ic.perMeal)} (${ic.meals}끼)${ic.unknown ? ` · 원가 모름 ${ic.unknown}개` : ''}${ic.outside ? ` · 재고 밖 섭취 ${ic.outside}개(원가에 없음)` : ''}</p>` : ''
  const price = pr.length ? `<details><summary>식품별 가격(최근 산 묶음)</summary><div class=scroll><table><thead><tr><th>식품</th><th>100g</th><th>단백질 1g</th><th>100kcal</th></tr></thead><tbody>${pr.map(p => `<tr><td>${esc(p.name)}</td><td>${p.per100g === null ? '—' : won(p.per100g)}</td><td>${p.perProtein === null ? '—' : won(p.perProtein)}</td><td>${p.per100kcal === null ? '—' : won(p.per100kcal)}</td></tr>`).join('')}</tbody></table></div><small>g 환산이 없는 식품은 100g당 값을 빼고, 단백질·열량을 모르면 그 칸을 비워요.</small></details>` : ''
  const run = st.runOut.length ? `<p class=sub>곧 떨어질 식재료: ${st.runOut.slice(0, 5).map(r => `${esc(r.name)} ${r.days}일 뒤(${md(r.date)})`).join(' · ')}</p>` : ''
  const stock = cost || st.value || st.lossCount || pr.length ? `<h2>재고와 식단 비용</h2><div class=card>${cost}<div class=row><b>지금 재고 가치</b><b>${won(st.value)}</b></div><div class=row><b>버린·잃어버린 원가</b><b>${won(st.loss)}</b></div><p class=sub>이 기간 ${st.lossCount}건${st.lossUnknown ? ` · 금액 모름 ${st.lossUnknown}건` : ''}</p>${run}${price}
${how('식단 비용은 재고에서 먹은 묶음의 단가로 계산한 원가예요. 가계부 식비(결제액)와 더하지 않아요. 끼니 = 날짜와 끼니의 한 쌍이고, 끼니를 정하지 않은 음식은 그날 한 끼로 셉니다. 재고 가치 = 남은 수량 × 묶음 단가. 버린 원가 = 버림·분실 기록 × 묶음 단가. 곧 떨어질 날 = 남은 양 ÷ 최근 14일 하루 평균 소비이고, 최근 소비 기록이 3번 이상인 식재료만 보여 줘요. 가격은 식품의 단위 환산으로 g을 구해 계산해요.')}</div>` : ''
  return nutri + spend + stock
}

/** 주별 추이: 지난 8주의 출석률·평균 섭취·식비 막대. 값이 없는 주는 빈칸(—)으로 두고 0과 구분합니다. */
function trendCard() {
  const t = weeklyTrend(ctx(), { planOf, txns: txns(), cats: cats() })
  if (!t.length) return ''
  const rows = [['attendance', '운동 출석률', pct, 1], ['kcal', '평균 섭취', x => n0(x) + 'kcal'], ['food', '식비', won]]
  const graphs = rows.map(([k, name, f, max]) => {
    const vs = t.map(w => w[k]), have = vs.filter(v => v !== null)
    if (!have.length) return `<div class=trend><b>${name}</b><p class=sub>지난 ${t.length}주 동안 기록이 없어요.</p></div>`
    return `<div class=trend><div class=row><b>${name}</b><small>지난주 ${vs.at(-1) === null ? '—' : f(vs.at(-1))}</small></div>${bars(t, vs, f, max ?? Math.max(...have))}</div>`
  }).join('')
  const table = `<details class=how><summary>표로 보기</summary><div class=scroll><table><thead><tr><th>주</th>${rows.map(r => `<th>${r[1]}</th>`).join('')}</tr></thead><tbody>${t.map(w => `<tr><td>${md(w.from)}~</td>${rows.map(([k, , f]) => `<td>${w[k] === null ? '—' : f(w[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class=sub>평균 섭취는 식단 기록을 마친 날만, 식비는 지출 기록의 식비 분류만 더해요. 기록이 없는 주는 —로 두고 0으로 세지 않아요.</p></details>`
  return `<h2>주별 추이</h2><div class=card>${graphs}${table}</div>`
}

/** 막대그래프. 마지막 막대(지난주)를 진하게, 값이 없는 주는 점선 칸. */
function bars(weeks, vs, f, max) {
  const n = weeks.length, w = 304 / n, top = 14, h = 58
  const cells = vs.map((v, i) => {
    const x = Math.round((8 + i * w + w * 0.18) * 10) / 10, bw = Math.round(w * 0.64 * 10) / 10, cx = Math.round((8 + i * w + w / 2) * 10) / 10
    const label = `<text x="${cx}" y="94" text-anchor="middle" font-size="9" fill="#5b6b63">${+weeks[i].from.slice(5, 7)}/${+weeks[i].from.slice(8)}</text>`
    if (v === null) return `<rect x="${x}" y="${top + h - 6}" width="${bw}" height="6" fill="none" stroke="#c9d3cc" stroke-dasharray="2 2"/>${label}`
    const bh = max > 0 ? Math.max(2, Math.round(v / max * h * 10) / 10) : 2
    return `<rect x="${x}" y="${top + h - bh}" width="${bw}" height="${bh}" rx="2" fill="${i === n - 1 ? '#155641' : '#7fb79c'}"><title>${md(weeks[i].from)}~ ${f(v)}</title></rect>${label}`
  }).join('')
  return `<svg class=chart viewBox="0 0 320 100" role="img" aria-label="주별 막대그래프 ${n}주"><path d="M0 72H320" stroke="#e3e9df"/>${cells}</svg>`
}

/** 기간 전체를 가로축으로 쓰고, 7일 넘게 빈 구간은 선을 잇지 않습니다. */
function chart(points, [from, to]) {
  const vs = points.map(p => p[1]), lo = Math.min(...vs), hi = Math.max(...vs), span = Math.max(1, daysBetween(from, to))
  const xy = ([d, v]) => [8 + daysBetween(from, d) * 304 / span, hi === lo ? 43 : 72 - (v - lo) * 60 / (hi - lo)].map(n => Math.round(n * 10) / 10)
  const lines = segments(points).filter(s => s.length > 1).map(s => `<polyline points="${s.map(xy).join(' ')}" fill="none" stroke="#21755a" stroke-width="3"/>`).join('')
  return `<svg class=chart viewBox="0 0 320 84" role="img" aria-label="${points.length}개 측정값 그래프"><path d="M0 12H320M0 42H320M0 72H320" stroke="#e3e9df"/>${lines}${points.map(p => { const [x, y] = xy(p); return `<circle cx="${x}" cy="${y}" r="3" fill="#155641"/>` }).join('')}</svg>`
}
