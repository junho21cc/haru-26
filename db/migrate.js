// db/*.sql을 이름 순서대로 한 번씩 적용합니다. 적용한 파일은 schema_migrations에 남깁니다.
//   DATABASE_URL=... node db/migrate.js
// 운영 DB에는 개발 브랜치에서 확인한 뒤 승인받고 적용합니다(architecture.md 8절).
import { readdirSync, readFileSync } from 'node:fs'
import { Pool } from '@neondatabase/serverless'

const url = process.env.DATABASE_URL
if (!url) { console.error('DATABASE_URL이 필요해요.'); process.exit(1) }
const pool = new Pool({ connectionString: url })
const c = await pool.connect()
try {
  await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
  const done = new Set((await c.query('SELECT name FROM schema_migrations')).rows.map(r => r.name))
  for (const name of readdirSync(new URL('.', import.meta.url)).filter(f => f.endsWith('.sql')).sort()) {
    if (done.has(name)) continue
    await c.query('BEGIN')
    await c.query(readFileSync(new URL(name, import.meta.url), 'utf8'))
    await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name])
    await c.query('COMMIT')
    console.log('적용:', name)
  }
} catch (e) {
  await c.query('ROLLBACK').catch(() => {})
  console.error('실패:', e.message)
  process.exitCode = 1
} finally {
  c.release()
  await pool.end()
}
