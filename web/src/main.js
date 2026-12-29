// 앱 시작, 저장, 이벤트 처리.
import { S, dates, select, mon, setPlans, legacyDates, refreshEx, planOf, dayOf } from './state.js'
import { kstDate, clampIndex, weekday, addDays } from './domain/dates.js'
import { LEGACY_KEY, SCHEMA_VERSION, fromLegacy, toLegacy, toBackup, parseBackup } from './domain/migrate.js'
import { openStore } from './storage/store.js'
import { receiptKeys, getReceipt, putReceipt, removeReceipt, clearReceipts, allReceipts } from './storage/files.js'
import { fitSize, checkReceiptFile, pickQuality, QUALITIES, MAX_BYTES, pickForBackup, toBase64, readBackupReceipts } from './domain/receipt.js'
import * as V from './ui/views.js'
import * as PV from './ui/profile-view.js'
import * as PL from './ui/plan-view.js'
import * as Sync from './services/sync.js'
import * as Items from './actions/items.js'
import { bind } from './actions/context.js'
import { setProfile, addProfile, useProfile, deleteProfile, duplicateProfile } from './actions/environment.js'
import { profilesOf, envFor } from './domain/equipment.js'
import * as RL from './domain/reco-log.js'
import * as CV from './ui/coach-view.js'
import { reminderBar } from './ui/reminder-view.js'
import { REMINDERS, readSettings, dueReminders, kstTime, remindersToIcs } from './domain/reminders.js'
import { applyText, adjustedTarget } from './domain/coach.js'
import { targetOn } from './domain/insights.js'
import * as AV from './ui/auth-view.js'
import { recommend } from './domain/recommend.js'
import { planVersion, checkDraft, applyEdits, diff, hasWorkoutRecord, itemHasRecord, checkUntil, revertLast, draftEnd, syncEnd, movePlan, parseWeights, weightsOf } from './domain/plan.js'
import { josa } from './domain/text.js'
import { evaluate } from './domain/profile.js'
import { num, lastSets } from './domain/records.js'
import { exByDate } from './state.js'
import * as WV from './ui/workout-view.js'
import * as FV from './ui/food-view.js'
import { MEALS, MAX_SETS, copyMeals } from './domain/log.js'
import * as FA from './actions/food.js'
import * as LA from './actions/ledger.js'
import * as SV from './ui/stats-view.js'
import * as BA from './actions/budget.js'
import * as IA from './actions/inventory.js'
import * as MA from './actions/meals.js'
import * as SA from './actions/shopping.js'
import * as RA from './actions/recipes.js'
import * as RV from './ui/recommend-view.js'
import { rangeOf } from './domain/budget.js'
import { P } from './data/plan-2027.js'
import * as MV from './ui/money-view.js'
import { allocateDraft, draftOf, emptyDraft, lineGap, txnFromDraft } from './domain/ledger.js'
import { NUTRIENTS, publicDraft, normalizeBarcode } from './domain/food.js'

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
  if (el) { el.className = 'save ' + state; el.textContent = V.saveLabel() }
  if (state === 'error') toast('저장하지 못했어요. 저장 공간을 확인하고 백업해 두세요.')
}

/** 서버가 있는 주소에서 로그인하지 않았으면 가입·로그인 화면만 보여 줍니다. GitHub Pages처럼 서버가 없는 주소는 지금처럼 열립니다. */
function locked() {
  const sv = S.server, st = S.syncState || {}
  if (sv.me) return false
  if (sv.available) return true
  return !!st.apiSeen && !st.owner && (sv.available === null || sv.offline)
}

function render() {
  if (locked()) {
    $('header').innerHTML = $('nav').innerHTML = $('#dates').innerHTML = ''
    $('#app').innerHTML = AV.gate()
    return
  }
  select()
  $('header').innerHTML = V.header()
  $('nav').innerHTML = V.nav()
  $('#dates').innerHTML = V.datesBar()
  $('#app').innerHTML = V.screen() + V.footer()
  // 화면을 다시 그려도 찍던 카메라 영상을 이어 붙이고, 식단 화면을 떠나면 카메라를 끕니다.
  if (scanStream) { const v = $('#scan-video'); if (v) { v.srcObject = scanStream; v.play().catch(() => {}) } else stopScan() }
}

function go(tab, day = S.i) {
  S.health = false
  S.subst = null
  S.tab = tab
  S.i = Math.max(0, Math.min(dates.length - 1, day))
  render()
  scrollTo(0, 0)
}

// ---------- 저장 ----------

/** 선택한 날의 값을 바꿉니다. 빈 기록은 저장소에서 지웁니다. */
function setDay(k, v) {
  setTimeout(checkReminders) // 기록하면 그 알림을 거둡니다
  const date = dates[S.i]
  const day = S.days[date] ? S.days[date] : (S.days[date] = S.d)
  day[k] = v
  if (!Object.values(day).some(x => x !== '' && x !== false)) delete S.days[date]
  store.putDay(date, S.days[date] || {}).catch(() => {})
  trackSync('day', date, k, v)
}

function setMeta(k, v) {
  S.meta[k] = v
  store.putMeta(S.meta).catch(() => {})
  trackSync('meta', 'meta', k, v)
}

/** 내 정보처럼 묶음으로 저장하는 값 (meta.profile.kg 등) */
const GROUPS = ['profile', 'goal', 'health', 'manual', 'env', 'life', 'limits']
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
  store = await openStore(setSaveState, {
    onBlocked: () => { $('#app').innerHTML = '<div class=card><h2>잠시만요</h2><p>하루씩이 다른 탭이나 창에서 예전 버전으로 열려 있어요. 그 탭을 닫으면 자동으로 이어져요. 기록은 그대로예요.</p></div>' },
    onVersionChange: () => { $('#app').innerHTML = '<div class=card><h2>새 버전이 열렸어요</h2><p>다른 탭에서 하루씩 새 버전을 열었어요. 이 탭을 다시 불러와 주세요.</p><button class=primary id=reload>다시 불러오기</button></div>'; $('#reload').onclick = () => location.reload() },
  })
  let data = await store.load()
  if (!data) data = await migrate()
  Object.assign(S, { days: data.days, meta: data.meta, items: data.items || {}, sys: data.sys, syncState: data.sync || Sync.emptyState() })
  bind({ store, setMeta, setDay, trackSync, render, renderKeep, toast })
  setPlans(data.plans)
  S.today = kstDate()
  const rk = await receiptKeys()
  S.receiptsOk = rk !== null
  S.receipts = new Set(rk || [])
  FA.migrateLegacyFoods()
  S.start = clampIndex(dates, S.today)
  S.i = S.start
  loginNotice()
  render()
  if (store.kind !== 'indexeddb') toast('이 브라우저는 기본 저장소를 사용해요. 백업을 자주 받아 두세요.')
  checkServer()
}

