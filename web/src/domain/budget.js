// 예산과 반복 결제 (doc/budget.md). 순수 함수만 둡니다. 금액은 원 단위 정수입니다.
//
// 예산 문서(budget): period 'month'|'week'|'plan'|'custom' · start · end ('YYYY-MM-DD', 끝 포함)
//   cat 카테고리 키(없으면 전체) · amount
//   매일 예산(period 'day')은 end 없이 start부터 날마다 같은 금액입니다. 금액을 바꾸면 그날부터 새 문서라 지난 날은 그대로입니다.
//   매일·월·주·계획 예산은 id를 "기간.시작일.카테고리"로 정해 두 기기가 같은 예산을 따로 만들지 않습니다.
// 반복 결제 문서(recurring): name · amount · cat · account · day(매월 n일, 1~31) · start · end(선택) · active
//   예정은 저장하지 않고 규칙에서 계산합니다. "결제 확인"하면 id가 recur.{반복 id}.{YYYY-MM}인 거래가 생기고,
//   "건너뛰기"는 같은 id에 status 'skipped'인 거래를 남깁니다. 그래서 두 기기에서 눌러도 한 건입니다.
import { daysBetween, addDays, weekday } from './dates.js'
import { parseKey } from './entities.js'

export const PERIODS = { day: '매일', month: '월', week: '주', plan: '계획 기간', custom: '직접 기간' }
const DATE = /^\d{4}-\d{2}-\d{2}$/

