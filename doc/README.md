# 개발 문서

Haru(하루)는 신체 정보, 목표, 운동 환경, 식습관, 예산과 생활 환경을 바탕으로 운동·식단 계획을 세우고, 실천과 지출을 기록하고, 통계로 계획을 고쳐 가는 개인 건강·생활 관리 웹앱입니다. 내 PC의 우분투 VM에서 운영하며(`https://haru.test`), 2026-12-21 통합 지시서를 기준으로 6단계(식품·지출·재고·예산)를 설계했습니다.

## 문서 목록

| 문서 | 내용 | 상태 |
| --- | --- | --- |
| **현황과 계획** | | |
| [analysis.md](analysis.md) | 2026-12-21 현황 분석: 기능별 상태, 검증 범위, 기술 부채 | 분석 |
| [requirements.md](requirements.md) | 요구사항(2027 통합 요구사항 포함), 통계 기준, MVP, 결정할 사항 D1~D14 | 초안 |
| [roadmap.md](roadmap.md) | 단계, 6-0~6-10 세부 단계, 완료 조건, 위험 | 초안 |
| **구조** | | |
| [architecture.md](architecture.md) | 구조, 호스팅, 동기화, 2027 목표 구조와 저장 결정 D6 | 구현됨 + 설계 |
| [database.md](database.md) | 논리 ERD(운동 환경·식품·지출·재고 포함), 제약, 계획 이력, 저장 형식 | 구현됨 + 설계 |
| [migration.md](migration.md) | 기존 데이터 보존과 이전 전략 | 설계 |
| [api.md](api.md) | 구현된 API, 6단계 추가 경로 | 구현됨 + 설계 |
| [ui-ux.md](ui-ux.md) | 화면 구조, 사용자 흐름, 2027 화면 구성 | 구현됨 + 설계 |
| **기능** | | |
| [exercise.md](exercise.md) | 운동 종목, 환경 프로필, 대체 운동·계획 변경 | 구현됨 + 설계 |
| [equipment.md](equipment.md) | 운동기구 분류·정보·카탈로그 | 구현됨 + 설계 |
| [recommendation.md](recommendation.md) | 운동·식단·예산·재고 추천 규칙과 추천 제한 | 구현됨 + 설계 |
| [nutrition.md](nutrition.md) | 영양 목표 공식, 기준표, 출처 | 구현됨 |
| [food-database.md](food-database.md) | 식품·영양성분·단위 변환·공공 식품 DB | 구현됨 일부 + 설계 |
| [meal-plan.md](meal-plan.md) | 식단 계획과 실제, 레시피 | 구현됨 일부 + 설계 |
| [inventory.md](inventory.md) | 식재료 재고, 섭취 연동, 원가 | 설계 |
| [expense.md](expense.md) | 거래·분할·이체·카테고리 | 설계 |
| [budget.md](budget.md) | 예산과 계산식 | 설계 |
| [analytics.md](analytics.md) | 통계 지표와 집계 기준 | 구현됨 일부 + 설계 |
| [benchmarking.md](benchmarking.md) | 참고 서비스 분석, 출처와 라이선스 | 조사 |
| **개발과 운영** | | |
| [development.md](development.md) | 로컬 실행과 소스 위치 | 구현됨 |
| [testing.md](testing.md) | 테스트 전략과 6단계 테스트 목록 | 구현됨 + 설계 |
| [deployment.md](deployment.md) | GitHub Pages, 우분투 VM 설치, 보류된 배포 | 구현됨 |
| [operations.md](operations.md) | 서버 점검 목록, 장애 대응, 백업 복원 | 설계 |
| [security.md](security.md) | 인증, 권한, 개인정보 | 구현됨 + 설계 |
| [changelog.md](changelog.md) | 주요 변경 이력 | 계속 갱신 |

학습 기록과 학습 로드맵은 [til/](../til/README.md)에 있습니다.

처음 읽는다면 `analysis.md` → `roadmap.md` → `architecture.md` 9절 순서를 권합니다.

## 상태 표시

- `구현됨`: 현재 `main`의 코드에 있습니다.
- `설계`: 방향을 정했지만 코드가 없습니다.
- `미결정`: 선택이 필요합니다. 목록은 [요구사항의 결정 사항](requirements.md#7-결정이-필요한-사항)에 있습니다.

## 갱신 규칙

- 기능 변경과 관련 문서 변경을 같은 Pull Request에 넣습니다.
- 계산식과 추천 규칙을 바꾸면 버전, 근거, 테스트를 함께 바꿉니다.
- 데이터 구조를 바꾸면 `database.md`와 이전 방법을 갱신합니다.
- 단계가 끝나면 `roadmap.md`의 상태와 `changelog.md`를 갱신합니다.
