// 운동 사전. 기존 26주 계획의 안내문(P.guide)에 추천에 필요한 속성을 붙입니다.
//   pattern   squat 하체 밀기 · hinge 엉덩이 접기 · push 상체 밀기 · pull 상체 당기기 · core 몸통 · accessory 보조 · cardio 유산소
//   region    lower · upper · both (상·하체 분할에 씀)
//   required  필수 기구. [[a, b], [c]]는 "a 또는 b" 그리고 "c"가 있어야 한다는 뜻입니다. 칸 안의 첫 기구가 기본, 나머지는 대체 가능한 기구.
//             빈 목록이면 맨몸 종목입니다. 기구 id는 equipment.js에 있습니다.
//   optional  있으면 좋은 기구(없어도 할 수 있음)
//   gear      칸마다 기본 기구(맨몸이면 ['none']). 증량 단위 계산에 씁니다.
//   level     1 초급부터 · 2 중급부터
//   areas     부담이 가는 부위. 부상 부위와 겹치면 빼고 추천
//   primary, secondary  주로 쓰는 근육과 함께 쓰는 근육(MUSCLES 키). 부위별 분할과 운동 화면 안내에 씁니다. 유산소는 비워 둡니다.
//   breathing 호흡 안내(동작 패턴별 기본 + 종목별 덧붙임), mistakes 자주 하는 실수(종목별 2~3개). 운동 화면 "자세 · 대체 동작"에 보여 줍니다.
import { P } from '../data/plan-2027.js'
import { isHousehold, isFacility } from './equipment.js'

// 집·야외 추천에 필요한 맨몸·밴드 종목. 안내문 형식은 P.guide와 같습니다.
// [이름, 시작 자세, 동작, 주의할 점, 쉬운 변형, 기구와 세팅, 대체 운동, 대체 자세, 준비 연습, 마무리, 반복, 부위]
const EXTRA = [
  ['의자 스쿼트', '벽에 고정한 튼튼한 의자 앞에 서서 발을 어깨너비로 둔다.', '엉덩이를 뒤로 보내며 의자에 가볍게 앉았다가 발 전체로 밀어 일어선다.', '무릎이 안으로 모이거나 뒤꿈치가 뜨면 깊이를 줄인다. 앉을 때 털썩 내려앉지 않는다.', '손으로 무릎이나 팔걸이를 짚고 일어서기', '등받이가 벽에 닿게 둔 의자', '벽 기대 반쯤 앉기', '등을 벽에 대고 무릎을 조금만 굽혔다 편다.', '제자리 걷기 1분 → 의자 앉았다 일어나기 5회', '벽을 짚고 허벅지 앞쪽을 가볍게 늘린다.', '8~12회', '허벅지·엉덩이'],
  ['벽 푸시업', '벽에서 한 걸음 떨어져 손을 어깨높이·어깨너비로 벽에 댄다.', '몸을 한 줄로 유지하며 가슴을 벽 쪽으로 보냈다가 손바닥으로 밀어 돌아온다.', '허리가 처지거나 어깨가 귀 쪽으로 올라가면 벽에 더 가까이 선다. 손목이 아프면 멈춘다.', '벽에 더 가까이 서서 짧게 밀기', '미끄럽지 않은 벽', '책상 짚고 푸시업', '튼튼한 책상 가장자리를 짚고 같은 동작을 한다.', '팔 돌리기 10회 → 벽 짚고 가볍게 밀기 5회', '문틀을 짚고 가슴 앞쪽을 가볍게 늘린다.', '8~12회', '가슴·팔 뒤'],
  ['밴드 로우', '발바닥에 밴드를 걸고 앉거나, 튼튼한 고정점에 밴드를 걸고 선다.', '가슴을 펴고 팔꿈치를 몸 옆으로 당겨 어깨뼈를 모았다가 천천히 돌아간다.', '허리를 뒤로 젖혀 당기지 않는다. 밴드가 낡거나 찢어졌으면 쓰지 않는다.', '밴드를 짧게 잡지 않고 느슨하게 당기기', '저항 밴드 · 단단한 고정점', '수건 당기기', '양손으로 수건 끝을 잡고 서로 반대로 당기며 어깨뼈를 모은다.', '어깨 으쓱 내리기 10회 → 가벼운 밴드 당기기 5회', '팔을 앞으로 모아 등 위쪽을 둥글게 늘린다.', '10~15회', '등'],
  ['트레드밀 걷기', '트레드밀 손잡이 옆에 서서 안전 클립을 옷에 건다.', '느린 속도로 시작해 대화할 수 있는 속도로 걷는다. 끝 5분은 속도를 낮춘다.', '손잡이에 매달려 걷지 않는다. 어지러우면 정지 버튼을 누르고 내려온다.', '경사 없이 시속 3~4km', '트레드밀 · 안전 클립', '평지 걷기', '밖이나 실내 복도를 같은 시간 걷는다.', '천천히 걷기 3분', '종아리와 허벅지 앞쪽을 가볍게 늘린다.', '', '심폐·하체'],
  ['케틀벨 데드리프트', '발을 어깨너비로 벌리고 발 사이에 케틀벨을 둔다.', '등을 평평하게 유지하며 엉덩이를 뒤로 보내 손잡이를 잡고, 엉덩이를 앞으로 밀어 일어선다.', '허리가 둥글게 말리거나 무릎이 먼저 앞으로 나가면 무게를 줄인다.', '받침 위에 케틀벨을 올려 높이를 높이기', '케틀벨이나 덤벨 하나', '벽 힙힌지', '벽을 등지고 엉덩이로 벽을 찍는 연습을 한다.', '빈손 힙힌지 8회', '허벅지 뒤쪽을 가볍게 늘린다.', '8~12회', '엉덩이·허벅지 뒤'],
  ['덤벨 원암 로우', '한 손과 같은 쪽 무릎을 의자에 대고 반대 손에 덤벨을 든다.', '등을 평평하게 유지하며 팔꿈치를 엉덩이 쪽으로 당겼다가 천천히 내린다.', '몸통이 돌아가거나 허리가 말리면 무게를 줄인다.', '서서 의자를 짚고 가벼운 무게로 당기기', '덤벨 · 튼튼한 의자나 벤치', '밴드 로우', '밴드를 고정점에 걸고 한 팔씩 당긴다.', '빈손으로 같은 동작 8회', '팔을 앞으로 모아 등 위쪽을 둥글게 늘린다.', '8~12회', '등'],
]

