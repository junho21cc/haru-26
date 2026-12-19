// 비밀번호를 잊었을 때 관리자가 재설정합니다. 그 계정의 모든 세션과 시도 횟수를 지웁니다.
//   DATABASE_URL=... node db/reset-password.js 아이디
// 새 비밀번호는 실행 중에 묻습니다(명령 기록에 남지 않게). 앱에서 로그인한 뒤 내 정보 → 비밀번호 변경으로 다시 바꾸게 합니다.
import { createInterface } from 'node:readline/promises'
import { Pool } from '@neondatabase/serverless'
import { normalizeName, passwordProblem } from '../server/src/auth.js'

const url = process.env.DATABASE_URL, username = normalizeName(process.argv[2])
if (!url || !username) { console.error('사용법: DATABASE_URL=... node db/reset-password.js 아이디'); process.exit(1) }
const rl = createInterface({ input: process.stdin, output: process.stdout })
const password = await rl.question('새 비밀번호(10자 이상): ')
rl.close()
const problem = passwordProblem(password, username)
if (problem) { console.error(problem); process.exit(1) }

const pool = new Pool({ connectionString: url })
try {
  const { rows } = await pool.query("UPDATE app_users SET password_hash = crypt($2, gen_salt('bf', 10)) WHERE username = $1 RETURNING id", [username, password])
  if (!rows.length) { console.error('없는 아이디예요.'); process.exitCode = 1 }
  else {
    await pool.query('DELETE FROM sessions WHERE user_id = $1', [rows[0].id])
    await pool.query('DELETE FROM auth_throttle WHERE key = $1', ['login:' + username])
    console.log('재설정했어요. 모든 기기에서 로그아웃됐어요.')
  }
} finally {
  await pool.end()
}
