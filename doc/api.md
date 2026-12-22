# API 명세 초안

기준일: 2026-12-14. R2용 `설계`입니다.

## 5단계에서 구현한 경로 `구현됨`

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| POST | `/api/v1/auth/signup` | `{ username, password, code, consents: { health: true, overseas: true } }`. 초대 코드와 두 동의가 있어야 가입. 성공하면 세션 쿠키와 내 정보 |
| POST | `/auth/login` | `{ username, password }`. 틀리면 아이디·비밀번호를 구분하지 않고 401, 한도를 넘으면 429 |
| POST | `/auth/logout` | 세션 폐기 |
| PUT | `/auth/password` | `{ current, next }`. 다른 기기의 세션은 끝남 |
| GET / DELETE | `/me` | 내 정보(`id`, `username`, 동의 상태, `consentVersion`, 보관 위치 `location`: `local`·`neon`) / 계정 삭제(`{ password }`로 본인 확인). 로그인 전 401 응답에도 `location`을 넣어 가입 화면이 맞는 동의 문구를 보여 줌 |
| PUT | `/consents` | `{ kind: 'health' \| 'overseas', granted }` |
| POST | `/sync/push` | 아래 3절 동기화 전송. 결과 `applied`·`duplicate`·`conflict`·`rejected` |
| GET | `/sync/changes?cursor=` | `{ records: [{ kind, key, fields, revision }], cursor, more }` |
| GET | `/export` | 내 서버 데이터 전체 |
| GET | `/foods/search?q=` | 6-3b. 공공 식품영양성분 DB 대리 검색. 로그인 필요, 사용자별 1분 20회(429). 응답 `{ items: [{ code, name, maker, group, origin, basis, basisUnit: 'g' \| 'ml', values: { kcal, protein, ... }, updated }], cached, stale, verified, source }`. 키가 없으면 503 `PUBLIC_DB_NOT_CONFIGURED`, 공공 API 장애·캐시 없음이면 503 `PUBLIC_DB_UNAVAILABLE`, 빈 검색어 400 |

작업 형식은 `{ operationId, kind: 'day' | 'meta' | 'plans', key, baseRevision, changes }`입니다. 필드 값은 웹의 `isField`(`web/src/domain/migrate.js`)로 검사합니다. 충돌이면 `conflicts: { 필드: 서버 값 }`과 현재 `revision`을 돌려줍니다. 아래 2절의 자료별 경로는 정규화한 테이블을 만들 때 구현합니다.

> **2026-12-21 재설계:** 저장 결정 D6 권장안(엔티티 문서)을 따르면 개인 기록은 2절의 자료별 경로를 만들지 않고 `/sync`로 주고받습니다. 새로 만드는 경로는 아래 5절뿐입니다. 2절은 관계형 표로 바꿀 때(B안)의 초안으로 남깁니다.

## 1. 공통 규칙

- 기본 경로는 `/api/v1`, 본문은 JSON, 필드 이름은 `camelCase`입니다.
- 사용자 ID는 세션에서만 얻습니다. 요청 본문이나 헤더의 사용자 ID는 쓰지 않습니다.
- 날짜는 `YYYY-MM-DD`, 시각은 시간대가 있는 ISO 8601입니다.
- 쿠키 인증에서 변경 요청은 `Origin`과 CSRF를 확인합니다.
- 변경 요청에는 `Idempotency-Key`, 기존 자료 수정에는 `If-Match: "<revision>"`을 보냅니다.
- 본문은 기본 256KB, 가져오기는 2MB까지 받습니다.
- 목록은 `cursor`, `limit`(최대 100)을 쓰고 날짜 범위는 최대 1년입니다.
- 개인 응답에는 `Cache-Control: private, no-store`를 붙입니다.

