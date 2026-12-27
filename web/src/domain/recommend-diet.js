// 식단 추천과 식품 대체(6-8). 기준은 doc/recommendation.md 11절.
//
// 우선순위: 1 안전 제약(알레르기·식단 제한) → 2 사용자 제약(피하는 음식·예산) → 3 목표(열량·단백질 ±10%) → 4 선호·비용(점수).
// 안전 제약을 어기는 식품은 점수와 상관없이 후보에서 뺍니다. 후보가 없으면 지어내지 않고 이유를 돌려줍니다.
// 결과는 초안입니다. 적용은 사용자가 고를 때만 합니다(내 식단의 그 요일).
// 형식: { status: 'ok' | 'incomplete' | 'nothing', draft, reasons, warnings, blocked, inputsUsed, engineVersion }
import { toBasis, PREP } from './food.js'
import { allergiesOf, listFrom, workdaysOf, mealSlotsOf } from './life.js'
import { batchState } from './inventory.js'
import { addDays } from './dates.js'

export const ENGINE = 'diet-2'
export const TOLERANCE = 0.1

// 식단 제한 → 알레르기 표시로 거르는 대상(식품 태그가 없어 알레르기 표시를 대신 씁니다)
const MEAT = ['돼지고기', '닭고기', '쇠고기']
const SEA = ['고등어', '게', '새우', '오징어', '조개류']
export const DIET_EXCLUDES = {
  vegetarian: [...MEAT, ...SEA], vegan: [...MEAT, ...SEA, '우유', '난류'], pescatarian: MEAT, noPork: ['돼지고기'],
}

const has = v => v !== '' && v != null && Number.isFinite(Number(v))
const norm = s => String(s || '').replace(/\s+/g, '').toLowerCase()

/**
 * 식품 하나의 안전·사용자 제약 검사. 결과: null(통과) 또는 { kind, text }
 * - 알레르기: 식품의 알레르기 표시에 있거나 이름·브랜드에 들어 있으면 제외
 * - 알레르기나 식단 제한이 있는데 이 식품의 알레르기 표시를 확인하지 않았으면 제외(모르는 것은 안전하다고 보지 않음)
 * - 식단 제한: 표시된 알레르기로 판단(채식은 고기·해산물, 비건은 + 우유·달걀 등)
 * - 피하는 음식: 이름에 들어 있으면 제외
 */
export function blockOf(food, limits = {}) {
  const allergies = allergiesOf(limits), marked = Array.isArray(food.allergens) ? food.allergens : []
  const text = norm(food.name) + '|' + norm(food.brand) + '|' + norm(food.maker)
  const hit = allergies.find(a => marked.includes(a) || text.includes(norm(a)))
  if (hit) return { kind: 'allergy', text: `알레르기(${hit})` }
  const diet = DIET_EXCLUDES[limits.diet] || []
  if ((allergies.length || diet.length) && !food.allergenChecked && !marked.length) return { kind: 'unchecked', text: '알레르기 표시를 확인하지 않음' }
  const d = diet.find(a => marked.includes(a) || text.includes(norm(a)))
  if (d) return { kind: 'diet', text: `식단 제한(${d})` }
  const dis = listFrom(limits.dislikes).find(x => text.includes(norm(x)))
  if (dis) return { kind: 'dislike', text: `피하는 음식(${dis})` }
  return null
}

/** 역할: 단백질 열량 비중 30% 이상이면 단백질원, 탄수화물 55% 이상이면 주식, 그 밖은 곁들임. 값이 모자라면 null */
export function roleOf(f) {
  if (!has(f.kcal) || !(Number(f.kcal) > 0) || !has(f.protein)) return null
  const p = Number(f.protein) * 4 / Number(f.kcal), c = has(f.carb) ? Number(f.carb) * 4 / Number(f.kcal) : 0
  return p >= 0.3 ? 'protein' : c >= 0.55 ? 'staple' : 'side'
}

// 내 조리 조건(life.cook)에서 할 수 있는 조리
const CAN = { none: ['ready', 'heat'], simple: ['ready', 'heat', 'simple'] }
/** 조리 조건에 맞는가: true · false · null(식품에 조리 표시가 없어 모름). 조건을 안 정했거나 '직접 요리 가능'이면 모두 true */
export function cookFits(food, cook) {
  if (!CAN[cook]) return true
  return Object.hasOwn(PREP, food.prep || '') ? CAN[cook].includes(food.prep) : null
}
const quick = f => f.prep === 'ready' || f.prep === 'heat'

