// 영수증 사진 크기 규칙. 사진은 이 기기에만 저장하므로 저장 공간을 아끼려고 줄여서 둡니다.
// 긴 변 1600px이면 영수증 글자를 읽을 수 있고, JPEG로 대개 200~400KB입니다.

export const MAX_SIDE = 1600
export const MAX_BYTES = 600 * 1024
export const MAX_INPUT_BYTES = 25 * 1024 * 1024
export const QUALITIES = [0.8, 0.7, 0.6, 0.5, 0.4]

/** 긴 변이 max를 넘지 않게 줄인 크기(늘리지는 않음) */
export function fitSize(width, height, max = MAX_SIDE) {
  if (!(width > 0 && height > 0)) return null
  const k = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) }
}

/** 고른 파일을 쓸 수 있는지. 문제 문구 또는 '' */
export function checkReceiptFile(file) {
  if (!file) return '사진을 골라 주세요.'
  if (!String(file.type || '').startsWith('image/')) return '사진 파일만 첨부할 수 있어요.'
  if (file.size > MAX_INPUT_BYTES) return '사진이 너무 커요(25MB까지).'
  return ''
}

/** 줄인 결과(바이트 수)를 차례로 보고 처음 MAX_BYTES 안에 드는 품질. 모두 넘으면 마지막 품질 */
export function pickQuality(sizes) {
  const n = sizes.findIndex(b => b <= MAX_BYTES)
  return n === -1 ? sizes.length - 1 : n
}

// ---------- 백업 파일에 넣기 ----------
// 백업에는 [{ key 거래 키, at, width, height, data JPEG의 base64 }]로 넣습니다. 사용자가 "영수증 사진까지 받기"를 눌렀을 때만 넣습니다.

/** 파일 하나에 넣는 사진 합계 한도. 브라우저가 한 번에 읽을 수 있는 크기를 넘지 않게 합니다. */
export const MAX_BACKUP_BYTES = 150 * 1024 * 1024
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024 // 줄인 사진은 대개 600KB 안. 넉넉히 받되 비정상적으로 큰 값은 거부

/** 최근에 첨부한 것부터 한도까지. list [{ key, at, size }] → { keys, left 넣지 못한 장수 } */
export function pickForBackup(list, max = MAX_BACKUP_BYTES) {
  const keys = []
  let total = 0
  for (const r of [...list].sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))) {
    if (total + r.size > max) break
    total += r.size
    keys.push(r.key)
  }
  return { keys, left: list.length - keys.length }
}

export function toBase64(bytes) {
  let s = ''
  for (let n = 0; n < bytes.length; n += 0x8000) s += String.fromCharCode(...bytes.subarray(n, n + 0x8000))
  return btoa(s)
}

/**
 * 백업 파일의 영수증을 검사합니다. 거래가 있고 실제 JPEG인 것만 받습니다. items는 백업의 엔티티 문서.
 * 결과 { list: [{ key, bytes, at, width, height }], bad 버린 장수 }
 */
export function readBackupReceipts(raw, items) {
  if (raw === undefined) return { list: [], bad: 0 }
  if (!Array.isArray(raw)) return { list: [], bad: 1 }
  const list = [], seen = new Set()
  for (const r of raw) {
    const key = r?.key
    if (typeof key !== 'string' || !key.startsWith('txn:') || seen.has(key) || !Object.hasOwn(items, key) || items[key].deleted) continue
    if (typeof r.data !== 'string' || r.data.length > MAX_RECEIPT_BYTES * 4 / 3 + 4) continue
    let bytes
    try { bytes = Uint8Array.from(atob(r.data), c => c.charCodeAt(0)) } catch { continue }
    if (!(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) continue
    seen.add(key)
    const side = v => (Number.isInteger(v) && v > 0 && v <= 10000 ? v : undefined)
    list.push({ key, bytes, at: typeof r.at === 'string' && !Number.isNaN(Date.parse(r.at)) ? r.at : undefined, width: side(r.width), height: side(r.height) })
  }
  return { list, bad: raw.length - list.length }
}
