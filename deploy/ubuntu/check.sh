#!/usr/bin/env bash
# 서버 상태를 한 번에 점검합니다(읽기만 함). 문제가 하나라도 있으면 끝에 요약하고 종료 코드 1을 돌려줍니다.
#   sudo bash /opt/haru/deploy/ubuntu/check.sh
# 기준: 서비스 3개 active, 앱 헬스 체크 ok, 디스크 사용 80% 미만, 최신 백업 26시간 이내,
#       VM 밖 복사를 켰다면 마지막 복사 26시간 이내, 최근 7일 앱 오류 로그 없음.
set -uo pipefail
problems=()
ok() { printf '  정상  %s\n' "$1"; }
bad() { printf '  확인  %s\n' "$1"; problems+=("$1"); }
age_hours() { echo $(( ( $(date +%s) - $1 ) / 3600 )); }

echo "하루씩 서버 점검 · $(date '+%F %T')"
for s in haru caddy postgresql; do
  if systemctl is-active --quiet "$s"; then ok "서비스 $s"; else bad "서비스 $s 가 멈춤 (sudo systemctl restart $s)"; fi
done

if curl -fsS --max-time 5 http://127.0.0.1:3000/api/v1/health | grep -q '"ok":true'; then ok "앱 헬스 체크"; else bad "앱 헬스 체크 실패 (journalctl -u haru -n 50)"; fi

phone=$(grep -E '^APP_ORIGIN_EXTRA=.+' /etc/haru/haru.env 2>/dev/null | cut -d= -f2-)
if [ -n "$phone" ]; then
  if tailscale serve status 2>/dev/null | grep -qF "$phone"; then ok "휴대폰 접속 $phone"; else bad "휴대폰 접속이 끊김 (sudo bash /opt/haru/deploy/ubuntu/phone.sh)"; fi
fi

use=$(df -P / | awk 'NR==2 {gsub("%","",$5); print $5}')
if [ "${use:-100}" -lt 80 ]; then ok "디스크 ${use}% 사용"; else bad "디스크 ${use}% 사용 (80% 이상: du -sh /var/backups/haru /var/log)"; fi

latest=$(ls -1t /var/backups/haru/haru-*.dump 2>/dev/null | head -1)
if [ -z "$latest" ]; then bad "백업 파일이 없음 (sudo bash /opt/haru/deploy/ubuntu/backup.sh)"
else
  h=$(age_hours "$(stat -c %Y "$latest")")
  if [ "$h" -le 26 ]; then ok "최신 백업 ${h}시간 전 ($(basename "$latest"))"; else bad "최신 백업이 ${h}시간 전 (systemctl status haru-backup.timer)"; fi
fi

if grep -qE '^BACKUP_COPY_DIR=.+' /etc/haru/haru.env 2>/dev/null; then
  if [ -f /var/backups/haru/last-copy ]; then
    h=$(age_hours "$(date -d "$(cat /var/backups/haru/last-copy)" +%s)")
    if [ "$h" -le 26 ]; then ok "VM 밖 복사 ${h}시간 전"; else bad "VM 밖 복사가 ${h}시간 전 (공유 폴더 연결 확인)"; fi
  else bad "VM 밖 복사를 켰지만 아직 복사된 적 없음"; fi
else
  echo "  안내  VM 밖 복사가 꺼져 있어요 (doc/operations.md 6절)"
fi

last_test=$(grep ' 성공 ' /var/backups/haru/restore-tests.log 2>/dev/null | tail -1 | cut -d' ' -f1)
if [ -z "$last_test" ]; then echo "  안내  백업 복원 연습을 아직 안 했어요 (sudo bash /opt/haru/deploy/ubuntu/restore-test.sh)"
else
  days=$(( $(age_hours "$(date -d "$last_test" +%s)") / 24 ))
  if [ "$days" -le 35 ]; then ok "복원 연습 ${days}일 전 성공"; else echo "  안내  복원 연습이 ${days}일 전이에요 (매달 권장: sudo bash /opt/haru/deploy/ubuntu/restore-test.sh)"; fi
fi

errs=$(journalctl -u haru --since "7 days ago" -p err --no-pager -q 2>/dev/null | wc -l)
if [ "$errs" -eq 0 ]; then ok "최근 7일 앱 오류 로그 없음"; else bad "최근 7일 앱 오류 로그 ${errs}줄 (journalctl -u haru --since '7 days ago' -p err)"; fi

echo
if [ ${#problems[@]} -eq 0 ]; then echo "모두 정상이에요."; exit 0; fi
echo "확인할 것 ${#problems[@]}개:"; printf ' - %s\n' "${problems[@]}"; exit 1