/** 기준 단위 1당 가격(최근 산 묶음). 모르면 null */
export function basisCost(items, foodKey) {
  const f = items[foodKey]
  let best = null
  for (const [k, b] of Object.entries(items)) {
    if (!k.startsWith('batch:') || !b || b.deleted || b.food !== foodKey || typeof b.cost !== 'number' || !(b.qty > 0)) continue
    if (!best || (b.bought || '') > (best.bought || '')) best = b
  }
  if (!best || !f) return null
  const per = toBasis(f, 1, best.unit)
  return per ? best.cost / best.qty / per : null
}

/** 소비기한이 n일 안에 오는 재고가 있는 식품 { 식품 키: 남은 날 } */
export function expiringFoods(items, today, within = 3) {
  const moves = {}, out = {}
  for (const [k, m] of Object.entries(items)) if (k.startsWith('move:') && m && !m.deleted && m.batch) (moves[m.batch] ??= []).push(m)
  for (const [k, b] of Object.entries(items)) {
    if (!k.startsWith('batch:') || !b || b.deleted || !b.food || !b.expires) continue
    const st = batchState(b, moves[k] || [], today)
    if (st.left > 0 && !st.expired && st.daysLeft <= within) out[b.food] = Math.min(out[b.food] ?? 99, st.daysLeft)
  }
  return out
}

/** 최근 7일에 먹은 횟수 { 식품 키: 횟수 } */
export function recentCounts(days, today) {
  const out = {}
  for (let i = 0; i < 7; i++) for (const f of days[addDays(today, -i)]?.foods || []) if (f?.src) out[f.src] = (out[f.src] || 0) + 1
  return out
}

/**
 * 후보 식품: 안전·사용자 제약을 통과한 내 식품에 역할·단가·점수를 붙입니다.
 * 조리 조건(cook)에 맞지 않는다고 표시된 식품도 뺍니다. 표시가 없으면 빼지 않습니다.
 * 점수 = 임박 보너스(3) + 좋아하는 음식(2) + 일하는 날(workday) 바로 먹거나 데우기만 하는 식품(2) − 최근 7일 횟수 × 0.5 − 가격 점수(같은 역할 안에서 0~2)
 * 결과 { list, blocked: { 이유 종류: 개수 }, blockedFoods: [{ name, text }] }
 */
export function candidates({ items, foods, limits, today, days, cook = '', workday = false }) {
  const soon = expiringFoods(items, today), recent = recentCounts(days || {}, today)
  const likes = listFrom(limits?.likes).map(norm)
  const blocked = {}, blockedFoods = [], list = []
  for (const f of foods) {
    const b = blockOf(f, limits) || (cookFits(f, cook) === false ? { kind: 'cook', text: `조리 필요: ${PREP[f.prep]}` } : null)
    if (b) { blocked[b.kind] = (blocked[b.kind] || 0) + 1; blockedFoods.push({ name: f.name, text: b.text }); continue }
    const role = roleOf(f)
    if (!role) { blocked.noData = (blocked.noData || 0) + 1; continue }
    const per = Number(f.basis) || 1
    const cost = basisCost(items, f.key)
    const unit = role === 'protein' ? Number(f.protein) / per : Number(f.kcal) / per // 기준 단위 1당 단백질(g) 또는 열량
    list.push({ key: f.key, food: f, role, cost, valuePer: cost === null || !unit ? null : cost / unit, soon: f.key in soon ? soon[f.key] : null, liked: likes.some(l => norm(f.name).includes(l)), recent: recent[f.key] || 0 })
  }
  for (const role of ['protein', 'staple', 'side']) {
    const xs = list.filter(c => c.role === role && c.valuePer !== null).map(c => c.valuePer)
    const lo = Math.min(...xs), hi = Math.max(...xs)
    for (const c of list.filter(c => c.role === role)) {
      const price = c.valuePer === null ? 1 : hi > lo ? 2 * (c.valuePer - lo) / (hi - lo) : 0
      c.score = (c.soon !== null ? 3 : 0) + (c.liked ? 2 : 0) + (workday && quick(c.food) ? 2 : 0) - c.recent * 0.5 - price
    }
  }
  list.sort((a, b) => b.score - a.score || a.food.name.localeCompare(b.food.name))
  return { list, blocked, blockedFoods }
}

