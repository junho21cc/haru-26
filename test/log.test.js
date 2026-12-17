import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dayStatus, setCount, suggestStatus, intake, portion, copyMeals, mealState } from '../web/src/domain/log.js'
import { workout, streak, exercises, diet, body, goalProgress, segments, period } from '../web/src/domain/stats.js'
import { suggest, sessions, repRange } from '../web/src/domain/progress.js'
import { addDays } from '../web/src/domain/dates.js'

const strength = { type: 'strength', title: '전신 A', items: [{ name: '체스트프레스', sets: 2, reps: '8~12회' }, { name: '데드버그', sets: 1, reps: '좌우 각 6~10회' }], cardio: null }
const rest = { type: 'rest', title: '휴식', items: [], cardio: null }
const T = '2027-03-10'

test('하루 상태: 완료·일부·하지 않음·미기록·휴식·예정', () => {
  assert.equal(dayStatus({}, rest, T, T), 'rest')
  assert.equal(dayStatus({}, strength, '2027-03-11', T), 'future')
  assert.equal(dayStatus({}, strength, T, T), 'none')
  assert.equal(dayStatus({ min: '40' }, strength, T, T), 'done', '이전 앱: 운동 시간 > 0')
  assert.equal(dayStatus({ min: '0' }, strength, T, T), 'skip', '이전 앱: 0은 결석')
  assert.equal(dayStatus({ c00: true }, strength, T, T), 'partial')
  assert.equal(dayStatus({ status: 'partial', min: '40' }, strength, T, T), 'partial', '직접 고른 상태가 먼저')
  assert.equal(dayStatus({ kg: '70' }, strength, T, T), 'none', '체중만 적은 날은 미기록')
})

test('세트 수와 마칠 때 제안', () => {
  assert.deepEqual(setCount({ c00: true, r01: '10' }, strength), { done: 2, planned: 3 })
  assert.deepEqual(setCount({ set0: true, set1: true }, strength), { done: 3, planned: 3 }, '이전 앱 종목 체크')
  assert.equal(suggestStatus({ c00: true, c01: true, c10: true }, strength), 'done')
  assert.equal(suggestStatus({ c00: true }, strength), 'partial')
  assert.equal(suggestStatus({}, strength), 'skip')
  assert.equal(suggestStatus({ cardio: '20' }, { type: 'cardio', items: [] }), 'done')
})

test('섭취 추정: 계획 끼니 ÷ 3 + 직접 넣은 음식, 빈 값은 0이 아님', () => {
  const t = intake({ meal0: 'plan', 'time12:00': true, meal2: 'changed', foods: [{ name: '라면', kcal: 500, protein: 10, sodium: 1800 }, { name: '사과', kcal: 95, protein: '' }] }, { kcal: '2,100', protein: '150' })
  assert.equal(t.kcal, 2100 * 2 / 3 + 595)
  assert.equal(t.protein, 100 + 10)
  assert.equal(t.sodium, 1800)
  assert.equal(t.missing, 1)
  assert.equal(mealState({ 'time06:30': true }, 0), 'plan')
})

test('내 음식을 섭취량으로 바꾸고, 식단을 복사한다', () => {
  assert.deepEqual(portion({ name: '닭가슴살', per: 100, unit: 'g', kcal: 165, protein: 31, carb: '', fat: 3.6, sodium: 74 }, 150),
    { name: '닭가슴살', amount: '150', unit: 'g', kcal: 247.5, protein: 46.5, carb: '', fat: 5.4, sodium: 111 })
  const from = { meal0: 'plan', 'time12:00': true, foods: [{ name: 'a', kcal: 1 }], kg: '70' }
  const c = copyMeals(from)
  assert.deepEqual(c, { meal0: 'plan', meal1: 'plan', foods: [{ name: 'a', kcal: 1 }] })
  c.foods[0].kcal = 9
  assert.equal(from.foods[0].kcal, 1, '깊은 복사')
})

