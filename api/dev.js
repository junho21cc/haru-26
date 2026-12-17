// 로컬 개발 서버: web/ 정적 파일 + 실제 API. DB는 PGlite(기본은 메모리, 끄면 사라짐).
//   node api/dev.js [포트]
// Google 없이 화면을 확인하도록 /api/v1/auth/dev-login?email= 로그인을 둡니다.
// 이 경로는 이 파일에만 있고 Workers(api/src/worker.js)에는 없습니다.
import { createServer } from 'node:http'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { join, extname, normalize } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { createApp } from './src/app.js'
import { pgliteDb } from './src/db.js'
import { createSession, setCookie, SESSION_COOKIE } from './src/auth.js'

const port = +(process.argv[2] || 8096)
const origin = `http://localhost:${port}`
const web = new URL('../web/', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')
const pg = new PGlite()
await pg.exec(readFileSync(new URL('../db/001_init.sql', import.meta.url), 'utf8'))
const db = pgliteDb(pg)
const config = { origin, googleClientId: 'dev', googleClientSecret: 'dev', authSecret: 'd'.repeat(40), allowedEmails: ['dev@example.com', 'other@example.com'] }
const app = createApp({ db, config })
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' }

createServer(async (req, res) => {
  const url = new URL(req.url, origin)
  if (url.pathname.startsWith('/api/')) {
    let response
    if (url.pathname === '/api/v1/auth/dev-login') {
      const email = url.searchParams.get('email') || 'dev@example.com'
      if (!config.allowedEmails.includes(email)) { res.writeHead(403); return res.end('not allowed') }
      const token = await createSession(db, { sub: 'dev:' + email, email })
      response = new Response(null, { status: 302, headers: { Location: '/?login=ok#sync', 'Set-Cookie': setCookie(SESSION_COOKIE, token, 86400) } })
    } else {
      const chunks = []
      for await (const c of req) chunks.push(c)
      response = await app(new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }))
    }
    const headers = Object.fromEntries([...response.headers].filter(([k]) => k !== 'set-cookie'))
    const cookies = response.headers.getSetCookie()
    if (cookies.length) headers['Set-Cookie'] = cookies
    res.writeHead(response.status, headers)
    return res.end(Buffer.from(await response.arrayBuffer()))
  }
  let file = normalize(join(web, decodeURIComponent(url.pathname)))
  if (!file.startsWith(normalize(web))) { res.writeHead(403); return res.end() }
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
  if (!existsSync(file)) { res.writeHead(404); return res.end('not found') }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' })
  res.end(readFileSync(file))
}).listen(port, () => console.log(`하루씩 개발 서버 ${origin}  (로그인: ${origin}/api/v1/auth/dev-login)`))
