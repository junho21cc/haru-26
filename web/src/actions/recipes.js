// 레시피 동작. 계산은 domain/recipe.js, 저장은 actions/items.js, 먹기는 actions/food.js(재료별 재고 차감)
import { S } from '../state.js'
import { ctx } from './context.js'
import * as Items from './items.js'
import { listOf } from '../domain/entities.js'
import { recipeFromForm, eatRatio, recipeEntries, MAX_RECIPE_ITEMS } from '../domain/recipe.js'
import { pushFoods } from './food.js'

export const recipes = () => listOf(S.items, 'recipe')

/** 편집 시작: key는 레시피 키 또는 'new'. 고칠 때는 지금 값을 초안으로 복사합니다. */
export function edit(key) {
  const r = key !== 'new' && S.items[key]
  S.recipeEdit = key
  S.recipeDraft = r ? { name: r.name, servings: r.servings, cooked: r.cooked ?? '', steps: r.steps || '', items: structuredClone(r.items || []) } : { name: '', servings: 1, cooked: '', steps: '', items: [] }
}

export const close = () => { S.recipeEdit = null; S.recipeDraft = null }

/** 초안에 재료 한 줄 */
export function addLine(src, amount, unit) {
  const d = S.recipeDraft, a = Number(amount)
  if (!d) return
  if (!S.items[src] || S.items[src].deleted) return ctx.toast('식품을 고르세요.')
  if (!(a > 0)) return ctx.toast('양을 입력하세요.')
  if (d.items.length >= MAX_RECIPE_ITEMS) return ctx.toast(`재료는 ${MAX_RECIPE_ITEMS}개까지예요.`)
  d.items.push({ src, amount: Math.round(a * 100) / 100, unit })
}

export const removeLine = n => { S.recipeDraft?.items.splice(n, 1) }

/** 저장. 결과: 저장했으면 true */
export function save() {
  const { fields, problems } = recipeFromForm(S.recipeDraft || {})
  if (problems.length) { ctx.toast(problems[0]); return false }
  const key = S.recipeEdit
  if (key && key !== 'new' && S.items[key]) Items.update(key, fields)
  else Items.add('recipe', Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null)))
  ctx.toast(`'${fields.name}'을(를) 저장했어요.`)
  close()
  return true
}

/** 지움 표시. 이미 먹은 기록은 재료별 복사본이라 그대로입니다. */
export function remove(key) {
  Items.remove(key)
  close()
}

/** 먹기: 먹은 양만큼 재료별 음식으로 기록하고, 재고가 있는 재료는 재고에서 뺍니다. */
export function eat(key, amount, unit) {
  const r = S.items[key]
  if (!r || r.deleted) return ctx.toast('레시피를 찾지 못했어요.')
  const ratio = eatRatio(r, amount, unit)
  if (ratio === null) return ctx.toast(unit === 'g' ? '조리 후 무게를 넣은 레시피만 g으로 먹을 수 있어요.' : '먹은 양을 입력하세요.')
  const { entries, skipped } = recipeEntries(r, S.items, ratio)
  if (!entries.length) return ctx.toast('넣을 수 있는 재료가 없어요.')
  if (pushFoods(entries) && skipped.length) ctx.toast(`${skipped.join(', ')}은(는) 찾을 수 없어 빼고 넣었어요.`)
}
