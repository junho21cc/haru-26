// 끼니 설정·끼니 상태·사용자 식단 편집. 규칙은 domain/meals.js
import { S, dates } from '../state.js'
import { ctx } from './context.js'
import * as Items from './items.js'
import * as FA from './food.js'
import { addDays, weekday } from '../domain/dates.js'
import { portionOf, toBasis } from '../domain/food.js'
import { portionFor } from '../domain/recommend-diet.js'
import { slots, stateKey, slotState, slotProblems, dietFor, editTarget, withSlotItems, planned, dietFromWeek, MAX_SLOT_ITEMS } from '../domain/meals.js'

export const mySlots = (opts) => slots(S.items, opts)
export const todayDiet = date => dietFor(S.items, date || dates[S.i])

const LEGACY_TIME = { meal0: 'time06:30', meal1: 'time12:00', meal2: 'time18:00' }

/**
 * 끼니 상태 바꾸기. 같은 버튼을 다시 누르면 지웁니다.
 * "계획대로"면 내 식단의 그 끼니 음식을 실제 기록으로 복사하고(재고도 차감), 다른 상태로 바꾸면 복사한 음식을 뺍니다.
 */
export function setSlot(id, v) {
  const date = dates[S.i], cur = slotState(S.d, id), next = cur === v ? '' : v
  ctx.setDay(stateKey(id), next)
  if (LEGACY_TIME[id] && S.d[LEGACY_TIME[id]]) ctx.setDay(LEGACY_TIME[id], false)
  if (next !== 'plan') {
    const n = FA.removePlanned(id)
    if (n) ctx.toast(`계획에서 넣은 음식 ${n}개를 뺐어요.`)
  } else {
    const list = planned(todayDiet(date), date, id)
    if (list.length && !(S.d.foods || []).some(f => f.plan === id)) FA.pushFoods(list.map(f => ({ ...f, slot: id, plan: id })))
  }
  ctx.renderKeep()
}

// ---------- 끼니 설정 ----------

function upsertSlot(id, fields) {
  const key = 'slot:' + id
  if (S.items[key]) return Items.update(key, { ...fields, deleted: null })
  return !!Items.add('slot', fields, { id })
}

/** 간식·운동 전후 켜기/끄기 */
export const toggleSlot = (id, on) => upsertSlot(id, { on: !!on })

export function addSlot(name) {
  const n = String(name || '').trim(), problems = slotProblems(n, mySlots({ all: true }))
  if (problems.length) return ctx.toast(problems[0])
  const sort = Math.max(...mySlots({ all: true }).map(s => s.sort)) + 1
  return Items.add('slot', { name: n, sort, on: true })
}

export function renameSlot(id, name) {
  const n = String(name || '').trim().slice(0, 12)
  if (n) upsertSlot(id, { name: n })
}

/** 직접 만든 끼니 숨기기. 지난 기록의 상태와 음식은 그대로 남습니다. */
export const hideSlot = id => upsertSlot(id, { on: false })

// ---------- 사용자 식단 ----------

/** 고칠 버전의 키(없으면 오늘부터 시작하는 버전을 만듦) */
function target() {
  const t = editTarget(S.items, S.today)
  return t.key || Items.add('diet', t.fields)
}

export function startDiet() {
  const key = target()
  if (key && S.items[key].off) Items.update(key, { off: null })
  if (key) ctx.toast(`오늘(${S.today.slice(5).replace('-', '/')})부터 내 식단을 써요. 요일·끼니마다 음식을 넣으세요.`)
}

/** 그만 쓰기: 오늘부터 기본 계획 식단으로 돌아갑니다. 지난 날의 기록과 버전은 그대로 */
export function stopDiet() {
  const key = target()
  if (key) { Items.update(key, { off: true }); ctx.toast('오늘부터 내 식단을 쓰지 않아요.') }
}