export const GUIDES = [...P.guide, ...EXTRA]

// 이름 → [pattern, region, required, level, areas, reps, small(작은 근육), optional]
const META = {
  '레그프레스': ['squat', 'lower', [['leg_press']], 1, ['knee'], '8~12회'],
  '체스트프레스': ['push', 'upper', [['chest_press']], 1, ['shoulder'], '8~12회'],
  '시티드 케이블 로우': ['pull', 'upper', [['cable']], 1, ['back'], '8~12회'],
  '레그컬': ['hinge', 'lower', [['leg_curl']], 1, ['knee'], '10~15회'],
  '데드버그': ['core', 'both', [], 1, [], '좌우 각 6~10회', false, ['mat']],
  '벤치 스쿼트': ['squat', 'lower', [['bench', 'chair']], 1, ['knee'], '8~12회'],
  '인클라인 체스트프레스': ['push', 'upper', [['chest_press']], 1, ['shoulder'], '8~12회'],
  '랫풀다운': ['pull', 'upper', [['lat_pulldown', 'cable']], 1, ['shoulder'], '8~12회'],
  '글루트 브리지': ['hinge', 'lower', [], 1, ['back'], '10~15회', false, ['mat']],
  '버드독': ['core', 'both', [], 1, [], '좌우 각 6~10회', false, ['mat']],
  '평지 걷기': ['cardio', 'both', [], 1, [], '', false, ['treadmill']],
  '실내 자전거': ['cardio', 'both', [['bike']], 1, ['knee'], ''],
  '트레드밀 걷기': ['cardio', 'both', [['treadmill']], 1, [], ''],
  '고블릿 스쿼트': ['squat', 'lower', [['dumbbell', 'kettlebell']], 1, ['knee', 'back'], '8~12회'],
  '힙쓰러스트': ['hinge', 'lower', [['bench', 'chair'], ['dumbbell', 'kettlebell']], 2, ['back'], '8~12회'],
  '케틀벨 데드리프트': ['hinge', 'lower', [['kettlebell', 'dumbbell']], 1, ['back'], '8~12회'],
  '덤벨 레터럴 레이즈': ['accessory', 'upper', [['dumbbell', 'band']], 1, ['shoulder'], '10~15회', true],
  '스탠딩 카프 레이즈': ['accessory', 'lower', [], 1, ['ankle'], '10~15회', true, ['dumbbell']],
  '벽 힙힌지': ['hinge', 'lower', [], 1, ['back'], '8~10회'],
  '리버스 펙덱': ['accessory', 'upper', [['pec_deck', 'cable']], 1, ['shoulder'], '10~15회', true],
  '덤벨 컬': ['accessory', 'upper', [['dumbbell', 'band']], 1, ['elbow'], '10~15회', true],
  '케이블 푸시다운': ['accessory', 'upper', [['cable', 'band']], 1, ['elbow'], '10~15회', true],
  '팔로프 프레스': ['core', 'both', [['cable', 'band']], 1, [], '좌우 6~10회'],
  '머신 숄더프레스': ['push', 'upper', [['shoulder_press']], 2, ['shoulder'], '8~12회'],
  '의자 스쿼트': ['squat', 'lower', [['chair']], 1, ['knee'], '8~12회'],
  '벽 푸시업': ['push', 'upper', [], 1, ['shoulder', 'elbow'], '8~12회'],
  '밴드 로우': ['pull', 'upper', [['band']], 1, ['back'], '10~15회'],
  '덤벨 원암 로우': ['pull', 'upper', [['dumbbell'], ['bench', 'chair']], 1, ['back'], '8~12회'],
}

