// 서버 동기화 (architecture.md 7절). 기기 저장이 먼저이고, 서버는 로그인·동의한 뒤에만 씁니다.
//
// 상태 { outbox, base, conflicts, cursor, linked }  (기기 저장소 kv.sync)
// - outbox: 보낼 작업 [{ operationId, kind, key, changes, sent }]. 같은 기록의 아직 안 보낸 작업에 합칩니다.
// - base: { 'day:2027-01-01': { kg: 3 } } 필드마다 서버 값을 마지막으로 확인한 revision.
//         보낼 때 이 값을 baseRevision으로 써서, 그 뒤 다른 기기가 바꾼 필드는 서버가 충돌로 돌려줍니다.
// - conflicts: [{ kind, key, field, local, server, revision }] 사용자가 고를 때까지 둡니다. revision은 server 값을 본 버전.
// 순서: 보내기 → 받기. 받을 때 아직 보내지 않았거나 충돌 중인 필드는 덮지 않습니다.

export const BATCH = 100
const id = k => k.kind + ':' + k.key
const equal = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const uuid = () => crypto.randomUUID()

export const emptyState = () => ({ outbox: [], base: {}, conflicts: [], cursor: 0, linked: false })

/** 로컬 값 하나가 바뀌었을 때 */
export function track(state, kind, key, field, value) {
  let op = state.outbox.find(o => !o.sent && o.kind === kind && o.key === key)
  if (!op) state.outbox.push(op = { operationId: uuid(), kind, key, changes: {} })
  op.changes[field] = value
  // 새로 바꾸면 그 필드의 충돌은 이 기기 값으로 정한 것으로 봅니다.
  state.conflicts = state.conflicts.filter(c => !(c.kind === kind && c.key === key && c.field === field))
}

/** 기기의 모든 값을 보낼 작업으로 만듭니다. 처음 연결하거나 백업을 복원한 뒤에 씁니다. */
export function trackAll(state, { days, meta, plans, items = {} }) {
  for (const [date, values] of Object.entries(days)) for (const [f, v] of Object.entries(values)) track(state, 'day', date, f, v)
  for (const [f, v] of Object.entries(meta)) if (v !== undefined) track(state, 'meta', 'meta', f, v)
  if (plans.length) track(state, 'plans', 'plans', 'list', plans)
  for (const [key, fields] of Object.entries(items)) for (const [f, v] of Object.entries(fields)) track(state, 'item', key, f, v)
}

/** 보낼 작업. 기준 revision이 다른 필드는 나눠서 보냅니다(한 작업에 기준이 하나라서). */
export function outgoing(state) {
  const out = []
  for (const op of state.outbox.filter(o => !o.sent).slice(0, BATCH)) {
    op.sent = true
    const groups = {}
    for (const [f, v] of Object.entries(op.changes)) {
      const b = state.base[id(op)]?.[f] ?? 0
      ;(groups[b] ??= {})[f] = v
    }
    const entries = Object.entries(groups)
    op.parts = entries.map(([b, changes], n) => ({ operationId: n ? uuid() : op.operationId, kind: op.kind, key: op.key, baseRevision: +b, changes }))
    out.push(...op.parts)
    if (out.length >= BATCH) break
  }
  return out
}

/** 보내기 결과를 반영합니다. 결과 { conflicts: 새 충돌 수, retry: 다시 보낼지 } */
export function settle(state, results) {
  const byId = Object.fromEntries(results.map(r => [r.operationId, r]))
  let fresh = 0
  for (const op of state.outbox.filter(o => o.sent && o.parts)) {
    for (const part of op.parts) {
      const r = byId[part.operationId]
      if (!r) continue
      if (r.status === 'rejected') { console.warn('동기화 거부', part.kind, part.key, r.reason); continue }
      const b = (state.base[id(part)] ??= {})
      for (const [f, v] of Object.entries(part.changes)) {
        if (r.conflicts && f in r.conflicts) {
          state.conflicts = state.conflicts.filter(c => !(c.kind === part.kind && c.key === part.key && c.field === f))
          state.conflicts.push({ kind: part.kind, key: part.key, field: f, local: v, server: r.conflicts[f], revision: r.revision })
          fresh++
        } else b[f] = r.revision
      }
    }
    op.done = true
  }
  state.outbox = state.outbox.filter(o => !o.done)
  return { conflicts: fresh }
}

