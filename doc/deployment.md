# 배포

웹은 [배포 워크플로](../.github/workflows/pages.yml)로 GitHub Pages에 배포합니다. `main`에 `web/` 변경이 푸시되면 실행되며, Actions 화면에서 직접 실행할 수도 있습니다. API 호스팅과 Neon 연결은 구현 예정입니다.

## GitHub Pages

GitHub 저장소의 **Settings → Pages → Build and deployment**에서 게시 소스로 **GitHub Actions**를 선택합니다. 워크플로에서는 `web/`을 Pages 아티팩트의 루트로 업로드해 `web/index.html`이 사이트의 시작 페이지가 되게 합니다. 배포 아티팩트는 체크아웃한 커밋에서 만듭니다. [GitHub Pages 게시 소스 설정](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [사용자 지정 워크플로](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

프로젝트 사이트는 저장소 이름이 포함된 하위 경로로 제공되므로 HTML과 CSS에서 앱 리소스를 상대 경로로 참조합니다. 첫 배포 후 게시 주소에서 화면과 스타일이 로드되는지 확인합니다. [GitHub Pages 사이트 유형](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#types-of-github-pages-sites)

워크플로 파일은 `workflow` 권한이 있는 Git 인증이나 GitHub 웹 화면에서만 수정할 수 있습니다.

## API와 Neon `설계`

로그인을 도입할 때 화면과 API를 Cloudflare Workers의 한 주소에서 제공하는 안을 권장합니다. 이유와 다른 안은 [호스팅 비교](architecture.md#4-호스팅과-주소-미결정-d1)에 있습니다. 외부 서비스 생성, 유료 전환, 운영 배포는 사용자 승인을 받은 뒤 진행합니다.

1. Neon 싱가포르 리전에 개발 환경을 만들고 마이그레이션을 적용합니다.
2. Workers 개발 환경에 [비밀 값](security.md#6-비밀-값)을 등록하고 권한 테스트를 실행합니다.
3. 운영 DB의 복원 지점을 확인한 뒤 호환되는 마이그레이션을 먼저 적용합니다.
4. API와 화면을 배포하고 로그인, 저장·조회, 미인증 차단, 다른 계정 접근 차단을 확인합니다.
5. 문제가 있으면 이전 Worker 버전으로 되돌립니다. DB는 되돌리는 마이그레이션보다 추가 수정으로 복구하는 것을 우선합니다.

주소를 옮길 때는 기존 Pages를 유지하면서 백업과 새 주소 안내를 제공합니다. 브라우저 기록은 새 주소로 자동 이동하지 않습니다.
