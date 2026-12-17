// 식단 기록 화면: 끼니 상태, 내 음식, 섭취량 합산, 복사, 수분, 기록 마침.
import { S, dates } from '../state.js'
import { intake, mealState, MEALS } from '../domain/log.js'
import { currentTarget } from '../domain/profile.js'
import { num } from '../domain/records.js'
import { icon, esc, check, field, link } from './html.js'

const n0 = x => Math.round(x).toLocaleString('ko-KR')
const STATES = { plan: '계획대로', changed: '바꿔 먹음', skip: '안 먹음' }
const UNITS = ['g', 'mL', '개', '인분']

export const planNutrition = meal => ({ kcal: meal[7], protein: meal[8] })

/** 섭취 요약. 입력할 때마다 이 부분만 다시 그립니다. */
export function intakeCard() {
  const t = intake(S.d, planNutrition(S.meal)), goal = currentTarget(S.meta, S.today)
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
  const { meal, r, i } = S, future = dates[i] > S.today
  const meals = MEALS.map(([, time, label], k) => {
    const s = mealState(S.d, k)
    return `<div class=card><div class=row><span class=tag>${label} · ${time.slice(4)}</span><small>계획 원가 ${meal[2 + k * 2]}원</small></div><b>${esc(meal[1 + k * 2])}</b><p class=sub>${k ? '곰곰 즉석백미밥 210g 1개 · 채소와 김치' : '우유 약 286mL · 견과 20g · 과일 약 143g(구매량 기준)'}</p>${future ? '' : `<div class="grid three">${Object.entries(STATES).map(([v, t]) => `<button class="soft small ${s === v ? 'on' : ''}" aria-pressed="${s === v}" data-action="meal" data-k="${k}" data-v="${v}">${t}</button>`).join('')}</div>`}</div>`
  }).join('')
  const list = foods().map((f, n) => `<div class="line row"><div class=grow><b>${esc(f.name)}</b> <small>${esc(f.amount)}${esc(f.unit)}</small><br><small>${f.kcal === '' ? '열량 모름' : n0(num(f.kcal)) + 'kcal'} · 단백질 ${f.protein === '' ? '모름' : esc(f.protein) + 'g'}${f.sodium !== '' && f.sodium != null ? ' · 나트륨 ' + esc(f.sodium) + 'mg' : ''}</small></div><button class="soft small" aria-label="${esc(f.name)} 빼기" data-action="food-remove" data-n="${n}">빼기</button></div>`).join('')
  const mine = S.meta.foods || []
  const add = `<h2>먹은 음식 더하기</h2><div class=card>${list || '<p class=sub>계획 밖에서 먹은 음식을 더하세요.</p>'}
${recent().length ? `<p><b>최근 음식</b></p><div class="row wrap">${recent().map((f, n) => `<button class="soft small" data-action="food-recent" data-n="${n}">${esc(f.name)} ${esc(f.amount)}${esc(f.unit)}</button>`).join('')}</div>` : ''}
${mine.length ? `<div class=grid><label class=field>내 음식<select id=myfood>${mine.map((f, n) => `<option value="${n}">${esc(f.name)} (${esc(f.per)}${esc(f.unit)}당 ${esc(f.kcal)}kcal)</option>`).join('')}</select></label><label class=field>먹은 양<input id=myamount type=number min=0 step=any inputmode=decimal></label></div><button class="soft wide" data-action="food-mine">내 음식 넣기</button>` : ''}
<details><summary>직접 입력</summary><div class=grid><label class=field>이름<input id=fname></label><label class=field>먹은 양<input id=famount type=number min=0 step=any inputmode=decimal></label><label class=field>단위<select id=funit>${UNITS.map(u => `<option>${u}</option>`).join('')}</select></label><label class=field>열량(kcal)<input id=fkcal type=number min=0 step=any inputmode=decimal></label><label class=field>단백질(g)<input id=fprotein type=number min=0 step=any inputmode=decimal></label><label class=field>탄수화물(g)<input id=fcarb type=number min=0 step=any inputmode=decimal></label><label class=field>지방(g)<input id=ffat type=number min=0 step=any inputmode=decimal></label><label class=field>나트륨(mg)<input id=fsodium type=number min=0 step=any inputmode=decimal></label></div><small>모르는 값은 비워 두세요. 0으로 계산하지 않아요. 영양성분표의 열량을 우선해서 적으세요.</small><label class=ask><input type=checkbox id=fsave>내 음식으로 저장(먹은 양을 기준량으로)</label><button class="primary wide" data-action="food-add">넣기</button></details>
${mine.length ? `<details><summary>내 음식 ${mine.length}개</summary>${mine.map((f, n) => `<div class="line row"><span>${esc(f.name)} · ${esc(f.per)}${esc(f.unit)}당 ${esc(f.kcal)}kcal</span><button class="soft small" data-action="myfood-remove" data-n="${n}">삭제</button></div>`).join('')}</details>` : ''}</div>`
  const water = `<h2>물·음료</h2><div class="card row"><div><strong id=water>${n0(num(S.d.water))}</strong> mL${S.meta.targets?.length && S.meta.targets.at(-1).water ? ` / ${n0(S.meta.targets.at(-1).water)}` : ''}</div><span class=row><button class="soft small" data-action="water" data-ml="200">+200</button><button class="soft small" data-action="water" data-ml="500">+500</button><button class="soft small" data-action="water" data-ml="0">0</button></span></div>`
  const logs = future ? '<p class=muted>예정된 날이에요. 계획 식단만 볼 수 있고, 그날이 되면 기록할 수 있어요.</p>' : `<div class=card><h3>프로틴</h3>${check('s1', '첫 번째 스쿱') + check('s2', '두 번째 스쿱')}<small>계획 식단의 열량·단백질 추정치에 2스쿱이 들어 있어요.</small></div>${add}${water}
<div class=grid><button class=soft data-action="copy-meals" data-back="1">전날 식단 복사</button><button class=soft data-action="copy-meals" data-back="7">지난주 같은 요일 복사</button></div>
<div class=card>${check('foodDone', '<b>이날 식단 기록 마침</b>')}<small>마친 날만 평균 섭취 통계에 들어가요.</small></div>`
  return `<h1>하루 식단</h1>${future ? '' : `<div class=card id=intake>${intakeCard()}</div>`}${meals}${logs}
<p class=muted>${esc(r[11])}</p><button class="soft wide" data-go="3">이번 주 장보기 ${icon(5)}</button>${dates[0] === '2027-01-01' && i < 182 ? link(27100102, 'A' + (4 + i % 7), '식단 원본') : ''}`
}
