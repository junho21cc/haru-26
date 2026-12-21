// 동작(actions/)이 함께 쓰는 앱 기능. main.js가 시작할 때 채웁니다.
// 동작 모듈은 main.js를 import하지 않고 이것만 씁니다(순환 import를 막고, 테스트에서 가짜로 바꿀 수 있게).
export const ctx = {
  store: null,            // storage/store.js openStore() 결과
  setMeta: () => {},      // (키, 값) meta에 저장하고 동기화
  trackSync: () => {},    // (kind, key, field, value) 보낼 작업에 더함
  render: () => {},       // 화면 전체 다시 그리기
  toast: () => {},        // 짧은 알림
}

export const bind = deps => Object.assign(ctx, deps)
