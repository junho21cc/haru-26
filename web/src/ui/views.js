// 화면 HTML. 상태를 읽어 문자열만 만들고 DOM과 저장소는 건드리지 않습니다.
// 버튼 동작은 속성으로 표시하고 main.js가 처리합니다.
//   data-go="탭"  data-day="날짜 위치"  data-action="이름"
import { S, P, dates, entry, mon, titles, exByDate, dayAt, rowAt, isWorkoutDay, legacyDates } from '../state.js'
import { byName, GUIDES } from '../domain/exercises.js'
import { num, isDone, lastSets, needsBackup, backupAge } from '../domain/records.js'
import { icon, art, esc, won, range, bar, short, field, check, link } from './html.js'
import { profile, macros } from './profile-view.js'
import { plan } from './plan-view.js'
import { currentTarget } from '../domain/profile.js'

const done = j => isDone(entry(j), isWorkoutDay(j) ? '운동' : '휴식')
const sum = (a, f) => a.reduce((n, j) => n + num(f(j)), 0)
const lastDay = () => dates.length - 1
const weeks = () => Math.ceil(dates.length / 7)
/** 이번 주 계획한 운동일 수 */
export const weekTarget = () => range(S.w * 7, Math.min(dates.length, S.w * 7 + 7)).filter(isWorkoutDay).length

export function header() {
  const label = { saving: '저장 중', saved: '기기에 저장됨', error: '저장 실패' }[S.saveState]
  return `<b>${icon(10)}하루씩</b><span class="save ${S.saveState}" role="status">${label}</span><span class=row><button class="soft small" data-go="6">내 정보</button><button class="soft small" data-go="5">${icon(11)}가족 요약</button></span>`
}

export const nav = () => titles.map((t, j) => `<button class="${S.tab == j ? 'on' : ''}" data-go="${j}">${icon(j)}${t}</button>`).join('')

export function datesBar() {
  if (S.tab >= 5) return ''
  const { i, w, r, today } = S
  return `<div class=row><label class=date>${dates[i].slice(0, 4)}년 ${short(i)}${icon(8)}<input type=date aria-label="날짜 선택" min="${dates[0]}" max="${dates[lastDay()]}" value="${r[0]}" data-action="pick-date"></label><button class="soft small" data-day="${S.start}">${today < dates[0] ? '시작일' : today > dates[lastDay()] ? '종료일' : '오늘'}</button></div><div class=row><button aria-label="이전 주" ${w ? '' : 'disabled'} data-day="${i - 7}">${icon(6)}</button><b>${w + 1}주차 <small>/ ${weeks()}주</small></b><button aria-label="다음 주" ${w < weeks() - 1 ? '' : 'disabled'} data-day="${i + 7}">${icon(7)}</button></div><div class=week>${range(w * 7, Math.min(dates.length, w * 7 + 7)).map(j => `<button data-day="${j}" class="${j == i ? 'sel' : ''} ${done(j) ? 'ok' : ''}">${rowAt(j)[1]}<b>${+dates[j].slice(-2)}</b><i></i></button>`).join('')}</div>`
}

export const footer = () => S.tab >= 5 ? '' : '<p class="sub foot">기록은 이 기기에 자동 저장돼요. 시트 전송은 수동이에요.</p>'

export const screen = () => [home, work, food, cash, stats, family, profile, plan][S.tab]()

export const weekCount = () => range(S.w * 7, Math.min(dates.length, S.w * 7 + 7)).filter(done).length

