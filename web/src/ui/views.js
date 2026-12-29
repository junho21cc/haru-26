// 화면 HTML. 상태를 읽어 문자열만 만들고 DOM과 저장소는 건드리지 않습니다.
// 버튼 동작은 속성으로 표시하고 main.js가 처리합니다.
//   data-go="탭"  data-day="날짜 위치"  data-action="이름"
import { S, P, dates, months, budgetRow, noteKey, entry, mon, titles, dayAt, rowAt, isWorkoutDay, legacyDates } from '../state.js'
import { GUIDES } from '../domain/exercises.js'
import { num, needsBackup, backupAge } from '../domain/records.js'
import { dayStatus, STATUS, intake } from '../domain/log.js'
import { daySlots, slotState } from '../domain/meals.js'
import { mins, batches } from '../actions/inventory.js'
import { estimate } from '../domain/plan.js'
import { workout, guide, suggestions } from './workout-view.js'
import { food, planEstimate } from './food-view.js'
import { statsView } from './stats-view.js'
import { syncCard } from './sync-view.js'
import { reminderCard } from './reminder-view.js'
import { icon, art, esc, won, range, bar, short, field, check, link } from './html.js'
import { profile, macros } from './profile-view.js'
import { plan, startCard } from './plan-view.js'
import { currentTarget } from '../domain/profile.js'
import { money, totals, monthTotals } from './money-view.js'
import { byParent, balances, catLabel } from '../domain/ledger.js'
import { txns, cats, accs } from '../actions/ledger.js'
import { shopping } from './shopping-view.js'

/** 출석: 완료나 일부 완료 */
const done = j => ['done', 'partial'].includes(status(j))
const status = j => dayStatus(entry(j), dayAt(j), dates[j], S.today)
const sum = (a, f) => a.reduce((n, j) => n + num(f(j)), 0)
const lastDay = () => dates.length - 1
const weeks = () => Math.ceil(dates.length / 7)
/** 이번 주 계획한 운동일 수 */
export const weekTarget = () => range(S.w * 7, Math.min(dates.length, S.w * 7 + 7)).filter(isWorkoutDay).length

export function header() {
  const label = saveLabel()
  return `<b>${icon(10)}하루씩</b><span class="save ${S.saveState}" role="status">${label}</span><span class=row><button class="soft small" data-go="6">내 정보</button><button class="soft small" data-go="5">${icon(11)}가족 요약</button></span>`
}

/** 기기 저장 상태와 서버 동기화 상태를 함께 보여 줍니다. */
export function saveLabel() {
  if (S.saveState !== 'saved') return { saving: '저장 중', error: '저장 실패' }[S.saveState]
  const st = S.syncState
  if (!S.server.me || !st?.linked) return '기기에 저장됨'
  if (st.conflicts.length) return '확인할 값 ' + st.conflicts.length + '개'
  if (st.outbox.length || S.server.status !== 'synced') return '기기에 저장됨 · 보낼 기록 있음'
  return '동기화됨'
}

export const nav = () => titles.map((t, j) => `<button class="${S.tab == j ? 'on' : ''}" data-go="${j}">${icon(j)}${t}</button>`).join('')

export function datesBar() {
  if (S.tab >= 5) return ''
  const { i, w, r, today } = S
  return `<div class=row><label class=date>${dates[i].slice(0, 4)}년 ${short(i)}${icon(8)}<input type=date aria-label="날짜 선택" min="${dates[0]}" max="${dates[lastDay()]}" value="${r[0]}" data-action="pick-date"></label><button class="soft small" data-day="${S.start}">${today < dates[0] ? '시작일' : today > dates[lastDay()] ? '종료일' : '오늘'}</button></div><div class=row><button aria-label="이전 주" ${w ? '' : 'disabled'} data-day="${i - 7}">${icon(6)}</button><b>${w + 1}주차 <small>/ ${weeks()}주</small></b><button aria-label="다음 주" ${w < weeks() - 1 ? '' : 'disabled'} data-day="${i + 7}">${icon(7)}</button></div><div class=week>${range(w * 7, Math.min(dates.length, w * 7 + 7)).map(j => `<button data-day="${j}" class="${j == i ? 'sel' : ''} ${done(j) ? 'ok' : ''}">${rowAt(j)[1]}<b>${+dates[j].slice(-2)}</b><i></i></button>`).join('')}</div>`
}

