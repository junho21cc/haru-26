// 내 정보 화면: 프로필, 목표, 건강 확인, 영양 목표와 계산 근거.
// 값은 meta.profile · meta.goal · meta.health · meta.manual · meta.life(생활 환경) · meta.limits(식품 제한)에 저장하고,
// 확정한 목표만 meta.targets에 쌓습니다.
import { S } from '../state.js'
import { ACTIVITY, GOALS, fatFigures, kdri, ageFrom } from '../domain/nutrition.js'
import { QUESTIONS, screen } from '../domain/screening.js'
import { evaluate, LIMITS, currentTarget } from '../domain/profile.js'
import { num } from '../domain/records.js'
import { esc } from './html.js'
import { josa } from '../domain/text.js'
import { COOK, BUDGET_MODES, DIETS, MEALS, ALLERGENS, lifeProblems } from '../domain/life.js'
import { WEEKDAYS } from '../domain/dates.js'

const box = owner => S.meta[owner] || {}
const n0 = x => Math.round(x).toLocaleString('ko-KR')
const n1 = x => (Math.round(x * 10) / 10).toLocaleString('ko-KR')

function input(owner, k, title, type = 'number', extra = '') {
  const attrs = type === 'number' ? 'step="any" inputmode="decimal" min="0"' : ''
  return `<label class="field">${title}<input data-k="${k}" data-owner="${owner}" type="${type}" ${attrs} ${extra} value="${esc(box(owner)[k])}"></label>`
}

