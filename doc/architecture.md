# 시스템 아키텍처

기준일: 2026-12-14. 상태 표시는 [문서 목차](README.md#상태-표시)를 따릅니다.

## 1. 현재 구조 `구현됨`

> 아래 그림은 2026-12-14 기준(서버 없음)입니다. 5단계 이후 서버·DB가 더해진 지금 구조는 [analysis.md](analysis.md)와 아래 9절을 보세요.

```text
GitHub ── Actions: npm test ──(통과)── GitHub Pages (web/)
                                          │
                                       브라우저 ── IndexedDB "haru" (스키마 2)
                                          ├────── localStorage "haru26-v1" (이전 원본, 읽기만)
                                          └────── JSON 백업 파일 / 구글 시트 수동 복사
```

빌드 도구와 서버가 없는 정적 앱입니다. 1단계(2026-12-16)에서 ES 모듈로 나누었습니다. 게시 주소는 [junho21cc.github.io/haru-26](https://junho21cc.github.io/haru-26/)입니다.

| 모듈 | 책임 |
| --- | --- |
| `main.js` | 시작, 이전 형식 옮기기, 저장 호출, 이벤트 위임, 백업·복원, 날짜 갱신 |
| `state.js` | 화면이 함께 읽는 상태와 계획 데이터 |
| `domain/` | 날짜·기록 계산, 저장 형식 변환과 백업 검증, 영양 목표(`nutrition.js`), 건강 확인(`screening.js`), 내 정보 평가(`profile.js`), 운동 사전(`exercises.js`), 계획 버전(`plan.js`), 운동 추천(`recommend.js`). DOM과 저장소를 모르는 순수 함수 |
| `storage/store.js` | IndexedDB 읽기·쓰기, 순서대로 쓰기, 저장 상태 알림, localStorage 대체 |
| `ui/` | 상태를 읽어 HTML 문자열만 만듦. 버튼은 `data-go`, `data-day`, `data-action` 속성으로 표시. 내 정보 화면은 `profile-view.js`, 계획 화면은 `plan-view.js` |
| `data/plan-2027.js` | 기존 26주 계획 |

## 2. 설계 원칙 `설계`

- **기기에 먼저 저장합니다.** 기록은 네트워크와 관계없이 저장되고, 서버는 나중에 맞춥니다.
- **계산과 화면을 나눕니다.** 영양·추천·통계·이전 규칙은 DOM과 저장소를 모르는 순수 함수로 만들어 웹, API, 테스트에서 함께 씁니다.
- **계획과 실제를 따로 보관합니다.** 확정한 계획 버전은 수정하지 않고, 기록은 당시 목표값을 참조합니다.
- **추천은 초안입니다.** 사용자가 승인하기 전에는 계획을 바꾸지 않습니다.

## 3. 목표 구조 `설계`

### MVP: 서버 없음

```mermaid
flowchart TB
  subgraph B[브라우저]
    UI[pages · components] --> SV[services]
    SV --> DM[domain: 영양·추천·통계·이전]
    SV --> RP[repository]
    RP --> IDB[(IndexedDB)]
    SW[서비스 워커] --> CA[(앱 파일 캐시)]
  end
  GP[GitHub Pages] --> SW
  RP <--> BK[JSON 백업]
```

### R2: 계정과 동기화

```mermaid
flowchart LR
  subgraph B[브라우저]
    UI[화면] --> IDB[(IndexedDB)]
    IDB --> OB[전송 대기열]
  end
  subgraph W[Cloudflare Workers · 한 주소]
    ST[정적 파일 web/]
    API["/api/v1 · 인증 · 검증"]
  end
  ST --> UI
  OB <--> API
  API --> N[(Neon PostgreSQL · Singapore)]
  API --> F[식약처 영양성분 API]
  API <--> G[로그인 제공자]
```

### 모듈 책임

| 위치 | 책임 | 하지 않는 일 |
| --- | --- | --- |
| `web/src/pages/` | 화면 구성과 이벤트 | 계산, 저장소 직접 접근 |
| `web/src/components/` | 입력란, 그래프, 저장 상태 같은 공통 요소 | 페이지별 업무 규칙 |
| `web/src/services/` | 계획 확정, 기록 저장 같은 작업 흐름, 저장소, 동기화 | HTML 생성 |
| `web/src/domain/` | 영양, 추천, 통계, 이전의 순수 함수 | DOM, 시간·네트워크 직접 조회 |
| `web/src/data/` | 운동 사전, 루틴 템플릿, 영양 기준표 | 개인 계획과 기록 |
| `web/src/utils/` | 날짜, 단위, 이스케이프 | 업무 규칙 |
| `server/src/` | 인증, 권한, 입력 검증, DB 접근 | 화면 |
| `api/index.js` | Vercel 함수 진입점. 경로를 되돌려 `server/src/app.js`로 넘김 | 그 밖의 서버 코드(이 폴더 파일은 모두 함수가 됨) |
| `db/` | 순서대로 적용하는 마이그레이션과 공용 시드 | 개인 데이터 |
| `tests/` | domain 단위, API 권한, 브라우저 흐름 | |

`domain/`은 요청받은 폴더 기준에 추가한 위치입니다. 추천과 계산을 화면·서비스에서 분리해 API에서도 같은 코드를 쓰기 위해서입니다. 폴더는 해당 기능을 구현할 때 만듭니다.

## 4. 호스팅과 주소 `결정 D1`

**2026-12-17 결정: A안(한 주소에서 화면과 API).** 처음에는 Cloudflare Workers(`wrangler.toml`, `server/src/worker.js`)로 준비했고, **2026-12-19 Vercel로 바꿨습니다**(`vercel.json`이 `web/`을 정적 파일로, `/api/v1/*`를 `api/index.js` 함수로 보냄). Workers의 하위 도메인 등록이 막혔고, Vercel은 GitHub 계정으로 가입해 저장소를 연결하면 `main` 병합마다 자동 배포됩니다. 둘 다 같은 `server/src/app.js`를 씁니다. **같은 날 다시 바꿔 내 PC의 VMware 우분투 VM에 앱 서버(`server/node.js`)와 PostgreSQL을 함께 둡니다**([배포](deployment.md#우분투-vmvmware-설치-스크립트-준비됨)). Vercel·Workers 설정은 보류로 남깁니다. 기존 Pages 주소는 백업·새 주소 안내용으로 당분간 유지합니다.

MVP까지는 GitHub Pages를 그대로 씁니다. 로그인을 넣을 때는 다음 제약이 있습니다.

- GitHub 문서는 Pages 사이트를 비밀번호 같은 민감한 전송에 쓰지 말라고 안내하고, 상업용 SaaS 용도를 금지합니다. [GitHub Pages 제한](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- `github.io` 화면에서 다른 도메인의 API를 부르면 로그인 쿠키가 제3자 쿠키가 되어 Safari에서 막힐 수 있습니다. [Better Auth 쿠키 문서](https://better-auth.com/docs/concepts/cookies)
- `junho21cc.github.io`의 모든 프로젝트 사이트는 같은 출처입니다. 다른 저장소의 페이지도 이 앱의 브라우저 저장소를 읽을 수 있습니다.

| 안 | 구성 | 장점 | 단점 |
| --- | --- | --- | --- |
| **A. 권장** | Workers 한 주소에서 화면과 API 제공 | 1차 쿠키 사용, CORS 불필요, 정적 파일 요청 무료 | 주소가 바뀌어 기록 이전 필요. Pages 사용 요구와 다름 |
| B | Pages + Workers, 자체 도메인의 하위 도메인 사용 | Pages 유지, 쿠키를 같은 사이트로 처리 | 도메인 비용, CORS 관리, Pages의 민감 정보 안내는 남음 |
| C | 현재 `github.io` + Workers, 토큰 사용 | 주소 유지, 추가 비용 없음 | 토큰이 스크립트에 노출되고 저장소를 다른 프로젝트와 공유. 건강정보에 권장하지 않음 |

A를 고르면 기존 Pages 주소는 당분간 유지하면서 백업 내려받기와 새 주소 안내를 제공합니다. 정적 파일 구조가 같으므로 MVP 개발 방식은 어느 안이든 달라지지 않습니다.

## 5. 기술 선택

| 영역 | 선택 | 이유 | 검토한 대안 |
| --- | --- | --- | --- |
| 화면 | HTML, CSS, JavaScript ES 모듈 | 기존 코드를 살리고 빌드 없이 배포 | React·Vue: 상태가 복잡해지면 4단계 뒤 다시 검토 |
| 타입 검사 | JSDoc + `tsc --noEmit` | 빌드 없이 데이터 형식 오류를 발견 | 전체 TypeScript 전환 |
| 기기 저장 | IndexedDB | 트랜잭션, 날짜 색인, 전송 대기열에 적합 | `localStorage`: 전체를 한 문자열로 저장 |
| 테스트 | Node 내장 테스트, Playwright | 의존성이 적고 실제 브라우저 흐름 확인 | Vitest, Cypress |
| API | Cloudflare Workers + JavaScript ES 모듈 (5단계 구현: 라우터·인증을 직접 작성, 의존성은 Neon 드라이버 하나) | 서버 관리가 없고 무료 한도로 시작 가능. 웹과 같은 검증 함수를 그대로 씀 | Hono + TypeScript: 경로가 늘면 다시 검토 |
| DB | Neon PostgreSQL, SQL 마이그레이션 | 관계·제약·RLS 사용 가능 | D1: PostgreSQL 요구와 다름 |
| DB 연결 | `@neondatabase/serverless`의 HTTP 방식 | Neon이 Workers에서 기본으로 권장하고 여러 쿼리를 한 트랜잭션으로 묶을 수 있음 | WebSocket: 대화형 트랜잭션에만 |
| 로그인 | 아이디·비밀번호(초대 코드로 가입), bcrypt는 Neon의 pgcrypto로 계산, 세션은 해시로 보관 | Workers 무료 요금제의 CPU 10ms 한도 안에서 동작. 이메일 등 다른 개인정보를 받지 않음 | Google 로그인(2026-12-17까지의 구현), Better Auth: 공개할 때 다시 검토 |

HTTP 방식의 범위는 [Neon 드라이버 문서](https://neon.com/docs/serverless/serverless-driver)에서 확인했습니다. 라이브러리 버전은 구현할 때 고정합니다.

## 6. 운영 비용 `2026-12-14 확인`

| 서비스 | 무료 한도 | 유료 전환 |
| --- | --- | --- |
| [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) | 사이트 1GB, 월 100GB 전송(권고 한도). 공개 저장소 기준 | 비공개 저장소에서 쓰려면 유료 요금제 필요 |
| [Cloudflare Workers](https://developers.cloudflare.com/workers/platform/pricing/) | 하루 10만 요청, 요청당 CPU 10ms. 정적 파일 요청은 무료 | 계정당 월 최소 $5 |
| [Neon](https://neon.com/docs/introduction/plans) | 프로젝트당 저장 1GB, 월 100 CU-시간, 전송 5GB, 복원 6시간 | Launch는 월 최소 요금 없이 CU-시간당 $0.106, GB-월당 $0.35 |
| [식약처 식품영양성분 API](https://www.data.go.kr/data/15127578/openapi.do) | 무료, 이용 범위 제한 없음 | 호출 한도는 활용신청 때 확인 |

| 구간 | 예상 월 비용 | 가정 |
| --- | --- | --- |
| MVP | $0 | 서버 없음 |
| R2, 본인과 소수 사용자 | $0 | 무료 한도 안. Neon은 5분 동안 요청이 없으면 멈추므로 첫 요청이 느릴 수 있음 |
| R2, 복원 기간 확대 | 약 $1~5 | Neon Launch, 월 10~40 CU-시간과 1GB 이하로 계산한 추정 |
| 유료 Workers까지 사용 | 약 $6~10 | 위 금액 + Workers $5 |

세금, 환율, 도메인 비용은 뺐습니다. 무료 한도를 넘었을 때의 동작도 서비스마다 다릅니다. Workers는 요청을 거부하고 Neon은 컴퓨트를 멈추므로, 앱은 이때도 기기에 계속 저장해야 합니다.

Neon의 아시아·태평양 리전은 싱가포르와 시드니이며 서울은 없습니다. 프로젝트를 만든 뒤에는 리전을 바꿀 수 없습니다. 한국에서 가까운 싱가포르를 권장하고, 건강정보가 국외에 저장된다는 점을 동의 화면에 알립니다. [Neon 리전](https://neon.com/docs/introduction/regions)

## 7. 저장과 동기화 `구현됨`

1. 입력이 멈추고 0.5초 뒤 IndexedDB에 저장하고 상태를 `저장됨`으로 바꿉니다.
2. 로그인 상태면 같은 트랜잭션에서 전송 대기열에 작업을 추가합니다.
3. 온라인일 때 작업 ID와 마지막으로 본 버전을 함께 보냅니다.
4. 서버는 작업 ID로 중복을 걸러내고, 버전이 다르면 `409`와 서버 값을 돌려줍니다.
5. 서로 다른 필드의 변경은 합칩니다. 같은 필드가 다르면 두 값을 보여 주고 사용자가 고릅니다.

구현(`web/src/services/sync.js`, `server/src/sync.js`): 기록 단위는 하루 기록, `meta`, 계획 목록이고 필드마다 마지막으로 바뀐 revision을 둡니다. 앱은 필드마다 서버 값을 확인한 revision을 기억했다가 보낼 때 기준으로 씁니다. 순서는 항상 보내기 → 받기이고, 받을 때 아직 보내지 않았거나 충돌 중인 필드는 덮지 않습니다. 입력 2초 뒤, 1분마다, 다시 연결되거나 앱으로 돌아올 때 동기화합니다.

실패하면 간격을 늘려 가며 재시도하고, 인증 만료와 입력 오류는 자동 재시도하지 않습니다. 화면에는 `기기에 저장됨`과 `동기화됨`을 나누어 표시합니다. 필드별 병합과 버전 확인은 `feature/neon-sync`의 방식을 이어받되, 전체 기록을 JSON 하나로 저장하는 구조와 ChatGPT Sites 헤더 인증은 가져오지 않습니다.

## 8. 배포 흐름 `설계`

- Pull Request: 형식 검사, 단위 테스트, 브라우저 테스트
- `main`: 같은 검사를 통과한 뒤 배포
- DB 변경: 개발 브랜치에 적용 → 확인 → 승인 후 운영 적용. 열 삭제는 추가·이전·제거로 나눔
- 비밀 값: VM의 `/etc/haru/haru.env`(권한 640)와 GitHub 비밀 저장소에만 보관. Cloudflare·Vercel은 보류

## 9. 목표 구조 (2027 재설계) `설계 · 결정 D6`

통합 지시서의 식품·지출·재고·예산을 더해도 **개인 개발자가 혼자 운영할 수 있는 크기**를 지키는 것이 원칙입니다.

```mermaid
flowchart LR
  subgraph Browser[브라우저]
    UI[ui/ 화면] --> ACT[actions/ 저장·검증]
    ACT --> DOM[domain/ 순수 계산<br/>영양·추천·원가·재고·예산·통계]
    ACT --> IDB[(IndexedDB<br/>days · kv · items)]
    IDB --> SYNC[services/sync]
  end
  subgraph VM[우분투 VM]
    CADDY[Caddy HTTPS] --> NODE[Node 서버]
    NODE --> PG[(PostgreSQL<br/>records · sync_ops · food_cache)]
    NODE -. 서비스 키 .-> MFDS[식약처 식품영양성분 API]
  end
  SYNC <--> CADDY
```

### 저장 방식 결정 D6 (2026-12-21 결정: A안)

| 안 | 내용 | 장점 | 단점 |
| --- | --- | --- | --- |
| **A. 엔티티 문서 + 이벤트 (권장)** | 지금의 동기화 구조를 유지하고, 새 영역은 `items` 저장소에 `{종류}:{uuid}` 문서로 둠(거래, 거래 품목, 식품, 재고 배치, 재고 변동, 레시피, 예산 등). 재고·잔액 같은 **현재 상태는 저장하지 않고 이벤트에서 계산** | 오프라인 기록 유지, 서버 코드 거의 그대로, 중복 차감 없음(같은 uuid는 한 번만) | 서버 SQL 집계가 불편. 데이터가 수만 건을 넘으면 계산 캐시 필요 |
| B. 서버 관계형 표 + REST | 지시서 23절의 표를 그대로 만들고 서버가 무결성 보장 | 외래 키·트랜잭션으로 무결성, SQL 분석 쉬움 | 오프라인 기록 포기 또는 표마다 충돌 처리, API와 코드가 약 3배 |
| C. 혼합 | 개인 기록은 A, 공용 자료(식품 캐시, 카탈로그)는 서버 표 | A의 장점 + 공용 검색 | 두 방식 공존 |

**2026-12-21 사용자 결정: A를 기본으로 하고 공용 식품 캐시만 서버 표(C의 일부).** [database.md](database.md#2-erd-초안)의 ERD는 **논리 모델**로 유지하고, 엔티티 문서의 필드를 표의 열과 1:1로 맞춥니다. 나중에 서버 분석이 필요해지면 문서를 표로 옮기는 일은 기계적인 변환입니다.

### 무결성을 지키는 규칙

1. **사건은 고치지 않고 덧붙입니다.** 재고 변동·거래 품목은 만든 뒤 바꾸지 않고, 수정은 "취소 사건 + 새 사건"으로 남깁니다. 두 기기가 같은 값을 동시에 고치는 충돌이 생기지 않습니다.
2. **ID는 기기가 만듭니다(UUID).** 같은 요청을 여러 번 보내도 같은 키라 한 번만 저장됩니다. 섭취 기록에서 생긴 재고 차감은 `consume:{섭취 ID}:{배치 ID}` 같은 결정적 ID를 써서 다시 저장해도 중복되지 않습니다.
3. **현재 상태는 계산값입니다.** 남은 재고 = Σ변동, 남은 재고 가치 = Σ(변동 × 배치 단가), 예산 사용액 = Σ거래. 저장된 합계가 없으니 어긋날 합계도 없습니다.
4. **지우기는 표시(tombstone)입니다.** `deleted: true`로 동기화하고, 과거 통계·원가는 지운 시점 이후에만 영향을 받습니다.
5. **값은 기록할 때 복사합니다.** 섭취한 영양값, 결제 금액, 배치 단가는 원본(식품 정보, 가격 이력)이 바뀌어도 그대로입니다.

### 모듈 배치

| 위치 | 새로 둘 것 |
| --- | --- |
| `domain/` | `units.js`(단위 변환), `food.js`(영양 비례 계산), `ledger.js`(거래·분할·이체), `budget.js`, `inventory.js`(배치·차감·원가), `shopping.js`, `recipe.js`, 추천 모듈(`recommend-diet.js` 등) |
| `actions/` | `main.js`에서 영역별 저장·검증 동작을 나눔. 6-0: `context.js`(main이 채우는 공용 기능), `items.js`(엔티티 저장), `environment.js`(운동 환경). 이후 `money.js`, `pantry.js` 등 |
| `ui/` | `money-view.js`(생활비), `pantry-view.js`(재고·장보기), `food-db-view.js` |
| `storage/` | IndexedDB 버전 2(6-0): `items` 저장소(키 `{종류}:{id}`). 종류별 색인은 문서 수가 늘면 더함. 다른 탭이 예전 버전으로 열어 두면 기다리며 안내(로컬 저장소로 바꾸지 않음) |
| `server/` | `food-search.js`(공공 API 대리 호출과 캐시). 개인 기록은 기존 `/sync`로 |
| `db/` | `002_items.sql`(6-0): `records.kind`에 `item` 추가, 키 형식 확장. `food_cache` 표는 대리 검색을 만드는 6-3에서 |

### 바꾸지 않는 것

- 빌드 도구·프레임워크 도입: 화면 수가 늘어도 모듈 분리로 감당 가능하다고 판단합니다. 화면 상태가 복잡해지는 6단계 후반에 다시 검토합니다.
- 외부 클라우드: 개인정보·건강정보·지출은 VM 밖으로 보내지 않습니다. 공공 API에는 **검색어만** 보냅니다.
- AI: 모든 추천은 규칙 기반 순수 함수로 먼저 만들고, AI는 같은 입력·출력 형식을 따르는 선택 모듈로만 붙입니다.

