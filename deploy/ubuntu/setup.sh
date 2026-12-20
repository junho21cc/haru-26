#!/usr/bin/env bash
# 하루씩을 우분투(24.04 LTS 이상) VM에 설치합니다. 여러 번 실행해도 됩니다(이미 있는 설정은 그대로 둠).
#   curl -fsSLO https://raw.githubusercontent.com/junho21cc/haru-26/main/deploy/ubuntu/setup.sh
#   sudo bash setup.sh            # 주소를 바꾸려면: sudo DOMAIN=haru.test bash setup.sh
#
# 설치하는 것
#   PostgreSQL(같은 VM, 127.0.0.1에서만 접속) · Node.js 22 이상 · Caddy(HTTPS, 내부 인증서)
#   /opt/haru(코드) · /etc/haru/haru.env(비밀 값, root:haru 640) · haru.service · 매일 DB 백업
set -euo pipefail

DOMAIN="${DOMAIN:-haru.test}"
REPO="${REPO:-https://github.com/junho21cc/haru-26.git}"
APP=/opt/haru
ENV_FILE=/etc/haru/haru.env

say() { printf '\n\033[1;32m== %s\033[0m\n' "$*"; }
[ "$(id -u)" -eq 0 ] || { echo "sudo로 실행하세요: sudo bash $0"; exit 1; }
. /etc/os-release
[ "${ID:-}" = ubuntu ] || echo "주의: 우분투가 아니에요(${PRETTY_NAME:-알 수 없음}). 계속 진행합니다."
export DEBIAN_FRONTEND=noninteractive

say "1/8 기본 패키지"
apt-get update -qq
apt-get install -y -qq ca-certificates curl gnupg git openssl postgresql caddy >/dev/null

say "2/8 Node.js (22 이상)"
node_major() { command -v node >/dev/null && node -p 'process.versions.node.split(".")[0]' || echo 0; }
if [ "$(node_major)" -lt 22 ]; then
  apt-get install -y -qq nodejs npm >/dev/null 2>&1 || true
fi
if [ "$(node_major)" -lt 22 ]; then
  # 우분투 기본 nodejs가 오래되면 NodeSource 공식 저장소(서명 확인)에서 24.x를 설치합니다.
  install -d -m 755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
  apt-get update -qq
  apt-get install -y -qq nodejs >/dev/null
fi
echo "node $(node -v), npm $(npm -v)"

say "3/8 앱 코드 ($APP)"
id haru >/dev/null 2>&1 || useradd --system --home-dir /nonexistent --shell /usr/sbin/nologin haru
if [ -d "$APP/.git" ]; then
  git -C "$APP" fetch --quiet origin main && git -C "$APP" reset --quiet --hard origin/main
else
  git clone --quiet --depth 1 "$REPO" "$APP"
fi
cd "$APP"
npm ci --omit=dev --no-audit --no-fund --loglevel=error
echo "코드: $(git log --oneline -1)"

