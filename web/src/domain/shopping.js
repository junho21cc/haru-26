// 자동 장보기(6-7). 내 식단의 필요량 − 지금 재고 = 살 양. 화면·저장과 떨어진 규칙만 둡니다.
//
// 단위: 식품마다 기준 단위(basisUnit)로 맞춰 비교합니다. 재고 묶음의 단위를 바꿀 수 없으면 보유량에서 빼고 알려 줍니다.
// 포장: 최근에 산 묶음 하나(수량·단위·금액)를 한 포장으로 봅니다. 처음 사는 식품은 포장·금액을 모릅니다.
// 장보기 목록 shopList:{id} { name, from, to, status: 'draft' | 'done', txn }
// 항목 shopItem:{id} { list, food, name, unit(포장 단위), size(포장 크기), price(포장 가격), packs, need, have, basisUnit, checked, line }
import { toBasis } from './food.js'
import { dietFor, planned, slots } from './meals.js'
import { batchState } from './inventory.js'
import { addDays, daysBetween } from './dates.js'

export const MAX_DAYS = 31
export const MAX_ITEMS = 50

const round = v => Math.round(v * 1000) / 1000 || 0

/** 기간의 날짜들 */
export function datesOf(from, to) {
  const n = daysBetween(from, to)
  if (!(n >= 0) || n >= MAX_DAYS) return []
  return Array.from({ length: n + 1 }, (_, i) => addDays(from, i))
}

/** 기간의 필요량 { 식품 키: { need(기준 단위), unknown 환산 못 한 음식 수, days 들어간 날 수, byDay { 날짜: 양 } } } */
export function needs(items, from, to) {
  const out = {}, ids = slots(items, { all: true }).map(s => s.id)
  for (const d of datesOf(from, to)) {
    const diet = dietFor(items, d)
    if (!diet) continue
    const seen = new Set()
    for (const id of ids) {
      for (const e of planned(diet, d, id)) {
        const f = e.src && items[e.src]
        if (!f || f.deleted) continue
        const g = (out[e.src] ??= { need: 0, unknown: 0, days: 0, byDay: {} })
        const v = toBasis(f, e.amount, e.unit)
        if (v === null) g.unknown++
        else { g.need = round(g.need + v); g.byDay[d] = round((g.byDay[d] || 0) + v) }
        if (!seen.has(e.src)) { seen.add(e.src); g.days++ }
      }
    }
  }
  return out
}

/** 보유량(기준 단위). 그 기간 시작 전에 소비기한이 지나는 묶음은 뺍니다. { have, skipped 단위를 못 바꾼 묶음 수, lots: [{ left, expires }] } */
export function holdings(items, food, foodKey, from, today) {
  const moves = {}
  for (const [k, m] of Object.entries(items)) if (k.startsWith('move:') && m && !m.deleted && m.batch) (moves[m.batch] ??= []).push(m)
  const lots = []
  let have = 0, skipped = 0
  for (const [k, b] of Object.entries(items)) {
    if (!k.startsWith('batch:') || !b || b.deleted || b.food !== foodKey) continue
    if (b.expires && b.expires < from) continue
    const left = batchState(b, moves[k] || [], today).left
    if (!(left > 0)) continue
    const v = toBasis(food, left, b.unit)
    if (v === null) skipped++
    else { have += v; lots.push({ left: v, expires: b.expires || null }) }
  }
  return { have: round(have), skipped, lots }
}

/**
 * 날짜순으로 재고를 먹어 봅니다. 소비기한이 빠른 묶음부터, 기한 당일까지만 씁니다(새로 살 것의 기한은 모르므로 보지 않음).
 * 결과 { short 모자란 양, lost 기한 안에 다 못 먹는 양, left 끝날에 남아 쓸 수 있는 양 }. 날짜별 계획은 바꾸지 않습니다.
 */
export function simulate(lots, byDay, to) {
  const rest = lots.map(l => ({ ...l })).sort((a, b) => (a.expires || '9999').localeCompare(b.expires || '9999'))
  let short = 0
  for (const d of Object.keys(byDay).sort()) {
    let want = byDay[d]
    for (const l of rest) {
      if (!(want > 0)) break
      if (l.expires && l.expires < d) continue
      const use = Math.min(l.left, want)
      l.left = round(l.left - use); want = round(want - use)
    }
    short += want
  }
  return { short: round(short), lost: round(rest.reduce((s, l) => s + (l.expires && l.expires < to ? l.left : 0), 0)), left: round(rest.reduce((s, l) => s + (l.expires && l.expires < to ? 0 : l.left), 0)) }
}

/** 식품에 정한 최소 수량(기준 단위). 정하지 않았거나 단위를 못 바꾸면 null */
export const minOf = food => (food?.minQty > 0 ? toBasis(food, food.minQty, food.minUnit || food.basisUnit) : null)

/**
 * 최소 수량을 정한 식품의 지금 재고 [{ key, name, minQty, unit, have(최소 수량의 단위로), low, skipped }] 이름 순.
 * 다 쓴 식품도 나옵니다. 소비기한이 지난 묶음과 내 식품에 연결하지 않은 묶음은 세지 않습니다. 단위를 못 바꾸면 have와 low는 null.
 */
