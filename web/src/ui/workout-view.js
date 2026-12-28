// 운동 수행 화면: 세트 기록과 완료, 지난 기록, 증량 제안, 통증, 마치기.
import { S, dates, exByDate, ctx } from '../state.js'
import { lastSets } from '../domain/records.js'
import { byName, AREAS, missingGear, muscleText, variantsFor } from '../domain/exercises.js'
import { substitutes, conditions } from '../domain/recommend.js'
import { profilesOf, equipName, envFor, usableGear, maxKgFor } from '../domain/equipment.js'
import { itemHasRecord, itemExtra, weightsOf, MAX_UNTIL_DAYS } from '../domain/plan.js'
import { addDays } from '../domain/dates.js'
import { setCount, suggestStatus, STATUS, MAX_SETS } from '../domain/log.js'
import { suggest, sessions } from '../domain/progress.js'
import { icon, esc, range, short, field, check } from './html.js'
import { josa } from '../domain/text.js'

/** 오늘 이후 날짜를 볼 때 종목별 제안. 이미 답한 제안은 빼고, 적용한 제안은 목표로 보여 줍니다. */
export function suggestions() {
  const date = dates[S.i]
  if (!S.day || date < S.today) return []
  const prof = envFor(S.meta, S.days[date])
  return S.day.items.map((it, j) => {
    const s = suggest(it.name, sessions({ ...ctx(), today: date }, it.name), date, { maxKg: maxKgFor(byName(it.name)?.gear, prof) })
    return s && S.meta.progress?.[it.name]?.basedOn !== s.basedOn ? { ...s, j } : null
  }).filter(Boolean)
}

function applied(name) {
  const p = S.meta.progress?.[name]
  if (!p || p.decision !== 'apply') return ''
  const text = { raise: `목표 중량 ${p.to}kg`, lower: `목표 중량 ${p.to}kg`, restart: `${p.to ? p.to + 'kg, ' : ''}세트 하나 줄여 다시 시작`, reps: `목표 반복 ${p.to}회까지`, 'deload-sets': '이번 주 세트 약 1/3 줄이기', stop: '통증으로 증량 멈춤' }[p.action]
  return text ? `<p class="sub applied">${icon(10)}${esc(p.at)} 적용 · ${text}</p>` : ''
}

function prev(name) {
  const p = lastSets({ dates, byDate: exByDate, days: S.days, index: S.i, name, maxSets: MAX_SETS })
  if (!p) return '<p class=sub>지난 기록 없음 · 가벼운 무게로 시작하세요</p>'
  return '<p class="sub prev">지난 기록 · ' + short(p.index) + ' · ' + p.sets.map(([a, b]) => (a ? esc(a) + 'kg' : '맨몸') + ' × ' + (b ? esc(b) + '회' : '—')).join(', ') + '</p>'
}

const guideLabels = ['', '시작 자세', '동작', '주의할 점', '', '기구와 세팅', '대체 운동', '대체 자세', '준비 연습', '마무리 · 좌우 10~30초']
export const guide = g => {
  const e = byName(g[0])
  const extra = e ? '<b>호흡</b>' + esc(e.breathing) + (e.mistakes.length ? '<b>자주 하는 실수</b>' + e.mistakes.map(t => '· ' + esc(t)).join('<br>') : '') : ''
  return '<div class=guide>' + [5, 1, 2, 3].map(k => '<b>' + guideLabels[k] + '</b>' + g[k]).join('') + extra + [6, 7, 8, 9].map(k => '<b>' + guideLabels[k] + '</b>' + g[k]).join('') + '</div>'
}

/** 이름과 다른 기구로 하는 종목이면(예: 밴드로 하는 덤벨 컬) 그 기구와 자세를 알려 줍니다. */
function variantLine(meta) {
  const prof = envFor(S.meta, S.days[dates[S.i]])
  if (!meta || !prof) return ''
  return variantsFor(meta, usableGear(prof), prof.mode).map(v => `<p class=sub><b>${esc(josa(equipName(v.id), '으로'))}</b> 해요. ${esc(v.how)}</p>`).join('')
}

const future = () => dates[S.i] > S.today
export const REST_SEC = 90

// ---------- 대체 운동 ----------

export const SUB_REASONS = { absent: '기구가 없어요', busy: '기구를 누가 쓰고 있어요', broken: '기구가 고장 났어요', hard: '너무 어려워요', easy: '너무 쉬워요', pain: '아파요', time: '시간이 없어요', dislike: '다른 운동을 하고 싶어요' }