export const footer = () => S.tab >= 5 ? '' : '<p class="sub foot">기록은 이 기기에 자동 저장돼요. 시트 전송은 수동이에요.</p>'

export const screen = () => [home, work, food, cash, stats, family, () => profile() + reminderCard() + syncCard(), plan][S.tab]()

const n0 = x => Math.round(x).toLocaleString('ko-KR')

export const weekCount = () => range(S.w * 7, Math.min(dates.length, S.w * 7 + 7)).filter(done).length

function home() {
  const { r, i, day, meal, m, today } = S, n = weekCount(), st = status(i), future = dates[i] > today
  const rest = !day || day.type === 'rest'
  const sug = suggestions()
  const t = intake(S.d, planEstimate()), goal = currentTarget(S.meta, today)
  const workCard = rest ? '' : `<div class=card><div class=row><b>${dates[i] === today ? '오늘' : short(i)}의 운동</b><span class=tag>${STATUS[st]}</span></div><p>${esc(r[3])} · 약 ${estimate(day)}분${day.items.length ? ' · ' + day.items.length + '종목' : ''}${day.cardio ? ' · 유산소 ' + day.cardio.min + '분' : ''}</p>${sug.length ? `<button class="soft wide" data-go="1">증량 제안 ${sug.length}건 ${icon(7)}</button>` : ''}</div>`
  const foodCard = `<div class=card><div class=row><b>식단</b><span>${future ? '' : `<strong>${n0(t.kcal)}</strong>`}${goal ? ` / ${n0(goal.kcal)}` : ''} kcal</span></div><div class="row wrap">${daySlots(S.items, dates[i], S.d).map(sl => { const s = slotState(S.d, sl.id); return `<span class=tag>${esc(sl.name)} ${s === 'plan' ? '✓' : s === 'changed' ? '바꿈' : s === 'skip' ? '안 먹음' : '—'}</span>` }).join('')}<button class="soft small" data-go="2">기록 ${icon(7)}</button></div>${S.d.foodDone ? '<small>이날 식단 기록을 마쳤어요.</small>' : ''}${dates[i] === today ? stockNote() : ''}</div>`
  return `<div class=hero>${art}<small>${today < dates[0] ? '계획 미리보기 · ' : ''}DAY ${i + 1} / ${dates.length}</small><h1>${rest ? '회복하는 날' : esc(r[3])}</h1><div>${rest ? '편안하게 쉬어 가요' : esc(r[15])}</div><button class=primary data-go="1">${rest ? '회복 기록' : future ? '계획 보기' : st === 'done' || st === 'partial' ? '기록 이어서' : '운동 시작'} ${icon(5)}</button></div>${today < dates[0] ? startCard() : ''}${onboard()}${remind()}${workCard}<div class=card><div class=row><b>이번 주 출석</b><b id=attend>${n} / ${weekTarget()}회</b></div>${bar(n, Math.max(1, weekTarget()))}<small>운동 화면에서 완료나 일부 완료로 마치면 출석이에요.</small></div>
${foodCard}${target()}${future ? '' : record()}<button class="soft wide" data-go="3">${budgetRow(m)[0]} 예산${budgetRow(m)[5] ? ` · ${budgetRow(m)[5]}원` : ''} ${icon(7)}</button>`
}

/** 부족한 식재료와 소비기한이 가까운 재고. 없으면 아무것도 보이지 않습니다. */
function stockNote() {
  const low = mins().filter(m => m.low), soon = batches().filter(b => b.state.soon)
  const names = list => { const n = [...new Set(list.map(x => x.name))]; return esc(n.slice(0, 3).join(', ')) + (n.length > 3 ? ` 외 ${n.length - 3}개` : '') }
  return [low.length && `부족한 식재료: ${names(low)}`, soon.length && `소비기한 임박: ${names(soon)}`].filter(Boolean).map(t => `<p class=warn-text>${t}</p>`).join('')
}

