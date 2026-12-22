// Node 서버 공통: /api/는 createApp으로, 나머지는 web/ 정적 파일로 보냅니다.
// 개발 서버(dev.js)와 우분투 운영 서버(node.js)가 함께 씁니다.
import { readFile, stat } from 'node:fs/promises'
import { join, extname, normalize, sep } from 'node:path'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' }
/** 모든 응답에 붙는 보안 헤더(web/_headers, vercel.json과 같음) */
export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
}
const MAX_BODY = 1024 * 1024

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > MAX_BODY) return null
    chunks.push(c)
  }
  return Buffer.concat(chunks)
}

/**
 * Node http 요청 처리 함수를 만듭니다.
 * @param {{ app: (req: Request) => Promise<Response>, webDir: string, origin: string, cache?: string }} o
 *   origin: Request를 만들 때 쓰는 이 앱 주소. cache: 정적 파일의 Cache-Control
 */
export function nodeHandler({ app, webDir, origin, cache = 'no-cache' }) {
  const root = normalize(webDir.endsWith(sep) ? webDir : webDir + sep)
  return async (req, res) => {
    try {
      const url = new URL(req.url, origin)
      if (url.pathname.startsWith('/api/')) {
        const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await readBody(req)
        if (body === null) { res.writeHead(413, SECURITY_HEADERS); return res.end() }
        const response = await app(new Request(url, { method: req.method, headers: req.headers, body }))
        const headers = { ...SECURITY_HEADERS, ...Object.fromEntries([...response.headers].filter(([k]) => k !== 'set-cookie')) }
        const cookies = response.headers.getSetCookie()
        if (cookies.length) headers['Set-Cookie'] = cookies
        res.writeHead(response.status, headers)
        return res.end(Buffer.from(await response.arrayBuffer()))
      }
      if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, SECURITY_HEADERS); return res.end() }
      let file = normalize(join(root, decodeURIComponent(url.pathname)))
      if (!file.startsWith(root) && file + sep !== root) { res.writeHead(403, SECURITY_HEADERS); return res.end() }
      let info = await stat(file).catch(() => null)
      if (info?.isDirectory()) { file = join(file, 'index.html'); info = await stat(file).catch(() => null) }
      if (!info?.isFile()) { res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('not found') }
      const modified = new Date(Math.floor(info.mtimeMs / 1000) * 1000)
      const headers = { ...SECURITY_HEADERS, 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': cache, 'Last-Modified': modified.toUTCString() }
      const since = Date.parse(req.headers['if-modified-since'] || '')
      if (since && since >= modified.getTime()) { res.writeHead(304, headers); return res.end() }
      res.writeHead(200, headers)
      res.end(req.method === 'HEAD' ? undefined : await readFile(file))
    } catch (e) {
      console.error(JSON.stringify({ http: 'error', error: e?.code || e?.name || 'error' }))
      if (!res.headersSent) res.writeHead(500, SECURITY_HEADERS)
      res.end()
    }
  }
}
