// 식재료 재고 (doc/inventory.md). 순수 함수만 둡니다. 금액은 원 단위 정수, 수량은 배치의 기준 단위.
//
// 배치 문서(batch): 한 번 산 같은 상품 묶음
//   food 식품 키(선택) · name 이름 · unit 기준 단위('g'|'ml'|'개'|…) · qty 산 수량(구매 변동 +를 겸함)
//   cost 산 금액(선택, 할인·배송비 배분 후) · bought 구매일 · expires 소비기한(선택) · opened 개봉일(선택)
//   location 보관 장소 키 · txn 연결한 거래 키 · line 거래 품목 줄 번호 · minQty 최소 유지 수량(선택)
// 변동 문서(move): 수량을 바꾸는 사건. 고치지 않고 새로 쌓습니다(지우기는 되돌리기 표시).
//   batch 배치 키 · kind 아래 MOVE_KINDS · delta 수량 변화(부호 있음) · date · note
// 현재 수량 = qty + Σ delta, 남은 가치 = 현재 수량 × 단가. 둘 다 저장하지 않고 계산합니다.
import { daysBetween } from './dates.js'
import { toBasis } from './food.js'

/** 먹은 음식을 재고에서 빼는 순서(meta.stockOrder). 이미 뺀 기록은 바꾸지 않습니다. */
export const STOCK_ORDERS = { fefo: '개봉한 것 → 소비기한 빠른 것', fifo: '먼저 산 것' }
export const MOVE_KINDS = { eat: '먹음', discard: '버림', share: '가족·나눔', lost: '분실', return: '반품', count: '재고 맞추기', adjust: '수정' }
/** 줄어드는 종류(입력은 양수, 저장은 음수) */
export const OUT_KINDS = ['eat', 'discard', 'share', 'lost', 'return']
export const SOON_DAYS = 3
const DATE = /^\d{4}-\d{2}-\d{2}$/
const DEFAULT_LOCATIONS = [['fridge', '냉장'], ['freezer', '냉동'], ['pantry', '실온']]

/** 기본 보관 장소 + 사용자 문서 */
export function locations(items = {}) {
  const out = new Map()
  DEFAULT_LOCATIONS.forEach(([id, name], n) => out.set('location:' + id, { key: 'location:' + id, name, sort: n }))
  for (const [key, f] of Object.entries(items)) {
    if (!key.startsWith('location:') || !f) continue
    const base = out.get(key)
    if (f.deleted) { if (base) out.set(key, { ...base, hidden: true }); else out.delete(key); continue }
    out.set(key, { ...(base || { key, sort: 100, custom: true }), ...(f.name ? { name: f.name } : {}), ...(typeof f.sort === 'number' ? { sort: f.sort } : {}), ...(f.hidden ? { hidden: true } : {}) })
  }
  return [...out.values()].sort((a, b) => a.sort - b.sort)
}

const round = v => Math.round(v * 1000) / 1000 || 0 // -0 없이

/** 배치 하나의 상태. moves는 이 배치의 살아 있는 변동 */
export function batchState(b, moves, today) {
  const delta = moves.reduce((s, m) => s + (m.deleted ? 0 : m.delta || 0), 0)
  const left = round(b.qty + delta)
  const unitCost = typeof b.cost === 'number' && b.qty > 0 ? b.cost / b.qty : null
  const days = b.expires ? daysBetween(today, b.expires) : null
  return {
    left, used: round(-delta), unitCost,
    value: unitCost === null ? null : Math.round(Math.max(0, left) * unitCost),
    expired: days !== null && days < 0,
    soon: days !== null && days >= 0 && days <= SOON_DAYS,
    daysLeft: days,
    negative: left < 0,          // 두 기기 동시 차감 등 → "재고 확인 필요"
    low: typeof b.minQty === 'number' && left < b.minQty,
    empty: left <= 0,
  }
}

/**
 * 재고 목록. items는 S.items. 결과 [{ ...배치, key, state, moves }], 다 쓴 배치는 includeEmpty일 때만.
 * 정렬: 소비기한 지남 → 임박 → 소비기한 순 → 없음, 같으면 산 순서
 */
