// 추천 기록: 입력 요약·엔진 버전·제안·이유·결정 저장. (recommendation.md 9절)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recommend } from '../web/src/domain/recommend.js'
import { planEntry, dietEntry, addEntry, decide, planDecision, planKey, tally, MAX_LOG } from '../web/src/domain/reco-log.js'
import { planVersion } from '../web/src/domain/plan.js'

const input = (o = {}) => ({ age: 41, health: { q1: 'no', heart: false }, goal: 'gain', level: 2, weekdays: [0, 2, 4], minutes: 60, place: 'gym', excluded: ['버피'], injuries: ['knee'], preferred: ['랫풀다운'], weeks: 8, start: '2027-03-01', env: { id: 'env-1', name: '헬스장' }, ...o })
const ok = () => { const i = input(), r = recommend(i); assert.equal(r.status, 'ok'); return { i, r } }

test('계획 추천 기록: 입력 요약·엔진·제안·이유를 남기고 나이·건강 답은 남기지 않는다', () => {
  const { i, r } = ok()
  const e = planEntry(i, r, Date.UTC(2027, 1, 20, 9, 30))
  assert.equal(e.type, 'plan')
  assert.equal(e.status, 'pending')
  assert.equal(e.engine, 'exercise-v2')
  assert.equal(e.at, '2027-02-20T09:30:00.000Z')
  assert.deepEqual(e.inputs.weekdays, [0, 2, 4])
  assert.equal(e.inputs.env, '헬스장')
  assert.equal(e.inputs.injuries, 1, '부위는 개수만')
  assert.deepEqual(e.inputs.preferred, ['랫풀다운'])
  assert.equal(e.proposal.days.length, 7)
  assert.ok(e.reasons.length)
  const text = JSON.stringify(e)
  assert.ok(!text.includes('"age"') && !text.includes('41') && !text.includes('heart') && !text.includes('knee'), text)
})

test('결정: 그대로 확정하면 accepted, 고치면 edited, 버리면 rejected. 이미 정한 기록은 바뀌지 않는다', () => {
  const { i, r } = ok()
  const e = planEntry(i, r)
  assert.equal(planDecision(e, r.draft), 'accepted')
  assert.equal(planDecision(e, { ...r.draft, name: '이름만 바꿈' }), 'accepted', '이름은 비교하지 않음')
  const edited = structuredClone(r.draft)
  edited.pattern.find(s => s.type === 'strength').items.pop()
  assert.equal(planDecision(e, edited), 'edited')
  assert.equal(planDecision(e, { ...r.draft, weeks: 4 }), 'edited')
  let log = addEntry([], e)
  log = decide(log, e.id, 'rejected', Date.UTC(2027, 1, 21))
  assert.equal(log[0].status, 'rejected')
  assert.equal(log[0].decidedAt, '2027-02-21T00:00:00.000Z')
  assert.equal(decide(log, e.id, 'accepted')[0].status, 'rejected', '다시 정하지 않음')
  assert.equal(decide(log, e.id, 'nope'), log)
  assert.equal(decide(log, 'missing', 'accepted')[0].status, 'rejected')
})

test('새 추천이 오면 같은 종류의 결정 전 기록은 replaced, 다른 종류는 그대로. 최근 기록만 남긴다', () => {
  const { i, r } = ok()
  const a = planEntry(i, r, 1), d = dietEntry(2, { status: 'ok', draft: [], totals: { kcal: 1800, protein: 110, cost: 6000 }, reasons: [], warnings: [], inputsUsed: { target: { kcal: 1800, protein: 110 }, budget: 10000, foods: 12, limits: { allergies: ['달걀'], diet: 'none' } }, engineVersion: 'diet-1' }, 2)
  let log = addEntry(addEntry([], a), d)
  log = addEntry(log, planEntry(i, r, 3))
  assert.deepEqual(log.map(e => [e.type, e.status]), [['plan', 'replaced'], ['diet', 'pending'], ['plan', 'pending']])
  assert.equal(log[1].inputs.allergies, 1, '알레르기는 개수만')
  assert.ok(!JSON.stringify(log[1]).includes('달걀'))
  assert.deepEqual(tally(log, 'plan'), { accepted: 0, edited: 0, rejected: 0, replaced: 1, pending: 1 })
  for (let k = 0; k < MAX_LOG + 5; k++) log = addEntry(log, planEntry(i, r, 10 + k))
  assert.equal(log.length, MAX_LOG)
  assert.ok(JSON.stringify(log).length < 120 * 1024, `기록 전체 ${JSON.stringify(log).length}자: 동기화 한 번에 보낼 수 있는 크기`)
})

test('확정한 계획 버전에 추천 기록 id가 남고, 같은 초안은 같은 해시', () => {
  const { i, r } = ok()
  const e = planEntry(i, r)
  assert.equal(planKey(r.draft), planKey(structuredClone(r.draft)))
  assert.equal(planVersion([], { ...r.draft, recoId: e.id }, '2027-02-20', 'recommend').reco, e.id)
  assert.equal(planVersion([], r.draft, '2027-02-20', 'manual').reco, undefined)
})