function home() {
  const { r, i, ex, w, meal, m, today } = S, n = weekCount()
  return `<div class=hero>${art}<small>${today < dates[0] ? '계획 미리보기 · ' : ''}DAY ${i + 1} / ${dates.length}</small><h1>${r[3] === '휴식' ? '회복하는 날' : r[3]}</h1><div>${r[3] == '휴식' ? '편안하게 쉬어 가요' : '08:30 · ' + r[15]}</div><button class=primary data-go="1">${r[3] == '휴식' ? '회복 기록' : '운동 열기'} ${icon(5)}</button></div>${remind()}<div class=card><div class=row><b>이번 주 출석</b><b id=attend>${n} / ${weekTarget()}회</b></div>${bar(n, Math.max(1, weekTarget()))}<small>실제 운동 시간을 입력하면 출석으로 기록돼요.</small></div>
<h2>하루 일정</h2><div class=card>${[['06:00', '기상 · 체중 측정', 9], ['06:30', meal[1], 2], ...(r[3] == '휴식' ? [] : [['08:30', r[3] + (ex.length && w >= 2 ? ' · 선택 1종 가능' : '') + ' · 오후 3:30 대체 가능', 1]]), ['12:00', meal[3], 2], ['18:00', meal[5], 2], ['22:00', '취침 준비', 9]].map(([t, v, k]) => `<div class=line><span class="box ${k == 2 ? 'b' : k == 9 ? 'c' : ''}">${icon(k)}</span><div class=grow><small>${t}</small><br><b>${v}</b></div>${k == 1 ? '<button data-go="1" aria-label="운동 보기">' + icon(7) + '</button>' : check('time' + t, '<span hidden>' + v + '</span>')}</div>`).join('')}</div><div class=row><h2>오늘의 식단</h2><button data-go="2">식단 보기 ${icon(7)}</button></div><div class="card row"><div><small>계획 열량</small><br><strong>${meal[7]}</strong> kcal</div><div><small>단백질</small><br><strong>${meal[8]}</strong> g</div><div><small>집밥 원가</small><br><b>${meal[9]}원</b></div></div>${target()}${record()}<button class="soft wide" data-go="3">${P.budget[m][0]} 예산 · ${P.budget[m][5]}원 ${icon(7)}</button>`
}

function target() {
  const t = currentTarget(S.meta, S.today)
  if (!t) return ''
  return `<button class="soft wide" data-go="6">내 목표 ${macros(t).split(' · ').slice(0, 2).join(' · ')} <span class=tag>${t.source === 'manual' ? '직접' : '추정'}</span> ${icon(7)}</button>`
}

function remind() {
  if (!needsBackup(S.days, S.meta.lastBackup, S.today)) return ''
  const age = backupAge(S.meta.lastBackup, S.today)
  return `<div class="card row"><div><b>${age === null ? '아직 백업하지 않았어요' : '마지막 백업 ' + age + '일 전'}</b><br><small>기록은 이 기기에만 있어요. 주 1회 파일로 받아 두세요.</small></div><button class="soft small" data-action="backup">백업</button></div>`
}

function record() {
  return `<h2>오늘의 기록</h2><div class=card><div class=grid>${[['min', '총 운동(분)'], ['cardio', '유산소(분)'], ['kg', '아침 체중(kg)'], ['sleep', '수면(시간)'], ['fatigue', '피로도(1~5)'], ['pain', '통증 부위·정도', 'text'], ['waist', '허리둘레(cm)'], ['fat', '체지방률(%)']].map(x => field(...x)).join('')}</div><small>결석은 운동 시간에 0을 입력하세요. 빈칸은 미기록이에요.</small><button class="primary wide" data-go="4">이번 주 기록 확인 ${icon(5)}</button></div>${sync()}`
}

const guideLabels = ['', '시작 자세', '동작', '주의할 점', '', '기구와 세팅', '대체 운동', '대체 자세', '준비 연습', '마무리 · 좌우 10~30초']
const guide = g => '<div class=guide>' + [5, 1, 2, 3, 6, 7, 8, 9].map(k => '<b>' + guideLabels[k] + '</b>' + g[k]).join('') + '</div>'

export const optionIndex = () => S.d.extra === undefined ? [0, 1, 2][[0, 2, 4].indexOf(S.i % 7)] : Number(S.d.extra)

