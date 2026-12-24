// 기록 알림(앱을 열어 둔 동안만). 언제 무엇을 알릴지 정하는 순수 함수입니다.
// 설정과 "오늘 닫은 알림"은 기기마다 따로 둡니다(동기화·백업에 넣지 않음): 알림 권한이 기기마다 다르고, 여러 기기에서 겹쳐 울리지 않게 하려고입니다.
import { dayStatus } from './log.js'
import { num } from './records.js'

/** 알림 종류. text는 잠금 화면에 보일 수 있어 기록 값은 넣지 않습니다. go는 열 화면(탭 번호). */
export const REMINDERS = [
  { id: 'weight', name: '아침 체중', time: '07:30', text: '아침 체중을 적을 시간이에요.', go: 0 },
  { id: 'workout', name: '오늘 운동', time: '19:00', text: '오늘 운동을 아직 기록하지 않았어요.', go: 1 },
  { id: 'food', name: '식단 기록 마침', time: '21:00', text: '오늘 먹은 음식을 정리하고 기록을 마칠 시간이에요.', go: 2 },
]
/** 정한 시각이 이만큼(분) 지나면 그날은 알리지 않습니다. 밤에 앱을 열었을 때 아침 알림이 쏟아지지 않게 합니다. */
export const LATE = 180

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const minutes = t => +t.slice(0, 2) * 60 + +t.slice(3)

/** 한국 시간 HH:MM */
export const kstTime = (now = new Date()) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)

/** 저장된 설정을 읽습니다. 모르는 값이나 잘못된 시각은 기본값(꺼짐)으로 둡니다. */
export function readSettings(raw) {
  const out = {}
  for (const r of REMINDERS) {
    const s = raw && typeof raw === 'object' ? raw[r.id] : null
    out[r.id] = { on: s?.on === true, time: TIME.test(s?.time) ? s.time : r.time }
  }
  return out
}

/** 오늘 이미 기록했거나 기록할 것이 없는지 */
function settled(id, entry, day, today) {
  if (id === 'weight') return num(entry.kg) > 0
  if (id === 'food') return !!entry.foodDone
  return dayStatus(entry, day, today, today) !== 'none'
}

/**
 * 지금 보여 줄 알림 목록. 켜져 있고, 시각이 지났고(LATE분 안), 아직 기록하지 않았고, 오늘 닫지 않은 것.
 * day는 오늘의 계획(계획 기간이 아니면 null → 알리지 않음), closed는 오늘 닫은 알림 id 목록.
 */
export function dueReminders({ settings, time, today, entry = {}, day, closed = [] }) {
  if (!day) return []
  const now = minutes(time)
  return REMINDERS.filter(r => {
    const s = settings[r.id]
    if (!s?.on || closed.includes(r.id)) return false
    const late = now - minutes(s.time)
    return late >= 0 && late <= LATE && !settled(r.id, entry, day, today)
  })
}
