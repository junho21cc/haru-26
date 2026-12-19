// Vercel 함수 진입점 (2026-12-19: Cloudflare 대신 Vercel 무료 요금제로 배포)
// vercel.json이 /api/v1/* 요청을 이 파일로 보냅니다. 경로는 __path 쿼리로 넘어옵니다.
// 이 폴더(api/)의 파일은 모두 함수가 되므로 서버 코드는 server/에 둡니다.
import { createApp, configFrom } from '../server/src/app.js'
import { neonDb } from '../server/src/db.js'

/** 원래 요청 주소(/api/v1/...)로 되돌립니다. 다시 쓰기 전 주소가 그대로 오면 그대로 씁니다. */
export async function originalRequest(req) {
  const url = new URL(req.url)
  const path = url.searchParams.get('__path')
  if (path === null) return req
  url.searchParams.delete('__path')
  url.pathname = '/api/v1/' + path.replace(/^\/+/, '')
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await req.arrayBuffer()
  return new Request(url, { method: req.method, headers: req.headers, body })
}

export default {
  async fetch(request) {
    const req = await originalRequest(request)
    const env = process.env
    if (!env.DATABASE_URL) return Response.json({ error: { code: 'NOT_CONFIGURED', message: '서버 설정이 아직 없어요.' } }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
    // APP_ORIGIN이 없으면 요청받은 주소(Vercel이 넘기는 x-forwarded-host)를 이 앱 주소로 봅니다. 바꾸는 요청의 Origin 검사에 씁니다.
    const host = req.headers.get('x-forwarded-host') || new URL(req.url).host
    const config = configFrom({ ...env, APP_ORIGIN: env.APP_ORIGIN || 'https://' + host })
    return createApp({ db: neonDb(env.DATABASE_URL), config })(req)
  },
}