function extra() {
  // 선택 운동은 기존 26주 계획의 근력일에만 있습니다.
  if (!S.ex.length || S.day?.legacy === undefined) return ''
  if (S.w < 2) return '<p class=muted>적응기에는 기본 5종으로 마쳐요. 3주 차부터 회복 상태에 따라 한 종목을 더 선택할 수 있어요. 아래 운동 사전에서 미리 볼 수 있어요.</p>'
  const k = optionIndex()
  return `<h2>선택 운동 <span class=tag>최대 1종</span></h2><div class=card><p>기본 5종을 편하게 마친 날만, 유산소 전에 진행하세요. 피로가 남거나 통증이 있으면 생략하세요.</p><p class=sub>예상 5~10분 추가 · 세트 사이 60~90초</p><label for=optional>오늘의 선택</label><select id=optional data-action="extra"><option value="-1" ${k == -1 ? 'selected' : ''}>오늘은 생략</option>${P.guide.slice(14).map((g, j) => '<option value="' + j + '" ' + (j === k ? 'selected' : '') + '>' + g[0] + ' · ' + g[11] + '</option>').join('')}</select><div id=optionbody>${optionBody()}</div></div>`
}

export function optionBody() {
  const k = optionIndex(), g = P.guide[14 + k], { w, i } = S
  if (k < 0 || !g) return '<p class=sub>기본 루틴을 마치고 정리운동으로 넘어가세요.</p>'
  const n = w < 5 ? 1 : 2
  return `<p><b>${n == 1 ? '1세트' : '1~2세트'} · ${g[10]}</b></p><p class=sub>${g[8]} · 맨몸이면 kg은 비워 두세요.</p>${range(0, n).map(j => '<div class=grid>' + field('extraKg' + k + j, (j + 1) + '세트 kg') + field('extraRep' + k + j, '반복 횟수') + '</div>').join('')}${check('extraDone' + k, '선택 운동 완료')}<details><summary>자세 · 대체 동작</summary>${guide(g)}</details><button class="soft wide" data-action="copy-extra">선택 기록 복사</button>${link(27100107, 'F' + (5 + (w - 2) * 3 + [0, 2, 4].indexOf(i % 7)), '선택 운동 시트에 붙여넣기')}`
}

export const count = () => S.ex.filter((e, j) => S.d['set' + j]).length + ' / ' + S.ex.length + '종목'

function prev(name) {
  const p = lastSets({ dates, byDate: exByDate, days: S.days, index: S.i, name })
  if (!p) return '<p class=sub>지난 기록 없음 · 가벼운 무게로 시작하세요</p>'
  return '<p class="sub prev">지난 기록 · ' + short(p.index) + ' · ' + p.sets.map(([a, b]) => (a ? esc(a) + 'kg' : '맨몸') + ' × ' + (b ? esc(b) + '회' : '—')).join(', ') + '</p>'
}

function work() {
  const { r, ex } = S
  return `<div class=row><h1>${r[3]}</h1><span class=tag>${r[15]}</span></div><p>${r[13]} · ${r[10]}</p>${r[3] == '휴식' ? '' : '<div class=card>' + check('warm', '준비운동 · ' + r[4]) + '</div>'}${ex.length ? '<div class=row><h2>근력 운동</h2><b id=count>' + count() + '</b></div>' : ''}${ex.map(([, n, s, reps], j) => `<div class=card>${check('set' + j, '<b>' + (j + 1) + '. ' + n + '</b>')}<p>${s}세트 · ${reps}</p>${prev(n)}${range(0, +s).map(k => '<div class=grid>' + field('w' + j + k, (k + 1) + '세트 kg') + field('r' + j + k, '반복 횟수') + '</div>').join('')}${byName(n) ? '<details><summary>자세 · 대체 동작</summary>' + guide(byName(n).guide) + '</details>' : ''}</div>`).join('')}${extra()}${+r[8] ? '<h2>유산소 · ' + r[8] + '분</h2><p>' + r[7] + '</p>' + P.guide.slice(10, 12).map(g => '<details><summary>' + g[0] + '</summary>' + guide(g) + '</details>').join('') : ''}<div class=card>${check('cool', r[9])}<p class=sub>${r[12]}</p></div><button class="soft wide" data-go="7">${icon(8)}달력에서 계획 바꾸기</button><details><summary>전체 운동 사전 · ${GUIDES.length}종</summary>${GUIDES.map(g => '<details><summary>' + g[0] + '</summary>' + guide(g) + '</details>').join('')}</details>${record()}`
}

