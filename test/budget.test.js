// 예산·반복 결제 식 (domain/budget.js). 금액은 테스트용 가상 값입니다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rangeOf, budgetId, budgetProblems, budgetStatus, overAllocated, budgetsOn, occurrences, pendingRecurring, recurTxnId, recurringTxn, recurringProblems, budgetsFromPlan } from '../web/src/domain/budget.js'
import { categories, quickTxn, txnProblems, periodTotals } from '../web/src/domain/ledger.js'
import { isItemField } from '../web/src/domain/entities.js'

const cats = categories()
const spend = (amount, cat, date, extra = {}) => ({ ...quickTxn({ amount, cat, date }), ...extra })

test('기간: 월·주·계획, 정해진 id', () => {
  assert.deepEqual(rangeOf('month', '2027-02-14'), { start: '2027-02-01', end: '2027-02-28' })
  assert.deepEqual(rangeOf('month', '2028-02-03'), { start: '2028-02-01', end: '2028-02-29' })
  assert.deepEqual(rangeOf('week', '2027-01-07'), { start: '2027-01-04', end: '2027-01-10' }, '월요일 시작')
  assert.deepEqual(rangeOf('plan', '2027-03-01', { start: '2027-01-01', end: '2027-07-01' }), { start: '2027-01-01', end: '2027-07-01' })
  assert.equal(budgetId('month', '2027-01-01', null), 'month.2027-01-01.all')
  assert.equal(budgetId('month', '2027-01-01', 'category:food.grocery'), 'month.2027-01-01.food.grocery')
  assert.equal(budgetId('custom', '2027-01-01', null), null)
  assert.ok(isItemField('budget:month.2027-01-01.all', 'amount', 100))
})

test('예산 입력 검사', () => {
  const ok = { period: 'month', start: '2027-01-01', end: '2027-01-31', amount: 0 }
  assert.deepEqual(budgetProblems(ok), [])
  for (const bad of [{ ...ok, period: 'year' }, { ...ok, end: '2026-12-31' }, { ...ok, amount: -1 }, { ...ok, amount: 1.5 }, { ...ok, end: '2028-06-01' }, { ...ok, start: '' }])
    assert.ok(budgetProblems(bad).length, JSON.stringify(bad))
})

test('예산 현황: 표 형태 사례', () => {
  const b = { start: '2027-01-01', end: '2027-01-31', amount: 1_000_000 }
  const txns = [
    spend(500000, 'category:home.rent', '2027-01-01'),           // 고정비
    spend(60000, 'category:food.grocery', '2027-01-03'),
    spend(40000, 'category:food.out', '2027-01-10'),
    spend(5000, 'category:food.out', '2027-01-11', { type: 'refund' }),
    spend(300000, 'category:in.work', '2027-01-10', { type: 'income', lines: [{ cat: 'category:in.work', amount: 300000 }] }),
    { ...quickTxn({ type: 'transfer', amount: 200000, date: '2027-01-05', account: 'account:bank', toAccount: 'account:card' }) },
    spend(70000, 'category:home.phone', '2027-01-25', { status: 'planned' }),
    spend(9000, 'category:food.out', '2027-01-12', { deleted: true }),
    spend(30000, 'category:food.out', '2027-02-01'),
  ]
  const s = budgetStatus(b, txns, cats, '2027-01-10', [{ date: '2027-01-25', amount: 70000, cat: 'category:home.phone' }])
  assert.equal(s.spent, 595000)
  assert.equal(s.fixed, 500000)
  assert.equal(s.variable, 95000)
  assert.equal(s.left, 405000)
  assert.equal(s.rate, 0.595)
  assert.equal(s.days, 31)
  assert.equal(s.elapsed, 10)
  assert.equal(s.remaining, 22, '오늘 포함 남은 날')
  assert.equal(s.perDay, Math.floor(405000 / 22))
  assert.equal(s.recordedDays, 3, '1·3·10일 (11일 환불은 오늘 뒤)')
  assert.equal(s.planned, 70000)
  assert.equal(s.forecast, Math.round(500000 + 70000 + 95000 / 10 * 31), '고정비 + 예정 + 변동비 일평균 × 일수')
  assert.equal(s.over, 0)
  // 카테고리 예산은 하위 포함
  const food = budgetStatus({ ...b, cat: 'category:food', amount: 100000 }, txns, cats, '2027-01-10')
  assert.equal(food.spent, 95000)
  assert.equal(food.fixed, 0)
  assert.equal(food.forecast, Math.round(95000 / 10 * 31))
  assert.equal(food.over, food.forecast - 100000)
  const home = budgetStatus({ ...b, cat: 'category:home', amount: 600000 }, [spend(513000, 'category:home', '2027-01-02')], cats, '2027-01-10')
  assert.equal(home.forecast, 513000, '주거·통신 대분류(옛 합계 칸)는 고정비라 일평균으로 늘리지 않음')
  // 기간 전·기간 뒤·0원 예산
  const before = budgetStatus(b, txns, cats, '2026-12-20')
  assert.deepEqual([before.elapsed, before.remaining, before.avg], [0, 31, null])
  assert.equal(before.forecast, 595000, '기간 전에는 일평균으로 늘리지 않음')
  const after = budgetStatus(b, txns, cats, '2027-02-10')
  assert.deepEqual([after.elapsed, after.remaining, after.perDay], [31, 0, null])
  const zero = budgetStatus({ ...b, amount: 0 }, txns, cats, '2027-01-10')
  assert.deepEqual([zero.rate, zero.perDay], [null, null])
  // 실제 지출은 6-2 월 합계와 같은 규칙
  assert.equal(s.spent, periodTotals(txns, d => d >= b.start && d <= b.end).expense)
})

