// 가계부: 거래·품목 분할·카테고리·계좌·이체·환불 (doc/expense.md). 순수 함수만 둡니다.
//
// 금액은 모두 원 단위 정수입니다.
// 거래 문서(엔티티 종류 txn) 필드
//   type 'expense' 지출 · 'income' 수입 · 'transfer' 이체 · 'refund' 환불
//   date 'YYYY-MM-DD' · time 'HH:MM'(선택) · account 계좌 키 · toAccount 이체 받는 계좌 키 · refundOf 원 거래 키(선택)
//   store 구매처 · memo · total 실제 결제액 · discount 할인 · shipping 배송비 · status 'paid'(기본) | 'planned'
//   lines [{ cat 카테고리 키, name 상품, qty 수량, unit, list 정상가, amount 배분 후 금액 }]
//     품목을 거래 안에 둡니다. 따로 두면 두 기기가 품목과 합계를 따로 고쳐 "품목 합 = 결제액"이 깨질 수 있습니다.
//   source 'user' | 'legacy'(옛 하루 합계에서 옮김)
// 카테고리·계좌: 기본값은 코드에 있고, 사용자가 바꾼 것(이름·숨김·순서·추가)만 같은 키의 문서로 저장합니다.

export const TXN_TYPES = { expense: '지출', income: '수입', transfer: '이체', refund: '환불' }
export const ACCOUNT_KINDS = { cash: '현금', card: '카드', bank: '은행 계좌', support: '지원금' }
export const MAX_LINES = 50
export const MAX_WON = 10_000_000_000

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const isWon = (v, min = 0) => Number.isInteger(v) && v >= min && v <= MAX_WON

/** 기본 카테고리 [키, 이름, 흐름, 상위 키, 고정비]. 고정비 대분류의 하위도 고정비로 봅니다(예산 예상 계산). */
const DEFAULT_CATS = [
  ['food', '식비', 'expense'], ['food.grocery', '장보기', 'expense', 'food'], ['food.out', '외식·배달', 'expense', 'food'],
  ['food.snack', '간식·음료', 'expense', 'food'], ['food.supplement', '보충제', 'expense', 'food'],
  ['home', '주거·통신', 'expense', null, true], ['home.rent', '월세·관리비', 'expense', 'home', true], ['home.utility', '공과금', 'expense', 'home', true],
  ['home.phone', '통신', 'expense', 'home', true],
  ['living', '생활', 'expense'], ['living.goods', '생활용품', 'expense', 'living'], ['living.clothes', '의류·미용', 'expense', 'living'],
  ['health', '건강·운동', 'expense'], ['health.gym', '헬스장', 'expense', 'health', true], ['health.medical', '병원·약', 'expense', 'health'],
  ['move', '교통', 'expense'], ['move.public', '대중교통', 'expense', 'move'], ['move.car', '자동차', 'expense', 'move'],
  ['fun', '여가', 'expense'], ['fun.hobby', '취미', 'expense', 'fun'], ['fun.sub', '구독', 'expense', 'fun', true],
  ['etc', '기타', 'expense'],
  ['in.work', '근로소득', 'income'], ['in.support', '지원금', 'income'], ['in.etc', '기타 수입', 'income'],
]
const DEFAULT_ACCOUNTS = [['cash', '현금', 'cash'], ['card', '카드', 'card'], ['bank', '은행 계좌', 'bank'], ['support', '지원금', 'support']]

/** 기본값과 사용자 문서를 합친 카테고리 목록. [{ key, name, flow, parent, fixed, sort, hidden, custom }] */
export function categories(items = {}) {
  const out = new Map()
  DEFAULT_CATS.forEach(([id, name, flow, parent, fixed], n) => out.set('category:' + id, { key: 'category:' + id, name, flow, parent: parent ? 'category:' + parent : null, fixed: !!fixed, sort: n }))
  for (const [key, f] of Object.entries(items)) {
    if (!key.startsWith('category:') || !f) continue
    const base = out.get(key)
    if (f.deleted) { if (base) out.set(key, { ...base, hidden: true }); else out.delete(key); continue }
    out.set(key, { ...(base || { key, flow: 'expense', parent: null, fixed: false, sort: 1000, custom: true }), ...pick(f, ['name', 'flow', 'parent', 'fixed', 'sort', 'hidden']) })
  }
  return [...out.values()].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'ko'))
}

