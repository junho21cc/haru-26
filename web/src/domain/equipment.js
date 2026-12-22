// 운동기구 사전. 운동 환경 프로필에서 고르고, 종목의 필수·선택·대체 기구가 이 id를 씁니다.
//   category   분류(CATEGORIES). household(집에 흔히 있는 물건)는 맨몸 운동 방식에서도 쓸 수 있습니다.
//   household  category가 household인지(예전 코드 호환)
//   facility   철봉·딥스바·파워랙처럼 설치된 곳에서만 쓰는 시설. 맨몸 운동 방식에서도 그 환경에 있으면 씁니다.
//   nameEn, howTo, cautions  영어 이름, 사용법 한두 줄, 주의할 점
//   gym        헬스장 프로필을 새로 만들 때 기본으로 체크하는 기구
//   areas      주로 쓰는 부위(화면 표시용)
//   img        간단한 선 그림(SVG). 실제 사진 대신 쓰는 그림이라 기구마다 모양이 조금 다를 수 있어요.

const svg = body => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

export const EQUIPMENT = [
  { id: 'chair', name: '튼튼한 의자', nameEn: 'Sturdy chair', category: 'household', household: true, gym: false, purpose: '앉았다 일어서기, 짚고 하는 동작의 지지대', areas: ['하체', '전신'],
    howTo: '바퀴 없고 흔들리지 않는 의자를 벽에 붙여 둡니다.', cautions: '접이식·바퀴 달린 의자는 쓰지 마세요.',
    img: svg('<path d="M14 6v22h20M14 28v14M34 28v14M14 18h20v10"/>') },
  { id: 'mat', name: '운동 매트', nameEn: 'Exercise mat', category: 'household', household: true, gym: true, purpose: '바닥에 눕거나 무릎을 대는 동작을 편하게', areas: ['몸통'],
    howTo: '미끄럽지 않은 바닥에 펴고 그 위에서 눕거나 무릎을 댑니다.', cautions: '매트가 밀리면 동작 중에 미끄러질 수 있어요.',
    img: svg('<rect x="6" y="18" width="36" height="12" rx="3"/><path d="M36 18c4 0 6 2.5 6 6s-2 6-6 6"/>') },
  { id: 'dumbbell', name: '덤벨', nameEn: 'Dumbbell', category: 'free_weight', household: false, gym: true, purpose: '한 손씩 무게를 들어 다양한 근력 운동', areas: ['전신'],
    howTo: '양손에 같은 무게를 들고, 가벼운 무게로 자세를 먼저 익힙니다.', cautions: '내려놓을 때 떨어뜨리지 말고 바닥까지 천천히 내려놓아요.',
    img: svg('<path d="M14 24h20"/><rect x="6" y="16" width="8" height="16" rx="2"/><rect x="34" y="16" width="8" height="16" rx="2"/>') },
  { id: 'kettlebell', name: '케틀벨', nameEn: 'Kettlebell', category: 'free_weight', household: false, gym: true, purpose: '손잡이 달린 무게. 스쿼트·스윙에', areas: ['하체', '엉덩이'],
    howTo: '손잡이를 양손으로 잡고 몸 가까이에 둡니다.', cautions: '허리를 말아 들지 말고 엉덩이를 뒤로 빼며 들어요.',
    img: svg('<path d="M17 18a7 7 0 0 1 14 0"/><path d="M14 22h20l3 8a10 10 0 0 1-10 12h-6a10 10 0 0 1-10-12z"/>') },
  { id: 'barbell', name: '바벨', nameEn: 'Barbell', category: 'free_weight', household: false, gym: true, purpose: '양손으로 긴 봉에 원판을 끼워 드는 무게', areas: ['전신'],
    howTo: '원판을 양쪽에 같게 끼우고 고정 클립을 채웁니다.', cautions: '처음에는 빈 봉으로 자세를 익히고, 무거우면 보조자나 안전바를 쓰세요.',
    img: svg('<path d="M10 24h28"/><rect x="4" y="14" width="6" height="20" rx="1"/><rect x="38" y="14" width="6" height="20" rx="1"/>') },
  { id: 'ez_bar', name: 'EZ바', nameEn: 'EZ curl bar', category: 'free_weight', household: false, gym: true, purpose: '구부러진 봉. 팔 운동에 손목 부담을 줄임', areas: ['팔'],
    howTo: '구부러진 부분을 잡아 손목이 비틀리지 않게 합니다.', cautions: '원판 고정 클립을 꼭 채워요.',
    img: svg('<path d="M10 24l6-4 4 8 8-8 4 8 6-4"/><rect x="4" y="16" width="6" height="16" rx="1"/><rect x="38" y="16" width="6" height="16" rx="1"/>') },
  { id: 'cable', name: '케이블 머신', nameEn: 'Cable machine', category: 'machine', household: false, gym: true, purpose: '손잡이를 바꿔 당기기·밀기·몸통 운동', areas: ['등', '팔', '몸통'],
    howTo: '도르래 높이와 손잡이를 정하고 핀으로 무게를 고릅니다.', cautions: '무게를 놓을 때 추가 부딪히지 않게 천천히 돌려놓아요.',
    img: svg('<path d="M10 6v36M10 6h20v8"/><circle cx="30" cy="16" r="2"/><path d="M30 18l8 14"/><rect x="5" y="30" width="10" height="10"/>') },
  { id: 'lat_pulldown', name: '랫풀다운 머신', nameEn: 'Lat pulldown machine', category: 'machine', household: false, gym: true, purpose: '위에서 아래로 당기는 등 운동', areas: ['등'],
    howTo: '허벅지 패드를 맞추고 바를 어깨너비보다 조금 넓게 잡습니다.', cautions: '바를 목 뒤로 당기지 마세요.',
    img: svg('<path d="M12 42V6h24v36M8 10h32"/><path d="M18 26h12v6H18z"/>') },
  { id: 'leg_press', name: '레그프레스 머신', nameEn: 'Leg press machine', category: 'machine', household: false, gym: true, purpose: '앉아서 다리로 발판을 미는 하체 운동', areas: ['허벅지', '엉덩이'],
    howTo: '등받이에 등을 붙이고 발을 어깨너비로 둔 뒤 안전 손잡이를 풉니다.', cautions: '무릎을 끝까지 펴서 잠그지 마세요.',
    img: svg('<path d="M6 40h36"/><path d="M10 40l10-14h8"/><path d="M30 10l8 8-6 6-8-8z"/><path d="M28 26l4-4"/>') },
  { id: 'leg_curl', name: '레그컬 머신', nameEn: 'Leg curl machine', category: 'machine', household: false, gym: true, purpose: '무릎을 굽혀 허벅지 뒤쪽 운동', areas: ['허벅지 뒤'],
    howTo: '무릎이 머신 회전축과 맞게 앉거나 엎드리고 발목 패드를 맞춥니다.', cautions: '엉덩이가 들리지 않게 하세요.',
    img: svg('<path d="M6 24h26v6H6zM10 30v10M28 30v10"/><path d="M32 27c6 0 8 4 8 10"/><circle cx="40" cy="38" r="2"/>') },
  { id: 'leg_extension', name: '레그 익스텐션 머신', nameEn: 'Leg extension machine', category: 'machine', household: false, gym: true, purpose: '앉아서 무릎을 펴는 허벅지 앞 운동', areas: ['허벅지 앞'],
    howTo: '무릎이 회전축과 맞게 앉고 발목 패드를 정강이 아래에 둡니다.', cautions: '무릎이 불편하면 무게와 움직이는 범위를 줄이세요.',
    img: svg('<path d="M10 42V20h8v14h14"/><path d="M32 34l8-10"/><circle cx="40" cy="23" r="2"/><path d="M6 42h28"/>') },
  { id: 'chest_press', name: '체스트프레스 머신', nameEn: 'Chest press machine', category: 'machine', household: false, gym: true, purpose: '앉아서 앞으로 미는 가슴 운동(인클라인 포함)', areas: ['가슴', '팔 뒤'],
    howTo: '손잡이가 가슴 중간 높이에 오게 의자를 맞춥니다.', cautions: '어깨를 귀 쪽으로 올리지 마세요.',
    img: svg('<path d="M12 42V12h6v30"/><path d="M18 22h14M18 30h14"/><path d="M32 18v16"/><path d="M8 42h28"/>') },
  { id: 'shoulder_press', name: '숄더프레스 머신', nameEn: 'Shoulder press machine', category: 'machine', household: false, gym: true, purpose: '앉아서 위로 미는 어깨 운동', areas: ['어깨'],
    howTo: '손잡이가 어깨 높이에 오게 의자를 맞춥니다.', cautions: '허리를 젖혀 밀지 마세요.',
    img: svg('<path d="M14 42V18h6v24"/><path d="M20 14h14M20 14v-6M34 14v-6"/><path d="M10 42h28"/>') },
  { id: 'pec_deck', name: '펙덱 머신', nameEn: 'Pec deck machine', category: 'machine', household: false, gym: true, purpose: '팔을 모으거나 벌리는 가슴·어깨 뒤 운동', areas: ['어깨 뒤', '가슴'],
    howTo: '팔이 어깨 높이에 오게 의자를 맞추고 손잡이 방향을 운동에 맞춥니다.', cautions: '반동으로 팔을 휘두르지 마세요.',
    img: svg('<path d="M20 42V14h8v28"/><path d="M20 18c-8 0-12 4-12 10M28 18c8 0 12 4 12 10"/><path d="M14 42h20"/>') },
  { id: 'smith', name: '스미스 머신', nameEn: 'Smith machine', category: 'machine', household: false, gym: true, purpose: '레일을 따라 움직이는 바벨', areas: ['전신'],
    howTo: '바를 돌려 고리를 풀고, 안전 걸쇠를 운동 범위 바로 아래에 둡니다.', cautions: '레일 때문에 몸이 바에 맞춰 움직여야 하니 가벼운 무게로 시작하세요.',
    img: svg('<path d="M10 6v36M38 6v36M6 42h36"/><path d="M10 20h28"/><rect x="12" y="17" width="4" height="6"/><rect x="32" y="17" width="4" height="6"/>') },
  { id: 'hack_squat', name: '핵스쿼트 머신', nameEn: 'Hack squat machine', category: 'machine', household: false, gym: true, purpose: '기댄 채 앉았다 일어서는 하체 운동', areas: ['허벅지', '엉덩이'],
    howTo: '어깨 패드 아래에 서서 발판 가운데에 발을 두고 안전 손잡이를 풉니다.', cautions: '무릎이 안쪽으로 모이지 않게 하세요.',
    img: svg('<path d="M10 42L30 8"/><path d="M18 42l16-26"/><path d="M6 42h30"/><path d="M26 18h8"/>') },
  { id: 'hip_abduction', name: '힙 어브덕션·어덕션 머신', nameEn: 'Hip abduction/adduction machine', category: 'machine', household: false, gym: true, purpose: '앉아서 다리를 벌리거나 모으는 엉덩이·허벅지 안쪽 운동', areas: ['엉덩이', '허벅지 안쪽'],
    howTo: '등을 기대고 앉아 패드를 무릎 바깥(벌리기)이나 안쪽(모으기)에 둡니다.', cautions: '반동 없이 천천히 움직이세요.',
    img: svg('<path d="M14 42V16h8v14"/><path d="M22 30l-10 8M22 30l12 8"/><path d="M8 42h28"/>') },
  { id: 'bench', name: '벤치', nameEn: 'Flat bench', category: 'support', household: false, gym: true, purpose: '눕거나 기대는 동작의 받침', areas: ['가슴', '엉덩이'],
    howTo: '평평하고 흔들리지 않는 곳에 둡니다.', cautions: '앉을 때 끝에 걸터앉지 말고 가운데에 앉아요.',
    img: svg('<path d="M6 22h36v6H6zM12 28v12M36 28v12"/>') },
  { id: 'incline_bench', name: '인클라인 벤치', nameEn: 'Adjustable incline bench', category: 'support', household: false, gym: true, purpose: '등받이 각도를 바꾸는 벤치', areas: ['가슴', '어깨'],
    howTo: '등받이 핀을 끝까지 꽂아 각도를 고정합니다.', cautions: '각도를 바꾼 뒤 흔들어 보고 고정됐는지 확인하세요.',
    img: svg('<path d="M8 30h18l12-14"/><path d="M12 30v10M26 30v10"/>') },
  { id: 'pullup_bar', name: '철봉', nameEn: 'Pull-up bar', category: 'support', household: false, gym: true, facility: true, purpose: '매달리기·당기기', areas: ['등', '팔'],
    howTo: '어깨너비보다 조금 넓게 잡고 매달립니다.', cautions: '문틀용 철봉은 설치 상태를 먼저 확인하세요.',
    img: svg('<path d="M6 10h36M10 10v32M38 10v32"/><path d="M20 10v8M28 10v8"/>') },
  { id: 'dip_bar', name: '딥스바', nameEn: 'Dip bars', category: 'support', household: false, gym: true, facility: true, purpose: '두 손으로 몸을 지탱해 밀어 올리는 운동', areas: ['가슴', '팔 뒤'],
    howTo: '두 봉을 잡고 팔을 펴 몸을 띄웁니다.', cautions: '어깨가 불편하면 깊이 내려가지 마세요.',
    img: svg('<path d="M12 10v32M36 10v32M12 16h8M28 16h8M8 42h36"/>') },
  { id: 'power_rack', name: '파워랙', nameEn: 'Power rack', category: 'support', household: false, gym: true, facility: true, purpose: '안전바가 있는 바벨 거치대', areas: ['전신'],
    howTo: '바 거치대를 가슴 높이에, 안전바를 운동 범위 바로 아래에 둡니다.', cautions: '혼자 무겁게 할 때는 안전바를 꼭 쓰세요.',
    img: svg('<path d="M10 6v36M38 6v36M10 6h28M6 42h36"/><path d="M10 30h6M32 30h6"/>') },
  { id: 'band', name: '저항 밴드', nameEn: 'Resistance band', category: 'support', household: false, gym: true, purpose: '당기기·밀기 저항을 더해 집에서 근력 운동', areas: ['등', '어깨', '팔'],
    howTo: '단단한 고정점에 걸거나 발로 밟아 고정합니다.', cautions: '쓰기 전에 찢어진 곳이 없는지 보세요.',
    img: svg('<path d="M10 10c10 6 18 22 28 28"/><path d="M10 38c10-6 18-22 28-28"/><circle cx="8" cy="9" r="3"/><circle cx="40" cy="39" r="3"/>') },
  { id: 'foam_roller', name: '폼롤러', nameEn: 'Foam roller', category: 'support', household: false, gym: true, purpose: '근육을 굴려 풀어 주는 원통', areas: ['전신'],
    howTo: '풀고 싶은 근육 아래에 두고 천천히 굴립니다.', cautions: '관절과 허리뼈 위에서는 굴리지 마세요.',
    img: svg('<rect x="8" y="18" width="32" height="12" rx="6"/><path d="M14 18v12M20 18v12M26 18v12M32 18v12"/>') },
  { id: 'bike', name: '실내 자전거', nameEn: 'Stationary bike', category: 'cardio', household: false, gym: true, purpose: '무릎 부담이 적은 유산소', areas: ['심폐', '하체'],
    howTo: '페달이 가장 낮을 때 무릎이 살짝 굽혀지게 안장 높이를 맞춥니다.', cautions: '처음부터 저항을 높게 두지 마세요.',
    img: svg('<circle cx="12" cy="34" r="6"/><circle cx="36" cy="34" r="6"/><path d="M12 34l8-14h12l4 14M20 20l-2-6h-4M30 20l2-8h4"/>') },
  { id: 'treadmill', name: '트레드밀', nameEn: 'Treadmill', category: 'cardio', household: false, gym: true, purpose: '날씨와 상관없이 걷기·달리기', areas: ['심폐', '하체'],
    howTo: '안전 클립을 옷에 걸고 느린 속도에서 시작합니다.', cautions: '손잡이에 몸무게를 싣지 마세요.',
    img: svg('<path d="M6 38l30-6h6v4L8 42z"/><path d="M36 32l2-22h4"/>') },
  { id: 'elliptical', name: '일립티컬', nameEn: 'Elliptical trainer', category: 'cardio', household: false, gym: true, purpose: '발이 떨어지지 않는 관절 부담이 적은 유산소', areas: ['심폐', '전신'],
    howTo: '발판에 발 전체를 올리고 손잡이를 가볍게 잡습니다.', cautions: '발판에서 내리기 전에 완전히 멈추세요.',
    img: svg('<ellipse cx="24" cy="32" rx="14" ry="6"/><path d="M24 32V10M18 10h12"/>') },
  { id: 'stepmill', name: '스텝밀', nameEn: 'Stair climber', category: 'cardio', household: false, gym: true, purpose: '계단을 오르는 유산소', areas: ['심폐', '하체'],
    howTo: '손잡이를 가볍게 잡고 느린 속도에서 시작합니다.', cautions: '손잡이에 몸무게를 싣지 마세요.',
    img: svg('<path d="M6 40h8v-8h8v-8h8v-8h8v-8h4"/>') },
  { id: 'rower', name: '로잉머신', nameEn: 'Rowing machine', category: 'cardio', household: false, gym: true, purpose: '노를 젓듯 다리와 등으로 당기는 유산소', areas: ['심폐', '등', '하체'],
    howTo: '발을 고정하고 다리 → 몸통 → 팔 순서로 당깁니다.', cautions: '허리를 말아 당기지 마세요.',
    img: svg('<path d="M6 36h36"/><circle cx="38" cy="30" r="5"/><path d="M14 36l6-6h8"/><path d="M20 30l-6-8"/>') },
]

export const EQUIP = Object.fromEntries(EQUIPMENT.map(e => [e.id, e]))
export const CATEGORIES = { household: '집에 있는 물건', free_weight: '프리웨이트', machine: '머신', support: '보조·시설', cardio: '유산소 기구' }
export const isFacility = id => !!EQUIP[id]?.facility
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
export const WEIGHT_GEAR = ['dumbbell', 'kettlebell', 'barbell', 'ez_bar', 'cable', 'lat_pulldown', 'leg_press', 'leg_curl', 'leg_extension', 'chest_press', 'shoulder_press', 'pec_deck', 'smith', 'hack_squat', 'hip_abduction']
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
