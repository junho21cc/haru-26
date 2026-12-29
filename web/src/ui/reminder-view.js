// 내 정보 화면의 기록 알림 설정과, 화면 아래에 뜨는 알림 띠. 규칙은 domain/reminders.js
import { S } from '../state.js'
import { esc } from './html.js'
import { REMINDERS } from '../domain/reminders.js'

const PERMISSION = {
  granted: '다른 창이나 앱을 보고 있을 때는 이 기기의 알림으로도 알려 줘요.',
  denied: '이 브라우저에서 알림이 막혀 있어 앱 화면 안에서만 알려 줘요. 기기 알림도 받으려면 브라우저의 사이트 설정에서 알림을 허용해 주세요.',
  default: '',
  none: '이 브라우저는 기기 알림을 지원하지 않아 앱 화면 안에서만 알려 줘요.',
}

export function reminderCard() {
  const r = S.reminders
  if (!r) return ''
  return `<h2 id=reminders>기록 알림</h2><div class=card><p class=sub><b>하루씩을 열어 둔 동안에만</b> 알려요. 앱을 닫거나 휴대폰이 앱을 멈추면 울리지 않아요. 이미 기록했으면 알리지 않아요.</p>
${REMINDERS.map(x => `<div class="row remind"><label class=ask><input type=checkbox data-remind-on="${x.id}" ${r.settings[x.id].on ? 'checked' : ''}>${x.name}</label><input type=time data-remind-time="${x.id}" value="${esc(r.settings[x.id].time)}" aria-label="${x.name} 알림 시각"></div>`).join('')}
${PERMISSION[r.permission] ? `<p class=sub>${PERMISSION[r.permission]}</p>` : ''}${r.permission === 'default' ? '<button class="soft wide" data-action="remind-permit">이 기기의 알림도 켜기</button>' : ''}
<button class="soft wide" data-action="remind-test">시험 알림 보내기</button>
<p class=sub>이 설정은 이 기기에만 저장돼요. 정한 시각에서 3시간이 지나면 그날은 알리지 않아요. 계획이 없는 날에는 알리지 않고, 쉬는 날에는 운동 알림을 보내지 않아요.</p></div>
<div class=card><b>앱을 닫아도 받기 · 휴대폰 캘린더</b><p class=sub>위에서 켠 알림을 되풀이되는 일정 파일로 받아 휴대폰 캘린더에 한 번 넣으면, 하루씩을 닫아도 캘린더가 알려 줘요. 운동은 운동하는 요일에만, 계획의 마지막 날까지 넣어요.</p>
<button class="soft wide" data-action="remind-calendar">캘린더 파일 받기</button>
<details><summary>넣는 방법과 알아 둘 점</summary><p class=sub>1. 받은 파일(haru-reminders.ics)을 휴대폰에서 열어 캘린더에 추가해요. 컴퓨터에서 받았다면 휴대폰으로 옮겨요.<br>2. 휴대폰에서 열리지 않으면 컴퓨터의 Google 캘린더 → 설정 → 가져오기에 넣어도 돼요.<br>3. 넣은 뒤 일정을 하나 열어 <b>알림이 켜져 있는지</b> 확인해요. 캘린더 앱에 따라 알림이 빠질 수 있어요.</p>
<p class=sub>캘린더는 이미 기록한 날에도 울려요. 시각이나 계획을 바꾸면 캘린더에서 예전 일정을 지우고 파일을 다시 넣어 주세요.</p>
<p class=sub>일정에는 제목과 시각만 있고 기록 값은 없어요. 캘린더가 Google이나 iCloud와 동기화되면 이 제목과 시각도 함께 올라가요.</p></details></div>`
}

export const reminderBar = list => list.map(x => `<div class=row><span class=grow>${esc(x.text)}</span><button class="small" data-action="remind-go" data-id="${x.id}">기록하기</button><button class="small" data-action="remind-close" data-id="${x.id}" aria-label="${x.name} 알림 닫기">닫기</button></div>`).join('')