/** 계획 음식 더하기. day는 0(월)~6(일) */
export function addPlanned(day, slotId, foodKey, amount, unit) {
  const f = S.items[foodKey], a = Number(amount)
  if (!f || f.deleted) return ctx.toast('식품을 고르세요.')
  if (!(a > 0)) return ctx.toast('양을 입력하세요.')
  const p = portionOf(f, a, unit, foodKey)
  if (!p) return ctx.toast(`${unit}을(를) ${f.basisUnit}로 바꿀 수 없어요. 식품에 단위 환산을 넣어 주세요.`)
  const key = target()
  if (!key) return
  const field = 'd' + day, cur = S.items[key][field]?.[slotId] || []
  if (cur.length >= MAX_SLOT_ITEMS) return ctx.toast(`한 끼니에 ${MAX_SLOT_ITEMS}개까지 넣을 수 있어요.`)
  Items.update(key, { [field]: withSlotItems(S.items[key], field, slotId, [...cur, p]) })
}

export function removePlanned(day, slotId, n) {
  const key = target()
  if (!key) return
  const field = 'd' + day, cur = S.items[key][field]?.[slotId] || []
  Items.update(key, { [field]: withSlotItems(S.items[key], field, slotId, cur.filter((_, i) => i !== n)) })
}

/** 한 요일의 식단을 다른 요일들에 복사 */
export function copyDay(from, to) {
  const key = target()
  if (!key) return
  const src = S.items[key]['d' + from]
  const changes = {}
  for (const d of to) if (d !== from) changes['d' + d] = src ? structuredClone(src) : null
  if (Object.keys(changes).length) Items.update(key, changes)
}

/** 지난주(월~일)에 먹은 기록으로 채울 내용. 저장하지 않습니다. */
export function lastWeekDiet() {
  const monday = addDays(S.today, -weekday(S.today) - 7)
  return { monday, ...dietFromWeek(S.days, monday, mySlots().map(s => s.id)) }
}

/** 지난주에 먹은 기록을 내 식단으로. 기록이 있는 요일만 바꿉니다. */
export function fillFromLastWeek() {
  const { days } = lastWeekDiet(), key = Object.keys(days).length && target()
  return !!key && Items.update(key, { ...days, off: null })
}

// ---------- 추천 적용 (6-8) ----------

/**
 * 추천 초안을 내 식단의 그 요일에 넣습니다. 초안에 있는 끼니만 바꾸고 다른 끼니는 그대로입니다.
 * draft: recommendDay 결과의 draft [{ slot, items: [{ food, amount, unit }] }]
 */
export function applyDraft(day, draft) {
  const key = target()
  if (!key) return false
  const field = 'd' + day
  let doc = S.items[key][field] || {}
  for (const m of draft) {
    const list = m.items.map(it => S.items[it.food] && portionOf(S.items[it.food], it.amount, it.unit, it.food)).filter(Boolean)
    doc = withSlotItems({ [field]: doc }, field, m.slot, list) || {}
  }
  Items.update(key, { [field]: Object.keys(doc).length ? doc : null })
  return true
}

/** 내 식단 전체에서 한 식품을 다른 식품으로 바꿉니다. 같은 단백질(단백질원) 또는 같은 열량이 되게 양을 맞춥니다. */
export function replaceInDiet(fromKey, toKey, nutrient) {
  const a = S.items[fromKey], b = S.items[toKey]
  if (!a || !b) return 0
  const key = target()
  if (!key) return 0
  const doc = S.items[key], changes = {}
  let n = 0
  for (let d = 0; d < 7; d++) {
    const day = doc['d' + d]
    if (!day) continue
    const next = {}
    for (const [slot, list] of Object.entries(day)) {
      next[slot] = list.map(e => {
        if (e.src !== fromKey) return e
        const basis = toBasis(a, e.amount, e.unit)
        if (basis === null) return e
        const want = Number(a[nutrient]) / (Number(a.basis) || 1) * basis
        const p = portionFor(b, want / (Number(b[nutrient]) / (Number(b.basis) || 1)))
        n++
        return portionOf(b, p.amount, p.unit, toKey) || e
      })
    }
    changes['d' + d] = next
  }
  if (n) Items.update(key, changes)
  return n
}
