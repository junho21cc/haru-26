// 생활비 화면: 월 합계·계획 예산, 지출·수입·이체·환불 입력(품목 나누기), 거래 목록, 옛 합계 이전, 계좌·카테고리 관리.
import { S, P, dates, mon } from '../state.js'
import { num } from '../domain/records.js'
import { emptyDraft, TXN_TYPES, ACCOUNT_KINDS, periodTotals, byParent, balances, catLabel, legacyTotals, pendingLegacy, lineGap, txnFromDraft, LEGACY_CATS, LEGACY_LABELS } from '../domain/ledger.js'
import { txns, cats, accs } from '../actions/ledger.js'
import { budgets, recurrings } from '../actions/budget.js'
import { PERIODS, rangeOf, budgetStatus, budgetsOn, overAllocated, pendingRecurring, budgetsFromPlan } from '../domain/budget.js'
import { esc } from './html.js'

export const won = v => Math.round(v).toLocaleString('ko-KR') + '원'
const bar = (v, max) => (max ? `<progress value="${Math.min(v, max)}" max="${max}"></progress>` : '')
const monthDates = () => new Set(dates.filter((_, j) => mon(j) === S.m))

/** 선택한 달의 합계(새 거래 + 아직 옮기지 않은 옛 합계) */
export function monthTotals() {
  const set = monthDates(), inRange = d => set.has(d)
  const t = periodTotals(txns(), inRange), old = legacyTotals(S.days, S.items, inRange)
  const byCat = { ...t.byCat }
  for (const [k, v] of Object.entries(old.byCat)) byCat[k] = (byCat[k] || 0) + v
  return { expense: t.expense + old.expense, income: t.income, byCat, oldExpense: old.expense }
}

/** 월 합계 카드. 기존 계획 예산(2027년 1~6월)과 비교합니다. 예산 기능은 6-6에서 바뀝니다. */
function planTotals() {
  const a = P.budget[S.m], m = monthTotals(), all = cats(), top = byParent(m.byCat, all)
  const plan = num(a?.[5]), left = plan - m.expense
  // 계획 예산 칸: 장보기·프로틴·헬스장·주거·기타
  const spent = [m.byCat['category:food.grocery'] || 0, m.byCat['category:food.supplement'] || 0, m.byCat['category:health.gym'] || 0, top['category:home'] || 0]
  spent.push(m.expense - spent.reduce((s, x) => s + x, 0))
  const rows = Object.entries(top).filter(([k, v]) => v && all.find(c => c.key === k)?.flow !== 'income').sort((x, y) => y[1] - x[1])
    .map(([k, v]) => `<div class="row line"><span>${esc(catLabel(all, k))}</span><b>${won(v)}</b></div>`).join('')
  return `<div class=card><small>${a ? esc(a[0]) : ''} 지출 / 계획 예산</small><div class=row><strong>${won(m.expense)}</strong>${plan ? `<b>${won(plan)}</b>` : ''}</div>${bar(m.expense, plan)}
${plan ? `<p>${left < 0 ? '예산 초과' : '남은 예산'} ${won(Math.abs(left))}</p>` : ''}${m.income ? `<p class=sub>수입 ${won(m.income)} · 이체는 합계에 넣지 않아요.</p>` : ''}
<details><summary>계획 예산 칸별</summary>${LEGACY_LABELS.map((c, k) => `<div class="row line"><b>${c}</b><span>${won(spent[k])} <small>/ ${k == 4 ? '미정' : esc(a?.[k + 1] ?? '-') + '원'}</small></span></div>`).join('')}</details>
${rows ? `<details open><summary>카테고리별</summary>${rows}</details>` : ''}${m.oldExpense ? `<small>아직 거래로 옮기지 않은 옛 하루 합계 ${won(m.oldExpense)}이 들어 있어요.</small>` : ''}</div>`
}

