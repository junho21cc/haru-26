// 맞춤 제안 카드(분석 탭 맨 위). 규칙은 domain/coach.js
import { S, ctx } from '../state.js'
import { esc } from './html.js'
import { coach, visibleTips, applyText } from '../domain/coach.js'
import { txns, cats } from '../actions/ledger.js'

const md = d => `${+d.slice(5, 7)}월 ${+d.slice(8)}일`

const result = planOf => coach({ ...ctx(), planOf, meta: S.meta, items: S.items, txns: txns(), cats: cats() })
/** 바꾸기 버튼을 누른 순간의 제안(화면을 연 뒤 기록이 바뀌었을 수 있어 다시 계산) */
export const tipNow = (planOf, id) => result(planOf).tips.find(t => t.id === id)

export function coachCard(planOf) {
  const r = result(planOf)
  const dismissed = S.meta.coachDismissed || {}
  const tips = visibleTips(r.tips, dismissed), hidden = r.tips.length - tips.length
  const body = tips.length ? tips.map(t => `<div class="line tip"><p><span class=tag>${esc(t.kind)}</span> <b>${esc(t.title)}</b></p><p class=sub>${esc(t.why)}</p>${t.apply ? `<p class=sub><b>바꾸기</b>: ${esc(applyText(t.apply))}</p>` : ''}<div class="row wrap">${t.apply ? `<button class=small data-action="coach-apply" data-id="${esc(t.id)}">바꾸기</button>` : ''}${t.go !== undefined ? `<button class="soft small" data-go="${t.go}">${esc(t.goLabel)}</button>` : ''}<button class="soft small" data-action="coach-dismiss" data-id="${esc(t.id)}" data-sig="${esc(t.sig)}">다시 보지 않기</button></div></div>`).join('')
    : `<p class=sub>${r.tips.length ? '거절한 제안만 있어요.' : '지금은 바꿀 만한 점이 보이지 않아요. 지금처럼 기록을 이어 가세요.'}</p>`
  return `<h2>맞춤 제안</h2><div class=card><p class=sub>${md(r.range[0])} ~ ${md(r.range[1])} 기록 기준</p>${body}
${hidden ? `<button class="soft small" data-action="coach-reset">거절한 제안 ${hidden}개 다시 보기</button>` : ''}
<details class=how><summary>제안 기준</summary><p class=sub>최근 4주(어제까지) 기록으로 정해진 규칙에 맞을 때만 제안해요. 아무것도 자동으로 바꾸지 않아요. "바꾸기"가 있는 제안은 확인을 누를 때만 새 계획 버전이나 새 목표를 만들고, 이전 버전과 목표는 기록에 남아요. 운동은 주 2일 아래로, 열량은 하루 1,200kcal 아래로 줄이는 바꾸기는 만들지 않아요. 미기록은 실패로 보지 않고, 기록이 부족하면 기록 방법만 안내해요. 거절한 제안은 조건이 바뀌기 전까지 다시 띄우지 않아요. 사용한 정보: ${esc(r.inputsUsed.join(', '))}. 규칙 버전 ${r.engine}.</p></details></div>`
}
