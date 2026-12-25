// 우분투 VM 운영 서버: web/ 정적 파일 + API, DB는 같은 VM의 PostgreSQL(2026-12-19 결정)
//   node server/node.js     (systemd의 haru.service가 실행. deploy/ubuntu/ 참고)
// 환경 변수(/etc/haru/haru.env):
//   DATABASE_URL  postgresql://haru:비밀번호@127.0.0.1:5432/haru
//   SIGNUP_CODE   회원가입 초대 코드(12자 이상)
//   APP_ORIGIN    브라우저가 여는 주소, 예: https://haru.test (바꾸는 요청의 Origin 검사)
//   APP_ORIGIN_EXTRA  함께 받을 두 번째 주소(선택). 휴대폰용 Tailscale 주소. deploy/ubuntu/phone.sh가 넣음
//   PORT, HOST    기본 3000, 127.0.0.1. 바깥에서는 Caddy(HTTPS)를 거쳐서만 들어옵니다.
//   PG_POOL_MAX   DB 연결 수(기본 10)
//   MFDS_API_KEY  공공 식품영양성분 DB 서비스 키(data.go.kr, 선택). 없으면 공공 DB 검색만 꺼짐
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createApp, configFrom } from './src/app.js'
import { pgDb } from './src/db.js'
import { nodeHandler } from './http.js'

const env = process.env
const missing = ['DATABASE_URL', 'APP_ORIGIN'].filter(k => !env[k])
if (missing.length) { console.error('환경 변수가 없어요: ' + missing.join(', ')); process.exit(1) }
if ((env.SIGNUP_CODE || '').length < 12) console.warn('SIGNUP_CODE가 없거나 12자보다 짧아 회원가입을 막아요(로그인은 됨).')

const port = +(env.PORT || 3000), host = env.HOST || '127.0.0.1'
const db = pgDb(env.DATABASE_URL, { max: +(env.PG_POOL_MAX || 10) })
const config = configFrom(env)
const server = createServer(nodeHandler({ app: createApp({ db, config: { ...config, location: 'local' } }), webDir: fileURLToPath(new URL('../web/', import.meta.url)), origin: config.origin }))
server.listen(port, host, () => console.log(`하루씩 서버 http://${host}:${port}  (주소 ${config.origin})`))

async function stop() {
  server.close()
  await db.end().catch(() => {})
  process.exit(0)
}
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
