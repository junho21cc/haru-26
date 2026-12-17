// 앱 시작, 저장, 이벤트 처리.
import { S, dates, select, mon, setPlans, legacyDates } from './state.js'
import { kstDate, clampIndex } from './domain/dates.js'
import { LEGACY_KEY, SCHEMA_VERSION, fromLegacy, toLegacy, toBackup, parseBackup } from './domain/migrate.js'
import { openStore } from './storage/store.js'
import * as V from './ui/views.js'
import * as PV from './ui/profile-view.js'
import * as PL from './ui/plan-view.js'
import { recommend } from './domain/recommend.js'
import { planVersion, checkDraft } from './domain/plan.js'
import { evaluate } from './domain/profile.js'
import { num, lastSets } from './domain/records.js'
import { exByDate } from './state.js'
import * as WV from './ui/workout-view.js'
import * as FV from './ui/food-view.js'
import { MEALS, MAX_SETS, portion, copyMeals, mealState } from './domain/log.js'

const $ = s => document.querySelector(s)
let store, toastTimer

function toast(s) {
  $('#toast').textContent = s
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('#toast').textContent = ''), 3000)
}

function setSaveState(state) {
  S.saveState = state
  const el = $('header .save')
  if (el) { el.className = 'save ' + state; el.textContent = { saving: '저장 중', saved: '기기에 저장됨', error: '저장 실패' }[state] }
  if (state === 'error') toast('저장하지 못했어요. 저장 공간을 확인하고 백업해 두세요.')
}

function render() {
  select()
  $('header').innerHTML = V.header()
  $('nav').innerHTML = V.nav()
  $('#dates').innerHTML = V.datesBar()
  $('#app').innerHTML = V.screen() + V.footer()
}

function go(tab, day = S.i) {
  S.health = false
  S.tab = tab
  S.i = Math.max(0, Math.min(dates.length - 1, day))
  render()
  scrollTo(0, 0)
}

// ---------- 저장 ----------

/** 선택한 날의 값을 바꿉니다. 빈 기록은 저장소에서 지웁니다. */
function setDay(k, v) {
  const date = dates[S.i]
  const day = S.days[date] ? S.days[date] : (S.days[date] = S.d)
  day[k] = v
  if (!Object.values(day).some(x => x !== '' && x !== false)) delete S.days[date]
  store.putDay(date, S.days[date] || {}).catch(() => {})
}

function setMeta(k, v) {
  S.meta[k] = v
  store.putMeta(S.meta).catch(() => {})
}

/** 내 정보처럼 묶음으로 저장하는 값 (meta.profile.kg 등) */
const GROUPS = ['profile', 'goal', 'health', 'manual', 'env']
function setGroup(group, k, v) {
  const next = { ...(S.meta[group] || {}), [k]: v }
  if (v === '' || v === false) delete next[k]
  setMeta(group, next)
}

/** 목표를 확정합니다. 이전 목표는 지우지 않고 기록으로 남깁니다. */
function saveTarget(source) {
  let t
  if (source === 'auto') {
    const e = evaluate(S.meta, S.days, S.today)
    if (e.status !== 'ok' || e.result.conflicts.length) return toast('지금 입력으로는 목표를 확정할 수 없어요.')
    const { version, kcal, protein, fat, carb, fiber, sodiumMax, water } = e.result
    t = { version, kcal, protein, fat, carb, fiber, sodiumMax, water, input: e.input }
  } else {
    // 비운 칸은 0이 아니라 '정하지 않음'으로 둡니다.
    const m = S.meta.manual || {}, kcal = num(m.kcal)
    if (!(kcal >= 800 && kcal <= 6000)) return toast('열량은 800~6,000kcal로 입력해 주세요.')
    t = { kcal }
    for (const k of ['protein', 'fat', 'carb']) {
      if (m[k] === undefined || m[k] === '') continue
      if (!(num(m[k]) >= 0 && num(m[k]) <= 600)) return toast('영양소는 0~600g으로 입력해 주세요.')
      t[k] = num(m[k])
    }
  }
  setMeta('targets', [...(S.meta.targets || []), { at: S.today, source, ...t }])
  $('#plan').innerHTML = PV.planCard()
  toast('목표를 확정했어요. 홈에 표시돼요.')
}

async function start() {
  store = await openStore(setSaveState)
  let data = await store.load()
  if (!data) data = await migrate()
  Object.assign(S, { days: data.days, meta: data.meta, sys: data.sys })
  setPlans(data.plans)
  S.today = kstDate()
  S.start = clampIndex(dates, S.today)
  S.i = S.start
  render()
  if (store.kind !== 'indexeddb') toast('이 브라우저는 기본 저장소를 사용해요. 백업을 자주 받아 두세요.')
}

