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
    isPlainObject(x.days) && safeKeys(x.days) && Object.entries(x.days).every(([d, v]) => DATE.test(d) && isValueMap(v)) &&
    isPlainObject(x.meta) && safeKeys(x.meta) && Object.values(x.meta).every(v => isValue(v) || isValueMap(v))
}

export function toBackup({ days, meta }, exportedAt = new Date().toISOString()) {
  return { format: FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt, days: compact(days), meta: { ...meta } }
}

/** 백업 파일 내용을 새 형식으로. 알 수 없는 형식이면 오류 */
export function parseBackup(x, dates) {
  if (isBackup(x)) return { days: structuredClone(x.days), meta: structuredClone(x.meta) }
  if (isLegacyBackup(x)) return fromLegacy(x.records, dates)
  throw new Error('unknown backup format')
}

/** 빈 하루 기록을 뺍니다. */
export const compact = days =>
  Object.fromEntries(Object.entries(days || {}).filter(([, v]) => Object.keys(v).length))
