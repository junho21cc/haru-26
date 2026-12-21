// 공공 식품영양성분 DB(식약처, data.go.kr 15127578) 대리 검색과 캐시 (doc/food-database.md §5)
// - 서비스 키는 서버 환경 변수 MFDS_API_KEY에만 있습니다. 브라우저에는 보내지 않습니다.
// - 공공 API에는 검색어만 보냅니다. 사용자 ID·신체 정보·식단 기록은 보내지 않습니다.
// - 같은 검색은 30일 동안 캐시(food_cache)에서 답합니다. 호출 한도(개발 계정 하루 10,000건) 보호 장치이기도 합니다.
// - 시간 초과 3초. 실패하면 오래된 캐시라도 있으면 그것을, 없으면 오류를 돌려줍니다(화면은 내 식품 검색을 계속 씀).

export const MFDS_URL = 'https://apis.data.go.kr/1471000/FoodNtrCpntDbInfo03/getFoodNtrCpntDbInq03'
export const CACHE_DAYS = 30
export const TIMEOUT_MS = 3000
export const MAX_RESULTS = 30

/**
 * 응답 칸 → 영양소. **실제 응답으로 확인하기 전입니다(MAP_VERIFIED=false).**
 * 공개 문서에서 AMT_NUM 번호별 영양소를 확인하지 못해 식품영양성분DB 통합자료의 열 순서
 * (에너지, 수분, 단백질, 지방, 회분, 탄수화물, 당류, 식이섬유, 칼슘, 철, 인, 칼륨, 나트륨)를 따랐습니다.
 * 키를 받으면 실제 응답 한 건으로 맞춰 보고 고친 뒤 true로 바꿉니다. 그 전에는 화면이 "값을 확인하세요"를 보여 주고,
 * 결과는 바로 저장하지 않고 식품 편집 칸에 채워 사용자가 확인한 뒤 저장합니다.
 */
export const FIELD_MAP = { kcal: 'AMT_NUM1', protein: 'AMT_NUM3', fat: 'AMT_NUM4', carb: 'AMT_NUM6', sugar: 'AMT_NUM7', fiber: 'AMT_NUM8', ca: 'AMT_NUM9', fe: 'AMT_NUM10', k: 'AMT_NUM12', sodium: 'AMT_NUM13' }
export const MAP_VERIFIED = false

/** 검색어 정규화: 앞뒤 공백 제거, 공백 하나로, 소문자, 40자까지. 비면 '' */
export const normQuery = q => String(q ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 40)

/** 공공 데이터 값(모두 문자열) → 숫자. 빈 값·'-'·숫자 아님·음수는 null(미입력) */
export function num(v) {
  if (v === null || v === undefined) return null
  const s = String(v).replace(/,/g, '').trim()
  if (s === '' || s === '-' || !/^\d+(\.\d+)?$/.test(s)) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** '100g', '100 mL', '250ml' → { basis, basisUnit }. 못 읽으면 null(그 식품은 저장하지 않음) */
export function parseServing(v) {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(g|ml)\s*$/i.exec(String(v ?? ''))
  if (!m || !(+m[1] > 0)) return null
  return { basis: +m[1], basisUnit: m[2].toLowerCase() }
}

const text = (v, max = 60) => { const s = String(v ?? '').trim(); return s && s !== '-' ? s.slice(0, max) : '' }

/** 공공 API 응답 → 정규화한 식품 목록. 응답 모양이 이상하면 Error */
export function normalize(json) {
  const header = json?.header ?? json?.response?.header
  const body = json?.body ?? json?.response?.body
  if (header?.resultCode && header.resultCode !== '00') throw new Error('MFDS_' + header.resultCode)
  if (!body) throw new Error('MFDS_SHAPE')
  const raw = Array.isArray(body.items) ? body.items : Array.isArray(body.items?.item) ? body.items.item : body.items?.item ? [body.items.item] : []
  const out = []
  for (const r of raw) {
    const serving = parseServing(r.SERVING_SIZE)
    const code = text(r.FOOD_CD, 40), name = text(r.FOOD_NM_KR)
    if (!serving || !code || !name) continue
    const values = {}
    for (const [k, f] of Object.entries(FIELD_MAP)) { const v = num(r[f]); if (v !== null) values[k] = v }
    out.push({ code, name, maker: text(r.MAKER_NM, 40), group: text(r.FOOD_CAT1_NM, 30), origin: text(r.SRC_NM ?? r.DB_CLASS_NM, 40), ...serving, values, updated: text(r.UPDATE_DATE ?? r.CRT_YMD, 10) })
    if (out.length >= MAX_RESULTS) break
  }
  return out
}

/**
 * 검색. 결과 { items, cached, stale } 또는 { error: 'EMPTY'|'NOT_CONFIGURED'|'UPSTREAM' }
 * db.tx(userId, q => ...)로 캐시를 읽고 씁니다. fetchImpl은 테스트에서 바꿉니다.
 */
export async function searchPublic({ db, userId, q, key, fetchImpl = fetch, now = Date.now() }) {
  const query = normQuery(q)
  if (!query) return { error: 'EMPTY' }
  const [hit] = await db.tx(userId, run => run('SELECT items, fetched_at FROM food_cache WHERE query = $1', [query]))
  const age = hit ? now - new Date(hit.fetched_at).getTime() : Infinity
  if (hit && age < CACHE_DAYS * 864e5) return { items: hit.items, cached: true, stale: false }
  const fallback = err => (hit ? { items: hit.items, cached: true, stale: true } : { error: err })
  if (!key) return fallback('NOT_CONFIGURED')
  let items
  try {
    const url = new URL(MFDS_URL)
    url.search = new URLSearchParams({ serviceKey: key, FOOD_NM_KR: query, pageNo: '1', numOfRows: String(MAX_RESULTS), type: 'json' })
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' } })
    if (!res.ok) throw new Error('MFDS_HTTP_' + res.status)
    items = normalize(await res.json())
  } catch (e) {
    // 키와 검색어는 남기지 않습니다.
    console.error(JSON.stringify({ mfds: 'search', error: String(e?.name === 'TimeoutError' ? 'timeout' : e?.message || 'error').slice(0, 40) }))
    return fallback('UPSTREAM')
  }
  await db.tx(userId, run => run(`INSERT INTO food_cache (query, items, fetched_at) VALUES ($1, $2, $3)
    ON CONFLICT (query) DO UPDATE SET items = EXCLUDED.items, fetched_at = EXCLUDED.fetched_at`, [query, JSON.stringify(items), new Date(now).toISOString()]))
  return { items, cached: false, stale: false }
}
