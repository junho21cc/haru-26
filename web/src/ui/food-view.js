// 식단 기록 화면: 끼니 상태, 먹은 음식(내 식품 검색·즐겨찾기·최근·저장된 식사·레시피·빠른 입력·직접 입력), 섭취량 합산, 복사, 수분, 기록 마침.
import { S, dates } from '../state.js'
import { intake, MEALS } from '../domain/log.js'
import { currentTarget } from '../domain/profile.js'
import { num } from '../domain/records.js'
import { icon, esc, check, field, link } from './html.js'
import { NUTRIENTS, BASIS_UNITS, totals, searchFoods, unitsFor, looksLikeBarcode, normalizeBarcode, FOOD_CATEGORIES, STORAGE, PREP, dateText } from '../domain/food.js'
import { myFoods, savedMeals, foodByCode } from '../actions/food.js'
import { inventory } from './inventory-view.js'
import { intakeCost, pickable, stock } from '../domain/inventory.js'
import { ALLERGENS } from '../domain/life.js'
import { daySlots, slotState, planned, plannedSum, nextDiet } from '../domain/meals.js'
import { weekday } from '../domain/dates.js'
import { mySlots, todayDiet } from '../actions/meals.js'
import { recommendCard } from './recommend-view.js'
import { recipeSection } from './recipe-view.js'

const n0 = x => Math.round(x).toLocaleString('ko-KR')
const STATES = { plan: '계획대로', changed: '바꿔 먹음', skip: '안 먹음' }
const UNITS = ['g', 'mL', '개', '인분']

export const planNutrition = meal => ({ kcal: meal[7], protein: meal[8] })
/** 섭취 추정에 넣을 기본 계획 추정치. 내 식단을 쓰는 날은 "계획대로"가 음식을 복사하므로 넣지 않습니다. */
export const planEstimate = () => (todayDiet() ? {} : planNutrition(S.meal))
const DAYS = ['월', '화', '수', '목', '금', '토', '일']
const kcalOf = list => { const t = plannedSum(list); return `${n0(t.kcal)}kcal${t.missing ? ` · 모르는 값 ${t.missing}개` : ''}` }
const amountText = f => `${esc(f.amount)}${f.unit === 'ml' ? 'mL' : esc(f.unit)}`

/** 끼니 카드: 계획(내 식단 또는 기본 계획), 이 끼니로 먹은 음식, 상태 버튼 */
function slotCard(sl, diet, future) {
  const date = dates[S.i], st = slotState(S.d, sl.id), k = ['meal0', 'meal1', 'meal2'].indexOf(sl.id)
  let plan
  if (diet) {
    const list = planned(diet, date, sl.id)
    plan = list.length ? `<b>${list.map(f => esc(f.name)).join(', ')}</b><p class=sub>${list.map(f => `${esc(f.name)} ${amountText(f)}`).join(' · ')} · ${kcalOf(list)}</p>` : '<p class=sub>내 식단에 이 끼니 계획이 없어요.</p>'
  } else if (k >= 0) {
    const { meal } = S
    plan = `<b>${esc(meal[1 + k * 2])}</b><p class=sub>${k ? '곰곰 즉석백미밥 210g 1개 · 채소와 김치' : '우유 약 286mL · 견과 20g · 과일 약 143g(구매량 기준)'}</p>`
  } else plan = '<p class=sub>계획 없음. 먹은 음식을 넣을 때 이 끼니를 고르세요.</p>'
  const eaten = foods().filter(f => f.slot === sl.id)
  const ate = eaten.length ? `<p class=sub>먹은 음식 ${eaten.length}개 · ${kcalOf(eaten)}${eaten.some(f => f.plan === sl.id) ? ' (계획에서 넣음)' : ''}</p>` : ''
  const head = `<span class=tag>${esc(sl.name)}${k >= 0 && !diet ? ' · ' + MEALS[k][1].slice(4) : ''}</span>${k >= 0 && !diet ? `<small>계획 원가 ${S.meal[2 + k * 2]}원</small>` : ''}`
  return `<div class=card><div class=row>${head}</div>${plan}${ate}${future ? '' : `<div class="grid three">${Object.entries(STATES).map(([v, t]) => `<button class="soft small ${st === v ? 'on' : ''}" aria-pressed="${st === v}" data-action="slot" data-id="${esc(sl.id)}" data-v="${v}">${t}</button>`).join('')}</div>`}</div>`
}

