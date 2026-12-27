// 끼니와 사용자 식단(6-5b). 화면·저장과 떨어진 규칙만 둡니다.
//
// 끼니(slot): 아침·점심·저녁은 늘 있고(하루 기록 키 meal0~2 그대로), 간식·운동 전·운동 후는 켜야 보입니다.
//   사용자 정의 끼니는 slot:{id} 문서. 기본 끼니도 slot:{id} 문서로 이름·켜기를 덮어씁니다(보관 장소와 같은 방식).
//   하루 기록의 끼니 상태 키: 기본 3개는 meal0~2, 나머지는 meal_{id}. 값은 plan | changed | skip
// 사용자 식단(diet): 요일별·끼니별 음식 목록. diet:{id} 문서 { name, from, off, d0..d6: { 끼니 id: [음식] } }
//   d0 = 월요일 … d6 = 일요일(dates.weekday). 버전: from이 가장 늦으면서 그날 이전인 문서가 그날의 식단입니다.
//   이미 시작한 식단을 고치면 오늘부터 시작하는 새 버전을 만들어, 지난 날의 계획은 그대로 둡니다.
//   실제로 먹은 기록은 "계획대로"를 누를 때 복사한 값이라 식단을 고쳐도 바뀌지 않습니다.
import { weekday, addDays } from './dates.js'

export const BASE_SLOTS = [['meal0', '아침'], ['meal1', '점심'], ['meal2', '저녁']]
export const EXTRA_SLOTS = [['snack', '간식'], ['pre', '운동 전'], ['post', '운동 후']]
export const MAX_SLOT_ITEMS = 30
export const MAX_SLOTS = 10

/** 끼니 목록(켜진 것만, 순서대로). all이면 꺼진 것도 { on:false }로 */
export function slots(items = {}, { all = false } = {}) {
  const out = new Map()
  BASE_SLOTS.forEach(([id, name], n) => out.set(id, { id, name, sort: n * 10, on: true, base: true }))
  EXTRA_SLOTS.forEach(([id, name], n) => out.set(id, { id, name, sort: 31 + n * 10, on: false, preset: true }))
  for (const [key, f] of Object.entries(items)) {
    if (!key.startsWith('slot:') || !f) continue
    const id = key.slice(5), base = out.get(id)
    // 예전 버그로 계획 초안의 칸을 고칠 때 생긴 가짜 끼니(id가 요일 번호 0~6)는 보여 주지 않습니다. 직접 만든 끼니의 id는 이렇게 짧지 않습니다.
    if (/^[0-6]$/.test(id)) continue
    if (f.deleted) { if (base) out.set(id, { ...base, on: base.base }); else out.delete(id); continue }
    const next = { ...(base || { id, sort: 100, custom: true, on: true }) }
    if (f.name) next.name = f.name
    if (typeof f.sort === 'number') next.sort = f.sort
    if (typeof f.on === 'boolean' && !next.base) next.on = f.on
    out.set(id, next)
  }
  const list = [...out.values()].sort((a, b) => a.sort - b.sort)
  return all ? list : list.filter(s => s.on)
}

/** 하루 기록에서 끼니 상태를 담는 키 */
export const stateKey = id => (/^meal[0-2]$/.test(id) ? id : 'meal_' + id)

/** 그날의 끼니 상태. 기본 3개는 이전 앱의 끼니 체크(time06:30 등)도 '계획대로'로 봅니다. */
const LEGACY_TIME = { meal0: 'time06:30', meal1: 'time12:00', meal2: 'time18:00' }
export const slotState = (e = {}, id) => e[stateKey(id)] || (e[LEGACY_TIME[id]] ? 'plan' : '')

/** 끼니 이름 문제(없으면 빈 배열) */
export function slotProblems(name, list) {
  const n = String(name || '').trim()
  const out = []
  if (!n) out.push('끼니 이름을 입력하세요.')
  else if (n.length > 12) out.push('끼니 이름은 12자까지예요.')
  else if (list.some(s => s.on && s.name === n)) out.push('같은 이름의 끼니가 있어요.')
  if (list.filter(s => s.custom).length >= MAX_SLOTS) out.push(`직접 만든 끼니는 ${MAX_SLOTS}개까지예요.`)
  return out
}

// ---------- 사용자 식단 ----------

/** 식단 문서 목록(from 순) */
export function diets(items = {}) {
  return Object.entries(items)
    .filter(([k, f]) => k.startsWith('diet:') && f && !f.deleted && typeof f.from === 'string')
    .map(([key, f]) => ({ key, ...f }))
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.key < b.key ? -1 : 1))
}

