// 가입·로그인 화면 (결정 D2 변경 2026-12-17). 서버가 있는 주소에서는 로그인한 사용자만 앱을 엽니다.
// form은 비밀번호 관리자가 알아보게 하려고 씁니다. 제출은 main.js가 막고 fetch로 보냅니다(CSP form-action 'none').
import { S } from '../state.js'

/**
 * 동의 문구. 서버가 알려 준 보관 위치(S.server.location)에 맞춥니다(결정 D14).
 *  local: 운영자 PC의 우분투 서버(국내)  neon: Neon(싱가포르)·Cloudflare(보류 중인 배포)
 * 두 번째 항목의 저장 이름은 예전 그대로 overseas입니다.
 */
export const CONSENTS = {
  health: '건강정보(체중·체성분·운동·식단·통증 기록)를 서버에 보관하는 데 동의해요. 개인정보 보호법의 민감정보예요.',
  place: {
    local: '기록이 이 서비스 운영자의 PC 안 우분투 서버(국내)에 보관되는 데 동의해요. 외부 클라우드나 국외로 보내지 않아요.',
    neon: '기록이 Neon(싱가포르)의 데이터베이스와 Cloudflare를 거쳐 국외에서 처리되는 데 동의해요.',
  },
}
export const placeText = () => CONSENTS.place[S.server.location === 'neon' ? 'neon' : 'local']
export const consentBoxes = (c = {}, v = null) => `<label class=ask><input type=checkbox id=consent-health ${v && c.health?.version === v ? 'checked' : ''}>${CONSENTS.health}</label>
<label class=ask><input type=checkbox id=consent-overseas ${v && c.overseas?.version === v ? 'checked' : ''}>${placeText()}</label>`

const LOGO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6.5 6.5h11M6.5 17.5h11M3 9v6M21 9v6M6 6v12M18 6v12"/></svg>'

export function gate() {
  const head = `<header><b>${LOGO}하루씩</b></header>`
  if (S.server.available === null && !S.server.offline) return head + '<div class=card><p class=sub>로그인 상태를 확인하는 중이에요.</p></div>'
  if (S.server.offline) return head + `<div class=card><p>인터넷에 연결한 뒤 로그인해 주세요.</p><p class=sub>이 기기에서 한 번 로그인하면 다음부터는 연결이 없어도 열려요.</p><button class="primary wide" data-action="auth-retry">다시 확인</button></div>`
  const up = S.auth.mode === 'signup'
  return head + `<form id=gate class=card autocomplete=on novalidate>
<h1>${up ? '회원가입' : '로그인'}</h1>
<p class=sub>${up ? '초대 코드를 받은 사람만 가입할 수 있어요.' : '가입한 사용자만 쓸 수 있어요.'}</p>
<label class=field>아이디<input id=auth-id name=username autocomplete=username autocapitalize=none spellcheck=false maxlength=20 required></label>
<small>영문 소문자·숫자·밑줄(_)로 4~20자</small>
<label class=field>비밀번호<input id=auth-pw name=password type=password autocomplete=${up ? 'new-password' : 'current-password'} maxlength=72 required></label>
${up ? `<small>10자 이상. 아이디를 넣지 마세요.</small>
<label class=field>비밀번호 확인<input id=auth-pw2 type=password autocomplete=new-password maxlength=72 required></label>
<label class=field>초대 코드<input id=auth-code autocomplete=off autocapitalize=none spellcheck=false required></label>
${consentBoxes()}
<p class=sub>동의는 내 정보 화면에서 언제든 철회할 수 있어요. 철회하면 서버로 더 보내지 않아요.</p>` : ''}
<p id=auth-error class=sub role=alert></p>
<button class="primary wide" type=submit>${up ? '가입하고 시작' : '로그인'}</button>
<button class="soft wide" type=button data-action="auth-mode">${up ? '이미 계정이 있어요 · 로그인' : '초대 코드가 있어요 · 회원가입'}</button>
<p class=sub>비밀번호를 찾는 기능은 없어요. 잊어버리면 관리자가 재설정해야 해요.</p>
</form>`
}