/** 보내다 실패하면 다시 보낼 수 있게 되돌립니다. */
export function unsend(state) {
  for (const op of state.outbox) { delete op.sent; delete op.parts }
}

const pending = (state, kind, key, f) => state.outbox.some(o => o.kind === kind && o.key === key && f in o.changes) ||
  state.conflicts.some(c => c.kind === kind && c.key === key && c.field === f)

/**
 * 받은 기록을 반영할 값으로 바꿉니다. 아직 보내지 않았거나 충돌 중인 필드는 건너뜁니다.
 * local(kind, key, field)는 기기의 현재 값. 결과 [{ kind, key, field, value }] (값이 달라진 것만)
 */
export function absorb(state, records, local) {
  const updates = []
  for (const r of records) {
    const b = (state.base[id(r)] ??= {})
    for (const [f, v] of Object.entries(r.fields)) {
      // 충돌 중인 필드는 서버의 최신 값만 고쳐 둡니다.
      const c = state.conflicts.find(x => x.kind === r.kind && x.key === r.key && x.field === f)
      if (c) { c.server = v; c.revision = r.revision; continue }
      if (pending(state, r.kind, r.key, f)) continue
      b[f] = r.revision
      if (!equal(local(r.kind, r.key, f), v)) updates.push({ kind: r.kind, key: r.key, field: f, value: v })
    }
  }
  return updates
}

/** 충돌을 고릅니다. 'local'이면 이 기기 값을 다시 보내고, 'server'면 서버 값을 돌려줍니다. */
export function resolve(state, conflict, pick) {
  state.conflicts = state.conflicts.filter(c => c !== conflict)
  // 서버 값을 본 버전을 기준으로 삼아, 그 뒤에 또 바뀐 경우에만 다시 충돌하게 합니다.
  ;(state.base[id(conflict)] ??= {})[conflict.field] = conflict.revision
  if (pick === 'local') { track(state, conflict.kind, conflict.key, conflict.field, conflict.local); return null }
  return { kind: conflict.kind, key: conflict.key, field: conflict.field, value: conflict.server }
}

/**
 * 네트워크를 포함한 한 바퀴. api(path, init)는 fetch처럼 Response를 돌려줍니다.
 * 결과 { ok, status, updates, conflicts }  status: 'synced' | 'offline' | 'login' | 'consent' | 'error'
 */
export async function cycle(state, api, local) {
  const updates = []
  let conflicts = 0
  try {
    for (let guard = 0; guard < 50; guard++) {
      const ops = outgoing(state)
      if (!ops.length) break
      const res = await api('/api/v1/sync/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operations: ops }) })
      if (!res.ok) { unsend(state); return { ok: false, status: res.status === 401 ? 'login' : res.status === 403 ? 'consent' : 'error', updates, conflicts } }
      conflicts += settle(state, (await res.json()).results).conflicts
    }
    for (let guard = 0; guard < 200; guard++) {
      const res = await api('/api/v1/sync/changes?cursor=' + state.cursor)
      if (!res.ok) return { ok: false, status: res.status === 401 ? 'login' : 'error', updates, conflicts }
      const page = await res.json()
      updates.push(...absorb(state, page.records, (k, key, f) => {
        const hit = updates.findLast(u => u.kind === k && u.key === key && u.field === f)
        return hit ? hit.value : local(k, key, f)
      }))
      state.cursor = page.cursor
      if (!page.more) break
    }
    state.linked = true
    return { ok: true, status: 'synced', updates, conflicts }
  } catch {
    unsend(state)
    return { ok: false, status: 'offline', updates, conflicts }
  }
}
