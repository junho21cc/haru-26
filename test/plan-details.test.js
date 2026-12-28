// 종목별 무게·휴식, 종료일 직접 지정(PLN-06, PLN-11), 부위별 운동량(STA-05)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expand, checkDraft, draftLength, draftEnd, syncEnd, parseWeights, weightInput, weightsOf, applyEdits, effective, estimate, diff, planVersion, versionsOf, itemExtra } from '../web/src/domain/plan.js'
import { muscles } from '../web/src/domain/stats.js'
import { planKey } from '../web/src/domain/reco-log.js'

const rest = () => ({ type: 'rest', title: '휴식', items: [], cardio: null })
const draft = (o = {}, item = {}) => ({ name: '내 계획', start: '2027-03-01', weeks: 4, level: 1, progression: false,
  pattern: [{ type: 'strength', title: '가슴', items: [{ name: '체스트프레스', sets: 3, reps: '8~12회', ...item }], cardio: null }, ...Array(6).fill(0).map(rest)], ...o })
const today = '2027-02-20'

test('무게와 휴식은 정한 것만 계획에 들어가고, 범위를 벗어나면 확정할 수 없다', () => {
  assert.deepEqual(expand(draft({}, { kg: 40, rest: 60 }))[0].items[0], { name: '체스트프레스', reps: '8~12회', sets: 3, kg: 40, rest: 60 })
  assert.deepEqual(expand(draft())[0].items[0], { name: '체스트프레스', reps: '8~12회', sets: 3 })
  assert.deepEqual(checkDraft(draft({}, { kg: 40, rest: 60 }), today), [])
  for (const bad of [{ kg: 0 }, { kg: -5 }, { kg: 501 }, { rest: 5 }, { rest: 601 }, { rest: 60.5 }]) assert.equal(checkDraft(draft({}, bad), today).length, 1, JSON.stringify(bad))
  assert.deepEqual(itemExtra({ kg: 40, rest: 60 }), ['40kg', '휴식 60초'])
  assert.deepEqual(itemExtra({}), [])
})

test('세트별 무게: 적는 방법, 세트 수에 맞추기, 잘못된 값', () => {
  for (const t of ['20, 25, 30', '20/25/30', '20 25 30', '20,25,30,']) assert.deepEqual(parseWeights(t), { kgs: [20, 25, 30] }, t)
  assert.deepEqual([parseWeights('42.5'), parseWeights(' '), parseWeights('20, 이십')], [{ kg: 42.5 }, {}, { kg: '20, 이십' }])
  assert.deepEqual([weightInput({ kgs: [20, 25] }), weightInput({ kg: 40 }), weightInput({})], ['20, 25', '40', ''])
  const item = o => expand(draft({}, o))[0].items[0]
  assert.deepEqual(item({ kgs: [20, 25, 30] }).kgs, [20, 25, 30])
  assert.deepEqual(item({ kgs: [20, 25] }).kgs, [20, 25, 25], '모자라면 마지막 무게')
  assert.deepEqual([item({ kgs: [20, 25], sets: 1 }).kg, item({ kgs: [20, 25], sets: 1 }).kgs], [20, undefined])
  assert.deepEqual(itemExtra(item({ kgs: [20, 25, 30] })), ['20·25·30kg'])
  assert.deepEqual(checkDraft(draft({}, { kgs: [20, 25, 30] }), today), [])
  for (const bad of [{ kgs: [20, 0] }, { kgs: [20, 501] }, { kg: '20, 이십' }, { kgs: [1, 2, 3, 4] }]) assert.equal(checkDraft(draft({}, bad), today).length, 1, JSON.stringify(bad))
  assert.equal(checkDraft(draft({ progression: true }, { kgs: [20, 25, 30], sets: 1 }), today).length, 0, '주차별 세트는 최대 3')
  const grow = expand(draft({ progression: true, weeks: 7 }, { kgs: [20, 25, 30] })).filter(d => d.items.length).map(d => weightsOf(d.items[0]))
  assert.deepEqual([grow[0], grow[1], grow[6]], [[20], [20, 25], [20, 25, 30]])
})

test('세트별 무게: 세트를 줄인 날은 앞의 무게만, 종목을 바꾸면 빠지고, 계획 비교에 보인다', () => {
  const v = planVersion(versionsOf(), draft({}, { kgs: [20, 25, 30] }), today, 'manual')
  assert.deepEqual(weightsOf(effective(v.days[0], { sets0: '2' }).items[0]), [20, 25])
  assert.deepEqual(weightsOf(effective(v.days[0], { swap0: '벽 푸시업' }).items[0]), [])
  assert.equal(diff([...versionsOf(), v], planVersion([...versionsOf(), v], draft({}, { kgs: [20, 25, 35] }), today, 'manual')).length, 4)
  assert.notEqual(planKey(draft({}, { kgs: [20, 25, 30] })), planKey(draft()))
})

