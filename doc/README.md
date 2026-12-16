# 개발 문서

Haru는 신체 정보와 목표에 맞춰 운동·식단 계획을 세우고 매일의 기록과 변화를 확인하는 웹앱입니다. 현재 배포된 앱은 26주 일지이고, 아래 설계를 기준으로 단계적으로 확장합니다.

## 문서 목록

| 문서 | 내용 | 상태 |
| --- | --- | --- |
| [requirements.md](requirements.md) | 현재와 목표 비교, 요구사항, 통계 기준, MVP, 결정할 사항 | 초안 |
| [roadmap.md](roadmap.md) | 단계, 완료 조건, 진행 상황, 위험 | 초안 |
| [architecture.md](architecture.md) | 구조, 호스팅 비교, 기술 선택, 비용, 동기화 | 현재 구조 + 설계 |
| [database.md](database.md) | ERD, 제약, 계획 이력, 기존 기록 이전 | 설계 |
| [api.md](api.md) | R2 API 초안 | 설계 |
| [ui-ux.md](ui-ux.md) | 화면 구조, 사용자 흐름, 상태 표시 | 설계 |
| [recommendation.md](recommendation.md) | 운동·식단 추천 규칙과 추천 제한 | 설계 |
| [nutrition.md](nutrition.md) | 영양 계산 공식, 기준표, 출처 | 설계 |
| [security.md](security.md) | 인증, 권한, 개인정보 | 설계 |
| [development.md](development.md) | 로컬 실행과 소스 위치 | 구현됨 |
| [deployment.md](deployment.md) | GitHub Pages 배포와 이후 API 배포 | 구현됨 + 설계 |
| [changelog.md](changelog.md) | 주요 변경 이력 | 계속 갱신 |

처음 읽는다면 `requirements.md` → `roadmap.md` → `architecture.md` 순서를 권합니다.

## 상태 표시

- `구현됨`: 현재 `main`의 코드에 있습니다.
- `설계`: 방향을 정했지만 코드가 없습니다.
- `미결정`: 선택이 필요합니다. 목록은 [요구사항의 결정 사항](requirements.md#7-결정이-필요한-사항)에 있습니다.

## 갱신 규칙

- 기능 변경과 관련 문서 변경을 같은 Pull Request에 넣습니다.
- 계산식과 추천 규칙을 바꾸면 버전, 근거, 테스트를 함께 바꿉니다.
- 데이터 구조를 바꾸면 `database.md`와 이전 방법을 갱신합니다.
- 단계가 끝나면 `roadmap.md`의 상태와 `changelog.md`를 갱신합니다.
