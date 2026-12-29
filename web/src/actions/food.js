// 식품·식단 입력 동작. 규칙은 domain/food.js, 저장은 actions/items.js
import { S, dates } from '../state.js'
import { ctx } from './context.js'
import * as Items from './items.js'
import { listOf, stableId, newId } from '../domain/entities.js'
import { stock, linkEntry, entryMoveKeys, freshEntry } from '../domain/inventory.js'
import { portionOf, quickEntry, foodFromForm, foodsFromLegacy, unitOf } from '../domain/food.js'

export const MAX_MEAL_ITEMS = 30

export const myFoods = () => listOf(S.items, 'food')
export const savedMeals = () => listOf(S.items, 'meal')
/** 저장된 식사·복사로 넣을 때는 계획 표시(plan)를 떼어, 다시 계획대로를 눌러도 겹치지 않게 합니다. */
const unplan = e => { const { plan, ...rest } = e; return rest }
const dayFoods = () => (Array.isArray(S.d.foods) ? S.d.foods : [])

const won = v => Math.round(v).toLocaleString('ko-KR') + '원'
const qty = v => (Math.round(v * 100) / 100).toLocaleString('ko-KR')

/**
 * 기록 하나를 재고와 연결합니다: 새 id를 주고, 그 식품 재고가 있으면 정한 순서(기본 FEFO)나 고른 묶음(pick)에서 빼는 변동을 정해진 id로 저장합니다.
 * 결과: 연결한 기록(재고가 없거나 식품이 아니면 그대로)
 */
function link(entry, date, v = 1, pick = '') {
  const e = { ...freshEntry(structuredClone(entry)), id: entry.id || newId() }
  const food = e.src && S.items[e.src]
  if (!food || food.deleted) return e
  const r = linkEntry(e, food, stock(S.items, date), date, v, { mode: S.meta.stockOrder === 'fifo' ? 'fifo' : 'fefo', pick })
  if (!r) return e
  for (const m of r.moves) Items.add('move', m.fields, { id: stableId(...m.id.split('.')) })
  return { ...e, inv: r.inv }
}

/** 기록의 재고 차감을 되돌립니다(원래 배치로 복원). */
function unlink(entry) {
  for (const key of entryMoveKeys(entry)) if (S.items[key] && !S.items[key].deleted) Items.remove(key)
}

function stockNote(list) {
  const took = list.filter(e => e.inv?.take?.length), short = list.filter(e => e.inv?.short > 0), unit = list.filter(e => e.inv?.why === 'unit')
  if (!took.length && !short.length && !unit.length) return ''
  const parts = took.map(e => `${e.name} ${qty(e.inv.need - e.inv.short)}${e.inv.unit}`)
  let msg = parts.length ? `재고에서 ${parts.join(', ')} 뺐어요` : ''
  const cost = took.reduce((s, e) => (s === null || e.inv.cost === null ? null : s + e.inv.cost), 0)
  if (took.length && cost !== null) msg += ` (원가 ${won(cost)})`
  if (short.length) msg += `${msg ? '. ' : ''}재고가 모자라 ${short.map(e => e.name).join(', ')}의 일부는 재고 밖으로 기록했어요`
  if (unit.length) msg += `${msg ? '. ' : ''}${unit.map(e => e.name).join(', ')}은(는) 재고 단위로 바꿀 수 없어 빼지 않았어요`
  return msg + '.'
}

/** 하루 기록에 음식을 더합니다. 내 식품이고 재고가 있으면 재고에서 뺍니다. */
export function pushFoods(list) {
  const add = list.filter(Boolean)
  if (!add.length) return false
  if (dayFoods().length + add.length > 200) { ctx.toast('하루에 음식은 200개까지 기록할 수 있어요.'); return false }
  const date = dates[S.i]
  // 끼니를 고르고 넣었으면 그 끼니로 표시합니다(계획에서 복사한 음식은 이미 끼니가 있음).
  const linked = add.map(e => link({ ...e, id: null, ...(e.slot || !S.foodSlot ? {} : { slot: S.foodSlot }) }, date))
  ctx.setDay('foods', [...dayFoods(), ...linked])
  ctx.renderKeep()
  const note = stockNote(linked)
  if (note) ctx.toast(note)
  return true
}

/** n번째 음식을 뺍니다. 재고에서 뺀 것은 되돌립니다. */
export function removeEntry(n) {
  const list = dayFoods(), e = list[n]
  if (!e) return
  unlink(e)
  const rest = list.filter((_, i) => i !== n)
  ctx.setDay('foods', rest.length ? rest : '')
  ctx.renderKeep()
  if (e.inv?.take?.length) ctx.toast('재고를 되돌렸어요.')
}

/** "계획대로"로 복사한 그 끼니의 음식을 뺍니다(재고 되돌림). 결과: 뺀 개수 */
export function removePlanned(slotId) {
  const list = dayFoods(), out = list.filter(e => e.plan === slotId)
  if (!out.length) return 0
  for (const e of out) unlink(e)
  const rest = list.filter(e => e.plan !== slotId)
  ctx.setDay('foods', rest.length ? rest : '')
  return out.length
}

/** 이 음식은 재고에서 빼지 않기(외식·가족 음식 등). 뺀 것은 되돌립니다. */
export function skipStock(n) {
  const list = [...dayFoods()], e = list[n]
  if (!e?.inv) return
  unlink(e)
  list[n] = { ...e, inv: { v: e.inv.v || 1, skipped: true } }
  ctx.setDay('foods', list)
  ctx.renderKeep()
  ctx.toast('재고에서 빼지 않았어요.')
}