/** 처음 실행할 때 이전 형식(haru26-v1)을 옮깁니다. 원본은 지우지 않습니다. */
async function migrate() {
  let legacy = {}, from = null
  const raw = localStorage.getItem(LEGACY_KEY)
  if (raw) {
    try { legacy = JSON.parse(raw); from = LEGACY_KEY } catch { toast('이전 기록을 읽지 못했어요. 원본은 그대로 남아 있어요.') }
  }
  const { days, meta } = fromLegacy(legacy, legacyDates)
  const data = { days, meta, plans: [], sys: { schemaVersion: SCHEMA_VERSION, createdAt: new Date().toISOString(), migratedFrom: from } }
  await store.replaceAll(data)
  return data
}

// ---------- 입력 ----------

const invalid = (el, k) => el.type == 'number' && (+el.value < 0 || k == 'sleep' && +el.value > 24 ||
  ['fatigue', 'mood'].includes(k) && el.value && (!Number.isInteger(+el.value) || +el.value > 5 || +el.value < 1) ||
  k == 'intensity' && el.value && (!Number.isInteger(+el.value) || +el.value > 10 || +el.value < 1) || k == 'fat' && +el.value > 100)

document.addEventListener('input', e => {
  const el = e.target, k = el.dataset.k
  if (el.dataset.dk !== undefined && el.type !== 'checkbox' && el.tagName !== 'SELECT') return setDraft(el, false)
  if (!k) return
  if (invalid(el, k)) { el.value = ''; toast('입력 범위를 확인해 주세요') }
  const v = el.type == 'checkbox' ? el.checked : el.value
  const owner = el.dataset.owner
  if (GROUPS.includes(owner)) setGroup(owner, k, v)
  else owner == 'meta' ? setMeta(k, v) : setDay(k, v)
  // 직접 입력칸은 결과 카드 안에 있어서, 다시 그리면 입력 중인 칸을 잃습니다.
  if (S.tab == 6 && owner != 'manual') { $('#plan').innerHTML = PV.planCard(); $('#composition').innerHTML = PV.composition() }
  // 화면 전체를 다시 그리지 않고 바뀐 숫자만 고칩니다.
  if (S.tab == 3) $('#total').innerHTML = V.totals()
  if (S.tab == 7 && owner == 'env' && el.type == 'checkbox') render()
  if (S.tab == 1) {
    if ($('#count')) $('#count').textContent = WV.count()
    // 세트를 완료하면 휴식 시간을 셉니다. 남은 시간은 실제 시각으로 계산해서 화면이 꺼져도 맞습니다.
    if (/^c\d+$/.test(k) && el.checked) { S.timerEnd = Date.now() + WV.REST_SEC * 1000; tick() }
    if (/^pain\d+$/.test(k) || /^c\d+$/.test(k) && $('#finish')) renderKeep()
  }
  if (S.tab == 2 && $('#intake')) $('#intake').innerHTML = FV.intakeCard()
  if (S.tab == 5) $('#report').textContent = V.report()
})

