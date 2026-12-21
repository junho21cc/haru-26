// 한국어 조사. 마지막 글자의 받침으로 고릅니다. 한글이 아니면 '이(가)'처럼 둘 다 적습니다.
const PAIRS = { 이: ['이', '가'], 을: ['을', '를'], 은: ['은', '는'], 과: ['과', '와'], 으로: ['으로', '로'] }

export function josa(word, kind) {
  const w = String(word), [a, b] = PAIRS[kind]
  const c = w.charCodeAt(w.length - 1) - 0xac00
  if (!(c >= 0 && c <= 11171)) return w + a + '(' + b + ')'
  const jong = c % 28
  if (kind === '으로') return w + (jong && jong !== 8 ? a : b)
  return w + (jong ? a : b)
}
