// 운동기구 사전. 운동 환경 프로필에서 고르고, 종목의 필수·선택·대체 기구가 이 id를 씁니다.
//   household  집에 흔히 있는 물건(튼튼한 의자 등). 맨몸 운동 방식에서도 쓸 수 있습니다.
//   gym        헬스장 프로필을 새로 만들 때 기본으로 체크하는 기구
//   areas      주로 쓰는 부위(화면 표시용)
//   img        간단한 선 그림(SVG). 실제 사진 대신 쓰는 그림이라 기구마다 모양이 조금 다를 수 있어요.

const svg = body => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

export const EQUIPMENT = [
  { id: 'chair', name: '튼튼한 의자', household: true, gym: false, purpose: '앉았다 일어서기, 짚고 하는 동작의 지지대', areas: ['하체', '전신'],
    img: svg('<path d="M14 6v22h20M14 28v14M34 28v14M14 18h20v10"/>') },
  { id: 'mat', name: '운동 매트', household: true, gym: true, purpose: '바닥에 눕거나 무릎을 대는 동작을 편하게', areas: ['몸통'],
    img: svg('<rect x="6" y="18" width="36" height="12" rx="3"/><path d="M36 18c4 0 6 2.5 6 6s-2 6-6 6"/>') },
  { id: 'band', name: '저항 밴드', household: false, gym: true, purpose: '당기기·밀기 저항을 더해 집에서 근력 운동', areas: ['등', '어깨', '팔'],
    img: svg('<path d="M10 10c10 6 18 22 28 28"/><path d="M10 38c10-6 18-22 28-28"/><circle cx="8" cy="9" r="3"/><circle cx="40" cy="39" r="3"/>') },
  { id: 'dumbbell', name: '덤벨', household: false, gym: true, purpose: '한 손씩 무게를 들어 다양한 근력 운동', areas: ['전신'],
    img: svg('<path d="M14 24h20"/><rect x="6" y="16" width="8" height="16" rx="2"/><rect x="34" y="16" width="8" height="16" rx="2"/>') },
  { id: 'kettlebell', name: '케틀벨', household: false, gym: true, purpose: '손잡이 달린 무게. 스쿼트·스윙에', areas: ['하체', '엉덩이'],
    img: svg('<path d="M17 18a7 7 0 0 1 14 0"/><path d="M14 22h20l3 8a10 10 0 0 1-10 12h-6a10 10 0 0 1-10-12z"/>') },
  { id: 'bench', name: '벤치', household: false, gym: true, purpose: '눕거나 기대는 동작의 받침', areas: ['가슴', '엉덩이'],
    img: svg('<path d="M6 22h36v6H6zM12 28v12M36 28v12"/>') },
  { id: 'pullup_bar', name: '철봉', household: false, gym: true, purpose: '매달리기·당기기', areas: ['등', '팔'],
    img: svg('<path d="M6 10h36M10 10v32M38 10v32"/><path d="M20 10v8M28 10v8"/>') },
  { id: 'cable', name: '케이블 머신', household: false, gym: true, purpose: '손잡이를 바꿔 당기기·밀기·몸통 운동', areas: ['등', '팔', '몸통'],
    img: svg('<path d="M10 6v36M10 6h20v8"/><circle cx="30" cy="16" r="2"/><path d="M30 18l8 14"/><rect x="5" y="30" width="10" height="10"/>') },
  { id: 'lat_pulldown', name: '랫풀다운 머신', household: false, gym: true, purpose: '위에서 아래로 당기는 등 운동', areas: ['등'],
    img: svg('<path d="M12 42V6h24v36M8 10h32"/><path d="M18 26h12v6H18z"/>') },
  { id: 'leg_press', name: '레그프레스 머신', household: false, gym: true, purpose: '앉아서 다리로 발판을 미는 하체 운동', areas: ['허벅지', '엉덩이'],
    img: svg('<path d="M6 40h36"/><path d="M10 40l10-14h8"/><path d="M30 10l8 8-6 6-8-8z"/><path d="M28 26l4-4"/>') },
  { id: 'leg_curl', name: '레그컬 머신', household: false, gym: true, purpose: '무릎을 굽혀 허벅지 뒤쪽 운동', areas: ['허벅지 뒤'],
    img: svg('<path d="M6 24h26v6H6zM10 30v10M28 30v10"/><path d="M32 27c6 0 8 4 8 10"/><circle cx="40" cy="38" r="2"/>') },
  { id: 'chest_press', name: '체스트프레스 머신', household: false, gym: true, purpose: '앉아서 앞으로 미는 가슴 운동(인클라인 포함)', areas: ['가슴', '팔 뒤'],
    img: svg('<path d="M12 42V12h6v30"/><path d="M18 22h14M18 30h14"/><path d="M32 18v16"/><path d="M8 42h28"/>') },
  { id: 'shoulder_press', name: '숄더프레스 머신', household: false, gym: true, purpose: '앉아서 위로 미는 어깨 운동', areas: ['어깨'],
    img: svg('<path d="M14 42V18h6v24"/><path d="M20 14h14M20 14v-6M34 14v-6"/><path d="M10 42h28"/>') },
  { id: 'pec_deck', name: '펙덱 머신', household: false, gym: true, purpose: '팔을 모으거나 벌리는 가슴·어깨 뒤 운동', areas: ['어깨 뒤', '가슴'],
    img: svg('<path d="M20 42V14h8v28"/><path d="M20 18c-8 0-12 4-12 10M28 18c8 0 12 4 12 10"/><path d="M14 42h20"/>') },
  { id: 'bike', name: '실내 자전거', household: false, gym: true, purpose: '무릎 부담이 적은 유산소', areas: ['심폐', '하체'],
    img: svg('<circle cx="12" cy="34" r="6"/><circle cx="36" cy="34" r="6"/><path d="M12 34l8-14h12l4 14M20 20l-2-6h-4M30 20l2-8h4"/>') },
  { id: 'treadmill', name: '트레드밀', household: false, gym: true, purpose: '날씨와 상관없이 걷기·달리기', areas: ['심폐', '하체'],
    img: svg('<path d="M6 38l30-6h6v4L8 42z"/><path d="M36 32l2-22h4"/>') },
]