/** 근육 이름. 운동 해부학의 일반적인 분류를 쉬운 말로 씁니다. */
export const MUSCLES = { chest: '가슴', back: '등', shoulders: '어깨', biceps: '이두(팔 앞)', triceps: '삼두(팔 뒤)', quads: '허벅지 앞', hamstrings: '허벅지 뒤', glutes: '엉덩이', calves: '종아리', core: '몸통' }

// 이름 → [주로 쓰는 근육, 함께 쓰는 근육]
const MUSCLE_MAP = {
  '레그프레스': [['quads', 'glutes'], ['hamstrings']],
  '체스트프레스': [['chest'], ['triceps', 'shoulders']],
  '시티드 케이블 로우': [['back'], ['biceps', 'shoulders']],
  '레그컬': [['hamstrings'], ['calves']],
  '데드버그': [['core'], []],
  '벤치 스쿼트': [['quads', 'glutes'], ['hamstrings', 'core']],
  '인클라인 체스트프레스': [['chest'], ['shoulders', 'triceps']],
  '랫풀다운': [['back'], ['biceps']],
  '글루트 브리지': [['glutes'], ['hamstrings', 'core']],
  '버드독': [['core'], ['glutes']],
  '고블릿 스쿼트': [['quads', 'glutes'], ['core', 'hamstrings']],
  '힙쓰러스트': [['glutes'], ['hamstrings']],
  '케틀벨 데드리프트': [['glutes', 'hamstrings'], ['back', 'core']],
  '덤벨 레터럴 레이즈': [['shoulders'], []],
  '스탠딩 카프 레이즈': [['calves'], []],
  '벽 힙힌지': [['hamstrings', 'glutes'], ['back']],
  '리버스 펙덱': [['shoulders'], ['back']],
  '덤벨 컬': [['biceps'], []],
  '케이블 푸시다운': [['triceps'], []],
  '팔로프 프레스': [['core'], []],
  '머신 숄더프레스': [['shoulders'], ['triceps']],
  '의자 스쿼트': [['quads', 'glutes'], ['hamstrings']],
  '벽 푸시업': [['chest'], ['triceps', 'shoulders']],
  '밴드 로우': [['back'], ['biceps']],
  '덤벨 원암 로우': [['back'], ['biceps']],
}

