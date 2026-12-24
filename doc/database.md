# 데이터베이스 설계

기준일: 2026-12-14. 전체가 `설계` 상태이며 아직 만든 테이블은 없습니다. MVP의 IndexedDB도 같은 개체 이름과 ID를 쓰고, R2에서 Neon PostgreSQL로 옮깁니다.

## 1. 설계 원칙

- 기본 키는 기기에서 만드는 UUID입니다. 오프라인에서 만든 기록도 그대로 동기화됩니다.
- 개인 데이터 테이블에는 모두 `user_id`가 있고, 관계는 `(user_id, id)` 복합 외래 키로 연결해 다른 사용자의 행을 참조할 수 없게 합니다.
- 날짜는 사용자의 현지 날짜 `DATE`, 시각은 `TIMESTAMPTZ`로 저장합니다.
- 확정한 계획 버전은 수정하지 않습니다.
- 기록 행이 없으면 **미기록**이고, `status = 'skipped'`이면 **하지 않음**입니다.
- 추정하거나 계산한 값에는 출처와 공식 버전을 남깁니다.

## 2. ERD 초안

### 사용자·목표·신체

```mermaid
erDiagram
  users ||--|| profiles : has
  users ||--o{ consents : agrees
  users ||--o{ health_screenings : answers
  users ||--o{ body_measurements : records
  users ||--o{ goals : sets
  users ||--o{ nutrition_targets : has
  goals ||--o{ nutrition_targets : derives

  users {
    uuid id PK
    text auth_subject UK
    text timezone
    timestamptz deleted_at
  }
  profiles {
    uuid user_id PK
    date birth_month
    text calculation_sex
    numeric height_cm
    text activity_level
    text experience_level
    jsonb exercise_environment
    jsonb diet_preferences
    bigint revision
  }
  consents {
    uuid id PK
    uuid user_id FK
    text consent_type
    text document_version
    timestamptz agreed_at
    timestamptz withdrawn_at
  }
  health_screenings {
    uuid id PK
    uuid user_id FK
    text questionnaire_version
    jsonb answers
    text recommendation_scope
    timestamptz created_at
  }
  body_measurements {
    uuid id PK
    uuid user_id FK
    date measured_on
    numeric weight_kg
    numeric body_fat_pct
    text body_fat_pct_source
    numeric body_fat_mass_kg
    text body_fat_mass_source
    numeric skeletal_muscle_kg
    numeric waist_cm
    bigint revision
  }
  goals {
    uuid id PK
    uuid user_id FK
    text goal_type
    numeric start_weight_kg
    numeric target_weight_kg
    numeric target_body_fat_pct
    date starts_on
    date target_on
    text status
  }
  nutrition_targets {
    uuid id PK
    uuid user_id FK
    uuid goal_id FK
    date effective_from
    integer bmr_kcal
    integer tdee_kcal
    integer energy_kcal
    integer carbohydrate_g
    integer protein_g
    integer fat_g
    integer fiber_g
    integer sodium_mg
    integer water_ml
    text source
    text formula_version
    jsonb inputs_snapshot
  }
```

### 운동

```mermaid
erDiagram
  users ||--o{ workout_plans : owns
  workout_plans ||--|{ workout_plan_versions : versions
  workout_plan_versions ||--|{ workout_routines : contains
  workout_routines ||--o{ routine_exercises : lists
  exercises ||--o{ routine_exercises : used_by
  workout_plan_versions ||--|{ scheduled_workouts : schedules
  workout_routines |o--o{ scheduled_workouts : based_on
  scheduled_workouts ||--o{ scheduled_exercises : targets
  scheduled_workouts |o--o| workout_logs : performed_as
  workout_logs ||--o{ exercise_logs : contains
  scheduled_exercises |o--o{ exercise_logs : compared_with
  exercises ||--o{ exercise_logs : identifies
  exercise_logs ||--o{ set_logs : records

  exercises {
    uuid id PK
    uuid owner_user_id FK "null이면 공용"
    text name
    text_array primary_muscles
    text_array equipment
    text movement_pattern
    text difficulty
    jsonb guide
  }
  workout_plans {
    uuid id PK
    uuid user_id FK
    uuid goal_id FK
    text name
    text origin
    text status
  }
  workout_plan_versions {
    uuid id PK
    uuid user_id FK
    uuid plan_id FK
    integer version_no
    date effective_from
    date starts_on
    date ends_on
    text status
    text change_reason
    timestamptz confirmed_at
  }
  workout_routines {
    uuid id PK
    uuid user_id FK
    uuid plan_version_id FK
    text name
    text routine_type
  }
  routine_exercises {
    uuid id PK
    uuid user_id FK
    uuid routine_id FK
    uuid exercise_id FK
    integer position
    jsonb prescription
  }
  scheduled_workouts {
    uuid id PK
    uuid user_id FK
    uuid plan_version_id FK
    uuid routine_id FK
    date scheduled_on
    text day_type
    jsonb cardio_target
    uuid superseded_by FK
  }
  scheduled_exercises {
    uuid id PK
    uuid user_id FK
    uuid scheduled_workout_id FK
    uuid exercise_id FK
    integer position
    integer target_sets
    integer reps_min
    integer reps_max
    numeric target_weight_kg
    integer target_seconds
    integer rest_seconds
  }
  workout_logs {
    uuid id PK
    uuid user_id FK
    uuid scheduled_workout_id FK
    date performed_on
    text status
    integer duration_min
    integer cardio_min
    numeric cardio_km
    integer effort
    text pain_note
    text memo
    bigint revision
  }
  exercise_logs {
    uuid id PK
    uuid user_id FK
    uuid workout_log_id FK
    uuid exercise_id FK
    uuid scheduled_exercise_id FK
    integer position
    text status
  }
  set_logs {
    uuid id PK
    uuid user_id FK
    uuid exercise_log_id FK
    integer set_no
    numeric weight_kg
    integer reps
    integer seconds
    integer reps_in_reserve
    boolean completed
  }
```

