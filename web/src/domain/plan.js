// 운동 계획과 버전. 설계는 doc/database.md 4절(계획 이력 규칙)에 있습니다.
//
// 버전 = { v, at, start, source, name, days }
//   start부터 그 버전이 적용됩니다. 날짜 d의 계획은 start ≤ d인 가장 새 버전에서 찾습니다.
//   새 버전은 오늘 이후에만 시작하므로 지난 날짜의 목표는 바뀌지 않습니다.
// 하루 = { type: 'strength' | 'cardio' | 'rest', title, items: [{ name, sets, reps, kg? | kgs?, rest? }], cardio: { name, min } | null, legacy? }
//   kg 계획 무게(모든 세트), kgs 세트마다 다른 계획 무게 [1세트, 2세트, …](둘 중 하나만), rest 세트 사이 휴식(초). 정하지 않으면 키가 없습니다. 종목을 바꾸면 무게는 다른 종목의 값이라 뺍니다.
//   legacy는 기존 26주 계획의 날짜 위치로, 그날의 안내문을 그대로 보여 주는 데 씁니다.
// 버전의 env는 추천할 때의 운동 환경 사본입니다. 프로필을 고치거나 지워도 그대로 남습니다.
// 오늘만 바꾼 종목은 계획이 아니라 그날 기록의 swap{j}(종목 순서 j의 새 이름)에 둡니다. effective()가 합쳐 보여 줍니다.
import { P } from '../data/plan-2027.js'
import { addDays, daysBetween, weekday, WEEKDAYS } from './dates.js'
import { byName } from './exercises.js'

export const LEGACY = 'legacy-2027'
export const MAX_WEEKS = 52
export const legacyDates = P.days.map(r => r[0])

const TYPES = { '휴식': 'rest', '유산소': 'cardio' }

function legacyDay(j) {
  const r = P.days[j]
  const items = P.ex.filter(e => e[0] === r[0]).map(([, name, sets, reps]) => ({ name, sets: +sets, reps }))
  return { type: TYPES[r[3]] || 'strength', title: r[3], items, cardio: +r[8] ? { name: r[7], min: +r[8] } : null, legacy: j }
}

let legacyCache
export const legacyVersion = () => ({ v: 1, at: '2026-12-13', start: legacyDates[0], source: LEGACY, name: '2027 26주 계획' })

/** 버전의 하루 목록. 기존 계획은 저장하지 않고 원본에서 만듭니다. */
export function daysOf(version) {
  if (version.source === LEGACY && !version.days) return (legacyCache ??= P.days.map((_, j) => legacyDay(j)))
  return version.days
}

/** 저장된 버전이 없으면 기존 26주 계획 하나로 시작합니다. */
export const versionsOf = stored => (stored && stored.length ? stored : [legacyVersion()])

/** 날짜의 계획. 계획이 없는 날이면 null */
export function resolve(versions, date) {
  for (let k = versions.length - 1; k >= 0; k--) {
    const v = versions[k]
    if (v.start > date) continue
    const day = daysOf(v)[daysBetween(v.start, date)]
    return day ? { day, version: v } : null
  }
  return null
}

/** 앱의 날짜 축: 첫 계획의 시작부터 계획이 있는 마지막 날까지 */
export function timeline(versions) {
  const first = versions.reduce((a, v) => (v.start < a ? v.start : a), versions[0].start)
  let last = first
  for (const v of versions) {
    const end = addDays(v.start, daysOf(v).length - 1)
    if (end > last) last = end
  }
  while (last > first && !resolve(versions, last)) last = addDays(last, -1)
  const out = []
  for (let d = first; d <= last; d = addDays(d, 1)) out.push(d)
  return out
}

// ---------- 화면용 변환 ----------