/** 처음 실행할 때 이전 형식(haru26-v1)을 옮깁니다. 원본은 지우지 않습니다. */
async function migrate() {
  let legacy = {}, from = null
  const raw = localStorage.getItem(LEGACY_KEY)
  if (raw) {
    try { legacy = JSON.parse(raw); from = LEGACY_KEY } catch { toast('이전 기록을 읽지 못했어요. 원본은 그대로 남아 있어요.') }
  }
  const { days, meta } = fromLegacy(legacy, legacyDates)
  const data = { days, meta, plans: [], items: {}, sys: { schemaVersion: SCHEMA_VERSION, createdAt: new Date().toISOString(), migratedFrom: from } }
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
  if (el.dataset.tx) { S.txnDraft[el.dataset.tx] = el.value; if ($('#tx-gap')) $('#tx-gap').innerHTML = MV.gapText(); return }
  if (el.dataset.line !== undefined) { S.txnDraft.lines[+el.dataset.line][el.dataset.lk] = el.value; if ($('#tx-gap')) $('#tx-gap').innerHTML = MV.gapText(); return }
  if (el.dataset.acc || el.dataset.cat || el.dataset.loc || el.dataset.inv || el.id?.startsWith('inv-') || el.dataset.slot || el.dataset.slotToggle || ['food-slot', 'slot-name'].includes(el.id) || el.id?.startsWith('dt-') || el.dataset.shPacks || el.dataset.shCheck || el.dataset.f || el.id?.startsWith('sh')) return
  if (el.id === 'food-q') { S.foodQuery = el.value; $('#food-results').innerHTML = FV.foodResults(); $('#public-foods').innerHTML = FV.publicResults(); return }
  if (!k) return
  if (invalid(el, k)) { el.value = ''; toast('입력 범위를 확인해 주세요') }
  const v = el.type == 'checkbox' ? el.checked : el.value
  const owner = el.dataset.owner
  if (owner == 'envp') { setProfile(k, v); if (el.type != 'text' && el.type != 'number') render(); return }
  if (GROUPS.includes(owner)) setGroup(owner, k, v)
  else owner == 'meta' ? setMeta(k, v) : setDay(k, v)
  // 직접 입력칸은 결과 카드 안에 있어서, 다시 그리면 입력 중인 칸을 잃습니다.
  if (S.tab == 6 && owner != 'manual') { $('#plan').innerHTML = PV.planCard(); $('#composition').innerHTML = PV.composition() }
  if (S.tab == 6 && owner == 'life') $('#life-problems').innerHTML = PV.lifeWarnings()
  // 화면 전체를 다시 그리지 않고 바뀐 숫자만 고칩니다.
  if (S.tab == 3) $('#total').innerHTML = V.totals()
  if (S.tab == 7 && owner == 'env' && el.type == 'checkbox') render()
  if (S.tab == 1) {
    if ($('#count')) $('#count').textContent = WV.count()
    // 세트를 완료하면 휴식 시간을 셉니다. 남은 시간은 실제 시각으로 계산해서 화면이 꺼져도 맞습니다.
    if (/^c\d+$/.test(k) && el.checked) { S.timerEnd = Date.now() + (S.day?.items[+k.slice(1, -1)]?.rest || WV.REST_SEC) * 1000; tick() }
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
    backup, 'backup-receipts': backupWithReceipts, 'backup-legacy': backupLegacy, print: () => window.print(),
    share, 'copy-report': () => copy(V.report()),
    'copy-week': () => copy(SV.weekText()),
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
    'plan-move': () => moveStart(el.dataset.date || $('#plan-start')?.value),
    'pending-save': () => { const p = PL.preview(); if (p?.next) savePlan(p.next, '새 버전으로 바꿨어요. 지난 날짜는 그대로예요.') },
    'reco-run': runRecommend,
    'draft-new': () => { decideReco(S.meta.planDraft?.recoId, 'replaced'); S.reco = null; setMeta('planDraft', PL.templateDraft(el.dataset.template, S.today)); render() },
    'draft-preview': () => { S.draftPreview = true; $('#draft-preview').innerHTML = PL.draftDiff() },
    'draft-save': saveDraft,
    'draft-discard': () => { if (confirm('초안을 버릴까요?')) { decideReco(S.meta.planDraft?.recoId, 'rejected'); setMeta('planDraft', null); S.reco = null; render() } },
    'item-remove': () => editDraft(d => d.pattern[+el.dataset.slot].items.splice(+el.dataset.item, 1)),
    'onboard-hide': () => { setMeta('onboardHidden', true); render() },
    'env-new': () => addProfile(el.dataset.place),
    'env-use': () => useProfile(el.dataset.id),
    'env-delete': deleteProfile,
    'env-copy': duplicateProfile,
    'sub-open': () => { S.subst = { j: +el.dataset.j, reason: el.dataset.reason || '' }; renderKeep() },
    'sub-reason': () => {
      S.subst = { j: S.subst.j, reason: el.dataset.reason }
      // 통증은 대체 운동보다 기록과 중단 안내가 먼저입니다.
      if (el.dataset.reason === 'pain' && dates[S.i] === S.today) setDay('pain' + S.subst.j, true)
      renderKeep()
    },
    'sub-pain-list': () => { S.subst = { ...S.subst, afterPain: true }; renderKeep() },
    'sub-week': () => swapAll(+el.dataset.j, el.dataset.name, addDays(S.today, 6 - weekday(S.today))),
    'sub-until': () => {
      const until = $('#sub-until')?.value || '', err = checkUntil(until, S.today)
      if (err) { S.subst = { ...S.subst, until }; toast(err); $('#sub-until')?.focus(); return }
      swapAll(+el.dataset.j, el.dataset.name, until)
    },
    'sub-sets': () => setsToday(+el.dataset.j, el.dataset.n),
    'sub-exclude': () => {
      const n = el.dataset.name
      if (!confirm(`${josa(n, '을')} 앞으로 계획 추천과 대체 운동 후보에서 뺄까요? 지금 계획은 그대로예요. 계획 화면의 "빼고 싶은 운동"에서 되돌릴 수 있어요.`)) return
      setMeta('env', { ...(S.meta.env || {}), ['x_' + n]: true })
      toast(`${josa(n, '을')} 추천에서 뺐어요.`)
      S.subst = null
      renderKeep()
    },
    'sub-gear-off': () => {
      const ids = el.dataset.gear.split(',').filter(Boolean)
      const prof = envFor(S.meta, S.days[dates[S.i]])
      if (!prof || !confirm(`이 기구를 ${prof.name} 환경에서 잠시 뺄까요? 고쳐지면 계획 화면의 운동 환경에서 "잠시 빼기"를 끄세요.`)) return
      for (const id of ids) setProfile('ex_' + id, true, prof.id)
      toast('운동 환경에서 뺐어요. 대체 운동은 이 기구 없이 찾아요.')
      renderKeep()
    },
    'sub-close': () => { S.subst = null; renderKeep() },
    'sub-today': () => swapToday(+el.dataset.j, el.dataset.name),
    'sub-all': () => swapAll(+el.dataset.j, el.dataset.name),
    'sub-undo': () => swapToday(+el.dataset.j, ''),
    'fill-last': () => fillLast(+el.dataset.j),
    'fill-plan': () => fillPlan(+el.dataset.j),
    'set-status': () => { setDay('status', S.d.status === el.dataset.status ? '' : el.dataset.status); renderKeep() },
    progress: () => decide(el.dataset.name, el.dataset.decision),
    'timer-stop': () => { S.timerEnd = 0; tick() },
    meal: () => MA.setSlot('meal' + el.dataset.k, el.dataset.v),
    water: () => { const ml = +el.dataset.ml; setDay('water', ml ? String(num(S.d.water) + ml) : ''); renderKeep() },
    'food-add': addFood,
    'food-recent': () => pushFood(structuredClone(FV.recent()[+el.dataset.n])),
    'food-put': () => { const row = el.closest('.food-hit'); FA.putFood(el.dataset.key, row.querySelector('.amt').value, row.querySelector('.unit').value) },
    'food-fav': () => { FA.toggleFav(el.dataset.key); $('#food-results').innerHTML = FV.foodResults() },
    'food-edit': () => { S.foodEdit = el.dataset.key; S.foodDraft = null; S.foodManage = false; renderKeep() },
    'food-barcode-new': () => { S.foodEdit = 'new'; S.foodDraft = { barcode: normalizeBarcode(S.foodQuery) || '' }; S.foodManage = false; renderKeep(); $('#fe-name')?.focus() },
    'scan-start': startScan,
    'scan-stop': () => stopScan(true),
    'food-edit-cancel': () => { S.foodEdit = null; S.foodDraft = null; renderKeep() },
    'food-public': searchPublicFoods,
    'food-public-pick': () => { const x = S.publicFoods?.items?.[+el.dataset.n]; if (!x) return; S.foodDraft = publicDraft(x); S.foodEdit = 'new'; S.foodManage = false; renderKeep(); $('#fe-name')?.scrollIntoView({ block: 'center' }) },
    'food-save': saveFoodForm,
    'food-manage': () => { S.foodManage = !S.foodManage; S.foodEdit = null; renderKeep() },
    'food-remove-item': () => { const f = S.items[el.dataset.key]; if (f && confirm(`'${f.name}'을(를) 숨길까요? 지난 기록은 그대로예요.`)) { FA.removeFood(el.dataset.key); renderKeep() } },
    'food-quick': () => FA.quick($('#qkcal').value, $('#qname').value),
    'meal-save': () => { FA.saveMeal($('#mealname').value); renderKeep() },
    'meal-put': () => FA.putMeal(el.dataset.key),
    'coach-dismiss': () => { setMeta('coachDismissed', { ...(S.meta.coachDismissed || {}), [el.dataset.id]: el.dataset.sig }); renderKeep() },
    'coach-reset': () => { setMeta('coachDismissed', null); renderKeep() },
    'coach-apply': () => coachApply(el.dataset.id),
    'remind-go': () => openReminder(el.dataset.id),
    'remind-close': () => { closeReminder(el.dataset.id); checkReminders() },
    'remind-permit': permitReminders,
    'remind-test': testReminder,
    'remind-calendar': calendarFile,
    'plan-revert': () => {
      const next = revertLast(S.versions, { today: S.today, records: S.days })
      const n = next ? diff(S.versions, next).length : 0
      if (!n) return toast('되돌릴 앞으로의 계획이 없어요.')
      if (confirm(`맞춤 제안으로 바꾸기 전 계획으로 되돌린 새 버전을 만들까요?\n바뀌는 날: ${n}일. 지난 날짜와 운동을 기록한 날은 그대로예요.`)) savePlan(next, '맞춤 제안 전 계획으로 되돌렸어요.')
    },
    'rc-edit': () => { RA.edit(el.dataset.key); renderKeep() },
    'rc-close': () => { RA.close(); renderKeep() },
    'rc-line-add': () => { recipeInputs(); RA.addLine($('#rc-food').value, $('#rc-amount').value, $('#rc-unit').value); renderKeep() },
    'rc-line-del': () => { recipeInputs(); RA.removeLine(+el.dataset.n); renderKeep() },
    'rc-save': () => { recipeInputs(); if (RA.save()) renderKeep() },
    'rc-remove': () => { const r = S.items[S.recipeEdit]; if (r && confirm(`'${r.name}' 레시피를 지울까요? 이미 먹은 기록은 그대로예요.`)) { RA.remove(S.recipeEdit); renderKeep() } },
    'rc-eat': () => RA.eat(el.dataset.key, $(`#rc-amt-${CSS.escape(el.dataset.key)}`).value, $(`#rc-unit-${CSS.escape(el.dataset.key)}`).value),
    'meal-remove': () => { const m = S.items[el.dataset.key]; if (m && confirm(`'${m.name}'을(를) 지울까요?`)) { FA.removeMeal(el.dataset.key); renderKeep() } },
    'food-remove': () => FA.removeEntry(+el.dataset.n),
    'food-skip-stock': () => FA.skipStock(+el.dataset.n),
    'food-use-stock': () => FA.useStock(+el.dataset.n),
    'copy-meals': () => copyFrom(+el.dataset.back),
    'tx-type': () => { const d = S.txnDraft, flow = t => (t === 'income' ? 'income' : 'expense'); if (flow(d.type) !== flow(el.dataset.type)) { d.cat = ''; d.lines.forEach(l => (l.cat = '')) } d.type = el.dataset.type; refreshTxnForm() },
    'tx-split': () => { const d = S.txnDraft; d.split = true; d.lines[0].cat ||= d.cat; if (!d.lines[0].amount && !d.lines[0].list) d.lines[0].amount = d.amount; refreshTxnForm() },
    'tx-unsplit': () => { S.txnDraft.split = false; refreshTxnForm() },
    'tx-line-add': () => { if (S.txnDraft.lines.length < 50) S.txnDraft.lines.push({ name: '', cat: S.txnDraft.cat, list: '', amount: '' }); refreshTxnForm() },
    'tx-line-del': () => { S.txnDraft.lines.pop(); refreshTxnForm() },
    'tx-allocate': () => { S.txnDraft = allocateDraft(S.txnDraft); refreshTxnForm() },
    'tx-gap-last': () => { const d = S.txnDraft, g = lineGap(txnFromDraft(d)), rows = d.lines.filter(l => l.amount !== '' || l.list !== ''), last = rows.at(-1); if (last) { last.amount = String((+last.amount || +last.list || 0) + g); refreshTxnForm() } },
    'tx-save': () => { const key = LA.saveDraft(S.txnEdit, S.txnDraft); if (!key) return; toast(S.txnEdit ? '거래를 고쳤어요.' : '거래를 저장했어요.'); S.txnEdit = null; S.txnDraft = emptyDraft(dates[S.i]); renderKeep() },
    'tx-cancel': () => { S.txnEdit = null; S.txnDraft = emptyDraft(dates[S.i]); renderKeep() },
    'tx-edit': () => { S.txnEdit = el.dataset.key; S.txnDraft = draftOf(S.items[el.dataset.key]); renderKeep(); $('#txn-form')?.scrollIntoView({ block: 'center' }) },
    'tx-remove': () => { const t = S.items[el.dataset.key]; if (t && confirm(`${t.date} ${t.total.toLocaleString('ko-KR')}원 거래를 지울까요?${S.receipts?.has(el.dataset.key) ? ' 이 기기의 영수증 사진도 지워요.' : ''}`)) { LA.removeTxn(el.dataset.key); dropReceipt(el.dataset.key); if (S.txnEdit === el.dataset.key) { S.txnEdit = null; S.txnDraft = null } renderKeep() } },
    'receipt-view': () => showReceipt(el.dataset.key),
    'receipt-close': () => closeReceipt(),
    'receipt-remove': () => { if (confirm('이 영수증 사진을 지울까요? 거래는 그대로예요.')) dropReceipt(el.dataset.key).then(() => toast('영수증 사진을 지웠어요.')) },
    'budget-save': () => { const period = $('#bd-period').value, day = dates[S.i]; const r = period === 'custom' ? { start: $('#bd-start').value, end: $('#bd-end').value } : rangeOf(period, day, { start: dates[0], end: dates.at(-1) }); if (BA.saveBudget({ period, ...r, cat: $('#bd-cat').value, amount: $('#bd-amount').value })) { toast('예산을 저장했어요.'); renderKeep() } },
    'budget-remove': () => { if (confirm('이 예산을 지울까요? 거래는 그대로예요.')) { BA.removeBudget(el.dataset.key); renderKeep() } },
    'budget-import': () => { if (!confirm('기존 계획 6개월의 월 예산을 지금 계획의 첫 6개월로 맞춰 내 예산으로 복사할까요? 이미 정한 달·카테고리는 그대로 둬요.')) return; const n = BA.importPlanBudgets(P.budget, MV.planMonths()); toast(`예산 ${n}개를 가져왔어요.`); renderKeep() },
    'rc-add': () => { if (BA.saveRecurring({ name: $('#rc-name').value, amount: $('#rc-amount').value, cat: $('#rc-cat').value, account: $('#rc-account').value, day: $('#rc-day').value, start: $('#rc-start').value })) { toast('반복 결제를 더했어요.'); renderKeep() } },
    'rc-stop': () => { if (confirm('이 반복 결제를 멈출까요? 지난 결제는 그대로예요.')) { BA.stopRecurring(el.dataset.key); renderKeep() } },
    'rc-pay': () => settleRecurring(el, 'paid'),
    'rc-skip': () => settleRecurring(el, 'skipped'),
    'inv-add': () => { const v = id => $('#inv-' + id)?.value ?? ''; if (IA.addBatch({ link: v('link'), food: v('food'), name: v('name'), qty: v('qty'), unit: v('unit'), cost: v('cost'), bought: v('bought'), expires: v('expires'), location: v('loc') })) { S.invAdd = false; toast('재고에 넣었어요.'); renderKeep() } },
    'inv-min-edit': () => { S.invMin = el.dataset.key; renderKeep(); $('#inv-min-qty')?.focus() },
    'inv-min-save': () => { if (IA.setMin(S.invMin, $('#inv-min-qty').value, $('#inv-min-unit').value)) { S.invMin = null; renderKeep() } },
    'inv-move': () => { const box = el.closest('[data-batch]'), f = n => box.querySelector(`[data-inv="${n}"]`)?.value ?? ''; if (IA.addMove(box.dataset.batch, f('kind'), f('amount'), f('date'), f('note'))) renderKeep() },
    'inv-open': () => { const box = el.closest('[data-batch]'); IA.openBatch(box.dataset.batch, S.today); renderKeep() },
    'inv-relocate': () => { const box = el.closest('[data-batch]'); IA.relocate(box.dataset.batch, box.querySelector('[data-inv="loc"]').value); renderKeep() },
    'inv-remove': () => { const box = el.closest('[data-batch]'), b = S.items[box.dataset.batch]; if (b && confirm(`'${b.name}' 묶음을 잘못 넣은 것으로 지울까요? 가계부 거래는 그대로예요.`)) { IA.removeBatch(box.dataset.batch); renderKeep() } },
    'inv-undo': () => { if (confirm('이 기록을 되돌릴까요? 수량이 다시 늘어나요.')) { IA.undoMove(el.dataset.key); renderKeep() } },
    'loc-add': () => { if (IA.addLocation($('#loc-name').value)) renderKeep() },
    slot: () => MA.setSlot(el.dataset.id, el.dataset.v),
    'rec-run': () => {
      const day = S.dietDay ?? weekday(dates[S.i]), result = RV.runRecommend(day)
      let recId = ''
      if (result.status === 'ok') { const entry = RL.dietEntry(day, result); recId = entry.id; setMeta('recoLog', RL.addEntry(S.meta.recoLog, entry)) }
      S.recDraft = { day, result, recId }; renderKeep()
    },
    'rec-close': () => { decideReco(S.recDraft?.recId, 'rejected'); S.recDraft = null; renderKeep() },
    'rec-apply': () => { const r = S.recDraft; if (r?.result.status === 'ok' && confirm(`${'월화수목금토일'[r.day]}요일 내 식단의 ${r.result.draft.map(m => m.name).join('·')} 계획을 추천으로 바꿀까요? 지난 날의 계획과 기록은 그대로예요.`) && MA.applyDraft(r.day, r.result.draft)) { decideReco(r.recId, 'accepted'); S.recDraft = null; S.dietEdit = true; S.dietDay = r.day; toast('내 식단에 적용했어요. 언제든 고칠 수 있어요.'); renderKeep() } },
    'rec-sub': () => { const a = S.items[el.dataset.from], b = S.items[el.dataset.to]; if (a && b && confirm(`내 식단의 ${a.name}을(를) 모두 ${b.name}(으)로 바꿀까요?`)) { const n = MA.replaceInDiet(el.dataset.from, el.dataset.to, el.dataset.nut); toast(n ? `${n}곳을 바꿨어요.` : '바꿀 곳이 없어요.'); renderKeep() } },
    'sh-make': () => { if (SA.makeList($('#sh-from').value, $('#sh-to').value)) renderKeep() },
    'sh-add': () => { if (SA.addItem(el.dataset.key, $('#sh-new-' + CSS.escape(el.dataset.key)).value)) renderKeep() },
    'sh-remove': () => { SA.removeItem(el.dataset.key); renderKeep() },
    'sh-remove-list': () => { if (confirm('이 장보기 목록을 지울까요? 이미 만든 거래와 재고는 그대로예요.')) { SA.removeList(el.dataset.key); renderKeep() } },
    'sh-checkout': () => { S.shopCheckout = el.dataset.key || null; renderKeep() },
    'sh-done': () => {
      const rows = [...document.querySelectorAll('[data-shc]')].map(box => { const f = n => box.querySelector(`[data-f="${n}"]`).value.trim(); return { item: S.items[box.dataset.shc], qty: Number(f('qty')) || 0, unit: f('unit') || '개', amount: f('amount') === '' ? 0 : Number(f('amount')) } }).filter(r => r.item)
      if (SA.complete(el.dataset.key, rows, { date: $('#shc-date').value, account: $('#shc-acc').value, store: $('#shc-store').value, location: $('#shc-loc').value })) { S.shopCheckout = null; renderKeep() }
    },
    'slot-edit': () => { S.slotEdit = !S.slotEdit; renderKeep() },
    'slot-add': () => { if (MA.addSlot($('#slot-name').value)) renderKeep() },
    'slot-hide': () => { MA.hideSlot(el.dataset.id); renderKeep() },
    'diet-edit': () => { S.dietEdit = !S.dietEdit; renderKeep() },
    'diet-start': () => { MA.startDiet(); S.dietEdit = true; renderKeep() },
    'diet-stop': () => { if (confirm('오늘부터 내 식단을 쓰지 않고 기본 계획 식단으로 돌아갈까요? 지난 기록은 그대로예요.')) { MA.stopDiet(); renderKeep() } },
    'diet-day': () => { S.dietDay = +el.dataset.n; renderKeep() },
    'diet-add': () => { const day = S.dietDay ?? weekday(dates[S.i]); MA.addPlanned(day, $('#dt-slot').value, $('#dt-food').value, $('#dt-amount').value, $('#dt-unit').value); renderKeep() },
    'diet-last-week': () => {
      const w = MA.lastWeekDiet(), ds = Object.keys(w.days).map(k => '월화수목금토일'[+k[1]]).join('·')
      const left = [w.noSlot ? `끼니를 정하지 않은 음식 ${w.noSlot}개` : '', w.over ? `한 끼니 최대 개수를 넘은 음식 ${w.over}개` : ''].filter(Boolean).join(', ')
      if (!ds) return toast(w.noSlot ? '지난주 음식에 끼니가 정해져 있지 않아 옮길 수 없어요.' : '지난주에 끼니별로 기록한 음식이 없어요.')
      if (!confirm(`지난주 기록의 음식 ${w.items}개로 내 식단의 ${ds}요일을 바꿀까요? 오늘부터 쓰고, 다른 요일은 그대로예요.${left ? ` ${left}는 빼요.` : ''}`)) return
      if (MA.fillFromLastWeek()) toast('지난주 기록으로 내 식단을 채웠어요.')
      renderKeep()
    },
    'diet-remove': () => { MA.removePlanned(S.dietDay ?? weekday(dates[S.i]), el.dataset.slot, +el.dataset.n); renderKeep() },
    'diet-copy': () => { const day = S.dietDay ?? weekday(dates[S.i]), to = el.dataset.to === 'all' ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4]; if (confirm(`${'월화수목금토일'[day]}요일 식단을 ${el.dataset.to === 'all' ? '매일' : '평일'}로 복사할까요? 그 요일들의 지금 계획은 바뀌어요.`)) { MA.copyDay(day, to); renderKeep() } },
    'ledger-migrate': () => { if (!confirm('옛 하루 합계를 거래로 옮길까요? 원래 기록은 지우지 않아요.')) return; const n = LA.migrateLegacy(); toast(`${n}건을 거래로 옮겼어요.`); renderKeep() },
    'acc-add': () => { if (LA.addAccount($('#acc-name').value, $('#acc-kind').value)) renderKeep() },
    'acc-hide': () => { if (confirm('이 계좌를 숨길까요? 지난 거래는 그대로예요.')) { LA.hideAccount(el.dataset.key); renderKeep() } },
    'cat-add': () => { const p = $('#cat-parent').value; if (LA.addCategory($('#cat-name').value, p === 'in' ? '' : p, p === 'in' ? 'income' : 'expense')) renderKeep() },
    'cat-up': () => { LA.moveCategory(el.dataset.key, -1); renderKeep() },
    'cat-down': () => { LA.moveCategory(el.dataset.key, 1); renderKeep() },
    'cat-hide': () => { const c = LA.cats().find(x => x.key === el.dataset.key); if (c) { LA.hideCategory(c.key, !c.hidden); renderKeep() } },
    period: () => { S.period = el.dataset.kind; render() },
    'auth-mode': () => { S.auth.mode = S.auth.mode === 'signup' ? 'login' : 'signup'; render() },
    'auth-retry': checkServer,
    'pw-change': changePassword,
    'sync-consent': consentAndLink,
    'sync-now': () => runSync(true),
    'sync-revoke': revoke,
    'sync-logout': logout,
    'sync-delete': deleteAccount,
    'conflict-pick': () => pickConflicts([S.syncState.conflicts[+el.dataset.n]], el.dataset.pick),
    'conflict-all': () => pickConflicts([...S.syncState.conflicts], el.dataset.pick),
  }
  actions[el.dataset.action]?.()
})

