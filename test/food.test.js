// 식품 영양 계산·단위 변환·내 음식 이전 (domain/food.js). 값은 테스트용 가상 식품입니다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toBasis, portionOf, totals, foodFromForm, searchFoods, foodsFromLegacy, unitsFor, quickEntry, unitOf } from '../web/src/domain/food.js'
import { portion, intake } from '../web/src/domain/log.js'
import { isField } from '../web/src/domain/migrate.js'
import { isItemField } from '../web/src/domain/entities.js'

const rice = { name: '즉석밥', basis: 100, basisUnit: 'g', kcal: 150, carb: 33, protein: 2.5, fat: 0.4, sodium: 5, sugar: 0, units: { 개: 210 } }
const milk = { name: '우유', basis: 200, basisUnit: 'ml', kcal: 130, protein: 6, gPerMl: 1.03 }
const juice = { name: '주스', basis: 100, basisUnit: 'ml', kcal: 45 }

test('단위 변환: 같은 단위, 무게끼리, 부피끼리, 식품별 단위', () => {
  assert.equal(toBasis(rice, 150, 'g'), 150)
  assert.equal(toBasis(rice, 0.21, 'kg'), 210)
  assert.equal(toBasis(rice, 1, '개'), 210)
  assert.equal(toBasis(milk, 1, 'L'), 1000)
  assert.equal(toBasis(milk, 250, 'mL'), 250)
  assert.equal(unitOf('ML'), 'ml')
})

test('단위 변환: 정보가 없으면 g과 mL를 같다고 보지 않는다', () => {
  assert.equal(toBasis(juice, 100, 'g'), null)
  assert.equal(toBasis(rice, 100, 'ml'), null)
  assert.equal(toBasis(rice, 1, '스쿱'), null)
  assert.ok(Math.abs(toBasis(milk, 206, 'g') - 200) < 1e-9, 'gPerMl이 있으면 206g = 200mL')
  assert.deepEqual(unitsFor(juice), ['mL', 'L'])
  assert.deepEqual(unitsFor(milk), ['mL', 'L', 'g'])
  assert.deepEqual(unitsFor(rice), ['g', 'mg', 'kg', '개'])
})

test('비례 계산: 기준 영양 × 먹은 양 ÷ 기준량, 값과 기준을 복사', () => {
  const p = portionOf(rice, 1, '개', 'food:a')
  assert.deepEqual(p, { name: '즉석밥', amount: '1', unit: '개', kcal: 315, protein: 5.3, carb: 69.3, fat: 0.8, sodium: 10.5, sugar: 0, src: 'food:a', basis: '100g' })
  assert.equal(portionOf(milk, 300, 'ml').kcal, 195)
  assert.equal(portionOf(juice, 100, 'g'), null, '바꿀 수 없으면 계산하지 않음')
  const half = portionOf({ ...rice, kcal: undefined, fiber: undefined }, 50, 'g')
  assert.equal(half.kcal, '', '기본 영양의 미입력은 빈 값')
  assert.ok(!('fiber' in half), '상세 영양의 미입력은 키 없음')
  assert.equal(half.sugar, 0, '0은 실제 0')
  assert.ok(isField('day', 'foods', [p]), '하루 기록 동기화 검사를 통과')
})

test('합계: 미입력은 더하지 않고 개수를 센다. 기존 섭취 추정과 맞음', () => {
  const list = [portionOf(rice, 210, 'g'), quickEntry(300, '떡볶이'), { name: '예전 기록', amount: '1', unit: '개', kcal: 100, protein: '', carb: '', fat: '', sodium: '' }]
  const t = totals(list)
  assert.equal(t.kcal.sum, 715)
  assert.equal(t.kcal.missing, 0)
  assert.equal(t.protein.sum, 5.3)
  assert.equal(t.protein.missing, 2)
  assert.equal(t.fiber.missing, 3, '상세 영양이 없는 음식은 모름으로')
  assert.equal(t.sugar.sum, 0)
  assert.equal(t.sugar.missing, 2)
  assert.equal(intake({ foods: list }).kcal, 715)
})