### 식단·생활·예산·추천

```mermaid
erDiagram
  users ||--o{ meal_plans : owns
  meal_plans ||--|{ meal_plan_versions : versions
  meal_plan_versions ||--o{ scheduled_meals : schedules
  scheduled_meals ||--o{ scheduled_meal_items : contains
  foods ||--o{ scheduled_meal_items : planned
  scheduled_meals |o--o| meal_logs : eaten_as
  meal_logs ||--o{ food_intakes : contains
  foods |o--o{ food_intakes : references
  users ||--o{ water_logs : records
  users ||--o{ daily_logs : records
  users ||--o{ budgets : sets
  users ||--o{ expenses : spends
  users ||--o{ shopping_items : buys
  users ||--o{ recommendations : receives

  foods {
    uuid id PK
    uuid owner_user_id FK "null이면 공용"
    text source
    text source_code
    text name
    numeric basis_amount
    text basis_unit
    numeric energy_kcal
    numeric carbohydrate_g
    numeric protein_g
    numeric fat_g
    numeric fiber_g
    numeric sodium_mg
    text_array allergens
  }
  meal_plans {
    uuid id PK
    uuid user_id FK
    text name
    text origin
  }
  meal_plan_versions {
    uuid id PK
    uuid user_id FK
    uuid meal_plan_id FK
    integer version_no
    date effective_from
    text status
  }
  scheduled_meals {
    uuid id PK
    uuid user_id FK
    uuid meal_plan_version_id FK
    date scheduled_on
    text meal_type
    integer expected_cost_krw
    text recipe
  }
  scheduled_meal_items {
    uuid id PK
    uuid user_id FK
    uuid scheduled_meal_id FK
    uuid food_id FK
    numeric amount
    text unit
    jsonb nutrition_snapshot
  }
  meal_logs {
    uuid id PK
    uuid user_id FK
    uuid scheduled_meal_id FK
    date eaten_on
    text meal_type
    text status
    integer actual_cost_krw
    bigint revision
  }
  food_intakes {
    uuid id PK
    uuid user_id FK
    uuid meal_log_id FK
    uuid food_id FK
    text name_snapshot
    numeric amount
    text unit
    jsonb nutrition_snapshot
    boolean unplanned
  }
  water_logs {
    uuid id PK
    uuid user_id FK
    timestamptz drank_at
    date local_date
    integer amount_ml
  }
  daily_logs {
    uuid user_id PK
    date log_date PK
    numeric sleep_hours
    integer condition
    integer fatigue
    boolean diet_complete
    text memo
    bigint revision
  }
  budgets {
    uuid id PK
    uuid user_id FK
    date period_start
    text category
    integer amount_krw
  }
  expenses {
    uuid id PK
    uuid user_id FK
    date spent_on
    text category
    integer amount_krw
    uuid meal_log_id FK
    text memo
  }
  shopping_items {
    uuid id PK
    uuid user_id FK
    date week_start
    text name
    numeric quantity
    text unit
    integer expected_cost_krw
    boolean purchased
  }
  recommendations {
    uuid id PK
    uuid user_id FK
    text recommendation_type
    text engine_version
    jsonb inputs_snapshot
    jsonb proposal
    jsonb reasons
    text status
    timestamptz decided_at
  }
```

