// 엔티티 문서 저장 동작. 화면 코드는 여기 함수만 부르고 저장소·동기화는 몰라도 됩니다.
// 규칙(domain/entities.js): 필드 단위 저장, 지우기는 표시, 계산할 수 있는 값은 저장하지 않음.
import { S } from '../state.js'
import { ctx } from './context.js'
import { create, tombstone, parseKey, isItemField, isLive } from '../domain/entities.js'

function save(key) {
  ctx.store?.putItem(key, S.items[key]).catch(() => {})
}

/** 필드 여러 개를 바꿉니다. 올바르지 않은 값이 있으면 아무것도 바꾸지 않고 false */
export function update(key, changes) {
  if (!parseKey(key)) return false
  for (const [f, v] of Object.entries(changes)) if (!isItemField(key, f, v === '' ? null : v)) return false
  const doc = (S.items[key] ??= {})
  for (const [f, v] of Object.entries(changes)) {
    // 빈 칸은 미입력이라 필드를 지웁니다(0과 구분).
    const value = v === '' || v === undefined ? null : v
    if (value === null) delete doc[f]; else doc[f] = value
    ctx.trackSync('item', key, f, value)
  }
  save(key)
  return true
}

/** 새 문서를 만들고 키를 돌려줍니다. id를 주면(정해진 id) 이미 있을 때 다시 만들지 않습니다. */
export function add(type, fields, opts = {}) {
  const doc = create(type, fields, opts)
  if (opts.id && S.items[doc.key] && isLive(S.items[doc.key])) return doc.key
  return update(doc.key, doc.fields) ? doc.key : null
}

/** 지우기 표시. 문서는 남아 이력과 다른 기기의 삭제 전달에 쓰입니다. */
export const remove = key => (S.items[key] ? update(key, tombstone()) : false)

/** 서버에서 받은 값. 다시 보내지 않습니다. */
export function absorb(key, field, value) {
  const doc = (S.items[key] ??= {})
  if (value === null) delete doc[field]; else doc[field] = value
  save(key)
}
