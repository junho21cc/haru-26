#!/usr/bin/env bash
# DB를 /var/backups/haru에 저장하고 14일 지난 파일을 지웁니다. haru-backup.timer가 매일 실행하고,
# 배포 전에는 직접 실행합니다. 파일 이름에 시각까지 넣어 같은 날 여러 번 받아도 앞의 백업을 덮어쓰지 않습니다.
#
# VM 밖 복사(결정 D13, 선택): /etc/haru/haru.env에 BACKUP_COPY_DIR=/mnt/hgfs/haru-backup 처럼 적으면
# 새 백업을 그 폴더에도 복사하고 30일 지난 복사본을 지웁니다. VMware "공유 폴더"로 Windows 폴더를 연결해 쓰며,
# 이 PC 안에서만 오가므로 외부로 보내지 않습니다. 폴더가 없으면 경고만 남기고 VM 안 백업은 그대로 성공합니다.
set -euo pipefail
dir=/var/backups/haru
install -d -m 700 -o postgres -g postgres "$dir"
file="$dir/haru-$(date +%F-%H%M%S).dump"
sudo -u postgres pg_dump -Fc haru > "$file.tmp"
mv "$file.tmp" "$file"
chown postgres:postgres "$file"; chmod 600 "$file"
find "$dir" -name 'haru-*.dump' -mtime +14 -delete
echo "백업: $file"

copy_dir=$(grep -E '^BACKUP_COPY_DIR=' /etc/haru/haru.env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"' || true)
if [ -n "$copy_dir" ]; then
  if [ -d "$copy_dir" ] && [ -w "$copy_dir" ]; then
    copy="$copy_dir/$(basename "$file")"
    # 복사본이 원본과 같을 때만 성공으로 기록하고, 그때만 오래된 복사본을 지웁니다.
    if cp "$file" "$copy.tmp" && cmp -s "$file" "$copy.tmp" && mv "$copy.tmp" "$copy"; then
      chmod 600 "$copy" 2>/dev/null || true
      find "$copy_dir" -maxdepth 1 -name 'haru-*.dump' -mtime +30 -delete 2>/dev/null || true
      date -Is > "$dir/last-copy"
      echo "VM 밖 복사: $copy"
    else
      rm -f "$copy.tmp" 2>/dev/null || true
      echo "경고: VM 밖 복사에 실패했어요($copy_dir). 남은 공간과 공유 폴더 연결을 확인하세요. VM 안 백업은 그대로 있어요." >&2
    fi
  else
    echo "경고: VM 밖 복사 폴더($copy_dir)가 없거나 쓸 수 없어요. VMware 공유 폴더 연결을 확인하세요." >&2
  fi
fi
