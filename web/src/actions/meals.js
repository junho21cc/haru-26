// 끼니 설정·끼니 상태·사용자 식단 편집. 규칙은 domain/meals.js
import { S, dates } from '../state.js'
import { ctx } from './context.js'
import * as Items from './items.js'
import * as FA from './food.js'
import { portionOf } from '../domain/food.js'
import { slots, stateKey, slotState, slotProblems, dietFor, editTarget, withSlotItems, planned, MAX_SLOT_ITEMS } from '../domain/meals.js'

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
