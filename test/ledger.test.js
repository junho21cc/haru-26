// 가계부 규칙 (domain/ledger.js). 금액·기록은 테스트용 가상 값입니다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allocate, txnProblems, periodTotals, byParent, balances, categories, accounts, catLabel, quickTxn, legacyTxns, pendingLegacy, legacyTotals, txnFromDraft, allocateDraft, emptyDraft, draftOf, lineGap } from '../web/src/domain/ledger.js'
import { isItemField } from '../web/src/domain/entities.js'

const all = () => true
const cats = categories(), accs = accounts()

test('할인·배송비 배분: 정상가 비례, 반올림 차액은 가장 큰 줄에', () => {
  assert.deepEqual(allocate([30000, 25000], 5000), { amounts: [27273, 22727], total: 50000 })
  const r = allocate([1000, 1000, 1000], 100, 0)
  assert.equal(r.amounts.reduce((s, x) => s + x, 0), 2900)
  assert.deepEqual(allocate([10000, 5000], 0, 3000), { amounts: [12000, 6000], total: 18000 })
  assert.deepEqual(allocate([0, 0], 0, 0), { amounts: [0, 0], total: 0 })
})

test('분할 합계: 품목 합이 결제액과 다르면 저장하지 않는다', () => {
  const t = { type: 'expense', date: '2027-01-05', total: 50000, account: 'account:card', lines: [{ cat: 'category:food.grocery', amount: 32000 }, { cat: 'category:living.goods', amount: 18000 }] }
  assert.deepEqual(txnProblems(t, cats, accs), [])
  const bad = { ...t, lines: [{ cat: 'category:food.grocery', amount: 32000 }, { cat: 'category:living.goods', amount: 17000 }] }
  assert.equal(lineGap(bad), 1000)
  assert.match(txnProblems(bad, cats, accs)[0], /1,000원 달라요/)
})

test('거래 검사: 금액·종류·카테고리 흐름·이체 계좌', () => {
  const base = quickTxn({ amount: 12000, cat: 'category:food.out', date: '2027-01-05', account: 'account:cash' })
  assert.deepEqual(txnProblems(base, cats, accs), [])
  for (const bad of [{ ...base, total: 0, lines: [{ cat: 'category:food.out', amount: 0 }] }, { ...base, total: 10.5 }, { ...base, type: 'gift' }, { ...base, date: '2027-1-5' },
    { ...base, type: 'income' }, { ...base, lines: [{ cat: 'category:nope', amount: 12000 }] }, { ...base, account: 'account:nope' }, { ...base, lines: [] }])
    assert.ok(txnProblems(bad, cats, accs).length, JSON.stringify(bad))
  const tr = quickTxn({ type: 'transfer', amount: 300000, date: '2027-01-05', account: 'account:bank', toAccount: 'account:card' })
  assert.deepEqual(txnProblems(tr, cats, accs), [])
  assert.ok(txnProblems({ ...tr, toAccount: 'account:bank' }, cats, accs).length, '같은 계좌')
  assert.ok(txnProblems({ ...tr, toAccount: null }, cats, accs).length)
  for (const [f, v] of Object.entries(base)) assert.ok(isItemField('txn:x', f, v), f)
})

test('기간 합계: 이체·예정 거래는 빠지고, 환불은 원 카테고리에서 뺀다', () => {
  const list = [
    quickTxn({ amount: 50000, cat: 'category:food.grocery', date: '2027-01-05', account: 'account:card' }),
    quickTxn({ type: 'refund', amount: 8000, cat: 'category:food.grocery', date: '2027-01-06', account: 'account:card' }),
    quickTxn({ type: 'transfer', amount: 500000, date: '2027-01-10', account: 'account:bank', toAccount: 'account:card' }),
    quickTxn({ type: 'income', amount: 2000000, cat: 'category:in.work', date: '2027-01-25', account: 'account:bank' }),
    { ...quickTxn({ amount: 550000, cat: 'category:home.rent', date: '2027-01-28', account: 'account:bank' }), status: 'planned' },
    { ...quickTxn({ amount: 9000, cat: 'category:food.out', date: '2027-01-07', account: 'account:cash' }), deleted: true },
    quickTxn({ amount: 70000, cat: 'category:home.phone', date: '2027-02-01', account: 'account:card' }),
  ]
  const jan = periodTotals(list, d => d.startsWith('2027-01'))
  assert.equal(jan.expense, 42000)
  assert.equal(jan.income, 2000000)
  assert.deepEqual(jan.byCat, { 'category:food.grocery': 42000, 'category:in.work': 2000000 })
  assert.deepEqual(byParent({ 'category:food.grocery': 42000, 'category:food.out': 1000, 'category:etc': 5 }, cats), { 'category:food': 43000, 'category:etc': 5 })
  const bal = balances(list, accounts({ 'account:bank': { opening: 1000000 } }))
  assert.equal(bal['account:bank'], 1000000 - 500000 + 2000000)
  assert.equal(bal['account:card'], -50000 + 8000 + 500000 - 70000)
  assert.equal(bal['account:cash'], 0, '지운 거래는 빠짐')
})

