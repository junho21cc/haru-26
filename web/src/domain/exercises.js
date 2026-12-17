// 운동 사전. 기존 26주 계획의 안내문(P.guide)에 추천에 필요한 속성을 붙입니다.
//   pattern  squat 하체 밀기 · hinge 엉덩이 접기 · push 상체 밀기 · pull 상체 당기기 · core 몸통 · accessory 보조 · cardio 유산소
//   region   lower · upper · both (상·하체 분할에 씀)
//   gear     필요한 기구. 모두 있어야 고를 수 있음. 'none'은 맨몸
//   level    1 초급부터 · 2 중급부터
//   areas    부담이 가는 부위. 부상 부위와 겹치면 빼고 추천
import { P } from '../data/plan-2027.js'

// 집·야외 추천에 필요한 맨몸·밴드 종목. 안내문 형식은 P.guide와 같습니다.
// [이름, 시작 자세, 동작, 주의할 점, 쉬운 변형, 기구와 세팅, 대체 운동, 대체 자세, 준비 연습, 마무리, 반복, 부위]
const EXTRA = [
  ['의자 스쿼트', '벽에 고정한 튼튼한 의자 앞에 서서 발을 어깨너비로 둔다.', '엉덩이를 뒤로 보내며 의자에 가볍게 앉았다가 발 전체로 밀어 일어선다.', '무릎이 안으로 모이거나 뒤꿈치가 뜨면 깊이를 줄인다. 앉을 때 털썩 내려앉지 않는다.', '손으로 무릎이나 팔걸이를 짚고 일어서기', '등받이가 벽에 닿게 둔 의자', '벽 기대 반쯤 앉기', '등을 벽에 대고 무릎을 조금만 굽혔다 편다.', '제자리 걷기 1분 → 의자 앉았다 일어나기 5회', '벽을 짚고 허벅지 앞쪽을 가볍게 늘린다.', '8~12회', '허벅지·엉덩이'],
  ['벽 푸시업', '벽에서 한 걸음 떨어져 손을 어깨높이·어깨너비로 벽에 댄다.', '몸을 한 줄로 유지하며 가슴을 벽 쪽으로 보냈다가 손바닥으로 밀어 돌아온다.', '허리가 처지거나 어깨가 귀 쪽으로 올라가면 벽에 더 가까이 선다. 손목이 아프면 멈춘다.', '벽에 더 가까이 서서 짧게 밀기', '미끄럽지 않은 벽', '책상 짚고 푸시업', '튼튼한 책상 가장자리를 짚고 같은 동작을 한다.', '팔 돌리기 10회 → 벽 짚고 가볍게 밀기 5회', '문틀을 짚고 가슴 앞쪽을 가볍게 늘린다.', '8~12회', '가슴·팔 뒤'],
  ['밴드 로우', '발바닥에 밴드를 걸고 앉거나, 튼튼한 고정점에 밴드를 걸고 선다.', '가슴을 펴고 팔꿈치를 몸 옆으로 당겨 어깨뼈를 모았다가 천천히 돌아간다.', '허리를 뒤로 젖혀 당기지 않는다. 밴드가 낡거나 찢어졌으면 쓰지 않는다.', '밴드를 짧게 잡지 않고 느슨하게 당기기', '저항 밴드 · 단단한 고정점', '수건 당기기', '양손으로 수건 끝을 잡고 서로 반대로 당기며 어깨뼈를 모은다.', '어깨 으쓱 내리기 10회 → 가벼운 밴드 당기기 5회', '팔을 앞으로 모아 등 위쪽을 둥글게 늘린다.', '10~15회', '등'],
  ['덤벨 원암 로우', '한 손과 같은 쪽 무릎을 의자에 대고 반대 손에 덤벨을 든다.', '등을 평평하게 유지하며 팔꿈치를 엉덩이 쪽으로 당겼다가 천천히 내린다.', '몸통이 돌아가거나 허리가 말리면 무게를 줄인다.', '서서 의자를 짚고 가벼운 무게로 당기기', '덤벨 · 튼튼한 의자나 벤치', '밴드 로우', '밴드를 고정점에 걸고 한 팔씩 당긴다.', '빈손으로 같은 동작 8회', '팔을 앞으로 모아 등 위쪽을 둥글게 늘린다.', '8~12회', '등'],
]

export const GUIDES = [...P.guide, ...EXTRA]