export function accounts(items = {}) {
  const out = new Map()
  DEFAULT_ACCOUNTS.forEach(([id, name, kind], n) => out.set('account:' + id, { key: 'account:' + id, name, kind, opening: 0, sort: n }))
  for (const [key, f] of Object.entries(items)) {
    if (!key.startsWith('account:') || !f) continue
    const base = out.get(key)
    if (f.deleted) { if (base) out.set(key, { ...base, hidden: true }); else out.delete(key); continue }
    out.set(key, { ...(base || { key, kind: 'cash', opening: 0, sort: 1000, custom: true }), ...pick(f, ['name', 'kind', 'opening', 'sort', 'hidden']) })
  }
  return [...out.values()].sort((a, b) => a.sort - b.sort)
}

const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined && o[k] !== null).map(k => [k, o[k]]))

/** 카테고리 이름: "식비 · 장보기" */
export function catLabel(cats, key) {
  const c = cats.find(x => x.key === key)
  if (!c) return '미분류'
  const p = c.parent && cats.find(x => x.key === c.parent)
  return p ? `${p.name} · ${c.name}` : c.name
}

/**
 * 할인·배송비를 정상가 비례로 나눕니다. 반올림 차액은 금액이 가장 큰 줄에 더해 합계를 맞춥니다.
 * lists: 줄별 정상가. 결과 { amounts, total }
 */
export function allocate(lists, discount = 0, shipping = 0) {
  const base = lists.reduce((s, x) => s + x, 0), total = base - discount + shipping
  if (!base) return { amounts: lists.map(() => 0), total }
  const amounts = lists.map(x => Math.floor(x + (shipping - discount) * x / base))
  const diff = total - amounts.reduce((s, x) => s + x, 0)
  const big = lists.indexOf(Math.max(...lists))
  amounts[big] += diff
  return { amounts, total }
}

/** 품목 합과 결제액의 차이(결제액 − 품목 합). 0이면 저장할 수 있음 */
export const lineGap = t => (t.total || 0) - (t.lines || []).reduce((s, l) => s + (l.amount || 0), 0)

/** 거래 검사. 결과 [문구] (빈 목록이면 저장 가능) */
export function txnProblems(t, cats = categories(), accs = accounts()) {
  const out = []
  if (!TXN_TYPES[t.type]) out.push('거래 종류를 골라 주세요.')
  if (!DATE.test(t.date || '')) out.push('날짜를 확인해 주세요.')
  if (t.time && !TIME.test(t.time)) out.push('시각은 00:00 형식으로 입력해 주세요.')
  if (!isWon(t.total, 1)) out.push('금액은 1원 이상 정수로 입력해 주세요.')
  for (const k of ['discount', 'shipping']) if (t[k] != null && !isWon(t[k])) out.push('할인·배송비는 0원 이상 정수로 입력해 주세요.')
  const acc = key => accs.some(a => a.key === key)
  if (t.account && !acc(t.account)) out.push('결제 수단을 찾지 못했어요.')
  if (t.type === 'transfer') {
    if (!acc(t.account) || !acc(t.toAccount)) out.push('보내는 계좌와 받는 계좌를 골라 주세요.')
    else if (t.account === t.toAccount) out.push('같은 계좌끼리는 이체할 수 없어요.')
    return [...new Set(out)]
  }
  const lines = t.lines || []
  if (!lines.length) out.push('카테고리를 골라 주세요.')
  if (lines.length > MAX_LINES) out.push(`품목은 ${MAX_LINES}줄까지예요.`)
  const flow = t.type === 'income' ? 'income' : 'expense'
  for (const l of lines) {
    if (!isWon(l.amount)) out.push('품목 금액은 0원 이상 정수로 입력해 주세요.')
    if (l.list != null && !isWon(l.list)) out.push('정상가는 0원 이상 정수로 입력해 주세요.')
    const c = cats.find(x => x.key === l.cat)
    if (!c) out.push('카테고리를 골라 주세요.')
    else if (c.flow !== flow) out.push(flow === 'income' ? '수입에는 수입 카테고리를 골라 주세요.' : '지출·환불에는 지출 카테고리를 골라 주세요.')
  }
  if (lines.length && isWon(t.total, 1) && lineGap(t) !== 0) out.push(`품목 합계가 결제액과 ${Math.abs(lineGap(t)).toLocaleString('ko-KR')}원 달라요.`)
  return [...new Set(out)]
}