test('카테고리·계좌: 기본값 위에 사용자 문서를 덧씌운다', () => {
  const items = { 'category:food.out': { name: '배달', at: 'x' }, 'category:etc': { hidden: true }, 'category:abc': { name: '반려동물', parent: 'category:living', sort: 5 }, 'category:def': { name: 'x', deleted: true }, 'account:abc': { name: '체크카드', kind: 'card' } }
  const c = categories(items)
  assert.equal(catLabel(c, 'category:food.out'), '식비 · 배달')
  assert.equal(c.find(x => x.key === 'category:etc').hidden, true)
  assert.equal(catLabel(c, 'category:abc'), '생활 · 반려동물')
  assert.ok(!c.some(x => x.key === 'category:def'))
  assert.equal(catLabel(c, 'category:zzz'), '미분류')
  assert.equal(accounts(items).at(-1).name, '체크카드')
})

test('입력 초안: 빠른 입력, 품목 나누기와 배분, 고치기로 되돌리기', () => {
  const d = { ...emptyDraft('2027-01-05'), amount: '12,000', cat: 'category:food.out' }
  assert.deepEqual(txnFromDraft(d).lines, [{ cat: 'category:food.out', amount: 12000 }])
  const s = allocateDraft({ ...emptyDraft('2027-01-05'), split: true, cat: 'category:food.grocery', discount: '5000', lines: [{ name: '닭가슴살', cat: 'category:food.grocery', list: '30000', amount: '' }, { name: '세제', cat: 'category:living.goods', list: '25000', amount: '' }] })
  const t = txnFromDraft(s)
  assert.equal(t.total, 50000)
  assert.deepEqual(t.lines.map(l => [l.name, l.amount, l.list]), [['닭가슴살', 27273, 30000], ['세제', 22727, 25000]])
  assert.equal(t.discount, 5000)
  assert.deepEqual(txnProblems(t, cats, accs), [])
  assert.deepEqual(txnFromDraft(draftOf(t)), t, '저장한 거래를 고치기로 열어도 같은 값')
  const noTotal = txnFromDraft({ ...s, amount: '' })
  assert.equal(noTotal.total, 50000, '결제액을 비우면 품목 합')
})

test('옛 하루 합계 이전: 합계 일치, 정해진 id, 이중 계산 없음', () => {
  const days = {
    '2027-01-03': { cost0: '45,000', cost1: '32000', memo: '마트', kg: '70' },
    '2027-01-04': { cost3: '513000', support: '300000', used: '120000' },
    '2027-01-05': { cost4: '1500.4', cost2: '' },
    '2027-02-01': { cost0: '10000' },
  }
  const moved = legacyTxns(days)
  assert.deepEqual(moved.map(x => x.id), ['legacy.2027-01-03.0', 'legacy.2027-01-03.1', 'legacy.2027-01-04.3', 'legacy.2027-01-04.support', 'legacy.2027-01-04.used', 'legacy.2027-01-05.4', 'legacy.2027-02-01.0'])
  for (const x of moved) assert.deepEqual(txnProblems(x.fields, cats, accs).filter(p => !p.includes('결제 수단')), [], x.id)
  const oldJan = 45000 + 32000 + 513000 + 1500
  const inJan = d => d.startsWith('2027-01')
  assert.equal(periodTotals(moved.map(x => x.fields), inJan).expense, oldJan, '옮긴 뒤 1월 지출 = 옛 칸의 합')
  assert.equal(legacyTotals(days, {}, inJan).expense, oldJan, '옮기기 전에도 같은 합계')
  const items = Object.fromEntries(moved.slice(0, 3).map(x => ['txn:' + x.id, x.fields]))
  items['txn:legacy.2027-01-03.0'] = { ...items['txn:legacy.2027-01-03.0'], deleted: true }
  assert.equal(pendingLegacy(days, items).length, 4, '옮긴 것(지운 것 포함)은 다시 옮기지 않음')
  const after = periodTotals(Object.values(items), inJan).expense + legacyTotals(days, items, inJan).expense
  assert.equal(after, oldJan - 45000, '절반만 옮겨도 이중 계산 없음(지운 거래만 빠짐)')
  const bal = balances(moved.map(x => x.fields), accs)
  assert.equal(bal['account:support'], 300000 - 120000, '지원금 잔액 = 받은 돈 − 사용')
  assert.deepEqual(legacyTxns(days), moved, '같은 기록이면 같은 결과')
})
