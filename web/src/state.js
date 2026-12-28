// 화면이 함께 쓰는 상태. 저장은 main.js가 맡고, 화면 모듈은 읽기만 합니다.
import { P } from './data/plan-2027.js'
import { versionsOf, timeline, resolve, row, exRows, legacyDates, effective } from './domain/plan.js'

export { P, legacyDates }
/** 앱의 날짜 축. 계획 버전이 바뀌면 setPlans()가 내용을 바꿉니다(배열 자체는 그대로). */
export const dates = []
/** 날짜별 운동 이름 목록. 지난 기록을 찾을 때 씁니다. */
export const exByDate = {}
export const titles = ['홈', '운동', '식단', '지출', '분석']

export const S = {
  days: {},      // { 'YYYY-MM-DD': { 필드: 값 } }
  meta: {},      // 날짜에 속하지 않는 값: 장보기 체크, 월 계획, 마지막 백업일, 내 정보
  plans: [],     // 저장한 계획 버전. 비어 있으면 기존 26주 계획
  items: {},     // 엔티티 문서 { '{종류}:{id}': { 필드: 값 } } (domain/entities.js)
  versions: [],  // 기존 계획을 포함한 버전 목록
  sys: {},       // 스키마 버전, 이전 정보
  today: '', start: 0, i: 0, tab: 0, health: false, weekOpen: false,
  saveState: 'saved',
  // 계획 화면
  planMode: 'calendar', calMonth: '', pick: '', swapFrom: '', pending: [], scope: 'day', reco: null, draftPreview: false,
  // 대체 운동 찾기: { j: 종목 순서, reason }
  subst: null,
  foodQuery: '',   // 식단 화면 내 식품 찾기
  foodEdit: null,  // 고치는 식품 키 또는 'new'
  foodManage: false,
  foodDraft: null,   // 새 식품 편집 칸에 미리 채울 값(공공 DB 결과)
  invMin: null,      // 최소 수량을 정하는 식품 키('' 고르기 전, null 닫힘)
  invAdd: false,     // 재고 넣기 칸 열림
  foodSlot: '',      // 먹은 음식을 넣을 끼니 id('' = 정하지 않음)
  dietDay: null,     // 내 식단 편집 요일 0(월)~6(일), null이면 보는 날의 요일
  dietEdit: false,   // 내 식단 편집 칸 열림
  slotEdit: false,   // 끼니 설정 칸 열림
  dietFood: null,    // 내 식단에 넣을 식품 키
  dietSlot: null,    // 내 식단에 넣을 끼니
  shopCheckout: null, // 장보기 완료 칸을 연 목록 키
  recDraft: null,    // 식단 추천 초안 { day, result }
  recipeEdit: null,  // 고치는 레시피 키 또는 'new'
  recipeDraft: null, // 레시피 편집 초안 { name, servings, cooked, steps, items }
  recipeFood: null,  // 레시피에 넣을 재료 식품 키
  publicFoods: null,  // 공공 DB 검색 { q, status, items, verified, stale, message }
  txnDraft: null,  // 생활비 입력 초안 (domain/ledger.js emptyDraft)
  receipts: new Set(), // 이 기기에 영수증 사진이 있는 거래 키 (storage/files.js, 동기화하지 않음)
  receiptsOk: false,   // 영수증 저장소를 열 수 있는지
  receiptView: null,   // 펼친 영수증 { key, url, at }
  scan: false,         // 바코드 찍는 중
  txnEdit: null,   // 고치는 거래 키
  // 통계 기간, 휴식 타이머
  period: 'month', custom: {}, timerEnd: 0,
  // 서버 동기화: available(이 주소에 API가 있는지, 확인 전 null), me(로그인 정보), status, lastSync
  // offline(서버에 연결하지 못함), auth.mode(가입·로그인 화면: login | signup)
  server: { available: null, offline: false, me: null, location: null, status: '', lastSync: '' },
  auth: { mode: 'login' },
  syncState: null,
  reminders: null, // 기록 알림 { settings, permission } (이 기기에만 저장, domain/reminders.js)
  // 선택한 날짜에서 계산하는 값
  r: null, d: null, day: null, w: 0, m: 0, meal: null, ex: [],
}

export function setPlans(stored) {
  S.plans = stored || []
  S.versions = versionsOf(S.plans)
  dates.splice(0, dates.length, ...timeline(S.versions))
  months.splice(0, months.length, ...new Set(dates.map(d => d.slice(0, 7))))
  for (const k of Object.keys(exByDate)) delete exByDate[k]
  for (const d of dates) refreshEx(d)
}

/** 날짜의 운동 이름 목록을 다시 만듭니다(오늘만 바꾼 종목 반영). */
export function refreshEx(d) {
  const day = dayOf(d)
  if (day?.items.length) exByDate[d] = day.items.map(i => i.name)
  else delete exByDate[d]
}

/** 날짜의 계획. 그날 기록에서 오늘만 바꾼 종목을 반영합니다. */
export const dayOf = d => effective(resolve(S.versions, d)?.day, S.days[d]) || null
/** 오늘만 바꾸기 전 원래 계획 */
export const planOf = d => resolve(S.versions, d)?.day || null
/** 통계·제안 계산에 넘기는 값 */
export const ctx = () => ({ dates, dayOf, days: S.days, today: S.today, items: S.items })

/** j번째 날의 기록. 없으면 빈 객체(저장하지 않음) */
export const entry = j => S.days[dates[j]] || {}
/** j번째 날의 계획. 계획이 없는 날이면 null */
export const dayAt = j => dayOf(dates[j])
/** j번째 날을 기존 화면이 읽는 행 형식으로 */
export const rowAt = j => row(dayAt(j), dates[j], j)
export const isWorkoutDay = j => ['strength', 'cardio'].includes(dayAt(j)?.type)

/** 선택한 날짜에 맞춰 계산 값을 갱신합니다. */
export function select() {
  const i = S.i
  S.day = dayAt(i)
  S.r = row(S.day, dates[i], i)
  S.d = S.days[dates[i]] || {}
  S.w = Math.floor(i / 7)
  S.m = mon(i)
  S.meal = P.food[i % 7]
  S.ex = exRows(S.day, dates[i])
}

/** 날짜 축에 든 달 ['YYYY-MM']. setPlans()가 채웁니다. */
export const months = []
/** j번째 날이 든 달의 순서(0부터) */
export const mon = j => months.indexOf(dates[j].slice(0, 7))
/** 그 달의 기존 계획 예산 [달 이름, 장보기, 프로틴, 헬스장, 주거, 합계]. 계획의 n번째 달이 n번째 줄을 쓰고, 그 뒤의 달은 금액이 빈칸입니다. */
export const budgetRow = (m = S.m) => [`${+months[m].slice(5)}월`, ...(P.budget[m] || Array(6).fill('')).slice(1)]
/** 가족 요약 "다음 계획"의 meta 키. 2027년 1~6월은 예전 키(plan0~5)를 그대로 씁니다. */
export const noteKey = (m = S.m) => (/^2027-0[1-6]$/.test(months[m]) ? 'plan' + (+months[m].slice(5) - 1) : 'plan' + months[m].replace('-', ''))