// 호흡 [제품 규칙]: 힘을 쓸 때 내쉬고 돌아올 때 들이마시며 숨을 오래 참지 않습니다(숨 참기는 혈압을 크게 올림).
const BREATH = {
  lift: '힘을 줄 때(밀거나 당기거나 일어설 때) 내쉬고, 천천히 돌아올 때 들이마셔요. 숨을 오래 참지 마세요.',
  core: '자세를 버티는 동안 숨을 참지 말고 짧게 내쉬며 고르게 쉬어요.',
  cardio: '짧게 말할 수 있을 만큼만 숨이 차게 해요. 말을 못 할 만큼 차면 속도를 줄여요.',
}

// 이름 → 자주 하는 실수
const MISTAKES = {
  '레그프레스': ['무릎이 안쪽으로 모인다', '내릴 때 엉덩이가 들리며 허리가 말린다', '밀어낸 끝에서 무릎을 끝까지 펴서 잠근다'],
  '체스트프레스': ['어깨가 앞으로 말리며 귀 쪽으로 올라간다', '반동으로 밀어낸다'],
  '시티드 케이블 로우': ['몸통을 뒤로 젖히며 당긴다', '어깨가 귀 쪽으로 올라간다'],
  '레그컬': ['엉덩이가 패드에서 들린다', '내릴 때 힘을 빼고 툭 떨어뜨린다'],
  '데드버그': ['허리가 바닥에서 뜬다', '팔다리를 너무 빨리 움직인다'],
  '벤치 스쿼트': ['무릎이 안쪽으로 모인다', '뒤꿈치가 들린다', '의자에 털썩 앉는다'],
  '인클라인 체스트프레스': ['어깨가 앞으로 말리며 귀 쪽으로 올라간다', '허리를 크게 젖혀 민다'],
  '랫풀다운': ['몸을 뒤로 크게 젖혀 당긴다', '바를 목 뒤로 당긴다', '어깨를 으쓱 올린 채 당긴다'],
  '글루트 브리지': ['엉덩이 대신 허리를 젖혀 올린다', '발이 엉덩이에서 너무 멀거나 가깝다'],
  '버드독': ['팔다리를 들 때 골반이 돌아간다', '허리가 아래로 처진다'],
  '고블릿 스쿼트': ['무릎이 안쪽으로 모인다', '상체가 너무 앞으로 숙여진다', '뒤꿈치가 들린다'],
  '힙쓰러스트': ['끝에서 허리를 젖힌다', '턱이 들리며 목이 젖혀진다'],
  '케틀벨 데드리프트': ['허리가 둥글게 말린다', '엉덩이를 뒤로 빼지 않고 무릎만 굽힌다'],
  '덤벨 레터럴 레이즈': ['어깨를 으쓱 올린다', '몸을 흔들어 반동으로 든다'],
  '스탠딩 카프 레이즈': ['튕기듯 빠르게 반복한다', '뒤꿈치를 끝까지 내리지 않는다'],
  '벽 힙힌지': ['허리가 둥글게 말린다', '엉덩이 대신 무릎을 많이 굽힌다'],
  '리버스 펙덱': ['어깨를 으쓱 올린다', '팔꿈치를 너무 굽혀 팔로 당긴다'],
  '덤벨 컬': ['팔꿈치가 앞으로 움직인다', '몸을 젖혀 반동으로 든다'],
  '케이블 푸시다운': ['팔꿈치가 몸에서 떨어져 움직인다', '상체를 숙여 몸무게로 누른다'],
  '팔로프 프레스': ['밀어낼 때 몸통이 케이블 쪽으로 돌아간다', '숨을 참는다'],
  '머신 숄더프레스': ['허리를 젖혀 민다', '반동으로 밀어 올린다'],
  '의자 스쿼트': ['무릎이 안쪽으로 모인다', '의자에 털썩 앉는다'],
  '벽 푸시업': ['엉덩이가 처지거나 들린다', '팔꿈치가 옆으로 크게 벌어진다'],
  '밴드 로우': ['어깨를 으쓱 올린다', '몸통을 뒤로 젖히며 당긴다'],
  '덤벨 원암 로우': ['당길 때 몸통이 돌아간다', '허리가 둥글게 말린다'],
  '평지 걷기': ['처음부터 빠르게 걷는다', '시선을 발끝에 두고 등을 구부린다'],
  '실내 자전거': ['안장이 낮아 무릎이 많이 굽혀진다', '처음부터 저항을 높게 둔다'],
  '트레드밀 걷기': ['손잡이에 몸무게를 싣고 걷는다', '처음부터 속도나 경사를 높게 둔다'],
}

