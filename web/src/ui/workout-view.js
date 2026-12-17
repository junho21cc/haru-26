// 운동 수행 화면: 세트 기록과 완료, 지난 기록, 증량 제안, 통증, 마치기.
import { S, dates, exByDate, ctx } from '../state.js'
import { lastSets } from '../domain/records.js'
import { byName } from '../domain/exercises.js'
import { setCount, suggestStatus, STATUS, MAX_SETS } from '../domain/log.js'
import { suggest, sessions } from '../domain/progress.js'
import { icon, esc, range, short, field, check } from './html.js'

/** 오늘 이후 날짜를 볼 때 종목별 제안. 이미 답한 제안은 빼고, 적용한 제안은 목표로 보여 줍니다. */
export function suggestions() {
  const date = dates[S.i]
  if (!S.day || date < S.today) return []
  return S.day.items.map((it, j) => {
    const s = suggest(it.name, sessions({ ...ctx(), today: date }, it.name), date)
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
export const guide = g => '<div class=guide>' + [5, 1, 2, 3, 6, 7, 8, 9].map(k => '<b>' + guideLabels[k] + '</b>' + g[k]).join('') + '</div>'

const future = () => dates[S.i] > S.today
export const REST_SEC = 90

function exercise([, n, s, reps], j, sug) {
  const meta = byName(n), sets = Math.max(1, +s)
  const rows = range(0, sets).map(k => `<div class="grid setrow">${field('w' + j + k, (k + 1) + '세트 kg')}${field('r' + j + k, '반복')}${check('c' + j + k, '완료')}</div>`).join('')
  const pain = S.d['pain' + j] ? `<p class="muted">이 종목은 멈추거나 ${meta ? '<b>' + esc(meta.guide[6]) + '</b>(으)로 바꿔 보세요' : '편한 동작으로 바꿔 보세요'}. 통증이 계속되면 전문가와 상담하세요.</p>` : ''
  const card = sug ? `<div class="card warn suggest"><b>제안</b><p>${esc(sug.text)}</p><div class=grid><button class=primary data-action="progress" data-name="${esc(n)}" data-decision="apply">적용</button><button class=soft data-action="progress" data-name="${esc(n)}" data-decision="keep">유지</button></div></div>` : ''
  return `<div class=card><b>${j + 1}. ${esc(n)}</b><p>${sets}세트 · ${esc(reps)}</p>${applied(n)}${prev(n)}${card}${future() ? '' : `<button class="soft small" data-action="fill-last" data-j="${j}">지난 세트 값 넣기</button>${rows}${check('pain' + j, '이 종목에서 통증이 있어요')}${pain}`}${meta ? '<details><summary>자세 · 대체 동작</summary>' + guide(meta.guide) + '</details>' : ''}</div>`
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

export function workout(extra, record) {
  const { r, ex, day } = S
  const sug = suggestions()
  const strength = ex.length ? `<div class=row><h2>근력 운동</h2><b id=count>${count()}</b></div>${ex.map((e, j) => exercise(e, j, sug.find(x => x.j === j))).join('')}` : ''
  const cardio = day?.cardio || +r[8] ? `<h2>유산소 · ${r[8]}분</h2><div class=card><p>${esc(r[7])}</p>${future() ? '' : `<div class=grid>${field('cardio', '유산소(분)')}${field('cardioKm', '거리(km)')}</div>`}</div>` : ''
  const notice = future() && day?.type !== 'rest' ? '<p class=muted>예정된 날이에요. 계획만 볼 수 있고, 그날이 되면 기록할 수 있어요.</p>' : ''
  return `<div class=row><h1>${esc(r[3])}</h1><span class=tag>${esc(r[15])}</span></div><p>${esc(r[13])} · ${esc(r[10])}</p>${notice}<div id=timer class=timer role=timer hidden></div>${r[3] == '휴식' ? '<p class=muted>오늘은 회복하는 날이에요. 가벼운 산책이나 스트레칭은 괜찮아요.</p>' : '<div class=card>' + check('warm', '준비운동 · ' + r[4]) + '</div>'}${strength}${future() ? '' : extra}${cardio}<div class=card>${check('cool', r[9])}<p class=sub>${esc(r[12])}</p></div>${finish()}<button class="soft wide" data-go="7">${icon(8)}달력에서 계획 바꾸기</button>${record}`
}
