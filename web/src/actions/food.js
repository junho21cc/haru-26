// 식품·식단 입력 동작. 규칙은 domain/food.js, 저장은 actions/items.js
import { S } from '../state.js'
import { ctx } from './context.js'
import * as Items from './items.js'
import { listOf, stableId } from '../domain/entities.js'
import { portionOf, quickEntry, foodFromForm, foodsFromLegacy, unitOf } from '../domain/food.js'

export const MAX_MEAL_ITEMS = 30

export const myFoods = () => listOf(S.items, 'food')
export const savedMeals = () => listOf(S.items, 'meal')
const dayFoods = () => (Array.isArray(S.d.foods) ? S.d.foods : [])

/** 하루 기록에 음식을 더합니다. */
export function pushFoods(list) {
  const add = list.filter(Boolean)
  if (!add.length) return false
  if (dayFoods().length + add.length > 200) { ctx.toast('하루에 음식은 200개까지 기록할 수 있어요.'); return false }
  ctx.setDay('foods', [...dayFoods(), ...structuredClone(add)])
  ctx.renderKeep()
  return true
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
  Items.add('meal', { name: n, items: structuredClone(items) })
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
