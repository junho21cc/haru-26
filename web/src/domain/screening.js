// 건강 확인에 따른 자동 추천 범위. 근거와 목록은 doc/recommendation.md 3절에 있습니다.
// 의학적 판단이 아니라 자동 계산을 멈추는 제품 규칙입니다.

export const QUESTIONS = [
  ['pregnant', '임신 중이거나 수유 중이에요'],
  ['eatingDisorder', '섭식장애를 겪었거나 겪고 있어요'],
  ['kidney', '신장질환이 있어요'],
  ['heart', '심장질환이 있어요'],
  ['liver', '간질환이 있어요'],
  ['diabetes', '당뇨병 치료를 받고 있어요'],
  ['chestPain', '운동 중 가슴 통증, 실신, 이유 없는 호흡곤란을 겪은 적이 있어요'],
  ['restricted', '최근 수술을 받았거나 의사에게 운동 제한을 받았어요'],
]

export const MIN_AGE = 19
export const MAX_AGE = 78

/**
 * energy: 'auto' 자동 계산 | 'manual' 전문가에게 받은 값을 직접 입력 | 'hidden' 열량 목표와 감량 화면을 숨김 | 'none' 계산 안 함
 * exercise: 'auto' | 'none' | 'stop'(추천 중단, 의료진 상담 안내)
 */
export function screen(age, answers = {}) {
  const reasons = []
  let energy = 'auto', exercise = 'auto'
  if (age < MIN_AGE || age > MAX_AGE) { energy = exercise = 'none'; reasons.push('age') }
  if (answers.pregnant) { energy = exercise = 'none'; reasons.push('pregnant') }
  if (answers.eatingDisorder && energy !== 'none') { energy = 'hidden'; reasons.push('eatingDisorder') }
  for (const k of ['kidney', 'heart', 'liver', 'diabetes']) {
    if (answers[k]) {
      if (energy === 'auto') energy = 'manual'
      if (exercise === 'auto') exercise = 'none'
      reasons.push(k)
    }
  }
  if (answers.chestPain) { exercise = 'stop'; reasons.push('chestPain') }
  if (answers.restricted) { if (exercise === 'auto') exercise = 'none'; reasons.push('restricted') }
  return { energy, exercise, reasons }
}
