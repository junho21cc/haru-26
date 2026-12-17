# 배포

웹은 [배포 워크플로](../.github/workflows/pages.yml)로 GitHub Pages에 배포합니다. `main`에 `web/` 변경이 푸시되면 실행되며, Actions 화면에서 직접 실행할 수도 있습니다. 로그인·동기화가 들어간 Workers 배포는 아래 절차로 진행하며, 외부 서비스를 만들기 전에 사용자 승인을 받습니다.

## GitHub Pages

GitHub 저장소의 **Settings → Pages → Build and deployment**에서 게시 소스로 **GitHub Actions**를 선택합니다. 워크플로에서는 `web/`을 Pages 아티팩트의 루트로 업로드해 `web/index.html`이 사이트의 시작 페이지가 되게 합니다. 배포 아티팩트는 체크아웃한 커밋에서 만듭니다. [GitHub Pages 게시 소스 설정](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [사용자 지정 워크플로](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

프로젝트 사이트는 저장소 이름이 포함된 하위 경로로 제공되므로 HTML과 CSS에서 앱 리소스를 상대 경로로 참조합니다. 첫 배포 후 게시 주소에서 화면과 스타일이 로드되는지 확인합니다. [GitHub Pages 사이트 유형](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#types-of-github-pages-sites)

워크플로 파일은 `workflow` 권한이 있는 Git 인증이나 GitHub 웹 화면에서만 수정할 수 있습니다.

## Workers·Neon·Google 설정 `코드 준비됨, 서비스 미생성`

처음 한 번만 합니다. 모두 무료 한도로 시작하며([비용](architecture.md#6-운영-비용-2026-12-14-확인)), 계정 만들기와 비밀 값 입력은 사용자가 직접 합니다.

1. **Neon:** 싱가포르(`aws-ap-southeast-1`) 리전에 프로젝트를 만들고, 개발 브랜치의 연결 주소로 `DATABASE_URL=... node db/migrate.js`를 실행합니다. 리전은 나중에 바꿀 수 없습니다.
2. **Google Cloud:** OAuth 동의 화면(외부, 테스트 사용자에 본인 계정)과 웹 애플리케이션 OAuth 클라이언트를 만듭니다. 승인된 리디렉션 URI는 `https://<Workers 주소>/api/v1/auth/google/callback`입니다.
3. **Cloudflare:** `npx wrangler login` 뒤 `wrangler.toml`의 `APP_ORIGIN`(예: `https://haru.<계정>.workers.dev`)과 `GOOGLE_CLIENT_ID`를 채우고 비밀 값을 넣습니다.
   - `npx wrangler secret put DATABASE_URL` · `AUTH_SECRET`(32자 이상 무작위) · `GOOGLE_CLIENT_SECRET` · `ALLOWED_EMAILS`(허용할 Gmail, 쉼표로 구분. 공개 저장소에 남지 않도록 비밀 값으로 넣음)
4. `npx wrangler deploy`로 배포하고 로그인, 동의, 동기화, 로그아웃, 다른 계정 거부를 확인합니다.
5. 지금 쓰는 Pages 주소에서 백업을 받아 새 주소에서 복원한 뒤 동기화를 켭니다. 브라우저 기록은 주소마다 따로라 자동으로 옮겨지지 않습니다.

로컬에서는 외부 서비스 없이 `node api/dev.js`로 같은 API를 PGlite 위에서 띄웁니다([로컬 개발](development.md#서버와-동기화)).

## API와 Neon 운영 절차

로그인을 도입할 때 화면과 API를 Cloudflare Workers의 한 주소에서 제공하는 안을 권장합니다. 이유와 다른 안은 [호스팅 비교](architecture.md#4-호스팅과-주소-결정-d1)에 있습니다. 외부 서비스 생성, 유료 전환, 운영 배포는 사용자 승인을 받은 뒤 진행합니다.

1. Neon 싱가포르 리전에 개발 환경을 만들고 마이그레이션을 적용합니다.
2. Workers 개발 환경에 [비밀 값](security.md#6-비밀-값)을 등록하고 권한 테스트를 실행합니다.
3. 운영 DB의 복원 지점을 확인한 뒤 호환되는 마이그레이션을 먼저 적용합니다.
4. API와 화면을 배포하고 로그인, 저장·조회, 미인증 차단, 다른 계정 접근 차단을 확인합니다.
5. 문제가 있으면 이전 Worker 버전으로 되돌립니다. DB는 되돌리는 마이그레이션보다 추가 수정으로 복구하는 것을 우선합니다.

주소를 옮길 때는 기존 Pages를 유지하면서 백업과 새 주소 안내를 제공합니다. 브라우저 기록은 새 주소로 자동 이동하지 않습니다.