export function stock(items, today, { includeEmpty = false } = {}) {
  const moves = {}
  for (const [key, m] of Object.entries(items)) if (key.startsWith('move:') && m && !m.deleted && m.batch) (moves[m.batch] ??= []).push({ key, ...m })
  const out = []
  for (const [key, b] of Object.entries(items)) {
    if (!key.startsWith('batch:') || !b || b.deleted) continue
    const list = (moves[key] || []).sort((x, y) => (x.date || '').localeCompare(y.date || '') || (x.at || '').localeCompare(y.at || ''))
    const state = batchState(b, list, today)
    if (state.empty && !state.negative && !includeEmpty) continue
    out.push({ key, ...b, state, moves: list })
  }
  return out.sort((a, b) => (a.expires || '9999').localeCompare(b.expires || '9999') || (a.bought || '').localeCompare(b.bought || ''))
}

/** 식품별 합계 { 식품 키 또는 이름: { left, unit, value, batches } }. 단위가 다른 배치는 따로 셉니다. */
export function byFood(list) {
  const out = {}
  for (const b of list) {
    const id = (b.food || b.name) + '|' + b.unit
    const t = (out[id] ??= { food: b.food || null, name: b.name, unit: b.unit, left: 0, value: 0, unknownValue: false, batches: 0 })
    t.left = round(t.left + Math.max(0, b.state.left))
    if (b.state.value === null) t.unknownValue = true; else t.value += b.state.value
    t.batches++
  }
  return out
}

/**
 * 차감 계획. batches는 stock()의 같은 식품·같은 단위 배치. 소비기한 지난 배치는 빼고 expired로 따로 돌려줍니다.
 * mode 'fefo'(기본): 개봉한 것 → 소비기한 빠른 것(없으면 뒤) → 먼저 산 것. 'fifo': 먼저 산 것.
 * first(배치 키)를 주면 그 묶음에서 먼저 빼고, 모자란 만큼만 순서대로 뺍니다. 직접 고른 묶음은 소비기한이 지났어도 뺍니다.
 * 결과 { take: [{ key, qty, unitCost }], short 모자란 양, cost 원가(모르는 배치가 있으면 null), expired: [키] }
 */
export function plan(batches, need, today, mode = 'fefo', first = '') {
  const old = b => b.expires && b.expires < today && b.key !== first
  const expired = batches.filter(b => old(b) && b.state.left > 0).map(b => b.key)
  const usable = batches.filter(b => !old(b) && b.state.left > 0)
  const order = mode === 'fifo'
    ? (a, b) => (a.bought || '').localeCompare(b.bought || '')
    : (a, b) => (b.opened ? 1 : 0) - (a.opened ? 1 : 0) || (a.expires || '9999').localeCompare(b.expires || '9999') || (a.bought || '').localeCompare(b.bought || '')
  const take = []
  let rest = need, cost = 0
  for (const b of [...usable].sort((a, b) => (b.key === first) - (a.key === first) || order(a, b))) {
    if (rest <= 0) break
    const qty = round(Math.min(rest, b.state.left))
    take.push({ key: b.key, qty, unitCost: b.state.unitCost })
    if (cost !== null) cost = b.state.unitCost === null ? null : cost + qty * b.state.unitCost
    rest = round(rest - qty)
  }
  return { take, short: Math.max(0, rest), cost: cost === null ? null : Math.round(cost), expired }
}

/** 재고 맞추기: 실제로 센 양 → 변동 delta */
export const countDelta = (left, actual) => round(actual - left)

