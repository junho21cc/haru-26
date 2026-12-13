# 로컬 개발

저장소 루트에서 Python의 HTTP 서버로 `web/`을 엽니다.

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
```

Windows에서 Python 런처를 사용한다면 같은 명령에서 `python3` 대신 `py`를 사용합니다. 브라우저에서 [로컬 앱](http://127.0.0.1:8080/)을 엽니다.

| 위치 | 수정할 내용 |
| --- | --- |
| `web/index.html` | HTML 진입점과 리소스 로딩 순서 |
| `web/src/app.js` | 화면 렌더링, 기록 입력, 백업과 복원 |
| `web/src/config.js` | 브라우저에서 읽는 기본 설정 |
| `web/src/data.js` | 운동 일정과 자세 가이드, 식단, 장보기, 예산 예시 |
| `web/src/styles.css` | 화면 레이아웃과 스타일 |

## 기존 기록과 개인 설정

브라우저 기록은 주소의 프로토콜, 호스트, 포트에 묶입니다. 기존 기록을 계속 쓰려면 같은 브라우저 프로필에서 기존 주소로 실행합니다. 로컬 주소에서 GitHub Pages 주소로 옮길 때는 분석 화면에서 백업을 내려받고 새 주소에서 복원합니다. 건강·지출 기록이 들어 있는 백업은 개인 공간에 보관합니다.

기존 서식과 같은 탭 ID를 가진 구글 시트에 연결하려면 `web/config.local.js`에 `window.HARU_SHEET_ID`를 설정합니다. 로컬 `web/index.html`에서 `src/config.js` 스크립트 바로 뒤에 `<script src="config.local.js"></script>`를 추가합니다. 개인 스크립트와 이를 불러오는 로컬 HTML 변경은 커밋에서 제외합니다.
