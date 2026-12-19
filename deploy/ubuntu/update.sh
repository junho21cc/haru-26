#!/usr/bin/env bash
# 새 버전으로 업데이트: 최신 main을 받고, 패키지·DB 마이그레이션을 적용한 뒤 다시 시작합니다.
#   sudo bash /opt/haru/deploy/ubuntu/update.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "sudo로 실행하세요: sudo bash $0"; exit 1; }
cd /opt/haru
git fetch --quiet origin main
git reset --quiet --hard origin/main
npm ci --omit=dev --no-audit --no-fund --loglevel=error
sudo -u haru bash -c 'set -a; . /etc/haru/haru.env; cd /opt/haru && node db/migrate.js'
systemctl restart haru
sleep 1
systemctl is-active --quiet haru && echo "업데이트 완료: $(git log --oneline -1)" || { echo "서버가 시작되지 않았어요: journalctl -u haru -n 50"; exit 1; }