/** 처음 쓰는 사람에게 순서를 안내합니다. 다 마치거나 숨기면 보이지 않습니다. */
function onboard() {
  if (S.meta.onboardHidden) return ''
  const p = S.meta.profile || {}
  const steps = [['내 정보 입력', !!(p.birth && p.sex && p.cm && p.kg), 6], ['목표 확정', !!S.meta.targets?.length, 6], ['운동 계획·시작일 정하기', S.plans.length > 0, 7]]
  if (steps.every(x => x[1])) return ''
  return `<div class=card><div class=row><b>시작하기</b><button class="soft small" data-action="onboard-hide">숨기기</button></div>${steps.map(([t, ok, tab], k) => `<button class="line row wide" data-go="${tab}"><span>${ok ? '✓' : k + 1 + '.'} ${t}</span>${icon(7)}</button>`).join('')}<small>계획을 고르지 않으면 26주 기본 계획을 써요. 시작일은 운동 계획 달력에서 바꿀 수 있어요. 추천 없이 직접 만들어도 돼요.</small></div>`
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
  return `<h2>몸과 생활</h2><div class=card><div class=grid>${field('kg', '아침 체중(kg)')}${field('sleep', '수면(시간)')}${field('mood', '컨디션(1~5)')}<div class=field>물 <b id=water>${n0(num(S.d.water))}</b>mL<br><button class="soft small" data-action="water" data-ml="200">+200mL</button></div></div><details><summary>더 기록하기</summary><div class=grid>${[['fat', '체지방률(%)'], ['muscle', '골격근량(kg)'], ['waist', '허리둘레(cm)'], ['fatigue', '피로도(1~5)'], ['pain', '통증 부위·정도', 'text'], ['dayNote', '하루 메모', 'text']].map(x => field(...x)).join('')}</div><small>빈칸은 미기록이에요. 체지방률과 골격근량은 같은 기기로 재야 비교할 수 있어요.</small></details><button class="primary wide" data-go="4">나의 변화 보기 ${icon(5)}</button></div>${sync()}`
}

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

function work() {
  const dict = `<details><summary>전체 운동 사전 · ${GUIDES.length}종</summary>${GUIDES.map(g => '<details><summary>' + g[0] + '</summary>' + guide(g) + '</details>').join('')}</details>`
  return workout(extra(), dict + sync())
}

const monthDays = () => range(0, dates.length).filter(j => mon(j) == S.m)
export { totals }

function cash() {
  const { w, i } = S, sh = P.shop[w]
  const shop = sh ? `<h2>${w + 1}주차 장보기 <small>기존 계획</small></h2><p>구매 예정 ${short(w * 7)} · ${sh[0]}원</p><div class=card>${P.items.map(([n, u, q, price], j) => +sh[j + 1] ? `<div class="line row"><div>${check('buy' + w + '-' + j, n, 'meta')}<small>${q}${u} × ${sh[j + 1]}</small></div><b>${won(num(price) * num(sh[j + 1]))}</b></div>` : '').join('')}</div><small>체크는 구매 확인용이에요. 실제 결제액은 위 기록하기에 입력하세요.</small>` : '<p class=muted>이 주에는 장보기 계획이 없어요. 장보기 목록은 기존 26주 계획에만 있어요.</p>'
  return `${money()}${shopping()}${shop}${sync()}`
}