/** 대체 운동을 찾을 조건. 그날 고른 환경(없으면 지금 쓰는 환경) 기준이고, 환경이 없으면 모든 기구가 있다고 보고 알려 줍니다. */
export function subCondition() {
  const e = S.meta.env || {}, prof = envFor(S.meta, S.days[dates[S.i]])
  const injuries = Object.keys(e).filter(k => k.startsWith('a_') && e[k]).map(k => k.slice(2))
  const excluded = Object.keys(e).filter(k => k.startsWith('x_') && e[k]).map(k => k.slice(2))
  const base = { level: +e.level >= 2 ? 2 : 1, injuries, excluded }
  if (!prof) return { cond: conditions({ ...base, place: 'gym' }), wanted: [], prof: null }
  return { cond: conditions({ ...base, available: usableGear(prof), mode: prof.mode }), wanted: prof.wanted, prof }
}

function subPanel(j, name) {
  const st = S.subst
  if (!st || st.j !== j) return ''
  const head = `<div class="card subst" id="subst${j}"><b>${esc(name)} 대신 할 운동</b>`
  if (!st.reason) return head + `<p class=sub>왜 바꾸고 싶은지 고르면 그에 맞는 운동을 찾아요.</p><div class=grid>${Object.entries(SUB_REASONS).map(([k, t]) => `<button class=soft data-action="sub-reason" data-reason="${k}">${t}</button>`).join('')}</div><button class="soft wide" data-action="sub-close">그대로 할게요</button></div>`
  const { cond, wanted, prof } = subCondition()
  const exclude = (S.day?.items || []).map(i => i.name)
  const r = substitutes(name, st.reason, cond, { exclude, wanted, afterPain: !!st.afterPain })
  const note = prof ? `<p class=sub>${esc(prof.name)} 환경 기준 · ${SUB_REASONS[st.reason]}</p>` : '<p class=sub>운동 환경을 정하지 않아 모든 기구가 있다고 보고 찾았어요. 계획 화면의 운동 환경에서 정할 수 있어요.</p>'
  const tips = list => list.map(t => `<p class=sub>→ ${esc(t)}</p>`).join('')
  const foot = `<div class=grid><button class=soft data-action="sub-reason" data-reason="">이유 다시 고르기</button><button class=soft data-action="sub-close">그대로 할게요</button></div></div>`
  if (r.status === 'pain') {
    const areas = r.areas.map(a => AREAS[a] || a).join('·')
    return head + `<div class="card warn"><b>먼저 멈추세요</b>${r.tips.map(t => `<p>${esc(t)}</p>`).join('')}<p class=sub>통증을 기록했어요. 대체 운동은 자동으로 권하지 않아요.</p></div><button class="soft wide" data-action="sub-pain-list">${esc(josa(areas || '그 부위', '을'))} 쓰지 않는 운동 보기</button>` + foot
  }
  if (r.status === 'time') {
    const full = S.day?.items[j]?.fullSets || S.day?.items[j]?.sets || 1
    const opts = Array.from({ length: Math.max(0, full - 1) }, (_, k) => k + 1).map(n => `<button class="soft small" data-action="sub-sets" data-j="${j}" data-n="${n}">오늘은 ${n}세트만</button>`).join('')
    return head + note + `<div class="row wrap">${opts || '<p class=sub>이미 1세트예요. 다른 종목을 먼저 하고 남는 시간에 해 보세요.</p>'}</div>${tips(r.tips)}` + foot
  }
  const gearOff = r.gear?.length && prof ? `<button class="soft wide" data-action="sub-gear-off" data-gear="${esc(r.gear.join(','))}">${esc(prof.name)} 환경에서 ${esc(r.gear.map(equipName).join('·'))} 잠시 빼기</button>` : ''
  const body = r.status === 'ok'
    ? r.list.map(x => `<div class=line><div class=grow><b>${esc(x.name)}</b><br><small>${esc(x.why)}</small></div><div class="row wrap"><button class="primary small" data-action="sub-today" data-j="${j}" data-name="${esc(x.name)}">오늘만</button><button class="soft small" data-action="sub-week" data-j="${j}" data-name="${esc(x.name)}">이번 주만</button><button class="soft small" data-action="sub-until" data-j="${j}" data-name="${esc(x.name)}">정한 날까지</button><button class="soft small" data-action="sub-all" data-j="${j}" data-name="${esc(x.name)}">앞으로도</button></div></div>`).join('') + (r.tips ? tips(r.tips) : '') +
      `<label class=field>정한 날까지 바꿀 때 마지막 날<input type=date id=sub-until min="${S.today}" max="${addDays(S.today, MAX_UNTIL_DAYS)}" value="${esc(st.until || '')}"></label>` +
      `<p class=sub><b>오늘만</b>은 이날 기록에만 남고 계획은 그대로예요. <b>이번 주만</b>은 일요일까지, <b>정한 날까지</b>는 고른 날(${MAX_UNTIL_DAYS / 7}주 안)까지 바꾸고 그 뒤에는 원래 종목으로 돌아와요. <b>앞으로도</b>는 계획에서 이 종목을 모두 바꾼 새 버전을 만들어요(지난 날과 기록한 날은 그대로).</p>`
    : `<p>지금 조건으로는 바꿀 운동이 없어요.</p>${tips(r.tips)}`
  const never = st.reason === 'dislike' ? `<button class="soft wide" data-action="sub-exclude" data-name="${esc(name)}">${esc(josa(name, '을'))} 추천에서 빼기</button>` : ''
  return head + note + body + gearOff + never + foot
}

