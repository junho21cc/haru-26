// 식품과 영양 계산 (doc/food-database.md). 화면·저장소와 상관없는 순수 함수만 둡니다.
//
// 식품 문서(엔티티 종류 food, domain/entities.js) 필드
//   name 이름 · brand 브랜드 · maker 제조사 · category 분류(FOOD_CATEGORIES 키) · storage 보관 방법(STORAGE 키) · prep 조리(PREP 키) · sourceDate 영양 정보 기준일 (모두 선택) · basis 영양 기준량(숫자) · basisUnit 기준 단위(g · ml · 개 · 인분 · 봉지 · 스쿱)
//   kcal · carb · protein · fat · sodium (기본) · sugar · satFat · transFat · fiber · chol · ca · fe · k (상세)
//     값이 없으면 키가 없습니다(미입력). 0은 실제 0입니다.
//   units { 단위: 기준 단위로 몇 } 식품별 단위. 예: 기준이 g인 즉석밥 { 개: 210 }
//   gPerMl 1ml가 몇 g인지(선택). 없으면 g과 ml를 서로 바꾸지 않습니다.
//   fav 즐겨찾기 · allergens [알레르기 표시] · allergenChecked 알레르기 표시를 확인함 · source 'user' | 'legacy'(예전 내 음식에서 옮김) · legacyIndex
//
// 하루 기록의 음식(foods 목록)은 먹을 때의 값을 복사해 둡니다. 식품을 고쳐도 지난 기록은 그대로입니다.
//   { name, amount, unit, kcal, protein, carb, fat, sodium, (상세 영양), src: 식품 키, basis: '100g' }
//   기본 영양의 미입력은 ''(예전 형식과 같음), 상세 영양의 미입력은 키 없음.
import { ALLERGENS } from './life.js'

export const NUTRIENTS = [
  { key: 'kcal', label: '열량', unit: 'kcal', basic: true },
  { key: 'carb', label: '탄수화물', unit: 'g', basic: true },
  { key: 'protein', label: '단백질', unit: 'g', basic: true },
  { key: 'fat', label: '지방', unit: 'g', basic: true },
  { key: 'sodium', label: '나트륨', unit: 'mg', basic: true },
  { key: 'sugar', label: '당류', unit: 'g' },
  { key: 'fiber', label: '식이섬유', unit: 'g' },
  { key: 'satFat', label: '포화지방', unit: 'g' },
  { key: 'transFat', label: '트랜스지방', unit: 'g' },
  { key: 'chol', label: '콜레스테롤', unit: 'mg' },
  { key: 'ca', label: '칼슘', unit: 'mg' },
  { key: 'fe', label: '철', unit: 'mg' },
  { key: 'k', label: '칼륨', unit: 'mg' },
]
export const BASIC = NUTRIENTS.filter(n => n.basic).map(n => n.key)
export const DETAIL = NUTRIENTS.filter(n => !n.basic).map(n => n.key)

/** 식품 분류와 보관 방법(보관 장소 location:{키}와 같은 키). 키를 저장하고 이름은 바꿀 수 있습니다. */
export const FOOD_CATEGORIES = { grain: '밥·빵·면', meat: '고기', fish: '생선·해산물', eggbean: '달걀·콩·두부', dairy: '우유·유제품', veg: '채소·버섯', fruit: '과일', nut: '견과', snack: '간식', drink: '음료', ready: '가공·즉석식품', sauce: '양념·기름', supplement: '보충제', etc: '기타' }
export const STORAGE = { pantry: '실온', fridge: '냉장', freezer: '냉동' }

/** 먹기 전에 필요한 조리. 앞쪽일수록 손이 덜 갑니다(순서를 씁니다). */
export const PREP = { ready: '바로 먹음', heat: '데우기만', simple: '간단한 조리(15분 안쪽)', cook: '오래 조리(15분 넘게)' }

