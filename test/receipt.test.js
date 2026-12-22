import test from 'node:test'
import assert from 'node:assert/strict'
import { fitSize, checkReceiptFile, pickQuality, MAX_SIDE } from '../web/src/domain/receipt.js'

test('영수증: 긴 변을 1600px로 줄이고 작은 사진은 늘리지 않는다', () => {
  assert.deepEqual(fitSize(3000, 4000), { width: 1200, height: MAX_SIDE })
  assert.deepEqual(fitSize(4032, 3024), { width: 1600, height: 1200 })
  assert.deepEqual(fitSize(800, 600), { width: 800, height: 600 })
  assert.equal(fitSize(0, 100), null)
})

test('영수증: 사진만, 25MB까지', () => {
  assert.equal(checkReceiptFile({ type: 'image/jpeg', size: 3e6 }), '')
  assert.match(checkReceiptFile({ type: 'application/pdf', size: 1e5 }), /사진 파일만/)
  assert.match(checkReceiptFile({ type: 'image/png', size: 30e6 }), /너무 커요/)
  assert.match(checkReceiptFile(null), /골라/)
})

test('영수증: 600KB 안에 드는 가장 높은 품질을 고른다', () => {
  assert.equal(pickQuality([900e3, 700e3, 500e3]), 2)
  assert.equal(pickQuality([300e3]), 0)
  assert.equal(pickQuality([900e3, 800e3]), 1, '모두 넘으면 가장 작은 것')
})