document.addEventListener('click', e => {
  const el = e.target.closest('[data-go],[data-day],[data-action]')
  if (!el || el.tagName == 'INPUT' || el.tagName == 'SELECT') return
  if (el.dataset.go !== undefined || el.dataset.day !== undefined) {
    return go(el.dataset.go !== undefined ? +el.dataset.go : S.tab, el.dataset.day !== undefined ? +el.dataset.day : S.i)
  }
  const actions = {
    backup, 'backup-legacy': backupLegacy, print: () => window.print(),
    share, 'copy-report': () => copy(V.report()),
    'copy-extra': () => { const t = V.extraText(); t ? copy(t) : toast('수행 기록을 먼저 입력하세요.') },
    transfer: () => copy(V.transferText(+el.dataset.n)),
    'save-target': () => saveTarget('auto'), 'save-manual': () => saveTarget('manual'),
    'plan-mode': () => { S.planMode = el.dataset.mode; S.draftPreview = false; render() },
    'cal-month': () => { S.calMonth = el.dataset.month; render() },
    'cal-pick': () => pickDate(el.dataset.date),
    'cal-rest': () => addEdit({ op: 'rest', date: S.pick, scope: S.scope }),
    'swap-start': () => { S.swapFrom = S.pick; render() },
    'swap-cancel': () => { S.swapFrom = ''; render() },
    'pending-clear': () => { S.pending = []; render() },
    'pending-save': () => { const p = PL.preview(); if (p?.next) savePlan(p.next, '새 버전으로 바꿨어요. 지난 날짜는 그대로예요.') },
    'reco-run': runRecommend,
    'draft-new': () => { S.reco = null; setMeta('planDraft', PL.templateDraft(el.dataset.template, S.today)); render() },
    'draft-preview': () => { S.draftPreview = true; $('#draft-preview').innerHTML = PL.draftDiff() },
    'draft-save': saveDraft,
    'draft-discard': () => { if (confirm('초안을 버릴까요?')) { setMeta('planDraft', null); S.reco = null; render() } },
    'item-remove': () => editDraft(d => d.pattern[+el.dataset.slot].items.splice(+el.dataset.item, 1)),
    'onboard-hide': () => { setMeta('onboardHidden', true); render() },
    'fill-last': () => fillLast(+el.dataset.j),
    'set-status': () => { setDay('status', S.d.status === el.dataset.status ? '' : el.dataset.status); renderKeep() },
    progress: () => decide(el.dataset.name, el.dataset.decision),
    'timer-stop': () => { S.timerEnd = 0; tick() },
    meal: () => setMeal(+el.dataset.k, el.dataset.v),
    water: () => { const ml = +el.dataset.ml; setDay('water', ml ? String(num(S.d.water) + ml) : ''); renderKeep() },
    'food-add': addFood,
    'food-recent': () => pushFood(structuredClone(FV.recent()[+el.dataset.n])),
    'food-mine': () => { const f = (S.meta.foods || [])[+$('#myfood').value], a = num($('#myamount').value); a > 0 && f ? pushFood(portion(f, a)) : toast('먹은 양을 입력하세요.') },
    'food-remove': () => { const list = (S.d.foods || []).filter((_, n) => n !== +el.dataset.n); setDay('foods', list.length ? list : ''); renderKeep() },
    'myfood-remove': () => { setMeta('foods', (S.meta.foods || []).filter((_, n) => n !== +el.dataset.n)); renderKeep() },
    'copy-meals': () => copyFrom(+el.dataset.back),
    period: () => { S.period = el.dataset.kind; render() },
  }
  actions[el.dataset.action]?.()
})

document.addEventListener('change', e => {
  const el = e.target
  switch (el.dataset.action) {
    case 'pick-date': if (dates.includes(el.value)) go(S.tab, dates.indexOf(el.value)); break
    case 'extra': setDay('extra', el.value); $('#optionbody').innerHTML = V.optionBody(); break
    case 'family-month': go(5, dates.findIndex((d, j) => mon(j) == +el.value)); break
    case 'health': S.health = el.checked; $('#report').textContent = V.report(); break
    case 'restore': restore(el); break
    case 'scope': S.scope = el.value; break
    case 'period-from': S.custom = { ...S.custom, from: el.value }; render(); break
    case 'period-to': S.custom = { ...S.custom, to: el.value }; render(); break
    case 'cal-replace': if (el.value) addEdit({ op: 'replace', date: S.pick, index: +el.dataset.index, name: el.value, scope: S.scope }); break
    case 'item-add': if (el.value) editDraft(d => d.pattern[+el.dataset.slot].items.push({ name: el.value })); break
    default: if (el.dataset.dk !== undefined && (el.type === 'checkbox' || el.tagName === 'SELECT')) setDraft(el, true)
  }
})

// ---------- 하루 기록 ----------

/** 스크롤 위치를 지키며 다시 그립니다. */
function renderKeep() {
  const y = scrollY
  render()
  scrollTo(0, y)
  tick()
}

function tick() {
  const el = $('#timer')
  if (!el) return
  const left = Math.round((S.timerEnd - Date.now()) / 1000)
  if (!S.timerEnd || left <= -30) { el.hidden = true; S.timerEnd = left <= -30 ? 0 : S.timerEnd; return }
  el.hidden = false
  el.innerHTML = left > 0 ? `휴식 <b>${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</b> <button class="soft small" data-action="timer-stop">건너뛰기</button>` : '<b>다음 세트를 시작하세요</b>'
}
setInterval(tick, 1000)

/** 같은 종목의 지난 세트 값을 빈칸에만 넣습니다. */
function fillLast(j) {
  const p = lastSets({ dates, byDate: exByDate, days: S.days, index: S.i, name: S.ex[j][1], maxSets: MAX_SETS })
  if (!p) return toast('지난 기록이 없어요.')
  p.sets.forEach(([w, r], k) => {
    if (k >= +S.ex[j][2]) return
    if (w && !S.d['w' + j + k]) setDay('w' + j + k, w)
    if (r && !S.d['r' + j + k]) setDay('r' + j + k, r)
  })
  renderKeep()
}