// 3월 1일(월)~14일, 월·수·금 근력, 나머지 휴식
const dates = Array.from({ length: 14 }, (_, k) => addDays('2027-03-01', k))
const dayOf = d => [0, 2, 4].includes((dates.indexOf(d)) % 7) ? strength : rest
const ctx = days => ({ dates, dayOf, days, today: T })

test('출석률은 휴식일을 빼고, 미기록을 분모에 넣는다', () => {
  // 계획 운동일: 3/1, 3/3, 3/5, 3/8, 3/10(오늘)
  const days = { '2027-03-01': { min: '40' }, '2027-03-03': { c00: true }, '2027-03-05': { min: '0' } }
  const w = workout(ctx(days), ['2027-03-01', T])
  assert.equal(w.planned, 4, '오늘 미기록은 제외')
  assert.deepEqual([w.done, w.partial, w.skip, w.none], [1, 1, 1, 1])
  assert.equal(w.attendance, 0.5)
  assert.equal(w.setsPlanned, 12)
  assert.equal(w.setsDone, 1, '세트는 기록한 것만 셈. 운동 시간만 적은 날은 0세트')
})

test('연속 실천: 휴식일은 건너뛰고, 오늘 미기록은 끊지 않는다', () => {
  assert.equal(streak(ctx({ '2027-03-05': { min: '30' }, '2027-03-08': { status: 'done' } })), 2)
  assert.equal(streak(ctx({ '2027-03-05': { min: '30' } })), 0, '3/8 미기록이 끊음')
  assert.equal(streak(ctx({ '2027-03-08': { status: 'done' }, [T]: { status: 'partial' } })), 2)
})

test('종목별 최고 중량과 볼륨, 맨몸은 반복 수로', () => {
  const days = { '2027-03-01': { w00: '30', r00: '10', w01: '32.5', r01: '8', r10: '12' }, '2027-03-03': { w00: '35', r00: '6' } }
  const ex = exercises(ctx(days), [dates[0], T])
  const cp = ex.find(e => e.name === '체스트프레스'), db = ex.find(e => e.name === '데드버그')
  assert.equal(cp.best, 35)
  assert.equal(cp.volume, 300 + 260 + 210)
  assert.equal(cp.days, 2)
  assert.equal(db.volume, 0)
  assert.equal(db.bodyReps, 12)
})

test('평균 섭취는 기록을 마친 날만, 식단 실천율은 미기록 끼니를 분모에', () => {
  const days = { '2027-03-01': { meal0: 'plan', meal1: 'plan', meal2: 'plan', foodDone: true }, '2027-03-02': { meal0: 'skip', foods: [{ kcal: 300, protein: 20 }] } }
  const r = diet({ ...ctx(days), planOf: () => ({ kcal: 2100, protein: 150 }) }, ['2027-03-01', '2027-03-02'])
  assert.equal(r.finished, 1)
  assert.equal(r.kcal, 2100)
  assert.equal(r.meals, 6)
  assert.equal(r.mealsDone, 3)
  assert.equal(r.mealsNone, 2)
  assert.equal(r.adherence, 0.5)
})

test('체중 추세는 최근 7일 측정이 3회 이상일 때만', () => {
  const days = { '2027-03-01': { kg: '80' }, '2027-03-08': { kg: '79' }, '2027-03-09': { kg: '78.6' } }
  let b = body(ctx(days), [dates[0], T], 'kg')
  assert.equal(b.change, 78.6 - 80)
  assert.equal(b.trend, null)
  days['2027-03-10'] = { kg: '78.2' }
  b = body(ctx(days), [dates[0], T], 'kg')
  assert.ok(Math.abs(b.trend - (79 + 78.6 + 78.2) / 3) < 1e-9)
  assert.equal(body(ctx({ '2027-03-01': { kg: '80', fat: '25' } }), [dates[0], T], 'fatKg').last[1], 20)
  const g = goalProgress(ctx(days), 76)
  assert.ok(Math.abs(g.ratio - (80 - b.trend) / 4) < 1e-9)
  assert.equal(goalProgress(ctx({ '2027-03-01': { kg: '70' } }), 70).ratio, null, '시작과 목표가 같으면 유지 범위')
})