say "4/8 PostgreSQL 사용자와 DB"
install -d -m 750 -o root -g haru /etc/haru
if [ ! -f "$ENV_FILE" ]; then
  DB_PASS="$(openssl rand -hex 24)"
  echo
  read -r -s -p "회원가입 초대 코드(12자 이상, 비우면 자동 생성): " CODE </dev/tty || CODE=""
  echo
  if [ -z "$CODE" ]; then CODE="$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-20)"; NEW_CODE=1; fi
  [ ${#CODE} -ge 12 ] || { echo "초대 코드는 12자 이상이어야 해요."; exit 1; }
  sudo -u postgres psql -q -v ON_ERROR_STOP=1 -v pass="$DB_PASS" <<'SQL'
SELECT 'CREATE ROLE haru LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'haru') \gexec
ALTER ROLE haru WITH LOGIN PASSWORD :'pass';
SELECT 'CREATE DATABASE haru OWNER haru' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'haru') \gexec
SELECT 'CREATE ROLE haru_api NOLOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'haru_api') \gexec
GRANT haru_api TO haru WITH ADMIN OPTION;
SQL
  umask 027
  cat > "$ENV_FILE" <<ENV
DATABASE_URL=postgresql://haru:${DB_PASS}@127.0.0.1:5432/haru
SIGNUP_CODE=${CODE}
APP_ORIGIN=https://${DOMAIN}
PORT=3000
HOST=127.0.0.1
NODE_ENV=production
ENV
  chown root:haru "$ENV_FILE"; chmod 640 "$ENV_FILE"
  unset DB_PASS
  echo "비밀 값을 $ENV_FILE 에 저장했어요(root와 haru만 읽기)."
else
  echo "$ENV_FILE 이 이미 있어 그대로 써요."
fi

say "5/8 DB 마이그레이션"
sudo -u haru bash -c "set -a; . $ENV_FILE; cd $APP && node db/migrate.js"

say "6/8 앱 서버(haru.service)"
install -m 644 "$APP/deploy/ubuntu/haru.service" /etc/systemd/system/haru.service
cat > /etc/systemd/system/haru-backup.service <<UNIT
[Unit]
Description=haru daily database backup
[Service]
Type=oneshot
ExecStart=/bin/bash $APP/deploy/ubuntu/backup.sh
UNIT
cat > /etc/systemd/system/haru-backup.timer <<UNIT
[Unit]
Description=haru daily database backup
[Timer]
OnCalendar=*-*-* 03:30:00
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now haru >/dev/null 2>&1
systemctl restart haru
systemctl enable --now haru-backup.timer >/dev/null 2>&1
for i in $(seq 1 20); do curl -fsS http://127.0.0.1:3000/api/v1/health >/dev/null 2>&1 && break; sleep 0.5; done
curl -fsS http://127.0.0.1:3000/api/v1/health && echo || { echo "앱 서버가 응답하지 않아요: journalctl -u haru -n 50"; exit 1; }

say "7/8 HTTPS(Caddy, 주소 https://$DOMAIN)"
install -d -m 755 /srv/haru-public  # /etc/haru(750)는 caddy가 못 들어가므로 공개 파일은 따로 둠
sed "s/haru\.test/${DOMAIN}/g" "$APP/deploy/ubuntu/Caddyfile" > /etc/caddy/Caddyfile
systemctl enable caddy >/dev/null 2>&1
systemctl restart caddy
ROOT_CRT=/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt
for i in $(seq 1 30); do [ -f "$ROOT_CRT" ] && break; curl -sk "https://127.0.0.1/" -H "Host: $DOMAIN" >/dev/null 2>&1 || true; sleep 1; done
if [ -f "$ROOT_CRT" ]; then install -m 644 "$ROOT_CRT" /srv/haru-public/haru-root.crt; else echo "루트 인증서를 아직 못 찾았어요. 잠시 뒤 setup.sh를 다시 실행하세요."; fi

say "8/8 완료"
IP="$(hostname -I | awk '{print $1}')"
cat <<DONE
VM 주소: ${IP}
앱 주소: https://${DOMAIN}

Windows에서 할 일 (관리자 PowerShell, C:\\git\\haru-26 에서):
  powershell -ExecutionPolicy Bypass -File deploy\\windows\\connect-vm.ps1 -Ip ${IP} -Domain ${DOMAIN}
그다음 브라우저에서 https://${DOMAIN} 을 열고 초대 코드로 가입하세요.

업데이트: sudo bash $APP/deploy/ubuntu/update.sh
상태·로그: systemctl status haru   /   journalctl -u haru -f
백업 위치: /var/backups/haru (매일 03:30, 14일 보관)
DONE
if [ "${NEW_CODE:-}" = 1 ]; then
  echo
  echo "자동으로 만든 초대 코드(지금 한 번만 보여요. 따로 적어 두세요): ${CODE}"
  echo "나중에 확인: sudo grep SIGNUP_CODE $ENV_FILE"
fi
