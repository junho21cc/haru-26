// 맞춤 제안 카드(분석 탭 맨 위). 규칙은 domain/coach.js
import { S, ctx } from '../state.js'
import { esc } from './html.js'
import { coach, visibleTips } from '../domain/coach.js'
import { txns, cats } from '../actions/ledger.js'

const md = d => `${+d.slice(5, 7)}월 ${+d.slice(8)}일`

export function coachCard(planOf) {
  const r = coach({ ...ctx(), planOf, meta: S.meta, items: S.items, txns: txns(), cats: cats() })
  const dismissed = S.meta.coachDismissed || {}
  const tips = visibleTips(r.tips, dismissed), hidden = r.tips.length - tips.length
  const body = tips.length ? tips.map(t => `<div class="line tip"><p><span class=tag>${esc(t.kind)}</span> <b>${esc(t.title)}</b></p><p class=sub>${esc(t.why)}</p><div class="row wrap">${t.go !== undefined ? `<button class="soft small" data-go="${t.go}">${esc(t.goLabel)}</button>` : ''}<button class="soft small" data-action="coach-dismiss" data-id="${esc(t.id)}" data-sig="${esc(t.sig)}">다시 보지 않기</button></div></div>`).join('')
    : `<p class=sub>${r.tips.length ? '거절한 제안만 있어요.' : '지금은 바꿀 만한 점이 보이지 않아요. 지금처럼 기록을 이어 가세요.'}</p>`
  return `<h2>맞춤 제안</h2><div class=card><p class=sub>${md(r.range[0])} ~ ${md(r.range[1])} 기록 기준</p>${body}
${hidden ? `<button class="soft small" data-action="coach-reset">거절한 제안 ${hidden}개 다시 보기</button>` : ''}
<details class=how><summary>제안 기준</summary><p class=sub>최근 4주(어제까지) 기록으로 정해진 규칙에 맞을 때만 제안해요. 아무것도 자동으로 바꾸지 않고, 계획이나 목표는 그 화면에서 직접 바꿔요. 미기록은 실패로 보지 않고, 기록이 부족하면 기록 방법만 안내해요. 거절한 제안은 조건이 바뀌기 전까지 다시 띄우지 않아요. 사용한 정보: ${esc(r.inputsUsed.join(', '))}. 규칙 버전 ${r.engine}.</p></details></div>`
}
