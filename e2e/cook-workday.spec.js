// 식단 추천이 직접 조리와 일하는 요일을 따른다
import { test, expect } from '@playwright/test'
import { randomBytes } from 'node:crypto'

const at = d => new Date(`${d}T09:00:00+09:00`)

test('식품에 조리 방법을 표시하면 식단 추천이 내 조리 조건을 따른다', async ({ page }) => {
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


  // 2027-01-05는 화요일. 목표가 있어야 추천하므로 내 정보부터 채웁니다.
  await page.locator('[data-go="6"]').first().click()
  await page.locator('[data-owner=life][data-k=cook]').selectOption('none')
  await page.locator('[data-owner=life][data-k=w1]').check()
  await fits()
  await page.locator('summary', { hasText: '직접 입력' }).click()
  await page.locator('[data-owner=manual][data-k=kcal]').fill('1800')
  await page.locator('[data-owner=manual][data-k=protein]').fill('110')
  await page.locator('[data-action=save-manual]').click()
  await nav.getByRole('button', { name: '식단' }).click()
  const add = async (name, kcal, protein, carb, prep) => {
    await page.getByRole('button', { name: '새 식품' }).click()
    await page.locator('#fe-name').fill(name)
    await page.locator('#fe-kcal').fill(kcal)
    await page.locator('#fe-protein').fill(protein)
    await page.locator('#fe-carb').fill(carb)
    await page.getByText('식품 정보 · 선택').click()
    await page.locator('#fe-prep').selectOption(prep)
    await fits()
    await test.info().attach('prep-' + prep, { body: await page.screenshot(), contentType: 'image/png' })
    await page.getByRole('button', { name: '저장', exact: true }).first().click()
  }
  await add('생닭', '110', '23', '0', 'cook')
  await add('참치캔', '110', '23', '0', 'ready')
  await add('즉석밥', '150', '3', '33', 'heat')
  await page.locator('[data-action=rec-run]').click()
  const card = page.locator('.card', { has: page.locator('[data-action=rec-close]') })
  await expect(card).toBeVisible()
  await card.scrollIntoViewIfNeeded()
  await test.info().attach('reco', { body: await page.screenshot(), contentType: 'image/png' })
  await expect(card).toContainText('참치캔')
  await card.getByText('추천 이유와 사용한 정보').click()
  await expect(card).toContainText('생닭(조리 필요: 오래 조리(15분 넘게))')
  await expect(card).toContainText('일하는 날이라')
  await fits()
  expect(errors).toEqual([])
})