const sel = (attr, options, value, empty = '') => `<select ${attr}>${empty ? `<option value="">${empty}</option>` : ''}${options.map(([v, t]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`

/** 카테고리 고르기: 대분류별 묶음. 숨긴 카테고리는 이미 고른 값일 때만 보입니다. */
function catSelect(attr, flow, value) {
  const all = cats(), use = c => c.flow === flow && (!c.hidden || c.key === value)
  const tops = all.filter(c => !c.parent && use(c))
  const opt = c => `<option value="${esc(c.key)}" ${c.key === value ? 'selected' : ''}>${esc(c.name)}</option>`
  return `<select ${attr}><option value="">카테고리</option>${tops.map(t => {
    const kids = all.filter(c => c.parent === t.key && use(c))
    return kids.length ? `<optgroup label="${esc(t.name)}">${opt({ ...t, name: t.name + ' (전체)' })}${kids.map(opt).join('')}</optgroup>` : opt(t)
  }).join('')}</select>`
}

const accOptions = () => accs().filter(a => !a.hidden || [S.txnDraft?.account, S.txnDraft?.toAccount].includes(a.key)).map(a => [a.key, a.name])

/** 입력 칸. 종류를 바꾸거나 품목을 더할 때 이 부분만 다시 그립니다. */
export function txnForm() {
  const d = S.txnDraft, flow = d.type === 'income' ? 'income' : 'expense'
  const f = (k, title, type = 'text', extra = '') => `<label class=field>${title}<input data-tx="${k}" type="${type}" ${extra} value="${esc(d[k] ?? '')}"></label>`
  const types = Object.entries(TXN_TYPES).map(([k, t]) => `<button class="soft small ${d.type === k ? 'on' : ''}" aria-pressed="${d.type === k}" data-action="tx-type" data-type="${k}">${t}</button>`).join('')
  const money = 'inputmode=numeric min=0 step=1'
  const head = d.type === 'transfer'
    ? `<div class=grid>${f('amount', '금액(원)', 'number', money)}${f('date', '날짜', 'date')}<label class=field>보내는 계좌${sel('data-tx="account"', accOptions(), d.account, '선택')}</label><label class=field>받는 계좌${sel('data-tx="toAccount"', accOptions(), d.toAccount, '선택')}</label></div><small>계좌 사이 이동·저축·카드 대금 납부는 이체예요. 지출·수입 합계에 넣지 않아요.</small>`
    : `<div class=grid>${f('amount', d.split ? '실제 결제액(원) · 비우면 품목 합' : '금액(원)', 'number', money)}${f('date', '날짜', 'date')}${d.split ? '' : `<label class=field>카테고리${catSelect('data-tx="cat"', flow, d.cat)}</label>`}<label class=field>${d.type === 'income' ? '받은 계좌' : '결제 수단'}${sel('data-tx="account"', accOptions(), d.account, '선택 안 함')}</label>${f('store', d.type === 'income' ? '보낸 곳 · 선택' : '구매처 · 선택', 'text', 'maxlength=40')}${f('time', '시각 · 선택', 'time')}</div>${d.type === 'refund' ? '<small>환불은 고른 카테고리의 지출에서 빠져요.</small>' : ''}`
  const split = d.type === 'transfer' ? '' : d.split ? splitEditor(d, flow) : '<button class="soft small" data-action="tx-split">품목 나누기</button>'
  return `<div class="grid four">${types}</div>${head}${split}${f('memo', '메모 · 선택', 'text', 'maxlength=100')}
<div class=grid><button class="primary" data-action="tx-save">${S.txnEdit ? '고친 내용 저장' : '저장'}</button>${S.txnEdit ? '<button class=soft data-action="tx-cancel">취소</button>' : ''}</div>`
}