export const EXERCISES = GUIDES.map(g => {
  const [pattern, region, required, level, areas, reps, small = false, optional = []] = META[g[0]]
  const gear = required.length ? required.map(slot => slot[0]) : ['none']
  const [primary, secondary] = MUSCLE_MAP[g[0]] || [[], []]
  const breathing = pattern === 'cardio' ? BREATH.cardio : pattern === 'core' ? BREATH.core : BREATH.lift
  return { name: g[0], pattern, region, required, optional, gear, level, areas, reps, small, primary, secondary, breathing, mistakes: MISTAKES[g[0]] || [], guide: g }
})

/** "주로 쓰는 근육 가슴 · 함께 쓰는 근육 삼두(팔 뒤), 어깨". 근육 정보가 없으면 빈 문자열 */
export const muscleText = e => !e?.primary?.length ? '' : `주로 쓰는 근육 ${e.primary.map(m => MUSCLES[m]).join(', ')}${e.secondary.length ? ` · 함께 쓰는 근육 ${e.secondary.map(m => MUSCLES[m]).join(', ')}` : ''}`

export const byName = name => EXERCISES.find(e => e.name === name)

export const PATTERNS = { squat: '하체 밀기', hinge: '엉덩이 접기', push: '상체 밀기', pull: '상체 당기기', core: '몸통', accessory: '보조', cardio: '유산소' }
export const AREAS = { knee: '무릎', back: '허리', shoulder: '어깨', elbow: '팔꿈치·손목', ankle: '발목' }
export { PLACES } from './equipment.js'

/** 맨몸 종목인지(필수 기구 없음) */
export const isBodyweight = e => !e.required.length

/**
 * 필수 기구를 채우는 방법. 칸마다 사용 가능한 첫 기구를 고릅니다. 하나라도 못 채우면 null.
 * mode 'bodyweight'면 집에 흔한 물건(의자 등)만, 'equipment'면 실제 운동기구를 하나 이상 써야 합니다.
 */
/** 환경에 없어 채우지 못한 칸. 칸마다 필요한 기구 id(그중 하나만 있으면 됨). 다 있으면 빈 목록 */
export const missingGear = (e, available) => (e?.required || []).filter(slot => !slot.some(id => available.includes(id)))

export function gearFor(e, available, mode = 'mixed') {
  const pick = []
  for (const slot of e.required) {
    // 맨몸 운동 방식은 집 물건과 설치된 시설(철봉 등)만 씁니다.
    const ok = slot.filter(id => available.includes(id) && (mode !== 'bodyweight' || isHousehold(id) || isFacility(id)))
    if (!ok.length) return null
    pick.push(ok[0])
  }
  if (mode === 'equipment' && !pick.some(id => !isHousehold(id))) return null
  return pick
}

/** 빠진 이유. 'gear'(필수 기구 없음) · 'mode'(운동 방식과 맞지 않음) · 'injury' · 'excluded' · 'level' · null(가능) */
export function blockedBy(e, { available, mode = 'mixed', excluded = [], injuries = [], level = 1 }) {
  if (excluded.includes(e.name)) return 'excluded'
  if (e.areas.some(a => injuries.includes(a))) return 'injury'
  if (e.level > level) return 'level'
  if (gearFor(e, available, 'mixed') === null) return 'gear'
  if (gearFor(e, available, mode) === null) return 'mode'
  return null
}

/** 조건에 맞는 종목. 필수 기구를 채울 수 있고, 운동 방식·제외·부상 부위·난이도를 지킵니다. */
export function available(cond) {
  return EXERCISES.filter(e => blockedBy(e, cond) === null)
}
