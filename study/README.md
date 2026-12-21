# Haru 학습 관리

개발 진도와 학습 진도를 따로 관리합니다. 기능이 구현됐다는 것과 내가 이해했다는 것은 다릅니다.

| 폴더 | 내용 |
| --- | --- |
| `doc/` | 서비스 개발 문서 |
| `til/` | 날짜별 학습 기록 |
| `study/issues/` | 직접 풀 학습 문제(S01부터) |
| `study/notes/` | 학습 결과(이해한 것·부족한 것·실제로 해 본 것) |

## 학습 문제

| 번호 | 주제 | 과목 | Issue | 상태 |
| --- | --- | --- | --- | --- |
| [S01](issues/S01.md) | 웹앱 동작 원리: 페이지를 열면 무슨 일이 일어나나 | 웹 | [#48](https://github.com/junho21cc/haru-26/issues/48) | 진행 중 |
| [S02](issues/S02.md) | 로컬 우선 저장: IndexedDB와 비동기 | 웹, DB | [#49](https://github.com/junho21cc/haru-26/issues/49) | 시작 전 |
| [S03](issues/S03.md) | 데이터 검증과 마이그레이션 | 소프트웨어공학, DB | [#50](https://github.com/junho21cc/haru-26/issues/50) | 시작 전 |
| [S04](issues/S04.md) | 동기화와 충돌 처리 | 분산 시스템, DB | [#51](https://github.com/junho21cc/haru-26/issues/51) | 시작 전 |
| [S05](issues/S05.md) | HTTP 서버와 인증 | 네트워크, 보안 | [#52](https://github.com/junho21cc/haru-26/issues/52) | 시작 전 |
| [S06](issues/S06.md) | 관계형 DB와 행 단위 보안 | DB, 보안 | [#53](https://github.com/junho21cc/haru-26/issues/53) | 시작 전 |
| [S07](issues/S07.md) | 정수 금액과 배분 알고리즘 | 알고리즘 | [#54](https://github.com/junho21cc/haru-26/issues/54) | 시작 전 |
| [S08](issues/S08.md) | 이벤트 소싱과 재고 | 자료구조, 알고리즘 | [#55](https://github.com/junho21cc/haru-26/issues/55) | 시작 전 |
| [S09](issues/S09.md) | 버전 관리와 유효 기간 | 소프트웨어공학, DB | [#56](https://github.com/junho21cc/haru-26/issues/56) | 시작 전 |
| [S10](issues/S10.md) | 통계와 결측 처리 | 통계, 알고리즘 | [#57](https://github.com/junho21cc/haru-26/issues/57) | 시작 전 |
| [S11](issues/S11.md) | 제약 만족과 탐욕 알고리즘 | 알고리즘 | [#58](https://github.com/junho21cc/haru-26/issues/58) | 시작 전 |
| [S12](issues/S12.md) | 배포와 운영: 리눅스 서버 | 운영체제, 네트워크 | [#59](https://github.com/junho21cc/haru-26/issues/59) | 시작 전 |
| [S13](issues/S13.md) | 테스트와 순수 함수 | 소프트웨어공학 | [#60](https://github.com/junho21cc/haru-26/issues/60) | 시작 전 |

순서대로 진행합니다. 학습 문제마다 GitHub Issue(`[학습 S01] …`, 레이블 `study` + 과목)가 있습니다. 기능 개발 Issue와 섞지 않습니다.

## 진행 방식

1. 문제 정의 → 2. 사용자에게 필요한 이유 → 3. 서비스 구조에서의 역할 → 4. 관련 이론 → 5. 실제 소스 코드 분석 → 6. 구현 방식 비교 → 7. 직접 설계·구현 → 8. 코드 리뷰 → 9. 오류·장애 분석 → 10. 테스트 → 11. 성능·유지보수 개선 → 12. 기술 면접 질문

- 문법보다 개념과 동작 원리를 먼저 설명합니다. 코드가 나오면 변수·함수·객체·배열·연산자·점(.)·괄호의 뜻도 함께 설명합니다.
- 답을 먼저 다 알려 주지 않습니다. 직접 쓴 코드와 설명을 먼저 보고 리뷰합니다.

## 결과 기록 규칙

- `study/notes/S01.md`처럼 학습 문제마다 하나씩 씁니다([TEMPLATE.md](notes/TEMPLATE.md)).
- 이해한 것과 부족한 것, 실제로 해 본 것과 이론으로 추론한 것을 나눠 씁니다.
- 틀린 답은 왜 그렇게 이해했는지까지 적습니다. 이전 학습과 연결합니다.
- 학습 내용은 `til/`에도 반영합니다. 새 기능이 생기면 필요한 학습 문제를 제안합니다.
- **완료는 직접 과제를 하고 이해를 확인한 뒤에만** 표시합니다.

## 실습 환경

- 운영 서버와 분리된 개발 사본(개발 서버, 테스트 계정, 테스트 데이터)에서만 실습합니다.
- 실습 목적으로 운영 DB를 고치거나 초기화하지 않습니다.
- 실제 비밀번호, 개인정보, 건강정보, API 키, DB 연결 정보는 학습 문서와 GitHub에 쓰지 않습니다.