/** 다시 재고에서 빼기(빼지 않기를 취소). 버전을 올려 새 변동 id로 만듭니다. */
export const useStock = n => relink(n)

/** 어느 묶음에서 뺄지 고릅니다. 빈 값이면 정한 순서대로. 먼저 뺀 것은 되돌리고 새로 뺍니다. */
export const pickBatch = (n, batchKey) => relink(n, batchKey)

function relink(n, pick = '') {
  const list = [...dayFoods()], e = list[n]
  if (!e?.src) return
  unlink(e)
  const next = link({ ...e, inv: undefined }, dates[S.i], (e.inv?.v || 1) + 1, pick)
  next.id = e.id || next.id
  list[n] = next
  ctx.setDay('foods', list)
  ctx.renderKeep()
  ctx.toast(stockNote([next]) || '이 식품의 재고가 없어요.')
}

/** 하루 음식 목록을 통째로 바꿉니다(식단 복사). 지금 기록의 차감은 되돌리고 새 기록으로 다시 뺍니다. */
export function replaceFoods(list) {
  for (const e of dayFoods()) unlink(e)
  const date = dates[S.i]
  const linked = (list || []).map(e => link({ ...e, id: null }, date))
  ctx.setDay('foods', linked.length ? linked : '')
  const note = stockNote(linked)
  if (note) ctx.toast(note)
}

/** 내 식품을 먹은 양만큼 넣습니다. */
export function putFood(key, amount, unit) {
  const f = S.items[key], a = Number(amount)
  if (!f || f.deleted) return ctx.toast('식품을 찾지 못했어요.')
  if (!(a > 0)) return ctx.toast('먹은 양을 입력하세요.')
  const p = portionOf(f, a, unit, key)
  if (!p) return ctx.toast(`${unit}을(를) ${f.basisUnit}로 바꿀 수 없어요. 식품에 단위 환산을 넣어 주세요.`)
  if (pushFoods([p])) Items.update(key, { lastUsed: S.today })
}

export function quick(kcal, name) {
  const k = Number(kcal)
  if (!(k > 0 && k <= 10000)) return ctx.toast('열량을 1~10,000kcal로 입력하세요.')
  pushFoods([quickEntry(k, name)])
}

/** 식품을 만들거나 고칩니다. 결과: 저장한 키 또는 null */
export function saveFood(key, form, origin = null) {
  const { fields, problems } = foodFromForm(form)
  if (problems.length) { ctx.toast(problems[0]); return null }
  // 같은 바코드는 식품 하나에만. 찍었을 때 어느 식품인지 헷갈리지 않게 합니다.
  const twin = fields.barcode && myFoods().find(f => f.barcode === fields.barcode && f.key !== key)
  if (twin) { ctx.toast(`이 바코드는 이미 '${twin.name}'에 있어요.`); return null }
  if (key && S.items[key]) return Items.update(key, fields) ? key : null
  const clean = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null))
  // origin: 공공 DB에서 가져온 식품의 출처 { source: 'mfds', sourceCode, sourceDate }
  return Items.add('food', { ...clean, source: 'user', ...(origin || {}) })
}

/** 같은 공공 식품 코드로 이미 저장한 내 식품 */
export const foodByCode = code => myFoods().find(f => f.source === 'mfds' && f.sourceCode === code)

export const toggleFav = key => S.items[key] && Items.update(key, { fav: S.items[key].fav ? null : true })

/** 숨깁니다(지움 표시). 지난 기록의 값은 복사본이라 그대로입니다. */
export const removeFood = key => Items.remove(key)

/** 지금 날의 음식 목록을 저장된 식사로 */
export function saveMeal(name) {
  const items = dayFoods()
  if (!items.length) return ctx.toast('먼저 음식을 기록하세요.')
  if (items.length > MAX_MEAL_ITEMS) return ctx.toast(`저장된 식사는 음식 ${MAX_MEAL_ITEMS}개까지예요.`)
  const n = String(name || '').trim().slice(0, 30)
  if (!n) return ctx.toast('식사 이름을 입력하세요.')
  // 저장할 때의 값을 복사합니다. 나중에 식품을 고쳐도 저장된 식사는 그대로입니다.
  Items.add('meal', { name: n, items: structuredClone(items).map(freshEntry).map(unplan) })
  ctx.toast(`'${n}'을(를) 저장했어요.`)
}

export function putMeal(key) {
  const m = S.items[key]
  if (m && !m.deleted && Array.isArray(m.items)) pushFoods(m.items)
}

export const removeMeal = key => Items.remove(key)

/**
 * 예전 내 음식(meta.foods)을 식품 문서로 한 번 옮깁니다. 원본은 지우지 않습니다.
 * 정해진 id(myfood.{순서})라 두 기기에서 각각 옮겨도 같은 문서가 됩니다.
 */
export function migrateLegacyFoods() {
  const list = S.meta.foods
  if (!Array.isArray(list) || !list.length || S.meta.foodsMoved) return 0
  for (const { n, fields } of foodsFromLegacy(list)) Items.add('food', fields, { id: stableId('myfood', n), at: '2026-12-21T00:00:00.000Z' })
  ctx.setMeta('foodsMoved', S.today)
  return list.length
}

/** 직접 입력한 음식을 내 식품으로도 저장(먹은 양을 기준량으로) */
export function saveTyped(entry) {
  const unit = unitOf(entry.unit)
  const form = { name: entry.name, basis: entry.amount, basisUnit: unit === 'ml' ? 'ml' : unit }
  for (const k of ['kcal', 'protein', 'carb', 'fat', 'sodium']) form[k] = entry[k]
  return saveFood(null, form)
}
