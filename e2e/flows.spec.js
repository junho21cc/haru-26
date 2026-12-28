// 주요 흐름: 가입 → 기록 → 새로고침해도 남음 → 다른 기기(새 브라우저)에서 로그인하면 동기화됨 → 오프라인에서도 열림.
// 개발 서버(메모리 DB)만 쓰고, 계정과 비밀번호는 테스트마다 새로 만듭니다.
import { test, expect } from '@playwright/test'
import { randomBytes } from 'node:crypto'

// 계획(2027-01-01 시작) 안의 날짜로 시계를 고정합니다. 미래 날짜는 기록할 수 없어서입니다.
const NOW = new Date('2027-01-05T09:00:00+09:00')
const account = () => ({ id: 'e2e_' + randomBytes(4).toString('hex'), pw: 'Pw-' + randomBytes(9).toString('base64url') })

async function open(page) {
  await page.clock.setFixedTime(NOW)
  await page.goto('/')
}

async function signup(page, { id, pw }) {
  await open(page)
  await page.getByRole('button', { name: /회원가입/ }).click()
  await page.locator('#auth-id').fill(id)
  await page.locator('input[type=password]').first().fill(pw)
  await page.locator('#auth-pw2').fill(pw)
  await page.locator('#auth-code').fill('dev-invite-code')
  await page.locator('#consent-health').check()
  await page.locator('#consent-overseas').check()
  await page.getByRole('button', { name: '가입하고 시작' }).click()
  await expect(page.getByRole('navigation').getByRole('button', { name: '분석' })).toBeVisible()
}

async function login(page, { id, pw }) {
  await open(page)
  await page.locator('#auth-id').fill(id)
  await page.locator('input[type=password]').first().fill(pw)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await expect(page.getByRole('navigation').getByRole('button', { name: '분석' })).toBeVisible()
}

const weight = page => page.locator('input[data-k="kg"][data-owner="day"]')

test('가입하고 체중을 적으면 새로고침해도 남고, 다른 기기에서 로그인하면 동기화된다', async ({ page, browser }) => {
  const acc = account()
  await signup(page, acc)
  await weight(page).fill('71.4')
  await weight(page).blur()
  await expect(page.getByText('동기화됨')).toBeVisible({ timeout: 15_000 })

  await page.reload()
  await expect(weight(page)).toHaveValue('71.4')

  const other = await browser.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul' })
  const page2 = await other.newPage()
  await login(page2, acc)
  await expect(weight(page2)).toHaveValue('71.4', { timeout: 15_000 })
  await other.close()
})

test('첫 동기화가 끝나기 전에 적은 값도 서버로 간다', async ({ browser }) => {
  const acc = account()
  // 서비스 워커를 거친 요청은 붙잡을 수 없어서 이 테스트에서만 끕니다.
  const first = await browser.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block' })
  const page = await first.newPage()
  let release, held
  const gate = new Promise(r => { release = r }), started = new Promise(r => { held = r })
  // 첫 동기화 요청을 붙잡아 두고 그 사이에 체중을 적습니다.
  await page.route('**/api/v1/sync/**', async route => { held(); await gate; await route.continue() })
  await signup(page, acc)
  await started
  await weight(page).fill('68.2')
  await weight(page).blur()
  release()
  await expect(page.getByText('동기화됨')).toBeVisible({ timeout: 15_000 })

  const other = await browser.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul' })
  const page2 = await other.newPage()
  await login(page2, acc)
  await expect(weight(page2)).toHaveValue('68.2', { timeout: 15_000 })
  await first.close()
  await other.close()
})

test('한 번 연 뒤에는 오프라인에서도 열리고 기록할 수 있다', async ({ page, context }) => {
  await signup(page, account())
  // 서비스 워커가 앱 파일을 모두 보관할 때까지 기다립니다(haru- 캐시).
  const cached = () => page.evaluate(async () => {
    const keys = await caches.keys(), haru = keys.find(k => k.startsWith('haru-'))
    return { keys, files: haru ? (await (await caches.open(haru)).keys()).length : 0, controlled: !!navigator.serviceWorker.controller }
  })
  let state = await cached()
  const blocked = () => state.keys.some(k => k.startsWith('adguard'))
  for (let i = 0; i < 30 && !(state.controlled && state.files > 50) && !(i >= 8 && blocked()); i++) { await page.waitForTimeout(1000); state = await cached() }
  // AdGuard는 앱 파일을 보관한 뒤 몇 초 늦게 지우기도 해서, 잠시 뒤 상태로 판단합니다.
  await page.waitForTimeout(3000)
  state = await cached()
  // 광고 차단 프로그램(AdGuard)이 서비스 워커를 가로채는 PC에서는 보관이 되지 않아 확인할 수 없습니다. CI에는 없습니다.
  test.skip(blocked(), 'AdGuard가 서비스 워커를 가로채는 환경이라 오프라인을 확인할 수 없어요')
  expect(state.files, '앱 파일 보관').toBeGreaterThan(50)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('navigation').getByRole('button', { name: '분석' })).toBeVisible()
  await weight(page).fill('70.9')
  await weight(page).blur()
  await page.getByRole('navigation').getByRole('button', { name: '분석' }).click()
  await expect(page.getByRole('heading', { name: '나의 변화' })).toBeVisible()
  await context.setOffline(false)
})

test('틀린 비밀번호로는 로그인되지 않는다', async ({ page, browser }) => {
  const acc = account()
  await signup(page, acc)
  const other = await browser.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul' })
  const page2 = await other.newPage()
  await open(page2)
  await page2.locator('#auth-id').fill(acc.id)
  await page2.locator('input[type=password]').first().fill(acc.pw + 'x')
  await page2.getByRole('button', { name: '로그인', exact: true }).click()
  await expect(page2.getByRole('heading', { name: '로그인' })).toBeVisible()
  await expect(page2.getByRole('navigation').getByRole('button', { name: '분석' })).toHaveCount(0)
  await other.close()
})
