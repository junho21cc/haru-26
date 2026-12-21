// 레시피(6-9): 재료의 영양·원가 합, 1인분, 먹은 양 → 재료별 음식 기록. 순수 함수만 둡니다.
// 레시피 문서 recipe:{id} = { name, servings, cooked?(조리 후 무게 g), steps?, items: [{ src 식품 키, amount, unit }] }
// 가정: 조리해도 영양소 총량은 재료 합과 같다(기름 흡수·비타민 손실은 반영하지 않음).
import { NUTRIENTS, portionOf, totals, unitOf, toBasis } from './food.js'
import { amountIn } from './inventory.js'
import { basisCost } from './recommend-diet.js'

export const MAX_RECIPE_ITEMS = 30
const round1 = x => Math.round(x * 10) / 10
const round2 = x => Math.round(x * 100) / 100
const num = v => (v === '' || v == null ? NaN : Number(v))

/**
 * 입력 → 레시피 필드. form = { name, servings, cooked, steps, items: [{ src, amount, unit }] }
 * 결과 { fields, problems: [문구] }
 */
export function recipeFromForm(form = {}) {
  const problems = []
  const name = String(form.name || '').trim().slice(0, 40)
  if (!name) problems.push('레시피 이름을 입력하세요.')
  const servings = num(form.servings)
  if (!(servings > 0 && servings <= 100)) problems.push('인분을 0보다 크고 100 이하로 입력하세요.')
  const cookedRaw = num(form.cooked)
  const cooked = Number.isNaN(cookedRaw) ? null : cookedRaw
  if (cooked !== null && !(cooked > 0 && cooked <= 100000)) problems.push('조리 후 무게는 비우거나 0보다 크게 입력하세요.')
  const items = (Array.isArray(form.items) ? form.items : []).map(x => ({ src: String(x?.src || ''), amount: num(x?.amount), unit: String(x?.unit || '').trim().slice(0, 10) }))
  if (!items.length) problems.push('재료를 하나 이상 넣으세요.')
  if (items.length > MAX_RECIPE_ITEMS) problems.push(`재료는 ${MAX_RECIPE_ITEMS}개까지예요.`)
  if (items.some(x => !x.src.startsWith('food:') || !(x.amount > 0) || !x.unit)) problems.push('재료마다 식품·양·단위를 확인하세요.')
  const steps = String(form.steps || '').trim().slice(0, 2000)
  const fields = { name, servings, cooked, steps: steps || null, items: items.map(x => ({ src: x.src, amount: round2(x.amount), unit: x.unit })) }
  return { fields, problems }
}

/**
 * 레시피 요약. items는 S.items(식품·재고 배치).
 * 결과 {
 *   lines: [{ src, name, amount, unit, entry(영양 기록 또는 null), grams(또는 null), cost(또는 null), why }],
 *   total: totals() 결과, raw: { g 조리 전 무게, unknown g로 못 바꾼 재료 수 },
 *   cost: { sum, unknown 원가 모르는 재료 수 }, per: { 영양 키: 1인분 값 또는 null }, perCost(또는 null), perGrams(1인분 무게 또는 null)
 * }
 */
export function recipeSummary(recipe, items = {}) {
  const lines = (recipe?.items || []).map(x => {
    const food = items[x.src]
    const line = { src: x.src, name: food?.name || '찾을 수 없는 식품', amount: x.amount, unit: x.unit, entry: null, grams: null, cost: null, why: '' }
    if (!food || food.deleted) return { ...line, why: food ? '숨긴 식품' : '식품 없음' }
    line.entry = portionOf(food, x.amount, x.unit, x.src)
    if (!line.entry) return { ...line, why: '단위를 바꿀 수 없음' }
    line.grams = unitOf(x.unit) === 'g' ? x.amount : amountIn(food, x.amount, x.unit, 'g')
    const per = basisCost(items, x.src), base = toBasis(food, x.amount, x.unit)
    line.cost = per === null || base === null ? null : per * base
    return line
  })
  const ok = lines.filter(l => l.entry)
  const total = totals(ok.map(l => l.entry))
  const raw = { g: round1(ok.reduce((s, l) => s + (l.grams || 0), 0)), unknown: lines.filter(l => l.grams === null).length }
  const cost = { sum: Math.round(ok.reduce((s, l) => s + (l.cost || 0), 0)), unknown: lines.filter(l => l.cost === null).length }
  const sv = recipe?.servings > 0 ? recipe.servings : null
  const per = {}
  for (const { key } of NUTRIENTS) per[key] = sv && total[key].missing < ok.length ? round1(total[key].sum / sv) : null
  const perCost = sv && ok.length && !cost.unknown ? Math.round(cost.sum / sv) : null
  const weight = recipe?.cooked > 0 ? recipe.cooked : raw.unknown ? null : raw.g
  return { lines, total, raw, cost, per, perCost, perGrams: sv && weight ? round1(weight / sv) : null }
}

/**
 * 먹은 양 → 레시피 전체에 대한 비율. '인분'은 인분 수 ÷ 총 인분, 'g'은 조리 후 무게를 잰 경우만(먹은 무게 ÷ 조리 후 무게).
 * 바꿀 수 없으면 null
 */
export function eatRatio(recipe, amount, unit) {
  const a = Number(amount)
  if (!(a > 0) || !recipe) return null
  if (unit === '인분') return recipe.servings > 0 ? a / recipe.servings : null
  if (unit === 'g') return recipe.cooked > 0 ? a / recipe.cooked : null
  return null
}

/**
 * 먹은 비율만큼 재료별 음식 기록. 하루 기록에 넣으면 재료마다 기존 방식대로 재고에서 빠집니다.
 * 결과 { entries, skipped: [재료 이름] }
 */
export function recipeEntries(recipe, items, ratio) {
  const entries = [], skipped = []
  if (!(ratio > 0)) return { entries, skipped }
  const label = String(recipe.name || '').slice(0, 40)
  for (const x of recipe.items || []) {
    const food = items[x.src]
    const amount = round2(x.amount * ratio)
    const e = food && !food.deleted && amount > 0 ? portionOf(food, amount, x.unit, x.src) : null
    if (e) entries.push({ ...e, recipe: label })
    else skipped.push(food?.name || '찾을 수 없는 식품')
  }
  return { entries, skipped }
}
