// 필드 단위 동기화 (architecture.md 7절, api.md 동기화 전송)
// - 작업 ID로 중복을 걸러냅니다.
// - 기록마다 revision, 필드마다 마지막으로 바뀐 revision(field_revs)을 둡니다.
// - 작업의 baseRevision 뒤에 서버에서 바뀐 필드가 다른 값이면 충돌로 돌려주고, 나머지 필드는 적용합니다.
import { isField } from '../../web/src/domain/migrate.js'
import { isItemKey } from '../../web/src/domain/entities.js'

export const MAX_OPS = 100
const KEY = { day: /^\d{4}-\d{2}-\d{2}$/, meta: /^meta$/, plans: /^plans$/, item: { test: isItemKey } }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const equal = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** 작업 하나의 형식 검사. 문제가 있으면 이유 문자열 */
export function invalid(op) {
  if (!op || typeof op !== 'object') return 'format'
  if (!UUID.test(op.operationId || '')) return 'operationId'
  if (!KEY[op.kind] || !KEY[op.kind].test(op.key || '')) return 'key'
  if (!Number.isInteger(op.baseRevision) || op.baseRevision < 0) return 'baseRevision'
  if (!op.changes || typeof op.changes !== 'object' || Array.isArray(op.changes)) return 'changes'
  const fields = Object.keys(op.changes)
  if (!fields.length || fields.length > 300) return 'changes'
  for (const f of fields) if (!isField(op.kind, f, op.changes[f], op.key)) return 'field:' + f
  return null
}

/** 작업 하나를 적용합니다. q는 사용자 트랜잭션 안의 쿼리 함수 */
export async function applyOp(q, userId, op) {
  const bad = invalid(op)
  if (bad) return { operationId: op?.operationId ?? null, status: 'rejected', reason: bad }

  const [done] = await q('SELECT result FROM sync_ops WHERE user_id = $1 AND operation_id = $2', [userId, op.operationId])
  if (done) return { ...done.result, status: 'duplicate' }

  // 빈 행을 먼저 만들어 두면 두 기기가 동시에 새 기록을 보내도 아래 FOR UPDATE가 차례로 잠급니다.
  await q('INSERT INTO records (user_id, kind, key) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [userId, op.kind, op.key])
  const [row] = await q('SELECT fields, field_revs, revision FROM records WHERE user_id = $1 AND kind = $2 AND key = $3 FOR UPDATE', [userId, op.kind, op.key])
  const fields = { ...(row?.fields || {}) }, revs = { ...(row?.field_revs || {}) }
  const revision = Number(row?.revision || 0)

  const conflicts = {}, apply = []
  for (const [f, v] of Object.entries(op.changes)) {
    if (Number(revs[f] || 0) > op.baseRevision && !equal(fields[f], v)) conflicts[f] = fields[f] ?? null
    else if (!equal(fields[f], v)) apply.push(f)
  }

  let next = revision
  if (apply.length) {
    next = revision + 1
    for (const f of apply) {
      if (op.changes[f] === null) delete fields[f]
      else fields[f] = op.changes[f]
      revs[f] = next
    }
    await q(`UPDATE records SET fields = $4, field_revs = $5, revision = $6, seq = nextval('record_seq'), updated_at = now()
      WHERE user_id = $1 AND kind = $2 AND key = $3`, [userId, op.kind, op.key, JSON.stringify(fields), JSON.stringify(revs), next])
  }

  const result = { operationId: op.operationId, kind: op.kind, key: op.key, revision: next,
    status: Object.keys(conflicts).length ? 'conflict' : 'applied', ...(Object.keys(conflicts).length ? { conflicts } : {}) }
  await q('INSERT INTO sync_ops (user_id, operation_id, result) VALUES ($1, $2, $3)', [userId, op.operationId, JSON.stringify(result)])
  return result
}

/** 작업 여러 개. 한 작업이 충돌하거나 거부돼도 다른 작업은 처리합니다. */
export async function push(db, userId, operations) {
  return db.tx(userId, async q => {
    const out = []
    for (const op of operations) out.push(await applyOp(q, userId, op))
    return out
  })
}

/** cursor 뒤에 바뀐 기록. 결과 { records: [{ kind, key, fields, revision }], cursor, more } */
export async function changes(db, userId, cursor = 0, limit = 500) {
  const rows = await db.tx(userId, q => q(`SELECT kind, key, fields, revision, seq FROM records
    WHERE user_id = $1 AND seq > $2 AND revision > 0 ORDER BY seq LIMIT $3`, [userId, cursor, limit + 1]))
  const more = rows.length > limit, list = rows.slice(0, limit)
  return { records: list.map(r => ({ kind: r.kind, key: r.key, fields: r.fields, revision: Number(r.revision) })),
    cursor: list.length ? Number(list.at(-1).seq) : cursor, more }
}
