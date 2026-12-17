import { test } from 'node:test'
import assert from 'node:assert/strict'
import { P } from '../web/src/data/plan-2027.js'
import { versionsOf, resolve, timeline, row, applyEdits, planVersion, diff, expand, checkDraft, editable, estimate, growCardio, legacyDates } from '../web/src/domain/plan.js'
import { addDays, weekday } from '../web/src/domain/dates.js'

const base = versionsOf()
const today = '2027-02-01'

test('기존 26주 계획을 그대로 첫 번째 버전으로 쓴다', () => {
  assert.deepEqual(timeline(base), legacyDates)
  for (let j = 0; j < legacyDates.length; j++) {
    const d = legacyDates[j], { day } = resolve(base, d)
    assert.deepEqual(row(day, d, j), P.days[j], d)
    assert.deepEqual(day.items.map(i => i.name), P.ex.filter(e => e[0] === d).map(e => e[1]))
  }
  assert.equal(resolve(base, '2026-12-31'), null)
})

test('바꾼 버전은 지난 날짜의 목표를 바꾸지 않는다', () => {
  const before = legacyDates.filter(d => d < today).map(d => JSON.stringify(resolve(base, d).day))
  const v2 = applyEdits(base, [{ op: 'rest', date: '2027-02-05', scope: 'after' }], { today, records: {} })
  const after = [...base, v2]
  assert.equal(v2.start, '2027-02-05')
  assert.deepEqual(legacyDates.filter(d => d < today).map(d => JSON.stringify(resolve(after, d).day)), before)
  for (const d of legacyDates.filter(d => d >= '2027-02-05' && weekday(d) === weekday('2027-02-05'))) assert.equal(resolve(after, d).day.type, 'rest', d)
  assert.equal(resolve(after, '2027-02-06').day.title, resolve(base, '2027-02-06').day.title, '다른 요일은 그대로')
})

test('지난 날짜와 운동 기록이 있는 날은 바꿀 수 없다', () => {
  assert.throws(() => applyEdits(base, [{ op: 'rest', date: '2027-01-20' }], { today, records: {} }), /locked/)
  const records = { '2027-02-05': { w00: '30' } }
  assert.throws(() => applyEdits(base, [{ op: 'rest', date: '2027-02-05' }], { today, records }), /locked/)
  assert.ok(editable('2027-02-05', today, { '2027-02-05': { kg: '70' } }), '체중만 적은 날은 바꿀 수 있음')
  const v = applyEdits(base, [{ op: 'rest', date: '2027-02-05', scope: 'after' }], { today, records })
  assert.equal(resolve([...base, v], '2027-02-05').day.type, 'strength', '이후 전체에서도 기록 있는 날은 건너뜀')
})

test('두 날짜를 바꾸면 내용이 서로 바뀌고 비교 목록에 나온다', () => {
  const a = '2027-02-05', b = '2027-02-07'
  const v = applyEdits(base, [{ op: 'swap', date: a, other: b }], { today, records: {} })
  const after = [...base, v]
  assert.equal(resolve(after, a).day.title, resolve(base, b).day.title)
  assert.equal(resolve(after, b).day.title, resolve(base, a).day.title)
  assert.deepEqual(diff(base, v).map(x => x.date), [a, b])
  const r = row(resolve(after, b).day, b, legacyDates.indexOf(b))
  assert.equal(r[0], b, '옮긴 날의 날짜는 새 날짜')
  assert.equal(r[3], P.days[legacyDates.indexOf(a)][3])
})

test('종목 교체는 반복 범위도 새 종목 값을 쓴다', () => {
  const d = '2027-02-05', v = applyEdits(base, [{ op: 'replace', date: d, index: 0, name: '의자 스쿼트' }], { today, records: {} })
  const it = resolve([...base, v], d).day.items[0]
  assert.equal(it.name, '의자 스쿼트')
  assert.equal(it.reps, '8~12회')
})

const draft = (over = {}) => ({
  name: '테스트', start: '2027-03-01', weeks: 8, level: 1, progression: true,
  pattern: [0, 1, 2, 3, 4, 5, 6].map(d => d % 2 ? { type: 'rest', title: '휴식', items: [], cardio: null }
    : { type: 'strength', title: '전신', items: [{ name: '레그프레스' }, { name: '데드버그' }], cardio: d === 6 ? { name: '평지 걷기', min: 20, max: 40 } : null }),
  ...over,
})

test('1~52주 계획을 만들고 새 계획 시작 전 날짜는 그대로 둔다', () => {
  for (const weeks of [1, 4, 26, 52]) {
    const d = draft({ weeks, start: '2027-03-01' })
    assert.deepEqual(checkDraft(d, today), [])
    const v = planVersion(base, d, today, 'manual')
    assert.equal(v.days.length, weeks * 7)
    const after = [...base, v]
    const tl = timeline(after)
    assert.equal(tl[0], legacyDates[0])
    assert.equal(tl.at(-1), addDays('2027-03-01', weeks * 7 - 1))
    assert.equal(resolve(after, '2027-02-28').day.legacy, legacyDates.indexOf('2027-02-28'))
    assert.equal(resolve(after, '2027-03-01').day.title, '전신')
  }
  assert.ok(checkDraft(draft({ weeks: 53 }), today).length)
  assert.ok(checkDraft(draft({ weeks: 0 }), today).length)
  assert.ok(checkDraft(draft({ start: '2027-01-15' }), today).length, '지난 시작일')
  assert.ok(checkDraft(draft({ start: today }), today, { [today]: { set0: true } }).length, '오늘 운동을 기록했으면 내일부터')
  assert.deepEqual(checkDraft(draft({ start: today }), today, { [today]: { kg: '70' } }), [])
  assert.ok(checkDraft(draft({ pattern: Array(7).fill({ type: 'strength', title: 'x', items: [], cardio: null }) }), today).length, '휴식일 없음')
})

test('세트는 주차표, 유산소는 주마다 10% 이내로 늘어난다', () => {
  const days = expand(draft({ weeks: 12 }))
  const sets = w => days[w * 7].items[0].sets
  assert.deepEqual([sets(0), sets(1), sets(4), sets(5), sets(11)], [1, 2, 2, 3, 3])
  const cardio = days.filter(d => d.cardio).map(d => d.cardio.min)
  for (let k = 1; k < cardio.length; k++) assert.ok(cardio[k] - cardio[k - 1] <= Math.max(1, cardio[k - 1] * 0.1) && cardio[k] <= 40)
  assert.equal(growCardio(10, 1), 11)
  assert.equal(growCardio(100, 1, 200), 110)
  assert.equal(growCardio(200, 1), 210, '주당 10분 상한')
})

test('예상 시간 계산식', () => {
  assert.equal(estimate({ type: 'rest', items: [] }), 0)
  assert.equal(estimate({ type: 'cardio', items: [], cardio: { min: 20 } }), 33)
  assert.equal(estimate({ type: 'strength', items: [{ sets: 3 }, { sets: 3 }], cardio: null }), Math.round(8 + 6 * 160 / 60 + 2 + 5))
})