/** 배치 입력 검사 */
export function batchProblems(b, locs = locations()) {
  const out = []
  if (!String(b.name || '').trim()) out.push('이름을 입력하세요.')
  if (!(typeof b.qty === 'number' && b.qty > 0 && b.qty <= 1_000_000)) out.push('산 수량은 0보다 크게 입력해 주세요.')
  if (!String(b.unit || '').trim() || String(b.unit).length > 10) out.push('단위를 입력하세요.')
  if (b.cost != null && !(Number.isInteger(b.cost) && b.cost >= 0 && b.cost <= 10_000_000_000)) out.push('금액은 0원 이상 정수로 입력해 주세요.')
  if (!DATE.test(b.bought || '')) out.push('구매일을 확인해 주세요.')
  if (b.expires && !DATE.test(b.expires)) out.push('소비기한을 확인해 주세요.')
  if (b.expires && DATE.test(b.bought || '') && b.expires < b.bought) out.push('소비기한이 구매일보다 빨라요.')
  if (b.opened && !DATE.test(b.opened)) out.push('개봉일을 확인해 주세요.')
  if (b.location && !locs.some(l => l.key === b.location)) out.push('보관 장소를 찾지 못했어요.')
  if (b.minQty != null && !(typeof b.minQty === 'number' && b.minQty >= 0)) out.push('최소 수량을 확인해 주세요.')
  return out
}

/** 변동 입력 검사. amount는 화면에 넣은 양(줄어드는 종류는 양수) */
export function moveProblems(kind, amount, date) {
  const out = []
  if (!MOVE_KINDS[kind]) out.push('종류를 골라 주세요.')
  if (!(typeof amount === 'number' && Number.isFinite(amount))) out.push('양을 입력해 주세요.')
  else if (OUT_KINDS.includes(kind) && !(amount > 0)) out.push('양은 0보다 크게 입력해 주세요.')
  else if (kind === 'count' && amount < 0) out.push('센 양은 0 이상이에요.')
  if (!DATE.test(date || '')) out.push('날짜를 확인해 주세요.')
  return out
}

/** 화면 입력 → 변동 delta. count는 실제 남은 양(left 필요) */
export const deltaOf = (kind, amount, left) => (kind === 'count' ? countDelta(left, amount) : OUT_KINDS.includes(kind) ? -round(amount) : round(amount))

// ---------- 거래 품목 → 배치 ----------

/** 거래 품목으로 만드는 배치 id(정해진 id). 같은 품목을 두 번 재고로 넣지 않습니다. */
export const batchIdFor = (txnKey, line) => `buy.${txnKey.slice(txnKey.indexOf(':') + 1)}.${line}`

/**
 * 재고로 넣을 수 있는 거래 품목: 지출 거래, 식비 카테고리(하위 포함), 아직 배치가 없는 것.
 * 결과 [{ txn 키, line 번호, date, name, amount, cat, store }] 최근 순
 */
