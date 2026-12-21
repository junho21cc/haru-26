// 저장·동기화하는 값의 공통 검사. migrate.js(백업·필드)와 entities.js(엔티티)가 함께 씁니다.

export const BAD_KEYS = ['__proto__', 'constructor', 'prototype']
export const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v)
export const safeKeys = o => Object.keys(o).every(k => !BAD_KEYS.includes(k))

/** JSON 값만, 위험한 키 없이, 깊이 8까지 */
export const isData = (v, depth = 0) => depth <= 8 && (v === null || typeof v === 'string' || typeof v === 'boolean' ||
  (typeof v === 'number' && Number.isFinite(v)) ||
  (Array.isArray(v) && v.every(x => isData(x, depth + 1))) ||
  (isPlainObject(v) && safeKeys(v) && Object.values(v).every(x => isData(x, depth + 1))))
