// 먹은 음식을 뺄 재고 묶음 고르기와 빼는 순서
import { test, expect } from '@playwright/test'
import { randomBytes } from 'node:crypto'

const at = d => new Date(`${d}T09:00:00+09:00`)

test('먹은 음식을 어느 묶음에서 뺄지 고르면 재고가 따라 바뀐다', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('dialog', d => d.accept())
  await page.setViewportSize({ width: 375, height: 812 })
  await page.clock.setFixedTime(at('2027-01-05'))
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
  await page.getByRole('button', { name: '새 식품' }).click()
  await page.locator('#fe-name').fill('두유')
  await page.locator('#fe-kcal').fill('60')
  await page.getByRole('button', { name: '저장', exact: true }).first().click()
  const add = async (bought, expires) => {
    if (!(await page.locator('#inv-qty').isVisible())) await page.getByText('산 식재료 넣기').click()
    await page.locator('#inv-food').selectOption({ label: '두유' })
    await page.locator('#inv-qty').fill('500')
    await page.locator('#inv-unit').selectOption('g')
    await page.locator('#inv-bought').fill(bought)
    await page.locator('#inv-expires').fill(expires)
    await page.locator('[data-action=inv-add]').click()
  }
  await add('2027-01-02', '2027-01-30')
  await add('2027-01-04', '2027-01-10')
  const older = page.locator('.inv', { hasText: '01-02 구매' }).locator('summary'), newer = page.locator('.inv', { hasText: '01-04 구매' }).locator('summary')
  await page.locator('#food-q').fill('두유')
  await page.locator('#food-results').getByRole('button', { name: '넣기', exact: true }).first().click()
  await expect(newer).toContainText('400g')
  await expect(older).toContainText('500g')
  const pick = page.locator('[data-action=food-pick-stock]')
  await pick.selectOption({ label: '1/2 구매 · 500g · ~1/30' })
  await expect(older).toContainText('400g')
  await expect(newer).toContainText('500g')
  await pick.scrollIntoViewIfNeeded()
  await fits()
  await test.info().attach('pick', { body: await page.screenshot(), contentType: 'image/png' })
  await pick.selectOption('')
  await expect(newer).toContainText('400g')
  await expect(older).toContainText('500g')

  // 순서를 바꾸면 이미 뺀 기록은 그대로, 새 기록부터 먼저 산 것에서 뺍니다.
  await page.locator('[data-action=stock-order]').selectOption('fifo')
  await expect(newer).toContainText('400g')
  await page.locator('#food-results').getByRole('button', { name: '넣기', exact: true }).first().click()
  await expect(older).toContainText('400g')
  await page.locator('[data-action=stock-order]').scrollIntoViewIfNeeded()
  await fits()
  await test.info().attach('order', { body: await page.screenshot(), contentType: 'image/png' })
  expect(errors).toEqual([])
})
