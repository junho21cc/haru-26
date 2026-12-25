#!/usr/bin/env bash
# 휴대폰에서도 앱을 열 수 있게 Tailscale(내 기기끼리만 통하는 사설망)로 연결합니다. 여러 번 실행해도 됩니다.
#   sudo bash /opt/haru/deploy/ubuntu/phone.sh        # 켜기
#   sudo bash /opt/haru/deploy/ubuntu/phone.sh off    # 끄기(haru.test는 그대로)
# 하는 일: Tailscale 설치·로그인 주소 표시 → 이 서버를 내 기기에만 HTTPS로 연결 → 앱이 그 주소를 받도록 설정
# 인터넷 공개(funnel)나 포트포워딩은 하지 않습니다. 443은 Caddy가 쓰므로 8443을 씁니다.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "sudo로 실행하세요: sudo bash $0"; exit 1; }
ENV_FILE=/etc/haru/haru.env
PHONE_PORT=8443
[ -f "$ENV_FILE" ] || { echo "$ENV_FILE 이 없어요. setup.sh를 먼저 실행하세요."; exit 1; }

# 추가 주소 한 줄만 바꾸고 나머지 설정과 권한(root:haru 640)은 그대로 둡니다. 빈 값이면 줄을 지웁니다.
set_origin() {
  local tmp; tmp="$(mktemp /etc/haru/.haru.env.XXXXXX)"
  { grep -v '^APP_ORIGIN_EXTRA=' "$ENV_FILE" || true; } > "$tmp"
  if [ -n "$1" ]; then echo "APP_ORIGIN_EXTRA=$1" >> "$tmp"; fi
  chown root:haru "$tmp"; chmod 640 "$tmp"; mv "$tmp" "$ENV_FILE"
  systemctl restart haru
  for _ in $(seq 1 20); do curl -fsS http://127.0.0.1:3000/api/v1/health >/dev/null 2>&1 && return 0; sleep 0.5; done
  echo "앱 서버가 응답하지 않아요: journalctl -u haru -n 50"; exit 1
}

if [ "${1:-}" = off ]; then
  tailscale serve --https="$PHONE_PORT" off || true
  set_origin ""
  echo "휴대폰 접속을 껐어요. Tailscale까지 끄려면: sudo tailscale down"
  exit 0
fi

echo "1/4 Tailscale 설치"
command -v tailscale >/dev/null || curl -fsSL https://tailscale.com/install.sh | sh
systemctl enable --now tailscaled >/dev/null 2>&1

field() { tailscale status --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{let j={};try{j=JSON.parse(s)}catch{};console.log(process.argv[1]==="name"?String(j.Self?.DNSName||"").replace(/\.$/,""):j.BackendState||"")})' "$1" || true; }

echo "2/4 로그인 (아래에 주소가 나오면 PC나 휴대폰 브라우저에서 열어 로그인하세요)"
if [ "$(field state)" != Running ]; then tailscale up --hostname=haru --accept-dns=false; fi
name="$(field name)"
case "$name" in *.ts.net) ;; *) echo "주소를 못 찾았어요. Tailscale 관리 화면의 DNS에서 MagicDNS를 켠 뒤 다시 실행하세요."; exit 1;; esac

echo "3/4 HTTPS 연결 (켜기 주소가 나오면 브라우저에서 열어 HTTPS를 켜 주세요)"
tailscale serve --bg --https="$PHONE_PORT" http://127.0.0.1:3000

echo "4/4 앱이 새 주소를 받도록 설정"
set_origin "https://${name}:${PHONE_PORT}"

echo
echo "OK  https://${name}:${PHONE_PORT}"
echo "휴대폰에 Tailscale 앱을 설치하고 같은 계정으로 로그인한 뒤 이 주소를 여세요."