function food() {
  const { meal, r, i } = S
  return `<h1>하루 식단</h1><div class=card><div class=row><strong>${meal[7]} kcal</strong><b>단백질 ${meal[8]}g</b></div><p>집밥 원가 ${meal[9]}원</p><small>열량·단백질은 프로틴 2스쿱 포함 추정치예요. 집밥 원가에는 프로틴이 빠져 있어요.</small></div>${['06:30', '12:00', '18:00'].map((t, j) => `<div class=card><div class=row><span class=tag>${['아침', '점심', '저녁'][j]} · ${t}</span><small>${meal[2 + j * 2]}원</small></div>${check('time' + t, '<b>' + meal[1 + j * 2] + '</b>')}<p>${j ? '곰곰 즉석백미밥 210g 1개 · 채소와 김치' : '우유 약 286mL · 견과 20g · 과일 약 143g(구매량 기준)'}</p></div>`).join('')}<div class=card><h3>프로틴</h3>${check('s1', '첫 번째 스쿱') + check('s2', '두 번째 스쿱')}<small>예산은 하루 2스쿱 기준 · 실제 섭취량은 제품 라벨과 식사에 맞춰 조절하세요.</small></div><p class=muted>${r[11]}</p><button class="soft wide" data-go="3">이번 주 장보기 ${icon(5)}</button>${link(27100102, 'A' + (4 + i % 7), '식단 원본')}`
}

const cats = ['장보기', '프로틴', '헬스장', '주거·공과금·통신', '기타']
const monthDays = () => range(0, dates.length).filter(j => mon(j) == S.m)
const spend = k => sum(monthDays(), j => entry(j)['cost' + k])
const cost = () => sum(range(0, 5), spend)

export function totals() {
  const a = P.budget[S.m], left = num(a[5]) - cost()
  return `<div class=card><small>${a[0]} 입력 지출 / 계획</small><div class=row><strong>${won(cost())}</strong><b>${a[5]}원</b></div>${bar(cost(), num(a[5]))}<p>${left < 0 ? '예산 초과' : '남은 예산'} ${won(Math.abs(left))}</p>${cats.map((c, k) => '<div class="row line"><b>' + c + '</b><span>' + won(spend(k)) + ' <small>/ ' + (k == 4 ? '미정' : a[k + 1] + '원') + '</small></span></div>').join('')}</div>`
}

function cash() {
  const { w, i } = S, sh = P.shop[w]
  const shop = sh ? `<h2>${w + 1}주차 장보기</h2><p>구매 예정 ${short(w * 7)} · ${sh[0]}원</p><div class=card>${P.items.map(([n, u, q, price], j) => +sh[j + 1] ? `<div class="line row"><div>${check('buy' + w + '-' + j, n, 'meta')}<small>${q}${u} × ${sh[j + 1]}</small></div><b>${won(num(price) * num(sh[j + 1]))}</b></div>` : '').join('')}</div><small>체크는 구매 확인용이에요. 실제 결제액은 위에 입력하세요.</small>` : '<p class=muted>이 주에는 장보기 계획이 없어요. 장보기 목록은 기존 26주 계획에만 있어요.</p>'
  return `<h1>생활비</h1><div id=total>${totals()}</div><h2>${short(i)} 결제 기록</h2><div class=card><div class=grid>${cats.map((c, k) => field('cost' + k, c + '(원)')).join('')}${field('support', '받은 지원금(원)')}${field('used', '지원금 중 사용(원)')}${field('memo', '사용처 메모', 'text')}</div><small>항목별 당일 합계를 입력하세요. 지원금 사용액은 지출 합계에 다시 더해지지 않아요.</small></div>${shop}${sync()}`
}

const series = k => range(0, S.i + 1).filter(j => num(entry(j)[k]) > 0)

