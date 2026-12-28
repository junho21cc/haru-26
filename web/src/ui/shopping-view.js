// 장보기 목록 화면(생활비 탭). 계산은 domain/shopping.js, 저장은 actions/shopping.js
import { S } from '../state.js'
import { esc } from './html.js'
import { addDays } from '../domain/dates.js'
import { diets } from '../domain/meals.js'
import { itemExpected, listTotal } from '../domain/shopping.js'
import { lists, itemsOf } from '../actions/shopping.js'
import { accs } from '../actions/ledger.js'
import { locs } from '../actions/inventory.js'

const won = v => Math.round(v).toLocaleString('ko-KR') + '원'
const q = v => (Math.round(v * 100) / 100).toLocaleString('ko-KR')
const u = x => (x === 'ml' ? 'mL' : esc(x || ''))
const md = d => `${+d.slice(5, 7)}/${+d.slice(8)}`

function itemRow(it, open) {
  const pack = typeof it.size === 'number' ? `${q(it.size)}${u(it.unit)}${typeof it.price === 'number' ? ' ' + won(it.price) : ''}${it.store ? ' · ' + esc(it.store) : ''}` : '처음 사는 식품 · 포장·금액 모름'
  const need = typeof it.need === 'number' ? `<br><small>필요 ${q(it.need)}${u(it.basisUnit)} ${it.keep ? `· 남겨 둘 최소 ${q(it.keep)}${u(it.basisUnit)} ` : ''}· 있음 ${q(it.have || 0)}${u(it.basisUnit)} · 모자람 ${q(it.short || 0)}${u(it.basisUnit)}${it.lost ? ` · 있는 것 중 ${q(it.lost)}${u(it.basisUnit)}은 소비기한 안에 다 못 먹어요` : ''}${it.unknown ? ` · 양을 못 바꾼 계획 ${it.unknown}개` : ''}</small>` : ''
  const exp = itemExpected(it)
  if (!open) return `<div class="line row"><span class=grow>${esc(it.name)} × ${it.packs ?? 1}</span></div>`
  return `<div class="line row"><input type=checkbox data-sh-check="${esc(it.key)}" ${it.checked ? 'checked' : ''} aria-label="${esc(it.name)} 담음"><div class=grow><b>${esc(it.name)}</b>${need}<br><small>포장 ${pack}</small></div>
<input type=number min=0 max=99 step=1 inputmode=numeric class=amt data-sh-packs="${esc(it.key)}" value="${it.packs ?? 1}" aria-label="${esc(it.name)} 포장 개수"><small>${exp === null ? '' : won(exp)}</small><button class="soft small" data-action="sh-remove" data-key="${esc(it.key)}" aria-label="${esc(it.name)} 빼기">빼기</button></div>`
}