const DEFAULT_TEXT = {
  rest: ['편안하게 쉬어 가요', '가벼운 산책이나 스트레칭은 괜찮아요.'],
  cardio: ['가볍게 5~10분', '대화할 수 있는 속도로 시작하고 끝 5분은 천천히.'],
  strength: ['가볍게 5~10분', '앞으로 2~3회 더 할 수 있는 강도. 세트 사이 90~180초.'],
}

/**
 * 기존 화면이 읽는 하루 행([날짜, 요일, 주차, 제목, 준비, 종목, 세트, 유산소, 유산소 분, 정리, 강도, 식사, 증량, 시간, 준비 안내, 예상 시간]).
 * 기존 계획에서 바뀌지 않은 날은 원래 안내문을 씁니다.
 */
export function row(day, date, index) {
  if (!day) return [date, WEEKDAYS[weekday(date)], String(Math.floor(index / 7) + 1), '휴식', '—', '—', '—', '—', '0', '계획이 없는 날이에요', '', '평소 식사 유지.', '', '—', '', '—']
  if (day.legacy !== undefined) {
    const r = [...P.days[day.legacy]]
    const same = r[0] === date && r[3] === day.title && sameItems(legacyDay(day.legacy).items, day.items)
    if (same) return r
    r[0] = date; r[1] = WEEKDAYS[weekday(date)]; r[2] = String(Math.floor(index / 7) + 1)
    return fill(r, day)
  }
  const [warm, intensity] = DEFAULT_TEXT[day.type]
  const r = [date, WEEKDAYS[weekday(date)], String(Math.floor(index / 7) + 1), '', warm, '', '', '', '', '천천히 5분 정리', intensity, '운동 전 소화 편한 식사, 다음 끼니에 단백질과 밥.', '목표 반복 상한을 2회 연속 채우고 통증이 없으면 최소 단위로 증량.', '계획한 시간', '오늘 종목의 준비 연습을 가볍게 한 뒤 시작.', '']
  return fill(r, day)
}

function fill(r, day) {
  r[3] = day.type === 'rest' ? '휴식' : day.title
  r[5] = day.items.length ? day.items.map(i => i.name).join(' → ') : '—'
  r[6] = day.items.length ? day.items.map(i => i.sets).join(' / ') + '세트' : '—'
  r[7] = day.cardio ? day.cardio.name : '—'
  r[8] = String(day.cardio ? day.cardio.min : 0)
  r[15] = day.type === 'rest' ? '—' : `약 ${estimate(day)}분`
  return r
}

const sameItems = (a, b) => a.length === b.length && a.every((x, k) => x.name === b[k].name && x.sets === b[k].sets && x.reps === b[k].reps)

/** 화면의 운동 배정표 형식 [날짜, 이름, 세트, 반복] */
export const exRows = (day, date) => (day ? day.items.map(i => [date, i.name, String(i.sets), i.reps]) : [])

// ---------- 시간과 세트 ----------

export const KG_RANGE = [0.5, 500], REST_RANGE = [10, 600]
const within = (v, [a, b]) => typeof v === 'number' && v >= a && v <= b
const validKg = v => within(v, KG_RANGE), validRest = v => within(v, REST_RANGE) && Number.isInteger(v)
/** 세트마다의 계획 무게 [kg × 세트 수]. 적은 무게가 세트보다 적으면 마지막 무게를 이어 씁니다. 정하지 않았으면 빈 목록 */
export function weightsOf(i) {
  const list = i?.kgs?.length ? i.kgs : i?.kg ? [i.kg] : []
  return list.length ? Array.from({ length: Math.max(1, +i.sets || 1) }, (_, k) => list[Math.min(k, list.length - 1)]) : []
}
const weightText = i => { const w = weightsOf(i); return w.length ? (new Set(w).size > 1 ? w.join('·') : w[0]) + 'kg' : '' }

