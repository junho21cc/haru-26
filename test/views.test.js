// 모든 날짜와 화면을 그려 오류가 없는지, 인라인 이벤트가 남지 않았는지 확인합니다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { S, select } from '../web/src/state.js'
import * as V from '../web/src/ui/views.js'
import { fromLegacy } from '../web/src/domain/migrate.js'
import { dates, sampleLegacyRecords } from './fixtures.js'

test('182일 × 6개 화면을 오류 없이 그린다', () => {
  Object.assign(S, fromLegacy(sampleLegacyRecords(), dates), { today: '2027-03-01', start: 59 })
  for (let i = 0; i < dates.length; i++) {
    for (let tab = 0; tab < 6; tab++) {
      Object.assign(S, { i, tab })
      select()
      const html = V.header() + V.nav() + V.datesBar() + V.screen() + V.footer()
      assert.doesNotMatch(html, /\son[a-z]+=/, `인라인 이벤트: ${dates[i]} 탭 ${tab}`)
      assert.doesNotMatch(html, /undefined|NaN/, `값 누락: ${dates[i]} 탭 ${tab}`)
    }
  }
})

test('입력값의 HTML은 글자로 표시한다', () => {
  Object.assign(S, { days: { [dates[0]]: { memo: '"><img src=x onerror=alert(1)>' } }, meta: {}, i: 0, tab: 3 })
  select()
  assert.ok(!V.screen().includes('<img src=x'))
})
