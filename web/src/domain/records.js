// 기록 계산. 하루 기록은 { 필드: 문자열 | 불리언 } 객체이고, days는 날짜를 키로 씁니다.
import { daysBetween } from './dates.js'

export const num = x => Number(String(x || 0).replaceAll(',', ''))

/** 빈 문자열과 체크 해제는 미기록과 같습니다. */
export const isFilled = v => v !== '' && v !== false && v != null

export const hasRecords = days =>
  Object.values(days).some(day => Object.values(day).some(isFilled))

export const backupAge = (last, today) => (last ? daysBetween(last, today) : null)

/** 기록이 있는데 백업한 적이 없거나 7일 이상 지났으면 true */
export function needsBackup(days, last, today) {
  if (!hasRecords(days)) return false
  const age = backupAge(last, today)
  return age === null || age >= 7
}

/** 운동 배정표([날짜, 이름, 세트, 반복])를 날짜별 운동 이름 목록으로 */
export function exercisesByDate(ex) {
  const map = {}
  for (const [date, name] of ex) (map[date] ??= []).push(name)
  return map
}

/** index 이전 날짜에서 같은 운동의 마지막 세트 기록. 키는 w{종목순서}{세트}, r{종목순서}{세트} */
export function lastSets({ dates, byDate, days, index, name, maxSets = 3 }) {
  for (let j = index - 1; j >= 0; j--) {
    const k = (byDate[dates[j]] || []).indexOf(name)
    if (k < 0) continue
    const e = days[dates[j]] || {}
    const sets = []
    for (let s = 0; s < maxSets; s++) {
      const w = e['w' + k + s], r = e['r' + k + s]
      if (w || r) sets.push([w || '', r || ''])
    }
    if (sets.length) return { index: j, sets }
  }
  return null
}

/** 휴식일이 아니고 운동 시간이 0보다 크면 출석 */
export const isDone = (entry, dayType) => num(entry.min) > 0 && dayType !== '휴식'