/** 증량 제안에 답합니다. 답과 근거를 남기고, 같은 근거로는 다시 묻지 않습니다. */
function decide(name, decision) {
  const s = WV.suggestions().find(x => x.name === name)
  if (!s) return
  const { rule, action, from, to, basedOn, version } = s
  setMeta('progress', { ...(S.meta.progress || {}), [name]: { at: S.today, decision, rule, action, from, to, basedOn, version } })
  renderKeep()
  toast(decision === 'apply' ? '적용했어요. 목표로 표시돼요.' : '지금 그대로 유지해요.')
}

function setMeal(k, v) {
  // 같은 버튼을 다시 누르면 선택을 지웁니다. 이전 앱의 끼니 체크는 새 상태로 옮깁니다.
  const [key, legacy] = MEALS[k]
  setDay(key, mealState(S.d, k) === v ? '' : v)
  if (S.d[legacy]) setDay(legacy, false)
  renderKeep()
}

function pushFood(f) {
  if (!f) return
  setDay('foods', [...(Array.isArray(S.d.foods) ? S.d.foods : []), f])
  renderKeep()
}

function addFood() {
  const v = id => $('#' + id).value.trim(), name = v('fname').slice(0, 40), amount = num(v('famount'))
  if (!name || !(amount > 0)) return toast('이름과 먹은 양을 입력하세요.')
  const f = { name, amount: String(amount), unit: v('funit') }
  for (const k of ['kcal', 'protein', 'carb', 'fat', 'sodium']) {
    const x = v('f' + k)
    if (x !== '' && !(num(x) >= 0 && num(x) <= 20000)) return toast('영양값을 확인해 주세요.')
    f[k] = x === '' ? '' : num(x)
  }
  if ($('#fsave').checked) { const { amount: _, ...base } = f; setMeta('foods', [...(S.meta.foods || []), { ...base, per: amount }]) }
  pushFood(f)
}

function copyFrom(back) {
  const from = dates[S.i - back]
  const c = from && copyMeals(S.days[from])
  if (!c || !Object.keys(c).length) return toast('복사할 식단 기록이 없어요.')
  if ((S.d.foods?.length || MEALS.some(([k]) => S.d[k])) && !confirm('이날 식단 기록을 덮어쓸까요?')) return
  for (const [k] of MEALS) setDay(k, c[k] || '')
  setDay('foods', c.foods || '')
  renderKeep()
  toast(`${+from.slice(5, 7)}월 ${+from.slice(8)}일 식단을 복사했어요.`)
}

// ---------- 운동 계획 ----------

function pickDate(d) {
  if (S.swapFrom && d !== S.swapFrom) {
    const from = S.swapFrom
    S.swapFrom = ''
    return addEdit({ op: 'swap', date: from, other: d })
  }
  S.pick = d
  render()
}

/** 바꾸기를 미리보기에 더합니다. 잠긴 날짜가 들어가면 더하지 않습니다. */
function addEdit(edit) {
  S.pending = [...S.pending, edit]
  const p = PL.preview()
  if (!p || p.error) { S.pending = S.pending.slice(0, -1); toast(p ? '지난 날이나 운동을 기록한 날은 바꿀 수 없어요.' : '바뀌는 내용이 없어요.') }
  render()
}

function savePlan(next, message) {
  const plans = [...S.versions, next]
  S.pending = []
  setPlans(plans)
  store.putPlans(plans).catch(() => {})
  S.i = Math.min(S.i, dates.length - 1)
  S.start = clampIndex(dates, S.today)
  render()
  toast(message)
}

function runRecommend() {
  const r = recommend(PL.recommendInput())
  S.reco = r
  if (r.status === 'ok') { setMeta('planDraft', r.draft); S.planMode = 'draft'; S.draftPreview = false }
  render()
}

function saveDraft() {
  const d = S.meta.planDraft
  if (!d || checkDraft(d, S.today, S.days).length) return toast('초안 입력을 확인해 주세요.')
  const source = S.reco?.status === 'ok' ? 'recommend' : 'manual'
  savePlan(planVersion(S.versions, d, S.today, source), d.start + '부터 새 계획을 적용해요.')
  setMeta('planDraft', null)
  S.reco = null
  S.planMode = 'calendar'
  render()
}

