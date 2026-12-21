# 참고 서비스 분석

조사일 2026-12-21. 공식 문서와 공개 소스 코드를 읽고 **설계 아이디어만** 정리했습니다. 코드·화면 디자인은 복사하지 않습니다. "미확인"은 검색 요약이나 2차 자료에만 근거한 내용입니다.

## 요약: 하루씩에 가져올 것

| 아이디어 | 출처 | 하루씩 적용 |
| --- | --- | --- |
| 구매 건별 재고(배치) + 모든 변동을 음수·양수 로그로 | Grocy | [inventory.md](inventory.md) 배치·변동 모델 |
| 소비 순서: 개봉 → 유통기한 → 먼저 산 것 | Grocy | 기본 차감 순서 |
| 한 번의 조작으로 여러 배치를 건드리면 같은 묶음 ID | Grocy `transaction_id` | 섭취 ID 기반 결정적 변동 ID |
| 공통 단위 환산과 제품별 환산 분리 | Grocy | [food-database.md](food-database.md#4-단위-변환) |
| 최소 재고 미달 → 장보기 자동 추가, 식단표 부족분 일괄 추가 | Grocy | 6-7 장보기 |
| 기한 임박 재고를 쓰는 레시피 우선 | Grocy "Due Score" | 6-8 재고 기반 추천 점수 |
| 금액은 최소 화폐 단위 정수 | Actual | 원 단위 정수 |
| 분할 거래: 부모 + 자식, 합계 일치 | Actual | [expense.md](expense.md#거래-분할) |
| 계좌 간 이체는 수입·지출에서 제외 | Actual | 이체 종류 |
| 소프트 삭제(tombstone), 셀 단위 변경 동기화 | Actual | 이미 필드 단위 동기화. 엔티티 삭제는 tombstone |
| 예정 거래와 실제 거래 매칭, 자동 추가/승인 선택 | Actual schedules | 반복 결제는 예정 → 사용자 확인 |
| 0과 "정보 없음" 구분, 데이터 충분도 표시 | Cronometer(미확인) | 미입력 영양소 수 표시 |
| 열량만 빠르게 입력 | MyFitnessPal Quick Add(미확인) | 열량 빠른 입력 |
| 카테고리별 월 예산, 반복·할부 | 편한가계부 | 예산·반복 결제. 할부는 R3 |

## 1. Grocy (오픈소스, MIT)

- 저장소: [grocy/grocy](https://github.com/grocy/grocy), 문서: [grocy/grocy-docs](https://github.com/grocy/grocy-docs). 라이선스 MIT(GitHub 라이선스 정보로 확인).
- **재고**: 구매마다 `stock` 행(수량, 유통기한, 구매일, 가격, 위치, 개봉 여부). 별도 `stock_log`에 모든 거래를 부호 있는 수량으로 기록(유형, 폐기 여부, 레시피, 묶음 ID, 당시 가격). [StockService.php](https://github.com/grocy/grocy/blob/master/services/StockService.php)
- **소비 순서**: 기본 위치 → 개봉 → 유통기한 → 구매일. 소비량이 배치보다 크면 다음 배치로 넘어가고 배치마다 로그 행. 재고보다 많이 소비하면 오류. [migrations/0200.sql](https://github.com/grocy/grocy/blob/master/migrations/0200.sql)
- **개봉**: 일부 개봉 시 배치를 나누고 "개봉 후 N일"로 기한 재계산(원래 기한보다 늦추지 않음).
- **되돌리기**: 로그에 취소 표시, 같은 묶음은 함께 취소, 같은 배치에 이후 거래가 있으면 거부.
- **단위**: 제품마다 구매·재고 단위와 환산, 공통 환산과 제품별 환산 구분. [tutorials/food.md](https://github.com/grocy/grocy-docs/blob/master/tutorials/food.md)
- **레시피**: 재료·인분, 재고 충족 여부, 부족분 장보기, 레시피 단위 소비. [tutorials/cooking.md](https://github.com/grocy/grocy-docs/blob/master/tutorials/cooking.md)
- **하루씩과 다른 점**: 하루씩은 재고 부족이어도 섭취 기록을 막지 않습니다(건강 기록이 우선). 되돌리기도 합계 계산이라 허용합니다.

## 2. Actual Budget (오픈소스, MIT)

- 저장소: [actualbudget/actual](https://github.com/actualbudget/actual), 문서: [actualbudget.org/docs](https://actualbudget.org/docs). 라이선스 MIT.
- **데이터**: 금액 정수, 거래에 부모·자식·이체 연결·정렬·삭제 표시 열, 카테고리 그룹과 수입 표시. 동기화는 셀 단위 변경 로그(CRDT). [init.sql](https://github.com/actualbudget/actual/blob/master/packages/loot-core/src/server/sql/init.sql)
- **분할**: 자식 합 = 부모, 남은 금액 나눠 넣기. [split transactions](https://actualbudget.org/docs/transactions/split-transactions) (검색 요약으로 확인)
- **이체**: 양쪽 계좌에 연결된 거래, 예산 계좌끼리는 카테고리 없이 리포트 제외. [transfers](https://actualbudget.org/docs/transactions/transfers)
- **봉투 예산**: 수입을 카테고리에 배정, 남은 돈 이월, 초과는 다른 카테고리에서 메움. [envelope budgeting](https://actualbudget.org/docs/getting-started/envelope-budgeting) → 하루씩은 단순한 "기간 예산 대비 실제"로 시작하고 봉투식은 R3에서 검토.
- **예약 거래**: 예정일 ±2일·금액 근사로 실제 거래와 매칭, 자동 추가 또는 승인. [schedules](https://actualbudget.org/docs/schedules)
- **자체 서버**: 서버는 동기화·백업 허브, 앱은 오프라인 동작. 하루씩의 local-first 구조와 같은 방향입니다.

## 3. MyFitnessPal · Cronometer · FatSecret (상용, 비공개)

- Cronometer: 0과 데이터 없음을 다르게 표시, 영양소별 데이터 충분도(미확인, [support](https://support.cronometer.com/hc/en-us/articles/360042550452)). 브랜드 제품은 라벨 영양소만 있어 일반 식품을 권장.
- MyFitnessPal: 열량·탄단지 빠른 입력은 무료, 바코드·레시피 기록 일부는 유료(미확인, [support](https://support.myfitnesspal.com/hc/en-us/articles/360032625951)).
- FatSecret: 한국어 서비스, 식단 일기, 레시피. 바코드 무료 여부는 자료가 엇갈림.
- 공통 시사점: 반복 입력을 줄이는 최근·즐겨찾기·저장된 식사, 섭취량을 바꾸면 영양이 바로 다시 계산되는 흐름.

## 4. 편한가계부 (상용, 비공개)

[realbyteapps.com](https://www.realbyteapps.com/): 카테고리별 예산, 복식부기 자산 관리, 달력 보기, 영수증 사진, 반복·할부([도움말](https://help.realbyteapps.com/hc/en-us/articles/360046668993-How-to-set-up-a-repeat-schedule-installment)). 하루씩은 자산 관리 대신 생활비·식비에 집중합니다.

## 5. 공공 데이터

- 식약처 식품영양성분DB정보: [data.go.kr 15127578](https://www.data.go.kr/data/15127578/openapi.do). 무료, 개발 계정 하루 10,000건, "이용허락범위 제한 없음". 상세는 [food-database.md 5절](food-database.md#5-공공-식품영양성분-db).
- 식품안전나라 `C005 바코드연계제품정보`: [foodsafetykorea.go.kr](https://www.foodsafetykorea.go.kr/api/openApiInfo.do?svc_no=C005). 바코드 → 품목보고번호, 영양성분 없음. 약관·한도 단위 미확인.

## 라이선스 정리

| 자료 | 라이선스 | 사용 방식 |
| --- | --- | --- |
| Grocy, Actual | MIT | 설계 아이디어 참고. 코드 복사 없음 |
| MyFitnessPal, Cronometer, FatSecret, 편한가계부 | 상용 약관 | 공개 도움말의 기능 설명만 참고 |
| 식약처 영양 DB | 이용허락범위 제한 없음 | 검색 결과 저장·표시, 출처 표기 |