/** 양 맞추기: 기준 단위 양 → 먹는 단위. 개 같은 단위가 있으면 0.5개 단위로, 없으면 g·mL 10 단위로 */
export function portionFor(food, basisAmount) {
  const named = Object.entries(food.units || {})[0]
  if (named && named[1] > 0) {
    const n = Math.max(0.5, Math.round(basisAmount / named[1] * 2) / 2)
    return { amount: n, unit: named[0], basis: n * named[1] }
  }
  const step = food.basisUnit === 'g' || food.basisUnit === 'ml' ? 10 : 0.5
  const n = Math.max(step, Math.round(basisAmount / step) * step)
  return { amount: n, unit: food.basisUnit, basis: n }
}

const SHARES = { meal0: 0.25, meal1: 0.35, meal2: 0.3 }
const nutri = (f, basis, k) => (has(f[k]) ? Number(f[k]) * basis / (Number(f.basis) || 1) : 0)

/**
 * 하루 식단 추천. slots는 켜진 끼니 [{ id, name }], target { kcal, protein }, budget 하루 식비 상한(없으면 null)
 * owned(선택) { 식품 키: 재고(기준 단위) }를 주면 예산과 견줄 때 이미 산 재고만큼은 빼고 새로 살 금액만 봅니다(두 번 차감하지 않음).
 * life(내 정보의 생활 환경)와 day(요일 0 월~6 일)를 주면 조리 조건, 식사할 수 있는 때, 일하는 요일을 반영합니다.
 * 끼니마다 단백질원으로 그 끼니 단백질의 80%를 채우고, 남은 열량을 주식으로 채웁니다. 같은 날 같은 식품은 한 번만.
 */
