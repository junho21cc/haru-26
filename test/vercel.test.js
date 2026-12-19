// Vercel 진입점: 다시 쓴 주소를 원래 경로로 되돌리고, 설정이 없으면 503
import { test } from 'node:test'
import assert from 'node:assert/strict'
import handler, { originalRequest } from '../api/index.js'

test('다시 쓴 주소(__path)를 원래 /api/v1 경로로 되돌림', async () => {
  const r = await originalRequest(new Request('https://haru.vercel.app/api/index?__path=sync/changes&cursor=5'))
  const u = new URL(r.url)
  assert.equal(u.pathname, '/api/v1/sync/changes')
  assert.equal(u.search, '?cursor=5')
  const post = await originalRequest(new Request('https://haru.vercel.app/api/index?__path=auth/login', { method: 'POST', headers: { Origin: 'https://haru.vercel.app' }, body: '{"a":1}' }))
  assert.equal(new URL(post.url).pathname, '/api/v1/auth/login')
  assert.equal(post.headers.get('Origin'), 'https://haru.vercel.app')
  assert.equal(await post.text(), '{"a":1}')
  const same = new Request('https://haru.vercel.app/api/v1/me')
  assert.equal(await originalRequest(same), same, '원래 경로로 오면 그대로')
})

test('DATABASE_URL이 없으면 설정 없음(503)으로 답함', async () => {
  const saved = process.env.DATABASE_URL
  delete process.env.DATABASE_URL
  const res = await handler.fetch(new Request('https://haru.vercel.app/api/index?__path=me'))
  assert.equal(res.status, 503)
  assert.equal((await res.json()).error.code, 'NOT_CONFIGURED')
  if (saved !== undefined) process.env.DATABASE_URL = saved
})