/** 장보기 완료: 실제로 산 양과 금액을 확인합니다. 체크만으로는 거래를 만들지 않습니다. */
function checkoutForm(l, list) {
  const store = list.find(it => it.store)?.store || ''
  const rows = list.map(it => {
    const qty = it.checked && typeof it.size === 'number' ? it.size * (it.packs ?? 1) : ''
    const amt = it.checked ? (itemExpected(it) ?? '') : ''
    return `<div class="line row" data-shc="${esc(it.key)}"><span class=grow>${esc(it.name)}</span><input type=number min=0 step=any inputmode=decimal class=amt data-f=qty value="${qty}" aria-label="${esc(it.name)} 산 양"><input class=amt data-f=unit maxlength=6 value="${esc(it.unit || it.basisUnit || '개')}" aria-label="${esc(it.name)} 단위"><input type=number min=0 step=1 inputmode=numeric class=amt data-f=amount value="${amt}" aria-label="${esc(it.name)} 금액(원)"></div>`
  }).join('')
  return `<div class="card editor"><h3>장보기 완료</h3><p class=sub>실제로 산 양과 금액(원)을 확인하세요. 안 산 것은 비워 두면 빠져요. 저장하면 가계부 거래 하나와 재고 묶음이 생겨요.</p>
<div class="line row"><small class=grow>품목</small><small>산 양</small><small>단위</small><small>금액</small></div>${rows}
<div class=grid><label class=field>날짜<input id=shc-date type=date value="${esc(S.today)}"></label><label class=field>결제 수단<select id=shc-acc>${accs().filter(a => !a.hidden).map(a => `<option value="${esc(a.key)}" ${a.key === 'account:card' ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
<label class=field>구매처 · 선택<input id=shc-store maxlength=40 value="${esc(store)}"></label><label class=field>보관 장소<select id=shc-loc>${locs().filter(x => !x.hidden).map(x => `<option value="${esc(x.key)}">${esc(x.name)}</option>`).join('')}</select></label></div>
<div class=grid><button class=primary data-action="sh-done" data-key="${esc(l.key)}">거래·재고로 저장</button><button class=soft data-action="sh-checkout" data-key="">닫기</button></div></div>`
}

function listCard(l) {
  const list = itemsOf(l.key), open = l.status !== 'done'
  const t = listTotal(list), checked = list.filter(it => it.checked).length
  const head = `<div class=row><b class=grow>${esc(l.name || '')}</b><small>${open ? `담음 ${checked}/${list.length}` : `완료 ${l.done ? md(l.done) : ''}`}</small></div>`
  if (!open) {
    const tx = l.txn && S.items[l.txn]
    return `<details class=card><summary>${esc(l.name || '')} · 완료${tx && !tx.deleted ? ` · 거래 ${won(tx.total || 0)}` : ''}</summary>${list.map(it => itemRow(it, false)).join('')}<button class="soft small" data-action="sh-remove-list" data-key="${esc(l.key)}">목록 지우기</button><small>목록을 지워도 거래와 재고는 그대로예요.</small></details>`
  }
  return `<div class=card>${head}<p class=sub>${md(l.from)}~${md(l.to)} 식단 기준 · 예상 ${won(t.sum)}${t.unknown ? ` + 금액 모름 ${t.unknown}개` : ''}</p>${list.map(it => itemRow(it, true)).join('') || '<p class=sub>살 것이 없어요.</p>'}
<div class=row><input class=grow id="sh-new-${esc(l.key)}" maxlength=40 placeholder="직접 더하기(예: 두부)" aria-label="살 것 직접 더하기"><button class="soft small" data-action="sh-add" data-key="${esc(l.key)}">더하기</button></div>
<small>체크는 담았다는 표시예요. 결제는 "장보기 완료"에서 금액을 확인해야 기록돼요.</small>
<div class="row wrap"><button class="soft small" data-action="sh-checkout" data-key="${esc(l.key)}">장보기 완료</button><button class="soft small" data-action="sh-remove-list" data-key="${esc(l.key)}">목록 지우기</button></div></div>${S.shopCheckout === l.key ? checkoutForm(l, list) : ''}`
}

export function shopping() {
  const hasDiet = diets(S.items).some(d => !d.off)
  const from = S.today, to = addDays(S.today, 6)
  const make = `<div class=card><p class=sub>${hasDiet ? '내 식단에 필요한 양에서 지금 재고를 날짜순으로(소비기한 당일까지) 빼고, 지난번에 산 포장 단위와 가격으로 개수와 예상 금액을 채워요. 최소 수량을 정한 식품은 그만큼 남게 더해요.' : '식단 탭에서 "내 식단"을 만들면 필요한 양을 계산해 줘요. 지금은 최소 수량보다 적은 식품만 채우고, 나머지는 직접 더할 수 있어요.'}</p>
<div class=grid><label class=field>시작<input id=sh-from type=date value="${esc(from)}"></label><label class=field>끝<input id=sh-to type=date value="${esc(to)}"></label></div><button class="soft wide" data-action="sh-make">장보기 목록 만들기</button></div>`
  const all = lists()
  return `<h2>장보기 목록</h2><div class=shop>${all.filter(l => l.status !== 'done').map(listCard).join('')}${make}${all.filter(l => l.status === 'done').slice(0, 5).map(listCard).join('')}</div>`
}
