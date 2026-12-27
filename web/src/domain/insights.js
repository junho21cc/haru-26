// 식비·영양·재고 경제성 통계(6-6). 기준은 doc/analytics.md 4~6절. 화면과 저장에서 떨어진 순수 함수입니다.
//
// 공통: 미기록은 0이 아니라 빠진 값입니다. 평균은 기록한 날로 나누고 "n/N일"을 함께 돌려줍니다.
// 결제액(가계부)과 섭취 원가(재고에서 먹은 원가)는 다른 지표라 한 합계로 더하지 않습니다.
import { NUTRIENTS, toBasis } from './food.js'
import { intake } from './log.js'
import { periodTotals } from './ledger.js'
import { batchState } from './inventory.js'
import { daysBetween, addDays } from './dates.js'

const inside = ([from, to]) => d => typeof d === 'string' && d >= from && d <= to
const isNum = v => v !== '' && v != null && Number.isFinite(Number(v))

/** 그날의 목표(목표 이력 중 그날 이전에 정한 가장 늦은 것) */
export function targetOn(targets = [], date) {
  let out = null
  for (const t of targets) if (t && typeof t.at === 'string' && t.at <= date) out = t
  return out
}

/**
 * 영양 통계. days는 { 날짜: 기록 }, list는 기간 안 지난 날짜들, planOf(d)는 그날 계획 추정치,
 * targets는 목표 이력(목표를 보여 주지 않을 때는 null), slotName(id)는 끼니 이름.
 * 기록을 마친 날(foodDone)만 셉니다.
 */
export function nutrition({ days, list, planOf = () => ({}), targets = null, slotName = id => id }) {
  const done = list.filter(d => days[d]?.foodDone)
  const sum = Object.fromEntries(NUTRIENTS.map(n => [n.key, { sum: 0, days: 0 }]))
  const goal = { kcal: { sum: 0, days: 0 }, protein: { sum: 0, days: 0 } }
  let sodiumOver = 0, sodiumDays = 0, missingItems = 0, estimated = 0
  const bySlot = {}, freq = {}
  for (const d of done) {
    const e = days[d], foods = Array.isArray(e.foods) ? e.foods : []
    const t = intake(e, planOf(d))
    if (t.fromPlan) estimated++
    // 열량·단백질은 계획 추정치를 포함한 하루 합, 나머지는 기록한 음식에 값이 있는 날만
    for (const n of NUTRIENTS) {
      const vals = foods.map(f => f[n.key]).filter(isNum)
      const v = n.key === 'kcal' ? t.kcal : n.key === 'protein' ? t.protein : vals.reduce((s, x) => s + Number(x), 0)
      if (n.key === 'kcal' || n.key === 'protein' ? (t.fromPlan || vals.length) : vals.length) { sum[n.key].sum += v; sum[n.key].days++ }
    }
    missingItems += foods.filter(f => !isNum(f.kcal) || !isNum(f.protein)).length
    const tg = targets && targetOn(targets, d)
    if (tg?.kcal) { goal.kcal.sum += t.kcal / tg.kcal; goal.kcal.days++ }
    if (tg?.protein) { goal.protein.sum += t.protein / tg.protein; goal.protein.days++ }
    if (tg?.sodiumMax && foods.some(f => isNum(f.sodium))) { sodiumDays++; if (t.sodium > tg.sodiumMax) sodiumOver++ }
    const slotKcal = {}
    for (const f of foods) {
      if (f.slot && isNum(f.kcal)) slotKcal[f.slot] = (slotKcal[f.slot] || 0) + Number(f.kcal)
      const name = String(f.name || '').trim()
      if (name) freq[name] = (freq[name] || 0) + 1
    }
    for (const [s, k] of Object.entries(slotKcal)) { (bySlot[s] ??= { sum: 0, days: 0 }); bySlot[s].sum += k; bySlot[s].days++ }
  }
  const avg = x => (x.days ? x.sum / x.days : null)
  return {
    finished: done.length, days: list.length, estimated, missingItems,
    avg: Object.fromEntries(NUTRIENTS.map(n => [n.key, { value: avg(sum[n.key]), days: sum[n.key].days }])),
    goal: { kcal: avg(goal.kcal), protein: avg(goal.protein), days: Math.max(goal.kcal.days, goal.protein.days) },
    sodium: { over: sodiumOver, days: sodiumDays },
    slots: Object.entries(bySlot).map(([id, x]) => ({ id, name: slotName(id), kcal: x.sum / x.days, days: x.days })).sort((a, b) => b.days - a.days),
    top: Object.entries(freq).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([name, count]) => ({ name, count })),
  }
}

