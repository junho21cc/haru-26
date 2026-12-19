// Cloudflare Workers 진입점 (결정 D1: 화면과 API를 한 주소로)
// /api/* 만 이 코드가 처리하고, 나머지는 web/ 정적 파일을 그대로 냅니다(wrangler.toml의 assets).
import { createApp, configFrom } from './app.js'
import { neonDb } from './db.js'

export default {
  async fetch(req, env) {
    const url = new URL(req.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req)
    if (!env.DATABASE_URL) return Response.json({ error: { code: 'NOT_CONFIGURED', message: '서버 설정이 아직 없어요.' } }, { status: 503 })
    return createApp({ db: neonDb(env.DATABASE_URL), config: configFrom(env) })(req)
  },
}