/** 'YYYYMMDD'·'YYYY-MM-DD…' → 'YYYY-MM-DD'. 날짜가 아니면 빈 문자열 */
export function dateText(v) {
  const m = String(v ?? '').trim().match(/^(\d{4})[-.]?(\d{2})[-.]?(\d{2})/), d = m && `${m[1]}-${m[2]}-${m[3]}`
  return d && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d ? d : ''
}

/** 기준 단위. 무게·부피가 아닌 단위는 그 단위로만(또는 식품별 단위로) 계산합니다. */
export const BASIS_UNITS = ['g', 'ml', '개', '인분', '봉지', '스쿱']
const MASS = { mg: 0.001, g: 1, kg: 1000 }
const VOLUME = { ml: 1, l: 1000 }

/** 단위 이름 정리: mL·ML → ml, L → l */
export const unitOf = u => {
  const s = String(u ?? '').trim()
  return /^(m?l)$/i.test(s) ? s.toLowerCase() : /^(mg|g|kg)$/i.test(s) ? s.toLowerCase() : s
}
const label = u => ({ ml: 'mL', l: 'L' })[u] || u

const has = v => typeof v === 'number' && Number.isFinite(v)
const round1 = x => Math.round(x * 10) / 10

/**
 * 먹은 양을 식품의 기준 단위로 바꿉니다. 바꿀 수 없으면 null.
 * 순서: 같은 단위 → 무게끼리·부피끼리 → 식품별 단위 → (gPerMl이 있을 때만) 무게 ↔ 부피
 */
export function toBasis(food, amount, unit) {
  const a = Number(amount), u = unitOf(unit), b = unitOf(food?.basisUnit)
  if (!(a >= 0) || !b) return null
  if (u === b) return a
  if (MASS[u] && MASS[b]) return a * MASS[u] / MASS[b]
  if (VOLUME[u] && VOLUME[b]) return a * VOLUME[u] / VOLUME[b]
  const per = food.units?.[u]
  if (has(per) && per > 0) return a * per
  const gml = food.gPerMl
  if (has(gml) && gml > 0) {
    if (MASS[u] && VOLUME[b]) return a * MASS[u] / gml / VOLUME[b]
    if (VOLUME[u] && MASS[b]) return a * VOLUME[u] * gml / MASS[b]
  }
  return null
}

/** 이 식품에 쓸 수 있는 먹은 양 단위 목록 */
export function unitsFor(food) {
  const b = unitOf(food.basisUnit), out = [b]
  if (MASS[b]) out.push(...Object.keys(MASS))
  if (VOLUME[b]) out.push(...Object.keys(VOLUME))
  out.push(...Object.keys(food.units || {}))
  if (has(food.gPerMl) && food.gPerMl > 0) out.push(...(MASS[b] ? ['ml'] : VOLUME[b] ? ['g'] : []))
  return [...new Set(out)].map(label)
}

/**
 * 식품과 먹은 양으로 하루 기록에 넣을 음식. 단위를 바꿀 수 없으면 null.
 *  실제 섭취 영양 = 기준 영양 × 먹은 양(기준 단위) ÷ 기준량
 */
export function portionOf(food, amount, unit, key) {
  const base = toBasis(food, amount, unit)
  if (base === null || !(food.basis > 0)) return null
  const r = base / food.basis
  const out = { name: food.name, amount: String(amount), unit: label(unitOf(unit)) }
  for (const k of BASIC) out[k] = has(food[k]) ? round1(food[k] * r) : ''
  for (const k of DETAIL) if (has(food[k])) out[k] = round1(food[k] * r)
  if (key) out.src = key
  out.basis = food.basis + label(unitOf(food.basisUnit))
  return out
}

/** 열량만 아는 음식. 나머지는 미입력 */
export function quickEntry(kcal, name = '') {
  return { name: String(name).trim().slice(0, 40) || '빠른 입력', amount: '1', unit: '회', kcal: Number(kcal), protein: '', carb: '', fat: '', sodium: '' }
}

/**
 * 음식 목록의 영양 합계. 미입력은 더하지 않고 개수를 셉니다.
 * 결과 { kcal: { sum, missing }, ... , count }
 */
