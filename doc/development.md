# 로컬 개발

저장소 루트에서 Python의 HTTP 서버로 `web/`을 엽니다.

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
```

Windows에서 Python 런처를 사용한다면 같은 명령에서 `python3` 대신 `py`를 사용합니다. 브라우저에서 [로컬 앱](http://127.0.0.1:8080/)을 엽니다.

| 위치 | 수정할 내용 |
| --- | --- |
| `web/index.html` | HTML 진입점, 리소스 로딩 순서, 서비스 워커 등록 |
| `web/manifest.webmanifest` | 홈 화면에 추가할 때 쓰는 이름, 아이콘, 표시 방식 |
| `web/sw.js` | 앱 파일을 기기에 보관해 오프라인에서 열기. 온라인이면 항상 새 파일을 먼저 받음 |
| `web/icons/` | 홈 화면과 브라우저 탭 아이콘 |
| `web/src/main.js` | 시작, 저장, 이벤트 처리, 백업과 복원 |
| `web/src/state.js` | 화면이 함께 쓰는 상태. 계획 버전으로 날짜 축을 만듦 |
| `web/src/domain/` | 날짜·기록 계산, 저장 형식 변환, 영양 계산과 건강 확인, 운동 사전·계획 버전·추천. 테스트 대상 |
| `web/src/storage/store.js` | IndexedDB 저장소 |
| `web/src/ui/` | 화면 HTML과 도우미 |
| `web/src/config.js` | 브라우저에서 읽는 기본 설정 |
| `web/src/data/plan-2027.js` | 운동 일정과 자세 가이드, 식단, 장보기, 예산 예시 |
| `test/` | 단위 테스트와 가상 기록 |
| `web/src/styles.css` | 화면 레이아웃과 스타일 |

## 기존 기록과 개인 설정

브라우저 기록은 주소의 프로토콜, 호스트, 포트에 묶입니다. 기존 기록을 계속 쓰려면 같은 브라우저 프로필에서 기존 주소로 실행합니다. 로컬 주소에서 GitHub Pages 주소로 옮길 때는 분석 화면에서 백업을 내려받고 새 주소에서 복원합니다. 건강·지출 기록이 들어 있는 백업은 개인 공간에 보관합니다.

기존 서식과 같은 탭 ID를 가진 구글 시트에 연결하려면 `web/config.local.js`에 `window.HARU_SHEET_ID`를 설정합니다. 로컬 `web/index.html`에서 `src/config.js` 스크립트 바로 뒤에 `<script src="config.local.js"></script>`를 추가합니다. 개인 스크립트와 이를 불러오는 로컬 HTML 변경은 커밋에서 제외합니다.

## 테스트

Node.js 22 이상(개발 PC는 26 LTS)이 필요합니다. 처음 한 번 `npm ci`로 패키지(Neon 드라이버, 테스트용 PGlite)를 설치합니다.

```sh
npm ci
npm test
```

- `test/migrate.test.js`: 이전 형식 변환, 되돌리기, 두 번 이전, 백업 검증
- `test/records.test.js`: 날짜, 출석, 백업 알림, 지난 세트 기록
- `test/views.test.js`: 182일 × 6개 화면을 그려 오류, 값 누락, 인라인 이벤트가 없는지 확인
- 테스트에는 `test/fixtures.js`의 가상 기록만 쓰고 실제 백업은 커밋하지 않습니다.

### 브라우저 자동 테스트 (Playwright)

```sh
npx playwright install chromium   # 처음 한 번(테스트용 크롬, 약 150MB)
npm run test:e2e
```

`playwright.config.js`가 개발 서버를 포트 8099에 따로 띄웁니다(메모리 DB, 끝나면 사라짐). `e2e/flows.spec.js`가 테스트마다 새 계정을 만들고, 시계를 계획 기간(2027-01-05)으로 고정해 확인합니다. 운영 서버·DB는 쓰지 않습니다.

- 가입 → 체중 기록 → 새로고침해도 남음 → 새 브라우저에서 로그인하면 동기화됨
- 한 번 연 뒤 오프라인으로 새로고침해도 열리고 기록됨(서비스 워커)
- 틀린 비밀번호로는 로그인되지 않음

AdGuard처럼 브라우저 통신을 가로채는 프로그램이 있는 PC에서는 서비스 워커 보관이 되지 않아 오프라인 테스트를 건너뜁니다(이유를 출력). CI(GitHub Actions의 `e2e` 작업)에서는 건너뛰지 않으며, 실패하면 추적 파일(`playwright-traces`)을 7일 보관합니다. 단위 테스트와 브라우저 테스트가 모두 통과해야 Pages에 배포합니다.
- ES 모듈은 `file://`에서 열리지 않으므로 화면 확인은 위의 로컬 서버를 사용합니다.
- `test/api.test.js`, `test/sync.test.js`: PGlite(WASM PostgreSQL)에 `db/001_init.sql`을 적용하고 로그인, 계정 분리, RLS, 동기화 충돌, 두 기기 흐름을 확인
- `test/node-server.test.js`: PGlite를 PostgreSQL 서버처럼 띄워(pglite-socket) 마이그레이션 스크립트와 `server/node.js`를 실제 통신(pg 드라이버)으로 확인
- 화면 흐름 자동 테스트(Playwright)는 아직 없습니다.

