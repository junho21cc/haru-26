// 운동 계획 화면: 달력에서 바꾸기, 추천받기, 직접 만들기, 버전 기록.
// 바꾼 내용은 확정하기 전까지 저장하지 않고, 확정하면 새 버전이 됩니다(지난 날짜는 그대로).
import { S, dates } from '../state.js'
import { planStart, MOVE_RANGE, resolve, diff, applyEdits, planVersion, expand, estimate, editable, hasWorkoutRecord, checkDraft, setsFor, LEGACY, MAX_WEEKS, draftEnd, itemExtra, weightInput, REST_RANGE } from '../domain/plan.js'
import { recommend, MIN_MINUTES, SPLITS } from '../domain/recommend.js'
import { recoHistory } from './reco-history.js'
import { EXERCISES, byName, PATTERNS, AREAS } from '../domain/exercises.js'
import { EQUIPMENT, PLACES, MODES, profilesOf, checkProfile, equipName, usableGear, WEIGHT_GEAR, MAX_KG, MAX_NOTE, MAX_PLACE_NAME, placeLabel, CATEGORIES } from '../domain/equipment.js'
import { josa } from '../domain/text.js'
import { screen } from '../domain/screening.js'
import { ageFrom, baseGoal } from '../domain/nutrition.js'
import { addDays, weekday, WEEKDAYS } from '../domain/dates.js'
import { esc, icon } from './html.js'

const TYPE = { strength: '근력', cardio: '유산소', rest: '휴식' }
const SOURCE = { [LEGACY]: '기존 계획', move: '시작일 바꿈', edit: '달력에서 바꿈', recommend: '추천', manual: '직접 작성', substitute: '대체 운동으로 바꿈', coach: '맞춤 제안으로 바꿈', revert: '되돌림' }
const env = () => S.meta.env || {}
const draft = () => S.meta.planDraft

export function plan() {
  const head = `<div class=row><button data-go="1">${icon(6)}운동으로</button><span class="row wrap"><button class="soft small ${S.planMode === 'calendar' ? 'on' : ''}" data-action="plan-mode" data-mode="calendar">달력</button><button class="soft small ${S.planMode === 'env' ? 'on' : ''}" data-action="plan-mode" data-mode="env">운동 환경</button><button class="soft small ${S.planMode === 'recommend' ? 'on' : ''}" data-action="plan-mode" data-mode="recommend">추천받기</button><button class="soft small" data-action="plan-mode" data-mode="draft">${draft() ? '초안 이어서' : '직접 만들기'}</button></span></div>`
  const stop = screen(30, S.meta.health).exercise === 'stop'
    ? '<div class="card warn"><b>운동 추천을 멈췄어요.</b><p>운동 중 가슴 통증, 실신, 이유 없는 호흡곤란이 있었다면 의료진과 먼저 상담해 주세요. 지금 이런 증상이 있으면 운동을 멈추고 119에 연락하세요.</p></div>' : ''
  const body = { calendar, env: envEditor, recommend: recommendForm, draft: draftEditor }[S.planMode] || calendar
  return head + stop + body()
}

// ---------- 시작일 ----------

/** 계획 시작일 옮기기. 시작 전에는 홈에도 보여 줍니다. */
export function startCard() {
  const now = planStart(S.versions, S.today), ahead = now > S.today
  const text = !now ? '남은 계획이 없어요. 새 계획을 만들어 주세요.' : ahead ? `지금은 ${now.slice(0, 4)}년 ${+now.slice(5, 7)}월 ${+now.slice(8)}일(${WEEKDAYS[weekday(now)]})에 시작해요.` : '계획을 진행하고 있어요. 다른 날로 미루면 그때까지는 쉬는 날이 되고, 남은 계획을 그날부터 이어 가요.'
  return `<div class=card><b>계획 시작일</b><p class=sub>${text}</p>${now ? `<label class=field>새 시작일<input id=plan-start type=date min="${addDays(S.today, -MOVE_RANGE)}" max="${addDays(S.today, MOVE_RANGE)}" value="${ahead ? now : S.today}"></label>
<div class="row wrap"><button class="soft small" data-action="plan-move">이 날로 맞추기</button>${ahead ? `<button class="soft small" data-action="plan-move" data-date="${S.today}">오늘부터 시작</button>` : ''}</div>` : ''}</div>`
}

// ---------- 달력 ----------