/** 무게 칸의 글자 → { kg } 하나 또는 { kgs } 세트별(쉼표·빗금·빈칸으로 나눔). 숫자가 아닌 것이 섞이면 적은 그대로 kg에 두어 checkDraft가 알립니다. */
export function parseWeights(text) {
  const parts = String(text ?? '').split(/[\s,/·]+/).filter(Boolean)
  if (!parts.length) return {}
  const list = parts.map(Number)
  if (list.some(n => !Number.isFinite(n))) return { kg: String(text).trim() }
  return list.length > 1 ? { kgs: list } : { kg: list[0] }
}
export const weightInput = i => (i?.kgs ? i.kgs.join(', ') : String(i?.kg ?? ''))

/** 날짜별 계획에 넣을 무게. 그날 세트 수만큼만 남기고, 모두 같으면 하나로 적습니다. */
function planWeights(i, sets) {
  if (!i.kgs) return validKg(i.kg) ? { kg: i.kg } : {}
  if (!i.kgs.length || !i.kgs.every(validKg)) return {}
  const w = weightsOf({ kgs: i.kgs, sets })
  return new Set(w).size > 1 ? { kgs: w } : { kg: w[0] }
}

/** 계획 무게와 휴식 안내 [' 40kg', ' 휴식 120초']처럼 정한 것만 */
export const itemExtra = i => [weightText(i), i?.rest ? `휴식 ${i.rest}초` : ''].filter(Boolean)
/** 다른 종목으로 바꾼 칸. 무게는 종목마다 달라서 뺍니다. */
const renamed = ({ kg, kgs, ...it }, name) => ({ ...it, name, reps: byName(name)?.reps || it.reps })

/** 예상 시간(분): 준비 8 + Σ세트 × (반복 10회 × 4초 + 휴식(정하지 않으면 120초)) + 종목 전환 2 + 유산소 + 정리 5 */
export function estimate(day) {
  if (day.type === 'rest') return 0
  const sec = day.items.reduce((n, i) => n + i.sets * (40 + (validRest(i.rest) ? i.rest : 120)), 0)
  return Math.round(8 + sec / 60 + Math.max(0, day.items.length - 1) * 2 + (day.cardio?.min || 0) + 5)
}

/** 주차별 세트 수 (recommendation.md 4절). 주요 종목만 6주부터 3세트 */
export function setsFor(week, level, main = true) {
  if (level >= 2) return week === 0 ? 2 : week < 5 ? (main ? 3 : 2) : 3
  return week === 0 ? 1 : week < 5 ? 2 : main ? 3 : 2
}

// ---------- 초안 → 날짜별 계획 ----------

/**
 * 초안 = { name, start, weeks, end?, level, progression, pattern: [월~일 7칸] }
 * end(종료일)를 직접 정하면 weeks 대신 그날까지 만듭니다.
 * 칸 = { type, title, items: [{ name, sets?, reps, kg? | kgs?, rest? }], cardio: { name, min, max? } | null, maxSets? }
 * progression이면 세트는 주차표를 따르고, 유산소는 주마다 step분(최대 10%)씩 늘립니다. 아니면 칸의 값을 그대로 씁니다.
 */
export function expand(draft) {
  const days = []
  for (let k = 0; k < draftLength(draft); k++) {
    const date = addDays(draft.start, k), week = Math.floor(k / 7)
    const slot = draft.pattern[weekday(date)]
    if (!slot || slot.type === 'rest') { days.push({ type: 'rest', title: '휴식', items: [], cardio: null }); continue }
    const items = slot.items.map(i => {
      const sets = draft.progression ? Math.min(slot.maxSets || 3, setsFor(week, draft.level, !byName(i.name)?.small)) : Math.max(1, +i.sets || 1)
      return { name: i.name, reps: i.reps || byName(i.name)?.reps || '8~12회', sets, ...planWeights(i, sets), ...(validRest(i.rest) ? { rest: i.rest } : {}) }
    })
    let cardio = null
    if (slot.cardio) {
      const c = slot.cardio, grow = draft.progression ? growCardio(c.min, week, c.max) : c.min
      cardio = { name: c.name, min: grow }
    }
    days.push({ type: slot.type, title: slot.title, items, cardio })
  }
  return days
}

