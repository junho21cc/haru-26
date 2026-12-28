// 재고 동작. 규칙은 domain/inventory.js, 저장은 actions/items.js
import { S } from '../state.js'
import { ctx } from './context.js'
import * as Items from './items.js'
import { stableId } from '../domain/entities.js'
import { locations, stock, batchProblems, moveProblems, deltaOf, batchIdFor, linkableLines, MOVE_KINDS } from '../domain/inventory.js'
import { minStocks } from '../domain/shopping.js'
import { toBasis } from '../domain/food.js'
import { txns, cats } from './ledger.js'
import { addDays } from '../domain/dates.js'

export const locs = () => locations(S.items)
export const batches = (opts) => stock(S.items, S.today, opts)
/** 최소 수량을 정한 식품들과 지금 재고 */
export const mins = () => minStocks(S.items, S.today)
/** 최근 60일 거래 중 재고로 넣을 수 있는 식비 품목 */
export const linkable = () => linkableLines(txns(), S.items, cats(), addDays(S.today, -60))

const numOf = v => { const s = String(v ?? '').replace(/,/g, '').trim(); return s === '' ? null : Number(s) }

/**
 * 배치 저장. form: { food, name, qty, unit, cost, bought, expires, location, link('txn키|줄') }
 * 거래 품목과 연결하면 정해진 id라 같은 품목을 두 번 넣지 않습니다. 이름·금액을 비우면 품목에서 채웁니다.
 */
export function addBatch(form) {
  const line = form.link ? linkable().find(l => l.txn + '|' + l.line === form.link) : null
  const food = form.food ? S.items[form.food] : null
  const b = {
    name: String(form.name || '').trim().slice(0, 40) || line?.name || food?.name || '',
    qty: numOf(form.qty), unit: String(form.unit || '').trim() || food?.basisUnit || '개',
    bought: form.bought || line?.date, location: form.location || 'location:' + (food?.storage || 'fridge'),
  }
  const cost = numOf(form.cost) ?? line?.amount ?? null
  if (cost !== null) b.cost = cost
  if (form.expires) b.expires = form.expires
  if (form.food) b.food = form.food
  if (line) { b.txn = line.txn; b.line = line.line }
  const problems = batchProblems(b, locs())
  if (problems.length) { ctx.toast(problems[0]); return null }
  return line ? Items.add('batch', b, { id: stableId(...batchIdFor(line.txn, line.line).split('.')) }) : Items.add('batch', b)
}

/** 식품의 최소 수량. 비우거나 0이면 지웁니다. 결과: 바꿨으면 true */
export function setMin(foodKey, qtyText, unit) {
  const f = S.items[foodKey], n = numOf(qtyText)
  if (!foodKey || !f || f.deleted) { ctx.toast('내 식품을 고르세요.'); return false }
  if (n !== null && !(n >= 0 && n <= 1_000_000)) { ctx.toast('최소 수량을 확인해 주세요.'); return false }
  if (n && toBasis(f, n, unit) === null) { ctx.toast('이 식품에 쓸 수 없는 단위예요.'); return false }
  Items.update(foodKey, n ? { minQty: n, minUnit: unit } : { minQty: null, minUnit: null })
  ctx.toast(n ? '최소 수량을 정했어요.' : '최소 수량을 지웠어요.')
  return true
}

/** 변동 하나. amount: 줄어드는 종류는 쓴 양(양수), 재고 맞추기는 센 양 */
export function addMove(batchKey, kind, amountText, date, note = '') {
  const b = batches({ includeEmpty: true }).find(x => x.key === batchKey)
  if (!b) return null
  const amount = numOf(amountText)
  const problems = moveProblems(kind, amount, date)
  if (problems.length) { ctx.toast(problems[0]); return null }
  const delta = deltaOf(kind, amount, b.state.left)
  if (kind === 'count' && delta === 0) { ctx.toast('지금 수량과 같아요.'); return null }
  const m = { batch: batchKey, kind, delta, date }
  if (note.trim()) m.note = note.trim().slice(0, 60)
  const key = Items.add('move', m)
  if (key) ctx.toast(`${b.name} ${MOVE_KINDS[kind]} 기록했어요.`)
  return key
}

/** 변동 되돌리기(지움 표시). 수량은 합계로 계산하므로 바로 복원됩니다. */
export const undoMove = key => Items.remove(key)
export const openBatch = (key, date) => Items.update(key, { opened: date })
export const relocate = (key, location) => locs().some(l => l.key === location) && Items.update(key, { location })
/** 잘못 넣은 배치 지우기. 변동이 있어도 문서는 남고 목록에서만 빠집니다. */
export const removeBatch = key => Items.remove(key)

export function addLocation(name) {
  const n = String(name || '').trim().slice(0, 20)
  if (!n) return ctx.toast('장소 이름을 입력하세요.')
  if (locs().some(l => !l.hidden && l.name === n)) return ctx.toast('같은 이름이 있어요.')
  return Items.add('location', { name: n, sort: Math.max(0, ...locs().map(l => l.sort)) + 1 })
}
export const renameLocation = (key, name) => { const n = String(name || '').trim().slice(0, 20); if (n) Items.update(key, { name: n }) }