/** 끼니 설정: 간식·운동 전후 켜기, 직접 만든 끼니 */
function slotSettings() {
  const all = mySlots({ all: true })
  if (!S.slotEdit) return ''
  const presets = all.filter(x => x.preset).map(x => `<label class=ask><input type=checkbox data-slot-toggle="${esc(x.id)}" ${x.on ? 'checked' : ''}>${esc(x.name)}</label>`).join('')
  const custom = all.filter(x => x.custom && x.on).map(x => `<div class="line row"><input class=grow data-slot="${esc(x.id)}" maxlength=12 aria-label="끼니 이름" value="${esc(x.name)}"><button class="soft small" data-action="slot-hide" data-id="${esc(x.id)}">숨기기</button></div>`).join('')
  return `<div class="card editor"><h3>끼니 설정</h3><p class=sub>아침·점심·저녁은 늘 있어요. 숨긴 끼니도 지난 기록은 그대로예요.</p><div class="row wrap">${presets}</div>${custom}
<div class=row><label class="field grow">새 끼니<input id=slot-name maxlength=12 placeholder="예: 야식"></label><button class="soft small" data-action="slot-add">더하기</button></div><button class="soft wide" data-action="slot-edit">닫기</button></div>`
}

/** 내 식단: 요일·끼니별 계획 음식. 이미 시작한 식단을 고치면 오늘부터 새 버전이 됩니다. */
function dietCard() {
  const date = dates[S.i], diet = todayDiet(date), next = nextDiet(S.items, date)
  const status = diet ? `${diet.from.slice(5).replace('-', '/')}부터 쓰는 중` : next ? `${next.from.slice(5).replace('-', '/')}부터 ${next.off ? '쓰지 않음' : '시작'}` : '기본 계획 식단을 쓰는 중'
  const head = `<h2>내 식단</h2><div class=card><div class=row><span class=grow>${status}</span>${diet || next ? `<button class="soft small" data-action="diet-edit">${S.dietEdit ? '닫기' : '고치기'}</button>` : '<button class="soft small" data-action="diet-start">만들기</button>'}</div>`
  if (!S.dietEdit) return head + '<small>요일마다 끼니별 음식을 정해 두면 "계획대로"를 누를 때 그대로 기록돼요.</small></div>'
  const t = todayDiet(S.today) || next || {}
  const day = S.dietDay ?? weekday(date), field = 'd' + day
  const tabs = `<div class="row wrap">${DAYS.map((d, n) => `<button class="soft small ${n === day ? 'on' : ''}" aria-pressed="${n === day}" data-action="diet-day" data-n="${n}">${d}</button>`).join('')}</div>`
  const rows = mySlots({ all: true }).filter(sl => sl.on || t[field]?.[sl.id]?.length).map(sl => {
    const list = t[field]?.[sl.id] || []
    return `<p><b>${esc(sl.name)}</b> <small>${list.length ? kcalOf(list) : '계획 없음'}</small></p>${list.map((f, n) => `<div class="line row"><span class=grow>${esc(f.name)} <small>${amountText(f)}</small></span><button class="soft small" data-action="diet-remove" data-slot="${esc(sl.id)}" data-n="${n}">빼기</button></div>`).join('')}`
  }).join('')
  const all = myFoods(), pick = S.items[S.dietFood] && !S.items[S.dietFood].deleted ? S.dietFood : all[0]?.key
  const chosen = pick && S.items[pick]
  const add = all.length ? `<div class=grid><label class=field>끼니<select id=dt-slot>${mySlots().map(sl => `<option value="${esc(sl.id)}" ${S.dietSlot === sl.id ? 'selected' : ''}>${esc(sl.name)}</option>`).join('')}</select></label>
<label class=field>식품<select id=dt-food>${all.map(f => `<option value="${esc(f.key)}" ${f.key === pick ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
<label class=field>양<input id=dt-amount type=number min=0 step=any inputmode=decimal value="${val(chosen?.basis)}"></label><label class=field>단위<select id=dt-unit>${unitsFor(chosen || {}).map(u => `<option>${esc(u)}</option>`).join('')}</select></label></div>
<button class="soft wide" data-action="diet-add">${DAYS[day]}요일에 넣기</button>` : '<p class=sub>먼저 내 식품을 저장하세요.</p>'
  return `${head}<p class=sub>이미 시작한 식단을 고치면 오늘부터 새 버전이 돼요. 지난 날의 계획과 기록은 그대로예요.</p>${tabs}${rows}${add}
<div class="row wrap"><button class="soft small" data-action="diet-copy" data-to="all">${DAYS[day]}요일을 매일로 복사</button><button class="soft small" data-action="diet-copy" data-to="weekdays">평일로 복사</button><button class="soft small" data-action="diet-last-week">지난주 먹은 기록으로 채우기</button>${diet ? '<button class="soft small" data-action="diet-stop">그만 쓰기</button>' : '<button class="soft small" data-action="diet-start">오늘부터 쓰기</button>'}</div></div>`
}

/** 섭취 요약. 입력할 때마다 이 부분만 다시 그립니다. */
export function intakeCard() {
  const t = intake(S.d, planEstimate()), goal = currentTarget(S.meta, S.today)
  const bar = (v, max) => max ? `<progress value="${Math.min(v, max)}" max="${max}"></progress>` : ''
  const sodium = goal?.sodiumMax && t.sodium ? `<p class=sub>나트륨 ${n0(t.sodium)}mg · 한도 ${n0(goal.sodiumMax)}mg까지 ${t.sodium > goal.sodiumMax ? '<b>' + n0(t.sodium - goal.sodiumMax) + 'mg 넘음</b>' : n0(goal.sodiumMax - t.sodium) + 'mg 남음'}</p>` : ''
  return `<div class=row><div><small>섭취 추정</small><br><strong>${n0(t.kcal)}</strong>${goal ? ` / ${n0(goal.kcal)}` : ''} kcal</div><div><small>단백질</small><br><b>${n0(t.protein)}${goal?.protein ? ' / ' + goal.protein : ''} g</b></div></div>${bar(t.kcal, goal?.kcal)}${sodium}
<p class=sub>${t.fromPlan ? '계획대로 먹은 끼니는 계획 식단 하루 추정치(프로틴 2스쿱 포함)를 끼니 수만큼 나눠 넣었어요. ' : ''}${t.missing ? `영양값이 빈 음식 ${t.missing}개는 합계에서 빠졌어요(0으로 보지 않음).` : ''}${goal ? '' : '목표는 내 정보에서 확정하면 함께 보여요.'}</p>`
}

const foods = () => (Array.isArray(S.d.foods) ? S.d.foods : [])

/** 최근에 넣은 음식(이름 기준, 최근 순 5개) */
export function recent() {
  const seen = new Map()
  for (const d of Object.keys(S.days).sort().reverse()) {
    for (const f of S.days[d].foods || []) if (!seen.has(f.name) && seen.size < 5) seen.set(f.name, f)
    if (seen.size >= 5) break
  }
  return [...seen.values()]
}

export function food() {
  const { r, i } = S, future = dates[i] > S.today, diet = todayDiet(dates[i])
  const names = Object.fromEntries(mySlots({ all: true }).map(x => [x.id, x.name]))
  const meals = daySlots(S.items, dates[i], S.d).map(sl => slotCard(sl, diet, future)).join('') + `<div class=row><button class="soft small" data-action="slot-edit">끼니 설정</button></div>${slotSettings()}${dietCard()}${recommendCard()}`
  const list = foods().map((f, n) => `<div class="line row"><div class=grow>${f.slot && names[f.slot] ? `<span class=tag>${esc(names[f.slot])}</span> ` : ''}<b>${esc(f.name)}</b> <small>${esc(f.amount)}${esc(f.unit)}${f.recipe ? ' · ' + esc(f.recipe) + ' 재료' : ''}</small><br><small>${f.kcal === '' ? '열량 모름' : n0(num(f.kcal)) + 'kcal'} · 단백질 ${f.protein === '' ? '모름' : esc(f.protein) + 'g'}${f.sodium !== '' && f.sodium != null ? ' · 나트륨 ' + esc(f.sodium) + 'mg' : ''}</small>${stockLine(f, n)}</div><button class="soft small" aria-label="${esc(f.name)} 빼기" data-action="food-remove" data-n="${n}">빼기</button></div>`).join('') + costLine(foods())
  const add = addSection(list)
  const water = `<h2>물·음료</h2><div class="card row"><div><strong id=water>${n0(num(S.d.water))}</strong> mL${S.meta.targets?.length && S.meta.targets.at(-1).water ? ` / ${n0(S.meta.targets.at(-1).water)}` : ''}</div><span class=row><button class="soft small" data-action="water" data-ml="200">+200</button><button class="soft small" data-action="water" data-ml="500">+500</button><button class="soft small" data-action="water" data-ml="0">0</button></span></div>`
  const logs = future ? '<p class=muted>예정된 날이에요. 계획 식단만 볼 수 있고, 그날이 되면 기록할 수 있어요.</p>' : `<div class=card><h3>프로틴</h3>${check('s1', '첫 번째 스쿱') + check('s2', '두 번째 스쿱')}<small>계획 식단의 열량·단백질 추정치에 2스쿱이 들어 있어요.</small></div>${add}${water}
<div class=grid><button class=soft data-action="copy-meals" data-back="1">전날 식단 복사</button><button class=soft data-action="copy-meals" data-back="7">지난주 같은 요일 복사</button></div>
<div class=card>${check('foodDone', '<b>이날 식단 기록 마침</b>')}<small>마친 날만 평균 섭취 통계에 들어가요.</small></div>`
  return `<h1>하루 식단</h1>${future ? '' : `<div class=card id=intake>${intakeCard()}</div>`}${meals}${logs}
<p class=muted>${esc(r[11])}</p><button class="soft wide" data-go="3">이번 주 장보기 ${icon(5)}</button>${dates[0] === '2027-01-01' && i < 182 ? link(27100102, 'A' + (4 + i % 7), '식단 원본') : ''}${inventory()}`
}

const num1 = x => (Math.round(x * 10) / 10).toLocaleString('ko-KR')
const val = v => (v === '' || v == null ? '' : esc(v))
const per = f => `${num1(f.basis)}${f.basisUnit === 'ml' ? 'mL' : esc(f.basisUnit)}당 ${typeof f.kcal === 'number' ? num1(f.kcal) + 'kcal' : '열량 모름'}`

/** 분류·보관·출처 한 줄 */
const about = f => [FOOD_CATEGORIES[f.category], f.maker && esc(f.maker), STORAGE[f.storage] && STORAGE[f.storage] + ' 보관', PREP[f.prep], f.source === 'mfds' && '식약처 공공 DB', dateText(f.sourceDate) && dateText(f.sourceDate) + ' 기준'].filter(Boolean).join(' · ')

/** 내 식품 검색 결과. 검색어를 칠 때마다 이 부분만 다시 그립니다. */
export function foodResults() {
  const all = myFoods(), hits = searchFoods(all, S.foodQuery || '')
  if (!all.length) return '<p class=sub>아직 내 식품이 없어요. 아래 "새 식품"이나 직접 입력에서 저장하세요.</p>'
  if (!hits.length && looksLikeBarcode(S.foodQuery)) {
    const code = normalizeBarcode(S.foodQuery)
    if (code === null) return '<p class=sub>바코드 숫자가 맞지 않아요. 다시 찍거나 숫자를 확인해 주세요.</p>'
    return `<p class=sub>바코드 ${esc(code)}로 등록한 식품이 없어요. 처음 한 번 등록해 두면 다음부터 바로 찾아요.</p><button class="soft small" data-action="food-barcode-new">이 바코드로 새 식품 등록</button>`
  }
  if (!hits.length) return '<p class=sub>찾는 식품이 없어요.</p>'
  const shown = hits.slice(0, 10)
  return shown.map(f => `<div class="line row food-hit"><button class="soft small star" aria-pressed="${!!f.fav}" aria-label="${esc(f.name)} 즐겨찾기" data-action="food-fav" data-key="${esc(f.key)}">${f.fav ? '★' : '☆'}</button><div class=grow><b>${esc(f.name)}</b>${f.brand ? ` <small>${esc(f.brand)}</small>` : ''}<br><small>${per(f)}${FOOD_CATEGORIES[f.category] ? ' · ' + FOOD_CATEGORIES[f.category] : ''}</small></div>
<input type=number min=0 step=any inputmode=decimal aria-label="${esc(f.name)} 먹은 양" value="${esc(f.basis)}" class=amt><select aria-label="${esc(f.name)} 단위" class=unit>${unitsFor(f).map(u => `<option>${esc(u)}</option>`).join('')}</select><button class="soft small" data-action="food-put" data-key="${esc(f.key)}">넣기</button></div>`).join('') +
    (hits.length > shown.length ? `<p class=sub>${hits.length - shown.length}개 더 있어요. 이름을 더 입력해 찾으세요.</p>` : '')
}

const qty2 = v => (Math.round(v * 100) / 100).toLocaleString('ko-KR')
/** 음식 하나의 재고 차감 상태 */
function stockLine(f, n) {
  const inv = f.inv
  if (!inv) return ''
  if (inv.skipped) return `<br><small>재고에서 빼지 않음</small> <button class="soft small" data-action="food-use-stock" data-n="${n}">재고에서 빼기</button>`
  if (inv.why === 'unit') return `<br><small class=warn-text>재고 단위로 바꿀 수 없어 빼지 않았어요. 식품에 단위 환산을 넣어 주세요.</small>`
  const unit = inv.unit === 'ml' ? 'mL' : esc(inv.unit)
  const took = Math.round((inv.need - inv.short) * 100) / 100
  return `<br><small>재고 −${qty2(took)}${unit} · 원가 ${inv.cost === null ? '모름' : inv.cost.toLocaleString('ko-KR') + '원'}${inv.short > 0 ? ` · <b class=warn-text>재고 밖 ${qty2(inv.short)}${unit}</b>` : ''}${inv.expired ? ' · 소비기한 지난 묶음은 빼지 않음' : ''}</small> <button class="soft small" data-action="food-skip-stock" data-n="${n}">재고에서 빼지 않기</button>${pickLine(f, n)}`
}

const md = d => `${+d.slice(5, 7)}/${+d.slice(8)}`
/** 어느 묶음에서 뺄지 고르기. 고를 묶음이 둘 이상이거나, 자동으로는 빼지 않은 묶음이 있을 때만 보입니다. */
function pickLine(f, n) {
  const food = S.items[f.src]
  if (!food || food.deleted || !f.id) return ''
  const list = pickable(f, food, stock(S.items, dates[S.i], { includeEmpty: true }))
  if (list.length < 2 && !list.some(b => !f.inv.take.some(t => t.b === b.key))) return ''
  const text = b => `${md(b.bought)} 구매 · ${qty2(b.left)}${b.unit === 'ml' ? 'mL' : b.unit}${b.expires ? ` · ~${md(b.expires)}${b.expired ? ' 지남' : ''}` : ''}${b.opened ? ' · 개봉' : ''}`
  return `<label class=field><small>어느 묶음에서 뺄까요</small><select data-action="food-pick-stock" data-n="${n}"><option value="">정한 순서대로</option>${list.map(b => `<option value="${esc(b.key)}" ${b.key === f.inv.pick ? 'selected' : ''}>${esc(text(b))}</option>`).join('')}</select></label>`
}

/** 하루 섭취 원가. 결제액(가계부)과 섞지 않는 "식단 비용" 지표입니다. */
function costLine(list) {
  const c = intakeCost(list)
  if (!c.linked) return ''
  return `<p class=sub>재고에서 먹은 원가 ${c.cost.toLocaleString('ko-KR')}원${c.unknown ? ` · 원가 모름 ${c.unknown}개` : ''}${c.short ? ` · 재고 밖 섭취 ${c.short}개` : ''} <small>(장 본 금액은 가계부에만 들어가요)</small></p>`
}

/** 공공 식품영양성분 DB 검색 결과. 검색어를 입력하고 버튼을 눌렀을 때만 서버에 보냅니다(검색어만 전송). */
export function publicResults() {
  const q = (S.foodQuery || '').trim(), p = S.publicFoods
  // 공공 영양 DB에는 바코드 검색이 없어 바코드는 내 식품에서만 찾습니다.
  if (looksLikeBarcode(q)) return ''
  const button = q ? `<button class="soft small" data-action="food-public">공공 DB에서 "${esc(q.slice(0, 20))}" 찾기</button>` : ''
  if (!p || p.q !== q) return button ? `<div class="row wrap">${button}<small>식약처 식품영양성분DB. 검색어만 보내요.</small></div>` : ''
  if (p.status === 'loading') return '<p class=sub>공공 DB에서 찾는 중…</p>'
  if (p.status === 'error') return `<p class=sub>${esc(p.message)}</p>`
  if (!p.items.length) return '<p class=sub>공공 DB에 찾는 식품이 없어요. 직접 등록할 수 있어요.</p>'
  const rows = p.items.map((x, n) => {
    const mine = foodByCode(x.code)
    const kcal = typeof x.values.kcal === 'number' ? num1(x.values.kcal) + 'kcal' : '열량 모름'
    return `<div class="line row"><div class=grow><b>${esc(x.name)}</b>${x.maker ? ` <small>${esc(x.maker)}</small>` : ''}<br><small>${num1(x.basis)}${x.basisUnit === 'ml' ? 'mL' : 'g'}당 ${kcal}${x.group ? ' · ' + esc(x.group) : ''}</small></div>${mine ? `<button class="soft small" data-action="food-edit" data-key="${esc(mine.key)}">내 식품에 있음</button>` : `<button class="soft small" data-action="food-public-pick" data-n="${n}">내 식품으로</button>`}</div>`
  }).join('')
  return `<p><b>공공 DB</b> <small>식품의약품안전처 식품영양성분DB${p.stale ? ' · 연결이 안 돼 예전에 받아 둔 결과예요' : ''}</small></p>${p.verified ? '' : '<p class=sub>값 대응을 아직 확인하지 못했어요. 고른 뒤 편집 칸에서 값을 확인하고 저장하세요.</p>'}${rows}`
}

/** 기록한 음식의 상세 영양 합계. 미입력은 더하지 않고 개수를 보여 줍니다. */
function detailTotals(list) {
  if (!list.length) return ''
  const t = totals(list)
  const rows = NUTRIENTS.map(n => `<tr><td>${n.label}</td><td>${num1(t[n.key].sum)}${n.unit}</td><td>${t[n.key].missing ? `<small>${t[n.key].missing}개 모름</small>` : ''}</td></tr>`).join('')
  return `<details><summary>영양 합계 자세히</summary><table class=nutri>${rows}</table><small>모르는 값은 0으로 더하지 않았어요. 계획대로 먹은 끼니의 추정치는 여기 들어 있지 않아요.</small></details>`
}

/** 카메라로 바코드 읽기. 브라우저가 바코드 인식(BarcodeDetector)을 지원할 때만 보입니다. */
function scanButton() {
  if (!('BarcodeDetector' in globalThis)) return '<small>바코드는 포장지 바코드 아래 숫자를 찾기 칸에 입력하세요.</small>'
  if (S.scan) return `<div class="card editor scan"><video id=scan-video playsinline muted></video><p class=sub>바코드를 화면 가운데에 맞춰 주세요. 영상은 이 기기에서만 쓰고 저장하거나 보내지 않아요.</p><button class="soft wide" data-action="scan-stop">그만 찍기</button></div>`
  return '<button class="soft small" data-action="scan-start">바코드 찍기</button>'
}

function foodEditor() {
  const key = S.foodEdit, f = key && key !== 'new' ? (S.items[key] || {}) : (S.foodDraft || {})
  const units = Object.entries(f.units || {})
  while (units.length < 2) units.push(['', ''])
  const inp = (id, title, v, extra = 'type=number min=0 step=any inputmode=decimal') => `<label class=field>${title}<input id="fe-${id}" ${extra} value="${val(v)}"></label>`
  const nut = n => inp(n.key, `${n.label}(${n.unit})`, f[n.key])
  const pick = (id, title, map, v) => `<label class=field>${title}<select id="fe-${id}"><option value="">정하지 않음</option>${Object.entries(map).map(([k, t]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`
  const fromPublic = key === 'new' && S.foodDraft?.source === 'mfds'
  return `<div class="card editor"><h3>${key === 'new' ? (fromPublic ? '공공 DB 식품 저장' : '새 식품') : '식품 고치기'}</h3>${fromPublic ? `<p class=sub>식약처 식품영양성분DB에서 가져온 값이에요. ${S.publicFoods?.verified ? '' : '<b>공공 DB 칸 대응을 아직 실제 응답으로 확인하지 못했어요. 포장지나 원자료와 값을 맞춰 본 뒤 저장하세요.</b> '}저장하면 내 식품이 되고, 공공 데이터가 바뀌어도 그대로예요.</p>` : ''}<div class=grid>
${inp('name', '이름', f.name, 'maxlength=40')}${inp('brand', '브랜드 · 선택', f.brand, 'maxlength=40')}${inp('barcode', '바코드 · 선택', f.barcode, 'inputmode=numeric maxlength=20 autocomplete=off')}
${inp('basis', '영양 기준량', f.basis ?? 100)}<label class=field>기준 단위<select id=fe-basisUnit>${BASIS_UNITS.map(u => `<option value="${u}" ${(f.basisUnit || 'g') === u ? 'selected' : ''}>${u === 'ml' ? 'mL' : u}</option>`).join('')}</select></label>
${NUTRIENTS.filter(n => n.basic).map(nut).join('')}</div>
<details><summary>상세 영양</summary><div class=grid>${NUTRIENTS.filter(n => !n.basic).map(nut).join('')}</div></details>
<details ${f.maker || f.category || f.storage || f.prep || f.sourceDate ? 'open' : ''}><summary>식품 정보 · 선택</summary><div class=grid>${inp('maker', '제조사', f.maker, 'maxlength=40')}${pick('category', '분류', FOOD_CATEGORIES, f.category)}${pick('storage', '보관 방법', STORAGE, f.storage)}${pick('prep', '조리', PREP, f.prep)}${inp('sourceDate', '영양 정보 기준일', dateText(f.sourceDate), 'type=date')}</div><small>분류로도 찾을 수 있고, 보관 방법은 재고를 넣을 때 보관 장소로 쓰여요. 기준일은 포장지나 자료의 영양 정보를 확인한 날이에요.</small></details>
<details ${f.units || f.gPerMl ? 'open' : ''}><summary>단위 환산</summary><p class=sub>예: 기준이 g인 즉석밥은 "개 = 210". 정보가 없으면 g과 mL를 같다고 보지 않아요.</p><div class=grid>
${units.map(([u, v], n) => `<label class=field>단위 이름<input id="fe-u${n}" maxlength=10 value="${esc(u)}" placeholder="개"></label><label class=field>기준 단위로 몇<input id="fe-v${n}" type=number min=0 step=any inputmode=decimal value="${val(v)}"></label>`).join('')}
${inp('gPerMl', '1mL = 몇 g · 선택', f.gPerMl)}</div></details>
<details ${f.allergens?.length || f.allergenChecked ? '' : 'open'}><summary>알레르기 표시${f.allergenChecked ? ' · 확인함' : ' · 확인 안 함'}</summary><p class=sub>포장지의 알레르기 표시를 보고 고르세요. 식단 추천은 알레르기나 식단 제한이 있을 때 표시를 확인한 식품만 써요.</p><div class="row wrap">${ALLERGENS.map(a => `<label class=ask><input type=checkbox class=fe-al value="${a}" ${f.allergens?.includes(a) ? 'checked' : ''}>${a}</label>`).join('')}</div><label class=ask><input type=checkbox id=fe-alc ${f.allergenChecked ? 'checked' : ''}>표시를 확인했어요(해당 없음 포함)</label></details>
<small>모르는 값은 비워 두세요. 0은 실제 0으로 저장해요.</small>
<div class=grid><button class=primary data-action="food-save">저장</button><button class=soft data-action="food-edit-cancel">닫기</button></div></div>`
}

function addSection(list) {
  const rec = recent(), meals = savedMeals(), all = myFoods()
  return `<h2>먹은 음식 더하기</h2><div class=card>${list || '<p class=sub>계획 밖에서 먹은 음식을 더하세요.</p>'}${detailTotals(foods())}
${rec.length ? `<p><b>최근 음식</b></p><div class="row wrap">${rec.map((f, n) => `<button class="soft small" data-action="food-recent" data-n="${n}">${esc(f.name)} ${esc(f.amount)}${esc(f.unit)}</button>`).join('')}</div>` : ''}
${meals.length ? `<p><b>저장된 식사</b></p><div class="row wrap">${meals.map(m => `<button class="soft small" data-action="meal-put" data-key="${esc(m.key)}">${esc(m.name)} · ${m.items?.length || 0}개</button>`).join('')}</div>` : ''}
${recipeSection()}
<label class=field>넣을 끼니<select id=food-slot><option value="">정하지 않음</option>${mySlots().map(x => `<option value="${esc(x.id)}" ${S.foodSlot === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
<p><b>내 식품</b></p><label class=field>찾기<input id=food-q type=search maxlength=40 placeholder="이름, 브랜드, 바코드 숫자" value="${esc(S.foodQuery || '')}"></label>${scanButton()}
<div id=food-results>${foodResults()}</div><div id=public-foods>${publicResults()}</div>
<div class="row wrap"><button class="soft small" data-action="food-edit" data-key="new">새 식품</button>${all.length ? '<button class="soft small" data-action="food-manage">식품 관리</button>' : ''}</div>
${S.foodEdit ? foodEditor() : ''}${S.foodManage ? manage(all) : ''}
<details><summary>열량만 빠르게</summary><div class=grid><label class=field>이름 · 선택<input id=qname maxlength=40></label><label class=field>열량(kcal)<input id=qkcal type=number min=0 step=any inputmode=decimal></label></div><small>탄단지·나트륨은 미입력으로 남아요.</small><button class="soft wide" data-action="food-quick">넣기</button></details>
<details><summary>직접 입력</summary><div class=grid><label class=field>이름<input id=fname></label><label class=field>먹은 양<input id=famount type=number min=0 step=any inputmode=decimal></label><label class=field>단위<select id=funit>${UNITS.map(u => `<option>${u}</option>`).join('')}</select></label><label class=field>열량(kcal)<input id=fkcal type=number min=0 step=any inputmode=decimal></label><label class=field>단백질(g)<input id=fprotein type=number min=0 step=any inputmode=decimal></label><label class=field>탄수화물(g)<input id=fcarb type=number min=0 step=any inputmode=decimal></label><label class=field>지방(g)<input id=ffat type=number min=0 step=any inputmode=decimal></label><label class=field>나트륨(mg)<input id=fsodium type=number min=0 step=any inputmode=decimal></label></div><small>모르는 값은 비워 두세요. 0으로 계산하지 않아요. 영양성분표의 열량을 우선해서 적으세요.</small><label class=ask><input type=checkbox id=fsave>내 식품으로 저장(먹은 양을 기준량으로)</label><button class="primary wide" data-action="food-add">넣기</button></details>
${list ? `<details><summary>지금 음식을 저장된 식사로</summary><div class=grid><label class=field>식사 이름<input id=mealname maxlength=30 placeholder="예: 평일 아침"></label></div><button class="soft wide" data-action="meal-save">저장</button></details>` : ''}</div>`
}

function manage(all) {
  const meals = savedMeals()
  return `<div class="card editor"><h3>식품 관리</h3>${all.map(f => `<div class="line row"><div class=grow>${f.fav ? '★ ' : ''}<b>${esc(f.name)}</b><br><small>${per(f)}${f.source === 'legacy' ? ' · 예전 내 음식' : ''}${about(f) ? `<br>${about(f)}` : ''}</small></div><button class="soft small" data-action="food-edit" data-key="${esc(f.key)}">고치기</button><button class="soft small" data-action="food-remove-item" data-key="${esc(f.key)}">숨기기</button></div>`).join('')}
${meals.length ? `<p><b>저장된 식사</b></p>${meals.map(m => `<div class="line row"><span class=grow>${esc(m.name)} · ${m.items?.length || 0}개</span><button class="soft small" data-action="meal-remove" data-key="${esc(m.key)}">지우기</button></div>`).join('')}` : ''}
<small>숨긴 식품도 지난 기록의 값은 그대로예요.</small><button class="soft wide" data-action="food-manage">닫기</button></div>`
}
