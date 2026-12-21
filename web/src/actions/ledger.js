// 가계부 동작. 규칙은 domain/ledger.js, 저장은 actions/items.js
import { S } from '../state.js'
import { ctx } from './context.js'
import * as Items from './items.js'
import { listOf, stableId } from '../domain/entities.js'
import { categories, accounts, txnProblems, txnFromDraft, pendingLegacy } from '../domain/ledger.js'

export const txns = () => listOf(S.items, 'txn')
export const cats = () => categories(S.items)
export const accs = () => accounts(S.items)

/** 초안을 저장합니다. 결과: 저장한 키 또는 null */
export function saveDraft(key, draft) {
  const t = txnFromDraft(draft)
  const problems = txnProblems(t, cats().filter(c => !c.hidden || t.lines?.some(l => l.cat === c.key)), accs())
  if (problems.length) { ctx.toast(problems[0]); return null }
  if (key && S.items[key]) {
    // 고칠 때는 이번 거래에 없는 필드를 지웁니다(예: 나누기를 끄면 할인·배송비).
    const clear = Object.fromEntries(['time', 'store', 'memo', 'toAccount', 'lines', 'discount', 'shipping', 'account'].filter(f => !(f in t) || t[f] === null).map(f => [f, null]))
    return Items.update(key, { ...clear, ...t }) ? key : null
  }
  const clean = Object.fromEntries(Object.entries(t).filter(([, v]) => v !== null))
  return Items.add('txn', { ...clean, source: 'user' })
}

export const removeTxn = key => Items.remove(key)

/** 옛 하루 합계를 거래로 옮깁니다. 원본(하루 기록의 cost0~4 등)은 지우지 않습니다. 결과: 옮긴 건수 */
export function migrateLegacy() {
  const list = pendingLegacy(S.days, S.items)
  for (const { id, fields } of list) {
    const clean = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null))
    Items.add('txn', clean, { id: stableId(...id.split('.')), at: fields.date + 'T00:00:00.000Z' })
  }
  return list.length
}

// ---------- 카테고리·계좌 ----------

export function addCategory(name, parent, flow = 'expense') {
  const n = String(name || '').trim().slice(0, 20)
  if (!n) return ctx.toast('이름을 입력하세요.')
  if (cats().some(c => !c.hidden && c.name === n && (c.parent || null) === (parent || null))) return ctx.toast('같은 이름이 있어요.')
  const sort = Math.max(0, ...cats().map(c => c.sort)) + 1
  return Items.add('category', { name: n, flow: parent ? cats().find(c => c.key === parent)?.flow || flow : flow, ...(parent ? { parent } : {}), sort })
}

export function renameCategory(key, name) {
  const n = String(name || '').trim().slice(0, 20)
  if (n) Items.update(key, { name: n })
}

/** 숨기기. 이 카테고리의 지난 거래는 그대로 보이고, 새 입력에서만 빠집니다. */
export const hideCategory = (key, hidden = true) => Items.update(key, { hidden: hidden ? true : null })

/** 같은 상위의 이웃과 순서를 바꿉니다. dir -1 위로, 1 아래로 */
export function moveCategory(key, dir) {
  const all = cats(), c = all.find(x => x.key === key)
  if (!c) return
  const sibs = all.filter(x => (x.parent || null) === (c.parent || null) && x.flow === c.flow && !x.hidden)
  const i = sibs.indexOf(c), j = i + dir
  if (j < 0 || j >= sibs.length) return
  const other = sibs[j], a = c.sort, b = other.sort === a ? a + dir : other.sort
  Items.update(c.key, { sort: b })
  Items.update(other.key, { sort: a })
}

export function addAccount(name, kind) {
  const n = String(name || '').trim().slice(0, 20)
  if (!n) return ctx.toast('계좌 이름을 입력하세요.')
  return Items.add('account', { name: n, kind, sort: Math.max(0, ...accs().map(a => a.sort)) + 1 })
}

/** 이월 잔액(이 앱을 쓰기 시작할 때 계좌에 있던 돈). 지출·수입 합계에는 들어가지 않습니다. */
export function setOpening(key, value) {
  const s = String(value ?? '').replace(/[,\s원]/g, '')
  const v = s === '' ? null : Number(s)
  if (v !== null && !(Number.isInteger(v) && Math.abs(v) <= 10_000_000_000)) return ctx.toast('이월 잔액은 정수로 입력해 주세요.')
  Items.update(key, { opening: v })
}

export const hideAccount = key => Items.update(key, { hidden: true })
