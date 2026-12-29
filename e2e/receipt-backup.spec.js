// 영수증 사진까지 백업하고 새 브라우저에서 복원
import { test, expect } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'

const at = d => new Date(`${d}T09:00:00+09:00`)

async function signup(page) {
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
}

test('영수증 사진까지 백업하면 다른 브라우저에서 사진까지 복원된다', async ({ page, browser }) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('dialog', d => d.accept())
  await signup(page)
  const nav = page.locator('nav'), fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

  await nav.getByRole('button', { name: '지출' }).click()
  await page.locator('[data-tx=amount]').fill('12000')
  await page.locator('[data-tx=cat]').selectOption({ index: 1 })
  await page.locator('[data-tx=store]').fill('시험마트')
  await page.locator('[data-action=tx-save]').click()
  await page.locator('input[data-receipt]').first().setInputFiles({ name: 'r.png', mimeType: 'image/png', buffer: await page.screenshot() })
  await expect(page.locator('[data-action=receipt-view]')).toHaveCount(1)

  await nav.getByRole('button', { name: '분석' }).click()
  const open = async p => { if (!(await p.locator('[data-action=backup]').last().isVisible())) await p.getByText('데이터 백업과 복원').click() }
  await open(page)
  const save = async action => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator(`[data-action=${action}]`).last().click()]); return JSON.parse(readFileSync(await d.path(), 'utf8')) }
  const plain = await save('backup')
  expect(plain.receipts, '보통 백업에는 사진이 없음').toBeUndefined()
  await open(page)
  const full = await save('backup-receipts')
  expect(full.receipts).toHaveLength(1)
  expect(Object.keys(full.items).length).toBe(Object.keys(plain.items).length)
  await page.locator('[data-action=backup-receipts]').scrollIntoViewIfNeeded()
  await fits()
  await test.info().attach('receipt-backup', { body: await page.screenshot(), contentType: 'image/png' })

  // 다른 브라우저(다른 계정): 기록과 사진이 함께 돌아옵니다.
  const other = await (await browser.newContext()).newPage(), asked = []
  other.on('pageerror', e => errors.push(e.message))
  other.on('dialog', d => { asked.push(d.message()); d.accept() })
  await signup(other)
  await other.locator('nav').getByRole('button', { name: '분석' }).click()
  await open(other)
  await other.locator('[data-action=restore]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(full)) })
  await expect(other.getByText('영수증 사진 1장을 복원했어요')).toBeVisible()
  expect(asked.join()).toContain('영수증 사진 1장')
  await other.reload()
  await other.locator('nav').getByRole('button', { name: '지출' }).click()
  await other.locator('[data-action=receipt-view]').click()
  await expect.poll(() => other.locator('img.receipt').evaluate(i => i.naturalWidth)).toBeGreaterThan(0)
  await test.info().attach('receipt-restored', { body: await other.screenshot(), contentType: 'image/png' })
  expect(errors).toEqual([])
})
