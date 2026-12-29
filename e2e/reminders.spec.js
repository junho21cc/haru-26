// 기록 알림: 켜면 정한 시각 뒤에 띠가 뜨고, 기록하면 사라지며, 화면을 안 볼 때는 기기 알림을 한 번 보냅니다.
import { test, expect } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const at = t => new Date(`2027-01-05T${t}:00+09:00`)

test('기록 알림: 켜기, 새로고침 유지, 기기 알림 한 번, 기록하면 사라짐, 닫기', async ({ page }) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  // 화면 없는 크롬은 기기 알림을 지원하지 않아(권한이 항상 denied) 보내는 부분만 대신합니다. 실제 표시는 기기에서 확인합니다.
  await page.addInitScript(() => {
    window.sentNotices = []
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' })
    ServiceWorkerRegistration.prototype.showNotification = async (title, o) => { window.sentNotices.push(o.body) }
  })
  await page.clock.setFixedTime(at('07:00'))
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

  await page.getByRole('button', { name: '내 정보', exact: true }).click()
  await page.getByLabel('아침 체중', { exact: true }).check()
  await page.getByLabel('식단 기록 마침', { exact: true }).check()
  await page.getByLabel('아침 체중 알림 시각').fill('08:00')
  const bar = page.locator('#remind')
  await expect(bar).toBeEmpty()
  await page.locator('#reminders').scrollIntoViewIfNeeded()
  await test.info().attach('settings', { body: await page.screenshot(), contentType: 'image/png' })

  // 켠 알림 두 개가 휴대폰 캘린더 파일로 나옵니다.
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '캘린더 파일 받기' }).click()])
  expect(file.suggestedFilename()).toBe('haru-reminders.ics')
  const ics = await readFile(await file.path(), 'utf8')
  expect(ics.match(/SUMMARY:.*/g).map(s => s.trim())).toEqual(['SUMMARY:하루씩 아침 체중 적기', 'SUMMARY:하루씩 식단 기록 마치기'])
  expect(ics).toContain('DTSTART;TZID=Asia/Seoul:20270105T080000')
  await page.getByText('넣는 방법과 알아 둘 점').click()
  await page.getByText('넣는 방법과 알아 둘 점').scrollIntoViewIfNeeded()
  await test.info().attach('calendar', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })

  // 정한 시각이 지난 뒤 다시 열면 뜹니다.
  await page.clock.setFixedTime(at('08:05'))
  await page.reload()
  await expect(bar).toContainText('아침 체중을 적을 시간이에요.')
  await test.info().attach('bar', { body: await page.screenshot(), contentType: 'image/png' })

  // 화면을 보고 있지 않으면 기기 알림을 한 번만 보냅니다.
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    for (let i = 0; i < 3; i++) document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(() => page.evaluate(() => window.sentNotices)).toEqual(['아침 체중을 적을 시간이에요.'])
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'))
    return new Promise(r => setTimeout(r, 300))
  })
  expect(await page.evaluate(() => window.sentNotices.length)).toBe(1)
  await page.evaluate(() => { delete document.hidden })

  // 체중을 적으면 사라집니다.
  await page.locator('input[data-k="kg"][data-owner="day"]').fill('70.2')
  await expect(bar).toBeEmpty()

  // 저녁 알림에서 기록하기를 누르면 식단 화면으로 갑니다. 닫은 알림은 다시 뜨지 않습니다.
  await page.clock.setFixedTime(at('21:10'))
  await page.reload()
  await bar.getByRole('button', { name: '기록하기' }).click()
  await expect(page.getByRole('navigation').getByRole('button', { name: '식단' })).toHaveClass(/on/)
  await expect(bar).toBeEmpty()
  await page.reload()
  await expect(page.getByRole('navigation')).toBeVisible()
  await expect(bar).toBeEmpty()
  expect(errors).toEqual([])
})