function splitEditor(d, flow) {
  const rows = d.lines.map((l, n) => `<div class="grid split-line"><label class=field>상품${`<input data-line="${n}" data-lk="name" maxlength=40 value="${esc(l.name)}">`}</label><label class=field>카테고리${catSelect(`data-line="${n}" data-lk="cat"`, flow, l.cat)}</label><label class=field>정상가<input data-line="${n}" data-lk="list" type=number inputmode=numeric min=0 step=1 value="${esc(l.list)}"></label><label class=field>금액<input data-line="${n}" data-lk="amount" type=number inputmode=numeric min=0 step=1 value="${esc(l.amount)}"></label></div>`).join('')
  return `<div class="card editor"><b>품목 나누기</b>${rows}<div class=row><button class="soft small" data-action="tx-line-add">줄 더하기</button>${d.lines.length > 1 ? '<button class="soft small" data-action="tx-line-del">마지막 줄 빼기</button>' : ''}</div>
<div class=grid><label class=field>할인(원)<input data-tx="discount" type=number inputmode=numeric min=0 step=1 value="${esc(d.discount)}"></label><label class=field>배송비(원)<input data-tx="shipping" type=number inputmode=numeric min=0 step=1 value="${esc(d.shipping)}"></label></div>
<button class="soft small" data-action="tx-allocate">정상가로 할인·배송비 나누기</button><p class=sub id=tx-gap>${gapText()}</p><button class="soft small" data-action="tx-unsplit">나누기 그만</button></div>`
}

/** 품목 합과 결제액의 차이 안내 */
export function gapText() {
  const t = txnFromDraft(S.txnDraft)
  if (!t.lines?.length) return '줄마다 금액을 넣으세요.'
  const g = lineGap(t)
  if (!g) return `품목 합계 ${won(t.total || 0)} · 결제액과 같아요.`
  return `품목 합계가 결제액보다 ${won(Math.abs(g))} ${g > 0 ? '적어요' : '많아요'}. <button class="soft small" data-action="tx-gap-last">차액을 마지막 줄에</button>`
}

function txnLine(t, all, accounts) {
  const sign = t.type === 'income' || t.type === 'refund' ? '+' : t.type === 'transfer' ? '' : '−'
  const acc = k => accounts.find(a => a.key === k)?.name || ''
  const what = t.type === 'transfer' ? `${esc(acc(t.account))} → ${esc(acc(t.toAccount))}` : (t.lines || []).map(l => esc(l.name || catLabel(all, l.cat))).join(', ')
  return `<div class="line row"><div class=grow><small>${esc(t.date.slice(5))}${t.time ? ' ' + esc(t.time) : ''} · ${TXN_TYPES[t.type]}${t.store ? ' · ' + esc(t.store) : ''}${t.source === 'legacy' ? ' · 옛 기록' : ''}</small><br>${what}${t.memo ? ` <small>${esc(t.memo)}</small>` : ''}</div><b>${sign}${won(t.total)}</b><button class="soft small" data-action="tx-edit" data-key="${esc(t.key)}">고치기</button><button class="soft small" aria-label="거래 지우기" data-action="tx-remove" data-key="${esc(t.key)}">지우기</button>${receiptButton(t)}</div>`
}

/** 영수증 사진: 이 기기에 있으면 보기, 없으면 첨부(카메라나 사진첩) */
function receiptButton(t) {
  if (!S.receiptsOk || !t.key) return ''
  if (S.receipts.has(t.key)) return `<button class="soft small" data-action="receipt-view" data-key="${esc(t.key)}">영수증</button>`
  return `<label class="soft small filebtn">영수증 첨부<input type=file accept="image/*" data-receipt="${esc(t.key)}" hidden></label>`
}

