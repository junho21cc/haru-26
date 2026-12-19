// 마이그레이션·관리 스크립트용 DB 연결. Neon 주소면 Neon 드라이버, 그 밖(우분투 로컬 PostgreSQL 등)은 pg를 씁니다.
// 둘 다 같은 Pool 모양(query, connect, end)입니다.
export async function openPool(connectionString) {
  if (/\.neon\.tech[:/]/.test(connectionString)) {
    const { Pool } = await import('@neondatabase/serverless')
    return new Pool({ connectionString })
  }
  const { default: pg } = await import('pg')
  return new pg.Pool({ connectionString, max: 1 })
}