export function recommendDay({ items, foods, limits = {}, today, days, slots, target, budget = null, owned = null, life = {}, day = null }) {
  const cook = life?.cook || '', workday = workdaysOf(life || {}).includes(day), when = mealSlotsOf(life || {})
  const inputsUsed = { cook, workday, target, budget, slots: slots.map(s => s.id), foods: foods.length, limits: { allergies: allergiesOf(limits), diet: limits.diet || 'none', dislikes: listFrom(limits.dislikes) } }
  const base = { draft: [], warnings: [], blocked: {}, inputsUsed, engineVersion: ENGINE }
  if (!target?.kcal || !target?.protein) return { ...base, status: 'incomplete', reasons: ['목표 열량·단백질이 없어요. 내 정보에서 목표를 확정하면 추천할 수 있어요.'] }
  const meals = slots.filter(s => SHARES[s.id] && (!when || when.includes(s.id)))
  if (!meals.length) return { ...base, status: 'nothing', reasons: ['추천할 끼니가 없어요. 내 정보의 "식사할 수 있는 때"와 끼니 설정에서 아침·점심·저녁 중 하나는 켜져 있어야 해요.'] }
  const c = candidates({ items, foods, limits, today, days, cook, workday })
  const proteins = c.list.filter(x => x.role === 'protein'), staples = c.list.filter(x => x.role === 'staple')
  if (!proteins.length || !staples.length) {
    const reasons = [`안전·사용자 제약과 영양값을 통과한 ${!proteins.length ? '단백질원' : '주식'}이 없어요.`]
    if (c.blocked.unchecked) reasons.push(`알레르기 표시를 확인하지 않은 식품 ${c.blocked.unchecked}개를 뺐어요. 식품 편집에서 알레르기 표시를 확인하면 후보가 돼요.`)
    if (c.blocked.allergy) reasons.push(`알레르기 식품 ${c.blocked.allergy}개를 뺐어요.`)
    if (c.blocked.diet) reasons.push(`식단 제한으로 ${c.blocked.diet}개를 뺐어요.`)
    if (c.blocked.dislike) reasons.push(`피하는 음식 ${c.blocked.dislike}개를 뺐어요.`)
    if (c.blocked.cook) reasons.push(`내 조리 조건에 맞지 않는 식품 ${c.blocked.cook}개를 뺐어요. 바로 먹거나 데우기만 하는 식품을 더하거나, 내 정보의 직접 조리를 바꾸면 후보가 늘어요.`)
    if (c.blocked.noData) reasons.push(`열량·단백질을 모르는 식품 ${c.blocked.noData}개는 계산할 수 없어요.`)
    return { ...base, status: 'nothing', blocked: c.blocked, reasons }
  }
  const total = meals.reduce((s, m) => s + SHARES[m.id], 0) || 1
  const used = new Set()
  const pick = (list, skip) => list.find(x => !used.has(x.key) && x.key !== skip) || list.find(x => x.key !== skip) || list[0]
  const draft = []
  for (const m of meals) {
    const share = SHARES[m.id] / total, kcal = target.kcal * share, protein = target.protein * share
    const p = pick(proteins), s = pick(staples)
    used.add(p.key)
    const per = (f, k) => Number(f[k]) / (Number(f.basis) || 1)
    // 1차: 단백질의 80%를 단백질원으로, 남은 열량을 주식으로. 2차: 주식에 든 단백질만큼 단백질원을 줄여 다시 맞춤
    let pp = portionFor(p.food, protein * 0.8 / per(p.food, 'protein'))
    let left = kcal - nutri(p.food, pp.basis, 'kcal')
    let sp = left > 50 ? portionFor(s.food, left / per(s.food, 'kcal')) : null
    if (sp) {
      pp = portionFor(p.food, Math.max(protein * 0.4, protein - nutri(s.food, sp.basis, 'protein')) / per(p.food, 'protein'))
      left = kcal - nutri(p.food, pp.basis, 'kcal')
      sp = left > 50 ? portionFor(s.food, left / per(s.food, 'kcal')) : null
    }
    const items2 = [{ c: p, ...pp }]
    if (sp) { used.add(s.key); items2.push({ c: s, ...sp }) }
    draft.push({ slot: m.id, name: m.name, items: items2 })
  }
  const sum = () => {
    let kcal = 0, protein = 0, cost = 0, costUnknown = 0
    for (const m of draft) for (const it of m.items) {
      kcal += nutri(it.c.food, it.basis, 'kcal'); protein += nutri(it.c.food, it.basis, 'protein')
      if (it.c.cost === null) costUnknown++; else cost += it.c.cost * it.basis
    }
    return { kcal, protein, cost: Math.round(cost), costUnknown }
  }
  // 예산과 견줄 금액: owned가 있으면 재고를 뺀 새로 살 양의 값, 없으면 먹는 양 전체의 값
  const toPay = () => {
    if (!owned) return sum().cost
    const need = new Map()
    for (const m of draft) for (const it of m.items) if (it.c.cost !== null) need.set(it.c, (need.get(it.c) || 0) + it.basis)
    return Math.round([...need].reduce((s, [c, b]) => s + Math.max(0, b - (owned[c.key] || 0)) * c.cost, 0))
  }
  const covered = it => owned && (owned[it.c.key] || 0) >= it.basis
  // 예산: 넘으면 가장 비싼 항목부터 같은 역할의 더 싼 후보로 바꿉니다(최대 6번).
  const warnings = []
  if (budget !== null) {
    for (let n = 0; n < 6 && toPay() > budget; n++) {
      const all = draft.flatMap(m => m.items.map(it => ({ m, it }))).filter(x => x.it.c.cost !== null && !covered(x.it)).sort((a, b) => b.it.c.cost * b.it.basis - a.it.c.cost * a.it.basis)
      let swapped = false
      for (const { m, it } of all) {
        const pool = it.c.role === 'protein' ? proteins : staples
        const cheaper = pool.filter(x => x.valuePer !== null && x.valuePer < it.c.valuePer).sort((a, b) => a.valuePer - b.valuePer)[0]
        if (!cheaper) continue
        const k = it.c.role === 'protein' ? 'protein' : 'kcal'
        const want = nutri(it.c.food, it.basis, k)
        Object.assign(it, { c: cheaper, ...portionFor(cheaper.food, want / (Number(cheaper.food[k]) / (Number(cheaper.food.basis) || 1))) })
        swapped = true
        break
      }
      if (!swapped) break
    }
  }
  const t = { ...sum(), pay: owned ? toPay() : null }
  const off = (v, goal) => Math.abs(v - goal) / goal > TOLERANCE
  if (off(t.kcal, target.kcal)) warnings.push(`열량이 목표(${Math.round(target.kcal)}kcal)와 10% 넘게 달라요: ${Math.round(t.kcal)}kcal. 양을 고치거나 간식을 더하세요.`)
  if (off(t.protein, target.protein)) warnings.push(`단백질이 목표(${Math.round(target.protein)}g)와 10% 넘게 달라요: ${Math.round(t.protein)}g.`)
  if (budget !== null && toPay() > budget) warnings.push(`예산(하루 ${budget.toLocaleString('ko-KR')}원) 안에 맞추지 못했어요: ${owned ? '새로 살 금액 ' : ''}${toPay().toLocaleString('ko-KR')}원. 더 싼 식품을 내 식품에 더하면 바꿀 수 있어요.`)
  if (t.costUnknown) warnings.push(`가격을 모르는 식품 ${t.costUnknown}개는 비용에서 빠졌어요(재고에 금액을 넣으면 계산돼요).`)
  const chosen = [...new Set(draft.flatMap(m => m.items).map(it => it.c.food))]
  const unknown = chosen.filter(f => cookFits(f, cook) === null)
  if (unknown.length) warnings.push(`조리 방법을 표시하지 않은 식품이 있어요: ${unknown.map(f => f.name).join(', ')}. 내 조리 조건에 맞는지 확인하고, 식품 편집에서 "조리"를 고르면 다음부터 반영돼요.`)
  const reasons = []
  if (workday && chosen.some(quick)) reasons.push('일하는 날이라 바로 먹거나 데우기만 하면 되는 식품에 점수를 더했어요.')
  const skipped = slots.filter(s => SHARES[s.id] && !meals.includes(s))
  if (skipped.length) reasons.push(`식사할 수 있는 때가 아닌 ${skipped.map(s => s.name).join('·')}은(는) 빼고 나머지 끼니에 하루 목표를 나눴어요. 내 식단에 이미 정한 그 끼니의 계획은 그대로예요.`)
  const soonUsed = draft.flatMap(m => m.items).filter(it => it.c.soon !== null)
  if (soonUsed.length) reasons.push(`소비기한이 곧 끝나는 ${soonUsed.map(it => it.c.food.name).join(', ')}을(를) 먼저 넣었어요.`)
  if (draft.flatMap(m => m.items).some(it => it.c.liked)) reasons.push('좋아하는 음식에 점수를 더했어요.')
  reasons.push('끼니마다 단백질원으로 단백질을, 주식으로 남은 열량을 채웠어요(주식에 든 단백질만큼 단백질원을 줄임). 최근에 자주 먹은 식품과 같은 양의 영양에 비싼 식품은 점수를 낮췄어요.')
  if (Object.keys(c.blocked).length) reasons.push(`제약으로 뺀 식품 ${c.blockedFoods.length}개: ${c.blockedFoods.slice(0, 5).map(b => `${b.name}(${b.text})`).join(', ')}${c.blockedFoods.length > 5 ? ' 등' : ''}`)
  return { ...base, status: 'ok', draft: draft.map(m => ({ slot: m.slot, name: m.name, items: m.items.map(it => ({ food: it.c.key, name: it.c.food.name, amount: it.amount, unit: it.unit, basis: it.basis, role: it.c.role, soon: it.c.soon })) })), totals: t, reasons, warnings, blocked: c.blocked }
}

