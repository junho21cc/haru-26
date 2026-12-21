// 레시피 화면: 목록(1인분 영양·원가, 먹기), 편집(재료·인분·조리 후 무게, 합계 미리보기, 가정과 한계)
import { S } from '../state.js'
import { esc } from './html.js'
import { unitsFor } from '../domain/food.js'
import { recipeSummary } from '../domain/recipe.js'
import { myFoods } from '../actions/food.js'
import { recipes } from '../actions/recipes.js'

const n1 = x => (Math.round(x * 10) / 10).toLocaleString('ko-KR')
const won = x => Math.round(x).toLocaleString('ko-KR') + '원'
const val = v => (v === null || v === undefined ? '' : esc(String(v)))
const nut = (v, unit) => (v === null ? '모름' : n1(v) + unit)

function perLine(s) {
  return `1인분 ${nut(s.per.kcal, 'kcal')} · 단백질 ${nut(s.per.protein, 'g')}${s.perCost !== null ? ' · ' + won(s.perCost) : ''}`
}

/** 먹은 음식 더하기 안의 레시피 칸 */
export function recipeSection() {
  const list = recipes()
  const rows = list.map(r => {
    const s = recipeSummary(r, S.items)
    return `<div class="line"><div class=row><div class=grow><b>${esc(r.name)}</b> <small>${n1(r.servings)}인분</small><br><small>${perLine(s)}</small></div><button class="soft small" data-action="rc-edit" data-key="${esc(r.key)}">고치기</button></div>
<div class=row><input class=amt id="rc-amt-${esc(r.key)}" type=number min=0 step=any inputmode=decimal value="1" aria-label="먹은 양"><select id="rc-unit-${esc(r.key)}" aria-label="단위"><option>인분</option>${r.cooked > 0 ? '<option>g</option>' : ''}</select><button class="soft small" data-action="rc-eat" data-key="${esc(r.key)}">먹기</button></div></div>`
  }).join('')
  return `<p><b>레시피</b></p><div class=recipes>${rows || '<p class=sub>재료를 묶어 두면 1인분 영양과 원가를 계산하고, 먹으면 재료별로 재고에서 빼요.</p>'}</div>
<button class="soft small" data-action="rc-edit" data-key="new">새 레시피</button>${S.recipeEdit ? editor() : ''}`
}

function editor() {
  const d = S.recipeDraft || { items: [] }, all = myFoods()
  const s = recipeSummary({ ...d, servings: Number(d.servings), cooked: Number(d.cooked) || null }, S.items)
  const lines = s.lines.map((l, n) => `<div class="line row"><span class=grow>${esc(l.name)} <small>${n1(l.amount)}${esc(l.unit)}${l.entry ? ` · ${nut(l.entry.kcal === '' ? null : l.entry.kcal, 'kcal')}${l.cost !== null ? ' · ' + won(l.cost) : ''}` : ` · ${esc(l.why)}`}</small></span><button class="soft small" data-action="rc-line-del" data-n="${n}">빼기</button></div>`).join('')
  const pick = S.items[S.recipeFood] && !S.items[S.recipeFood].deleted ? S.recipeFood : all[0]?.key
  const chosen = pick && S.items[pick]
  const add = all.length ? `<div class=grid><label class=field>재료<select id=rc-food>${all.map(f => `<option value="${esc(f.key)}" ${f.key === pick ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
<label class=field>양<input id=rc-amount type=number min=0 step=any inputmode=decimal value="${val(chosen?.basis)}"></label><label class=field>단위<select id=rc-unit>${unitsFor(chosen || {}).map(u => `<option>${esc(u)}</option>`).join('')}</select></label></div>
<button class="soft wide" data-action="rc-line-add">재료 넣기</button>` : '<p class=sub>먼저 내 식품을 저장하세요.</p>'
  const t = s.total, ok = s.lines.some(l => l.entry)
  const sum = ok ? `<table class=nutri><tr><td></td><td>전체</td><td>1인분</td></tr>
${[['kcal', '열량', 'kcal'], ['protein', '단백질', 'g'], ['carb', '탄수화물', 'g'], ['fat', '지방', 'g'], ['sodium', '나트륨', 'mg']].map(([k, label, u]) => `<tr><td>${label}</td><td>${n1(t[k].sum)}${u}${t[k].missing ? ` <small>${t[k].missing}개 모름</small>` : ''}</td><td>${nut(s.per[k], u)}</td></tr>`).join('')}
<tr><td>원가</td><td>${won(s.cost.sum)}${s.cost.unknown ? ` <small>${s.cost.unknown}개 가격 모름</small>` : ''}</td><td>${s.perCost !== null ? won(s.perCost) : '모름'}</td></tr>
<tr><td>무게</td><td>조리 전 ${n1(s.raw.g)}g${s.raw.unknown ? ` <small>${s.raw.unknown}개 g으로 못 바꿈</small>` : ''}</td><td>${s.perGrams !== null ? n1(s.perGrams) + 'g' : '모름'}</td></tr></table>` : ''
  return `<div class="card editor"><h3>${S.recipeEdit === 'new' ? '새 레시피' : '레시피 고치기'}</h3><div class=grid>
<label class=field>이름<input id=rc-name maxlength=40 value="${val(d.name)}"></label>
<label class=field>인분<input id=rc-servings type=number min=0 step=any inputmode=decimal value="${val(d.servings)}"></label>
<label class=field>조리 후 무게(g) · 선택<input id=rc-cooked type=number min=0 step=any inputmode=decimal value="${val(d.cooked)}"></label></div>
<p><b>재료</b> <small>${d.items.length}개</small></p>${lines || '<p class=sub>재료를 넣으세요.</p>'}${add}${sum}
<label class=field>만드는 법 · 선택<textarea id=rc-steps maxlength=2000 rows=3>${esc(d.steps || '')}</textarea></label>
<p class=sub>영양 총량은 재료의 합과 같다고 가정해요(기름 흡수·수분·비타민 손실은 반영하지 않음). 조리 후 무게를 재 두면 먹은 무게(g)로도 기록할 수 있고, 아니면 인분으로만 나눠요. 원가는 재료별 최근 재고 단가예요.</p>
<div class=grid><button class=primary data-action="rc-save">저장</button><button class=soft data-action="rc-close">닫기</button></div>${S.recipeEdit !== 'new' ? '<button class="soft wide" data-action="rc-remove">레시피 지우기</button>' : ''}</div>`
}