export function totals(foods = []) {
  const out = { count: foods.length }
  for (const { key } of NUTRIENTS) out[key] = { sum: 0, missing: 0 }
  for (const f of foods) {
    for (const { key } of NUTRIENTS) {
      const v = f[key]
      if (v === '' || v == null || !Number.isFinite(Number(v))) out[key].missing++
      else out[key].sum = round1(out[key].sum + Number(v))
    }
  }
  return out
}

/**
 * 입력 칸(문자열) → 식품 문서 필드. 빈 칸은 null(미입력: 새 문서에서는 키를 만들지 않고, 고칠 때는 지움).
 * 결과 { fields, problems: [문구] }
 */
export function foodFromForm(form) {
  const problems = [], fields = {}
  const text = (v, max) => String(v ?? '').trim().slice(0, max)
  fields.name = text(form.name, 40)
  if (!fields.name) problems.push('이름을 입력해 주세요.')
  fields.brand = text(form.brand, 40) || null
  if ('maker' in form) fields.maker = text(form.maker, 40) || null
  if ('category' in form) fields.category = Object.hasOwn(FOOD_CATEGORIES, form.category) ? form.category : null
  if ('storage' in form) fields.storage = Object.hasOwn(STORAGE, form.storage) ? form.storage : null
  if ('prep' in form) fields.prep = Object.hasOwn(PREP, form.prep) ? form.prep : null
  if ('sourceDate' in form) {
    fields.sourceDate = dateText(form.sourceDate) || null
    if (form.sourceDate && !fields.sourceDate) problems.push('기준일을 확인해 주세요.')
  }
  if ('barcode' in form) {
    const code = normalizeBarcode(form.barcode)
    if (code === null) problems.push('바코드 숫자를 확인해 주세요. 포장지 바코드 아래 8·12·13자리 숫자예요.')
    fields.barcode = code || null
  }
  const basis = Number(form.basis), unit = unitOf(form.basisUnit)
  if (!(basis > 0 && basis <= 10000)) problems.push('기준량은 0보다 크고 10,000 이하로 입력해 주세요.')
  if (!BASIS_UNITS.includes(unit)) problems.push('기준 단위를 골라 주세요.')
  fields.basis = basis
  fields.basisUnit = unit
  for (const { key, label: name } of NUTRIENTS) {
    const raw = form[key]
    if (raw === '' || raw == null) { fields[key] = null; continue }
    const v = Number(raw)
    if (!(v >= 0 && v <= 100000)) { problems.push(name + ' 값을 확인해 주세요.'); continue }
    fields[key] = v
  }
  // 무게·부피 기준이면 100당 값으로 말이 되는지 확인합니다(순수 지방 약 900kcal/100g).
  if (MASS[unit] || VOLUME[unit]) {
    const per100 = k => has(fields[k]) ? fields[k] / (basis * (MASS[unit] || VOLUME[unit])) * 100 : 0
    if (per100('kcal') > 950) problems.push('100g(mL)당 열량이 950kcal를 넘어요. 기준량을 확인해 주세요.')
    if (per100('carb') + per100('protein') + per100('fat') > 101) problems.push('탄수화물·단백질·지방 합이 기준량보다 커요.')
  }
  const units = {}
  for (const [u, v] of Object.entries(form.units || {})) {
    const name = String(u).trim().slice(0, 10), n = Number(v)
    if (!name) continue
    if (!(n > 0 && n <= 100000)) { problems.push(`${name} 단위의 양을 확인해 주세요.`); continue }
    if (name === unit || MASS[unitOf(name)] || VOLUME[unitOf(name)]) continue
    units[name] = n
  }
  fields.units = Object.keys(units).length ? units : null
  const g = form.gPerMl === '' || form.gPerMl == null ? null : Number(form.gPerMl)
  if (g !== null && !(g > 0.2 && g < 3)) problems.push('1mL당 g은 0.2~3 사이로 입력해 주세요.')
  fields.gPerMl = g
  // 알레르기 표시(식품 편집에서 보낼 때만). 하나라도 고르거나 "확인함"을 체크하면 확인한 식품으로 봅니다(추천의 안전 제약).
  if (Array.isArray(form.allergens)) {
    const marked = [...new Set(form.allergens.filter(a => ALLERGENS.includes(a)))]
    fields.allergens = marked.length ? marked : null
    fields.allergenChecked = marked.length || form.allergenChecked ? true : null
  }
  return { fields, problems: [...new Set(problems)] }
}