// 이름 → [pattern, region, gear, level, areas, reps, small(작은 근육)]
const META = {
  '레그프레스': ['squat', 'lower', ['machine'], 1, ['knee'], '8~12회'],
  '체스트프레스': ['push', 'upper', ['machine'], 1, ['shoulder'], '8~12회'],
  '시티드 케이블 로우': ['pull', 'upper', ['cable'], 1, ['back'], '8~12회'],
  '레그컬': ['hinge', 'lower', ['machine'], 1, ['knee'], '10~15회'],
  '데드버그': ['core', 'both', ['none'], 1, [], '좌우 각 6~10회'],
  '벤치 스쿼트': ['squat', 'lower', ['bench'], 1, ['knee'], '8~12회'],
  '인클라인 체스트프레스': ['push', 'upper', ['machine'], 1, ['shoulder'], '8~12회'],
  '랫풀다운': ['pull', 'upper', ['cable'], 1, ['shoulder'], '8~12회'],
  '글루트 브리지': ['hinge', 'lower', ['none'], 1, ['back'], '10~15회'],
  '버드독': ['core', 'both', ['none'], 1, [], '좌우 각 6~10회'],
  '평지 걷기': ['cardio', 'both', ['none'], 1, [], ''],
  '실내 자전거': ['cardio', 'both', ['bike'], 1, ['knee'], ''],
  '고블릿 스쿼트': ['squat', 'lower', ['dumbbell'], 1, ['knee', 'back'], '8~12회'],
  '힙쓰러스트': ['hinge', 'lower', ['bench', 'dumbbell'], 2, ['back'], '8~12회'],
  '덤벨 레터럴 레이즈': ['accessory', 'upper', ['dumbbell'], 1, ['shoulder'], '10~15회', true],
  '스탠딩 카프 레이즈': ['accessory', 'lower', ['none'], 1, ['ankle'], '10~15회', true],
  '벽 힙힌지': ['hinge', 'lower', ['none'], 1, ['back'], '8~10회'],
  '리버스 펙덱': ['accessory', 'upper', ['machine'], 1, ['shoulder'], '10~15회', true],
  '덤벨 컬': ['accessory', 'upper', ['dumbbell'], 1, ['elbow'], '10~15회', true],
  '케이블 푸시다운': ['accessory', 'upper', ['cable'], 1, ['elbow'], '10~15회', true],
  '팔로프 프레스': ['core', 'both', ['cable'], 1, [], '좌우 6~10회'],
  '머신 숄더프레스': ['push', 'upper', ['machine'], 2, ['shoulder'], '8~12회'],
  '의자 스쿼트': ['squat', 'lower', ['none'], 1, ['knee'], '8~12회'],
  '벽 푸시업': ['push', 'upper', ['none'], 1, ['shoulder', 'elbow'], '8~12회'],
  '밴드 로우': ['pull', 'upper', ['band'], 1, ['back'], '10~15회'],
  '덤벨 원암 로우': ['pull', 'upper', ['dumbbell'], 1, ['back'], '8~12회'],
}

export const EXERCISES = GUIDES.map(g => {
  const [pattern, region, gear, level, areas, reps, small = false] = META[g[0]]
  return { name: g[0], pattern, region, gear, level, areas, reps, small, guide: g }
})

export const byName = name => EXERCISES.find(e => e.name === name)

export const PATTERNS = { squat: '하체 밀기', hinge: '엉덩이 접기', push: '상체 밀기', pull: '상체 당기기', core: '몸통', accessory: '보조', cardio: '유산소' }
export const GEAR = { machine: '머신', cable: '케이블', dumbbell: '덤벨', bench: '벤치·튼튼한 의자', band: '저항 밴드', bike: '실내 자전거' }
export const AREAS = { knee: '무릎', back: '허리', shoulder: '어깨', elbow: '팔꿈치·손목', ankle: '발목' }
export const PLACES = { gym: '헬스장', home: '집', outdoor: '야외' }

/** 장소와 고른 기구로 쓸 수 있는 기구 목록. 헬스장은 모든 기구가 있다고 봅니다. */
export function gearAt(place, owned = []) {
  if (place === 'gym') return ['none', ...Object.keys(GEAR)]
  if (place === 'outdoor') return ['none']
  return ['none', ...owned.filter(g => g !== 'machine' && g !== 'cable')]
}

/** 조건에 맞는 종목. 기구가 모두 있어야 하고, 제외·부상 부위·난이도를 지킵니다. */
export function available({ gear, excluded = [], injuries = [], level = 1 }) {
  return EXERCISES.filter(e => e.gear.every(g => gear.includes(g)) && !excluded.includes(e.name) &&
    !e.areas.some(a => injuries.includes(a)) && e.level <= level)
}
