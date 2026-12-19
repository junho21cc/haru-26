// 저장 형식 변환과 백업 검증.
//
// 이전 형식(haru26-v1): { d0: {...}, d1: {...}, buy0-3: true, plan0: '...', lastBackup: '...' }
//   하루 기록의 키가 "시작일부터 n번째 날"이라 계획이 바뀌면 다른 날짜에 붙습니다.
// 새 형식(스키마 2): { days: { '2027-01-01': {...} }, meta: { buy0-3: true, ... } }
//   하루 기록을 실제 날짜로 저장합니다. 값은 그대로 옮기고 버리지 않습니다.

export const LEGACY_KEY = 'haru26-v1'
export const SCHEMA_VERSION = 2
export const FORMAT = 'haru'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const DAY_KEY = /^d(\d+)$/
const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v)
const BAD_KEYS = ['__proto__', 'constructor', 'prototype']
const safeKeys = o => Object.keys(o).every(k => !BAD_KEYS.includes(k))
const isValue = v => typeof v === 'string' || typeof v === 'boolean'
const isValueMap = v => isPlainObject(v) && safeKeys(v) && Object.values(v).every(isValue)
/** 내 정보·목표·계획처럼 묶음으로 저장하는 값. JSON 값만, 위험한 키 없이, 깊이 8까지 */
const isData = (v, depth = 0) => depth <= 8 && (v === null || typeof v === 'string' || typeof v === 'boolean' ||
  (typeof v === 'number' && Number.isFinite(v)) ||
  (Array.isArray(v) && v.every(x => isData(x, depth + 1))) ||
  (isPlainObject(v) && safeKeys(v) && Object.values(v).every(x => isData(x, depth + 1))))

/** 이전 형식 → 새 형식. 범위 밖 날짜 키는 meta의 legacy:키로 보존합니다. */
export function fromLegacy(records, dates) {
  const days = {}, meta = {}
  for (const [key, value] of Object.entries(records || {})) {
    const m = DAY_KEY.exec(key)
    if (m && +m[1] < dates.length && isPlainObject(value)) {
      if (Object.keys(value).length) days[dates[+m[1]]] = { ...value }
    } else {
      meta[m ? 'legacy:' + key : key] = value
    }
  }
  return { days, meta }
}

/** 새 형식 → 이전 형식. 이전 버전 앱으로 되돌릴 때 씁니다. */
export function toLegacy({ days, meta }, dates) {
  const records = {}
  for (const [key, value] of Object.entries(meta || {})) {
    records[key.startsWith('legacy:') ? key.slice(7) : key] = value
  }
  for (const [date, value] of Object.entries(days || {})) {
    const k = dates.indexOf(date)
    if (k >= 0) records['d' + k] = { ...value }
  }
  return { version: LEGACY_KEY, records }
}

/** 이전 버전 앱이 받아 주던 백업인지. 이전 복원 규칙과 같습니다. */
export function isLegacyBackup(x) {
  if (!isPlainObject(x) || x.version !== LEGACY_KEY || !isPlainObject(x.records) || !safeKeys(x.records)) return false
  return Object.entries(x.records).every(([k, v]) => {
    if (!DAY_KEY.test(k)) return isValue(v)
    return isPlainObject(v) && safeKeys(v) && Object.entries(v).every(([name, s]) =>
      isValue(s) && (typeof s === 'boolean' || ['memo', 'pain'].includes(name) ||
        (name === 'extra' && s === '-1') || /^\d*\.?\d*$/.test(s)))
  })
}

export function isBackup(x) {
  return isPlainObject(x) && x.format === FORMAT && x.schemaVersion === SCHEMA_VERSION &&
    isPlainObject(x.days) && safeKeys(x.days) && Object.entries(x.days).every(([d, v]) => DATE.test(d) && isDay(v)) &&
    isPlainObject(x.meta) && safeKeys(x.meta) && Object.values(x.meta).every(v => isData(v)) &&
    (x.plans === undefined || (Array.isArray(x.plans) && isData(x.plans) && x.plans.every(isPlan)))
}

/** 하루 기록: 글자·참거짓 값. 식사 음식(foods)만 목록 */
const isDay = v => isPlainObject(v) && safeKeys(v) && Object.entries(v).every(([k, x]) => isValue(x) || (k === 'foods' && Array.isArray(x) && x.length <= 200 && isData(x)))

/** 계획 버전의 최소 형식. 자세한 구조는 domain/plan.js */
const isPlan = p => isPlainObject(p) && Number.isInteger(p.v) && DATE.test(p.start) && typeof p.source === 'string' &&
  (p.days === undefined || (Array.isArray(p.days) && p.days.length <= 52 * 7 + 7))

export function toBackup({ days, meta, plans = [] }, exportedAt = new Date().toISOString()) {
  return { format: FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt, days: compact(days), meta: { ...meta }, plans: structuredClone(plans) }
}

/** 백업 파일 내용을 새 형식으로. 알 수 없는 형식이면 오류 */
export function parseBackup(x, dates) {
  if (isBackup(x)) return { days: structuredClone(x.days), meta: structuredClone(x.meta), plans: structuredClone(x.plans || []) }
  if (isLegacyBackup(x)) return { ...fromLegacy(x.records, dates), plans: [] }
  throw new Error('unknown backup format')
}

/** 빈 하루 기록을 뺍니다. */
export const compact = days =>
  Object.fromEntries(Object.entries(days || {}).filter(([, v]) => Object.keys(v).length))

/**
 * 동기화로 주고받는 필드 하나가 올바른지. 서버(server/)도 같은 함수로 검사합니다.
 * kind: day(하루 기록 필드) · meta(meta 키) · plans(field 'list' = 계획 버전 목록). value null은 지움.
 */
export function isField(kind, field, value) {
  if (typeof field !== 'string' || !field || field.length > 64 || BAD_KEYS.includes(field)) return false
  if (value === null) return true
  if (kind === 'day') return isValue(value) || (field === 'foods' && Array.isArray(value) && value.length <= 200 && isData(value))
  if (kind === 'meta') return isData(value)
  if (kind === 'plans') return field === 'list' && Array.isArray(value) && value.length <= 200 && value.every(isPlan)
  return false
}