/** 펼친 영수증 사진 */
function receiptView() {
  const r = S.receiptView
  if (!r || !S.items[r.key]) return ''
  const t = S.items[r.key]
  return `<div class="card editor" id=receipt-view><b>영수증 · ${esc(t.date)} ${won(t.total)}${t.store ? ' · ' + esc(t.store) : ''}</b><img class=receipt src="${esc(r.url)}" alt="영수증 사진"><small>이 기기에만 저장돼 있어요. 다른 기기와 동기화되지 않고 백업 파일에도 들어가지 않아요.</small><div class=grid><button class=soft data-action="receipt-close">닫기</button><button class=soft data-action="receipt-remove" data-key="${esc(r.key)}">사진 지우기</button></div></div>`
}

function migrateCard() {
  const list = pendingLegacy(S.days, S.items)
  if (!list.length) return ''
  const sum = k => list.filter(x => x.fields.type === 'expense' && x.fields.lines[0].cat === LEGACY_CATS[k]).reduce((s, x) => s + x.fields.total, 0)
  const got = list.filter(x => x.id.endsWith('.support')).reduce((s, x) => s + x.fields.total, 0), used = list.filter(x => x.id.endsWith('.used')).reduce((s, x) => s + x.fields.total, 0)
  return `<div class="card warn"><b>옛 하루 합계를 거래로 옮길 수 있어요</b><p class=sub>${list.length}건. 옮겨도 원래 기록은 지우지 않고, 합계는 그대로예요. 먼저 백업을 받아 두세요.</p>
${LEGACY_LABELS.map((c, k) => sum(k) ? `<div class="row line"><span>${c} → ${esc(catLabel(cats(), LEGACY_CATS[k]))}</span><b>${won(sum(k))}</b></div>` : '').join('')}
${got ? `<div class="row line"><span>받은 지원금 → 지원금 계좌 수입</span><b>${won(got)}</b></div>` : ''}${used ? `<div class="row line"><span>지원금 사용 → 지원금에서 현금으로 이체(지출에 이미 들어 있어 다시 세지 않음)</span><b>${won(used)}</b></div>` : ''}
<div class=grid><button class=soft data-action="backup">백업 받기</button><button class=primary data-action="ledger-migrate">거래로 옮기기</button></div></div>`
}

function accountsCard(list) {
  const bal = balances(txns(), list)
  return `<details><summary>계좌 잔액</summary>${list.filter(a => !a.hidden).map(a => `<div class="line row"><div class=grow><b>${esc(a.name)}</b> <small>${ACCOUNT_KINDS[a.kind] || ''}</small><br><small>잔액 ${won(bal[a.key])}</small></div><label class=field>이월 잔액<input data-acc="${esc(a.key)}" type=number inputmode=numeric step=1 value="${a.opening || ''}"></label>${a.custom ? `<button class="soft small" data-action="acc-hide" data-key="${esc(a.key)}">숨기기</button>` : ''}</div>`).join('')}
<small>이월 잔액은 앱을 쓰기 시작할 때 계좌에 있던 돈이에요. 지출·수입 합계에는 들어가지 않아요.</small>
<div class=grid><label class=field>새 계좌 이름<input id=acc-name maxlength=20></label><label class=field>종류${sel('id=acc-kind', Object.entries(ACCOUNT_KINDS), 'bank')}</label></div><button class="soft wide" data-action="acc-add">계좌 더하기</button></details>`
}

