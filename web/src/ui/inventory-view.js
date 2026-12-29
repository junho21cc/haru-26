// 식재료 재고 화면(식단 탭 아래). 장소별·소비기한 임박순, 쓰기·재고 맞추기·개봉, 이력, 남은 재고 가치.
import { S } from '../state.js'
import { esc } from './html.js'
import { MOVE_KINDS, STOCK_ORDERS, byFood } from '../domain/inventory.js'
import { BASIS_UNITS, unitsFor } from '../domain/food.js'
import { locs, batches, linkable, mins } from '../actions/inventory.js'
import { myFoods } from '../actions/food.js'

const won = v => Math.round(v).toLocaleString('ko-KR') + '원'
const q = v => (Math.round(v * 100) / 100).toLocaleString('ko-KR')
const u = unit => (unit === 'ml' ? 'mL' : esc(unit))
const sel = (attr, options, value, empty = '') => `<select ${attr}>${empty ? `<option value="">${empty}</option>` : ''}${options.map(([v, t]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`

function badge(s) {
  if (s.negative) return '<small class=warn-text>재고 확인 필요</small>'
  if (s.expired) return `<small class=warn-text>소비기한 ${-s.daysLeft}일 지남 · 버릴까요?</small>`
  if (s.soon) return `<small class=warn-text>소비기한 ${s.daysLeft ? s.daysLeft + '일 남음' : '오늘'}</small>`
  if (s.low) return '<small class=warn-text>최소 수량보다 적어요</small>'
  return ''
}

function batchRow(b, places) {
  const s = b.state
  const moves = b.moves.map(m => `<div class="line row"><small class=grow>${esc(m.date.slice(5))} · ${MOVE_KINDS[m.kind] || m.kind} ${m.delta > 0 ? '+' : ''}${q(m.delta)}${u(b.unit)}${m.note ? ' · ' + esc(m.note) : ''}</small><button class="soft small" data-action="inv-undo" data-key="${esc(m.key)}">되돌리기</button></div>`).join('')
  return `<details class="line inv" data-batch="${esc(b.key)}"><summary class=row><span class=grow><b>${esc(b.name)}</b> <small>${esc(b.bought.slice(5))} 구매${b.opened ? ' · 개봉' : ''}${b.expires ? ' · ~' + esc(b.expires.slice(5)) : ''}</small><br>${badge(s)}</span><b>${q(s.left)}${u(b.unit)}</b></summary>
<p class=sub>산 양 ${q(b.qty)}${u(b.unit)}${s.unitCost !== null ? ` · ${won(b.cost)} (단가 ${won(s.unitCost)}) · 남은 가치 ${won(s.value)}` : ' · 금액 모름'}${b.txn ? ' · 가계부 거래와 연결' : ''}</p>
<div class=grid><label class=field>종류${sel('data-inv="kind"', Object.entries(MOVE_KINDS).filter(([k]) => k !== 'adjust'), 'eat')}</label><label class=field>양(${u(b.unit)}) · 재고 맞추기는 센 양<input data-inv="amount" type=number min=0 step=any inputmode=decimal></label><label class=field>날짜<input data-inv="date" type=date value="${esc(S.today)}"></label><label class=field>메모 · 선택<input data-inv="note" maxlength=60></label></div>
<div class="row wrap"><button class="soft small" data-action="inv-move">기록</button>${b.opened ? '' : '<button class="soft small" data-action="inv-open">개봉</button>'}${sel('data-inv="loc" aria-label="보관 장소"', places.filter(l => !l.hidden || l.key === b.location).map(l => [l.key, l.name]), b.location)}<button class="soft small" data-action="inv-relocate">장소 옮기기</button><button class="soft small" data-action="inv-remove">잘못 넣음</button></div>
${moves ? `<p><b>이력</b></p>${moves}` : ''}</details>`
}

function addForm(places) {
  const foods = myFoods().map(f => [f.key, f.name + (f.brand ? ' · ' + f.brand : '')])
  const lines = linkable().map(l => [l.txn + '|' + l.line, `${l.date.slice(5)} ${l.name || '품목'} ${won(l.amount)}${l.store ? ' · ' + l.store : ''}`])
  return `<details ${S.invAdd ? 'open' : ''}><summary>산 식재료 넣기</summary>
${lines.length ? `<label class=field>가계부 거래와 연결 · 선택${sel('id=inv-link', lines, '', '연결 안 함')}</label><small>연결하면 이름·금액(할인·배송비 나눈 뒤)을 비워 둬도 그 품목에서 채우고, 같은 품목은 한 번만 넣을 수 있어요.</small>` : ''}
<div class=grid><label class=field>내 식품 · 선택${sel('id=inv-food', foods, '', '고르지 않음')}</label><label class=field>이름<input id=inv-name maxlength=40></label>
<label class=field>산 수량<input id=inv-qty type=number min=0 step=any inputmode=decimal></label><label class=field>단위${sel('id=inv-unit', BASIS_UNITS.map(x => [x, x === 'ml' ? 'mL' : x]), '개')}</label>
<label class=field>금액(원) · 선택<input id=inv-cost type=number min=0 step=1 inputmode=numeric></label><label class=field>보관 장소${sel('id=inv-loc', places.filter(l => !l.hidden).map(l => [l.key, l.name]), '', '식품 보관 방법대로(없으면 냉장)')}</label>
<label class=field>구매일<input id=inv-bought type=date value="${esc(S.today)}"></label><label class=field>소비기한 · 선택<input id=inv-expires type=date></label></div>
<small>무게로 쓰는 식품은 g, 음료는 mL, 개수로 먹는 식품은 개로 세면 나중에 섭취와 맞추기 쉬워요. 결제는 가계부에만 들어가고 재고 가치는 지출 합계에 더하지 않아요.</small>
<button class="primary wide" data-action="inv-add">넣기</button></details>`
}