/** 그날 쓰는 식단 버전(없거나 그만 쓰기면 null) */
export function dietFor(items, date) {
  const list = diets(items).filter(d => d.from <= date)
  const d = list.at(-1)
  return d && !d.off ? d : null
}

/** 다음에 시작하는 버전(오늘 이후 from) */
export const nextDiet = (items, date) => diets(items).find(d => d.from > date) || null

export const dayField = date => 'd' + weekday(date)

/** 그날 그 끼니의 계획 음식 */
export function planned(diet, date, slotId) {
  const list = diet?.[dayField(date)]?.[slotId]
  return Array.isArray(list) ? list : []
}

/**
 * 날짜 → 그날 계획한 끼니 [{ id, name }]. 실천율의 분모입니다.
 * 내 식단을 쓰는 날은 음식을 정해 둔 끼니만(간식 포함, 두 끼만 정했으면 두 끼), 그 밖의 날은 기본 계획의 아침·점심·저녁.
 * 그날의 식단으로 정하므로 오늘 끼니를 켜거나 꺼도 지난 날의 실천율은 바뀌지 않습니다.
 */
export function plannedSlotsOf(items = {}) {
  const all = slots(items, { all: true }), base = all.filter(s => s.base), list = diets(items)
  return date => {
    const d = list.filter(x => x.from <= date).at(-1)
    return d && !d.off ? all.filter(s => planned(d, date, s.id).length) : base
  }
}

/** 그날 화면에 보일 끼니: 켜 둔 끼니 + 꺼 두었어도 계획이나 기록이 있는 끼니 */
export function daySlots(items, date, e = {}) {
  const diet = dietFor(items, date)
  return slots(items, { all: true }).filter(s => s.on || planned(diet, date, s.id).length || slotState(e, s.id))
}

/**
 * 고칠 때 쓸 버전. 오늘이나 이후에 시작하는 버전이 있으면 그것을 고치고,
 * 이미 시작한(지난날부터 쓰던) 버전이면 오늘부터 시작하는 복사본을 새로 만듭니다.
 * 결과 { key|null, fields(새로 만들 때의 값) }
 */
export function editTarget(items, today) {
  const all = diets(items)
  const own = all.find(d => d.from === today)
  if (own) return { key: own.key, fields: null }
  const cur = dietFor(items, today)
  const fields = { name: cur?.name || '내 식단', from: today }
  for (let n = 0; n < 7; n++) if (cur?.['d' + n]) fields['d' + n] = structuredClone(cur['d' + n])
  return { key: null, fields }
}

/**
 * 한 주(월요일 monday부터 7일)의 먹은 기록 → 요일별 계획 음식.
 * 끼니가 정해진 음식만 씁니다. 기록이 없는 요일은 넣지 않아 지금 식단을 그대로 둡니다.
 * 결과 { days: { d0..d6: { 끼니: [음식] } }, items 넣은 수, noSlot 끼니를 정하지 않아 뺀 수, over 한 끼니 최대 개수를 넘어 뺀 수 }
 */
export function dietFromWeek(records, monday, slotIds) {
  const out = { days: {}, items: 0, noSlot: 0, over: 0 }
  for (let n = 0; n < 7; n++) {
    const list = records[addDays(monday, n)]?.foods
    if (!Array.isArray(list)) continue
    const day = {}
    for (const e of list) {
      if (!slotIds.includes(e.slot)) { out.noSlot++; continue }
      const items = (day[e.slot] ??= [])
      if (items.length >= MAX_SLOT_ITEMS) { out.over++; continue }
      // 그날만의 값(기록 id, 재고 차감, 끼니·계획 표시)은 빼고 음식과 양만 옮깁니다.
      const { id, inv, slot, plan, ...food } = structuredClone(e)
      items.push(food)
      out.items++
    }
    if (Object.keys(day).length) out.days['d' + n] = day
  }
  return out
}

/** 한 끼니의 계획 음식 바꾸기 → 그 요일 필드의 새 값 */
export function withSlotItems(diet, field, slotId, list) {
  const day = { ...(diet?.[field] || {}) }
  if (list.length) day[slotId] = list
  else delete day[slotId]
  return Object.keys(day).length ? day : null
}

/** 계획 음식 합(열량·단백질). 모르는 값은 더하지 않고 개수만 */
export function plannedSum(list) {
  const out = { kcal: 0, protein: 0, missing: 0 }
  for (const f of list) {
    for (const k of ['kcal', 'protein']) {
      if (f[k] === '' || f[k] == null) out.missing++
      else out[k] += Number(f[k]) || 0
    }
  }
  return out
}

/** "계획대로"로 복사한 기록인지(끼니 id) */
export const fromPlanOf = e => (typeof e?.plan === 'string' ? e.plan : null)