/**
 * 식품 대체: 같은 역할의 안전한 식품 중 같은 단백질(단백질원) 또는 같은 열량(그 밖)을 더 싸게 얻는 것.
 * weekly는 이 식품을 일주일에 먹는 기준 단위 양(내 식단). 결과 [{ key, name, valuePer, saving(주간), diff }] 싼 순 3개
 */
export function substitutes({ items, foods, limits, foodKey, weekly = 0, today, days, cook = '' }) {
  const cur = items[foodKey]
  if (!cur) return []
  const role = roleOf(cur), cost = basisCost(items, foodKey)
  if (!role || cost === null) return []
  const k = role === 'protein' ? 'protein' : 'kcal'
  const per = Number(cur[k]) / (Number(cur.basis) || 1)
  if (!(per > 0)) return []
  const curValue = cost / per
  const { list } = candidates({ items, foods, limits, today, days, cook })
  return list
    .filter(c => c.key !== foodKey && c.role === role && c.valuePer !== null && c.valuePer < curValue)
    .sort((a, b) => a.valuePer - b.valuePer)
    .slice(0, 3)
    .map(c => {
      const want = weekly * per // 일주일에 얻던 단백질(g) 또는 열량
      const otherK = k === 'protein' ? 'kcal' : 'protein'
      const curOther = Number(cur[otherK] || 0) / (Number(cur.basis) || 1) * weekly
      const amt = want / (Number(c.food[k]) / (Number(c.food.basis) || 1))
      const newOther = Number(c.food[otherK] || 0) / (Number(c.food.basis) || 1) * amt
      return { key: c.key, name: c.food.name, valuePer: c.valuePer, saving: Math.round((curValue - c.valuePer) * want), diff: { key: otherK, value: Math.round(newOther - curOther) } }
    })
}
