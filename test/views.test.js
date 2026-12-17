// 모든 날짜와 화면을 그려 오류가 없는지, 인라인 이벤트가 남지 않았는지 확인합니다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { S, select, setPlans, dates as appDates } from '../web/src/state.js'
import { planVersion, applyEdits, versionsOf } from '../web/src/domain/plan.js'
import { templateDraft } from '../web/src/ui/plan-view.js'
import * as V from '../web/src/ui/views.js'
import { fromLegacy } from '../web/src/domain/migrate.js'
import { dates, sampleLegacyRecords } from './fixtures.js'

test('182일 × 8개 화면을 오류 없이 그린다', () => {
  setPlans([])
  Object.assign(S, fromLegacy(sampleLegacyRecords(), dates), { today: '2027-03-01', start: 59, pick: '2027-03-03' })
  for (let i = 0; i < dates.length; i++) {
    for (let tab = 0; tab < 8; tab++) {
      Object.assign(S, { i, tab })
      select()
      const html = V.header() + V.nav() + V.datesBar() + V.screen() + V.footer()
      assert.doesNotMatch(html, /\son[a-z]+=/, `인라인 이벤트: ${dates[i]} 탭 ${tab}`)
      assert.doesNotMatch(html, /undefined|NaN/, `값 누락: ${dates[i]} 탭 ${tab}`)
    }
  }
})

test('새 계획이 기존 계획 뒤로 이어지면 날짜 축이 늘어나고 모든 화면을 그린다', () => {
  const today = '2027-06-01'
  setPlans([])
  const draft = { ...templateDraft('upperLower', today), weeks: 20 }
  const edit = applyEdits(versionsOf([]), [{ op: 'rest', date: '2027-06-02', scope: 'after' }], { today, records: {} })
  setPlans([...versionsOf([]), edit, planVersion([...versionsOf([]), edit], draft, today, 'manual')])
  assert.ok(appDates.length > 182)
  Object.assign(S, { days: {}, meta: {}, today, pick: today })
  for (let i = 150; i < appDates.length; i += 3) {
    for (const tab of [0, 1, 2, 3, 4, 7]) {
      Object.assign(S, { i, tab })
      select()
      const html = V.header() + V.datesBar() + V.screen() + V.footer()
      assert.doesNotMatch(html, /undefined|NaN|\son[a-z]+=/, `${appDates[i]} 탭 ${tab}`)
    }
  }
  for (const planMode of ['recommend', 'draft']) {
    Object.assign(S, { tab: 7, planMode, meta: planMode === 'draft' ? { planDraft: draft } : {} })
    assert.doesNotMatch(V.screen(), /undefined|NaN/, planMode)
  }
  setPlans([])
})

test('입력값의 HTML은 글자로 표시한다', () => {
  Object.assign(S, { days: { [dates[0]]: { memo: '"><img src=x onerror=alert(1)>' } }, meta: {}, i: 0, tab: 3 })
  select()
  assert.ok(!V.screen().includes('<img src=x'))
})
