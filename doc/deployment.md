# 배포

웹은 [배포 워크플로](../.github/workflows/pages.yml)로 GitHub Pages에 배포합니다. `main`에 `web/` 변경이 푸시되면 실행되며, Actions 화면에서 직접 실행할 수도 있습니다. GitHub Pages는 로그인·동기화 없는 공개 미리보기입니다. 로그인·동기화가 들어간 앱은 **내 PC의 우분투 VM**(로컬 PostgreSQL, `https://haru.test`)에서 운영합니다(2026-12-19 결정). Vercel·Neon과 Cloudflare Workers 설정은 보류 상태로 남겨 둡니다. 외부 서비스를 만들기 전에 사용자 승인을 받습니다.

## GitHub Pages

GitHub 저장소의 **Settings → Pages → Build and deployment**에서 게시 소스로 **GitHub Actions**를 선택합니다. 워크플로에서는 `web/`을 Pages 아티팩트의 루트로 업로드해 `web/index.html`이 사이트의 시작 페이지가 되게 합니다. 배포 아티팩트는 체크아웃한 커밋에서 만듭니다. [GitHub Pages 게시 소스 설정](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [사용자 지정 워크플로](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

프로젝트 사이트는 저장소 이름이 포함된 하위 경로로 제공되므로 HTML과 CSS에서 앱 리소스를 상대 경로로 참조합니다. 첫 배포 후 게시 주소에서 화면과 스타일이 로드되는지 확인합니다. [GitHub Pages 사이트 유형](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#types-of-github-pages-sites)

워크플로 파일은 `workflow` 권한이 있는 Git 인증이나 GitHub 웹 화면에서만 수정할 수 있습니다.

## 우분투 VM(VMware) 설치 `스크립트 준비됨`

2026-12-19 결정: 내 PC의 VMware에 우분투를 설치하고, 앱 서버와 PostgreSQL을 같은 VM에 둡니다. 기록이 PC 밖으로 나가지 않고, 이 PC의 브라우저에서만 접속합니다(VMware NAT).

| 구성 | 내용 |
| --- | --- |
| 앱 서버 | `server/node.js`(Node 22 이상), systemd `haru.service`, 127.0.0.1:3000 |
| DB | 같은 VM의 PostgreSQL. 사용자 `haru`(DB 소유자), API 역할 `haru_api`. 127.0.0.1에서만 접속 |
| HTTPS | Caddy `tls internal`(내부 인증 기관). 주소 `https://haru.test` |
| 비밀 값 | `/etc/haru/haru.env`(root:haru 640): `DATABASE_URL`(자동 생성 비밀번호), `SIGNUP_CODE`, `APP_ORIGIN`, 선택 `MFDS_API_KEY`(공공 식품 DB, 직접 한 줄 추가) |
| 백업 | `haru-backup.timer`가 매일 03:30 `pg_dump`, `/var/backups/haru/haru-날짜-시각.dump`(예: `haru-2026-12-21-110000.dump`)로 14일 보관. 배포 전 직접 실행해도 앞의 백업을 덮어쓰지 않음 |

1. **VMware Workstation Pro**(개인 무료)를 설치하고 **Ubuntu Server 24.04 LTS 이상** ISO로 VM을 만듭니다. 권장: CPU 2개, 메모리 4GB, 디스크 25GB, 네트워크 NAT. 설치 중 **Install OpenSSH server**를 켭니다.
2. VM에 로그인해 설치 스크립트를 받아 실행합니다. 초대 코드를 묻고(비우면 자동 생성), 끝나면 VM 주소를 알려 줍니다.
   ```sh
   curl -fsSLO https://raw.githubusercontent.com/junho21cc/haru-26/main/deploy/ubuntu/setup.sh
   sudo bash setup.sh
   ```
3. Windows의 **관리자 PowerShell**에서 `deploy\windows\connect-vm.ps1 -Ip <VM 주소>`를 실행합니다. 내부 루트 인증서를 등록(확인 창)하고 hosts 파일에 `haru.test`를 추가합니다.
4. 브라우저를 다시 열고 `https://haru.test`에서 초대 코드로 가입합니다.
5. 업데이트는 `main`에 병합한 뒤 VM에서 `sudo bash /opt/haru/deploy/ubuntu/update.sh`. 비밀번호 재설정은 `sudo -u haru bash -c 'set -a; . /etc/haru/haru.env; node /opt/haru/db/reset-password.js 아이디'`.

VM의 IP가 바뀌면 `connect-vm.ps1`을 새 IP로 다시 실행합니다. Firefox는 Windows 인증서 저장소를 쓰지 않으므로 Chrome·Edge를 씁니다.

### 휴대폰 접속(Tailscale) `스크립트 준비됨`

2026-12-26 결정: 휴대폰은 Tailscale(내 기기끼리만 통하는 사설망, 개인용 무료)로 접속합니다. 인터넷 공개(funnel)나 포트포워딩은 하지 않습니다.

1. VM에서 `sudo bash /opt/haru/deploy/ubuntu/phone.sh`를 실행합니다. 화면에 나오는 주소를 브라우저에서 열어 로그인하고, HTTPS를 켜라는 주소가 나오면 그것도 엽니다. 끝에 `OK  https://haru.<내 이름>.ts.net:8443`이 나옵니다.
2. 휴대폰에 Tailscale 앱을 설치해 같은 계정으로 로그인하고 그 주소를 엽니다. 하루씩에 로그인하면 동기화됩니다.
3. 서버가 갑자기 끊기지 않게 하려면 Tailscale 관리 화면의 Machines에서 `haru`의 키 만료를 끌 수 있습니다(대신 VM이 다시 로그인할 필요가 없어져 보안은 조금 약해집니다).

- `https://haru.test`는 그대로 씁니다. 서버는 `APP_ORIGIN`과 `APP_ORIGIN_EXTRA`(스크립트가 넣음) 두 주소의 요청만 받습니다.
- 443은 Caddy가 쓰므로 8443을 씁니다. 인증서는 Tailscale이 공인 인증서로 발급해 휴대폰에 따로 등록할 것이 없습니다. 기기 이름과 주소는 공개 인증서 기록에 남으므로 이름에 개인정보를 넣지 않습니다.
- 기록은 VM에만 저장됩니다. 기기 이름, 접속 정보는 Tailscale이 관리합니다. 같은 Tailscale 계정의 기기는 VM의 SSH와 Caddy 포트에도 닿으므로 다른 사람을 초대하지 않습니다.
- 끄기: `sudo bash /opt/haru/deploy/ubuntu/phone.sh off`

## Vercel·Neon 설정 `보류`

2026-12-19 결정: Cloudflare Workers의 `workers.dev` 하위 도메인 등록이 계속 막혀 Vercel로 바꿨습니다. 처음 한 번만 하며, 계정 만들기와 비밀 값 입력은 사용자가 직접 합니다.

1. **Neon:** 싱가포르(`aws-ap-southeast-1`) 리전에 프로젝트를 만들고 연결 주소로 `node db/migrate.js`를 실행합니다(PowerShell: `$env:DATABASE_URL = Read-Host` 뒤 실행). 리전은 나중에 바꿀 수 없습니다.
2. **Vercel:** GitHub 계정으로 가입하고 **Add New → Project**에서 이 저장소를 가져옵니다. 설정은 `vercel.json`이 정하므로 그대로 둡니다(정적 파일 `web/`, 함수 `api/index.js`, `/api/v1/*` 다시 쓰기).
3. **환경 변수(Settings → Environment Variables, Production만):** `DATABASE_URL`(Neon 연결 주소), `SIGNUP_CODE`(회원가입 초대 코드, 12자 이상 무작위). 미리보기 배포에는 넣지 않아 운영 DB에 닿지 않게 합니다. `APP_ORIGIN`은 선택이며 비우면 요청받은 주소를 씁니다.
4. 넣은 뒤 **Deployments → Redeploy**로 다시 배포하고 가입, 로그인, 틀린 초대 코드·비밀번호 거부, 동기화, 로그아웃을 확인합니다. 이후 `main`에 병합하면 자동으로 배포됩니다.
5. 비밀번호를 잊으면 `DATABASE_URL=... node db/reset-password.js 아이디`로 재설정합니다.
6. 지금 쓰는 Pages 주소에서 백업을 받아 새 주소에서 복원합니다. 브라우저 기록은 주소마다 따로라 자동으로 옮겨지지 않습니다.

Hobby 요금제는 개인·비상업용이고, 사이트 비밀번호 보호는 유료라 쓰지 않습니다. 대신 앱의 로그인이 가입한 사용자만 앱을 열게 합니다. 운영 주소는 공개 주소지만 로그인 전에는 가입·로그인 화면만 보입니다.

## Workers 설정 (보류)

같은 코드를 Cloudflare Workers로도 배포할 수 있습니다(`wrangler.toml`, `server/src/worker.js`).

처음 한 번만 합니다. 모두 무료 한도로 시작하며([비용](architecture.md#6-운영-비용-2026-12-14-확인)), 계정 만들기와 비밀 값 입력은 사용자가 직접 합니다.

1. **Neon:** 위와 같습니다.
2. **Cloudflare:** Workers & Pages에서 계정 하위 도메인을 정하고 `npx wrangler login`. `wrangler.toml`의 `APP_ORIGIN`(예: `https://haru.<하위도메인>.workers.dev`)을 채우고 비밀 값을 넣습니다.
   - `npx wrangler secret put DATABASE_URL` · `SIGNUP_CODE`(회원가입 초대 코드, 12자 이상 무작위)
3. `npx wrangler deploy`로 배포하고 가입, 로그인, 틀린 초대 코드·비밀번호 거부, 동기화, 로그아웃을 확인합니다.

로컬에서는 외부 서비스 없이 `node server/dev.js`로 같은 API를 PGlite 위에서 띄웁니다([로컬 개발](development.md#서버와-동기화)).

## API와 Neon 운영 절차

로그인을 도입할 때 화면과 API를 Cloudflare Workers의 한 주소에서 제공하는 안을 권장합니다. 이유와 다른 안은 [호스팅 비교](architecture.md#4-호스팅과-주소-결정-d1)에 있습니다. 외부 서비스 생성, 유료 전환, 운영 배포는 사용자 승인을 받은 뒤 진행합니다.

1. Neon 싱가포르 리전에 개발 환경을 만들고 마이그레이션을 적용합니다.
2. Workers 개발 환경에 [비밀 값](security.md#6-비밀-값)을 등록하고 권한 테스트를 실행합니다.
3. 운영 DB의 복원 지점을 확인한 뒤 호환되는 마이그레이션을 먼저 적용합니다.
4. API와 화면을 배포하고 로그인, 저장·조회, 미인증 차단, 다른 계정 접근 차단을 확인합니다.
5. 문제가 있으면 이전 Worker 버전으로 되돌립니다. DB는 되돌리는 마이그레이션보다 추가 수정으로 복구하는 것을 우선합니다.

주소를 옮길 때는 기존 Pages를 유지하면서 백업과 새 주소 안내를 제공합니다. 브라우저 기록은 새 주소로 자동 이동하지 않습니다.