/**
 * 식비. txns는 거래 목록, range [시작, 끝], today. 식비 = 'category:food' 대분류.
 * 일평균은 기간 중 지난 날 수로 나눕니다(0원인 날도 날짜는 셈: 지출이 없던 날).
 */
export function foodSpending(txns, cats, range, today) {
  const end = range[1] < today ? range[1] : today
  const t = periodTotals(txns, inside([range[0], end]))
  let food = 0, out = 0, grocery = 0
  for (const [key, v] of Object.entries(t.byCat)) {
    const c = cats.find(x => x.key === key)
    const top = c?.parent || key
    if (top !== 'category:food') continue
    food += v
    if (key === 'category:food.out') out += v
    if (key === 'category:food.grocery') grocery += v
  }
  const elapsed = end >= range[0] ? daysBetween(range[0], end) + 1 : 0
  return { food, out, grocery, other: food - out - grocery, perDay: elapsed ? food / elapsed : null, outShare: food > 0 ? out / food : null, elapsed, count: t.count }
}

/**
 * 식단 추천의 하루 식비. life.foodBudgetMode: 'fixed'(기본) 월 식비 ÷ 30 · 'left' (월 식비 − 이번 달 식비 지출) ÷ 오늘 포함 남은 날(0 아래로는 안 내려감)
 * 결과 null(월 식비 없음) | { mode, amount, budget, spent?, daysLeft? }
 */
export function dailyFoodBudget(life = {}, txns, cats, today) {
  const budget = Number(life.foodBudget)
  if (!(budget > 0)) return null
  if (life.foodBudgetMode !== 'left') return { mode: 'fixed', amount: Math.round(budget / 30), budget }
  const [y, m, d] = today.split('-').map(Number)
  const daysLeft = new Date(Date.UTC(y, m, 0)).getUTCDate() - d + 1
  const spent = foodSpending(txns, cats, [today.slice(0, 8) + '01', today], today).food
  return { mode: 'left', amount: Math.max(0, Math.floor((budget - spent) / daysLeft)), budget, spent, daysLeft }
}

/**
 * 식품별 가격 지표. 최근 산 묶음의 단가로 계산합니다. g 환산이 없는 식품은 100g당 지표를 빼고(null),
 * 단백질·열량 값이 없으면 그 지표만 뺍니다.
 */
export function prices(items) {
  const latest = {}
  for (const [key, b] of Object.entries(items)) {
    if (!key.startsWith('batch:') || !b || b.deleted || !b.food || typeof b.cost !== 'number' || !(b.qty > 0)) continue
    const cur = latest[b.food]
    if (!cur || (b.bought || '') > (cur.bought || '')) latest[b.food] = b
  }
  const out = []
  for (const [foodKey, b] of Object.entries(latest)) {
    const f = items[foodKey]
    if (!f || f.deleted) continue
    const unitCost = b.cost / b.qty
    // 1(재고 단위)이 몇 g인지: 기준 단위가 g이면 식품의 단위 환산을 거칩니다.
    const grams = f.basisUnit === 'g' ? toBasis(f, 1, b.unit) : null
    const per100g = grams ? unitCost / grams * 100 : null
    const per = k => (isNum(f[k]) && Number(f[k]) > 0 && f.basis > 0 ? Number(f[k]) / f.basis * 100 : null) // 100g당 값
    const p100 = per('protein'), k100 = per('kcal')
    out.push({
      food: foodKey, name: f.name, unit: b.unit, unitCost, bought: b.bought || null,
      per100g, perProtein: per100g !== null && p100 ? per100g / p100 : null, per100kcal: per100g !== null && k100 ? per100g / (k100 / 100) : null,
    })
  }
  return out.sort((a, b) => (a.perProtein ?? Infinity) - (b.perProtein ?? Infinity) || a.name.localeCompare(b.name))
}