function swapLine(j, it) {
  const swap = it?.orig ? `<p class="sub applied">오늘만 바꿨어요 · 원래 계획 ${esc(it.orig)}${itemHasRecord(S.d, j) ? '' : ` <button class="soft small" data-action="sub-undo" data-j="${j}">원래대로</button>`}</p>` : ''
  const sets = it?.fullSets ? `<p class="sub applied">시간이 없어 오늘만 ${it.sets}세트 · 원래 ${it.fullSets}세트 <button class="soft small" data-action="sub-sets" data-j="${j}" data-n="">원래대로</button></p>` : ''
  return swap + sets
}

function exercise([, n, s, reps], j, sug) {
  const meta = byName(n), sets = Math.max(1, +s), it = S.day?.items[j]
  const canSwap = !future() && dates[S.i] === S.today && !itemHasRecord(S.d, j) && meta
  const swapBtn = canSwap && S.subst?.j !== j ? `<button class="soft small" data-action="sub-open" data-j="${j}">대체 운동 찾기</button>` : ''
  const goal = weightsOf(it)
  const rows = range(0, sets).map(k => `<div class="grid setrow">${field('w' + j + k, (k + 1) + '세트 ' + (goal[k] ? `목표 ${goal[k]}kg` : 'kg'))}${field('r' + j + k, '반복')}${check('c' + j + k, '완료')}</div>`).join('')
  const pain = S.d['pain' + j] ? `<p class="muted">이 종목은 멈추거나 ${meta ? '<b>' + esc(meta.guide[6]) + '</b>(으)로 바꿔 보세요' : '편한 동작으로 바꿔 보세요'}. 통증이 계속되면 전문가와 상담하세요.</p>` : ''
  const card = sug ? `<div class="card warn suggest"><b>제안</b><p>${esc(sug.text)}</p><div class=grid><button class=primary data-action="progress" data-name="${esc(n)}" data-decision="apply">적용</button><button class=soft data-action="progress" data-name="${esc(n)}" data-decision="keep">유지</button></div></div>` : ''
  const muscles = muscleText(meta)
  return `<div class=card><b>${j + 1}. ${esc(n)}</b><p>${[`${sets}세트`, esc(reps), ...itemExtra(it)].join(' · ')}</p>${muscles ? `<p class=sub>${esc(muscles)}</p>` : ''}${variantLine(meta)}${swapLine(j, it)}${applied(n)}${prev(n)}${card}${swapBtn}${subPanel(j, n)}${future() ? '' : `<button class="soft small" data-action="fill-last" data-j="${j}">지난 세트 값 넣기</button>${goal.length ? ` <button class="soft small" data-action="fill-plan" data-j="${j}">계획 무게 넣기</button>` : ''}${rows}${check('pain' + j, '이 종목에서 통증이 있어요')}${pain}`}${meta ? '<details><summary>자세 · 대체 동작</summary>' + guide(meta.guide) + '</details>' : ''}</div>`
}

export function count() {
  const { done, planned } = setCount(S.d, S.day)
  return `${done} / ${planned}세트`
}