test('식품 입력 검사: 빈 칸은 미입력, 0은 0, 말이 안 되는 값은 거부', () => {
  const ok = foodFromForm({ name: ' 닭가슴살 ', basis: '100', basisUnit: 'g', kcal: '110', protein: '23', fat: '0', carb: '', units: { 팩: '120', g: '1' } })
  assert.deepEqual(ok.problems, [])
  assert.equal(ok.fields.name, '닭가슴살')
  assert.equal(ok.fields.fat, 0)
  assert.equal(ok.fields.carb, null)
  assert.deepEqual(ok.fields.units, { 팩: 120 }, '기본 단위와 같은 이름은 넣지 않음')
  const bad = [
    { name: '', basis: '100', basisUnit: 'g' },
    { name: 'a', basis: '0', basisUnit: 'g' },
    { name: 'a', basis: '100', basisUnit: '컵' },
    { name: 'a', basis: '100', basisUnit: 'g', kcal: '-1' },
    { name: 'a', basis: '10', basisUnit: 'g', kcal: '500' },
    { name: 'a', basis: '100', basisUnit: 'g', carb: '60', protein: '30', fat: '20' },
    { name: 'a', basis: '100', basisUnit: 'ml', gPerMl: '9' },
  ]
  for (const b of bad) assert.ok(foodFromForm(b).problems.length, JSON.stringify(b))
  assert.deepEqual(foodFromForm({ name: '과자', basis: '1', basisUnit: '봉지', kcal: '500' }).problems, [], '개수 단위는 열량 밀도를 검사하지 않음')
  for (const [f, v] of Object.entries(ok.fields)) if (v !== null) assert.ok(isItemField('food:x', f, v), f)
})

test('찾기: 띄어쓰기·대소문자 무시, 즐겨찾기 먼저', () => {
  const list = [{ name: '곰곰 즉석밥' }, { name: '바나나', fav: true }, { name: 'Greek 요거트', brand: '하루' }]
  assert.deepEqual(searchFoods(list, '즉석 밥').map(f => f.name), ['곰곰 즉석밥'])
  assert.deepEqual(searchFoods(list, 'greek').map(f => f.name), ['Greek 요거트'])
  assert.deepEqual(searchFoods(list, '하루').map(f => f.name), ['Greek 요거트'])
  assert.equal(searchFoods(list)[0].name, '바나나')
})

test('내 음식 이전: 같은 양을 넣으면 예전 계산과 영양 합계가 같다', () => {
  const legacy = [
    { name: '프로틴', unit: 'g', per: 30, kcal: 120, protein: 24, carb: 3, fat: 1.5, sodium: 80 },
    { name: '두유', unit: 'mL', per: 190, kcal: 95, protein: 6, carb: '', fat: 4, sodium: 110 },
    { name: '김밥', unit: '인분', per: 1, kcal: 480, protein: '', carb: '', fat: '', sodium: '' },
    { name: '사과', unit: '개', per: 1, kcal: 95, protein: 0.5, carb: 25, fat: 0.3, sodium: 2 },
  ]
  const moved = foodsFromLegacy(legacy)
  assert.deepEqual(moved.map(m => m.fields.basisUnit), ['g', 'ml', '인분', '개'])
  assert.ok(!('carb' in moved[1].fields), '빈 값은 미입력으로')
  for (const amount of [1, 45, 190, 2.5]) {
    const before = legacy.map(f => portion(f, amount)), after = moved.map(m => portionOf(m.fields, amount, legacy[m.n].unit))
    for (const k of ['kcal', 'protein', 'carb', 'fat', 'sodium']) {
      assert.deepEqual(totals(after)[k], totals(before)[k], `${amount} ${k}`)
      after.forEach((a, n) => assert.equal(a[k], before[n][k], `${legacy[n].name} ${amount} ${k}`))
    }
  }
  assert.deepEqual(foodsFromLegacy(legacy), moved, '같은 목록이면 같은 결과(두 기기에서 옮겨도 같음)')
  assert.equal(foodsFromLegacy([{ name: 'x', unit: 'g', per: '' }])[0].fields.basis, 1, '기준량이 없으면 예전처럼 1')
})