function stats() {
  const days = range(S.w * 7, Math.min(dates.length, S.w * 7 + 7))
  return statsView(`<h2>${S.w + 1}주차 일지</h2><div class=card>${days.map(j => '<button class="row line wide" data-go="1" data-day="' + j + '">' + short(j) + ' · ' + esc(rowAt(j)[3]) + '<b>' + STATUS[status(j)] + (entry(j).min ? ' · ' + esc(entry(j).min) + '분' : '') + '</b></button>').join('')}</div>${sync()}<details><summary>데이터 백업과 복원</summary><p>다른 기기로 옮기거나 브라우저 데이터를 지우기 전에 백업하세요. 건강·지출 정보가 포함돼요.</p><button class="primary wide" data-action="backup">백업 파일 받기</button>${S.receipts.size ? `<button class="soft wide" data-action="backup-receipts">영수증 사진까지 받기 (${S.receipts.size}장)</button><p class=sub>영수증 사진은 이 기기에만 있어 위 파일에는 들어가지 않아요. 가게 이름과 카드 번호 일부가 찍혀 있을 수 있으니 파일을 남과 공유하지 마세요.</p>` : ''}<label>백업 복원<input type=file accept=".json" data-action="restore"></label><p class=sub>복원하기 전에 백업에 든 기록 수를 보여 줘요. 이전 버전 백업(haru26-v1)도 복원할 수 있어요. 이전 버전 앱으로 돌아가야 하면 아래 파일을 받아 그 앱에서 복원하세요.</p><button class="soft wide" data-action="backup-legacy">이전 형식으로 받기</button></details>`)
}

export function report() {
  const a = monthDays(), m = S.m, n = a.filter(done).length, plan = a.filter(isWorkoutDay).length
  const t = monthTotals(), all = cats(), top = byParent(t.byCat, all), bal = balances(txns(), accs())
  return [(a.length ? dates[a[0]].slice(0, 4) : '') + '년 ' + budgetRow(m)[0] + ' 가족 요약', '계획 기간 동안 운동과 식사 습관을 만들고 매월 기록을 점검합니다.', '', '운동 출석  ' + n + ' / ' + plan + '회 계획', '기록한 운동 시간  ' + sum(a, j => entry(j).min) + '분',
    ...(S.health ? ['kg', 'waist'].map((k, h) => { const v = a.filter(j => num(entry(j)[k]) > 0); return ['체중', '허리둘레'][h] + '  ' + (v.length ? [entry(v[0])[k], entry(v.at(-1))[k]].join(' → ') + ['kg', 'cm'][h] : '미기록') }) : []),
    '', '월 예산  ' + (budgetRow(m)[5] ? budgetRow(m)[5] + '원' : '미정'), '기록한 지출  ' + won(t.expense), ...Object.entries(top).filter(([k, v]) => v && all.find(c => c.key === k)?.flow !== 'income').map(([k, v]) => catLabel(all, k) + '  ' + won(v)), '',
    '이번 달 받은 지원금  ' + (t.byCat['category:in.support'] ? won(t.byCat['category:in.support']) : '미기록'), '지원금 계좌 잔액  ' + won(bal['account:support'] || 0), '',
    '다음 계획  ' + (S.meta[noteKey(m)] || '출석과 실제 지출을 함께 확인하고 다음 예산을 상의합니다.'), '', '직접 기록한 항목만 합산했습니다. 미기록 금액은 포함되지 않습니다.'].join('\n')
}

function family() {
  return `<div class=noprint><button data-go="0">${icon(6)}홈으로</button><div class=row><h1>가족 요약</h1><select class=month data-action="family-month">${months.map((ym, j) => '<option value="' + j + '" ' + (j == S.m ? 'selected' : '') + '>' + ym.slice(0, 4) + '년 ' + +ym.slice(5) + '월</option>').join('')}</select></div><p class=sub>아래 요약만 공유돼요. 전체 일지와 통증 메모는 제외돼요.</p><label><input type=checkbox data-action="health" ${S.health ? 'checked' : ''}>체중·허리둘레 변화 포함</label>${field(noteKey(), '다음 계획', 'text', 'meta')}</div><div class="card note" id=report>${esc(report())}</div><div class="grid noprint"><button class=primary data-action="share">요약 공유</button><button class=soft data-action="print">인쇄 / PDF</button></div><button class="soft wide noprint" data-action="copy-report">요약 복사</button>`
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
