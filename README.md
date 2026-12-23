# Haru · 하루씩

신체 정보, 목표, 운동 환경, 식습관, 예산을 바탕으로 운동·식단 계획을 세우고, 매일의 실천과 지출을 기록하고, 통계와 맞춤 제안으로 계획을 고쳐 가는 개인 건강·생활 관리 웹앱입니다. 2027년 1월 1일부터 7월 1일까지의 26주 계획으로 시작하며, [로드맵](doc/roadmap.md)에 따라 기능을 넓혀 갑니다.

## 주요 기능

- **운동**: 운동 환경에 맞춘 계획 추천과 계획 버전, 세트 기록, 휴식 타이머, 증량 제안, 대체 운동
- **식단**: 끼니별 계획대로·바꿔 먹음, 내 식품(상세 영양·단위 환산·알레르기 표시), 내 식단(주간 반복), 레시피, 식단 추천과 더 싼 대체 식품
- **재고·장보기**: 식재료 묶음과 소비기한, 먹으면 재고 자동 차감, 식단과 재고로 장보기 목록
- **지출**: 거래(분할·이체·환불), 카테고리, 예산과 반복 결제
- **분석**: 출석률·식단 실천율·영양·식비·재고 통계, 최근 4주 기록으로 맞춤 제안

## 운영 방식

| 구분 | 주소 | 내용 |
| --- | --- | --- |
| **운영(기본)** | `https://haru.test` | 내 PC의 VMware **우분투 VM**에서 앱 서버(Node)와 **로컬 PostgreSQL**을 함께 운영합니다. 초대 코드로 가입한 사용자만 로그인하고, 기록은 기기(IndexedDB)에 먼저 저장한 뒤 VM의 DB와 동기화합니다. 기록이 PC 밖으로 나가지 않습니다(이 PC의 브라우저에서만 접속). |
| 공개 미리보기 | [GitHub Pages](https://junho21cc.github.io/haru-26/) | `main`에 병합하면 자동 배포됩니다. 로그인·동기화 없이 브라우저에만 저장하는 화면 미리보기입니다. |
| 보류 | Vercel·Neon, Cloudflare Workers | 코드(`api/`, `vercel.json`, `wrangler.toml`)는 남아 있지만 운영에 쓰지 않습니다. |

VM 설치·업데이트·백업 절차는 [배포 문서](doc/deployment.md#우분투-vmvmware-설치-스크립트-준비됨)에 있습니다. 새 버전은 `main`에 병합한 뒤 VM에서 백업을 받고 업데이트합니다.

```sh
sudo bash /opt/haru/deploy/ubuntu/backup.sh
sudo bash /opt/haru/deploy/ubuntu/update.sh
```

## 개발

Node 22 이상이 필요합니다.

```sh
npm install
npm test                      # 단위 테스트(node:test)
npm run test:e2e              # 브라우저 자동 테스트(Playwright). 처음 한 번 npx playwright install chromium
node server/dev.js 8096       # 개발 서버: 앱 + API + 메모리 DB(PGlite). 운영 DB와 분리된 테스트 데이터
```

화면만 볼 때는 빌드 없이 정적 파일로도 실행됩니다(로그인·동기화 없음).

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
```

DB 접속 정보, 초대 코드, API 키는 VM의 `/etc/haru/haru.env` 같은 환경 변수로만 관리하고 저장소에 넣지 않습니다.

## 폴더 구조

```text
web/                앱(빌드 없는 ES 모듈)
├── index.html      진입점
└── src/            domain(계산·규칙) · actions(동작·저장) · ui(화면) · storage · services
server/             API 서버(node.js 운영, dev.js 개발용)
db/                 PostgreSQL 마이그레이션과 관리 스크립트
deploy/ubuntu/      VM 설치(setup.sh)·업데이트·백업, systemd, Caddy
deploy/windows/     Windows에서 VM 연결(인증서·hosts)
test/               단위 테스트
doc/                개발 문서
til/                날짜별 학습 기록
study/              학습 문제와 학습 결과(개발 진도와 따로 관리)
```

문서 목록과 개발 순서는 [개발 문서](doc/README.md)에, 변경 내역은 [변경 기록](doc/changelog.md)에 있습니다. 학습 진도는 [study/README.md](study/README.md)에서 따로 관리합니다.
