// 지난 추천 기록 목록. 계획 추천받기와 식단 추천 카드 아래에 접어서 보여 줍니다. 규칙은 domain/reco-log.js
import { S } from '../state.js'
import { STATUS, tally } from '../domain/reco-log.js'
import { esc } from './html.js'

const DAYS = '월화수목금토일'
/** 저장은 UTC(ISO)로, 보여 줄 때는 이 기기 시간대로 */
const when = iso => {
  const d = new Date(iso)
  if (!iso || isNaN(d)) return ''
  const two = n => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())}`
}

function summary(e) {
  if (e.type === 'plan') {
    const days = (e.proposal?.days || []).map((t, d) => (t === '휴식' ? '' : `${DAYS[d]} ${t}`)).filter(Boolean).join(' · ')
    return `${esc(e.proposal?.start || '')}부터 ${esc(e.proposal?.weeks || '')}주 · ${esc(days)}`
  }
  const t = e.proposal?.totals
  return `${DAYS[e.proposal?.day] || ''}요일 · ${(e.proposal?.meals || []).map(m => esc(m.name)).join('·')}${t ? ` · ${t.kcal}kcal 단백질 ${t.protein}g${t.cost ? ` ${t.cost.toLocaleString('ko-KR')}원` : ''}` : ''}`
}

/** type: 'plan' | 'diet'. 기록이 없으면 빈 문자열 */
export function recoHistory(type) {
  const list = (S.meta.recoLog || []).filter(e => e.type === type).slice().reverse()
  if (!list.length) return ''
  const n = tally(S.meta.recoLog, type)
  const counts = ['accepted', 'edited', 'rejected'].filter(k => n[k]).map(k => `${STATUS[k]} ${n[k]}`).join(' · ')
  return `<details class=history><summary>지난 추천 ${list.length}개${counts ? ` · ${counts}` : ''}</summary><p class=sub>추천할 때의 조건 요약, 엔진 버전, 이유와 결정을 이 기기와 동기화된 서버에 남겨요. 건강 확인 답이나 나이는 남기지 않아요.</p>${list.slice(0, 10).map(e => `<div class=line><div class=grow><b>${when(e.at)}</b> <span class=tag>${STATUS[e.status] || esc(e.status)}</span><br><small>${summary(e)}</small>${e.reasons?.length ? `<details><summary>이유 ${e.reasons.length}개 · ${esc(e.engine)}</summary>${e.reasons.map(t => `<p class=sub>· ${esc(t)}</p>`).join('')}${(e.warnings || []).map(t => `<p class=sub>⚠ ${esc(t)}</p>`).join('')}</details>` : ''}</div></div>`).join('')}${list.length > 10 ? `<p class=sub>최근 10개만 보여 줘요. 내려받기 파일에는 최근 30개가 모두 들어 있어요.</p>` : ''}</details>`
}
