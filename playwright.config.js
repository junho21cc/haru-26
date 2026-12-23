// 브라우저 자동 테스트(Playwright). 개발 서버(메모리 DB)를 따로 띄워 가입부터 확인합니다. 운영 서버·DB는 쓰지 않습니다.
//   npx playwright install chromium   (처음 한 번)
//   npm run test:e2e
import { defineConfig, devices } from '@playwright/test'

const port = 8099
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'list' : 'line',
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${port}`,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `node server/dev.js ${port}`,
    url: `http://localhost:${port}/api/v1/health`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