/** 유산소 시간: 주마다 최대 10%, 짧으면 주당 최대 10분까지, max를 넘지 않음 */
export function growCardio(min, week, max = Infinity) {
  let m = min
  for (let w = 0; w < week; w++) m = Math.min(max, m + Math.min(10, Math.max(1, Math.floor(m * 0.1))))
  return m
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
/** 초안의 날 수. 종료일이 있으면 그날까지, 없으면 주 × 7 */
export const draftLength = d => (d.end ? daysBetween(d.start, d.end) + 1 : d.weeks * 7)
/** 화면에 보여 줄 종료일. 시작일이나 기간이 잘못됐으면 빈 문자열 */
export const draftEnd = d => d.end || (DATE.test(d.start || '') && Number.isInteger(d.weeks) && d.weeks >= 1 && d.weeks <= MAX_WEEKS ? addDays(d.start, d.weeks * 7 - 1) : '')

/** 기간(주)과 종료일을 서로 맞춥니다. 마지막에 고친 쪽을 따르고, 시작일을 옮기면 직접 정한 종료일은 그대로 둡니다. */
export function syncEnd(d, changed) {
  if (changed === 'weeks' || !d.end) { const { end, ...rest } = d; return rest }
  const n = DATE.test(d.start || '') ? draftLength(d) : 0
  return n >= 1 && n <= MAX_WEEKS * 7 ? { ...d, weeks: Math.ceil(n / 7) } : d
}

export function checkDraft(draft, today, records = {}) {
  const errors = []
  if (draft.start === today && hasWorkoutRecord(records[today])) errors.push('오늘 운동을 이미 기록해서 새 계획은 내일부터 시작할 수 있어요.')
  if (draft.end) {
    const n = DATE.test(draft.end) && DATE.test(draft.start || '') ? draftLength(draft) : 0
    if (!(n >= 1 && n <= MAX_WEEKS * 7)) errors.push('종료일은 시작일부터 52주 안에서 골라 주세요.')
  } else if (!Number.isInteger(+draft.weeks) || draft.weeks < 1 || draft.weeks > MAX_WEEKS) errors.push('기간은 1~52주로 정해 주세요.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.start || '') || draft.start < today) errors.push('시작일은 오늘 이후로 정해 주세요.')
  const items = (draft.pattern || []).flatMap(s => (s && s.type !== 'rest' ? s.items : []))
  if (items.some(i => (i.kg !== undefined && !validKg(i.kg)) || i.kgs?.some(w => !validKg(w)))) errors.push('무게는 0.5~500kg으로 적거나 비워 주세요. 세트마다 다르면 20, 25, 30처럼 쉼표로 나눠요.')
  const most = i => (draft.progression ? 3 : Math.max(1, +i.sets || 1))
  for (const i of items) if (i.kgs?.length > most(i)) errors.push(`${i.name}: 세트별 무게가 ${i.kgs.length}개인데 세트는 ${draft.progression ? '최대 ' : ''}${most(i)}개예요. 개수를 맞춰 주세요.`)
  if (items.some(i => i.rest !== undefined && !validRest(i.rest))) errors.push('휴식은 10~600초로 적거나 비워 주세요.')
  if (!draft.pattern?.some(s => s && s.type !== 'rest')) errors.push('운동하는 요일을 하루 이상 정해 주세요.')
  if (!draft.pattern?.some(s => !s || s.type === 'rest')) errors.push('주 1일 이상 쉬는 날을 두세요.')
  return errors
}

// ---------- 바꾸기 ----------

/** 기록한 운동이 있는 날은 계획을 바꾸면 기록과 종목 순서가 어긋나므로 잠급니다. */
export const hasWorkoutRecord = entry => Object.entries(entry || {}).some(([k, v]) => /^(w|r)\d|^set\d|^extra/.test(k) && v !== '' && v !== false)

export const editable = (date, today, records) => date >= today && !hasWorkoutRecord(records[date])

/**
 * 바꾸기 목록을 적용한 새 버전. 바뀐 첫날부터 시작합니다.
 * 바꾸기 = { op: 'rest', date } | { op: 'swap', date, other } | { op: 'replace', date, index, name }
 *        | { op: 'replaceAll', date, from, name, until? }  그날부터(until이 있으면 그날까지) 계획에 있는 from 종목을 모두 name으로.
 *          until 뒤의 날은 원래 계획 그대로라, 기간이 끝나면 원래 종목으로 돌아옵니다.
 * scope 'after'면 rest·replace를 그날 이후 같은 요일 전체에 적용합니다. 기록한 날과 지난 날은 건너뜁니다.
 */
export function applyEdits(versions, edits, { today, records, at = today }) {
  const dates = timeline(versions)
  const map = new Map(dates.map(d => [d, clone(resolve(versions, d)?.day)]))
  const touched = new Set()
  const lock = d => { if (!editable(d, today, records)) throw new Error('locked:' + d) }
  for (const e of edits) {
    const targets = e.op === 'replaceAll' ? dates.filter(d => d >= e.date && (!e.until || d <= e.until) && editable(d, today, records))
      : e.op !== 'swap' && e.scope === 'after'
        ? dates.filter(d => d >= e.date && weekday(d) === weekday(e.date) && editable(d, today, records)) : [e.date]
    if (e.op === 'swap') { lock(e.date); lock(e.other) } else if (e.scope !== 'after' && e.op !== 'replaceAll') lock(e.date)
    for (const d of targets) {
      const day = map.get(d)
      if (!day && e.op !== 'swap') continue
      if (e.op === 'rest') map.set(d, { ...day, type: 'rest', title: '휴식', items: [], cardio: null })
      if (e.op === 'replace') {
        if (!day.items[e.index]) continue
        day.items[e.index] = renamed(day.items[e.index], e.name)
      }
      if (e.op === 'replaceAll') {
        // 이미 그 종목이 있는 날은 같은 종목이 두 번 들어가지 않게 그대로 둡니다.
        if (day.items.some(it => it.name === e.name)) continue
        let hit = false
        day.items.forEach((it, j) => { if (it.name === e.from) { day.items[j] = renamed(it, e.name); hit = true } })
        if (!hit) continue
      }
      if (e.op === 'swap') { const a = map.get(e.date); map.set(e.date, map.get(e.other)); map.set(e.other, a); touched.add(e.other) }
      touched.add(d)
    }
  }
  if (!touched.size) return null
  const start = [...touched].sort()[0]
  const days = dates.filter(d => d >= start).map(d => map.get(d) || { type: 'rest', title: '휴식', items: [], cardio: null })
  const base = resolve(versions, start)?.version
  return { v: nextV(versions), at, start, source: 'edit', name: base?.name || '내 계획', days, ...(base?.env ? { env: base.env } : {}) }
}

/**
 * 마지막 버전을 되돌린 새 버전(맞춤 제안으로 바꾼 계획 되돌리기). 바뀐 날은 그 전 버전의 계획으로 돌아가고,
 * 지난 날과 운동을 기록한 날은 지금 그대로 둡니다. 마지막 버전이 source가 아니거나 되돌릴 날이 없으면 null.
 */
export function revertLast(versions, { today, records, at = today, source = 'coach' }) {
  const last = versions.at(-1)
  if (versions.length < 2 || last.source !== source) return null
  const prev = versions.slice(0, -1)
  const from = last.start > today ? last.start : today
  const dates = timeline(versions).filter(d => d >= from)
  if (!dates.length) return null
  const days = dates.map(d => clone((editable(d, today, records) ? resolve(prev, d) : resolve(versions, d))?.day) || { type: 'rest', title: '휴식', items: [], cardio: null })
  const base = resolve(prev, dates[0])?.version
  return { v: nextV(versions), at, start: dates[0], source: 'revert', name: base?.name || last.name, days, ...(base?.env ? { env: base.env } : {}) }
}

/** 새 계획을 시작일부터 적용하는 버전 */
export const planVersion = (versions, draft, at, source) =>
  ({ v: nextV(versions), at, start: draft.start, source, name: draft.name || '내 계획', days: expand(draft), ...(draft.env ? { env: draft.env } : {}), ...(draft.recoId ? { reco: draft.recoId } : {}) })

// ---------- 시작일 옮기기 ----------

/** 시작일을 오늘에서 이만큼(일)까지 앞뒤로 정할 수 있습니다. */
export const MOVE_RANGE = 365
const MAX_DAYS = MAX_WEEKS * 7 + 7 // 저장·백업이 받는 한 버전의 날 수(migrate.js isPlan)
const PAUSE = () => ({ type: 'rest', title: '휴식', items: [], cardio: null, pause: true })
const filled = e => Object.values(e || {}).some(v => v !== '' && v !== false && v != null && !(Array.isArray(v) && !v.length))
const worked = e => hasWorkoutRecord(e) || Object.entries(e || {}).some(([k, v]) => /^(status|min|cardio)$|^(c|swap|sets)\d/.test(k) && v !== '' && v !== false)

/** 오늘 이후 계획이 시작하거나 이어지는 날. 미뤄 둔 쉬는 날(pause)은 건너뜁니다. 없으면 '' */
export function planStart(versions, today) {
  const next = timeline(versions).find(d => d >= today && !resolve(versions, d)?.day?.pause)
  return next && resolve(versions, next)?.day ? next : ''
}

/**
 * 계획의 시작일을 start로 옮깁니다. 저장하지 않고 결과만 돌려줍니다.
 * - 운동 기록이 없고 다른 기록도 새 기간 안에 있으면 계획 전체를 옮깁니다(mode 'all', 버전 하나로 합침).
 * - 기록이 있으면 지난 날은 그대로 두고, 남은 계획을 start부터 이어 갑니다(mode 'rest'). 그사이는 쉬는 날입니다.
 * 결과 { mode, plans(새 버전 목록), start, end, week(첫 7일 [{ date, title }]) } 또는 { error }
 */
export function movePlan(versions, start, { today, records = {}, at = today }) {
  if (!DATE.test(start || '') || Number.isNaN(Date.parse(start)) || addDays(start, 0) !== start) return { error: '시작일을 골라 주세요.' }
  if (Math.abs(daysBetween(today, start)) > MOVE_RANGE) return { error: '시작일은 오늘에서 1년 안으로 골라 주세요.' }
  if (start === planStart(versions, today)) return { error: '지금 시작일과 같아요.' }
  const dates = timeline(versions), dayAt = d => clone(resolve(versions, d)?.day) || { type: 'rest', title: '휴식', items: [], cardio: null }
  const last = versions.at(-1), name = last.source === LEGACY ? '26주 기본 계획' : last.name
  const version = (from, days) => ({ v: nextV(versions), at, start: from, source: 'move', name, days, ...(last.env ? { env: last.env } : {}) })
  const trim = list => { const k = list.findIndex(d => !d.pause); return k < 0 ? [] : list.slice(k) }
  const done = (mode, plans, body) => ({ mode, plans, start, end: addDays(start, body.length - 1), week: body.slice(0, 7).map((d, k) => ({ date: addDays(start, k), title: d.type === 'rest' ? '' : d.title })) })

  const used = Object.keys(records).filter(d => filled(records[d])), body = trim(dates.map(dayAt))
  const end = addDays(start, body.length - 1)
  if (body.length && body.length <= MAX_DAYS && !used.some(d => worked(records[d]) || d < start || d > end)) return done('all', [version(start, body)], body)

  if (start < today) return { error: '이미 기록한 날이 있어 지난 날로는 옮길 수 없어요. 오늘이나 그 뒤로 골라 주세요.' }
  const open = worked(records[today]) ? addDays(today, 1) : today
  if (start < open) return { error: '오늘 운동을 이미 기록해서 내일부터 옮길 수 있어요.' }
  const left = trim(dates.filter(d => d >= open).map(dayAt)), gap = daysBetween(open, start)
  if (!left.length) return { error: '남은 계획이 없어요. 새 계획을 만들어 주세요.' }
  if (gap + left.length > MAX_DAYS) return { error: '옮기면 계획이 너무 길어져요. 더 이른 날로 골라 주세요.' }
  return done('rest', [...versions, version(open, [...Array.from({ length: gap }, PAUSE), ...left])], left)
}

// ---------- 정한 날까지 바꾸기 ----------

/** 대체 운동 "정한 날까지"의 가장 긴 기간(일). 그보다 길면 "앞으로도"를 쓰도록 안내합니다. */
export const MAX_UNTIL_DAYS = 84

/** 정한 날 검사. 오늘~84일 뒤만 됩니다. 문제가 없으면 빈 문자열 */
export function checkUntil(until, today, max = MAX_UNTIL_DAYS) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until || '')) return '언제까지 바꿀지 날짜를 골라 주세요.'
  if (until < today) return '오늘이나 그 뒤 날짜를 골라 주세요.'
  if (daysBetween(today, until) > max) return `정한 날까지는 ${max / 7}주 안에서 골라 주세요. 더 길면 "앞으로도"를 쓰세요.`
  return ''
}

