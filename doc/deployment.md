# 배포

웹은 [배포 워크플로](../.github/workflows/pages.yml)로 GitHub Pages에 배포합니다. `main`에 `web/` 변경이 푸시되면 실행되며, Actions 화면에서 직접 실행할 수도 있습니다. API 호스팅과 Neon 연결은 구현 예정입니다.

## GitHub Pages

GitHub 저장소의 **Settings → Pages → Build and deployment**에서 게시 소스로 **GitHub Actions**를 선택합니다. 워크플로에서는 `web/`을 Pages 아티팩트의 루트로 업로드해 `web/index.html`이 사이트의 시작 페이지가 되게 합니다. 배포 아티팩트는 체크아웃한 커밋에서 만듭니다. [GitHub Pages 게시 소스 설정](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [사용자 지정 워크플로](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

프로젝트 사이트는 저장소 이름이 포함된 하위 경로로 제공되므로 HTML과 CSS에서 앱 리소스를 상대 경로로 참조합니다. 첫 배포 후 게시 주소에서 화면과 스타일이 로드되는지 확인합니다. [GitHub Pages 사이트 유형](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#types-of-github-pages-sites)

## API와 Neon

API를 별도의 HTTPS 실행 환경에 배포하고, 해당 환경에 `DATABASE_URL`을 비밀 환경 변수로 설정합니다. 웹에는 공개 설정으로 API 주소를 넣습니다. [Neon 연결 문서](https://neon.com/docs/connect/connect-from-any-app)

개발용 Neon 환경에서 스키마 변경을 확인한 뒤 운영 환경에 적용합니다. 웹과 API의 출처가 다르면 API의 CORS 설정에 실제 웹 출처를 등록합니다. 배포 후 로그인, 기록 저장·조회와 미인증 요청 차단을 확인합니다.