## 서버와 동기화

```sh
node server/dev.js 8096
```

`web/`과 API를 함께 띄우고 DB는 메모리의 PGlite를 씁니다(끄면 사라짐). 처음 열면 가입·로그인 화면이 나옵니다. 초대 코드는 `dev-invite-code`입니다.

| 위치 | 내용 |
| --- | --- |
| `server/node.js`, `server/http.js` | 우분투 VM 운영 서버(로컬 PostgreSQL), Node 서버 공통 처리 |
| `deploy/ubuntu/`, `deploy/windows/` | VM 설치·업데이트·백업 스크립트, Windows 접속 설정 |
| `api/index.js`, `vercel.json` | Vercel 함수 진입점과 배포 설정(보류) |
| `server/src/worker.js` | Cloudflare Workers 진입점(보류) |
| `server/src/app.js` | 경로, Origin 검사, 동의 확인 |
| `server/src/auth.js` | 가입·로그인, 비밀번호 확인, 시도 한도, 세션 쿠키 |
| `server/src/sync.js` | 작업 적용, 충돌, 변경 내려받기 |
| `server/src/db.js` | Neon·PGlite 연결과 사용자별 RLS 설정 |
| `db/` | SQL 마이그레이션과 적용 스크립트 |
| `web/src/ui/auth-view.js` | 가입·로그인 화면 |
| `web/src/services/sync.js` | 앱의 전송 대기열, 받기, 충돌 고르기 |

## 저장소 확인

기록은 IndexedDB `haru`에 있습니다. 개발자 도구의 **Application → IndexedDB → haru**에서 `days`(날짜별 기록)와 `kv`(`meta`, `sys`)를 볼 수 있습니다. 처음 실행할 때 `localStorage["haru26-v1"]`을 옮기며 원본은 지우지 않습니다. 이전을 다시 시험하려면 `haru` 데이터베이스만 지우고 새로 고칩니다.

`index.html`의 콘텐츠 보안 정책(CSP)이 인라인 스크립트를 막습니다. 이벤트는 `onclick` 대신 `data-` 속성과 `main.js`의 이벤트 위임으로 연결합니다.

## 오프라인 캐시 확인

서비스 워커는 `http://127.0.0.1` 같은 로컬 주소와 HTTPS에서만 동작합니다. 서버를 띄운 상태에서 한 번 연 뒤, 서버를 끄거나 브라우저 개발자 도구의 오프라인 모드로 다시 열어 화면이 나오는지 확인합니다. 캐시를 비우려면 개발자 도구의 **Application → Storage → Clear site data**를 사용합니다. 이때 브라우저 기록도 함께 지워지므로 먼저 백업합니다.

PC에서 AdGuard 같은 트래픽 필터를 쓰면 로컬 서버 응답이 중간에 끊기거나 서비스 워커 캐시가 비어 보일 수 있습니다. 결과가 이상하면 필터를 끈 브라우저나 실제 휴대폰에서 다시 확인합니다.