document.addEventListener('submit', e => {
  if (e.target.id !== 'gate') return
  e.preventDefault()
  submitAuth()
})

document.addEventListener('change', e => {
  const el = e.target
  switch (el.dataset.action) {
    case undefined:
      if (el.id === 'sub-until' && S.subst) { S.subst = { ...S.subst, until: el.value }; break }
      if (el.dataset.remindOn) { setReminder(el.dataset.remindOn, { on: el.checked }); break }
      if (el.dataset.remindTime) { setReminder(el.dataset.remindTime, el.value ? { time: el.value } : {}); break }
      // 계획 초안의 칸도 data-slot(요일)을 쓰므로, 끼니 이름 칸보다 먼저 처리하고 끝냅니다.
      if (el.dataset.dk !== undefined) { if (el.type === 'checkbox' || el.tagName === 'SELECT') setDraft(el, true); break }
      if (el.dataset.receipt) { attachReceipt(el.dataset.receipt, el.files?.[0]); break }
      if (el.dataset.acc) { LA.setOpening(el.dataset.acc, el.value); renderKeep(); break }
      if (el.dataset.cat) { LA.renameCategory(el.dataset.cat, el.value); renderKeep(); break }
      if (el.dataset.loc) { IA.renameLocation(el.dataset.loc, el.value); renderKeep(); break }
      if (el.dataset.slot) { MA.renameSlot(el.dataset.slot, el.value); renderKeep(); break }
      if (el.dataset.slotToggle) { MA.toggleSlot(el.dataset.slotToggle, el.checked); renderKeep(); break }
      if (el.id === 'food-slot') { S.foodSlot = el.value; break }
      if (el.id === 'dt-food') { S.dietFood = el.value; renderKeep(); break }
      if (el.id === 'rc-food') { recipeInputs(); S.recipeFood = el.value; renderKeep(); break }
      if (el.id === 'dt-slot') { S.dietSlot = el.value; break }
      if (el.dataset.shPacks) { SA.setPacks(el.dataset.shPacks, el.value); renderKeep(); break }
      if (el.dataset.shCheck) { SA.toggle(el.dataset.shCheck, el.checked); renderKeep(); break }
      break
    case 'pick-date': if (dates.includes(el.value)) go(S.tab, dates.indexOf(el.value)); break
    case 'extra': setDay('extra', el.value); $('#optionbody').innerHTML = V.optionBody(); break
    case 'family-month': go(5, dates.findIndex((d, j) => mon(j) == +el.value)); break
    case 'health': S.health = el.checked; if ($('#report')) $('#report').textContent = V.report(); else { S.weekOpen = true; renderKeep() } break
    case 'restore': restore(el); break
    case 'scope': S.scope = el.value; break
    case 'env-use': useProfile(el.value); break
    case 'env-today': setDay('envToday', el.value === profilesOf(S.meta).active?.id ? '' : el.value); S.subst = null; render(); break
    case 'period-from': S.custom = { ...S.custom, from: el.value }; render(); break
    case 'period-to': S.custom = { ...S.custom, to: el.value }; render(); break
    case 'cal-replace': if (el.value) addEdit({ op: 'replace', date: S.pick, index: +el.dataset.index, name: el.value, scope: S.scope }); break
    case 'food-pick-stock': FA.pickBatch(+el.dataset.n, el.value); break
    case 'stock-order': setMeta('stockOrder', el.value); break
    case 'inv-min-food': S.invMin = el.value; renderKeep(); break
    case 'item-add': if (el.value) editDraft(d => d.pattern[+el.dataset.slot].items.push({ name: el.value })); break
    default: if (el.dataset.dk !== undefined && (el.type === 'checkbox' || el.tagName === 'SELECT')) setDraft(el, true)
  }
})