/** 빠른 입력: 금액과 카테고리만 → 품목 한 줄짜리 거래 */
export function quickTxn({ type = 'expense', amount, cat, date, account = null, toAccount = null, store = '', memo = '' }) {
  const total = Number(amount)
  const t = { type, date, total, account, status: 'paid' }
  if (store) t.store = String(store).trim().slice(0, 40)
  if (memo) t.memo = String(memo).trim().slice(0, 100)
  if (type === 'transfer') t.toAccount = toAccount
  else t.lines = [{ cat, amount: total }]
  return t
}

/**
 * 기간의 합계. 예정 거래와 이체는 빠지고, 환불은 그 품목의 카테고리에서 뺍니다.
 * inRange(date) → boolean. 결과 { expense, income, byCat: { 키: 금액 }, count }
 */
export function periodTotals(txns, inRange) {
  const out = { expense: 0, income: 0, byCat: {}, count: 0 }
  for (const t of txns) {
    if (t.deleted || (t.status && t.status !== 'paid') || !inRange(t.date) || t.type === 'transfer') continue
    const sign = t.type === 'refund' ? -1 : 1
    out.count++
    if (t.type === 'income') out.income += t.total
    else out.expense += sign * t.total
    for (const l of t.lines || []) out.byCat[l.cat] = (out.byCat[l.cat] || 0) + sign * l.amount
  }
  return out
}

/** 대분류로 묶은 합계 { 대분류 키: 금액 } */
export function byParent(byCat, cats) {
  const out = {}
  for (const [key, v] of Object.entries(byCat)) {
    const c = cats.find(x => x.key === key)
    const top = c?.parent || key
    out[top] = (out[top] || 0) + v
  }
  return out
}

/** 계좌 잔액 = 이월 잔액 + 수입 − 지출 + 환불 ± 이체 (예정 거래 제외) */
export function balances(txns, accs) {
  const out = Object.fromEntries(accs.map(a => [a.key, a.opening || 0]))
  for (const t of txns) {
    if (t.deleted || (t.status && t.status !== 'paid')) continue
    const add = (k, v) => { if (k in out) out[k] += v }
    if (t.type === 'expense') add(t.account, -t.total)
    else if (t.type === 'income' || t.type === 'refund') add(t.account, t.total)
    else if (t.type === 'transfer') { add(t.account, -t.total); add(t.toAccount, t.total) }
  }
  return out
}

// ---------- 옛 하루 합계 이전 (migration.md) ----------

/** 옛 지출 칸 cost0~4 → 카테고리 */
export const LEGACY_CATS = ['category:food.grocery', 'category:food.supplement', 'category:health.gym', 'category:home', 'category:etc']
export const LEGACY_LABELS = ['장보기', '프로틴', '헬스장', '주거·공과금·통신', '기타']
const won = v => Math.round(Number(String(v ?? '').replace(/,/g, '')))

/**
 * 하루 기록의 옛 합계를 거래로. 정해진 id(legacy.날짜.칸)라 다시 해도, 두 기기에서 해도 같은 결과입니다.
 * 받은 지원금(support)은 지원금 계좌의 수입, 사용액(used)은 지원금 → 현금 이체입니다.
 * 사용액은 이미 지출 칸에 들어 있어 지출로 다시 세면 이중 계산이 되기 때문입니다.
 * 결과 [{ id, fields }]
 */
export function legacyTxns(days = {}) {
  const out = []
  for (const date of Object.keys(days).sort()) {
    const d = days[date] || {}
    LEGACY_CATS.forEach((cat, k) => {
      const v = won(d['cost' + k])
      if (v > 0) out.push({ id: `legacy.${date}.${k}`, fields: { type: 'expense', date, total: v, account: null, status: 'paid', lines: [{ cat, amount: v }], memo: '옛 기록 합계', source: 'legacy' } })
    })
    const got = won(d.support), used = won(d.used)
    if (got > 0) out.push({ id: `legacy.${date}.support`, fields: { type: 'income', date, total: got, account: 'account:support', status: 'paid', lines: [{ cat: 'category:in.support', amount: got }], memo: '옛 기록 · 받은 지원금', source: 'legacy' } })
    if (used > 0) out.push({ id: `legacy.${date}.used`, fields: { type: 'transfer', date, total: used, account: 'account:support', toAccount: 'account:cash', status: 'paid', memo: '옛 기록 · 지원금 사용', source: 'legacy' } })
  }
  return out
}

