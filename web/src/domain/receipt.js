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