export const EQUIP = Object.fromEntries(EQUIPMENT.map(e => [e.id, e]))
export const equipName = id => EQUIP[id]?.name || id
export const isHousehold = id => !!EQUIP[id]?.household

export const PLACES = { gym: '헬스장', home: '집', outdoor: '야외', other: '기타' }
export const MAX_PLACE_NAME = 20
/** 장소 이름. 기타면 직접 적은 이름(예: 회사 체력단련실) */
export const placeLabel = p => (p?.place === 'other' && (p.placeName || '').trim()) || PLACES[p?.place] || ''
export const MODES = { bodyweight: '맨몸 운동만', equipment: '기구 운동만', mixed: '맨몸 + 기구 섞어서' }

/** 장소별 새 프로필의 기본 사용 가능 기구 */
export function defaultGear(place) {
  if (place === 'gym') return EQUIPMENT.filter(e => e.gym).map(e => e.id)
  if (place === 'home') return ['chair']
  return []
}

let seq = 0
/** 새 운동 환경 프로필 */
export function newProfile({ name, place = 'home', mode = 'mixed', minutes = '' } = {}, at = Date.now()) {
  return { id: newId(at), name: name || PLACES[place] || '내 환경', place, mode, minutes: String(minutes || ''), available: defaultGear(place), wanted: [], excluded: [], weights: {}, note: '' }
}
const newId = at => 'env-' + at.toString(36) + (seq++).toString(36)

/** 무게를 정할 수 있는 기구(중량 범위를 적을 수 있음) */
export const WEIGHT_GEAR = ['dumbbell', 'kettlebell', 'cable', 'lat_pulldown', 'leg_press', 'leg_curl', 'chest_press', 'shoulder_press', 'pec_deck']
export const MAX_KG = 500
export const MAX_NOTE = 200

/** 지금 쓸 수 있는 기구: 사용 가능한 기구에서 잠시 뺀 기구(고장·수리 중 등)를 뺍니다. */
export const usableGear = p => (p?.available || []).filter(id => !(p.excluded || []).includes(id))

/**
 * 종목이 쓰는 기구의 최대 중량(kg). 환경에 적지 않았으면 null.
 * gear는 종목의 칸별 기본 기구(exercises.js). 칸이 여럿이면 가장 작은 최대값을 씁니다.
 */