function categoriesCard(all) {
  const row = c => `<div class="line row cat-row ${c.parent ? 'sub' : ''}"><input data-cat="${esc(c.key)}" maxlength=20 aria-label="카테고리 이름" value="${esc(c.name)}">${c.fixed ? '<small>고정비</small>' : ''}<button class="soft small" aria-label="위로" data-action="cat-up" data-key="${esc(c.key)}">↑</button><button class="soft small" aria-label="아래로" data-action="cat-down" data-key="${esc(c.key)}">↓</button><button class="soft small" data-action="cat-hide" data-key="${esc(c.key)}">${c.hidden ? '다시 쓰기' : '숨기기'}</button></div>`
  const group = flow => all.filter(c => !c.parent && c.flow === flow).map(t => row(t) + all.filter(c => c.parent === t.key).map(row).join('')).join('')
  const tops = all.filter(c => !c.parent && c.flow === 'expense' && !c.hidden).map(c => [c.key, c.name])
  return `<details><summary>카테고리 관리</summary><p class=sub>이름을 고치면 바로 저장돼요. 숨긴 카테고리의 지난 거래는 그대로예요.</p><b>지출</b>${group('expense')}<b>수입</b>${group('income')}
<div class=grid><label class=field>새 카테고리<input id=cat-name maxlength=20></label><label class=field>위치${sel('id=cat-parent', [['in', '수입 카테고리'], ...tops.map(([k, n]) => [k, n + ' 아래'])], '', '지출 대분류')}</label></div><button class="soft wide" data-action="cat-add">카테고리 더하기</button></details>`
}

// ---------- 예산 ----------

const planRange = () => ({ start: dates[0], end: dates.at(-1) })
const md = d => `${+d.slice(5, 7)}/${+d.slice(8)}`
/** 계획 예산 행의 달('YYYY-MM') */
export const planMonths = () => P.budget.map((_, n) => dates.find((_, j) => mon(j) === n)?.slice(0, 7))
/** 예산 계산에 쓰는 거래: 새 거래 + 아직 옮기지 않은 옛 하루 합계 */
const budgetTxns = () => [...txns(), ...pendingLegacy(S.days, S.items).map(x => x.fields)]
/** 날짜가 든 달의 반복 결제 예정 */
export const pendingFor = day => { const r = rangeOf('month', day); return pendingRecurring(recurrings(), S.items, r.start, r.end) }

function budgetLabel(b) {
  if (b.period === 'day') return `${md(b.start)} 하루 예산${b.from && b.from !== b.start ? ` (${md(b.from)}부터 매일)` : ' (이날부터 매일)'}`
  if (b.period === 'month') return `${+b.start.slice(5, 7)}월 예산`
  if (b.period === 'week') return `${md(b.start)}~${md(b.end)} 주 예산`
  if (b.period === 'plan') return '계획 기간 예산'
  return `${md(b.start)}~${md(b.end)} 예산`
}

function statusCard(b, list, all, today) {
  const pend = pendingRecurring(recurrings(), S.items, b.start, b.end)
  const s = budgetStatus(b, list, all, today, pend)
  const subs = list === null ? [] : budgetsOn(budgets(), b.start).filter(x => x.cat && x.start === b.start && x.end === b.end)
    .map(x => ({ x, s: budgetStatus(x, list, all, today, pend) })).sort((p, q) => (q.s.rate ?? -1) - (p.s.rate ?? -1))
  const line = ({ x, s }) => `<div class="line bline"><div class=row><span>${esc(catLabel(all, x.cat))}</span><span>${won(s.spent)} <small>/ ${won(x.amount)}</small></span></div>${bar(s.spent, x.amount)}${s.left < 0 ? `<small class=warn-text>${won(-s.left)} 넘었어요</small>` : s.over ? `<small class=warn-text>이대로면 ${won(s.over)} 넘을 것 같아요</small>` : ''}</div>`
  const oneDay = s.days === 1
  const pace = oneDay ? '' : s.elapsed ? `<p class=sub>하루 평균 ${won(s.avg)} · 기록한 날 ${s.recordedDays}/${s.elapsed}일${s.recordedDays < s.elapsed / 2 ? ' · 기록 안 한 날이 많으면 예상이 실제보다 적게 나와요' : ''}</p>` : `<p class=sub>아직 기간 전이에요.</p>`
  return `<div class=card><small>${esc(budgetLabel(b))}${b.cat ? ' · ' + esc(catLabel(all, b.cat)) : ''}</small><div class=row><strong>${won(s.spent)}</strong><b>${won(b.amount)}</b></div>${bar(s.spent, b.amount)}
<p>${s.left < 0 ? `예산 초과 ${won(-s.left)}` : `남은 예산 ${won(s.left)}`}${s.perDay !== null && !oneDay ? ` · 하루 ${won(s.perDay)} <small>(오늘 포함 ${s.remaining}일)</small>` : ''}</p>${pace}
${s.planned ? `<p class=sub>남은 반복 결제 예정 ${won(s.planned)}</p>` : ''}${s.elapsed && s.elapsed < s.days ? `<p class="${s.over ? 'warn-text' : 'sub'}">기간 말 예상 ${won(s.forecast)}${s.over ? ` · 예상 초과 ${won(s.over)}` : ''} <small>(고정비 ${won(s.fixed + s.planned)} + 변동비 하루 평균 × ${s.days}일)</small></p>` : ''}
${subs.length ? `<details open><summary>카테고리 예산</summary>${subs.map(line).join('')}</details>` : ''}</div>`
}