// ---------- 하루 기록 ----------

/** 레시피 편집 칸의 글자 입력을 초안에 옮깁니다(다시 그리기 전에). */
function recipeInputs() {
  const d = S.recipeDraft
  if (!d || !$('#rc-name')) return
  d.name = $('#rc-name').value; d.servings = $('#rc-servings').value; d.cooked = $('#rc-cooked').value; d.steps = $('#rc-steps').value
}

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

/** 계획에 정한 세트별 무게를 빈 칸에만 넣습니다. */
function fillPlan(j) {
  weightsOf(S.day?.items[j]).forEach((w, k) => { if (!S.d['w' + j + k]) setDay('w' + j + k, String(w)) })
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

/** 음식 하나 더하기. 새 기록 id를 주고, 내 식품이면 재고와 연결합니다(actions/food.js pushFoods). */
function pushFood(f) {
  if (f) FA.pushFoods([f])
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
  if ($('#fsave').checked && !FA.saveTyped(f)) return
  pushFood(f)
}

/** 공공 식품 DB 검색(서버가 대신 호출). 검색어만 보냅니다. */
async function searchPublicFoods() {
  const q = (S.foodQuery || '').trim()
  if (!q) return
  S.publicFoods = { q, status: 'loading', items: [] }
  const box = () => $('#public-foods') && ($('#public-foods').innerHTML = FV.publicResults())
  box()
  try {
    const res = await api('/api/v1/foods/search?q=' + encodeURIComponent(q))
    const body = await res.json().catch(() => ({}))
    if (S.publicFoods?.q !== q) return
    S.publicFoods = res.ok ? { q, status: 'ok', items: body.items || [], verified: !!body.verified, stale: !!body.stale }
      : { q, status: 'error', items: [], message: res.status === 401 ? '로그인하면 공공 DB에서 찾을 수 있어요.' : body.error?.message || '공공 DB에 연결할 수 없어요. 직접 등록할 수 있어요.' }
  } catch {
    S.publicFoods = { q, status: 'error', items: [], message: '서버에 연결할 수 없어요. 내 식품에서 찾거나 직접 등록할 수 있어요.' }
  }
  box()
}

/** 반복 결제 예정 하나를 확인하거나 건너뜁니다. */
function settleRecurring(el, status) {
  const p = MV.pendingFor(el.dataset.date).find(x => x.id === el.dataset.id)
  if (!p) return renderKeep()
  if (BA.settle(p, status)) toast(status === 'paid' ? `${p.name} ${p.amount.toLocaleString('ko-KR')}원을 지출로 기록했어요.` : `${p.name} 이번 달은 건너뛰었어요.`)
  renderKeep()
}

/** 거래 입력 칸만 다시 그립니다(입력 중인 다른 칸을 잃지 않게). */
// ---------- 영수증 사진 (이 기기에만) ----------
/** 사진을 긴 변 1600px, 600KB 안의 JPEG로 줄입니다. */
async function shrinkReceipt(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const size = fitSize(bmp.width, bmp.height)
  const canvas = document.createElement('canvas')
  canvas.width = size.width; canvas.height = size.height
  canvas.getContext('2d').drawImage(bmp, 0, 0, size.width, size.height)
  bmp.close?.()
  const blobs = []
  for (const q of QUALITIES) {
    const b = await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', q))
    if (!b) break
    blobs.push(b)
    if (b.size <= MAX_BYTES) break
  }
  if (!blobs.length) throw new Error('encode')
  return { blob: blobs[pickQuality(blobs.map(b => b.size))], ...size }
}
async function attachReceipt(key, file) {
  const problem = checkReceiptFile(file)
  if (problem) return toast(problem)
  if (!S.items[key]) return
  try {
    const { blob, width, height } = await shrinkReceipt(file)
    await putReceipt(key, blob, { width, height })
    S.receipts.add(key)
    toast(`영수증을 이 기기에 저장했어요(${Math.round(blob.size / 1024)}KB).`)
  } catch {
    toast('영수증을 저장하지 못했어요. 저장 공간이나 사진 형식을 확인해 주세요.')
  }
  renderKeep()
}
async function showReceipt(key) {
  const r = await getReceipt(key).catch(() => null)
  if (!r) { S.receipts.delete(key); renderKeep(); return toast('이 기기에 영수증 사진이 없어요.') }
  closeReceipt(false)
  S.receiptView = { key, url: URL.createObjectURL(r.blob), at: r.at }
  renderKeep()
  $('#receipt-view')?.scrollIntoView({ block: 'start' })
}
function closeReceipt(redraw = true) {
  if (S.receiptView) URL.revokeObjectURL(S.receiptView.url)
  S.receiptView = null
  if (redraw) renderKeep()
}
async function dropReceipt(key) {
  if (!S.receipts?.has(key)) return
  await removeReceipt(key).catch(() => {})
  S.receipts.delete(key)
  if (S.receiptView?.key === key) closeReceipt(false)
  renderKeep()
}

// ---------- 바코드 찍기 ----------
// 카메라 영상은 이 기기에서 바코드 숫자만 읽고 저장하거나 보내지 않습니다.
let scanStream = null, scanTimer = null
async function startScan() {
  S.scan = true; renderKeep()
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
  } catch {
    S.scan = false; renderKeep()
    return toast('카메라를 쓸 수 없어요. 권한을 확인하거나 숫자를 직접 입력하세요.')
  }
  const video = $('#scan-video')
  if (!video) return stopScan()
  video.srcObject = scanStream
  await video.play().catch(() => {})
  const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf'] })
  const tick = async () => {
    if (!scanStream) return
    const now = $('#scan-video')
    if (!now) return stopScan()
    const found = await detector.detect(now).catch(() => [])
    const code = found.map(b => normalizeBarcode(b.rawValue)).find(Boolean)
    if (code) { stopScan(); S.foodQuery = code; renderKeep(); toast(`바코드 ${code}를 읽었어요.`); return }
    scanTimer = setTimeout(tick, 300)
  }
  tick()
}
function stopScan(redraw = false) {
  clearTimeout(scanTimer)
  scanStream?.getTracks().forEach(t => t.stop())
  scanStream = null
  S.scan = false
  if (redraw) renderKeep()
}