export function maxKgFor(gear = [], p) {
  const caps = gear.map(id => +p?.weights?.[id]?.max).filter(n => n > 0)
  return caps.length ? Math.min(...caps) : null
}

/** 프로필 복사. 이름 뒤에 "복사본"을 붙이고 겹치면 숫자를 더합니다. 원본은 그대로입니다. */
export function copyProfile(p, others = [], at = Date.now()) {
  const base = (p.name || '내 환경').slice(0, 15) + ' 복사본'
  let name = base, n = 2
  while (others.some(o => o.name === name)) name = `${base} ${n++}`
  return { ...p, id: newId(at), name, available: [...(p.available || [])], wanted: [...(p.wanted || [])], excluded: [...(p.excluded || [])], weights: JSON.parse(JSON.stringify(p.weights || {})) }
}

/** 그날 쓸 환경: 하루 기록에 고른 환경(envToday)이 있으면 그것, 없으면 지금 쓰는 환경 */
export function envFor(meta, entry) {
  const { profiles, active } = profilesOf(meta)
  return profiles.find(p => p.id === entry?.envToday) || active
}

/**
 * 프로필 목록 정리. 예전 앱의 단일 환경(meta.env의 place·g_기구)을 첫 프로필로 옮깁니다.
 * 결과 { profiles, active } — 예전 값이 없고 프로필도 없으면 빈 목록입니다.
 */
export function profilesOf(meta) {
  // 한 번이라도 프로필을 저장했으면(모두 지운 빈 목록 포함) 예전 값을 다시 옮기지 않습니다.
  if (Array.isArray(meta.envProfiles)) {
    const list = meta.envProfiles.filter(p => p && p.id)
    return { profiles: list, active: list.find(p => p.id === meta.envActive) || list[0] || null, migrated: false }
  }
  const old = meta.env || {}
  if (!old.place) return { profiles: [], active: null, migrated: false }
  const p = newProfile({ name: '기본 환경', place: old.place, minutes: old.minutes }, 0)
  p.id = 'env-default'
  if (old.place === 'gym') p.available = defaultGear('gym')
  else if (old.place === 'home') {
    // 예전 '벤치·튼튼한 의자'는 둘 다 있는 것으로 봅니다.
    const map = { dumbbell: ['dumbbell'], band: ['band'], bench: ['bench', 'chair'], bike: ['bike'] }
    p.available = [...new Set(['chair', ...Object.keys(map).filter(g => old['g_' + g]).flatMap(g => map[g])])]
  }
  return { profiles: [p], active: p, migrated: true }
}

/** 프로필 값 검사. 문제 목록을 돌려줍니다. */
export function checkProfile(p, others = []) {
  const errors = []
  const name = (p.name || '').trim()
  if (!name) errors.push('환경 이름을 적어 주세요.')
  if (name.length > 20) errors.push('환경 이름은 20자 이내로 적어 주세요.')
  if (others.some(o => o.id !== p.id && (o.name || '').trim() === name)) errors.push('같은 이름의 환경이 있어요.')
  if (!PLACES[p.place]) errors.push('장소를 골라 주세요.')
  if ((p.placeName || '').length > MAX_PLACE_NAME) errors.push(`장소 이름은 ${MAX_PLACE_NAME}자 이내로 적어 주세요.`)
  if (!MODES[p.mode]) errors.push('운동 방식을 골라 주세요.')
  if (p.mode === 'equipment' && !usableGear(p).some(id => !isHousehold(id))) errors.push('기구 운동만 하려면 사용할 수 있는 기구를 하나 이상 골라 주세요.')
  for (const [id, w] of Object.entries(p.weights || {})) {
    const lo = w.min === '' || w.min == null ? null : +w.min, hi = w.max === '' || w.max == null ? null : +w.max
    if ([lo, hi].some(n => n != null && !(n >= 0 && n <= MAX_KG))) errors.push(`${equipName(id)} 중량은 0~${MAX_KG}kg으로 적어 주세요.`)
    else if (lo != null && hi != null && lo > hi) errors.push(`${equipName(id)} 최소 중량이 최대보다 커요.`)
  }
  if ((p.note || '').length > MAX_NOTE) errors.push(`메모는 ${MAX_NOTE}자 이내로 적어 주세요.`)
  return errors
}