export function linkableLines(txns, items, cats, since) {
  const food = new Set(['category:food', ...cats.filter(c => c.parent === 'category:food').map(c => c.key)])
  const out = []
  for (const t of txns) {
    if (t.deleted || t.type !== 'expense' || (t.status && t.status !== 'paid') || t.date < since) continue
    ;(t.lines || []).forEach((l, n) => {
      if (!food.has(l.cat) || items['batch:' + batchIdFor(t.key, n)]) return
      out.push({ txn: t.key, line: n, date: t.date, name: l.name || t.store || '', amount: l.amount, cat: l.cat, store: t.store || '' })
    })
  }
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

// ---------- 먹은 음식 → 재고 차감 (6-5) ----------
// 하루 기록의 음식(entry)에 id와 inv { v 버전, unit 재고 단위, need, take [{ b 배치 키, q 양 }], short, cost, why }를 둡니다.
// 차감 변동의 id는 eat.{기록 id}.{버전}.{배치 id}라 같은 기록을 다시 저장하거나 재시도해도 한 번만 생깁니다.
// 되돌릴 때는 그 변동들에 지움 표시를 하고(원래 배치로 복원), 다시 뺄 때는 버전을 올려 새 id로 만듭니다.

/** 먹은 양을 다른 단위로. 식품의 단위 환산을 거치고, 못 바꾸면 null */
export function amountIn(food, amount, unit, target) {
  const basis = toBasis(food, amount, unit)
  if (basis === null) return null
  if (target === food.basisUnit) return round(basis)
  const per = toBasis(food, 1, target)
  return per ? round(basis / per) : null
}

const idPart = key => key.slice(key.indexOf(':') + 1)
/** 차감 변동 id */
export const eatMoveId = (entryId, v, batchKey) => `eat.${entryId}.${v}.${idPart(batchKey)}`

/**
 * 기록 하나의 차감 계획. food는 식품 문서, list는 stock() 결과, date는 먹은 날, v는 버전.
 * mode는 STOCK_ORDERS 키, pick은 직접 고른 배치 키(inv.pick에 남김).
 * 결과 { inv, moves: [{ id, fields }] }. 그 식품 재고가 없으면 null(차감 안 함).
 */
export function linkEntry(entry, food, list, date, v = 1, { mode = 'fefo', pick = '' } = {}) {
  const mine = list.filter(b => b.food === entry.src && b.state.left > 0)
  if (mode === 'fifo') mine.sort((a, b) => (a.bought || '').localeCompare(b.bought || ''))
  const chosen = mine.some(b => b.key === pick) ? pick : ''
  if (chosen) mine.sort((a, b) => (b.key === chosen) - (a.key === chosen))
  if (!mine.length || !entry.id) return null
  // 먹은 단위로 바꿀 수 있는 재고 단위 중 가장 앞 묶음(고른 묶음, 아니면 소비기한이 빠르거나 먼저 산 것)의 단위
  const usable = mine.map(b => ({ b, need: amountIn(food, entry.amount, entry.unit, b.unit) })).filter(x => x.need !== null)
  if (!usable.length) return { inv: { v, why: 'unit' }, moves: [] }
  const unit = usable[0].b.unit, need = usable[0].need
  const p = plan(mine.filter(b => b.unit === unit), need, date, mode, chosen)
  const inv = { v, unit, need, take: p.take.map(t => ({ b: t.key, q: t.qty })), short: p.short, cost: p.cost }
  if (chosen) inv.pick = chosen
  if (p.expired.length) inv.expired = p.expired.length
  const moves = p.take.map(t => ({ id: eatMoveId(entry.id, v, t.key), fields: { batch: t.key, kind: 'eat', delta: -t.qty, date, note: entry.name.slice(0, 40), entry: entry.id } }))
  return { inv, moves }
}

/**
 * 이 기록이 뺄 수 있는 묶음 [{ key, left 이 기록이 뺀 양을 되돌렸을 때 남는 양, unit, bought, expires, opened, expired }].
 * list는 다 쓴 묶음까지 넣은 stock() 결과(먹은 날 기준). 먹은 단위로 바꿀 수 없는 묶음은 뺍니다.
 */
export function pickable(entry, food, list) {
  const took = Object.fromEntries((entry.inv?.take || []).map(t => [t.b, t.q]))
  return list.filter(b => b.food === entry.src && amountIn(food, entry.amount, entry.unit, b.unit) !== null)
    .map(b => ({ key: b.key, left: round(b.state.left + (took[b.key] || 0)), unit: b.unit, bought: b.bought, expires: b.expires || '', opened: !!b.opened, expired: b.state.expired }))
    .filter(b => b.left > 0)
}

/** 기록의 차감 변동 키들(되돌릴 때) */
export const entryMoveKeys = entry => (entry?.inv?.take || []).map(t => 'move:' + eatMoveId(entry.id, entry.inv.v, t.b))

/** 다른 날로 복사하거나 저장된 식사로 넣을 때: 기록 id와 차감 정보는 새로 만듭니다. */
export const freshEntry = e => { const { id, inv, ...rest } = e; return rest }

/** 하루 섭취 원가 { cost 아는 원가 합, unknown 원가 모르는 차감 수, short 재고 밖 섭취 수, linked 차감한 음식 수 } */
export function intakeCost(entries) {
  const out = { cost: 0, unknown: 0, short: 0, linked: 0 }
  for (const e of entries || []) {
    const inv = e?.inv
    if (!inv || !inv.take) continue
    if (inv.take.length) out.linked++
    if (inv.take.length && inv.cost === null) out.unknown++; else out.cost += inv.cost || 0
    if (inv.short > 0) out.short++
  }
  return out
}