function refreshTxnForm() { $('#txn-form').innerHTML = MV.txnForm() }

/** 식품 편집 칸을 읽어 저장합니다. */
function saveFoodForm() {
  const v = id => $('#fe-' + id)?.value ?? ''
  const form = { name: v('name'), brand: v('brand'), maker: v('maker'), category: v('category'), storage: v('storage'), prep: v('prep'), sourceDate: v('sourceDate'), barcode: v('barcode'), basis: v('basis'), basisUnit: v('basisUnit'), gPerMl: v('gPerMl'), units: {} }
  for (const n of NUTRIENTS) form[n.key] = v(n.key).trim()
  for (const i of [0, 1]) if (v('u' + i).trim()) form.units[v('u' + i).trim()] = v('v' + i)
  form.allergens = [...document.querySelectorAll('.fe-al:checked')].map(x => x.value)
  form.allergenChecked = !!$('#fe-alc')?.checked
  const d = S.foodEdit === 'new' && S.foodDraft?.source === 'mfds' ? S.foodDraft : null
  const key = FA.saveFood(S.foodEdit === 'new' ? null : S.foodEdit, form, d && { source: 'mfds', sourceCode: d.sourceCode })
  if (!key) return
  S.foodEdit = null
  S.foodDraft = null
  renderKeep()
  toast('식품을 저장했어요.')
}

function copyFrom(back) {
  const from = dates[S.i - back]
  const c = from && copyMeals(S.days[from])
  if (!c || !Object.keys(c).length) return toast('복사할 식단 기록이 없어요.')
  const extra = k => k.startsWith('meal_')
  if ((S.d.foods?.length || MEALS.some(([k]) => S.d[k]) || Object.keys(S.d).some(k => extra(k) && S.d[k])) && !confirm('이날 식단 기록을 덮어쓸까요?')) return
  for (const [k] of MEALS) setDay(k, c[k] || '')
  for (const k of new Set([...Object.keys(S.d), ...Object.keys(c)])) if (extra(k)) setDay(k, c[k] || '')
  FA.replaceFoods(c.foods || [])
  renderKeep()
  toast(`${+from.slice(5, 7)}월 ${+from.slice(8)}일 식단을 복사했어요.`)
}

// ---------- 서버 동기화 ----------
// 기기 저장이 먼저입니다. 서버가 없거나 연결이 끊겨도 기록은 그대로 남고, 다시 연결되면 보냅니다.

const api = (path, init = {}) => fetch(path, { credentials: 'same-origin', ...init })
let syncTimer, syncRunning = false, retryMs = 5000

const saveSync = () => store.putSync(S.syncState).catch(() => {})
const consented = () => { const m = S.server.me, v = m?.consentVersion; return !!m && m.consents?.health?.version === v && m.consents?.overseas?.version === v }

function trackSync(kind, key, field, value) {
  // 첫 동기화가 도는 동안 적은 값도 남깁니다(그때 만든 전체 목록에는 없어서 빠뜨리면 서버로 가지 않습니다).
  if (!S.syncState?.linked && !syncRunning) return
  Sync.track(S.syncState, kind, key, field, value)
  saveSync()
  clearTimeout(syncTimer)
  syncTimer = setTimeout(runSync, 2000)
}

/** 이 주소에 API가 있는지, 로그인했는지 확인합니다. GitHub Pages에서는 API가 없습니다. */
async function checkServer() {
  const wasLocked = locked()
  try {
    const res = await api('/api/v1/me')
    const body = res.headers.get('Content-Type')?.includes('application/json') ? await res.json() : null
    S.server.available = !!body && (res.ok || body.error?.code === 'LOGIN_REQUIRED')
    S.server.offline = false
    S.server.me = res.ok ? body : null
    S.server.location = body?.location || null
  } catch { S.server.available = false; S.server.offline = true }
  if (S.server.available && !S.syncState.apiSeen) { S.syncState.apiSeen = true; saveSync() }
  if (S.server.me && !await adopt()) return
  if (wasLocked || locked()) render()
  if (consented()) runSync()
  else refreshSyncView()
}

/** 동기화 상태를 비웁니다. 이 주소에 서버가 있다는 표시는 남깁니다. */
const freshSync = (owner = null) => ({ ...Sync.emptyState(), apiSeen: true, owner })

/** 이 기기의 기록이 누구 것인지 확인합니다. 다른 계정의 기록이면 지운 뒤에만 이어서 씁니다. 로그인 전 기록은 이 계정으로 옮깁니다. */
async function adopt() {
  const me = S.server.me, st = S.syncState
  if (st.owner && st.owner !== me.id) {
    if (!confirm('이 기기에는 다른 계정의 기록이 있어요. 지우고 이 계정의 기록을 받을까요? 취소하면 로그아웃해요.')) {
      await api('/api/v1/auth/logout', { method: 'POST' }).catch(() => {})
      S.server.me = null
      render()
      return false
    }
    await clearDevice(freshSync(me.id))
    return false
  }
  if (!st.owner) { st.owner = me.id; saveSync() }
  return true
}

/** 이 기기의 기록을 지우고 다시 시작합니다. */
async function clearDevice(sync) {
  try { localStorage.removeItem(REMIND_KEY); localStorage.removeItem(REMIND_DAY_KEY) } catch {}
  await clearReceipts()
  await store.replaceAll({ days: {}, meta: {}, plans: [], items: {}, sys: { ...S.sys, clearedAt: new Date().toISOString() } })
  await store.putSync(sync)
  location.reload()
}