### 오류

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "입력값을 확인해 주세요.",
    "fields": { "weightKg": "0보다 커야 합니다." },
    "requestId": "req_example"
  }
}
```

| 상태 | 의미 | 앱 동작 |
| --- | --- | --- |
| 400 / 422 | 형식 오류 / 규칙 위반 | 입력란에 표시, 재시도하지 않음 |
| 401 | 로그인 필요 | 기기 기록을 유지하고 다시 로그인 |
| 403 | 동의 또는 권한 없음 | 이유 표시 |
| 404 | 없거나 내 자료가 아님 | 두 경우를 구분하지 않음 |
| 409 | 버전 충돌 또는 같은 키에 다른 본문 | 서버 값과 비교 |
| 413 / 429 | 너무 큼 / 요청이 많음 | 나누거나 `Retry-After` 뒤 재시도 |
| 503 | DB 등 일시 장애 | 대기열에 두고 간격을 늘려 재시도 |

## 2. 엔드포인트

### 계정과 프로필

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| * | `/auth/*` | 로그인 라이브러리가 처리 |
| GET | `/me` | 계정, 동의, 온보딩 상태 |
| GET, PATCH | `/profile` | 프로필과 환경 |
| POST | `/consents`, `/consents/{type}/withdraw` | 동의와 철회 |
| POST | `/health-screenings` | 건강 확인과 추천 범위 |
| GET, POST | `/goals` | 목표 이력, 새 목표 |
| GET, POST | `/nutrition-targets` | 날짜별 목표, 사용자 값 저장 |
| POST | `/nutrition-targets/calculate` | 저장하지 않는 계산 |

### 운동

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET | `/exercises?query=&equipment=` | 공용과 내 운동 검색 |
| POST, PATCH | `/exercises`, `/exercises/{id}` | 내 운동 작성·수정 |
| GET, POST | `/workout-plans` | 계획 목록, 새 초안 |
| POST | `/workout-plans/{id}/versions` | 변경 초안 |
| PUT | `/plan-versions/{id}` | 초안 저장. 확정본은 409 |
| GET | `/plan-versions/{id}/diff` | 이전 버전과 비교 |
| POST | `/plan-versions/{id}/confirm` | 확정하고 일정 생성 |
| GET | `/calendar?from=&to=` | 날짜별 유효 계획과 기록 상태 |
| PUT, DELETE | `/workout-logs/{id}` | 종목과 세트를 포함한 기록 저장·삭제 |

### 식단

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET | `/foods?query=&source=` | 내 음식과 공용 음식 검색 |
| POST, PATCH | `/foods`, `/foods/{id}` | 내 음식 작성·수정 |
| GET, POST | `/meal-plans` | 식단 계획 |
| POST | `/meal-plan-versions/{id}/confirm` | 식단 확정 |
| PUT, DELETE | `/meal-logs/{id}` | 실제 섭취 |
| POST, DELETE | `/water-logs`, `/water-logs/{id}` | 수분 |
| GET, PUT | `/shopping?week=` | 장보기 |
| GET, POST | `/budgets`, `/expenses` | 예산과 지출 |

### 기록·통계·추천

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET | `/days/{date}` | 홈에 필요한 하루 자료 |
| PUT | `/daily-logs/{date}` | 수면, 컨디션, 메모 |
| GET, POST, PATCH | `/body-measurements` | 신체 측정 |
| GET | `/stats/{body\|workout\|nutrition}?from=&to=` | 기간 통계와 기록 일수 |
| POST | `/recommendations` | 추천 초안. 정보가 부족하면 `needs_input` |
| POST | `/recommendations/{id}/decision` | 승인, 수정 승인, 거절 |

### 동기화와 데이터

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| POST | `/sync/push` | 작업 최대 100개 전송, 작업별 결과 |
| GET | `/sync/changes?cursor=` | 마지막 확인 이후 변경과 삭제 |
| POST | `/imports/preview`, `/imports/{id}/commit` | 기존 백업 확인과 확정 |
| POST | `/exports` | 내 데이터 전체 내려받기 |
| DELETE | `/me` | 다시 로그인한 뒤 계정 삭제 |

## 3. 예시

### 운동 기록 저장

```http
PUT /api/v1/workout-logs/8c5e2f7a-0000-4000-8000-000000000001
Idempotency-Key: 5c16f6f2-0000-4000-8000-000000000002
If-Match: "3"
```

```json
{
  "scheduledWorkoutId": "8c5e2f7a-0000-4000-8000-000000000010",
  "performedOn": "2027-01-05",
  "status": "partial",
  "durationMin": 35,
  "effort": 3,
  "exercises": [
    {
      "exerciseId": "8c5e2f7a-0000-4000-8000-000000000020",
      "sets": [{ "setNo": 1, "weightKg": 30, "reps": 10, "completed": true }]
    }
  ]
}
```

응답은 저장된 자료와 `revision: 4`입니다. 버전이 다르면 `409`와 서버 자료를 돌려줍니다. 새 기록은 `If-None-Match: *`로 만듭니다.

### 동기화 전송

```json
{
  "operations": [
    {
      "operationId": "5c16f6f2-0000-4000-8000-000000000003",
      "entity": "dailyLog",
      "entityId": "2027-01-05",
      "baseRevision": 2,
      "changes": { "sleepHours": 7.5 }
    }
  ]
}
```

한 작업이 충돌해도 다른 작업은 처리합니다. 결과는 `applied`, `duplicate`, `conflict`, `rejected` 중 하나입니다.

## 4. 공공 음식 DB 연결

- 서비스 키는 API 서버에만 둡니다.
- 검색 결과에서 선택한 음식만 정규화해 `foods`에 저장하고 출처 코드와 확인일을 남깁니다.
- 외부 API가 멈춰도 내 음식과 이미 저장한 음식은 검색됩니다.

구현할 때 이 초안을 OpenAPI 파일로 옮기고, 요청·응답 검증 스키마와 같은 원본에서 생성합니다.

## 5. 6단계에 더할 경로 `설계`

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET | `/api/v1/foods/search?q=` | **6-3b 구현**(위 5단계 표). 설계의 `maker`·`page`는 빼고 이름 검색 첫 30건만. 검색어 외 개인정보를 외부로 보내지 않음 |
| GET | `/api/v1/foods/barcode/{code}` | 6-9. 식품안전나라 C005 → 품목보고번호 → 영양 DB. 없으면 404 |
| POST | `/sync/push` (확장, 6-0 구현) | `kind: 'item'`, `key: '{종류}:{id}'`. id는 UUID 또는 정해진 id(소문자·숫자·`.`·`-`, 128자 이하). 종류: `food`, `recipe`, `meal`, `account`, `category`, `store`, `txn`, `txnItem`, `budget`, `recurring`, `location`, `batch`, `move`, `shopList`, `shopItem`(`web/src/domain/entities.js` TYPES). 필드 이름은 영문으로 시작하는 64자 이하, 값은 JSON 20,000자 이하. 삭제는 `deleted: true`(false는 거부) |

### 서버 검사 (엔티티 문서)

- 종류별 필드 형식(숫자 범위, 금액 정수, 날짜 형식)은 웹과 서버가 같은 검사 함수(`domain/`)를 씁니다. 서버가 거부하면 `rejected`와 이유를 돌려주고, 앱은 그 기록을 "저장 실패"로 표시해 입력값을 보존합니다.
- 거래 합계 일치처럼 **여러 필드에 걸친 검사**는 한 문서 안에서 끝나도록 모델을 잡습니다(거래 문서에 품목 배열을 포함하는 방식을 구현 때 비교).
- 결정적 ID(재고 차감)는 형식만 확인하고 그대로 받습니다.

### 오류와 장애

| 상황 | 응답 | 앱 동작 |
| --- | --- | --- |
| 공공 API 시간 초과·한도 초과 | 200 `upstream: 'unavailable'` + 캐시 결과 | 내 식품·캐시만 보여 주고 직접 등록 안내 |
| 서비스 키 없음 | 503 `food_search_disabled` | 검색 창에 "공공 DB 검색이 꺼져 있어요" |
| 서버 종료·네트워크 끊김 | — | 기기에 저장, 대기열 유지, 다시 연결되면 전송 |
