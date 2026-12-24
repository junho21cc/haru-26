// 예산·반복 결제 동작. 규칙은 domain/budget.js, 저장은 actions/items.js
import { S } from '../state.js'
import { ctx } from './context.js'
import * as Items from './items.js'
import { listOf, stableId } from '../domain/entities.js'
import { budgetId, budgetProblems, recurringProblems, recurringTxn, budgetsFromPlan } from '../domain/budget.js'
import { cats } from './ledger.js'

export const budgets = () => listOf(S.items, 'budget')
export const recurrings = () => listOf(S.items, 'recurring')

const int = v => { const s = String(v ?? '').replace(/[,\s원]/g, ''); return s === '' ? NaN : Number(s) }

/** 예산 저장. 같은 기간·카테고리의 매일·월·주·계획 예산은 같은 문서를 고칩니다. */
export function saveBudget({ period, start, end, cat, amount }) {
  const b = { period, start, ...(period === 'day' ? {} : { end }), amount: int(amount) }
  if (cat) b.cat = cat
  const problems = budgetProblems(b)
  if (problems.length) { ctx.toast(problems[0]); return null }
  const id = budgetId(period, start, cat)
  if (id) {
    const key = 'budget:' + id
    if (S.items[key]) return Items.update(key, { ...b, cat: cat || null, deleted: null, source: null }) ? key : null
    return Items.add('budget', b, { id })
  }
  return Items.add('budget', b)
}

export const removeBudget = key => Items.remove(key)

/** 기존 계획 예산(P.budget)을 월 예산으로 복사합니다. 이미 있는 달·카테고리는 건드리지 않습니다. 결과: 만든 수 */
export function importPlanBudgets(rows, months) {
  let n = 0
  for (const { id, fields } of budgetsFromPlan(rows, months)) {
    if (S.items['budget:' + id]) continue
    if (Items.add('budget', fields, { id })) n++
  }
  return n
}

export function saveRecurring({ name, amount, cat, account, day, start, end }) {
  const r = { name: String(name || '').trim().slice(0, 40), amount: int(amount), cat, day: int(day), start, active: true }
  if (account) r.account = account
  if (end) r.end = end
  const problems = recurringProblems(r, cats())
  if (problems.length) { ctx.toast(problems[0]); return null }
  return Items.add('recurring', r)
}

/** 멈추기. 지난 결제 거래는 그대로입니다. */
export const stopRecurring = key => Items.update(key, { active: false })

/** 예정 하나를 결제 확인(paid) 또는 건너뛰기(skipped). 정해진 id라 한 번만 생깁니다. */
export function settle(p, status = 'paid') {
  const fields = Object.fromEntries(Object.entries(recurringTxn(p, status)).filter(([, v]) => v !== null))
  return Items.add('txn', fields, { id: stableId(...p.id.split('.')) })
}