const AUTH_TEXT = { TOO_MANY: '시도가 너무 많아요. 15분 뒤 다시 해 주세요.' }
async function submitAuth() {
  const up = S.auth.mode === 'signup', val = s => $(s)?.value ?? ''
  const say = t => { $('#auth-error').textContent = t }
  const username = val('#auth-id').trim().toLowerCase(), password = val('#auth-pw')
  if (!/^[a-z0-9_]{4,20}$/.test(username)) return say('아이디는 영문 소문자·숫자·밑줄로 4~20자예요.')
  if (!password) return say('비밀번호를 입력하세요.')
  const body = { username, password }
  if (up) {
    if (password.length < 10) return say('비밀번호는 10자 이상이어야 해요.')
    if (password !== val('#auth-pw2')) return say('비밀번호 확인이 달라요.')
    if (!val('#auth-code').trim()) return say('초대 코드를 입력하세요.')
    if (!$('#consent-health').checked || !$('#consent-overseas').checked) return say('두 항목에 모두 동의해야 가입할 수 있어요.')
    Object.assign(body, { code: val('#auth-code').trim(), consents: { health: true, overseas: true } })
  }
  const btn = $('#gate [type=submit]')
  btn.disabled = true
  try {
    const res = await api('/api/v1/auth/' + (up ? 'signup' : 'login'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json().catch(() => null)
    if (!res.ok) return say(AUTH_TEXT[data?.error?.code] || data?.error?.message || '잠시 뒤 다시 시도해 주세요.')
    S.server.me = data
    S.server.available = true
    S.auth.mode = 'login'
    if (!await adopt()) return
    render()
    scrollTo(0, 0)
    toast(up ? '가입했어요. 기기 기록을 서버와 맞출게요.' : '로그인했어요.')
    runSync()
  } catch { say('서버에 연결하지 못했어요. 인터넷 연결을 확인하세요.') }
  finally { if (btn.isConnected) btn.disabled = false }
}

function refreshSyncView() {
  const el = $('header .save')
  if (el) el.textContent = V.saveLabel()
  if (S.tab == 6 && !document.activeElement?.matches('input,select,textarea')) renderKeep()
}

const localValue = (kind, key, f) => kind === 'day' ? S.days[key]?.[f] : kind === 'meta' ? S.meta[f] : kind === 'item' ? S.items[key]?.[f] : S.plans

/** 서버에서 받은 값을 기기에 저장합니다. 다시 보내지 않습니다. */
function applyUpdates(updates) {
  const seen = dates[S.i]
  const days = new Set()
  let meta = false, plans = false
  for (const { kind, key, field, value } of updates) {
    if (kind === 'day') { (S.days[key] ??= {})[field] = value; days.add(key) }
    else if (kind === 'meta') { S.meta[field] = value; meta = true }
    else if (kind === 'item') Items.absorb(key, field, value)
    // 모르는 kind는 무시합니다(나중에 생길 종류의 값이 계획으로 잘못 들어가지 않게).
    else if (kind === 'plans' && Array.isArray(value)) { setPlans(value); plans = true }
  }
  for (const d of days) {
    if (!Object.values(S.days[d]).some(x => x !== '' && x !== false)) delete S.days[d]
    store.putDay(d, S.days[d] || {}).catch(() => {})
  }
  if (meta) { store.putMeta(S.meta).catch(() => {}); FA.migrateLegacyFoods() }
  if (plans) { store.putPlans(S.plans).catch(() => {}); S.start = clampIndex(dates, S.today); S.i = dates.includes(seen) ? dates.indexOf(seen) : S.start }
}

async function runSync(manual = false) {
  if (syncRunning || !consented()) return
  syncRunning = true
  clearTimeout(syncTimer)
  S.server.status = 'syncing'
  const first = !S.syncState.linked
  if (first) Sync.trackAll(S.syncState, S)
  const r = await Sync.cycle(S.syncState, api, localValue)
  applyUpdates(r.updates)
  saveSync()
  syncRunning = false
  S.server.status = r.status
  if (r.ok) {
    retryMs = 5000
    S.server.lastSync = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
    if (first) toast('기기 기록을 서버와 맞췄어요.')
    else if (manual) toast('동기화했어요.')
    // 도는 동안 새로 적은 값이 있으면 이어서 보냅니다.
    if (S.syncState.outbox.length) syncTimer = setTimeout(runSync, 1000)
  } else if (r.status === 'login') { S.server.me = null; render(); toast('다시 로그인해 주세요. 기록은 기기에 남아 있어요.'); return }
  else if (r.status === 'offline' || r.status === 'error') { syncTimer = setTimeout(runSync, retryMs); retryMs = Math.min(retryMs * 2, 300000) }
  if (r.conflicts) toast(`두 기기에서 다르게 바뀐 값이 ${r.conflicts}개 있어요. 내 정보에서 골라 주세요.`)
  // 입력 중이면 다시 그리지 않습니다. 받은 값은 다음에 그릴 때 보여요.
  if (r.updates.length && !document.activeElement?.matches('input,select,textarea')) renderKeep()
  else refreshSyncView()
}

async function consentAndLink() {
  if (!$('#consent-health').checked || !$('#consent-overseas').checked) return toast('두 항목에 모두 동의해야 서버에 보관할 수 있어요.')
  for (const kind of ['health', 'overseas']) {
    const res = await api('/api/v1/consents', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, granted: true }) })
    if (!res.ok) return toast('동의를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
    S.server.me.consents = (await res.json()).consents
  }
  await runSync()
}

async function revoke() {
  if (!confirm('서버로 보내기를 멈출까요? 이 기기에서는 계속 쓸 수 있고, 서버에 있는 기록은 계정을 삭제해야 지워져요.')) return
  const res = await api('/api/v1/consents', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'health', granted: false }) })
  if (!res.ok) return toast('철회하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
  S.server.me.consents = (await res.json()).consents
  S.syncState = freshSync(S.server.me.id)
  saveSync()
  renderKeep()
  toast('동의를 철회했어요. 이제 서버로 보내지 않아요.')
}

/** 공유 기기라면 기기 기록도 지울 수 있게 묻습니다. 지우지 않으면 보내지 못한 기록은 다시 로그인할 때 보냅니다. (security.md 5절) */
async function logout() {
  const waiting = S.syncState.outbox.reduce((n, o) => n + Object.keys(o.changes).length, 0)
  const clear = confirm('이 기기의 기록도 지울까요? 다른 사람과 함께 쓰는 기기라면 지우세요. 취소하면 기록을 남기고 로그아웃해요.' + (waiting ? `\n아직 서버로 보내지 못한 기록 ${waiting}개도 함께 지워져요.` : ''))
  await api('/api/v1/auth/logout', { method: 'POST' }).catch(() => {})
  S.server.me = null
  if (clear) return clearDevice(freshSync())
  render()
  toast('로그아웃했어요.')
}

async function changePassword() {
  const current = $('#pw-current').value, next = $('#pw-next').value
  if (!current || next.length < 10) return toast('지금 비밀번호와 10자 이상인 새 비밀번호를 입력하세요.')
  const res = await api('/api/v1/auth/password', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current, next }) })
  const data = await res.json().catch(() => null)
  if (!res.ok) return toast(data?.error?.message || '바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.')
  $('#pw-current').value = $('#pw-next').value = ''
  toast('비밀번호를 바꿨어요. 다른 기기는 로그아웃돼요.')
}

async function deleteAccount() {
  const password = $('#delete-pw').value
  if (!password) return toast('본인 확인을 위해 비밀번호를 입력하세요.')
  if (!confirm('계정과 서버의 기록을 모두 지울까요? 되돌릴 수 없어요.')) return
  const res = await api('/api/v1/me', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) })
  const data = await res.json().catch(() => null)
  if (!res.ok) return toast(data?.error?.message || '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
  S.server.me = null
  if (confirm('계정을 지웠어요. 이 기기의 기록도 지울까요? 취소하면 남겨 두고, 다시 가입하면 새 계정으로 옮겨요.')) return clearDevice(freshSync())
  S.syncState = freshSync()
  saveSync()
  render()
  toast('계정과 서버 기록을 지웠어요.')
}

function pickConflicts(list, pick) {
  const updates = list.filter(Boolean).map(c => Sync.resolve(S.syncState, c, pick)).filter(Boolean)
  applyUpdates(updates)
  saveSync()
  renderKeep()
  runSync()
}

/** #sync로 열면 내 정보 화면의 동기화 카드로 갑니다. */
function loginNotice() {
  if (location.hash === '#sync') S.tab = 6
}

addEventListener('online', () => runSync())
setInterval(() => { if (!document.hidden) runSync() }, 60000)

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

/** 계획 시작일 옮기기. 바뀌는 내용을 확인한 뒤 저장합니다. */
function moveStart(start) {
  const r = movePlan(S.versions, start, { today: S.today, records: S.days })
  if (r.error) return toast(r.error)
  const md = d => `${+d.slice(5, 7)}/${+d.slice(8)}(${'월화수목금토일'[weekday(d)]})`, days = r.week.filter(x => x.title)
  const text = [r.mode === 'all' ? `계획 전체를 ${start}부터 시작하도록 옮길까요?` : `지난 날은 그대로 두고, 남은 계획을 ${start}부터 이어 갈까요?${start > S.today ? ' 그 전까지는 쉬는 날이 돼요.' : ''}`,
    `끝나는 날: ${r.end}`, days.length ? `첫 주 운동: ${days.map(x => md(x.date)).join(', ')}` : '첫 주에는 운동이 없어요.', '날짜와 함께 운동하는 요일도 옮겨져요.',
    ...(Object.entries(S.items).some(([k, b]) => k.startsWith('budget:') && !b.deleted && b.period === 'plan') ? ['"계획 기간" 예산은 예전 기간 그대로예요. 필요하면 다시 정해 주세요.'] : [])]
  if (!confirm(text.join('\n'))) return
  S.calMonth = ''; S.pick = ''; S.swapFrom = ''; S.subst = null
  putPlans(r.plans, `${start}부터 시작하도록 맞췄어요.`, r.mode === 'all')
}