function editDraft(fn) {
  const d = structuredClone(S.meta.planDraft)
  fn(d)
  setMeta('planDraft', d)
  S.draftPreview = false
  render()
}

const DRAFT_NUM = ['weeks', 'level', 'sets', 'cardioMin']
/** 초안 칸 입력. 글자 입력 중에는 화면을 다시 그리지 않고 예상 시간과 오류만 고칩니다. */
function setDraft(el, rerender) {
  const d = structuredClone(S.meta.planDraft), k = el.dataset.dk
  let v = el.type === 'checkbox' ? el.checked : el.value
  if (DRAFT_NUM.includes(k)) v = v === '' ? '' : Number(v)
  const slot = el.dataset.slot !== undefined ? d.pattern[+el.dataset.slot] : null
  if (!slot) d[k] = v
  else if (el.dataset.item !== undefined) slot.items[+el.dataset.item][k] = v
  else if (k === 'type') Object.assign(slot, v === 'rest' ? { type: 'rest', title: '휴식', items: [], cardio: null } : { type: v, title: slot.type === 'rest' ? (v === 'cardio' ? '유산소' : '근력') : slot.title })
  else if (k === 'cardioName') slot.cardio = v ? { name: v, min: slot.cardio?.min || 15, max: 180 } : null
  else if (k === 'cardioMin') slot.cardio && (slot.cardio.min = Math.max(5, Math.min(180, +v || 5)))
  else slot[k] = v
  setMeta('planDraft', d)
  S.draftPreview = false
  if (rerender) return render()
  if (slot) $('#est' + el.dataset.slot).textContent = PL.slotEstimate(d, +el.dataset.slot)
  $('#draft-errors').innerHTML = checkDraft(d, S.today, S.days).map(t => `<p class=warn-text>${t}</p>`).join('')
  $('[data-action=draft-save]').disabled = checkDraft(d, S.today, S.days).length > 0
  $('#draft-preview').innerHTML = ''
}

// ---------- 공유·백업 ----------

async function share() {
  if (navigator.share) {
    try { await navigator.share({ text: V.report() }); return } catch (e) { if (e.name == 'AbortError') return }
  }
  copy(V.report())
}

async function copy(s) {
  if (!s.trim()) return toast('먼저 기록을 입력해 주세요')
  try { await navigator.clipboard.writeText(s); toast('복사했어요. 원하는 곳에 붙여넣으세요.') } catch { prompt('아래 내용을 복사하세요.', s) }
}

function download(obj, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: 'application/json' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

function backup() {
  setMeta('lastBackup', S.today)
  if (S.tab == 0) render()
  download(toBackup(S), 'haru-' + S.today + '.json')
}

const backupLegacy = () => download(toLegacy(S, legacyDates), 'haru26-' + S.today + '.json')

async function restore(el) {
  let data
  try { data = parseBackup(JSON.parse(await el.files[0].text()), legacyDates) } catch { el.value = ''; return toast('올바른 백업 파일을 선택하세요.') }
  const n = Object.keys(data.days).length, plans = data.plans.length, foods = data.meta.foods?.length || 0
  const range = n ? Object.keys(data.days).sort() : []
  const summary = `백업 내용: 기록한 날 ${n}일${n ? ` (${range[0]} ~ ${range.at(-1)})` : ''}, 계획 버전 ${plans}개, 목표 ${data.meta.targets?.length || 0}개, 내 음식 ${foods}개`
  if (!confirm(summary + '\n\n지금 기록(' + Object.keys(S.days).length + '일)을 이 내용으로 교체할까요?')) { el.value = ''; return }
  try {
    await store.replaceAll({ ...data, sys: { ...S.sys, restoredAt: new Date().toISOString() } })
    Object.assign(S, { days: data.days, meta: data.meta })
    setPlans(data.plans)
    S.start = clampIndex(dates, S.today)
    go(4, S.start)
    toast('백업을 복원했어요.')
  } catch { toast('복원하지 못했어요. 기존 기록은 그대로예요.') }
}

// ---------- 날짜 갱신 ----------

function refreshToday() {
  const t = kstDate()
  if (t == S.today || document.activeElement?.matches('input,select,textarea')) return
  const wasToday = S.i == S.start
  S.today = t
  S.start = clampIndex(dates, t)
  wasToday ? go(S.tab, S.start) : render()
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshToday() })
setInterval(refreshToday, 60000)

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js')

start().catch(err => {
  console.error(err)
  $('#app').innerHTML = '<div class=card><b>앱을 열지 못했어요.</b><p>브라우저를 새로 고쳐 주세요. 기록은 지우지 않았어요.</p></div>'
})
