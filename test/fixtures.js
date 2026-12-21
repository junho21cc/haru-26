// 테스트용 가상 기록. 실제 사용자 기록이 아닙니다.
import { P } from '../web/src/data/plan-2027.js'

export const dates = P.days.map(r => r[0])

/** 이전 앱(haru26-v1)이 저장하던 모든 종류의 필드를 182일에 걸쳐 채운 기록 */
export function sampleLegacyRecords() {
  const records = {}
  P.days.forEach((r, i) => {
    if (i % 3 === 2) return // 기록 없는 날
    const day = { min: String(30 + (i % 20)), kg: (78 - i * 0.02).toFixed(1), sleep: '7.5', fatigue: String(1 + (i % 5)), pain: i % 11 ? '' : '왼쪽 무릎 = 약간', warm: true, cool: i % 2 === 0, 'time06:00': true, s1: true, s2: false, cost0: '12500', memo: '장보기 <마트>' }
    const ex = P.ex.filter(e => e[0] === r[0])
    ex.forEach((e, j) => { day['set' + j] = true; day['w' + j + '0'] = '30'; day['r' + j + '0'] = String(8 + (i % 5)) })
    if (i % 7 === 0) day.extra = '-1'
    records['d' + i] = day
  })
  records.d10 = {} // 빈 하루
  Object.assign(records, { 'buy0-1': true, 'buy3-5': false, plan0: '다음 달엔 걷기 늘리기', lastBackup: '2027-01-20' })
  return records
}

/** db/*.sql을 이름 순서대로 적용합니다(db/migrate.js와 같은 순서). */
export async function applySchema(pg) {
  const { readdirSync, readFileSync } = await import('node:fs')
  const dir = new URL('../db/', import.meta.url)
  for (const name of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await pg.exec(readFileSync(new URL(name, dir), 'utf8'))
}