export function minStocks(items, today) {
  const out = []
  for (const [key, f] of Object.entries(items)) {
    if (!key.startsWith('food:') || !f || f.deleted || !(f.minQty > 0)) continue
    const min = minOf(f), h = holdings(items, f, key, today, today)
    out.push({ key, name: f.name, minQty: f.minQty, unit: f.minUnit || f.basisUnit, have: min ? round(h.have / min * f.minQty) : null, low: min ? h.have < min : null, skipped: h.skipped })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/** 최근에 산 묶음 → 포장 { size, unit, price, store, bought } (모르면 null) */
export function lastPack(items, foodKey) {
  let best = null
  for (const [k, b] of Object.entries(items)) {
    if (!k.startsWith('batch:') || !b || b.deleted || b.food !== foodKey || !(b.qty > 0)) continue
    if (!best || (b.bought || '') > (best.bought || '')) best = b
  }
  if (!best) return null
  const t = best.txn && items[best.txn]
  return { size: best.qty, unit: best.unit, price: typeof best.cost === 'number' ? best.cost : null, store: t?.store || null, bought: best.bought || null }
}

/**
 * 장보기 초안. 최소 수량을 정한 식품은 기간이 끝난 뒤에도 그만큼 남게 더하고, 식단에 없어도 넣습니다(keep = 최소 수량).
 * 결과 [{ food, name, basisUnit, need, have, short, lost, keep, skipped, unknown, pack, packs, expected }]
 * 부족한 식품만(날짜별로 기한 안의 재고를 먹고도 모자란 양 > 0). lost는 재고 중 기한 안에 다 못 먹는 양. 포장을 알면 packs = 올림(부족 ÷ 포장 크기), expected = packs × 포장 가격.
 */
export function draft(items, from, to, today) {
  const out = [], all = needs(items, from, to)
  for (const [key, f] of Object.entries(items)) if (key.startsWith('food:') && f && !f.deleted && minOf(f)) all[key] ??= { need: 0, unknown: 0, days: 0, byDay: {} }
  for (const [foodKey, n] of Object.entries(all)) {
    const f = items[foodKey], keep = minOf(f)
    const h = holdings(items, f, foodKey, from, today)
    const { short: miss, lost, left } = simulate(h.lots, n.byDay, to)
    const short = round(miss + Math.max(0, (keep || 0) - left))
    if (!(short > 0) && !n.unknown) continue
    const pack = lastPack(items, foodKey)
    const per = pack ? toBasis(f, pack.size, pack.unit) : null
    const packs = per ? Math.ceil(round(short / per)) : null
    out.push({
      food: foodKey, name: f.name, basisUnit: f.basisUnit, need: n.need, have: h.have, short, lost, keep,
      skipped: h.skipped, unknown: n.unknown, pack: per ? pack : null, packs,
      expected: packs !== null && pack.price !== null ? packs * pack.price : null,
    })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/** 목록 기간 문제 */
export function rangeProblems(from, to) {
  if (!from || !to) return ['기간을 고르세요.']
  if (to < from) return ['끝 날짜가 시작보다 빨라요.']
  if (daysBetween(from, to) >= MAX_DAYS) return [`기간은 ${MAX_DAYS}일까지예요.`]
  return []
}

/** 항목의 예상 금액(포장 가격 × 개수, 모르면 null)과 목록 합계 */
export const itemExpected = it => (typeof it.price === 'number' && typeof it.packs === 'number' ? it.price * it.packs : null)
export function listTotal(list) {
  let sum = 0, unknown = 0
  for (const it of list) { const v = itemExpected(it); if (v === null) unknown++; else sum += v }
  return { sum, unknown }
}

/**
 * 장보기 완료 → 거래 필드와 재고 묶음들. rows는 [{ item, qty(산 양), unit, amount(실제 금액, 원) }].
 * 산 것만(금액 > 0 또는 양 > 0). 결과 { txn, batches: [{ line, fields }], problems }
 */
export function checkout(rows, { date, account, store, cat = 'category:food.grocery', location = 'location:fridge', listKey }) {
  const problems = []
  const bought = rows.filter(r => r.amount > 0 || r.qty > 0)
  if (!bought.length) problems.push('산 항목이 없어요. 금액이나 양을 적어 주세요.')
  if (bought.some(r => !(Number.isInteger(r.amount) && r.amount >= 0))) problems.push('금액은 0원 이상의 정수로 적어 주세요.')
  if (bought.some(r => !(r.qty > 0))) problems.push('산 양을 적어 주세요.')
  if (!date) problems.push('날짜를 고르세요.')
  if (problems.length) return { problems }
  const lines = bought.map(r => ({ cat, amount: r.amount, name: r.item.name.slice(0, 40) }))
  const txn = { type: 'expense', date, status: 'paid', account: account || null, total: lines.reduce((s, l) => s + l.amount, 0), lines, source: 'shop' }
  if (store?.trim()) txn.store = store.trim().slice(0, 40)
  if (listKey) txn.shopList = listKey
  const batches = bought.map((r, line) => {
    const b = { name: r.item.name.slice(0, 40), qty: r.qty, unit: r.unit, bought: date, location, line, cost: r.amount }
    if (r.item.food) b.food = r.item.food
    return { line, fields: b }
  })
  return { txn, batches, problems: [] }
}