/** 아직 옮기지 않은 옛 합계. 같은 id의 거래 문서가 있으면(지운 것 포함) 옮긴 것으로 봅니다. */
export const pendingLegacy = (days, items = {}) => legacyTxns(days).filter(x => !items['txn:' + x.id])

/**
 * 옛 지출 칸의 기간 합계. 이미 옮긴 칸은 빼서 거래와 이중으로 세지 않습니다.
 * 결과 { expense, byCat }
 */
export function legacyTotals(days, items, inRange) {
  const out = { expense: 0, byCat: {} }
  for (const x of pendingLegacy(days, items)) {
    if (x.fields.type !== 'expense' || !inRange(x.fields.date)) continue
    out.expense += x.fields.total
    const c = x.fields.lines[0].cat
    out.byCat[c] = (out.byCat[c] || 0) + x.fields.total
  }
  return out
}

// ---------- 입력 칸 → 거래 ----------

const int = v => { const s = String(v ?? '').replace(/[,\s원]/g, ''); return s === '' ? null : Number(s) }

/** 새 입력 초안 */
export const emptyDraft = (date, type = 'expense') => ({ type, date, amount: '', cat: '', account: 'account:card', toAccount: 'account:bank', store: '', memo: '', time: '', split: false, lines: [{ name: '', cat: '', list: '', amount: '' }], discount: '', shipping: '' })

/** 저장된 거래 → 고칠 초안 */
export function draftOf(t) {
  const lines = (t.lines || []).map(l => ({ name: l.name || '', cat: l.cat || '', list: l.list ?? '', amount: l.amount ?? '' }))
  return { type: t.type, date: t.date, amount: String(t.total ?? ''), cat: lines[0]?.cat || '', account: t.account || '', toAccount: t.toAccount || '', store: t.store || '', memo: t.memo || '', time: t.time || '',
    split: lines.length > 1 || lines.some(l => l.name || l.list !== ''), lines: lines.length ? lines : [{ name: '', cat: '', list: '', amount: '' }], discount: t.discount ?? '', shipping: t.shipping ?? '' }
}

/** 품목 나누기에서 정상가로 금액을 채웁니다(할인·배송비 배분). 결과: 새 초안 */
export function allocateDraft(d) {
  const rows = d.lines.filter(l => int(l.list) !== null || int(l.amount) !== null)
  const lists = rows.map(l => int(l.list) ?? int(l.amount) ?? 0)
  const { amounts, total } = allocate(lists, int(d.discount) || 0, int(d.shipping) || 0)
  rows.forEach((l, n) => { l.list = String(lists[n]); l.amount = String(amounts[n]) })
  return { ...d, amount: String(total) }
}

/** 초안 → 거래 필드. 검사는 txnProblems로 */
export function txnFromDraft(d) {
  const t = { type: d.type, date: d.date, status: 'paid', account: d.account || null }
  if (d.time) t.time = d.time
  if (d.store?.trim()) t.store = d.store.trim().slice(0, 40)
  if (d.memo?.trim()) t.memo = d.memo.trim().slice(0, 100)
  if (d.type === 'transfer') {
    t.toAccount = d.toAccount || null
    t.total = int(d.amount)
    return t
  }
  if (!d.split) {
    t.total = int(d.amount)
    t.lines = [{ cat: d.cat, amount: t.total }]
    return t
  }
  t.lines = d.lines.filter(l => l.name?.trim() || int(l.amount) !== null || int(l.list) !== null).map(l => {
    const line = { cat: l.cat || d.cat, amount: int(l.amount) ?? int(l.list) }
    if (l.name?.trim()) line.name = l.name.trim().slice(0, 40)
    if (int(l.list) !== null) line.list = int(l.list)
    return line
  })
  for (const k of ['discount', 'shipping']) if (int(d[k])) t[k] = int(d[k])
  t.total = int(d.amount) ?? t.lines.reduce((s, l) => s + (l.amount || 0), 0)
  return t
}