/** 월 합계·예산 카드. 선택한 날이 든 예산이 있으면 예산 현황, 없으면 기존 계획 예산과 비교 */
export function totals() {
  const day = dates[S.i], all = cats(), list = budgetTxns(), today = S.today || day
  const on = budgetsOn(budgets(), day), tops = on.filter(b => !b.cat)
  const order = ['day', 'month', 'week', 'plan', 'custom']
  tops.sort((a, b) => order.indexOf(a.period) - order.indexOf(b.period))
  const orphan = on.filter(b => b.cat && !tops.some(t => t.start === b.start && t.end === b.end))
  const warn = overAllocated(on).map(({ budget, sum }) => `<p class=warn-text>${esc(budgetLabel(budget))}: 카테고리 예산 합 ${won(sum)}이 전체 예산보다 커요.</p>`).join('')
  const cards = [...tops, ...orphan].map(b => statusCard(b, list, all, today)).join('')
  const missing = budgetsFromPlan(P.budget, planMonths()).filter(x => !S.items['budget:' + x.id]).length
  const importBtn = missing ? `<button class="soft wide" data-action="budget-import">기존 계획 예산을 내 예산으로 가져오기</button>` : ''
  return cards ? cards + warn + (tops.length ? '' : planTotals()) : planTotals() + importBtn
}

function budgetEditor(all, day) {
  const on = budgetsOn(budgets(), day)
  const r = rangeOf('month', day)
  const expense = all.filter(c => c.flow === 'expense' && !c.hidden)
  const catOpts = expense.filter(c => !c.parent).flatMap(t => [[t.key, t.name], ...expense.filter(c => c.parent === t.key).map(c => [c.key, '· ' + c.name])])
  return `<details><summary>예산 정하기</summary>${on.length ? on.map(b => `<div class="line row"><span class=grow>${esc(budgetLabel(b))} · ${b.cat ? esc(catLabel(all, b.cat)) : '전체'}</span><b>${won(b.amount)}</b><button class="soft small" data-action="budget-remove" data-key="${esc(b.key)}">지우기</button></div>`).join('') : '<p class=sub>이날이 든 예산이 없어요.</p>'}
<div class=grid><label class=field>기간${sel('id=bd-period', Object.entries(PERIODS), 'month')}</label><label class=field>카테고리${sel('id=bd-cat', catOpts, '', '전체')}</label>
<label class=field>시작일 · 직접 기간<input id=bd-start type=date value="${r.start}"></label><label class=field>끝나는 날 · 직접 기간<input id=bd-end type=date value="${r.end}"></label>
<label class=field>금액(원)<input id=bd-amount type=number inputmode=numeric min=0 step=1></label></div>
<small>매일 예산은 선택한 날부터 날마다 같은 금액이고, 나중에 다시 저장하면 그날부터 바뀌어요. 월·주·계획 기간은 선택한 날(${esc(day)})이 든 기간으로 정해져요. 같은 기간·카테고리에 다시 저장하면 금액만 바뀌어요.</small><button class="primary wide" data-action="budget-save">예산 저장</button></details>`
}

