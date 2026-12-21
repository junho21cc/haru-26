// 엔티티 문서 (결정 D6, architecture.md 9절).
// 식품·거래·재고처럼 6단계에서 새로 생기는 기록을 한 건씩 `{종류}:{id}` 키의 문서로 저장합니다.
// - 문서는 필드 단위로 동기화합니다(하루 기록과 같은 방식). 동기화 kind는 'item'.
// - id는 기기가 만듭니다(UUID). 같은 사건에서 늘 같은 문서가 나와야 하면 stableId()로 정해진 id를 씁니다.
//   예: 섭취 기록 하나가 재고 배치 하나에서 차감한 변동 → stableId('consume', 섭취 id, 배치 id)
// - 지우기는 deleted: true 표시(tombstone)입니다. 문서를 없애지 않아 다른 기기에도 삭제가 전해지고 이력이 남습니다.
// - 현재 재고·잔액처럼 계산할 수 있는 값은 저장하지 않습니다.
import { BAD_KEYS, isData } from './data.js'

/** 쓸 수 있는 엔티티 종류. 종류별 필드 검사는 그 기능을 만들 때 fields에 더합니다. */
export const TYPES = {
  food: { label: '식품' },
  recipe: { label: '레시피' },
  meal: { label: '저장된 식사' },
  slot: { label: '끼니' },
  diet: { label: '내 식단' },
  account: { label: '계좌' },
  category: { label: '지출 카테고리' },
  store: { label: '구매처' },
  txn: { label: '거래' },
  txnItem: { label: '거래 품목' },
  budget: { label: '예산' },
  recurring: { label: '반복 결제' },
  location: { label: '보관 장소' },
  batch: { label: '재고 배치' },
  move: { label: '재고 변동' },
  shopList: { label: '장보기 목록' },
  shopItem: { label: '장보기 항목' },
}

const ID = /^[a-z0-9][a-z0-9.-]{0,127}$/
const FIELD = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/
/** 필드 값 하나의 최대 크기(JSON 글자 수). 거래 품목 목록처럼 배열을 담는 필드를 위해 넉넉히 둡니다. */
export const MAX_VALUE = 20000

export const newId = () => globalThis.crypto.randomUUID()

/** 여러 id를 이어 정해진 id를 만듭니다. 같은 입력이면 늘 같은 결과 */
export function stableId(...parts) {
  const id = parts.map(p => String(p).toLowerCase()).join('.')
  if (!ID.test(id)) throw new Error('bad stable id: ' + id)
  return id
}

export const itemKey = (type, id) => type + ':' + id

/** 키를 나눕니다. 올바르지 않으면 null */
export function parseKey(key) {
  if (typeof key !== 'string') return null
  const i = key.indexOf(':')
  if (i < 0) return null
  const type = key.slice(0, i), id = key.slice(i + 1)
  return Object.hasOwn(TYPES, type) && ID.test(id) ? { type, id } : null
}

export const isItemKey = key => !!parseKey(key)

/** 엔티티 필드 하나가 올바른지. 서버도 같은 함수로 검사합니다. value null은 필드 지우기 */
export function isItemField(key, field, value) {
  const k = parseKey(key)
  if (!k || typeof field !== 'string' || !FIELD.test(field) || BAD_KEYS.includes(field)) return false
  if (value === null) return true
  if (field === 'deleted') return value === true
  if (!isData(value) || JSON.stringify(value).length > MAX_VALUE) return false
  const check = TYPES[k.type].fields?.[field]
  return check ? check(value) : !TYPES[k.type].fields
}

/** { 키: { 필드: 값 } } 전체가 올바른지(백업 검사) */
export const isItemMap = items => !!items && typeof items === 'object' && !Array.isArray(items) &&
  Object.entries(items).every(([key, fields]) => isItemKey(key) && fields && typeof fields === 'object' && !Array.isArray(fields) &&
    Object.entries(fields).every(([f, v]) => v !== null && isItemField(key, f, v)))

export const isLive = fields => !!fields && fields.deleted !== true

/** 한 종류의 살아 있는 문서 목록. [{ key, id, ...필드 }], 만든 시각(at) 순 */
export function listOf(items, type) {
  const out = []
  for (const [key, fields] of Object.entries(items || {})) {
    const k = parseKey(key)
    if (k?.type === type && isLive(fields)) out.push({ key, id: k.id, ...fields })
  }
  return out.sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')) || a.key.localeCompare(b.key))
}

/**
 * 새 문서의 필드. at(만든 시각)을 붙입니다. 값이 빈 칸('')·undefined인 필드는 넣지 않습니다(미입력).
 */
export function create(type, fields, { id = newId(), at = new Date().toISOString() } = {}) {
  if (!Object.hasOwn(TYPES, type)) throw new Error('unknown type: ' + type)
  const doc = { at }
  for (const [f, v] of Object.entries(fields)) if (v !== '' && v !== undefined) doc[f] = v
  return { key: itemKey(type, id), fields: doc }
}

/** 지우기 표시. 바뀌는 필드만 돌려줍니다. */
export const tombstone = (at = new Date().toISOString()) => ({ deleted: true, deletedAt: at })