const savePlan = (next, message) => putPlans([...S.versions, next], message)

/** 계획 버전 목록을 저장합니다. toStart면 보는 날을 시작일(또는 오늘)로 옮깁니다. */
function putPlans(plans, message, toStart = false) {
  const seen = dates[S.i]
  S.pending = []
  setPlans(plans)
  store.putPlans(plans).catch(() => {})
  trackSync('plans', 'plans', 'list', S.plans)
  S.start = clampIndex(dates, S.today)
  // 시작일이 바뀌면 같은 위치가 다른 날이 되므로 날짜로 찾습니다.
  S.i = toStart || !dates.includes(seen) ? S.start : dates.indexOf(seen)
  render()
  toast(message)
}

// ---------- 대체 운동 ----------

/** 오늘만 바꾸기. 계획은 그대로 두고 그날 기록에 swap{j}로 남깁니다. name이 비면 원래대로. */
function swapToday(j, name) {
  const date = dates[S.i]
  if (date !== S.today || itemHasRecord(S.d, j)) return toast('세트를 기록한 종목은 바꿀 수 없어요.')
  setDay('swap' + j, name || '')
  refreshEx(date)
  S.subst = null
  renderKeep()
  toast(name ? `오늘만 ${josa(name, '으로')} 바꿨어요. 계획은 그대로예요.` : '원래 계획으로 돌렸어요.')
}

/** 시간이 없어 오늘만 세트를 줄입니다(sets{j}). n이 비면 원래 세트로. 계획은 그대로입니다. */
function setsToday(j, n) {
  const date = dates[S.i]
  if (date !== S.today) return toast('오늘 운동만 줄일 수 있어요.')
  setDay('sets' + j, n ? String(n) : '')
  refreshEx(date)
  S.subst = null
  renderKeep()
  toast(n ? `오늘은 ${n}세트만 해요. 계획은 그대로예요.` : '원래 세트로 돌렸어요.')
}

/**
 * 앞으로도(until이 있으면 그날까지만) 바꾸기. 계획에서 이 종목을 바꾼 새 버전을 만듭니다.
 * 오늘 다른 종목을 기록했으면 오늘은 '오늘만'으로 바꾸고 내일부터 적용합니다. until 뒤는 원래 종목 그대로입니다.
 */
function swapAll(j, name, until = '') {
  const date = dates[S.i], from = planOf(date)?.items[j]?.name
  if (!from || itemHasRecord(S.d, j)) return toast('세트를 기록한 종목은 바꿀 수 없어요.')
  const todayOpen = !hasWorkoutRecord(S.days[date])
  const startDate = todayOpen ? date : dates[S.i + 1]
  const next = startDate && (!until || startDate <= until) && applyEdits(S.versions, [{ op: 'replaceAll', date: startDate, from, name, ...(until ? { until } : {}) }], { today: S.today, records: S.days })
  if (!next) { swapToday(j, name); return toast(until ? '그날까지 바꿀 계획이 오늘뿐이라 오늘만 바꿨어요.' : '앞으로 바꿀 계획이 없어 오늘만 바꿨어요.') }
  const n = diff(S.versions, next).length
  const span = until ? `${+until.slice(5, 7)}월 ${+until.slice(8)}일까지 ${n}일` : `앞으로 ${n}일`
  if (!confirm(`${span}의 계획에서 ${josa(from, '을')} ${josa(name, '으로')} 바꾼 새 버전을 만들까요?\n지난 날짜와 운동을 기록한 날은 그대로예요.${until ? ' 그 뒤에는 원래 종목으로 돌아와요.' : ''}`)) return
  next.source = 'substitute'
  if (todayOpen) setDay('swap' + j, '')
  else setDay('swap' + j, name)
  S.subst = null
  const tail = until ? ` ${+until.slice(5, 7)}월 ${+until.slice(8)}일 뒤에는 원래대로예요.` : ''
  savePlan(next, (todayOpen ? `오늘부터 ${josa(name, '으로')} 바꿨어요.` : `오늘은 ${josa(name, '으로')}, 내일부터 계획도 바꿨어요.`) + tail)
}

/** 맞춤 제안의 바꾸기: 미리보기를 확인하면 새 계획 버전이나 새 목표를 만들고, 그 제안은 다시 띄우지 않습니다. */
function coachApply(id) {
  const t = CV.tipNow(planOf, id), a = t?.apply
  if (!a) { renderKeep(); return toast('기록이 바뀌어 이 제안은 더 이상 맞지 않아요.') }
  const settle = () => setMeta('coachDismissed', { ...(S.meta.coachDismissed || {}), [t.id]: t.sig })
  if (a.type === 'rest-weekday') {
    let next = null
    try { next = applyEdits(S.versions, [{ op: 'rest', date: a.date, scope: 'after' }], { today: S.today, records: S.days }) } catch { next = null }
    const n = next ? diff(S.versions, next).length : 0
    if (!n) return toast('앞으로 바꿀 계획이 없어요.')
    if (!confirm(`${applyText(a)}\n바뀌는 날: ${n}일`)) return
    next.source = 'coach'
    settle()
    return savePlan(next, `${'월화수목금토일'[a.weekday]}요일을 쉬는 날로 바꾼 새 계획을 만들었어요.`)
  }
  if (a.type === 'kcal') {
    const cur = targetOn(S.meta.targets || [], S.today)
    if (!cur || cur.kcal !== a.from) return toast('목표가 이미 바뀌어 이 제안은 적용할 수 없어요.')
    if (!confirm(applyText(a))) return
    setMeta('targets', [...S.meta.targets, adjustedTarget(cur, a, S.today)])
    settle()
    toast(`목표 열량을 ${a.to.toLocaleString('ko-KR')}kcal로 바꿨어요.`)
    renderKeep()
  }
}

function runRecommend() {
  const input = PL.recommendInput(), r = recommend(input)
  S.reco = r
  if (r.status === 'ok') {
    // 추천을 기록하고 초안에 기록 id를 붙입니다. 확정·버리기 때 결정을 남깁니다.
    const entry = RL.planEntry(input, r)
    setMeta('recoLog', RL.addEntry(S.meta.recoLog, entry))
    setMeta('planDraft', { ...r.draft, recoId: entry.id }); S.planMode = 'draft'; S.draftPreview = false
  }
  render()
}

/** 추천 기록에 결정을 남깁니다(결정 전 항목만). */
const decideReco = (id, status) => { if (id) setMeta('recoLog', RL.decide(S.meta.recoLog, id, status)) }