// ---------- 오늘만 바꾸기 ----------

/** 종목 j에 세트 값이나 완료가 기록됐는지. 기록이 있으면 그 종목은 바꾸지 않습니다. */
export const itemHasRecord = (entry, j) => Object.entries(entry || {}).some(([k, v]) => new RegExp(`^(w|r|c)${j}\\d+$`).test(k) && v !== '' && v !== false)

/**
 * 그날 기록의 swap{j}(오늘만 바꾼 종목)와 sets{j}(시간이 없어 오늘만 줄인 세트 수)를 반영한 하루.
 * 바뀐 종목에는 원래 이름(orig), 줄인 세트에는 원래 세트 수(fullSets)를 남깁니다.
 */
export function effective(day, entry) {
  if (!day || !entry || !day.items.some((_, j) => entry['swap' + j] || entry['sets' + j])) return day
  return { ...day, items: day.items.map((it, j) => {
    const to = entry['swap' + j], n = Math.floor(Number(entry['sets' + j]))
    let out = to && to !== it.name ? { ...renamed(it, to), orig: it.name } : it
    if (n >= 1 && n < it.sets) out = { ...out, sets: n, fullSets: it.sets }
    return out
  }) }
}

const nextV = versions => Math.max(...versions.map(v => v.v)) + 1
const clone = x => (x ? JSON.parse(JSON.stringify(x)) : x)

const summary = day => !day ? '계획 없음' : day.type === 'rest' ? '휴식'
  : [day.title, day.items.length ? day.items.map(i => [`${i.name} ${i.sets}세트`, ...itemExtra(i)].join(' ')).join(', ') : '', day.cardio ? `${day.cardio.name} ${day.cardio.min}분` : ''].filter(Boolean).join(' · ')

/** 새 버전을 더하면 바뀌는 날짜와 전후 내용 */
export function diff(versions, next) {
  const after = [...versions, next], out = []
  const dates = new Set([...timeline(versions), ...timeline(after)])
  for (const d of [...dates].sort()) {
    if (d < next.start) continue
    const a = summary(resolve(versions, d)?.day), b = summary(resolve(after, d)?.day)
    if (a !== b) out.push({ date: d, before: a, after: b })
  }
  return out
}
