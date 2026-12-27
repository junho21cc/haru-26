// 추천 기록: 무엇을 근거로 무엇을 제안했고 사용자가 어떻게 했는지 남깁니다. (recommendation.md 9절)
// 서버 테이블 대신 동기화되는 meta.recoLog에 둡니다(최근 MAX_LOG개). 목록 전체가 한 값으로 동기화되므로 작게 유지합니다(서버 요청 한도 256KB). 건강 확인 답과 나이 같은 민감한 입력은 남기지 않고 요약만 남깁니다.
//
// 항목: { id, type: 'plan' | 'diet', at, engine, inputs: {요약}, proposal: {요약}, reasons: [문장], warnings: [문장],
//         key: 제안 비교용 짧은 해시, status: 'pending' | 'accepted' | 'edited' | 'rejected' | 'replaced', decidedAt }

export const MAX_LOG = 30
export const STATUS = { pending: '결정 전', accepted: '그대로 적용', edited: '고쳐서 적용', rejected: '거절', replaced: '새 추천으로 바뀜' }
export const TYPES = { plan: '운동 계획', diet: '식단' }

let seq = 0
const newId = at => 'rec-' + at.toString(36) + (seq++).toString(36)
const clip = (list, n = 12) => (list || []).slice(0, n).map(t => String(t).slice(0, 200))

/** 짧은 해시(FNV-1a 32비트). 같은 제안인지 비교만 하므로 충분합니다. */
export function hash(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(36)
}

/** 운동 계획 초안의 비교용 해시. 이름은 빼고 날짜·기간·요일별 종목과 세트만 봅니다. */
export const planKey = d => hash(JSON.stringify([d.start, d.end || +d.weeks, d.level, !!d.progression, d.pattern.map(s => [s.type, s.items.map(i => [i.name, +i.sets || 0, i.reps || '', ...(i.kg || i.kgs || i.rest ? [i.kgs || i.kg || 0, i.rest || 0] : [])]), s.cardio ? [s.cardio.name, +s.cardio.min] : null])]))

/** 운동 계획 추천 → 기록 항목. input은 recommend()의 입력, r은 결과(status 'ok') */
export function planEntry(input, r, at = Date.now()) {
  return {
    id: newId(at), type: 'plan', at: new Date(at).toISOString(), engine: r.version || '',
    inputs: {
      goal: input.goal || '', level: +input.level || 0, weekdays: [...(input.weekdays || [])], minutes: +input.minutes || 0, split: input.split || 'auto',
      env: input.env?.name || '', mode: input.mode || '', gear: (input.available || []).length,
      injuries: (input.injuries || []).length, excluded: (input.excluded || []).length, preferred: [...(input.preferred || [])].slice(0, 20),
      weeks: +input.weeks || 0, start: input.start || '',
    },
    proposal: { name: r.draft.name, start: r.draft.start, weeks: r.draft.weeks, days: r.draft.pattern.map(s => (s.type === 'rest' ? '휴식' : s.title)) },
    reasons: clip(r.reasons), warnings: clip(r.warnings), key: planKey(r.draft), status: 'pending', decidedAt: '',
  }
}

/** 식단 추천 → 기록 항목. day는 요일(0=월). 식품 이름·양만 남기고 알레르기 목록은 개수만 남깁니다. */
export function dietEntry(day, r, at = Date.now()) {
  const u = r.inputsUsed || {}
  return {
    id: newId(at), type: 'diet', at: new Date(at).toISOString(), engine: r.engineVersion || '',
    inputs: { day, kcal: u.target?.kcal || 0, protein: u.target?.protein || 0, budget: u.budget || 0, foods: u.foods || 0, allergies: (u.limits?.allergies || []).length, diet: u.limits?.diet || 'none' },
    proposal: { day, meals: (r.draft || []).map(m => ({ name: m.name, items: m.items.map(i => `${i.name} ${i.amount}${i.unit}`) })), totals: r.totals || null },
    reasons: clip(r.reasons), warnings: clip(r.warnings), key: hash(JSON.stringify((r.draft || []).map(m => [m.slot, m.items.map(i => [i.food, i.amount, i.unit])]))), status: 'pending', decidedAt: '',
  }
}

/** 기록에 더합니다. 같은 종류의 결정 전 추천은 'replaced'로 닫고, 오래된 것부터 MAX_LOG개만 남깁니다. */
export function addEntry(log, entry) {
  const list = (log || []).map(e => (e.type === entry.type && e.status === 'pending' ? { ...e, status: 'replaced', decidedAt: entry.at } : e))
  return [...list, entry].slice(-MAX_LOG)
}

/** 결정. 결정 전 항목만 바꿉니다. 없거나 이미 정했으면 그대로 돌려줍니다. */
export function decide(log, id, status, at = Date.now()) {
  if (!id || !STATUS[status] || status === 'pending') return log || []
  return (log || []).map(e => (e.id === id && e.status === 'pending' ? { ...e, status, decidedAt: new Date(at).toISOString() } : e))
}

/** 확정한 초안이 추천 그대로인지(accepted) 고쳤는지(edited) */
export const planDecision = (entry, draft) => (entry && planKey(draft) === entry.key ? 'accepted' : 'edited')

/** 종류별 결정 수. { accepted, edited, rejected, replaced, pending } */
export function tally(log, type) {
  const out = { accepted: 0, edited: 0, rejected: 0, replaced: 0, pending: 0 }
  for (const e of log || []) if (!type || e.type === type) out[e.status] = (out[e.status] || 0) + 1
  return out
}
