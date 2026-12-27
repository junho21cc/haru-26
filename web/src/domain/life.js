// 생활 환경(meta.life)과 건강 제한(meta.limits). requirements.md PRF-09·PRF-10.
// 식단 추천(6-5)·예산(6-6)이 이 값을 읽습니다. 식단 추천은 직접 조리·식사할 수 있는 때·일하는 요일을 씁니다(recommend-diet.js).
// 민감 정보는 최소로: 진단명은 묻지 않고(건강 확인은 meta.health), 알레르기·피하는 음식처럼 추천에 꼭 필요한 것만 둡니다.
// 아픈 부위는 운동 환경(meta.env의 a_부위)에 이미 있어 여기서 다시 받지 않습니다.

export const COOK = { none: '조리하지 않음(사 먹거나 데우기만)', simple: '간단한 조리(15분 안쪽)', full: '직접 요리 가능' }
/** 식단 추천의 하루 식비 기준 */
export const BUDGET_MODES = { fixed: '매일 같은 금액(월 식비 ÷ 30)', left: '이번 달 남은 식비 ÷ 남은 날' }
export const DIETS = { none: '제한 없음', vegetarian: '채식(유제품·달걀 허용)', vegan: '비건', pescatarian: '페스코(생선 허용)', noPork: '돼지고기 제외', lowSodium: '저염' }
export const MEALS = { breakfast: '아침', lunch: '점심', dinner: '저녁', snack: '간식' }
/** 식품 알레르기 표시 대상(식품 등의 표시기준). 직접 쓴 항목도 받습니다. */
export const ALLERGENS = ['난류', '우유', '메밀', '땅콩', '대두', '밀', '고등어', '게', '새우', '돼지고기', '복숭아', '토마토', '아황산류', '호두', '닭고기', '쇠고기', '오징어', '조개류', '잣']

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** 쉼표·줄바꿈으로 나눈 목록. 앞뒤 공백을 빼고 겹친 것은 하나로, 최대 50개 */
export function listFrom(text) {
  const out = []
  for (const x of String(text || '').split(/[,，、\n]/)) {
    const v = x.trim().slice(0, 40)
    if (v && !out.includes(v)) out.push(v)
  }
  return out.slice(0, 50)
}

/** 알레르기 목록: 체크한 표시 대상 + 직접 쓴 항목. 추천에서 반드시 먼저 빼야 하는 식품 */
export function allergiesOf(limits = {}) {
  return [...new Set([...ALLERGENS.filter(a => limits['al_' + a]), ...listFrom(limits.allergyOther)])]
}

/** 생활 환경 입력의 문제. 빈 칸은 미입력이라 문제가 아닙니다. 결과 [문구] */
export function lifeProblems(life = {}) {
  const out = []
  for (const k of ['wake', 'sleep']) if (life[k] && !TIME.test(life[k])) out.push('시각은 00:00 형식으로 입력해 주세요.')
  for (const [k, t] of [['foodBudget', '월 식비'], ['livingBudget', '월 생활비']]) {
    if (life[k] === undefined || life[k] === '') continue
    const v = Number(life[k])
    if (!(Number.isInteger(v) && v >= 0 && v <= 100000000)) out.push(t + ' 예산은 0~1억 원 사이 정수로 입력해 주세요.')
  }
  if (Number(life.foodBudget) > Number(life.livingBudget) && life.livingBudget) out.push('월 식비가 월 생활비보다 커요. 생활비에 식비가 포함되는지 확인해 주세요.')
  return [...new Set(out)]
}

/** 식사할 수 있는 때로 고른 기본 끼니 id. 아무것도 고르지 않았으면 null(제한 없음) */
export function mealSlotsOf(life = {}) {
  if (!Object.keys(MEALS).some(k => life['m_' + k])) return null
  return ['breakfast', 'lunch', 'dinner'].flatMap((k, i) => (life['m_' + k] ? ['meal' + i] : []))
}

/** 일하는 요일 [0(월)..6(일)], dates.js WEEKDAYS 순서 */
export const workdaysOf = (life = {}) => [0, 1, 2, 3, 4, 5, 6].filter(d => life['w' + d])