test('그래프는 7일 넘게 비면 선을 끊는다', () => {
  assert.deepEqual(segments([['2027-03-01', 1], ['2027-03-08', 2], ['2027-03-20', 3]]).map(s => s.length), [2, 1])
})

test('기간', () => {
  assert.deepEqual(period('week', T, dates), ['2027-03-08', T])
  assert.deepEqual(period('month', T, dates), ['2027-03-01', T])
  assert.deepEqual(period('all', T, dates), [dates[0], T])
  assert.deepEqual(period('custom', T, dates, { from: '2027-03-02', to: '2027-03-30' }), ['2027-03-02', T])
  assert.deepEqual(period('custom', T, dates, { from: '2027-03-05', to: '2027-03-02' }), [dates[0], T], '잘못된 기간은 전체')
})

// ---------- 증량 제안 ----------

const hist = (...s) => s.map(([date, sets, o = {}]) => ({ date, sets: sets.map(([kg, reps]) => ({ kg, reps })), planned: 2, reps: [8, 12], pain: false, fatigue: 2, ...o }))

test('증량 제안: 위에서부터 처음 맞는 규칙 하나', () => {
  const up = hist(['2027-03-08', [[30, 12], [30, 12]]], ['2027-03-05', [[30, 12], [30, 13]]])
  assert.equal(suggest('체스트프레스', up, T).action, 'raise')
  assert.equal(suggest('체스트프레스', up, T).to, 32.5)
  assert.equal(suggest('체스트프레스', [{ ...up[0], pain: true }, up[1]], T).rule, 1, '통증이 먼저')
  assert.equal(suggest('체스트프레스', up, '2027-03-25').rule, 2, '14일 이상')
  assert.equal(suggest('체스트프레스', up, '2027-03-25').to, 27.5)
  const tired = hist(['2027-03-08', [[30, 9], [30, 8]], { fatigue: 4 }], ['2027-03-05', [[30, 10], [30, 10]], { fatigue: 5 }])
  assert.equal(suggest('체스트프레스', tired, T).rule, 3)
  const low = hist(['2027-03-08', [[40, 6], [40, 5]]], ['2027-03-05', [[40, 7], [40, 6]]])
  assert.equal(suggest('체스트프레스', low, T).action, 'lower')
  assert.equal(suggest('체스트프레스', low, T).to, 37.5)
  assert.equal(suggest('체스트프레스', hist(['2027-03-08', [[30, 12], [30, 10]]], ['2027-03-05', [[30, 12], [30, 12]]]), T), null, '유지')
  assert.equal(suggest('체스트프레스', hist(['2027-03-08', [[30, 12]]]), T), null, '기록 2회 미만')
  assert.equal(suggest('체스트프레스', hist(['2027-03-08', [[20, 12], [20, 12]]], ['2027-03-05', [[20, 12], [20, 12]]]), T).action, 'reps', '증량 폭 10% 초과면 반복 먼저')
  assert.equal(suggest('데드버그', hist(['2027-03-08', [[0, 12], [0, 12]]], ['2027-03-05', [[0, 12], [0, 12]]]), T).action, 'reps', '맨몸')
})

test('같은 종목의 지난 기록만, 오늘 이전, 최근 순', () => {
  const days = { '2027-03-01': { w00: '30', r00: '12', fatigue: '3' }, '2027-03-03': { r10: '10' }, [T]: { w00: '35', r00: '12' }, '2027-03-08': { pain0: true } }
  const s = sessions(ctx(days), '체스트프레스')
  assert.deepEqual(s.map(x => x.date), ['2027-03-08', '2027-03-01'])
  assert.equal(s[0].pain, true)
  assert.deepEqual(s[1].sets, [{ kg: 30, reps: 12 }])
  assert.deepEqual(repRange('좌우 각 6~10회'), [6, 10])
})
