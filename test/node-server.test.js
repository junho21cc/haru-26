// 우분투 운영 서버(server/node.js)와 마이그레이션 스크립트를 실제 PostgreSQL 통신(pg 드라이버)으로 확인합니다.
// PGlite를 TCP로 띄워(pglite-socket) VM의 로컬 PostgreSQL 대신 씁니다.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'

const dbPort = 20000 + Math.floor(Math.random() * 10000), webPort = dbPort + 10000
const DATABASE_URL = `postgresql://postgres@127.0.0.1:${dbPort}/postgres`
const ORIGIN = `http://127.0.0.1:${webPort}`
let pg, sock, server

/** 스크립트를 실행하고 출력과 종료 코드를 돌려줍니다. */
function run(args, env) {
  return new Promise(resolve => {
    const p = spawn(process.execPath, args, { env: { ...process.env, ...env } })
    let out = ''
    p.stdout.on('data', d => (out += d)); p.stderr.on('data', d => (out += d))
    p.on('close', code => resolve({ code, out }))
  })
}

before(async () => {
  pg = await PGlite.create({ extensions: { pgcrypto } })
  sock = new PGLiteSocketServer({ db: pg, port: dbPort, host: '127.0.0.1', maxConnections: 4 }) // 기본 1개면 앞 연결이 정리되기 전 새 연결을 끊음
  await sock.start()
})
after(async () => {
  server?.kill('SIGTERM')
  await new Promise(r => setTimeout(r, 300))
  await sock.stop()
  await pg.close()
})

test('마이그레이션: 처음에는 적용하고, 다시 실행하면 건너뜀', async () => {
  const first = await run(['db/migrate.js'], { DATABASE_URL })
  assert.equal(first.code, 0, first.out)
  assert.match(first.out, /적용: 001_init\.sql/)
  assert.match(first.out, /적용: 002_items\.sql/)
  const again = await run(['db/migrate.js'], { DATABASE_URL })
  assert.equal(again.code, 0, again.out)
  assert.doesNotMatch(again.out, /적용/)
})

test('운영 서버: 화면·보안 헤더·가입·로그인·동기화가 로컬 PostgreSQL로 동작', async t => {
  server = spawn(process.execPath, ['server/node.js'], { env: { ...process.env, DATABASE_URL, APP_ORIGIN: ORIGIN, APP_ORIGIN_EXTRA: 'https://haru.example.ts.net:8443/', SIGNUP_CODE: 'vm-invite-code-1', PORT: String(webPort), PG_POOL_MAX: '1' } })
  let logs = ''
  server.stderr.on('data', d => (logs += d))
  t.after(() => { if (logs) console.log('서버 로그:', logs) })
  await new Promise((resolve, reject) => {
    server.stdout.on('data', d => String(d).includes('하루씩 서버') && resolve())
    server.on('exit', code => reject(new Error('서버가 멈춤 ' + code)))
  })
  const home = await fetch(ORIGIN + '/')
  assert.equal(home.status, 200)
  assert.match(home.headers.get('content-type'), /text\/html/)
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff')
  assert.equal((await fetch(ORIGIN + '/', { headers: { 'If-Modified-Since': home.headers.get('last-modified') } })).status, 304)
  assert.equal((await fetch(ORIGIN + '/%2e%2e/package.json')).status === 200, false, 'web/ 밖 파일은 못 받음')
  assert.equal((await fetch(ORIGIN + '/', { method: 'POST' })).status, 405)
  assert.deepEqual(await (await fetch(ORIGIN + '/api/v1/health')).json(), { ok: true, signup: true })

  const post = (path, body, headers = {}) => fetch(ORIGIN + '/api/v1' + path, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
  assert.equal((await post('/auth/login', { username: 'vm_user', password: 'x' }, { Origin: 'https://evil.test' })).status, 403)
  const signup = await post('/auth/signup', { username: 'vm_user', password: 'vm local pass 1', code: 'vm-invite-code-1', consents: { health: true, overseas: true } })
  assert.equal(signup.status, 200)
  const cookie = signup.headers.getSetCookie()[0].split(';')[0]
  assert.equal((await (await fetch(ORIGIN + '/api/v1/me', { headers: { Cookie: cookie } })).json()).username, 'vm_user')
  const pushed = await post('/sync/push', { operations: [{ operationId: '00000000-0000-4000-8000-000000000001', kind: 'day', key: '2027-01-04', baseRevision: 0, changes: { kg: '70' } }] }, { Cookie: cookie })
  assert.equal((await pushed.json()).results[0].status, 'applied')
  const login = await post('/auth/login', { username: 'vm_user', password: 'vm local pass 1' })
  assert.equal(login.status, 200)
  const phone = o => post('/auth/login', { username: 'vm_user', password: 'vm local pass 1' }, { Origin: o }).then(r => r.status)
  assert.equal(await phone('https://haru.example.ts.net:8443'), 200, '추가 주소(휴대폰)에서도 로그인')
  assert.equal(await phone('https://haru.example.ts.net'), 403, '포트까지 같아야 함')
  assert.equal(await phone('https://other.example.ts.net:8443'), 403)
  const [row] = (await pg.query("select count(*)::int n from records r join app_users u on u.id = r.user_id where u.username = 'vm_user'")).rows
  assert.equal(row.n, 1, '기록이 DB에 저장됨')
})

test('운영 서버: 필수 환경 변수가 없으면 시작하지 않음', async () => {
  const r = await run(['server/node.js'], { DATABASE_URL: '', APP_ORIGIN: '' })
  assert.equal(r.code, 1)
  assert.match(r.out, /DATABASE_URL, APP_ORIGIN/)
})