function select(owner, k, title, options) {
  const v = box(owner)[k] ?? ''
  return `<label class="field">${title}<select data-k="${k}" data-owner="${owner}"><option value="">선택</option>${Object.entries(options).map(([key, label]) => `<option value="${key}" ${key === v ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`
}

const check = (owner, k, title) => `<label class=ask><input type=checkbox data-k="${k}" data-owner="${owner}" ${box(owner)[k] ? 'checked' : ''}>${esc(title)}</label>`

export function profile() {
  return `<h1>내 정보</h1><p class=sub>입력한 정보와 건강 확인은 기기에 저장되고, 동기화를 켜면 서버에도 보관돼요. 비워 두어도 기록은 그대로 쓸 수 있어요.</p>
<h2>기본 정보</h2><div class=card><div class=grid>
${input('profile', 'birth', '생년월', 'month', 'min="1920-01" max="2010-12"')}
${select('profile', 'sex', '계산용 성별', { male: '남성', female: '여성' })}
${input('profile', 'cm', '키(cm)', 'number', `min="${LIMITS.cm[0]}" max="${LIMITS.cm[1]}"`)}
${input('profile', 'kg', '체중(kg)')}
${input('profile', 'bodyFat', '체지방률(%)')}
${input('profile', 'fatKg', '체지방량(kg) · 선택')}
${input('profile', 'muscleKg', '골격근량(kg) · 선택')}
</div>${select('profile', 'activity', '평소 활동량', Object.fromEntries(Object.entries(ACTIVITY).map(([k, v]) => [k, v.label])))}
<small>성별은 기초대사량 공식에만 써요. 입력하지 않으면 자동 열량 계산을 하지 않아요. 최근 30일 안에 아침 체중 기록이 있으면 그 값을 먼저 써요.</small>
<div id=composition>${composition()}</div></div>
<h2>목표</h2><div class=card><div class=grid>
${select('goal', 'type', '주 목표', GOALS)}
${input('goal', 'targetKg', '목표 체중(kg) · 선택')}
${input('goal', 'targetDate', '목표 날짜 · 선택', 'date')}
${input('goal', 'targetBodyFat', '목표 체지방률(%) · 선택')}
${input('goal', 'targetMuscle', '목표 골격근량(kg) · 선택')}
</div>${input('goal', 'note', '목표 메모 · 선택', 'text', 'maxlength="80" placeholder="예: 턱걸이 10개"')}
${check('goal', 'strength', '근력운동을 하고 있어요')}
<small>직접 정하기를 고르면 열량은 유지 기준으로만 계산해요. 아래 직접 입력으로 정해 주세요.</small></div>
<h2>건강 확인</h2><div class=card><p class=sub>해당하는 항목이 있으면 자동 계산을 멈추고 직접 설정만 제공해요. 진단이 아니에요.</p>${QUESTIONS.map(([k, t]) => check('health', k, t)).join('')}</div>
<div id=plan>${planCard()}</div>
${life()}${limits()}`
}

/** 생활 환경. 식단·장보기·예산 추천의 바탕이 됩니다(6단계). */
function life() {
  const l = box('life'), problems = lifeProblems(l)
  return `<h2>생활 환경</h2><div class=card><p class=sub>식단과 예산을 추천할 때 써요. 모르는 칸은 비워 두세요.</p><div class=grid>
${input('life', 'wake', '기상 시각', 'time')}
${input('life', 'sleep', '취침 시각', 'time')}
${input('life', 'foodBudget', '월 식비 예산(원)', 'number', 'step="1000"')}
${input('life', 'livingBudget', '월 생활비 예산(원)', 'number', 'step="1000"')}
</div>${select('life', 'foodBudgetMode', '식단 추천의 하루 식비', BUDGET_MODES)}
${select('life', 'cook', '직접 조리', COOK)}
<p class=sub>식사할 수 있는 때</p><div class=chips>${Object.entries(MEALS).map(([k, t]) => check('life', 'm_' + k, t)).join('')}</div>
<p class=sub>일하는 요일</p><div class=chips>${WEEKDAYS.map((t, d) => check('life', 'w' + d, t)).join('')}</div>
<p class=sub>식단 추천은 직접 조리에 맞지 않는 식품을 빼고, 식사할 수 있는 때만 채우고, 일하는 날에는 바로 먹거나 데우기만 하는 식품을 먼저 골라요. 식품의 조리 방법은 식품 편집의 식품 정보에서 표시해요.</p>
<div id=life-problems>${problems.map(p => `<p class=warn-text>${esc(p)}</p>`).join('')}</div></div>`
}

export const lifeWarnings = () => lifeProblems(box('life')).map(p => `<p class=warn-text>${esc(p)}</p>`).join('')

/** 식품 제한. 알레르기는 추천에서 가장 먼저 빼는 조건입니다. */
function limits() {
  return `<h2>식품 제한</h2><div class=card><p class=sub>알레르기 식품은 식단 추천에서 반드시 빼요. 아픈 부위는 계획 탭의 운동 환경에서 정해요.</p>
<p class=sub>알레르기</p><div class=chips>${ALLERGENS.map(a => check('limits', 'al_' + a, a)).join('')}</div>
${input('limits', 'allergyOther', '그 밖의 알레르기 · 쉼표로 구분', 'text', 'maxlength="200"')}
${select('limits', 'diet', '식단 제한', DIETS)}
${input('limits', 'likes', '좋아하는 음식 · 쉼표로 구분', 'text', 'maxlength="300"')}
${input('limits', 'dislikes', '피하고 싶은 음식 · 쉼표로 구분', 'text', 'maxlength="300"')}</div>`
}

/** 체지방률이나 체지방량 중 하나로 나머지를 계산해 보여 줍니다. 둘 다 있으면 둘 다 측정값입니다. */
export function composition() {
  const c = fatFigures(box('profile'))
  if (!c) return ''
  const tag = m => `<span class=tag>${m ? '측정' : '계산'}</span>`
  return `<p class=sub>체지방률 ${n1(c.pct)}% ${tag(c.measured.pct)} · 체지방량 ${n1(c.fatKg)}kg ${tag(c.measured.fatKg)} · 제지방량 ${n1(c.leanKg)}kg ${tag(false)}</p>`
}

const REASONS = {
  age: '19~78세에게만 자동 계산해요.', pregnant: '임신·수유 중에는 자동 계산하지 않아요.',
  eatingDisorder: '열량 목표와 감량 화면을 보여 주지 않아요.', kidney: '신장질환', heart: '심장질환', liver: '간질환', diabetes: '당뇨병 치료',
}

/** 결과 카드. 입력이 바뀔 때마다 이 부분만 다시 그립니다. */
export function planCard() {
  const e = evaluate(S.meta, S.days, S.today)
  // 가슴 통증 응답은 나이와 상관없으므로 프로필이 비어 있어도 안내합니다.
  const exercise = screen(30, S.meta.health).exercise === 'stop'
    ? '<div class="card warn"><b>운동 추천을 멈췄어요.</b><p>운동 중 가슴 통증, 실신, 이유 없는 호흡곤란이 있었다면 의료진과 먼저 상담해 주세요. 지금 이런 증상이 있으면 운동을 멈추고 119에 연락하세요.</p></div>' : ''
  return `<h2>하루 영양 목표 <span class=tag>추정</span></h2>${exercise}${body(e)}${saved()}`
}

function body(e) {
  if (e.status === 'incomplete') return `<div class=card><p>목표를 계산하려면 ${esc(josa(e.missing.join(', '), '이'))} 필요해요.</p>${manual()}</div>`
  if (e.status === 'invalid') return `<div class=card>${e.invalid.map(t => `<p>${esc(t)}</p>`).join('')}</div>`
  if (e.status === 'restricted') {
    const { energy, reasons } = e.screening
    if (energy === 'hidden') return `<div class=card><p>${REASONS.eatingDisorder}</p><p class=sub>식단과 운동 기록은 그대로 쓸 수 있어요.</p></div>`
    if (energy === 'none') return `<div class=card><p>${reasons.filter(r => r === 'age' || r === 'pregnant').map(r => REASONS[r]).join(' ')}</p><p class=sub>직접 정한 목표 없이 기록만 사용해요.</p></div>`
    const names = reasons.filter(r => ['kidney', 'heart', 'liver', 'diabetes'].includes(r)).map(r => REASONS[r]).join(', ')
    return `<div class=card><p>${esc(names)}이 있다고 답해서 자동 계산을 하지 않아요. 의료진이나 영양사에게 받은 값이 있으면 직접 입력하세요.</p>${manual(true)}</div>`
  }
  if (e.status === 'blocked') return `<div class=card><p>현재 또는 목표 체중의 BMI가 18.5 미만이라 감량 목표를 만들지 않아요.</p><p class=sub>현재 BMI ${n1(e.bmi)} · 목표를 유지나 체력 향상으로 바꾸면 계산할 수 있어요.</p></div>`
  return result(e)
}

function result(e) {
  const r = e.result
  const notes = {
    'deficit-capped': '감량 폭은 하루 500kcal, TDEE의 20%를 넘지 않게 줄였어요.',
    'bmr-floor': '목표 열량을 추정 기초대사량보다 낮추지 않았어요.',
    'protein-capped': '단백질이 열량의 20%를 넘어서 20%로 맞췄어요.',
    'protein-raised': '단백질을 권장섭취량 또는 열량의 10%까지 올렸어요.',
    'target-date-too-soon': `정한 날짜까지는 안전 한도를 넘어요. 한도를 지키면 약 ${r.earliestWeeks}주가 걸려요.`,
  }
  const conflicts = { 'carb-ratio': '탄수화물이 열량의 50~65%를 벗어나요.', 'carb-min': '탄수화물이 하루 130g보다 적어요.' }
  const change = r.weeklyKg ? `주당 약 ${n1(Math.abs(r.weeklyKg))}kg ${r.weeklyKg < 0 ? '감소' : '증가'}` : '체중 유지'
  const weight = e.weight.from === 'record' ? `${e.weight.date} 아침 체중 기록` : '내 정보의 체중'
  return `<div class=card><div class=row><div><small>목표 열량</small><br><strong>${n0(r.kcal)}</strong> kcal</div><div><small>단백질</small><br><strong>${r.protein}</strong> g</div><div><small>지방</small><br><b>${r.fat} g</b></div><div><small>탄수화물</small><br><b>${r.carb} g</b></div></div>
<p class=sub>식이섬유 ${r.fiber}g 이상 · 나트륨 ${n0(r.sodiumMax)}mg 이하 · 물·음료 ${n0(r.water)}mL · 예상 ${change}(대략)</p>
${r.notes.map(k => `<p class=sub>· ${notes[k]}</p>`).join('')}
${r.conflicts.length ? `<p><b>목표를 확정할 수 없어요.</b> ${r.conflicts.map(k => conflicts[k]).join(' ')} 직접 입력으로 조정해 주세요.</p>` : `<button class="primary wide" data-action="save-target">이 목표로 확정</button>`}
${evidence(e, weight)}${manual()}</div>`
}

function evidence(e, weight) {
  const { input: x, result: r } = e
  const sign = x.sex === 'male' ? '+ 5' : '− 161'
  const goalLine = { lose: `TDEE − 적자 ${n0(r.deficit)}kcal`, gain: 'TDEE × 1.05', maintain: 'TDEE', fitness: 'TDEE' }[x.goal]
  return `<details><summary>계산 근거</summary><div class=guide>
<b>입력</b>${x.age}세 · ${x.sex === 'male' ? '남성' : '여성'} · ${n1(x.cm)}cm · ${n1(x.kg)}kg(${esc(weight)}) · ${esc(ACTIVITY[x.activity].label)}
<b>기초대사량(추정)</b>Mifflin-St Jeor: 10 × ${n1(x.kg)} + 6.25 × ${n1(x.cm)} − 5 × ${x.age} ${sign} = ${n1(r.bmr)}kcal
<b>하루 소비량(TDEE)</b>${n1(r.bmr)} × 활동계수 ${r.pal} = ${n1(r.tdee)}kcal. 평소 운동이 들어 있어 운동 열량을 따로 더하지 않아요.
<b>목표 열량</b>${goalLine} → 10kcal 단위 반올림 ${n0(r.kcal)}kcal
<b>단백질</b>체중 × ${r.perKg}g → 열량의 10~20%, 권장섭취량 ${r.proteinRda}g 이상으로 조정 → ${r.protein}g
<b>지방·탄수화물</b>지방은 열량의 25%, 나머지는 탄수화물(${n0(r.carbPct)}%)
<b>하루 기준값</b>2025 한국인 영양소 섭취기준. 나트륨은 채울 목표가 아니라 줄일 한도예요.
<b>규칙 버전</b>${r.version} · 결과는 시작점으로 쓰는 추정치예요. 4주마다 실제 체중 변화로 다시 확인하세요.
</div></details>`
}

/** 직접 입력. 전문가에게 받은 값이나 계산값을 고친 값을 확정합니다. */
function manual(open = false) {
  const p = box('profile'), age = p.birth ? ageFrom(p.birth, S.today) : 0
  const ref = p.sex && age >= 19 ? kdri(p.sex, age) : null
  return `<details ${open ? 'open' : ''}><summary>직접 입력</summary><div class=grid>
${input('manual', 'kcal', '열량(kcal)')}${input('manual', 'protein', '단백질(g)')}${input('manual', 'fat', '지방(g)')}${input('manual', 'carb', '탄수화물(g)')}
</div>${ref ? `<small>참고: 단백질 권장섭취량 ${ref.proteinRda}g</small>` : ''}<button class="soft wide" data-action="save-manual">직접 입력한 목표로 확정</button></details>`
}

/** 정하지 않은 영양소는 빼고 보여 줍니다. */
export const macros = t => [n0(t.kcal) + 'kcal', ...[['protein', '단백질'], ['fat', '지방'], ['carb', '탄수화물']].filter(([k]) => t[k] !== undefined).map(([k, l]) => `${l} ${t[k]}g`)].join(' · ')

function saved() {
  const list = S.meta.targets || []
  if (!list.length) return ''
  const t = currentTarget(S.meta, S.today)
  if (!t) {
    // 건강 확인 결과로 쓸 수 없는 목표는 숫자를 보여 주지 않습니다.
    const { energy } = screen(30, S.meta.health)
    return energy === 'hidden' ? '' : '<div class=card><p class=sub>이전에 확정한 자동 목표는 건강 확인 결과에 따라 지금은 쓰지 않아요.</p></div>'
  }
  return `<div class=card><b>확정한 목표</b><p class=sub>${esc(t.at)}부터 · ${t.source === 'manual' ? '직접 입력' : t.source === 'coach' ? `맞춤 제안으로 바꿈(${(t.from?.kcal || 0).toLocaleString('ko-KR')} → ${t.kcal.toLocaleString('ko-KR')}kcal)` : '자동 계산(' + esc(t.version) + ')'}</p><p>${macros(t)}</p>${list.length > 1 ? `<details><summary>이전 목표 ${list.length - 1}개</summary>${list.slice(0, -1).reverse().map(o => `<p class=sub>${esc(o.at)} · ${macros(o)}</p>`).join('')}</details>` : ''}</div>`
}
