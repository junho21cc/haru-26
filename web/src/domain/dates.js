// 날짜 계산. DOM과 저장소를 모르는 순수 함수입니다.

/** 한국 시간 기준 날짜(YYYY-MM-DD) */
export const kstDate = (now = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now)

/** 날짜 목록에서 오늘에 해당하는 위치. 범위 밖이면 처음이나 끝 */
export function clampIndex(dates, day) {
  if (day < dates[0]) return 0
  if (day > dates[dates.length - 1]) return dates.length - 1
  const k = dates.indexOf(day)
  return k < 0 ? 0 : k
}

/** a에서 b까지 지난 일수 */
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)

/** 날짜에 n일을 더한 날짜 */
export const addDays = (date, n) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10)

/** 요일. 0 월요일 … 6 일요일 */
export const weekday = date => (new Date(Date.parse(date)).getUTCDay() + 6) % 7

export const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일']
