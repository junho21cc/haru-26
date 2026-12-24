// 로컬 개발 서버: web/ 정적 파일 + 실제 API. DB는 PGlite(기본은 메모리, 끄면 사라짐).
//   node server/dev.js [포트]
// 초대 코드는 dev-invite-code(실제 배포에서는 비밀 값 SIGNUP_CODE).
import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { createApp } from './src/app.js'
import { LIMITS } from './src/auth.js'
import { pgliteDb } from './src/db.js'
import { nodeHandler } from './http.js'

const port = +(process.argv[2] || 8096)
const origin = `http://localhost:${port}`
const pg = new PGlite({ extensions: { pgcrypto } })
// db/*.sql을 이름 순서대로 모두 적용합니다(db/migrate.js와 같은 순서).
const dbDir = new URL('../db/', import.meta.url)
for (const name of readdirSync(dbDir).filter(f => f.endsWith('.sql')).sort()) await pg.exec(readFileSync(new URL(name, dbDir), 'utf8'))
// 브라우저 테스트는 한 주소에서 여러 번 가입하므로 이 개발 서버에서만 주소별 제한을 늘립니다. 운영 서버(server/node.js)는 이 값을 읽지 않습니다.
if (process.env.HARU_E2E === '1') LIMITS.ip = { ...LIMITS.ip, max: 500 }
const config = { origin, signupCode: 'dev-invite-code', location: 'local' }
const app = createApp({ db: pgliteDb(pg), config })
createServer(nodeHandler({ app, webDir: fileURLToPath(new URL('../web/', import.meta.url)), origin, cache: 'no-store' }))
  .listen(port, () => console.log(`하루씩 개발 서버 ${origin}  (초대 코드: ${config.signupCode})`))