function calendar() {
  const month = S.calMonth || (S.pick || dates[S.i]).slice(0, 7)
  const first = month + '-01'
  const start = addDays(first, -weekday(first))
  const cells = [], changedDates = new Set(preview()?.changes.map(c => c.date) || [])
  for (let k = 0; k < 42; k++) {
    const d = addDays(start, k)
    if (k >= 35 && d.slice(0, 7) !== month) break
    const inMonth = d.slice(0, 7) === month
    const day = resolve(S.versions, d)?.day
    const lock = !editable(d, S.today, S.days)
    const changed = changedDates.has(d)
    cells.push(inMonth ? `<button class="cal ${day ? day.type : 'none'} ${d === S.pick ? 'sel' : ''} ${lock ? 'lock' : ''} ${changed ? 'changed' : ''} ${d === S.today ? 'today' : ''}" data-action="cal-pick" data-date="${d}" aria-label="${d} ${day ? TYPE[day.type] : '계획 없음'}${lock ? ' 잠김' : ''}"><b>${+d.slice(8)}</b><small>${day ? TYPE[day.type] : ''}</small></button>` : '<span></span>')
  }
  const v = S.versions.at(-1)
  return `<h1>운동 계획</h1><p class=sub>지금 계획: ${esc(v.name)} · 버전 ${v.v}${v.start > S.today ? ` · ${v.start}부터` : ''}</p>
<div class=row><button aria-label="이전 달" data-action="cal-month" data-month="${addDays(first, -1).slice(0, 7)}">${icon(6)}</button><b>${month.slice(0, 4)}년 ${+month.slice(5)}월</b><button aria-label="다음 달" data-action="cal-month" data-month="${addDays(first, 31).slice(0, 7)}">${icon(7)}</button></div>
<div class=calgrid>${WEEKDAYS.map(w => `<small>${w}</small>`).join('')}${cells.join('')}</div>
<p class=sub><span class="dot strength"></span>근력 <span class="dot cardio"></span>유산소 <span class="dot rest"></span>휴식 · 흐린 날은 지난 날이거나 운동을 기록한 날이라 바꿀 수 없어요.</p>
${S.swapFrom ? `<div class="card warn"><b>${S.swapFrom}와 바꿀 날짜를 달력에서 고르세요.</b><button class="soft wide" data-action="swap-cancel">바꾸기 취소</button></div>` : ''}
${S.pick ? dayCard(S.pick) : ''}${pendingCard()}${startCard()}${history()}`
}

function dayCard(d) {
  const day = resolve(S.versions, d)?.day
  const head = `<h2>${+d.slice(5, 7)}월 ${+d.slice(8)}일 (${WEEKDAYS[weekday(d)]})</h2>`
  if (!day) return head + '<div class=card><p>계획이 없는 날이에요.</p></div>'
  const info = `<p><b>${esc(day.title)}</b> <span class=tag>${TYPE[day.type]}</span>${day.type !== 'rest' ? ` <small>약 ${estimate(day)}분</small>` : ''}</p>${day.items.map(i => `<p class=sub>${[esc(i.name), `${i.sets}세트`, esc(i.reps), ...itemExtra(i)].join(' · ')}</p>`).join('')}${day.cardio ? `<p class=sub>${esc(day.cardio.name)} ${day.cardio.min}분</p>` : ''}`
  if (d < S.today) return head + `<div class=card>${info}<p class=sub>지난 날짜는 계획을 바꾸지 않아요. 기록은 운동 화면에서 고칠 수 있어요.</p></div>`
  if (hasWorkoutRecord(S.days[d])) return head + `<div class=card>${info}<p class=sub>운동을 기록한 날이라 계획을 바꾸지 않아요. 기록과 종목 순서가 어긋나지 않게 하기 위해서예요.</p></div>`
  const scope = `<div class=row><label><input type=radio name=scope data-action="scope" value="day" ${S.scope === 'day' ? 'checked' : ''}>이날만</label><label><input type=radio name=scope data-action="scope" value="after" ${S.scope === 'after' ? 'checked' : ''}>이후 같은 요일 전체</label></div>`
  const replace = day.items.map((it, k) => {
    const meta = byName(it.name), same = EXERCISES.filter(e => e.pattern === meta?.pattern && e.name !== it.name)
    return same.length ? `<label class=field>${k + 1}. ${esc(it.name)} 바꾸기<select data-action="cal-replace" data-index="${k}"><option value="">그대로</option>${same.map(e => `<option>${esc(e.name)}</option>`).join('')}</select></label>` : ''
  }).join('')
  return head + `<div class=card>${info}${scope}<div class=grid>${day.type !== 'rest' ? '<button class=soft data-action="cal-rest">휴식으로</button>' : ''}<button class=soft data-action="swap-start">다른 날과 바꾸기</button></div>${replace}</div>`
}