/** 같은 식품의 구매 단가 이력(산 날짜 순) */
export function priceHistory(items, foodKey) {
  return Object.entries(items)
    .filter(([k, b]) => k.startsWith('batch:') && b && !b.deleted && b.food === foodKey && typeof b.cost === 'number' && b.qty > 0)
    .map(([, b]) => ({ date: b.bought || '', unit: b.unit, unitCost: b.cost / b.qty }))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
}

const LOSS = ['discard', 'lost']

/**
 * 재고 경제성: 기간의 폐기 원가, 지금 재고 가치, 예상 소진일.
 * 소진일 = 남은 수량 ÷ 최근 14일 일평균 소비(먹음·나눔). 소비 기록이 3번 미만이면 null.
 */
export function stockEconomy(items, range, today) {
  const moves = {}, batches = {}
  for (const [key, v] of Object.entries(items)) {
    if (!v || v.deleted) continue
    if (key.startsWith('move:') && v.batch) (moves[v.batch] ??= []).push(v)
    if (key.startsWith('batch:')) batches[key] = v
  }
  const inR = inside(range), since = addDays(today, -13)
  let loss = 0, lossUnknown = 0, lossCount = 0, value = 0
  const byFood = {}
  for (const [key, b] of Object.entries(batches)) {
    const ms = moves[key] || [], st = batchState(b, ms, today)
    if (st.value) value += st.value
    for (const m of ms) {
      if (!LOSS.includes(m.kind) || !inR(m.date)) continue
      lossCount++
      if (st.unitCost === null) lossUnknown++; else loss += -m.delta * st.unitCost
    }
    const id = b.food || 'name:' + b.name
    const g = (byFood[id] ??= { name: b.name, unit: b.unit, left: 0, used: 0, uses: 0, mixed: false })
    if (g.unit !== b.unit) { g.mixed = true; continue }
    g.left += Math.max(0, st.left)
    for (const m of ms) if ((m.kind === 'eat' || m.kind === 'share') && m.date >= since && m.date <= today) { g.used += -m.delta; g.uses++ }
  }
  const runOut = Object.values(byFood)
    .filter(g => !g.mixed && g.left > 0 && g.uses >= 3 && g.used > 0)
    .map(g => { const perDay = g.used / 14, n = Math.floor(g.left / perDay); return { name: g.name, unit: g.unit, left: g.left, perDay, days: n, date: addDays(today, n) } })
    .sort((a, b) => a.days - b.days)
  return { loss: Math.round(loss), lossUnknown, lossCount, value: Math.round(value), runOut }
}

/**
 * 섭취 원가(재고에서 먹은 원가). 끼니 = (날짜, 끼니) 한 쌍. 끼니를 정하지 않은 음식은 그날의 "끼니 미정" 하나로 셉니다.
 * 결과 { cost 아는 원가 합, meals 원가를 아는 끼니 수, perMeal, unknown 원가 모르는 음식, outside 재고 밖(일부) 음식 }
 */
export function intakeCosts(days, list) {
  let cost = 0, unknown = 0, outside = 0
  const meals = new Set()
  for (const d of list) {
    for (const f of Array.isArray(days[d]?.foods) ? days[d].foods : []) {
      const inv = f?.inv
      if (!inv?.take?.length) continue
      if (inv.short > 0) outside++
      if (inv.cost === null || inv.cost === undefined) { unknown++; continue }
      cost += inv.cost
      meals.add(d + '|' + (f.slot || '-'))
    }
  }
  return { cost: Math.round(cost), meals: meals.size, perMeal: meals.size ? cost / meals.size : null, unknown, outside }
}