`recommendations`는 아직 테이블로 만들지 않았습니다. 지금은 같은 항목(종류, 엔진 버전, 입력 요약, 제안, 이유, 결정, 결정 시각)을 동기화되는 `meta.recoLog`에 최근 30개만 둡니다([recommendation.md](recommendation.md#9-저장과-검증)). 기록이 많아지거나 서버에서 모아 볼 필요가 생기면 테이블로 옮깁니다.

운영용으로 `sync_operations(user_id, operation_id, request_hash, result, created_at)`와 `import_batches(user_id, source_hash, counts, created_at)`를 둡니다. 로그인 라이브러리의 테이블은 별도 스키마로 관리합니다.

기존 앱의 지원금 수령·사용액은 이전할 때 보존해야 합니다. `expenses`와 의미가 다르므로 `support_entries(user_id, entry_date, received_krw, used_krw, memo)`로 나눕니다. 준비운동·기상 같은 하루 체크 항목은 `checklist_entries(user_id, entry_date, item_key, checked)`, 가족 요약의 다음 계획은 `monthly_notes(user_id, month, text)`에 둡니다.

### 2027 재설계에서 더한 영역 `설계`

통합 지시서(2026-12-21)로 운동 환경, 식품 상세, 지출·예산, 재고를 더합니다. **위 그림의 `budgets`, `expenses`, `shopping_items`는 아래 모델로 대체**하고, `foods`는 아래 `foods`·`food_nutrients`·`food_units`로 나눕니다. 저장 방식은 [architecture.md 9절](architecture.md#9-목표-구조-2027-재설계-설계--결정-d6)의 결정 D6을 따릅니다(권장안: 아래 표를 같은 필드의 엔티티 문서로 저장).

#### 운동 환경과 기구

```mermaid
erDiagram
  equipment ||--o{ environment_equipment : listed
  exercise_environments ||--o{ environment_equipment : has
  exercises ||--o{ exercise_equipment_slots : requires
  exercise_equipment_slots ||--|{ exercise_equipment : options
  equipment ||--o{ exercise_equipment : used_by
  exercises ||--o{ exercise_alternatives : from
  users ||--o{ exercise_environments : owns

  equipment {
    text id PK "dumbbell 등 고정 ID"
    text name_ko
    text name_en
    text category "free_weight·machine·support·cardio·household"
    boolean facility "풀업바처럼 설치 시설"
    text purpose
    text_array areas
    text how_to
    text cautions
    text image_ref "직접 그린 SVG 또는 라이선스 확인된 자료"
  }
  exercise_environments {
    uuid id PK
    uuid user_id FK
    text name
    text place "gym·home·outdoor·other·사용자 값"
    text mode "bodyweight·equipment·mixed"
    integer minutes
    jsonb weight_range "기구별 최소·최대 kg"
    text space_note
    text memo
    timestamptz deleted_at
  }
  environment_equipment {
    uuid environment_id PK
    text equipment_id PK
    text state "available·wanted·excluded"
  }
  exercise_equipment_slots {
    text exercise_id PK
    integer slot_no PK "칸끼리는 AND"
  }
  exercise_equipment {
    text exercise_id PK
    integer slot_no PK
    text equipment_id PK "칸 안에서는 OR"
    boolean is_primary
  }
  exercise_alternatives {
    text exercise_id PK
    text alternative_id PK
    text reason "easier·harder·no_equipment"
  }
```

- 선택 기구는 `exercise_equipment`에 `slot_no = 0`으로 둡니다(필수 아님).
- 맨몸 운동은 칸이 없고, 풀업바처럼 `facility = true`인 기구만 필요한 운동은 "시설 필요 맨몸"으로 따로 분류합니다.
- 카탈로그(`equipment`, `exercises`와 관계)는 사용자 데이터가 아니라 앱과 함께 배포하는 기준 자료입니다. 결정 D10.

#### 식품과 레시피

```mermaid
erDiagram
  foods ||--o{ food_nutrients : has
  foods ||--o{ food_units : measured_in
  foods ||--o{ recipe_ingredients : used_in
  recipes ||--|{ recipe_ingredients : contains
  foods ||--o{ food_intakes : eaten
  recipes |o--o{ food_intakes : eaten
  meal_logs ||--o{ food_intakes : contains

  foods {
    uuid id PK
    uuid owner_user_id FK "null이면 공용 캐시"
    text source "user·mfds·barcode"
    text source_code
    date source_date "데이터 기준일"
    text name
    text brand
    text maker
    text category
    text barcode
    numeric basis_amount "영양 기준량"
    text basis_unit "g 또는 ml"
    numeric serving_amount
    numeric package_amount
    text_array allergens
    text storage
  }
  food_nutrients {
    uuid food_id PK
    text nutrient PK "kcal·carb_g·protein_g·fat_g·sugar_g·sat_fat_g·trans_fat_g·fiber_g·sodium_mg·chol_mg·ca_mg·fe_mg·k_mg 등"
    numeric amount "행이 없으면 미입력, 0이면 실제 0"
  }
  food_units {
    uuid food_id PK
    text unit PK "개·봉지·스쿱 등"
    numeric grams "1단위의 g. ml 식품은 ml"
  }
  recipes {
    uuid id PK
    uuid user_id FK
    text name
    numeric raw_weight_g
    numeric cooked_weight_g
    numeric servings
    integer minutes
    text steps
  }
  recipe_ingredients {
    uuid recipe_id PK
    integer line_no PK
    uuid food_id FK
    numeric amount
    text unit
  }
  food_intakes {
    uuid id PK
    uuid meal_log_id FK
    uuid food_id FK "외식처럼 식품이 없으면 null"
    uuid recipe_id FK
    numeric amount
    text unit
    jsonb nutrients_snapshot "기록할 때 복사"
    integer cost_krw "섭취 원가, 계산값 복사"
    text cost_kind "actual·estimated·unknown"
  }
```

- 영양 계산: `실제 섭취량(g) × 기준 영양값 ÷ 기준량`. 단위 → g 변환은 `food_units`에서만 찾고, g와 ml는 밀도 정보 없이 서로 바꾸지 않습니다([food-database.md](food-database.md)).
- 미입력과 0을 구분하려고 영양소를 행(또는 키)으로 두고 "없음"을 표현합니다.

#### 지출과 예산

```mermaid
erDiagram
  users ||--o{ accounts : owns
  users ||--o{ categories : defines
  accounts ||--o{ transactions : records
  transactions ||--|{ transaction_items : split_into
  categories ||--o{ transaction_items : classifies
  stores |o--o{ transactions : at
  users ||--o{ budgets : sets
  categories |o--o{ budgets : limits
  users ||--o{ recurring_transactions : schedules
  transaction_items |o--o{ price_history : observed

  accounts {
    uuid id PK
    uuid user_id FK
    text name "현금·카드·계좌"
    text kind "cash·card·bank·support"
  }
  categories {
    uuid id PK
    uuid user_id FK
    uuid parent_id FK "null이면 대분류"
    text name
    text flow "expense·income"
    boolean fixed "고정비"
    integer sort_order
  }
  transactions {
    uuid id PK
    uuid user_id FK
    uuid account_id FK
    text type "expense·income·transfer·refund"
    uuid transfer_account_id FK "이체 상대"
    uuid refund_of FK
    date paid_on
    time paid_at
    uuid store_id FK
    bigint total_krw "실제 결제액"
    bigint discount_krw
    bigint shipping_krw
    text method
    uuid recurring_id FK
    text memo
    text receipt_ref
    text status "planned·paid"
  }
  transaction_items {
    uuid id PK
    uuid transaction_id FK
    integer line_no
    uuid category_id FK
    text name
    uuid food_id FK "식재료면"
    numeric quantity
    text unit
    bigint list_price_krw
    bigint amount_krw "할인·배송비 배분 후 금액"
    boolean to_inventory
  }
  budgets {
    uuid id PK
    uuid user_id FK
    text period "day·week·month·plan·custom"
    date starts_on
    date ends_on
    uuid category_id FK "null이면 전체"
    bigint amount_krw
  }
  recurring_transactions {
    uuid id PK
    uuid user_id FK
    text rule "매월 n일 등"
    bigint amount_krw
    uuid category_id FK
    date next_on
    boolean active
  }
  stores {
    uuid id PK
    uuid user_id FK
    text name
  }
  price_history {
    uuid id PK
    uuid food_id FK
    uuid store_id FK
    date observed_on
    numeric unit_price_krw "기준 단위당"
    uuid transaction_item_id FK
  }
```

- 금액은 **원 단위 정수**(`bigint`)입니다. 소수 원가(개당 1,291.25원 등)는 `numeric(14,4)`로 계산하고 화면에서 반올림합니다.
- `Σ transaction_items.amount_krw = transactions.total_krw`를 저장할 때 검사합니다. 할인·배송비 배분은 [expense.md](expense.md#할인과-배송비-배분).
- 이체(`transfer`)와 지원금 이동은 지출·수입 합계에서 빠집니다.

#### 재고와 장보기

```mermaid
erDiagram
  foods ||--o{ inventory_batches : stocked
  transaction_items |o--o{ inventory_batches : bought_as
  storage_locations ||--o{ inventory_batches : stored_in
  inventory_batches ||--o{ stock_movements : changes
  food_intakes |o--o{ stock_movements : consumes
  users ||--o{ shopping_lists : plans
  shopping_lists ||--o{ shopping_list_items : contains
  foods ||--o{ shopping_list_items : needed

  inventory_batches {
    uuid id PK
    uuid user_id FK
    uuid food_id FK
    uuid transaction_item_id FK "구매 기록이 없으면 null"
    numeric initial_qty "기준 단위(g·ml·개)"
    text unit
    numeric unit_cost_krw "numeric(14,4), 모르면 null"
    text cost_kind "actual·estimated·unknown"
    date bought_on
    date opened_on
    date expires_on
    uuid location_id FK
    numeric min_qty
  }
  stock_movements {
    uuid id PK "결정적 ID 허용"
    uuid batch_id FK
    timestamptz at
    numeric delta "구매 +, 섭취·폐기 -"
    text reason "purchase·consume·discard·return·lost·count·adjust·shared"
    uuid food_intake_id FK
    uuid reverses FK "취소한 변동"
  }
  storage_locations {
    uuid id PK
    uuid user_id FK
    text name "냉장·냉동·상온"
  }
  shopping_lists {
    uuid id PK
    uuid user_id FK
    date from_on
    date to_on
    text status "draft·shopping·done"
  }
  shopping_list_items {
    uuid id PK
    uuid list_id FK
    uuid food_id FK
    numeric need_qty
    numeric have_qty
    numeric buy_packages
    bigint expected_krw
    boolean checked
    uuid transaction_item_id FK "실제 구매 확정 시"
  }
```

- 남은 수량 `= initial_qty + Σ delta`(구매 변동을 따로 두면 `Σ delta`). 저장하지 않고 계산합니다([inventory.md](inventory.md)).
- 섭취 원가 `= Σ(차감 수량 × 배치 단가)`. 결제 금액은 가계부에, 섭취 원가는 식단 비용에만 합산합니다.

## 3. 주요 제약

| 대상 | 제약 |
| --- | --- |
| 모든 개인 테이블 | `UNIQUE (user_id, id)`, 자식의 `(user_id, parent_id)` 복합 외래 키 |
| `workout_plan_versions` | `UNIQUE (user_id, plan_id, version_no)`, `ends_on >= starts_on` |
| `scheduled_workouts` | 유효한 행(`superseded_by IS NULL`)만 `(user_id, plan_version_id, scheduled_on)` 유일 |
| `workout_logs` | 같은 계획 일정에 기록 하나. 계획 외 운동은 `scheduled_workout_id`가 비어 있음 |
| `set_logs` | `(user_id, exercise_log_id, set_no)` 유일, 중량·반복·시간은 0 이상 |
| `body_measurements` | 체중 > 0, 체지방률 0~100, 체지방량 ≤ 체중, 출처는 `measured` 또는 `derived` |
| `daily_logs` | 하루 하나, 수면 0~24, 컨디션·피로도 1~5 |
| `foods` | 공용은 `(source, source_code)` 유일. 개인 음식은 소유자만 참조 |
| 금액 | 원 단위 정수, 0 이상(환불·취소는 `type`으로 구분하고 금액은 양수). 단가·원가는 `numeric(14,4)` |
| `transaction_items` | 합계가 거래의 `total_krw`와 같음. 수량 > 0 |
| `stock_movements` | 같은 `id`는 한 번만. 취소 변동은 원래 변동의 부호 반대·같은 크기 |
| `food_nutrients` | 값 0 이상. 행이 없으면 미입력 |
| `inventory_batches` | `initial_qty > 0`, `expires_on >= bought_on`은 경고만(입력 실수 허용) |

숫자는 저장소 보호를 위한 넓은 범위만 DB에서 막습니다. 추천 안전 한도는 [recommendation.md](recommendation.md)의 규칙에서 다룹니다.

공용과 개인 데이터가 함께 있는 `exercises`, `foods`는 복합 외래 키만으로 소유자를 강제할 수 없습니다. 트리거로 `owner_user_id IS NULL OR owner_user_id = user_id`를 확인하고 권한 테스트를 둡니다.

## 4. 계획 이력 규칙

1. 초안에서는 자유롭게 편집합니다. 확정하면 일정과 목표값을 `scheduled_*`에 펼쳐 저장합니다.
2. 변경하면 `effective_from`이 오늘 이후인 새 버전을 만듭니다. 이전 버전의 그날 이후 일정은 더 쓰지 않지만 지우지 않습니다.
3. 오늘 이미 기록을 시작했다면 새 버전은 내일부터 적용합니다.
4. 어떤 날짜의 목표는 `effective_from <= 날짜`인 확정 버전 중 번호가 가장 큰 것입니다.
5. 음식 영양값과 이름은 기록할 때 복사합니다. 음식 사전이 바뀌어도 지난 섭취량은 그대로입니다.
6. 목표 열량은 `nutrition_targets.effective_from`으로 날짜별 값을 찾습니다.

## 5. 접근 통제와 색인

- API는 테이블 소유자가 아닌 전용 역할로 접속합니다.
- 개인 테이블에 RLS를 켜고 `FORCE ROW LEVEL SECURITY`를 적용합니다.
- 요청마다 한 트랜잭션에서 `set_config('app.user_id', 검증된 ID, true)`를 실행한 뒤 조회합니다. 쿼리에도 `user_id` 조건을 넣어 이중으로 막습니다.
- 기본 색인은 `(user_id, 날짜)`입니다. 종목별 성장 조회용으로 `exercise_logs(user_id, exercise_id, workout_log_id)`를 추가합니다.
- 공용 사전은 API 역할에 읽기만 허용합니다.

## 6. 기존 데이터 이전

### 입력

- 같은 주소의 `localStorage["haru26-v1"]`
- 백업 파일 `{"version":"haru26-v1","records":{...}}`

### 변환표

| 기존 키 | 의미 | 새 위치 |
| --- | --- | --- |
| `d{n}` | 2027-01-01부터 n일째 | 실제 날짜 |
| `min`, `cardio` | 총 운동·유산소 시간 | `workout_logs.duration_min`, `cardio_min` |
| `w{j}{k}`, `r{j}{k}` | 그날 j번째 종목, k번째 세트의 kg·횟수 | 당시 `P.ex`로 종목을 찾아 `set_logs` |
| `set{j}` | 종목 완료 | `exercise_logs.status` |
| `extra`, `extraKg{e}{k}`, `extraRep{e}{k}`, `extraDone{e}` | 선택 운동 | 계획 외 `exercise_logs`, `set_logs` |
| `warm`, `cool` | 준비·정리운동 | `checklist_entries` |
| `time06:30`, `time12:00`, `time18:00` | 아침·점심·저녁 | `meal_logs.status` |
| `time06:00`, `time22:00` | 기상·취침 준비 | `checklist_entries` |
| `s1`, `s2` | 프로틴 스쿱 | `checklist_entries`. 제품 영양값이 없어 영양 합계에는 넣지 않음 |
| `kg`, `waist`, `fat` | 체중·허리·체지방률 | `body_measurements`, 출처 `measured` |
| `sleep`, `fatigue` | 수면·피로도 | `daily_logs` |
| `pain` | 통증 메모 | `workout_logs.pain_note`. 운동 기록이 없는 날은 `daily_logs.memo` |
| `cost0`~`cost4` | 항목별 지출 | `expenses` |
| `support`, `used`, `memo` | 지원금 수령·사용, 사용처 | `support_entries` |
| `plan{m}` | 월별 다음 계획 메모 | `monthly_notes` |
| `buy{w}-{j}` | 주간 장보기 확인 | `shopping_items.purchased` |

### 상태 변환

| 기존 값 | 새 상태 |
| --- | --- |
| `min > 0` | 운동 기록 있음. 계획 종목을 모두 체크했으면 `completed`, 아니면 `partial` |
| `min = 0`이고 수행한 세트 없음 | `skipped`. 기존 화면이 결석을 0으로 입력하게 안내함 |
| `min`이 없고 세트 기록 있음 | `partial`, 시간은 비워 둠 |
| `min = 0`인데 세트 기록 있음 | `partial`로 옮기고 확인 목록에 표시 |
| 빈 객체, 빈 문자열, `false` | 미기록 |

계획 종목이 없는 유산소일은 `cardio`가 계획 시간 이상이면 `completed`, 그보다 짧거나 비어 있으면 `partial`로 옮깁니다.

### 1단계에서 구현한 이전 `구현됨`

1단계는 표 구조를 바꾸지 않고 **키만 실제 날짜로** 옮깁니다(스키마 2). 위 변환표의 테이블 분리는 새 기록 화면을 만드는 3~4단계에서 적용합니다.

| 이전 | 스키마 2 (IndexedDB `haru`) |
| --- | --- |
| `d{n}` | `days` 저장소, 키 = `dates[n]`, 값은 그대로 |
| 범위 밖 `d{n}` | `kv.meta["legacy:d{n}"]`에 보존 |
| 그 밖의 키 (`buy*`, `plan*`, `lastBackup`) | `kv.meta` |
| — | `kv.sys`: `schemaVersion`, `createdAt`, `migratedFrom` |

- `kv.sys`가 있으면 다시 옮기지 않습니다. 한 트랜잭션으로 저장해 중간에 실패하면 아무것도 남지 않습니다.
- 원본 `localStorage`는 지우지 않습니다. 분석 화면의 **이전 형식으로 받기**로 `haru26-v1` 백업을 만들어 이전 버전 앱에서 복원할 수 있습니다.

### 2단계에서 추가한 값 `구현됨`

스키마 버전은 그대로 2이고, `kv.meta`에 아래 키를 더합니다. 키가 없으면 비어 있는 것으로 봅니다.

| 키 | 내용 | 나중에 옮길 테이블 |
| --- | --- | --- |
| `profile` | `birth`(YYYY-MM), `sex`, `cm`, `kg`, `bodyFat`, `muscleKg`, `activity` | `profiles`, `body_measurements` |
| `goal` | `type`, `targetKg`, `targetDate`, `strength` | `goals` |
| `health` | 건강 확인 응답(참인 항목만) | `health_screenings` |
| `manual` | 직접 입력 중인 목표 값 | — |
| `targets` | 확정한 목표 목록. `at`, `source`(`auto`·`manual`), `version`, `kcal`, `protein`, `fat`, `carb` 등. 마지막 값이 현재 목표 | `nutrition_targets` |

목표 계산에 쓰는 체중은 최근 30일 안의 아침 체중 기록이 있으면 그 값, 없으면 `profile.kg`입니다.
- 새 백업 형식은 `{"format":"haru","schemaVersion":2,"days":{...},"meta":{...}}`이고, 복원은 두 형식을 모두 받습니다.
- 아래 절차의 해시 비교, 미리보기, 저장 후 재검증은 아직 없습니다. 테이블 분리 때 함께 구현합니다.

### 3단계에서 추가한 계획 버전 `구현됨`

`kv.plans`에 계획 버전 목록을 저장하고 백업 파일에도 `plans`로 넣습니다. 비어 있으면 기존 26주 계획 하나로 봅니다. 스키마 버전은 그대로 2입니다.

| 필드 | 내용 |
| --- | --- |
| `v`, `at`, `name`, `source` | 버전 번호, 확정한 날, 이름, 만든 방식(`legacy-2027`·`edit`·`recommend`·`manual`·`substitute`·`coach`·`revert`·`move`). `move`(시작일 옮기기)는 운동 기록이 없으면 버전을 하나로 합치고, 있으면 남은 계획만 옮긴 버전을 더함. 그사이 쉬는 날에는 `pause: true` |
| `env` | 추천할 때의 운동 환경 사본 `{ id, name, place, mode, available, wanted }`. 프로필을 고치거나 지워도 그대로. 달력에서 바꾼 버전은 이전 버전의 값을 이어받음 |
| `start` | 이 버전이 적용되는 첫날. 위 4절의 `effective_from` |
| `days` | `start`부터의 하루 목록 `{ type, title, items: [{ name, sets, reps }], cardio, legacy? }`. 기존 계획 버전은 저장하지 않고 원본에서 만듦 |

- 날짜의 계획은 `start <= 날짜`인 가장 새 버전에서 찾습니다. 새 버전은 오늘 이후에만 시작하므로 지난 날짜는 바뀌지 않습니다.
- 운동 세트 기록은 그날 종목 순서(`w{종목}{세트}`)로 저장되므로, 운동을 기록한 날은 계획을 바꾸지 않습니다. 오늘 기록했다면 새 계획은 내일부터 시작합니다(위 4절 3번).
- 기존 계획에서 그대로인 날은 원래 안내문을 보여 주고, 옮기거나 바꾼 날은 기본 안내문을 씁니다.
- `kv.meta.env`에 운동 조건(경험, 요일, 불편한 부위, 제외 운동 등), `kv.meta.planDraft`에 확정하지 않은 초안을 둡니다.

### 운동 환경 기능에서 추가한 값 `구현됨`

모두 `kv.meta`와 하루 기록에 더한 값이라 스키마 버전은 그대로 2이고 서버 스키마도 바뀌지 않습니다(동기화는 기존 `meta`·`day` 키 단위).

| 위치 | 키 | 내용 |
| --- | --- | --- |
| meta | `envProfiles` | 환경 프로필 목록 `[{ id, name, place, mode, minutes, available: [기구 id], wanted: [기구 id] }]` |
| meta | `envActive` | 지금 쓰는 프로필 id |
| 하루 | `swap{종목}` | 오늘만 바꾼 종목 이름. 계획 버전은 그대로이고, 그날 화면·지난 기록·통계는 바꾼 이름을 씀 |

- `envProfiles`가 아직 없으면 예전 `meta.env.place`와 `g_*`를 `기본 환경` 프로필로 읽습니다. 예전 값은 지우지 않습니다. 프로필을 모두 지운 빈 목록은 다시 옮기지 않습니다.
- 프로필을 지워도 확정한 계획 버전의 `env` 사본과 기록은 남습니다.

### 4단계에서 추가한 기록 값 `구현됨`

모두 하루 기록(`days`)이나 `kv.meta`에 더한 값이라 스키마 버전은 그대로 2입니다. 이전 앱의 값(`min`, `set{종목}`, `time06:30` 등)은 그대로 읽습니다.

| 위치 | 키 | 내용 |
| --- | --- | --- |
| 하루 | `c{종목}{세트}` | 세트 완료. `w`·`r`(중량·반복)과 같은 번호 |
| 하루 | `pain{종목}` | 그 종목에서 통증 |
| 하루 | `status` | `done`·`partial`·`skip`. 없으면 운동 시간·세트 기록으로 판단(0분은 하지 않음) |
| 하루 | `intensity`, `cardioKm`, `note` | 힘든 정도(1~10), 유산소 거리, 운동 메모 |
| 하루 | `meal0`~`meal2` | 아침·점심·저녁 `plan`·`changed`·`skip`. 이전 끼니 체크는 `plan`으로 읽음 |
| 하루 | `foods` | 먹은 음식 목록 `[{ name, amount, unit, kcal, protein, carb, fat, sodium }]`. 모르는 값은 `''`. 하루 기록에서 유일한 목록 값 |
| 하루 | `water`, `foodDone` | 물·음료 mL, 식단 기록 마침 |
| 하루 | `muscle`, `mood`, `dayNote` | 골격근량, 컨디션(1~5), 하루 메모 |
| meta | `foods` | 내 음식 `[{ name, per, unit, kcal, ... }]`. `per` 기준량당 값 |
| meta | `progress` | 종목별 마지막 증량 제안 답 `{ at, decision: apply·keep, rule, action, from, to, basedOn, version }` |
| meta | `onboardHidden` | 시작하기 안내 숨김 |

- 섭취량은 음식을 넣을 때 값을 복사해 둡니다. 내 음식을 고치거나 지워도 지난 기록은 바뀌지 않습니다.
- 계획대로 먹은 끼니는 계획 식단의 하루 추정치 ÷ 3으로 셉니다. 기존 식단이 하루 합계만 갖고 있어서입니다(nutrition.md 7절).

### 5단계 서버 스키마 `구현됨`

[`db/001_init.sql`](../db/001_init.sql). 앱의 저장 형식을 그대로 필드 단위로 동기화하는 표로 시작합니다. 위 2절의 정규화한 테이블은 서버에서 통계·추천을 계산할 때 이 표에서 옮깁니다.

| 테이블 | 내용 | RLS |
| --- | --- | --- |
| `app_users` | 아이디(소문자), bcrypt 비밀번호 해시(pgcrypto) | 없음(로그인 전에 찾음). API 역할은 해시를 뺀 열만 읽기 |
| `auth_throttle` | 로그인·가입 시도 횟수(아이디별, IP 해시별) | 없음. API 역할은 접근 불가 |
| `sessions` | 세션 토큰의 SHA-256, 만료 | 없음. API 역할은 접근 불가 |
| `consents` | `health`(건강정보 서버 보관), `overseas`(보관 위치: VM은 국내 보관, Neon은 국외 처리) 동의와 철회. `version`은 위치별 문구 버전 | FORCE |
| `records` | `(user_id, kind, key)`마다 `fields`, `field_revs`, `revision`, `seq` | FORCE |
| `sync_ops` | 처리한 작업 ID와 결과. 같은 작업은 한 번만 적용 | FORCE |

- 요청마다 한 트랜잭션에서 `SET LOCAL ROLE haru_api`와 `set_config('app.user_id')`를 실행합니다. 설정이 없으면 정책이 NULL과 비교해 아무 행도 보이지 않습니다.
- 새 기록은 빈 행을 먼저 만든 뒤 `FOR UPDATE`로 잠가, 두 기기가 동시에 보내도 차례로 처리합니다.
- 비밀번호를 잊으면 관리자가 `node db/reset-password.js 아이디`로 재설정합니다. 그 계정의 세션이 모두 끝납니다.
- 마이그레이션은 `node db/migrate.js`가 이름 순서대로 한 번씩 적용하고 `schema_migrations`에 남깁니다.

### 절차 (테이블 분리 때)

1. 원본을 읽어 JSON 백업을 만들고 해시를 계산합니다.
2. 메모리에서 변환하고 날짜·종류별 건수, 확인할 값, 모르는 키를 보여 줍니다.
3. 사용자가 확인하면 한 트랜잭션으로 저장합니다.
4. 저장한 값을 다시 읽어 건수와 합계를 원본과 비교합니다. 다르면 전체를 되돌립니다.
5. 같은 해시는 다시 가져오지 않습니다. ID도 해시와 기존 키로 만들어 중복을 막습니다.
6. 기존 `localStorage`는 지우지 않습니다. 삭제는 사용자가 따로 선택합니다.

R2에서는 IndexedDB의 내용을 같은 ID로 업로드합니다. 서버에 이미 기록이 있으면 덮어쓰지 않고 [동기화 충돌 규칙](architecture.md#7-저장과-동기화-구현됨)을 따릅니다.

## 7. 미결정 사항

- `exercise_environment`, `diet_preferences`의 JSON 항목 중 검색·추천에 자주 쓰는 값은 구현할 때 열이나 관계 테이블로 바꿀지 확인합니다.
- 삭제한 계정의 백업 보관 기간은 운영 방식과 법률 검토 후 정합니다.
