import test from 'node:test'
import assert from 'node:assert/strict'
import { fitSize, checkReceiptFile, pickQuality, MAX_SIDE, pickForBackup, toBase64, readBackupReceipts } from '../web/src/domain/receipt.js'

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

test('영수증 백업: 최근 것부터 한도까지 넣고 빠진 장수를 알린다', () => {
  const list = [{ key: 'a', at: '2027-01-01', size: 4 }, { key: 'b', at: '2027-01-03', size: 4 }, { key: 'c', at: '2027-01-02', size: 4 }]
  assert.deepEqual(pickForBackup(list, 8), { keys: ['b', 'c'], left: 1 })
  assert.deepEqual(pickForBackup(list), { keys: ['b', 'c', 'a'], left: 0 })
})

test('영수증 백업: 바이트가 그대로 돌아오고, 거래가 없거나 JPEG가 아니면 버린다', () => {
  const jpeg = Uint8Array.from({ length: 70000 }, (_, n) => [0xff, 0xd8, 0xff][n] ?? n % 256)
  const items = { 'txn:a': { total: 1 }, 'txn:gone': { deleted: true }, 'food:a': {} }
  const ok = { key: 'txn:a', at: '2027-01-01T00:00:00.000Z', width: 10, height: 20, data: toBase64(jpeg) }
  const r = readBackupReceipts([ok], items)
  assert.equal(r.bad, 0)
  assert.deepEqual(r.list, [{ key: 'txn:a', bytes: jpeg, at: ok.at, width: 10, height: 20 }])
  const bad = [ok, ok, null, { ...ok, key: 'txn:none' }, { ...ok, key: 'txn:gone' }, { ...ok, key: 'food:a' }, { ...ok, key: '__proto__' }]
  assert.deepEqual([readBackupReceipts(bad, items).list.length, readBackupReceipts(bad, items).bad], [1, 6])
  for (const data of ['<svg/>', btoa('<svg onload=x>'), '', 5]) assert.equal(readBackupReceipts([{ ...ok, data }], items).bad, 1)
  const loose = readBackupReceipts([{ ...ok, at: 'x', width: -1 }], items).list[0]
  assert.deepEqual([loose.at, loose.width, loose.height], [undefined, undefined, 20])
  assert.deepEqual(readBackupReceipts(undefined, items), { list: [], bad: 0 }, '사진 없는 백업')
  assert.equal(readBackupReceipts({}, items).bad, 1)
})
