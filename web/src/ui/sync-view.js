// 내 정보 화면 아래의 기기 동기화 카드. 상태는 S.server(서버 확인 결과)와 S.syncState(기기의 동기화 상태)
import { S } from '../state.js'
import { esc } from './html.js'

const LABELS = { kg: '체중', fat: '체지방률', muscle: '골격근량', waist: '허리둘레', sleep: '수면', fatigue: '피로도', mood: '컨디션', pain: '통증', min: '운동 시간',
  cardio: '유산소', status: '운동 상태', foods: '먹은 음식', water: '물', note: '운동 메모', dayNote: '하루 메모', targets: '목표', profile: '내 정보', goal: '목표 설정', list: '운동 계획',
  cm: '키', birth: '생년월', sex: '성별', bodyFat: '체지방률', muscleKg: '골격근량', activity: '활동량', targetKg: '목표 체중' }
const md = d => `${+d.slice(5, 7)}월 ${+d.slice(8)}일`
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v)
const one = v => v === '' || v === false || v == null ? '빈칸' : v === true ? '예' : typeof v === 'object' ? (Array.isArray(v) ? `${v.length}개 항목` : '설정') : esc(String(v))
/** 두 값을 보여 줍니다. 묶음 값(내 정보 등)은 다른 칸만 골라 보여 줍니다. */
function show(local, server) {
  if (!plain(local) || !plain(server)) return [one(local), one(server)]
  const keys = [...new Set([...Object.keys(local), ...Object.keys(server)])].filter(k => JSON.stringify(local[k]) !== JSON.stringify(server[k]))
  const text = o => keys.slice(0, 4).map(k => `${LABELS[k] || esc(k)} ${one(o[k])}`).join(', ') + (keys.length > 4 ? ` 외 ${keys.length - 4}개` : '')
  return [text(local), text(server)]
}

export const conflictLabel = c => (c.kind === 'day' ? md(c.key) + ' ' : c.kind === 'meta' ? '설정 · ' : '') + (LABELS[c.field] || esc(c.field))

const STATUS = { synced: '동기화됨', offline: '연결 안 됨 · 다시 연결되면 보내요', login: '다시 로그인해야 해요', consent: '서버 저장 동의가 필요해요', error: '동기화하지 못했어요 · 잠시 뒤 다시 시도해요', syncing: '동기화 중' }

export function syncCard() {
  const sv = S.server, st = S.syncState
  if (sv.available === null) return '<h2 id=sync>기기 동기화</h2><div class=card><p class=sub>서버를 확인하는 중이에요.</p></div>'
  if (!sv.available) return `<h2 id=sync>기기 동기화</h2><div class=card><p class=sub>이 주소에서는 동기화를 쓸 수 없어요. 기록은 이 기기에만 있으니 백업 파일로 옮기세요.</p></div>`
  if (!sv.me) return `<h2 id=sync>기기 동기화</h2><div class=card><p class=sub>서버에 연결하지 못했어요. 기록은 이 기기에 저장되고, 연결되면 보내요.</p><button class="soft wide" data-action="auth-retry">다시 연결</button></div>`
  const c = sv.me.consents || {}, v = sv.me.consentVersion
  if (c.health?.version !== v || c.overseas?.version !== v) {
    return `<h2 id=sync>기기 동기화</h2><div class=card><p><b>${esc(sv.me.username)}</b>로 로그인했어요. 서버에 보관하려면 두 가지 동의가 필요해요.</p>
<label class=ask><input type=checkbox id=consent-health ${c.health?.version === v ? 'checked' : ''}>건강정보(체중·체성분·운동·식단·통증 기록)를 서버에 보관하는 데 동의해요. 개인정보 보호법의 민감정보예요.</label>
<label class=ask><input type=checkbox id=consent-overseas ${c.overseas?.version === v ? 'checked' : ''}>기록이 Neon(싱가포르)의 데이터베이스와 Cloudflare를 거쳐 국외에서 처리되는 데 동의해요.</label>
<p class=sub>동의하지 않아도 이 기기에서는 계속 쓸 수 있어요. 철회하면 서버로 더 보내지 않아요. 서버의 기록을 지우려면 계정을 삭제하세요.</p>
<button class="primary wide" data-action="sync-consent">동의하고 동기화 시작</button><button class="soft wide" data-action="sync-logout">로그아웃</button></div>`
  }
  const waiting = st.outbox.reduce((n, o) => n + Object.keys(o.changes).length, 0)
  const conflicts = st.conflicts.length ? `<div class="card warn"><b>두 기기에서 다르게 바뀐 값 ${st.conflicts.length}개</b><p class=sub>어느 값을 남길지 골라 주세요. 고르기 전에는 이 기기 값을 그대로 둬요.</p>${st.conflicts.slice(0, 20).map((x, n) => `<div class=line><div class=grow><b>${conflictLabel(x)}</b><br><small>이 기기 ${show(x.local, x.server)[0]} · 서버 ${show(x.local, x.server)[1]}</small></div></div><div class=grid><button class="soft small" data-action="conflict-pick" data-n="${n}" data-pick="local">이 기기 값</button><button class="soft small" data-action="conflict-pick" data-n="${n}" data-pick="server">서버 값</button></div>`).join('')}${st.conflicts.length > 1 ? '<div class=grid><button class=soft data-action="conflict-all" data-pick="local">모두 이 기기 값</button><button class=soft data-action="conflict-all" data-pick="server">모두 서버 값</button></div>' : ''}</div>` : ''
  return `<h2 id=sync>기기 동기화</h2><div class=card><div class=row><b>${esc(sv.me.username)}</b><span class=tag>${STATUS[sv.status] || '대기'}</span></div>${waiting ? `<p class=sub>보낼 기록 ${waiting}개</p>` : ''}${sv.lastSync ? `<p class=sub>마지막 동기화 ${esc(sv.lastSync)}</p>` : ''}<button class="soft wide" data-action="sync-now">지금 동기화</button>
<details><summary>내 서버 데이터</summary><a class="soft wide" href="/api/v1/export" download="haru-server.json">서버 데이터 내려받기</a><button class="soft wide" data-action="sync-revoke">동의 철회(서버로 보내기 멈춤)</button><button class="soft wide" data-action="sync-logout">로그아웃</button></details>
<details><summary>비밀번호 변경</summary><label class=field>지금 비밀번호<input id=pw-current type=password autocomplete=current-password maxlength=72></label><label class=field>새 비밀번호(10자 이상)<input id=pw-next type=password autocomplete=new-password maxlength=72></label><button class="soft wide" data-action="pw-change">비밀번호 바꾸기</button><p class=sub>바꾸면 다른 기기는 로그아웃돼요.</p></details>
<details><summary>계정 삭제</summary><label class=field>본인 확인용 비밀번호<input id=delete-pw type=password autocomplete=current-password maxlength=72></label><button class="soft wide" data-action="sync-delete">계정과 서버 기록 삭제</button><p class=sub>서버 기록은 바로 지워지고, Neon 복원 기간(최대 6시간) 뒤에는 되살릴 수 없어요. 이 기기의 기록을 지울지는 따로 물어요.</p></details></div>${conflicts}`
}