function recurringCard(all, accounts, day) {
  const list = recurrings()
  return `<details><summary>반복 결제 ${list.filter(r => r.active !== false).length}개</summary>${list.map(r => `<div class="line row"><div class=grow><b>${esc(r.name)}</b> <small>매월 ${r.day}일 · ${esc(catLabel(all, r.cat))}${r.active === false ? ' · 멈춤' : ''}</small></div><b>${won(r.amount)}</b>${r.active === false ? '' : `<button class="soft small" data-action="rc-stop" data-key="${esc(r.key)}">멈추기</button>`}</div>`).join('')}
<div class=grid><label class=field>이름<input id=rc-name maxlength=40 placeholder="예: 통신비"></label><label class=field>금액(원)<input id=rc-amount type=number inputmode=numeric min=1 step=1></label>
<label class=field>카테고리${catSelect('id=rc-cat', 'expense', '')}</label><label class=field>결제 수단${sel('id=rc-account', accounts.filter(a => !a.hidden).map(a => [a.key, a.name]), 'account:card', '선택 안 함')}</label>
<label class=field>매월 결제일<input id=rc-day type=number min=1 max=31 step=1 value="${+day.slice(8)}"></label><label class=field>시작일<input id=rc-start type=date value="${esc(day)}"></label></div>
<small>예정은 자동으로 지출이 되지 않아요. 결제한 날 "결제 확인"을 눌러야 지출에 들어가요. 31일은 짧은 달의 마지막 날로 잡아요.</small><button class="soft wide" data-action="rc-add">반복 결제 더하기</button></details>`
}

function pendingCard(all, day) {
  const list = pendingFor(day)
  if (!list.length) return ''
  return `<h2>이번 달 반복 결제 예정</h2><div class=card>${list.map(p => `<div class="line row"><div class=grow><small>${esc(p.date.slice(5))} · ${esc(catLabel(all, p.cat))}</small><br>${esc(p.name)}</div><b>${won(p.amount)}</b><button class="soft small" data-action="rc-pay" data-id="${esc(p.id)}" data-date="${esc(p.date)}">결제 확인</button><button class="soft small" data-action="rc-skip" data-id="${esc(p.id)}" data-date="${esc(p.date)}">건너뛰기</button></div>`).join('')}<small>예정은 지출 합계에 들어가지 않고, 예산의 "기간 말 예상"에만 들어가요.</small></div>`
}

/** 생활비 화면 본문(장보기·동기화 칸은 views.js가 붙입니다) */
export function money() {
  const day = dates[S.i], all = cats(), accounts = accs(), list = txns()
  if (!S.txnDraft || (!S.txnEdit && S.txnDraft.date !== day && !S.txnDraft.amount)) S.txnDraft = emptyDraft(day)
  const today = list.filter(t => t.date === day), set = monthDates()
  const month = list.filter(t => set.has(t.date) && t.date !== day).sort((a, b) => b.date.localeCompare(a.date))
  return `<h1>생활비</h1><div id=total>${totals()}</div>${migrateCard()}
<h2>${S.txnEdit ? '거래 고치기' : '기록하기'}</h2><div class=card id=txn-form>${txnForm()}</div>
<h2>${esc(day.slice(5).replace('-', '월 '))}일 거래</h2>${receiptView()}<div class=card>${today.length ? today.map(t => txnLine(t, all, accounts)).join('') : '<p class=sub>이날 거래가 없어요.</p>'}
${month.length ? `<details><summary>이번 달 다른 날 ${month.length}건</summary>${month.map(t => txnLine(t, all, accounts)).join('')}</details>` : ''}</div>
${pendingCard(all, day)}${budgetEditor(all, day)}${recurringCard(all, accounts, day)}${accountsCard(accounts)}${categoriesCard(all)}`
}
