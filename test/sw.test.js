import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'

const web = new URL('../web/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const sw = readFileSync(join(web, 'sw.js'), 'utf8')
const listed = [...sw.matchAll(/'((?:src|icons)\/[^']+)'/g)].map(m => m[1])

function files(dir) {
  return readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [relative(web, p).replaceAll('\\', '/')] })
}

test('오프라인: web/src의 모든 파일이 서비스 워커 보관 목록에 있다', () => {
  const missing = files(join(web, 'src')).filter(f => !listed.includes(f))
  assert.deepEqual(missing, [], '목록에 없는 파일')
})

test('오프라인: 보관 목록의 파일은 모두 실제로 있고 겹치지 않는다', () => {
  for (const f of listed) assert.ok(existsSync(join(web, f)), f)
  assert.equal(new Set(listed).size, listed.length)
})