/** 최소 수량: 정한 식품과 지금 재고, 정하기 칸 */
function minCard() {
  const list = mins(), foods = myFoods(), f = foods.find(x => x.key === S.invMin)
  if (!foods.length) return ''
  const rows = list.map(m => `<div class="line row"><span class=grow><b>${esc(m.name)}</b><br><small${m.low === false ? '' : ' class=warn-text'}>${m.low === null ? '식품의 단위가 바뀌어 비교할 수 없어요. 다시 정해 주세요' : `지금 ${q(m.have)}${u(m.unit)} · 최소 ${q(m.minQty)}${u(m.unit)}${m.low ? ' · 부족' : ''}`}${m.skipped ? ` · 단위가 달라 못 센 묶음 ${m.skipped}개` : ''}</small></span><button class="soft small" data-action="inv-min-edit" data-key="${esc(m.key)}" aria-label="${esc(m.name)} 최소 수량 고치기">고치기</button></div>`).join('')
  const units = f ? unitsFor(f) : []
  return `<details id=inv-mins ${S.invMin !== null || list.some(m => m.low !== false) ? 'open' : ''}><summary>최소 수량</summary>${rows || '<p class=sub>늘 갖춰 두고 싶은 식품에 최소 수량을 정하면, 부족할 때 홈에서 알려 주고 장보기 목록에 넣어요.</p>'}
<label class=field>식품<select data-action="inv-min-food"><option value="">고르기</option>${foods.map(x => `<option value="${esc(x.key)}" ${x.key === S.invMin ? 'selected' : ''}>${esc(x.name + (x.brand ? ' · ' + x.brand : ''))}</option>`).join('')}</select></label>
${f ? `<div class=grid><label class=field>최소 수량<input id=inv-min-qty type=number min=0 step=any inputmode=decimal value="${esc(f.minQty ?? '')}" placeholder="비우면 지움"></label><label class=field>단위${sel('id=inv-min-unit', units.map(x => [x, x]), units.includes(f.minUnit) ? f.minUnit : Object.keys(f.units || {})[0] || units[0])}</label></div><button class="soft wide" data-action="inv-min-save">최소 수량 저장</button>` : ''}
<small>내 식품과 연결한 재고만 세고, 소비기한이 지난 것은 빼요.</small></details>`
}

/** 식단 탭 아래 재고 카드 */
export function inventory() {
  const places = locs(), list = batches()
  const soon = list.filter(b => b.state.expired || b.state.soon).length, check = list.filter(b => b.state.negative).length
  const total = list.reduce((s, b) => s + (b.state.value || 0), 0), unknown = list.some(b => b.state.value === null)
  const groups = places.map(l => ({ l, items: list.filter(b => (b.location || 'location:fridge') === l.key) })).filter(g => g.items.length)
  const orphan = list.filter(b => !places.some(l => l.key === (b.location || 'location:fridge')))
  const foods = Object.values(byFood(list)).filter(f => f.batches > 1)
  return `<h2>식재료 재고</h2><div class=card id=inventory>${list.length ? `<p class=sub>${list.length}개 묶음 · 남은 가치 ${won(total)}${unknown ? ' (금액 모르는 묶음 제외)' : ''}${soon ? ` · <b class=warn-text>소비기한 임박·지남 ${soon}개</b>` : ''}${check ? ` · <b class=warn-text>재고 확인 필요 ${check}개</b>` : ''}</p>` : '<p class=sub>아직 재고가 없어요. 장을 보면 아래에서 넣으세요.</p>'}
${groups.map(g => `<p><b>${esc(g.l.name)}</b></p>${g.items.map(b => batchRow(b, places)).join('')}`).join('')}${orphan.length ? `<p><b>장소 없음</b></p>${orphan.map(b => batchRow(b, places)).join('')}` : ''}
${foods.length ? `<details><summary>식품별 합계</summary>${foods.map(f => `<div class="line row"><span class=grow>${esc(f.name)} <small>${f.batches}묶음</small></span><b>${q(f.left)}${u(f.unit)}</b></div>`).join('')}</details>` : ''}
${list.length ? `<label class=field>먹은 음식을 빼는 순서${sel('data-action="stock-order"', Object.entries(STOCK_ORDERS), S.meta.stockOrder || 'fefo')}</label><small>음식마다 다른 묶음을 고를 수도 있어요. 순서를 바꿔도 이미 뺀 기록은 그대로예요.</small>` : ''}
${minCard()}
${addForm(places)}
<details><summary>보관 장소</summary>${places.filter(l => !l.hidden).map(l => `<label class=field>이름<input data-loc="${esc(l.key)}" maxlength=20 value="${esc(l.name)}"></label>`).join('')}<div class=grid><label class=field>새 장소<input id=loc-name maxlength=20 placeholder="예: 김치냉장고"></label></div><button class="soft wide" data-action="loc-add">장소 더하기</button></details>
<small>남은 양은 산 양에서 기록한 변동을 빼서 계산해요. 내 식품과 연결한 재고는 음식을 기록하면 자동으로 빠져요.</small></div>`
}
