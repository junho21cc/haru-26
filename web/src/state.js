// 화면이 함께 쓰는 상태. 저장은 main.js가 맡고, 화면 모듈은 읽기만 합니다.
import { P } from './data/plan-2027.js'
import { exercisesByDate } from './domain/records.js'

export { P }
export const dates = P.days.map(r => r[0])
export const exByDate = exercisesByDate(P.ex)
export const titles = ['홈', '운동', '식단', '지출', '분석']

export const S = {
  days: {},      // { 'YYYY-MM-DD': { 필드: 값 } }
  meta: {},      // 날짜에 속하지 않는 값: 장보기 체크, 월 계획, 마지막 백업일
  sys: {},       // 스키마 버전, 이전 정보
  today: '', start: 0, i: 0, tab: 0, health: false,
  saveState: 'saved',
  // 선택한 날짜에서 계산하는 값
  r: null, d: null, w: 0, m: 0, meal: null, ex: [],
}

/** j번째 날의 기록. 없으면 빈 객체(저장하지 않음) */
export const entry = j => S.days[dates[j]] || {}

/** 선택한 날짜에 맞춰 계산 값을 갱신합니다. */
export function select() {
  const i = S.i
  S.r = P.days[i]
  S.d = S.days[dates[i]] || {}
  S.w = Math.floor(i / 7)
  S.m = mon(i)
  S.meal = P.food[i % 7]
  S.ex = P.ex.filter(e => e[0] === S.r[0])
}

export const mon = j => Math.min(5, Number(dates[j].slice(5, 7)) - 1)