/**
 * 상품 바코드(GTIN: EAN-8, UPC-A 12자리, EAN-13, GTIN-14). 띄어쓰기·하이픈은 빼고 숫자만 봅니다.
 * 결과: 숫자 문자열, 빈 값이면 '', 형식이나 마지막 확인 숫자가 틀리면 null
 */
export function normalizeBarcode(raw) {
  const s = String(raw ?? '').replace(/[\s-]/g, '')
  if (!s) return ''
  if (!/^\d+$/.test(s) || ![8, 12, 13, 14].includes(s.length)) return null
  // GTIN 확인 숫자: 오른쪽에서 두 번째 자리부터 3, 1을 번갈아 곱한 합으로 마지막 자리를 맞춥니다.
  const body = s.slice(0, -1).split('').reverse()
  const sum = body.reduce((t, d, n) => t + Number(d) * (n % 2 ? 1 : 3), 0)
  return (10 - sum % 10) % 10 === Number(s.at(-1)) ? s : null
}

/** 숫자만으로 된 검색어(8자리 이상)는 바코드로 봅니다. */
export const looksLikeBarcode = q => /^[\d\s-]{8,20}$/.test(String(q || '').trim())

/** 이름·브랜드·제조사·분류로 찾기. 띄어쓰기·대소문자 무시, 즐겨찾기 먼저. 바코드 검색어면 같은 바코드만 */
export function searchFoods(list, q = '') {
  const norm = s => String(s || '').toLowerCase().replace(/\s+/g, '')
  if (looksLikeBarcode(q)) {
    const code = String(q).replace(/[\s-]/g, '')
    return list.filter(f => f.barcode === code)
  }
  const w = norm(q)
  return list.filter(f => !w || norm(f.name).includes(w) || norm(f.brand).includes(w) || norm(f.maker).includes(w) || norm(FOOD_CATEGORIES[f.category]).includes(w))
    .sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || String(a.name).localeCompare(String(b.name), 'ko'))
}

const LEGACY_UNIT = { g: 'g', mL: 'ml', ml: 'ml', 개: '개', 인분: '인분' }

/**
 * 예전 내 음식(meta.foods: { name, unit, per, kcal, protein, carb, fat, sodium }) → 식품 문서 필드 목록.
 * 같은 목록이면 늘 같은 결과입니다(두 기기가 각각 옮겨도 같은 문서). 원본은 지우지 않습니다.
 */
export function foodsFromLegacy(list = []) {
  return list.map((f, n) => {
    const fields = { name: String(f.name || '이름 없음').slice(0, 40), basis: Number(f.per) > 0 ? Number(f.per) : 1, basisUnit: LEGACY_UNIT[f.unit] || '개', source: 'legacy', legacyIndex: n }
    for (const k of BASIC) if (f[k] !== '' && f[k] != null && Number.isFinite(Number(f[k]))) fields[k] = Number(f[k])
    return { n, fields }
  })
}

/**
 * 공공 식품영양성분 DB 결과(server/src/foods.js normalize) → 식품 편집 초안.
 * 바로 저장하지 않고 편집 칸에 채워, 사용자가 값을 확인하거나 고친 뒤 저장합니다.
 */
export function publicDraft(item) {
  const d = { name: item.name, maker: item.maker || '', basis: item.basis, basisUnit: item.basisUnit, source: 'mfds', sourceCode: item.code }
  if (dateText(item.updated)) d.sourceDate = dateText(item.updated)
  for (const n of NUTRIENTS) if (typeof item.values?.[n.key] === 'number') d[n.key] = item.values[n.key]
  return d
}