test('휴식 시간이 예상 시간에 들어가고, 무게만 바꿔도 바뀐 날로 보인다', () => {
  const day = r => ({ type: 'strength', title: '', items: [{ name: '체스트프레스', sets: 3, ...r }], cardio: null })
  assert.equal(estimate(day({ rest: 120 })), estimate(day({})))
  assert.equal(estimate(day({})) - estimate(day({ rest: 60 })), 3)
  const a = [...versionsOf(), planVersion(versionsOf(), draft(), today, 'manual')]
  const next = planVersion(a, draft({}, { kg: 40 }), today, 'manual')
  assert.equal(diff(a, next).length, 4)
})

test('종목을 바꾸면 무게는 빠지고 휴식은 남는다', () => {
  const v = [planVersion(versionsOf(), draft({}, { kg: 40, rest: 60 }), today, 'manual')]
  const all = applyEdits(v, [{ op: 'replaceAll', date: '2027-03-01', from: '체스트프레스', name: '벽 푸시업' }], { today, records: {} })
  const one = applyEdits(v, [{ op: 'replace', date: '2027-03-01', index: 0, name: '벽 푸시업' }], { today, records: {} })
  const eff = effective(v[0].days[0], { swap0: '벽 푸시업' })
  for (const it of [all.days[0].items[0], one.days[0].items[0], eff.items[0]]) {
    assert.equal(it.name, '벽 푸시업'); assert.equal(it.kg, undefined); assert.equal(it.rest, 60)
  }
  assert.equal(effective(v[0].days[0], { sets0: '2' }).items[0].kg, 40, '세트만 줄이면 무게는 그대로')
})

test('종료일을 정하면 그날까지 만들고, 기간과 서로 맞춘다', () => {
  const d = syncEnd({ ...draft(), end: '2027-03-10' }, 'end')
  assert.equal(d.weeks, 2)
  assert.equal(draftLength(d), 10)
  assert.equal(expand(d).length, 10)
  assert.deepEqual(checkDraft(d, today), [])
  assert.equal(draftEnd(draft()), '2027-03-28')
  const back = syncEnd({ ...d, weeks: 4 }, 'weeks')
  assert.equal(back.end, undefined); assert.equal(expand(back).length, 28)
  assert.equal(syncEnd({ ...d, start: '2027-03-08' }, 'start').weeks, 1)
  for (const end of ['2027-02-28', '2028-02-28', 'x']) assert.equal(checkDraft({ ...draft(), end }, today).length, 1, end)
  assert.equal(checkDraft({ ...draft(), end: '2028-02-27' }, today).length, 0, '364일은 됨')
  assert.equal(syncEnd({ ...draft(), end: '' }, 'end').end, undefined)
  assert.equal(draftEnd(draft({ start: '' })), '')
})

test('추천 초안 비교: 무게·휴식·종료일을 고치면 달라지고, 없으면 예전 값과 같다', () => {
  const k = planKey(draft())
  assert.equal(planKey(draft({}, { sets: 3 })), k)
  for (const x of [draft({}, { kg: 40 }), draft({}, { rest: 60 }), draft({ end: '2027-03-10' })]) assert.notEqual(planKey(x), k)
})

test('부위별 운동량: 주로 쓰는 근육마다 한 세트, 함께 쓰는 근육은 따로', () => {
  const day = { type: 'strength', title: '', cardio: null, items: [{ name: '체스트프레스', sets: 3 }, { name: '레그프레스', sets: 2 }, { name: '없는 종목', sets: 1 }] }
  const c = { dates: ['2027-03-01', '2027-03-02', '2027-03-03'], today: '2027-03-02', dayOf: () => day,
    days: { '2027-03-01': { r00: '10', c01: true, r02: '', r10: '8', c20: true }, '2027-03-02': { set0: true }, '2027-03-03': { r00: '10' } } }
  const m = muscles(c, ['2027-03-01', '2027-03-03']), of = k => m.list.find(x => x.key === k)
  assert.deepEqual([of('chest').sets, of('chest').days], [5, 2], '예전 전체 완료는 계획 세트까지만')
  assert.equal(of('triceps').sets, 0); assert.equal(of('triceps').helped, 5)
  assert.equal(of('quads').sets, 1); assert.equal(of('glutes').sets, 1)
  assert.equal(m.sets, 6); assert.equal(m.other, 1)
  assert.equal(m.list[0].key, 'chest')
  assert.equal(muscles({ ...c, days: {} }, ['2027-03-01', '2027-03-03']).sets, 0)
})