/** 확정 전 바꾼 내용의 미리보기 */
export function preview() {
  if (!S.pending.length) return null
  try {
    const next = applyEdits(S.versions, S.pending, { today: S.today, records: S.days })
    return next && { next, changes: diff(S.versions, next) }
  } catch { return { error: true, changes: [] } }
}

function pendingCard() {
  const p = preview()
  if (!p) return ''
  if (p.error) return '<div class="card warn"><p>바꿀 수 없는 날짜가 들어 있어요. 취소하고 다시 골라 주세요.</p><button class="soft wide" data-action="pending-clear">취소</button></div>'
  return `<h2>바뀌는 날짜 ${p.changes.length}일</h2><div class=card>${changeList(p.changes)}<button class="primary wide" data-action="pending-save">새 버전으로 확정</button><button class="soft wide" data-action="pending-clear">취소</button></div>`
}

function changeList(changes, max = 12) {
  return changes.slice(0, max).map(c => `<div class=line><div class=grow><small>${c.date} (${WEEKDAYS[weekday(c.date)]})</small><br><s class=sub>${esc(c.before)}</s><br><b>${esc(c.after)}</b></div></div>`).join('') +
    (changes.length > max ? `<p class=sub>외 ${changes.length - max}일</p>` : '')
}

function history() {
  return `<details><summary>계획 버전 ${S.versions.length}개</summary>${[...S.versions].reverse().map(v => `<p class=sub>버전 ${v.v} · ${esc(v.name)} · ${SOURCE[v.source] || esc(v.source)} · ${v.start}부터${v.at ? ' · ' + v.at + ' 확정' : ''}${v.env ? ` · 환경 ${esc(v.env.name || PLACES[v.env.place] || '')}(${MODES[v.env.mode] || ''})` : ''}</p>`).join('')}${S.versions.at(-1)?.source === 'coach' ? `<button class="soft small" data-action="plan-revert">맞춤 제안으로 바꾼 계획 되돌리기</button>` : ''}<p class=sub>새 버전은 시작일부터 적용돼요. 그 전 날짜의 계획과 목표는 바뀌지 않아요.</p></details>`
}

// ---------- 추천받기 ----------

