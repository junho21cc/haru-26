// 식단 추천 카드(식단 탭). 계산은 domain/recommend-diet.js. 결과는 초안이고, 적용·거절은 사용자가 고릅니다.
import { S, dates } from '../state.js'
import { esc } from './html.js'
import { weekday } from '../domain/dates.js'
import { recommendDay, substitutes, roleOf } from '../domain/recommend-diet.js'
import { currentTarget } from '../domain/profile.js'
import { COOK, DIETS } from '../domain/life.js'
import { toBasis } from '../domain/food.js'
import { dailyFoodBudget } from '../domain/insights.js'
import { holdings } from '../domain/shopping.js'
import { txns, cats } from '../actions/ledger.js'
import { myFoods } from '../actions/food.js'
import { mySlots, todayDiet } from '../actions/meals.js'
import { recoHistory } from './reco-history.js'

const DAYS = ['월', '화', '수', '목', '금', '토', '일']
const won = v => Math.round(v).toLocaleString('ko-KR') + '원'
const n0 = v => Math.round(v).toLocaleString('ko-KR')
const u = x => (x === 'ml' ? 'mL' : esc(x))

/** 하루 식비 기준(내 정보에서 고름). 월 식비가 없으면 null */
const dailyBudget = () => dailyFoodBudget(S.meta.life, txns(), cats(), S.today)
const budgetText = b => (b.mode === 'left'
  ? `하루 식비 기준 ${won(b.amount)} = (월 식비 ${won(b.budget)} − 이번 달 쓴 식비 ${won(b.spent)}) ÷ 남은 ${b.daysLeft}일. 이미 산 재고는 빼고 새로 살 금액과 견줘요.`
  : `하루 식비 기준 ${won(b.amount)} = 월 식비 ${won(b.budget)} ÷ 30. 이번 달 지출은 반영하지 않아요.`) + ' 기준은 내 정보에서 바꿀 수 있어요.'
/** 식품마다 지금 있는 재고(기준 단위) */
const ownedFoods = () => Object.fromEntries(myFoods().map(f => [f.key, holdings(S.items, f, f.key, S.today, S.today).have]))

export function runRecommend(day) {
  const t = currentTarget(S.meta, S.today), b = dailyBudget()
  return recommendDay({ items: S.items, foods: myFoods(), limits: S.meta.limits || {}, today: S.today, days: S.days, slots: mySlots(), target: t && { kcal: t.kcal, protein: t.protein }, budget: b ? b.amount : null, owned: b?.mode === 'left' ? ownedFoods() : null, life: S.meta.life || {}, day })
}

/** 내 식단에 들어 있는 식품의 주간 양(기준 단위) */
function weeklyAmounts(diet) {
  const out = {}
  for (let d = 0; d < 7; d++) for (const list of Object.values(diet?.['d' + d] || {})) for (const e of list) {
    const f = e.src && S.items[e.src]
    const b = f && toBasis(f, e.amount, e.unit)
    if (b !== null && b !== undefined) out[e.src] = (out[e.src] || 0) + b
  }
  return out
}

export function recommendCard() {
  const day = S.dietDay ?? weekday(dates[S.i])
  const r = S.recDraft, budget = dailyBudget()
  let body = `<p class=sub>목표 열량·단백질, 알레르기·식단 제한·피하는 음식, 직접 조리·식사할 수 있는 때·일하는 요일(내 정보), 재고 소비기한, 가격으로 ${DAYS[day]}요일 식단 초안을 만들어요. 알레르기 식품은 어떤 경우에도 넣지 않아요.</p><button class="soft wide" data-action="rec-run">${DAYS[day]}요일 식단 추천 받기</button>${budget ? `<p class=sub>${budgetText(budget)}</p>` : ''}`
  if (r && r.day === day) {
    const res = r.result
    if (res.status !== 'ok') body = `<p><b>추천할 수 없어요</b></p>${res.reasons.map(x => `<p class=sub>${esc(x)}</p>`).join('')}<button class="soft small" data-action="rec-close">닫기</button>`
    else {
      const t = res.totals
      body = `<p><b>${DAYS[day]}요일 추천 초안</b> <small>적용하기 전에는 아무것도 바뀌지 않아요</small></p>${res.draft.map(m => `<p><b>${esc(m.name)}</b> ${m.items.map(it => `${esc(it.name)} ${it.amount}${u(it.unit)}${it.soon !== null ? ' <span class=tag>임박</span>' : ''}`).join(' · ')}</p>`).join('')}
<p class=sub>합계 ${n0(t.kcal)}kcal · 단백질 ${n0(t.protein)}g · 예상 ${won(t.cost)}${t.costUnknown ? ` + 가격 모름 ${t.costUnknown}개` : ''}${t.pay !== null && t.pay !== undefined ? ` · 새로 살 금액 ${won(t.pay)}` : ''}${budget ? ` · 하루 예산 ${won(budget.amount)}` : ''}</p>${budget ? `<p class=sub>${budgetText(budget)}</p>` : ''}
${res.warnings.map(x => `<p class=sub><b>확인:</b> ${esc(x)}</p>`).join('')}
<details><summary>추천 이유와 사용한 정보</summary>${res.reasons.map(x => `<p class=sub>${esc(x)}</p>`).join('')}<p class=sub>목표 ${n0(res.inputsUsed.target.kcal)}kcal · 단백질 ${n0(res.inputsUsed.target.protein)}g · 내 식품 ${res.inputsUsed.foods}개 · 알레르기 ${esc(res.inputsUsed.limits.allergies.join(', ') || '없음')} · 식단 제한 ${esc(DIETS[res.inputsUsed.limits.diet] || '제한 없음')} · 직접 조리 ${esc(COOK[res.inputsUsed.cook] || '정하지 않음')} · ${res.inputsUsed.workday ? '일하는 날' : '일하는 날 아님'}</p></details>
<div class=grid><button class=primary data-action="rec-apply">내 식단 ${DAYS[day]}요일에 적용</button><button class=soft data-action="rec-close">거절</button></div>`
    }
  }
  const diet = todayDiet(dates[S.i]) || todayDiet(S.today)
  let subs = ''
  if (diet) {
    const week = weeklyAmounts(diet), rows = []
    for (const [key, amount] of Object.entries(week)) {
      const s = substitutes({ items: S.items, foods: myFoods(), limits: S.meta.limits || {}, foodKey: key, weekly: amount, today: S.today, days: S.days, cook: S.meta.life?.cook })[0]
      if (!s || s.saving < 100) continue
      const k = roleOf(S.items[key]) === 'protein' ? 'protein' : 'kcal'
      rows.push(`<div class="line row"><span class=grow>${esc(S.items[key].name)} → <b>${esc(s.name)}</b><br><small>같은 ${k === 'protein' ? '단백질' : '열량'}에 일주일 약 ${won(s.saving)} 아껴요 · ${s.diff.key === 'kcal' ? '열량' : '단백질'} ${s.diff.value > 0 ? '+' : ''}${n0(s.diff.value)}${s.diff.key === 'kcal' ? 'kcal' : 'g'}</small></span><button class="soft small" data-action="rec-sub" data-from="${esc(key)}" data-to="${esc(s.key)}" data-nut="${k}">바꾸기</button></div>`)
    }
    if (rows.length) subs = `<p><b>더 싼 대체 식품</b></p>${rows.join('')}<small>가격은 최근 산 묶음 기준이에요. 바꾸면 내 식단의 그 식품이 모두 같은 영양 양으로 바뀌어요.</small>`
  }
  return `<h2>식단 추천</h2><div class=card>${body}${subs}${recoHistory('diet')}</div>`
}