test('카테고리 예산 합 경고, 날짜가 든 예산', () => {
  const list = [
    { start: '2027-01-01', end: '2027-01-31', amount: 500000 },
    { start: '2027-01-01', end: '2027-01-31', cat: 'category:food', amount: 300000 },
    { start: '2027-01-01', end: '2027-01-31', cat: 'category:home', amount: 300000 },
    { start: '2027-01-04', end: '2027-01-10', amount: 100000 },
    { start: '2027-02-01', end: '2027-02-28', amount: 100000, deleted: true },
  ]
  assert.deepEqual(overAllocated(list).map(x => x.sum), [600000])
  assert.equal(budgetsOn(list, '2027-01-05').length, 4)
  assert.equal(budgetsOn(list, '2027-02-05').length, 0)
})

test('반복 결제: 매월 n일, 짧은 달, 확인·건너뛰기는 한 번만', () => {
  const r = { key: 'recurring:abc', name: '통신비', amount: 55000, cat: 'category:home.phone', day: 31, start: '2027-01-15' }
  assert.deepEqual(recurringProblems(r, cats), [])
  assert.ok(recurringProblems({ ...r, day: 0 }, cats).length)
  assert.ok(recurringProblems({ ...r, cat: 'category:in.work' }, cats).length)
  assert.deepEqual(occurrences(r, '2027-01-01', '2027-04-30'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
  assert.deepEqual(occurrences({ ...r, day: 10 }, '2027-01-01', '2027-03-31'), ['2027-02-10', '2027-03-10'], '시작일 전 날짜는 빠짐')
  assert.deepEqual(occurrences({ ...r, end: '2027-02-28' }, '2027-01-01', '2027-12-31'), ['2027-01-31', '2027-02-28'])
  assert.deepEqual(occurrences({ ...r, active: false }, '2027-01-01', '2027-12-31'), [])
  assert.equal(recurTxnId(r.key, '2027-02-28'), 'recur.abc.2027-02')
  const items = { 'txn:recur.abc.2027-01': { status: 'paid' }, 'txn:recur.abc.2027-02': { status: 'skipped' } }
  const pend = pendingRecurring([r], items, '2027-01-01', '2027-03-31')
  assert.deepEqual(pend.map(p => p.date), ['2027-03-31'])
  const t = recurringTxn(pend[0])
  assert.deepEqual(txnProblems(t, cats).filter(p => !p.includes('결제 수단')), [])
  assert.equal(periodTotals([recurringTxn(pend[0], 'skipped')], () => true).expense, 0, '건너뛴 것은 지출 아님')
})

test('기존 계획 예산 가져오기', () => {
  const rows = [['1월', '456,620', '149,000', '275,000', '513,000', '1,393,620'], ['2월', '362,320', '149,000', '0', '513,000', '1,024,320']]
  const out = budgetsFromPlan(rows, ['2027-01', '2027-02'])
  assert.equal(out.length, 9, '0원 칸은 만들지 않음')
  assert.deepEqual(out[0], { id: 'month.2027-01-01.all', fields: { period: 'month', start: '2027-01-01', end: '2027-01-31', amount: 1393620, source: 'plan' } })
  assert.equal(out.find(x => x.id === 'month.2027-02-01.health.gym'), undefined)
  for (const x of out) assert.deepEqual(budgetProblems(x.fields), [])
})