function saveDraft() {
  const d = S.meta.planDraft
  if (!d || checkDraft(d, S.today, S.days).length) return toast('초안 입력을 확인해 주세요.')
  const source = S.reco?.status === 'ok' || d.recoId ? 'recommend' : 'manual'
  if (d.recoId) decideReco(d.recoId, RL.planDecision((S.meta.recoLog || []).find(e => e.id === d.recoId), d))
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

const DRAFT_NUM = ['weeks', 'level', 'sets', 'cardioMin', 'rest']
/** 초안 칸 입력. 글자 입력 중에는 화면을 다시 그리지 않고 예상 시간과 오류만 고칩니다. */
function setDraft(el, rerender) {
  let d = structuredClone(S.meta.planDraft)
  const k = el.dataset.dk
  let v = el.type === 'checkbox' ? el.checked : el.value
  if (DRAFT_NUM.includes(k)) v = v === '' ? '' : Number(v)
  const slot = el.dataset.slot !== undefined ? d.pattern[+el.dataset.slot] : null
  if (!slot) {
    d[k] = v
    if (['weeks', 'end', 'start'].includes(k)) {
      d = syncEnd(d, k)
      if (k !== 'weeks') $('[data-dk=weeks]').value = d.weeks
      if (k !== 'end') $('[data-dk=end]').value = draftEnd(d)
    }
  } else if (el.dataset.item !== undefined) {
    const it = slot.items[+el.dataset.item]
    if (k === 'kg') { delete it.kg; delete it.kgs; Object.assign(it, parseWeights(v)) }
    else it[k] = v
    if (k === 'rest' && v === '') delete it[k]
    if (k === 'name') { delete it.kg; delete it.kgs; delete it.reps } // 무게와 반복은 종목마다 달라서 새 종목 기본값으로
  }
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

const download = (obj, name) => downloadParts([JSON.stringify(obj)], name)
function downloadParts(parts, name, type = 'application/json') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(parts, { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}

function backup() {
  setMeta('lastBackup', S.today)
  if (S.tab == 0) render()
  download(toBackup(S), 'haru-' + S.today + '.json')
}

/** 기록과 이 기기의 영수증 사진을 한 파일로. 사진은 하나씩 읽어 붙여 큰 글자열을 만들지 않습니다. */
async function backupWithReceipts() {
  try {
    const all = (await allReceipts()).filter(r => S.items[r.key] && !S.items[r.key].deleted)
    if (!all.length) return toast('이 기기에 영수증 사진이 없어요. 위의 백업 파일 받기를 쓰세요.')
    const pick = pickForBackup(all.map(r => ({ key: r.key, at: r.at, size: r.blob.size }))), byKey = new Map(all.map(r => [r.key, r]))
    if (pick.left && !confirm(`사진이 많아 최근 ${pick.keys.length}장만 넣을 수 있어요. ${pick.left}장은 빠져요. 계속할까요?`)) return
    toast('영수증 사진을 모으는 중이에요.')
    const parts = [JSON.stringify(toBackup(S)).slice(0, -1) + ',"receipts":[']
    for (const [n, key] of pick.keys.entries()) {
      const { blob, at, width, height } = byKey.get(key)
      parts.push(new Blob([(n ? ',' : '') + JSON.stringify({ key, at, width, height, data: toBase64(new Uint8Array(await blob.arrayBuffer())) })]))
    }
    parts.push(']}')
    downloadParts(parts, 'haru-' + S.today + '-receipts.json')
    setMeta('lastBackup', S.today)
    toast(`기록과 영수증 사진 ${pick.keys.length}장을 파일에 담았어요.`)
  } catch { toast('영수증 사진을 담지 못했어요. 백업 파일 받기로 기록만이라도 받아 두세요.') }
}

const backupLegacy = () => download(toLegacy(S, legacyDates), 'haru26-' + S.today + '.json')

async function restore(el) {
  let data, photos
  try {
    const raw = JSON.parse(await el.files[0].text())
    data = parseBackup(raw, legacyDates)
    photos = readBackupReceipts(raw.receipts, data.items)
  } catch { el.value = ''; return toast('올바른 백업 파일을 선택하세요.') }
  const n = Object.keys(data.days).length, plans = data.plans.length, foods = data.meta.foods?.length || 0
  const range = n ? Object.keys(data.days).sort() : []
  const items = Object.values(data.items).filter(f => !f.deleted).length
  const summary = `백업 내용: 기록한 날 ${n}일${n ? ` (${range[0]} ~ ${range.at(-1)})` : ''}, 계획 버전 ${plans}개, 목표 ${data.meta.targets?.length || 0}개, 내 음식 ${foods}개${items ? `, 그 밖의 기록 ${items}건` : ''}${photos.list.length ? `, 영수증 사진 ${photos.list.length}장` : ''}${photos.bad ? ` (읽을 수 없는 사진 ${photos.bad}장 제외)` : ''}`
  if (!confirm(summary + '\n\n지금 기록(' + Object.keys(S.days).length + '일)을 이 내용으로 교체할까요?')) { el.value = ''; return }
  try {
    await store.replaceAll({ ...data, sys: { ...S.sys, restoredAt: new Date().toISOString() } })
    Object.assign(S, { days: data.days, meta: data.meta, items: data.items })
    setPlans(data.plans)
    if (S.syncState.linked) { Sync.trackAll(S.syncState, S); saveSync(); runSync() }
    S.start = clampIndex(dates, S.today)
    go(4, S.start)
  } catch { return toast('복원하지 못했어요. 기존 기록은 그대로예요.') }
  toast(await restoreReceipts(photos.list))
}

/** 백업의 영수증을 이 기기에 넣습니다. 같은 거래의 사진은 백업 것으로 바뀌고, 백업에 없는 사진은 지우지 않습니다. 결과: 안내 문구 */
async function restoreReceipts(list) {
  if (!list.length) return '백업을 복원했어요.'
  closeReceipt(false)
  let n = 0
  for (const { key, bytes, at, width, height } of list) {
    try {
      await putReceipt(key, new Blob([bytes], { type: 'image/jpeg' }), { ...(at && { at }), ...(width && height && { width, height }) })
      S.receipts.add(key); n++
    } catch { break } // 저장 공간이 모자라면 나머지도 실패합니다
  }
  renderKeep()
  return n === list.length ? `백업과 영수증 사진 ${n}장을 복원했어요.` : `기록은 복원했지만 영수증 사진은 ${list.length}장 중 ${n}장만 넣었어요. 저장 공간을 확인해 주세요.`
}

// ---------- 기록 알림 (앱을 열어 둔 동안만) ----------

const REMIND_KEY = 'haru-reminders-v1', REMIND_DAY_KEY = 'haru-reminders-day'
const readLocal = k => { try { return JSON.parse(localStorage.getItem(k) || 'null') } catch { return null } }
const writeLocal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true } catch { return false } }
const permission = () => ('Notification' in window ? Notification.permission : 'none')

/** 오늘 닫은 알림과 이미 보낸 기기 알림. 날짜가 바뀌면 비웁니다. */
function reminderDay(today = kstDate()) {
  const d = readLocal(REMIND_DAY_KEY)
  return d?.date === today && Array.isArray(d.closed) && Array.isArray(d.sent) ? d : { date: today, closed: [], sent: [] }
}

const sending = new Set() // 보내는 중인 기기 알림(겹쳐 보내지 않게)
function checkReminders() {
  if (!S.reminders || !S.syncState) return
  const today = kstDate(), bar = $('#remind'), state = reminderDay(today)
  const list = locked() ? [] : dueReminders({ settings: S.reminders.settings, time: kstTime(), today, entry: S.days[today], day: dates.includes(today) ? dayOf(today) : null, closed: state.closed })
  const html = reminderBar(list)
  if (bar.dataset.ids !== list.map(x => x.id).join()) { bar.innerHTML = html; bar.dataset.ids = list.map(x => x.id).join() }
  // 화면을 보고 있지 않을 때만 기기 알림을 한 번씩 보냅니다.
  if (!document.hidden || permission() !== 'granted') return
  for (const x of list) {
    if (state.sent.includes(x.id) || sending.has(x.id)) continue
    sending.add(x.id)
    // 보낸 것만 적어 둡니다. 서비스 워커가 아직 준비되지 않아 못 보냈으면 다음 확인 때 다시 보냅니다.
    notify(x.text, x.id).then(ok => {
      sending.delete(x.id)
      const d = reminderDay()
      if (ok) writeLocal(REMIND_DAY_KEY, { ...d, sent: [...new Set([...d.sent, x.id])] })
    })
  }
}

/** 기기 알림. 안드로이드 크롬은 서비스 워커로만 보낼 수 있습니다. 보냈으면 true */
async function notify(body, id) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (!reg) return false
    await reg.showNotification('하루씩', { body, tag: 'haru-' + id, icon: 'icons/icon-192.png', data: { id } })
    return true
  } catch { return false }
}

function setReminder(id, change) {
  const settings = readSettings({ ...S.reminders.settings, [id]: { ...S.reminders.settings[id], ...change } })
  S.reminders.settings = settings
  if (!writeLocal(REMIND_KEY, settings)) toast('알림 설정을 저장하지 못했어요. 이 창을 닫으면 사라져요.')
  // 시각을 바꾸거나 다시 켜면 오늘 닫았던 알림도 새로 봅니다.
  const d = reminderDay()
  writeLocal(REMIND_DAY_KEY, { ...d, closed: d.closed.filter(x => x !== id), sent: d.sent.filter(x => x !== id) })
  if (change.on && permission() === 'default') return permitReminders()
  renderKeep()
  checkReminders()
}

async function permitReminders() {
  try { await Notification.requestPermission() } catch {}
  S.reminders.permission = permission()
  renderKeep()
  checkReminders()
}

async function testReminder() {
  if (permission() === 'granted' && await notify('시험 알림이에요. 이렇게 알려 드려요.', 'test')) return toast('기기 알림을 보냈어요. 안 보이면 기기의 알림 설정이나 방해 금지 모드를 확인해 주세요.')
  toast('시험 알림이에요. 앱 화면 안에서는 이 자리에 알려 드려요.')
}

/** 켜 둔 알림을 휴대폰 캘린더에 넣을 파일로 받습니다. 서버로 보내지 않습니다. */
function calendarFile() {
  const { settings } = S.reminders
  if (!REMINDERS.some(r => settings[r.id].on)) return toast('먼저 받을 알림을 켜 주세요.')
  const ics = remindersToIcs({ settings, dates, today: kstDate(), isWorkout: d => ['strength', 'cardio'].includes(planOf(d)?.type) })
  if (!ics) return toast('앞으로의 계획에 넣을 알림이 없어요. 계획을 먼저 확인해 주세요.')
  downloadParts([ics], 'haru-reminders.ics', 'text/calendar;charset=utf-8')
  toast('캘린더 파일을 만들었어요. 휴대폰에서 열어 캘린더에 추가해 주세요.')
}

function closeReminder(id) {
  const d = reminderDay()
  writeLocal(REMIND_DAY_KEY, { ...d, closed: [...new Set([...d.closed, id])] })
}

function openReminder(id) {
  const r = REMINDERS.find(x => x.id === id)
  if (!r || locked()) return
  closeReminder(id)
  refreshToday()
  go(r.go, clampIndex(dates, kstDate()))
  checkReminders()
}

S.reminders = { settings: readSettings(readLocal(REMIND_KEY)), permission: permission() }
setInterval(checkReminders, 15000)
navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.remind) openReminder(e.data.remind) })

// ---------- 날짜 갱신 ----------

function refreshToday() {
  if (!S.syncState) return // 시작(start)이 끝나기 전에는 그리지 않음
  const t = kstDate()
  if (t == S.today || document.activeElement?.matches('input,select,textarea')) return
  const wasToday = S.i == S.start
  S.today = t
  S.start = clampIndex(dates, t)
  wasToday ? go(S.tab, S.start) : render()
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { S.reminders.permission = permission(); refreshToday(); runSync() } checkReminders() })
setInterval(refreshToday, 60000)

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js')

start().then(checkReminders).catch(err => {
  console.error(err)
  $('#app').innerHTML = '<div class=card><b>앱을 열지 못했어요.</b><p>브라우저를 새로 고쳐 주세요. 기록은 지우지 않았어요.</p></div>'
})