const check = (k, title) => `<label class=ask><input type=checkbox data-k="${k}" data-owner="env" ${env()[k] ? 'checked' : ''}>${esc(title)}</label>`
const input = (k, title, type = 'number', extra = '') => `<label class=field>${title}<input data-k="${k}" data-owner="env" type="${type}" ${extra} value="${esc(env()[k])}"></label>`
const select = (k, title, options) => `<label class=field>${title}<select data-k="${k}" data-owner="env"><option value="">선택</option>${Object.entries(options).map(([v, t]) => `<option value="${v}" ${String(env()[k] ?? '') === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`

/** 저장된 내 정보와 운동 환경을 추천 입력으로 */
export function recommendInput() {
  const e = env(), p = S.meta.profile || {}, prof = activeProfile()
  return {
    age: p.birth ? ageFrom(p.birth, S.today) : undefined, health: S.meta.health || {}, goal: baseGoal(S.meta.goal?.type),
    level: +e.level || 0, weekdays: WEEKDAYS.map((_, d) => d).filter(d => e['d' + d]), minutes: +(prof?.minutes || e.minutes) || 0,
    place: prof?.place, mode: prof?.mode, available: prof ? usableGear(prof) : undefined, wanted: prof?.wanted || [], env: prof ? { id: prof.id, name: prof.name } : undefined,
    injuries: Object.keys(AREAS).filter(a => e['a_' + a]),
    excluded: EXERCISES.map(x => x.name).filter(n => e['x_' + n]), preferred: EXERCISES.map(x => x.name).filter(n => e['p_' + n] && !e['x_' + n]), split: SPLITS[e.split] ? e.split : 'auto', cardioMin: +e.cardioMin || 15,
    weeks: +e.weeks || 12, start: e.start || nextMonday(),
  }
}

const nextMonday = () => addDays(S.today, (7 - weekday(S.today)) % 7 || 7)

/** 운동 환경 프로필 목록과 지금 쓰는 프로필 */
export const profiles = () => profilesOf(S.meta)
export const activeProfile = () => profiles().active

const BLOCKED = {
  stop: '운동 중 가슴 통증·실신·호흡곤란 응답이 있어 운동 추천을 멈췄어요.', age: '19~78세에게만 자동 추천해요.', pregnant: '임신·수유 중에는 자동 추천하지 않아요.',
  kidney: '신장질환 응답이 있어 자동 추천하지 않아요.', heart: '심장질환 응답이 있어 자동 추천하지 않아요.', liver: '간질환 응답이 있어 자동 추천하지 않아요.',
  diabetes: '당뇨병 치료 응답이 있어 자동 추천하지 않아요.', restricted: '운동 제한 응답이 있어 자동 추천하지 않아요.', minutes: `하루 ${MIN_MINUTES}분 이상일 때 추천해요.`, nothing: '조건에 맞는 종목이 없어요. 장소나 기구, 제외 운동을 바꿔 보세요.',
}

function recommendForm() {
  const r = S.reco
  const result = !r ? '' : r.status === 'incomplete' ? `<div class="card warn"><p>추천하려면 ${esc(josa(r.missing.join(', '), '이'))} 필요해요.${r.missing.includes('목표') ? ' 목표는 내 정보에서 정해요.' : ''}${r.missing.includes('장소') ? ' 장소는 운동 환경에서 정해요.' : ''}</p></div>`
    : r.status === 'blocked' ? `<div class="card warn"><p>${BLOCKED[r.reason] || '자동 추천을 할 수 없어요.'}</p>${shortageList(r.shortages)}<p class=sub>직접 만들기로 계획을 세우고 기록할 수 있어요.</p></div>` : ''
  const prof = activeProfile(), { profiles: list } = profiles()
  const envCard = prof
    ? `<div class=card><div class=row><b>${esc(prof.name)}</b><button class="soft small" data-action="plan-mode" data-mode="env">환경 바꾸기·고치기</button></div><p class=sub>${esc(placeLabel(prof))} · ${MODES[prof.mode]} · 사용 가능한 기구 ${usableGear(prof).length ? usableGear(prof).map(equipName).map(esc).join(', ') : '없음'}${prof.excluded?.length ? ` · 잠시 뺀 기구 ${prof.excluded.map(equipName).map(esc).join(', ')}` : ''}${prof.wanted.length ? ` · 쓰고 싶은 기구 ${prof.wanted.map(equipName).map(esc).join(', ')}` : ''}</p>${list.length > 1 ? `<label class=field>다른 환경으로 추천<select data-action="env-use">${list.map(p => `<option value="${esc(p.id)}" ${p.id === prof.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : ''}</div>`
    : `<div class="card warn"><p>먼저 운동할 곳과 쓸 수 있는 기구를 정해 주세요.</p><button class="primary wide" data-action="plan-mode" data-mode="env">운동 환경 정하기</button></div>`
  return `<h1>계획 추천받기</h1><p class=sub>입력한 조건은 기기에 저장되고, 동기화를 켜면 서버에도 보관돼요. 추천은 초안으로 열리고, 고친 뒤 확정해야 적용돼요.</p>
<h2>운동 환경</h2>${envCard}
<h2>나에 대한 조건</h2><div class=card><div class=grid>${select('level', '운동 경험', { 1: '처음이거나 6개월 미만', 2: '6개월 이상 꾸준히' })}${prof?.minutes ? '' : input('minutes', `하루 운동 시간(분, ${MIN_MINUTES} 이상)`, 'number', 'min="0"')}${input('cardioMin', '지금 편하게 할 수 있는 유산소(분)', 'number', 'min="0"')}${input('weeks', `기간(1~${MAX_WEEKS}주)`, 'number', `min="1" max="${MAX_WEEKS}"`)}${input('start', '시작일', 'date', `min="${S.today}"`)}</div>${prof?.minutes ? `<p class=sub>하루 운동 시간은 환경에 적은 ${esc(prof.minutes)}분을 써요.</p>` : ''}
<p><b>운동 가능한 요일</b></p><div class="row wrap">${WEEKDAYS.map((w, d) => check('d' + d, w)).join('')}</div>
<p><b>불편한 부위</b> <small>해당 부위에 부담이 가는 종목을 빼요</small></p><div class="row wrap">${Object.entries(AREAS).map(([a, t]) => check('a_' + a, t)).join('')}</div>
${select('split', '루틴 나누기', SPLITS)}<small>상·하체 분할과 부위별 4분할은 6개월 이상·주 4일 이상, 밀기·당기기·하체(PPL)는 6개월 이상·주 3일 이상일 때 써요. 맞지 않으면 알맞은 분할로 짜고 알려 줘요.</small>
<details><summary>좋아하는 운동${(() => { const n = EXERCISES.filter(x => env()['p_' + x.name]).length; return n ? ` ${n}개` : '' })()}</summary><p class=sub>조건에 맞으면 먼저 넣어요. 빼고 싶은 운동으로 고른 종목은 넣지 않아요.</p>${EXERCISES.filter(x => x.pattern !== 'cardio').map(x => check('p_' + x.name, x.name + ' · ' + PATTERNS[x.pattern])).join('')}</details>
<details><summary>빼고 싶은 운동</summary>${EXERCISES.map(e => check('x_' + e.name, e.name + ' · ' + PATTERNS[e.pattern])).join('')}</details>
<button class="primary wide" data-action="reco-run" ${prof ? '' : 'disabled'}>추천 초안 만들기</button>${recoHistory('plan')}</div>${result}`
}

// ---------- 초안 편집 ----------

const TEMPLATES = { full: '전신 루틴', upperLower: '상·하체 분할', cardio: '유산소 중심', empty: '빈 계획' }

function draftEditor() {
  const d = draft()
  if (!d) return `<h1>직접 만들기</h1><p class=sub>틀을 고르면 요일별로 종목과 세트를 고칠 수 있어요.</p><div class=grid>${Object.entries(TEMPLATES).map(([k, t]) => `<button class=soft data-action="draft-new" data-template="${k}">${t}</button>`).join('')}</div>`
  const errors = checkDraft(d, S.today, S.days)
  const r = S.reco?.status === 'ok' ? S.reco : null
  return `<h1>계획 초안</h1>${r ? `<div class=card><b>추천 이유</b>${r.reasons.map(t => `<p class=sub>· ${esc(t)}</p>`).join('')}${r.warnings.map(t => `<p class=sub>⚠ ${esc(t)}</p>`).join('')}${shortageList(r.shortages)}<p class=sub>마음에 들지 않으면 아래에서 고치거나, 초안 버리기로 거절할 수 있어요.</p></div>` : ''}
<div class=card><div class=grid>${dIn('name', '이름', 'text')}${dIn('start', '시작일', 'date', `min="${S.today}"`)}${dIn('weeks', `기간(1~${MAX_WEEKS}주)`, 'number', `min="1" max="${MAX_WEEKS}"`)}<label class=field>종료일<input data-dk="end" type="date" min="${esc(d.start)}" value="${esc(draftEnd(d))}"></label><label class=field>경험<select data-dk="level"><option value="1" ${d.level < 2 ? 'selected' : ''}>처음·6개월 미만</option><option value="2" ${d.level >= 2 ? 'selected' : ''}>6개월 이상</option></select></label></div>
<label class=ask><input type=checkbox data-dk="progression" ${d.progression ? 'checked' : ''}>주차에 따라 세트와 유산소 시간 늘리기</label><small>${d.progression ? '세트는 1주 차에 적게 시작해 6주 차부터 주요 종목 3세트, 유산소는 주마다 최대 10%씩 늘려요.' : '아래에 적은 세트와 시간을 매주 그대로 써요.'}</small></div>
${d.pattern.map((s, k) => slotCard(d, s, k)).join('')}
<div id=draft-errors>${errors.map(t => `<p class=warn-text>${esc(t)}</p>`).join('')}</div>
<button class="soft wide" data-action="draft-preview">이전 계획과 비교</button><div id=draft-preview>${S.draftPreview ? draftDiff() : ''}</div>
<button class="primary wide" data-action="draft-save" ${errors.length ? 'disabled' : ''}>이 계획으로 확정</button><button class="soft wide" data-action="draft-discard">초안 버리기</button>`
}

const dIn = (k, title, type, extra = '') => `<label class=field>${title}<input data-dk="${k}" type="${type}" ${extra} value="${esc(draft()[k])}"></label>`

function slotCard(d, s, k) {
  const types = Object.entries(TYPE).map(([v, t]) => `<option value="${v}" ${s.type === v ? 'selected' : ''}>${t}</option>`).join('')
  const head = `<div class=row><b>${WEEKDAYS[k]}요일</b><select class=month data-slot="${k}" data-dk="type">${types}</select></div>`
  if (s.type === 'rest') return `<div class="card slot">${head}</div>`
  const cardioOpts = EXERCISES.filter(e => e.pattern === 'cardio').map(e => `<option ${s.cardio?.name === e.name ? 'selected' : ''}>${esc(e.name)}</option>`).join('')
  const items = s.items.map((it, j) => `<div class="grid item"><label class=field>${j + 1}. 종목<select data-slot="${k}" data-item="${j}" data-dk="name">${EXERCISES.filter(e => e.pattern !== 'cardio').map(e => `<option ${e.name === it.name ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label><div class=row>${d.progression ? '' : `<label class=field>세트<input type=number min=1 max=10 data-slot="${k}" data-item="${j}" data-dk="sets" value="${esc(it.sets || 1)}"></label>`}<label class=field>반복<input data-slot="${k}" data-item="${j}" data-dk="reps" value="${esc(it.reps || byName(it.name)?.reps || '')}"></label><label class=field>무게(kg)<input type=text maxlength=60 autocomplete=off placeholder="선택" data-slot="${k}" data-item="${j}" data-dk="kg" value="${esc(weightInput(it))}"></label><label class=field>휴식(초)<input type=number min=${REST_RANGE[0]} max=${REST_RANGE[1]} step=10 placeholder="90" data-slot="${k}" data-item="${j}" data-dk="rest" value="${esc(it.rest ?? '')}"></label><button class="soft small" aria-label="${esc(it.name)} 빼기" data-action="item-remove" data-slot="${k}" data-item="${j}">빼기</button></div></div>`).join('')
  const add = `<label class=field>종목 더하기<select data-action="item-add" data-slot="${k}"><option value="">고르기</option>${Object.entries(PATTERNS).filter(([p]) => p !== 'cardio').map(([p, t]) => `<optgroup label="${t}">${EXERCISES.filter(e => e.pattern === p).map(e => `<option>${esc(e.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>`
  const cardio = `<div class=grid><label class=field>유산소<select data-slot="${k}" data-dk="cardioName"><option value="">없음</option>${cardioOpts}</select></label>${s.cardio ? `<label class=field>시작 시간(분)<input type=number min=5 max=180 data-slot="${k}" data-dk="cardioMin" value="${esc(s.cardio.min)}"></label>` : ''}</div>`
  return `<div class="card slot">${head}<label class=field>이름<input data-slot="${k}" data-dk="title" value="${esc(s.title)}"></label>${s.type === 'strength' ? items + (s.items.length ? `<p class=sub>무게는 하나만 적으면 모든 세트에, <b>20, 25, 30</b>처럼 나눠 적으면 1세트부터 차례로 써요.${d.progression ? ' 세트가 적은 주에는 앞의 무게부터 써요.' : ''}</p>` : '') + add : ''}${cardio}<p class=sub id="est${k}">${slotEstimate(d, k)}</p></div>`
}

/** 1주 차와 6주 차 이후의 예상 시간 */
export function slotEstimate(d, k) {
  const s = d.pattern[k]
  if (!s || s.type === 'rest') return ''
  const at = week => estimate({ ...s, items: s.items.map(i => ({ rest: i.rest, sets: d.progression ? Math.min(s.maxSets || 3, setsFor(week, d.level, !byName(i.name)?.small)) : +i.sets || 1 })), cardio: s.cardio })
  return d.progression ? `예상 시간 1주 차 약 ${at(0)}분 · 6주 차부터 약 ${at(9)}분` : `예상 시간 약 ${at(0)}분`
}

export function draftDiff() {
  const d = draft()
  if (checkDraft(d, S.today, S.days).length) return '<p class=sub>입력을 먼저 고쳐 주세요.</p>'
  const next = planVersion(S.versions, d, S.today, 'manual'), changes = diff(S.versions, next)
  const days = expand(d), per = t => days.filter(x => x.type === t).length
  return `<div class=card><p>${d.end ? `${days.length}일(${d.end}까지)` : d.weeks + '주'} · 근력 ${per('strength')}일 · 유산소 ${per('cardio')}일 · 휴식 ${per('rest')}일</p><p class=sub>${d.start}부터 지금 계획 대신 적용돼요. 바뀌는 날짜 ${changes.length}일, 그 전 날짜는 그대로예요.</p>${changeList(changes, 6)}</div>`
}

/** 틀로 새 초안. 추천 엔진에 넓은 조건을 넣어 만들고, 사용자가 고칩니다. */
export function templateDraft(kind, today) {
  const start = addDays(today, (7 - weekday(today)) % 7 || 7)
  const base = { age: 30, health: {}, level: 1, minutes: 90, place: 'gym', gear: [], excluded: [], injuries: [], weeks: 12, start, cardioMin: 20 }
  const rest = () => ({ type: 'rest', title: '휴식', items: [], cardio: null })
  if (kind === 'empty') return { name: '내 계획', start, weeks: 12, level: 1, progression: true, pattern: Array(7).fill(0).map(rest) }
  const input = { full: { goal: 'maintain', weekdays: [0, 2, 4] }, upperLower: { goal: 'gain', level: 2, weekdays: [0, 1, 3, 4] }, cardio: { goal: 'fitness', weekdays: [0, 2, 4, 5] } }[kind]
  const r = recommend({ ...base, ...input })
  return { ...r.draft, name: TEMPLATES[kind] }
}

// ---------- 운동 환경 ----------

/** 채우지 못한 동작의 이유와 대안 */
export function shortageList(list = []) {
  if (!list?.length) return ''
  const COUNT = { gear: '기구가 없어서', mode: '운동 방식과 맞지 않아서', injury: '불편한 부위 때문에', excluded: '빼고 싶은 운동이라서', level: '경험 수준 때문에' }
  return list.map(x => {
    const why = Object.entries(x.counts).filter(([, n]) => n).map(([k, n]) => `${COUNT[k]} ${n}개`).join(', ')
    return `<div class=shortage><b>${esc(x.label)} 종목이 부족해요</b>${why ? `<p class=sub>빠진 종목: ${esc(why)}</p>` : ''}${x.tips.map(t => `<p class=sub>→ ${esc(t)}</p>`).join('')}</div>`
  }).join('')
}

const pIn = (p, k, title, type = 'text', extra = '') => `<label class=field>${title}<input data-k="${k}" data-owner="envp" type="${type}" ${extra} value="${esc(p[k])}"></label>`

/** 운동 환경 프로필: 만들기·고치기·지우기·바꾸기와 기구 고르기 */
function envEditor() {
  const { profiles: list, active } = profiles()
  const add = `<div class=grid>${Object.entries(PLACES).map(([k, t]) => `<button class=soft data-action="env-new" data-place="${k}">+ ${t} 환경</button>`).join('')}</div>`
  if (!active) return `<h1>운동 환경</h1><p class=sub>운동하는 곳마다 환경을 만들어 두면, 계획을 추천받거나 대체 운동을 찾을 때 그곳에서 쓸 수 있는 기구만 써요.</p>${add}`
  const errors = checkProfile(active, list)
  const tabs = list.length > 1 ? `<div class="row wrap">${list.map(p => `<button class="soft small ${p.id === active.id ? 'on' : ''}" aria-pressed="${p.id === active.id}" data-action="env-use" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div>` : ''
  const modes = Object.entries(MODES).map(([k, t]) => `<label class=ask><input type=radio name=envmode data-k="mode" data-owner="envp" value="${k}" ${active.mode === k ? 'checked' : ''}>${t}</label>`).join('')
  const places = `<label class=field>장소<select data-k="place" data-owner="envp">${Object.entries(PLACES).map(([k, t]) => `<option value="${k}" ${active.place === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`
  const placeName = active.place === 'other' ? `<label class=field>장소 이름<input data-k="placeName" data-owner="envp" maxlength="${MAX_PLACE_NAME}" placeholder="예: 회사 체력단련실" value="${esc(active.placeName || '')}"></label>` : ''
  const groups = Object.entries(CATEGORIES).map(([k, t]) => [t, EQUIPMENT.filter(e => e.category === k)]).filter(([, items]) => items.length)
  const gear = groups.map(([title, items]) => `<h3>${title}</h3><div class=equip>${items.map(e => equipCard(active, e)).join('')}</div>`).join('')
  const off = active.wanted.filter(id => !active.available.includes(id))
  return `<h1>운동 환경</h1><p class=sub>지금 쓰는 환경으로 계획을 추천하고 대체 운동을 찾아요. 환경을 바꾸거나 지워도 이미 확정한 계획과 기록은 그대로예요.</p>${tabs}
<div class=card><div class=grid>${pIn(active, 'name', '이름')}${places}${placeName}${pIn(active, 'minutes', `하루 운동 시간(분, ${MIN_MINUTES} 이상)`, 'number', 'min="0"')}</div>
<label class=field>메모<input data-k="note" data-owner="envp" maxlength="${MAX_NOTE}" placeholder="예: 층간소음 때문에 점프 금지, 매트 한 장 넓이" value="${esc(active.note || '')}"></label>
<p><b>운동 방식</b></p><div class="row wrap">${modes}</div><small>${{ bodyweight: '기구 없이 몸무게와 의자 같은 집 물건만 써요.', equipment: '기구를 쓰는 종목만 골라요. 맨몸 몸통 운동도 빠져요.', mixed: '맨몸 종목과 기구 종목을 함께 골라요.' }[active.mode]}</small>
${errors.map(t => `<p class=warn-text>${esc(t)}</p>`).join('')}</div>
<h2>기구 고르기</h2><p class=sub><b>사용 가능</b>은 이곳에 실제로 있는 기구, <b>쓰고 싶어요</b>는 그중 특히 쓰고 싶은 기구예요. 추천은 사용 가능한 기구만 쓰고, 쓰고 싶은 기구를 쓰는 종목을 먼저 골라요.</p>${off.length ? `<p class=warn-text>${esc(josa(off.map(equipName).join(', '), '은'))} 사용 가능으로 고르지 않아 추천에 쓰지 않아요.</p>` : ''}${gear}
<h2>환경 관리</h2>${add}<button class="soft wide" data-action="env-copy">이 환경 복사하기</button><button class="soft wide" data-action="env-delete">이 환경 지우기</button>`
}

/** 기구 중량 범위. 최대 중량은 증량 제안에 씁니다(넘는 무게 대신 반복을 늘리도록). */
const weightRange = (p, e) => {
  const w = p.weights?.[e.id] || {}
  const box = (side, title) => `<label class=field>${title}<input type=number inputmode=decimal min=0 max=${MAX_KG} step=0.5 data-k="w${side}_${e.id}" data-owner="envp" value="${esc(w[side] || '')}"></label>`
  return `<div class=grid>${box('min', '가장 가벼운 무게(kg)')}${box('max', '가장 무거운 무게(kg)')}</div>`
}

function equipCard(p, e) {
  const av = p.available.includes(e.id), wa = p.wanted.includes(e.id)
  const uses = EXERCISES.filter(x => x.required.some(slot => slot.includes(e.id)) || x.optional.includes(e.id)).map(x => x.name)
  return `<div class="equipcard ${av ? 'on' : ''}"><div class=pic>${e.img}</div><div class=grow><b>${esc(e.name)}</b><p class=sub>${esc(e.purpose)}</p><p class=sub>${esc(e.nameEn)}${e.facility ? ' · 설치된 시설(맨몸 운동에도 씀)' : ''} · 주요 부위 ${e.areas.map(esc).join(', ')}</p><details><summary>사용법·주의${uses.length ? ` · 이 기구로 하는 종목 ${uses.length}개` : ''}</summary><p class=sub>${esc(e.howTo)}</p><p class=sub>⚠ ${esc(e.cautions)}</p><p class=sub>${uses.length ? esc(uses.join(', ')) : '아직 이 기구를 쓰는 종목이 없어 추천에는 쓰지 않아요. 환경 기록용으로 고를 수 있어요.'}</p></details><div class="row wrap"><label class=ask><input type=checkbox data-k="av_${e.id}" data-owner="envp" ${av ? 'checked' : ''}>사용 가능</label><label class=ask><input type=checkbox data-k="wa_${e.id}" data-owner="envp" ${wa ? 'checked' : ''}>쓰고 싶어요</label>${av ? `<label class=ask><input type=checkbox data-k="ex_${e.id}" data-owner="envp" ${p.excluded?.includes(e.id) ? 'checked' : ''}>잠시 빼기(고장·수리 중)</label>` : ''}</div>${av && WEIGHT_GEAR.includes(e.id) ? weightRange(p, e) : ''}</div></div>`
}
