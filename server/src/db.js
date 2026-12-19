// DB 연결. Vercel·Workers는 Neon(WebSocket Pool), 우분투 서버는 일반 PostgreSQL(pg), 테스트는 PGlite가 같은 모양을 씁니다.
//   db.tx(userId, async q => { const rows = await q(sql, params) })
// userId가 있으면 트랜잭션 안에서 API 전용 역할로 바꾸고 app.user_id를 정해 RLS가 그 사용자 행만 보이게 합니다.
// userId가 null이면 로그인·세션 확인처럼 사용자를 아직 모를 때만 씁니다.

async function prepare(run, userId) {
  if (!userId) return
  await run('SET LOCAL ROLE haru_api')
  await run("SELECT set_config('app.user_id', $1, true)", [userId])
}

/** Neon. 요청마다 Pool을 만들고 끝나면 닫습니다(Workers는 요청 사이에 연결을 들고 있을 수 없음). */
export function neonDb(connectionString) {
  return {
    async tx(userId, fn) {
      const { Pool } = await import('@neondatabase/serverless')
      const pool = new Pool({ connectionString })
      const client = await pool.connect()
      const q = async (sql, params) => (await client.query(sql, params)).rows
      try {
        await client.query('BEGIN')
        await prepare(q, userId)
        const out = await fn(q)
        await client.query('COMMIT')
        return out
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {})
        throw e
      } finally {
        client.release()
        await pool.end()
      }
    },
  }
}

/** 일반 PostgreSQL(우분투 VM의 로컬 DB). 서버가 계속 떠 있으므로 연결 풀을 한 번 만들어 다시 씁니다. */
export function pgDb(connectionString, { max = 10 } = {}) {
  let pool
  const getPool = async () => {
    if (!pool) {
      const { default: pg } = await import('pg')
      pool = new pg.Pool({ connectionString, max })
      pool.on('error', e => console.error(JSON.stringify({ db: 'pool', error: e?.code || e?.name || 'error' })))
    }
    return pool
  }
  return {
    async tx(userId, fn) {
      const client = await (await getPool()).connect()
      const q = async (sql, params) => (await client.query(sql, params)).rows
      try {
        await client.query('BEGIN')
        await prepare(q, userId)
        const out = await fn(q)
        await client.query('COMMIT')
        return out
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {})
        throw e
      } finally {
        client.release()
      }
    },
    async end() { if (pool) await pool.end() },
  }
}

/** PGlite(테스트용 실제 PostgreSQL) */
export function pgliteDb(pg) {
  return {
    tx(userId, fn) {
      return pg.transaction(async t => {
        const q = async (sql, params) => (await t.query(sql, params)).rows
        await prepare(q, userId)
        return fn(q)
      })
    },
  }
}
