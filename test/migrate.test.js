import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fromLegacy, toLegacy, isLegacyBackup, isBackup, toBackup, parseBackup, LEGACY_KEY } from '../web/src/domain/migrate.js'
import { dates, sampleLegacyRecords } from './fixtures.js'

test('이전 형식의 날짜 순번을 실제 날짜로 옮긴다', () => {
  const { days, meta } = fromLegacy({ d0: { min: '30' }, d181: { kg: '70' }, plan0: 'a' }, dates)
  assert.deepEqual(days, { '2027-01-01': { min: '30' }, [dates[181]]: { kg: '70' } })
  assert.deepEqual(meta, { plan0: 'a' })
})

test('범위 밖 날짜 키는 버리지 않고 meta에 보존한다', () => {
  const { days, meta } = fromLegacy({ d999: { min: '5' } }, dates)
  assert.deepEqual(days, {})
  assert.deepEqual(meta, { 'legacy:d999': { min: '5' } })
  assert.deepEqual(toLegacy({ days, meta }, dates).records, { d999: { min: '5' } })
})

test('표본 백업의 모든 값이 이전 후 일치한다', () => {
  const records = sampleLegacyRecords()
  assert.ok(isLegacyBackup({ version: LEGACY_KEY, records }))
  const { days, meta } = parseBackup({ version: LEGACY_KEY, records }, dates)
  for (const [k, v] of Object.entries(records)) {
    const m = /^d(\d+)$/.exec(k)
    if (!m) assert.deepEqual(meta[k], v, k)
    else if (Object.keys(v).length) assert.deepEqual(days[dates[+m[1]]], v, k)
    else assert.equal(days[dates[+m[1]]], undefined, '빈 하루는 저장하지 않음')
  }
})

test('되돌리면 빈 하루를 뺀 원본과 같다', () => {
  const records = sampleLegacyRecords()
  const back = toLegacy(fromLegacy(records, dates), dates)
  delete records.d10
  assert.deepEqual(back, { version: LEGACY_KEY, records })
})

test('이전을 두 번 실행해도 중복되지 않는다', () => {
  const records = sampleLegacyRecords()
  const once = fromLegacy(records, dates)
  const twice = fromLegacy(toLegacy(once, dates).records, dates)
  assert.deepEqual(twice, once)
})

test('새 백업 형식으로 저장하고 다시 읽을 수 있다', () => {
  const data = fromLegacy(sampleLegacyRecords(), dates)
  const file = JSON.parse(JSON.stringify(toBackup(data, '2027-02-01T00:00:00.000Z')))
  assert.ok(isBackup(file))
  assert.deepEqual(parseBackup(file, dates), { ...data, plans: [], items: {} })
})

test('잘못된 백업은 거부한다', () => {
  const bad = [
    null, [], {}, { version: 'other', records: {} },
    { version: LEGACY_KEY, records: { d0: { kg: 'abc' } } },
    { version: LEGACY_KEY, records: { d0: { kg: 5 } } },
    { version: LEGACY_KEY, records: { plan0: { nested: 'x' } } },
    JSON.parse('{"version":"haru26-v1","records":{"__proto__":"x"}}'),
    { format: 'haru', schemaVersion: 2, days: { '1월 1일': {} }, meta: {} },
    { format: 'haru', schemaVersion: 3, days: {}, meta: {} },
    JSON.parse('{"format":"haru","schemaVersion":2,"days":{},"meta":{"__proto__":{"x":"1"}}}'),
  ]
  for (const x of bad) assert.throws(() => parseBackup(x, dates), JSON.stringify(x))
})

test('글자 필드와 선택 운동 생략값은 이전 규칙대로 허용한다', () => {
  assert.ok(isLegacyBackup({ version: LEGACY_KEY, records: { d0: { pain: '무릎', memo: '메모', extra: '-1', min: '1,000'.replace(',', '') } } }))
})

test('내 정보·목표가 든 백업을 복원한다 (2단계 버그 수정)', () => {
  const meta = { profile: { kg: '78', sex: 'male' }, health: { heart: true }, targets: [{ at: '2026-12-16', source: 'auto', kcal: 2240, protein: 112, input: { sex: 'male', kg: 78 } }] }
  const plans = [{ v: 2, at: '2027-02-01', start: '2027-02-05', source: 'edit', name: 'x', days: [{ type: 'rest', title: '휴식', items: [], cardio: null }] }]
  const back = parseBackup(JSON.parse(JSON.stringify(toBackup({ days: {}, meta, plans }))), dates)
  assert.deepEqual(back.meta, meta)
  assert.deepEqual(back.plans, plans)
})

test('백업의 묶음 값에도 위험한 키를 거부한다', () => {
  const bad = JSON.parse('{"format":"haru","schemaVersion":2,"days":{},"meta":{"profile":{"__proto__":{"x":"1"}}}}')
  assert.throws(() => parseBackup(bad, dates))
  const badPlan = { format: 'haru', schemaVersion: 2, days: {}, meta: {}, plans: [{ v: 'x', start: 'no', source: 1 }] }
  assert.throws(() => parseBackup(badPlan, dates))
})

test('식사 음식 목록이 든 하루 기록을 복원한다', () => {
  const days = { '2027-03-01': { kg: '70', foods: [{ name: '사과', amount: '1', unit: '개', kcal: 95, protein: '' }], foodDone: true } }
  assert.deepEqual(parseBackup(JSON.parse(JSON.stringify(toBackup({ days, meta: {} }))), dates).days, days)
  assert.throws(() => parseBackup({ format: 'haru', schemaVersion: 2, days: { '2027-03-01': { kg: ['x'] } }, meta: {} }, dates), '음식 외 목록은 거부')
})
