import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeBarcode, looksLikeBarcode, searchFoods, foodFromForm } from '../web/src/domain/food.js'

test('바코드: GTIN 확인 숫자를 검사하고 띄어쓰기·하이픈은 뺀다', () => {
  assert.equal(normalizeBarcode('8801234567893'), '8801234567893')
  assert.equal(normalizeBarcode('880 1234-567893'), '8801234567893')
  assert.equal(normalizeBarcode('8801234567890'), null, '확인 숫자 틀림')
  assert.equal(normalizeBarcode('96385074'), '96385074', 'EAN-8')
  assert.equal(normalizeBarcode('036000291452'), '036000291452', 'UPC-A')
  assert.equal(normalizeBarcode('12345'), null, '길이')
  assert.equal(normalizeBarcode('88012345678a3'), null, '숫자 아님')
  assert.equal(normalizeBarcode(''), '')
})

test('바코드: 숫자 검색어는 같은 바코드 식품만 찾고, 이름 검색은 그대로', () => {
  const list = [{ name: '두유 190', barcode: '8801234567893' }, { name: '두유 950' }, { name: '8801 커피' }]
  assert.ok(looksLikeBarcode('8801234567893') && !looksLikeBarcode('두유') && !looksLikeBarcode('8801'))
  assert.deepEqual(searchFoods(list, '8801234567893').map(f => f.name), ['두유 190'])
  assert.deepEqual(searchFoods(list, '880 1234 567893').map(f => f.name), ['두유 190'])
  assert.deepEqual(searchFoods(list, '두유').map(f => f.name), ['두유 190', '두유 950'])
  assert.deepEqual(searchFoods(list, '8801').map(f => f.name), ['8801 커피'])
})

test('바코드: 식품 저장 칸 — 빈 칸은 지우고, 틀린 숫자는 막고, 칸이 없는 저장은 건드리지 않는다', () => {
  const base = { name: '두유', basis: '190', basisUnit: 'ml' }
  assert.equal(foodFromForm({ ...base, barcode: '8801234567893' }).fields.barcode, '8801234567893')
  assert.equal(foodFromForm({ ...base, barcode: '' }).fields.barcode, null)
  assert.match(foodFromForm({ ...base, barcode: '8801234567890' }).problems[0], /바코드/)
  assert.ok(!('barcode' in foodFromForm(base).fields))
})
