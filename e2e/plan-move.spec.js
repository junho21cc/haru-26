// 계획 시작일 맞추기: 시작 전에 오늘로 당기고, 기록한 뒤에는 남은 계획만 미룬다.
import { test, expect } from '@playwright/test'
import { randomBytes } from 'node:crypto'

test('시작일을 오늘로 맞추면 바로 기록할 수 있고, 기록한 뒤 미루면 지난 날은 남는다', async ({ page }) => {
  const errors = [], asked = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('dialog', d => { asked.push(d.message()); d.accept() })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.clock.setFixedTime(new Date('2026-12-25T09:00:00+09:00'))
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
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

  await expect(page.getByText('지금은 2027년 1월 1일(금)에 시작해요.')).toBeVisible()
  await fits()
  await test.info().attach('move-home', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })
  await page.getByRole('button', { name: '오늘부터 시작' }).click()
  expect(asked[0]).toContain('첫 주 운동: 12/25(금)')
  await expect(page.locator('input[data-action=pick-date]')).toHaveValue('2026-12-25')
  await expect(page.locator('#plan-start')).toHaveCount(0)
  await page.locator('[data-k=kg]').fill('70.5')

  const nav = page.locator('nav')
  for (const t of ['운동', '식단', '지출', '분석', '홈']) { await nav.getByRole('button', { name: t }).click(); await fits() }
  await expect(page.locator('#total, main').first()).toContainText('12월 예산')
  await page.reload()
  await expect(page.locator('[data-k=kg]')).toHaveValue('70.5')

  // 기록이 있으니 미루면 오늘 기록은 남고 남은 계획만 옮겨집니다.
  await nav.getByRole('button', { name: '운동' }).click()
  await page.locator('[data-go="7"]').first().click()
  await page.locator('#plan-start').fill('2026-12-28')
  await page.getByRole('button', { name: '이 날로 맞추기' }).click()
  expect(asked.at(-1)).toContain('남은 계획을 2026-12-28부터')
  await expect(page.getByText('지금은 2026년 12월 28일(월)에 시작해요.')).toBeVisible()
  await page.locator('#plan-start').scrollIntoViewIfNeeded()
  await test.info().attach('move-cal', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })
  await fits()
  await nav.getByRole('button', { name: '홈' }).click()
  await expect(page.locator('[data-k=kg]')).toHaveValue('70.5')
  expect(errors).toEqual([])
})