const monthEnd = ym => { const [y, m] = ym.split('-').map(Number); return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}` }

/** 날짜가 든 기간 { start, end }. plan은 계획 첫날·마지막 날 */
export function rangeOf(period, date, plan = {}) {
  if (period === 'day') return { start: date }
  if (period === 'month') return { start: date.slice(0, 7) + '-01', end: monthEnd(date.slice(0, 7)) }
  if (period === 'week') { const start = addDays(date, -weekday(date)); return { start, end: addDays(start, 6) } }
  if (period === 'plan') return { start: plan.start, end: plan.end }
  return null
}

/** 예산 문서 id(정해진 id). custom은 null(새 UUID) */
export function budgetId(period, start, cat) {
  if (period === 'custom') return null
  return `${period}.${start}.${cat ? parseKey(cat)?.id : 'all'}`
}

/** 예산 입력 검사 */
export function budgetProblems(b) {
  const out = []
  if (!PERIODS[b.period]) out.push('기간을 골라 주세요.')
  if (b.period === 'day') { if (!DATE.test(b.start || '')) out.push('시작일을 확인해 주세요.') }
  else if (!DATE.test(b.start || '') || !DATE.test(b.end || '')) out.push('시작일과 끝나는 날을 확인해 주세요.')
  else if (b.end < b.start) out.push('끝나는 날이 시작일보다 빨라요.')
  else if (daysBetween(b.start, b.end) > 366) out.push('예산 기간은 1년까지예요.')
  if (!(Number.isInteger(b.amount) && b.amount >= 0 && b.amount <= 10_000_000_000)) out.push('예산은 0원 이상 정수로 입력해 주세요.')
  return out
}

/** 카테고리와 그 하위 키 */
export const withChildren = (cats, key) => [key, ...cats.filter(c => c.parent === key).map(c => c.key)]

/**
 * 예산 현황. txns는 지운 것을 뺀 거래(옛 합계 포함 가능), pending은 아직 확인하지 않은 반복 결제 예정 [{ date, amount, cat }].
 * today가 기간 전이면 지난 일수 0, 기간 뒤면 전체 일수로 봅니다.
 * 결과: 아래 필드. 0원 예산은 rate·perDay가 null(사용률 계산 안 함)
 */
export function budgetStatus(b, txns, cats, today, pending = []) {
  const keys = b.cat ? new Set(withChildren(cats, b.cat)) : null
  const isFixed = key => { const c = cats.find(x => x.key === key); return !!(c?.fixed || (c?.parent && cats.find(x => x.key === c.parent)?.fixed)) }
  const inside = d => d >= b.start && d <= b.end
  const D = daysBetween(b.start, b.end) + 1
  const d = today < b.start ? 0 : today > b.end ? D : daysBetween(b.start, today) + 1
  let fixed = 0, variable = 0
  const recorded = new Set()
  for (const t of txns) {
    if (t.deleted || (t.status && t.status !== 'paid') || !inside(t.date) || t.type === 'transfer' || t.type === 'income') continue
    const sign = t.type === 'refund' ? -1 : 1
    let used = false
    for (const l of t.lines || []) {
      if (keys && !keys.has(l.cat)) continue
      used = true
      if (isFixed(l.cat)) fixed += sign * l.amount; else variable += sign * l.amount
    }
    if (used && t.date <= today) recorded.add(t.date)
  }
  const planned = pending.filter(p => inside(p.date) && (!keys || keys.has(p.cat))).reduce((s, p) => s + p.amount, 0)
  const spent = fixed + variable, left = b.amount - spent
  const avg = d ? variable / d : 0
  const forecast = Math.round(fixed + planned + (d ? avg * D : variable))
  const remaining = Math.max(0, D - d + (d && d <= D && today <= b.end ? 1 : 0)) // 오늘 포함
  return {
    amount: b.amount, spent, fixed, variable, planned, left,
    rate: b.amount ? spent / b.amount : null,
    days: D, elapsed: d, remaining,
    perDay: b.amount && remaining ? Math.floor(Math.max(0, left) / remaining) : null,
    avg: d ? Math.round(spent / d) : null,
    recordedDays: recorded.size,
    forecast, over: Math.max(0, forecast - b.amount),
  }
}

/** 기간이 겹치는 같은 기간의 카테고리 예산 합이 전체 예산을 넘는지 */
export function overAllocated(budgets) {
  const out = []
  for (const all of budgets.filter(b => !b.cat)) {
    const sum = budgets.filter(b => b.cat && b.start === all.start && b.end === all.end).reduce((s, b) => s + b.amount, 0)
    if (sum > all.amount) out.push({ budget: all, sum })
  }
  return out
}

/**
 * 날짜가 든 예산들. 전체 먼저, 그다음 사용률 순은 화면에서.
 * 매일 예산은 카테고리마다 그날 쓰는(시작일이 가장 늦은) 하나만, 그 하루짜리 예산(start = end = date, from = 원래 시작일)으로 바꿔 돌려줍니다.
 */
export function budgetsOn(budgets, date) {
  const live = budgets.filter(b => !b.deleted && b.start <= date), daily = new Map()
  for (const b of live) if (b.period === 'day' && !(daily.get(b.cat || '')?.start > b.start)) daily.set(b.cat || '', b)
  return [...live.filter(b => b.period !== 'day' && b.end >= date), ...[...daily.values()].map(b => ({ ...b, from: b.start, start: date, end: date }))]
}

// ---------- 반복 결제 ----------

export function recurringProblems(r, cats) {
  const out = []
  if (!String(r.name || '').trim()) out.push('이름을 입력하세요.')
  if (!(Number.isInteger(r.amount) && r.amount >= 1 && r.amount <= 10_000_000_000)) out.push('금액은 1원 이상 정수로 입력해 주세요.')
  if (!(Number.isInteger(r.day) && r.day >= 1 && r.day <= 31)) out.push('결제일은 1~31일로 입력해 주세요.')
  if (!DATE.test(r.start || '')) out.push('시작일을 확인해 주세요.')
  if (r.end && (!DATE.test(r.end) || r.end < r.start)) out.push('끝나는 날을 확인해 주세요.')
  const c = cats.find(x => x.key === r.cat)
  if (!c || c.flow !== 'expense') out.push('지출 카테고리를 골라 주세요.')
  return out
}

/** 반복 결제가 [from, to]에 생기는 날짜들. 31일 규칙은 짧은 달의 마지막 날로 */
export function occurrences(r, from, to) {
  if (r.deleted || r.active === false) return []
  const out = []
  let ym = (from > r.start ? from : r.start).slice(0, 7)
  for (let n = 0; n < 400; n++) {
    const last = monthEnd(ym)
    const date = `${ym}-${String(Math.min(r.day, +last.slice(8))).padStart(2, '0')}`
    if (date > to || (r.end && date > r.end)) break
    if (date >= from && date >= r.start) out.push(date)
    const [y, m] = ym.split('-').map(Number)
    ym = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
  }
  return out
}

/** 반복 결제로 생기는 거래 id */
export const recurTxnId = (recurringKey, date) => `recur.${parseKey(recurringKey).id}.${date.slice(0, 7)}`

/**
 * 아직 확인·건너뛰기 하지 않은 예정. items는 S.items(거래 문서 확인용).
 * 결과 [{ key 반복 키, id 거래 id, date, amount, cat, account, name }]
 */
export function pendingRecurring(recurrings, items, from, to) {
  const out = []
  for (const r of recurrings) for (const date of occurrences(r, from, to)) {
    const id = recurTxnId(r.key, date)
    if (items['txn:' + id]) continue
    out.push({ key: r.key, id, date, amount: r.amount, cat: r.cat, account: r.account || null, name: r.name })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

/** 예정 → 확인한 거래 필드 */
export const recurringTxn = (p, status = 'paid') => ({ type: 'expense', date: p.date, total: p.amount, account: p.account, status, lines: [{ cat: p.cat, amount: p.amount, name: p.name }], memo: '반복 결제', source: 'recurring' })

// ---------- 기존 계획 예산 가져오기 ----------

/**
 * P.budget [[이름, 장보기, 프로틴, 헬스장, 주거, 합계], ...] → 월 예산들. months는 각 행의 'YYYY-MM'.
 * 결과 [{ id, fields }]. 기타 칸은 계획이 없어 만들지 않습니다.
 */
export function budgetsFromPlan(rows, months) {
  const cats = [null, 'category:food.grocery', 'category:food.supplement', 'category:health.gym', 'category:home']
  const num = v => Math.round(Number(String(v ?? '').replace(/,/g, '')))
  const out = []
  rows.forEach((row, n) => {
    const ym = months[n]
    if (!ym) return
    const start = ym + '-01', end = monthEnd(ym)
    cats.forEach((cat, k) => {
      const amount = num(row[k ? k : 5])
      if (!(amount > 0)) return
      out.push({ id: budgetId('month', start, cat), fields: { period: 'month', start, end, ...(cat ? { cat } : {}), amount, source: 'plan' } })
    })
  })
  return out
}
