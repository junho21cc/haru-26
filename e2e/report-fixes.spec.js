// 켠 끼니가 홈에도 보이고, 남은 식비 기준이 지출을 따라가며, 다른 기구로 할 때 자세를 알려 준다
import { test, expect } from '@playwright/test'
import { randomBytes } from 'node:crypto'

const at = d => new Date(`${d}T09:00:00+09:00`)

test('추가 끼니는 홈에 보이고, 식단 추천의 하루 식비는 남은 식비를 따른다', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('dialog', d => d.accept())
  await page.setViewportSize({ width: 375, height: 812 })
  await page.clock.setFixedTime(at('2027-01-22'))
  await page.goto('/')
  await page.getByRole('button', { name: /회원가입/ }).click()
  await page.locator('#auth-id').fill('e2e_' + randomBytes(4).toString('hex'))
  const pw = 'Pw-' + randomBytes(9).toString('base64url')
  await page.locator('#auth-pw').fill(pw)
  await page.locator('#auth-pw2').fill(pw)
  await page.locator('#auth-code').fill('dev-invite-code')
  await page.locator('#consent-health').check()
  await page.locator('#consent-overseas').check()
  await page.getByRole('button', { name: '가입하고 시작' }).click()
  const nav = page.locator('nav'), fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)


  await nav.getByRole('button', { name: '식단' }).click()
  await page.getByRole('button', { name: '끼니 설정' }).click()
  await page.locator('[data-slot-toggle=post]').check()
  await page.locator('[data-action=slot][data-id=post][data-v=skip]').click()
  await nav.getByRole('button', { name: '홈' }).click()
  await expect(page.locator('.tag', { hasText: '운동 후 안 먹음' })).toBeVisible()
  await page.locator('.tag', { hasText: '운동 후 안 먹음' }).scrollIntoViewIfNeeded()
  await fits()
  await test.info().attach('home-slots', { body: await page.screenshot(), contentType: 'image/png' })

  await page.locator('[data-go="6"]').first().click()
  await page.locator('[data-owner=life][data-k=foodBudget]').fill('300000')
  await page.locator('[data-owner=life][data-k=foodBudgetMode]').selectOption('left')
  await fits()
  await nav.getByRole('button', { name: '식단' }).click()
  const basis = page.getByText('하루 식비 기준')
  await expect(basis).toContainText('30,000원 = (월 식비 300,000원 − 이번 달 쓴 식비 0원) ÷ 남은 10일')
  await basis.scrollIntoViewIfNeeded()
  await fits()
  await test.info().attach('budget-basis', { body: await page.screenshot(), contentType: 'image/png' })
  expect(errors).toEqual([])
})