function finish() {
  const day = S.day
  if (!day || day.type === 'rest' || future()) return ''
  const auto = suggestStatus(S.d, day), now = S.d.status
  return `<h2>운동 마치기</h2><div class=card id=finish><p class=sub>지금 기록으로는 <b>${STATUS[auto]}</b>에 가까워요.</p><div class="grid status">${['done', 'partial', 'skip'].map(s => `<button class="soft ${now === s ? 'on' : ''}" aria-pressed="${now === s}" data-action="set-status" data-status="${s}">${STATUS[s]}</button>`).join('')}</div><div class=grid>${field('min', '총 운동(분)')}${field('intensity', '힘든 정도(1~10)')}${field('fatigue', '피로도(1~5)')}</div>${field('note', '운동 메모', 'text')}<small>피로도와 반복 수는 다음 증량 제안에 쓰여요.</small></div>`
}

/** 오늘의 환경: 환경이 둘 이상이면 그날 운동할 곳을 고르고, 그곳에 없는 기구를 쓰는 종목을 알려 줍니다. 계획은 바꾸지 않습니다. */
function todayEnv() {
  const { profiles, active } = profilesOf(S.meta), date = dates[S.i]
  if (!active || !S.day?.items?.length || date < S.today) return ''
  const prof = envFor(S.meta, S.days[date]), usable = usableGear(prof)
  const pick = profiles.length > 1 ? `<label class=field>오늘 운동할 곳<select data-action="env-today">${profiles.map(p => `<option value="${esc(p.id)}" ${p.id === prof.id ? 'selected' : ''}>${esc(p.name)}${p.id === active.id ? ' (기본)' : ''}</option>`).join('')}</select></label>` : ''
  const lacks = S.day.items.map((it, j) => ({ j, name: it.name, slots: missingGear(byName(it.name), usable) })).filter(x => x.slots.length)
  const warn = lacks.map(x => `<div class=line><div class=grow><b>${esc(x.name)}</b><br><small>${esc(x.slots.map(s => s.map(equipName).join(' 또는 ')).join(', '))} 쓸 수 없음</small></div>${future() ? '' : `<button class="soft small" data-action="sub-open" data-j="${x.j}" data-reason="absent">대체 운동</button>`}</div>`).join('')
  if (!pick && !warn) return ''
  return `<div class="card${warn ? ' warn' : ''}">${pick}${warn ? `<p class=sub>${esc(prof.name)}에서는 아래 종목에 필요한 기구를 쓸 수 없어요(없거나 잠시 뺀 기구).</p>${warn}` : `<p class=sub>${esc(prof.name)} 기준으로 대체 운동과 증량 제안을 보여 줘요. 계획은 그대로예요.</p>`}${prof.note ? `<p class=sub>메모 · ${esc(prof.note)}</p>` : ''}</div>`
}

export function workout(extra, record) {
  const { r, ex, day } = S
  const sug = suggestions()
  const strength = ex.length ? `<div class=row><h2>근력 운동</h2><b id=count>${count()}</b></div>${ex.map((e, j) => exercise(e, j, sug.find(x => x.j === j))).join('')}` : ''
  const cardio = day?.cardio || +r[8] ? `<h2>유산소 · ${r[8]}분</h2><div class=card><p>${esc(r[7])}</p>${future() ? '' : `<div class=grid>${field('cardio', '유산소(분)')}${field('cardioKm', '거리(km)')}</div>`}</div>` : ''
  const notice = future() && day?.type !== 'rest' ? '<p class=muted>예정된 날이에요. 계획만 볼 수 있고, 그날이 되면 기록할 수 있어요.</p>' : ''
  return `<div class=row><h1>${esc(r[3])}</h1><span class=tag>${esc(r[15])}</span></div><p>${esc(r[13])} · ${esc(r[10])}</p>${notice}${todayEnv()}<div id=timer class=timer role=timer hidden></div>${r[3] == '휴식' ? '<p class=muted>오늘은 회복하는 날이에요. 가벼운 산책이나 스트레칭은 괜찮아요.</p>' : '<div class=card>' + check('warm', '준비운동 · ' + r[4]) + '</div>'}${strength}${future() ? '' : extra}${cardio}<div class=card>${check('cool', r[9])}<p class=sub>${esc(r[12])}</p></div>${finish()}<button class="soft wide" data-go="7">${icon(8)}달력에서 계획 바꾸기</button>${record}`
}