function chart(k, u) {
  const a = series(k)
  if (!a.length) return '<p class=sub>아직 측정 기록이 없어요.</p>'
  const vs = a.map(j => +entry(j)[k]), lo = Math.min(...vs), hi = Math.max(...vs)
  const pts = a.map((j, h) => [8 + (j - a[0]) * 304 / Math.max(1, a.at(-1) - a[0]), hi == lo ? 43 : 72 - (vs[h] - lo) * 60 / (hi - lo)])
  return '<p>' + short(a[0]) + ' · ' + vs[0] + u + (a.length > 1 ? ' → ' + short(a.at(-1)) + ' · ' + vs.at(-1) + u : '') + '</p><svg class=chart viewBox="0 0 320 84"><path d="M0 12H320M0 42H320M0 72H320" stroke="#e3e9df"/><polyline points="' + pts.join(' ') + '" fill="none" stroke="#21755a" stroke-width="3"/>' + pts.map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r="3" fill="#155641"/>').join('') + '</svg>'
}

function stats() {
  const days = range(S.w * 7, Math.min(dates.length, S.w * 7 + 7)), n = days.filter(done).length, t = weekTarget(), weights = days.filter(j => num(entry(j).kg) > 0)
  return `<h1>나의 변화</h1><div class=card><div class=row><b>이번 주 출석 ${n}/${t}</b><b>${t ? Math.round(n / t * 100) : 0}%</b></div>${bar(n, Math.max(1, t))}<p>운동 ${sum(days, j => entry(j).min)}분 · 평균 체중 ${weights.length ? (sum(weights, j => entry(j).kg) / weights.length).toFixed(1) + 'kg' : '미기록'}</p><small>누적 출석 ${range(0, dates.length).filter(done).length}회 / 계획 ${range(0, dates.length).filter(isWorkoutDay).length}회</small></div><p class=muted>첫 측정값과 최근 기록을 비교하세요.<br>그래프에는 선택일까지 직접 입력한 측정값만 표시돼요.</p>${[['kg', '체중', 'kg'], ['waist', '허리둘레', 'cm'], ['fat', '체지방률', '%']].map(([k, nm, u]) => '<div class=card><b>' + nm + '</b>' + chart(k, u) + '</div>').join('')}<h2>이번 주 일지</h2><div class=card>${days.map(j => '<button class="row line wide" data-go="1" data-day="' + j + '">' + short(j) + ' · ' + rowAt(j)[3] + '<b>' + (entry(j).min ? esc(entry(j).min) + '분' : '—') + '</b></button>').join('')}</div>${sync()}<details><summary>데이터 백업과 복원</summary><p>다른 기기로 옮기거나 브라우저 데이터를 지우기 전에 백업하세요. 건강·지출 정보가 포함돼요.</p><button class="primary wide" data-action="backup">백업 파일 받기</button><label>백업 복원<input type=file accept=".json" data-action="restore"></label><p class=sub>이전 버전 백업(haru26-v1)도 복원할 수 있어요. 이전 버전 앱으로 돌아가야 하면 아래 파일을 받아 그 앱에서 복원하세요.</p><button class="soft wide" data-action="backup-legacy">이전 형식으로 받기</button></details>`
}

export function report() {
  const a = monthDays(), m = S.m, n = a.filter(done).length, plan = a.filter(isWorkoutDay).length
  const got = sum(a, j => entry(j).support), used = sum(a, j => entry(j).used), known = k => a.some(j => !!entry(j)[k])
  return [(a.length ? dates[a[0]].slice(0, 4) : '') + '년 ' + P.budget[m][0] + ' 가족 요약', '계획 기간 동안 운동과 식사 습관을 만들고 매월 기록을 점검합니다.', '', '운동 출석  ' + n + ' / ' + plan + '회 계획', '기록한 운동 시간  ' + sum(a, j => entry(j).min) + '분',
    ...(S.health ? ['kg', 'waist'].map((k, h) => { const v = a.filter(j => num(entry(j)[k]) > 0); return ['체중', '허리둘레'][h] + '  ' + (v.length ? [entry(v[0])[k], entry(v.at(-1))[k]].join(' → ') + ['kg', 'cm'][h] : '미기록') }) : []),
    '', '월 예산  ' + P.budget[m][5] + '원', '입력한 지출  ' + won(cost()), ...cats.map((c, k) => c + '  ' + (known('cost' + k) ? won(spend(k)) : '미기록')), '',
    '이번 달 받은 지원금  ' + (known('support') ? won(got) : '미기록'), '지원금 사용액  ' + (known('used') ? won(used) : '미기록'), '이번 달 지원금 잔액  ' + (known('support') && known('used') ? won(got - used) : '확인 필요'), '',
    '다음 계획  ' + (S.meta['plan' + m] || '출석과 실제 지출을 함께 확인하고 다음 예산을 상의합니다.'), '', '직접 기록한 항목만 합산했습니다. 미기록 금액은 포함되지 않습니다.'].join('\n')
}

