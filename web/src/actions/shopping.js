// 장보기 목록 만들기·고치기·완료. 규칙은 domain/shopping.js
import { S } from '../state.js'
import { ctx } from './context.js'
import * as Items from './items.js'
import { listOf, stableId } from '../domain/entities.js'
import { draft, rangeProblems, checkout, MAX_ITEMS } from '../domain/shopping.js'
import { batchIdFor } from '../domain/inventory.js'

export const lists = () => listOf(S.items, 'shopList').sort((a, b) => (a.status === b.status ? (a.from < b.from ? 1 : -1) : a.status === 'draft' ? -1 : 1))
export const itemsOf = listKey => listOf(S.items, 'shopItem').filter(x => x.list === listKey).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))

const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined))

/** 내 식단의 기간 필요량 − 재고로 목록을 만듭니다. 결과: 목록 키 또는 null */
export function makeList(from, to) {
  const problems = rangeProblems(from, to)
  if (problems.length) { ctx.toast(problems[0]); return null }
  const rows = draft(S.items, from, to, S.today).slice(0, MAX_ITEMS)
  if (!rows.length) { ctx.toast('이 기간에 모자란 식재료가 없어요. 직접 목록을 만들어 더할 수도 있어요.'); return makeEmpty(from, to) }
  const key = Items.add('shopList', { name: `${+from.slice(5, 7)}/${+from.slice(8)}~${+to.slice(5, 7)}/${+to.slice(8)}`, from, to, status: 'draft' })
  if (!key) return null
  rows.forEach((r, n) => Items.add('shopItem', clean({
    list: key, sort: n, food: r.food, name: r.name, basisUnit: r.basisUnit, need: r.need, have: r.have, short: r.short, lost: r.lost || null, keep: r.keep || null, unknown: r.unknown || null,
    unit: r.pack?.unit, size: r.pack?.size, price: r.pack?.price, store: r.pack?.store, packs: r.packs ?? 1, checked: false,
  })))
  ctx.toast(`장보기 ${rows.length}개를 만들었어요. 개수를 확인하세요.`)
  return key
}

function makeEmpty(from, to) {
  return Items.add('shopList', { name: `${+from.slice(5, 7)}/${+from.slice(8)}~${+to.slice(5, 7)}/${+to.slice(8)}`, from, to, status: 'draft' })
}

export function addItem(listKey, name) {
  const n = String(name || '').trim().slice(0, 40)
  if (!n) return ctx.toast('살 것을 적으세요.')
  const all = itemsOf(listKey)
  if (all.length >= MAX_ITEMS) return ctx.toast(`한 목록에 ${MAX_ITEMS}개까지예요.`)
  // 내 식품과 이름이 같으면 연결해 재고에 넣을 수 있게 합니다.
  const food = listOf(S.items, 'food').find(f => f.name === n)
  return Items.add('shopItem', clean({ list: listKey, sort: all.length, name: n, food: food?.key, basisUnit: food?.basisUnit, unit: food?.basisUnit, packs: 1, checked: false }))
}

export function setPacks(key, v) {
  const n = Number(v)
  if (!(Number.isInteger(n) && n >= 0 && n <= 99)) return ctx.toast('개수는 0~99로 적어 주세요.')
  Items.update(key, { packs: n })
}

/** 담기 표시. 결제나 재고와는 상관없습니다. */
export const toggle = (key, on) => Items.update(key, { checked: !!on })
export const removeItem = key => Items.remove(key)
export function removeList(listKey) {
  for (const it of itemsOf(listKey)) Items.remove(it.key)
  Items.remove(listKey)
}

/**
 * 장보기 완료: 확인한 실제 양·금액으로 거래 하나와 재고 묶음을 만듭니다.
 * 거래 id는 shop.{목록 id}, 묶음 id는 buy.{거래 id}.{품목 순서}라 다시 눌러도 한 번만 생깁니다.
 */
export function complete(listKey, rows, opts) {
  const list = S.items[listKey]
  if (!list || list.deleted) return null
  if (list.txn && S.items[list.txn] && !S.items[list.txn].deleted) { ctx.toast('이미 완료한 목록이에요.'); return null }
  const r = checkout(rows, { ...opts, listKey })
  if (r.problems.length) { ctx.toast(r.problems[0]); return null }
  const id = stableId('shop', listKey.slice(listKey.indexOf(':') + 1))
  const txnKey = Items.add('txn', r.txn, { id })
  if (!txnKey) return null
  for (const b of r.batches) Items.add('batch', { ...b.fields, txn: txnKey }, { id: stableId(...batchIdFor(txnKey, b.line).split('.')) })
  Items.update(listKey, { status: 'done', txn: txnKey, done: opts.date })
  ctx.toast(`거래 ${r.txn.total.toLocaleString('ko-KR')}원과 재고 ${r.batches.length}개를 넣었어요.`)
  return txnKey
}