function family() {
  return `<div class=noprint><button data-go="0">${icon(6)}홈으로</button><div class=row><h1>가족 요약</h1><select class=month data-action="family-month">${P.budget.map((a, j) => '<option value="' + j + '" ' + (j == S.m ? 'selected' : '') + '>' + a[0] + '</option>').join('')}</select></div><p class=sub>아래 요약만 공유돼요. 전체 일지와 통증 메모는 제외돼요.</p><label><input type=checkbox data-action="health" ${S.health ? 'checked' : ''}>체중·허리둘레 변화 포함</label>${field('plan' + S.m, '다음 계획', 'text', 'meta')}</div><div class="card note" id=report>${esc(report())}</div><div class="grid noprint"><button class=primary data-action="share">요약 공유</button><button class=soft data-action="print">인쇄 / PDF</button></div><button class="soft wide noprint" data-action="copy-report">요약 복사</button>`
}

function sync() {
  // 시트의 칸 위치는 기존 26주 계획의 날짜 순서를 따르므로, 그 계획 그대로인 날에만 보여 줍니다.
  if (S.day?.legacy !== S.i || dates[0] !== legacyDates[0]) return ''
  const { i, w, ex } = S, idx = P.ex.findIndex(e => e[0] == S.r[0]) + 6
  return `<details><summary>구글 시트에 기록 옮기기</summary><p class=sub>기록을 복사한 뒤 시트에서 해당 범위의 첫 칸에 붙여넣으세요. 빈칸도 덮어쓸 수 있으니 기존 값과 선택 날짜를 먼저 확인하세요. 자동 동기화는 지원되지 않아요.</p>${[['운동·체중', 1950118044, 'K' + (i + 6) + ':M' + (i + 6)], ['수면·피로·통증', 1950118044, 'T' + (i + 6) + ':V' + (i + 6)], ['주간 장보기', 27100103, 'D' + (w + 4)], ...(ex.length ? [['근력 세트', 228222318, 'H' + idx + ':M' + (idx + ex.length - 1)]] : [])].map(([t, id, cell], j) => '<div class="line row"><button class=soft data-action="transfer" data-n="' + j + '">' + t + ' 복사</button>' + link(id, cell, cell) + '</div>').join('')}</details>`
}

/** 시트 붙여넣기용 텍스트. 수식으로 해석될 수 있는 앞글자는 작은따옴표로 막습니다. */
export function transferText(n) {
  const { w, d, ex } = S, days = range(w * 7, w * 7 + 7)
  const v = s => String(s ?? '').replace(/[\t\r\n]/g, ' ').replace(/^(\s*[=+@-])/, "'$1")
  return [['min', 'cardio', 'kg'].map(k => v(d[k])).join('\t'), ['sleep', 'fatigue', 'pain'].map(k => v(d[k])).join('\t'), days.some(j => entry(j).cost0) ? String(sum(days, j => entry(j).cost0)) : '', ex.map((_, j) => [0, 1, 2].flatMap(k => [d['w' + j + k], d['r' + j + k]]).map(v).join('\t')).join('\n')][n]
}

export function extraText() {
  const k = optionIndex(), { d, w } = S
  const v = [P.guide[14 + k][0], ...[0, 1].flatMap(j => [d['extraKg' + k + j], d['extraRep' + k + j]])]
  if (!d['extraDone' + k] && !v.slice(1).some(Boolean)) return null
  return v.slice(0, w < 5 ? 3 : 5).join('\t')
}
