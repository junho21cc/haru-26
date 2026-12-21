#!/usr/bin/env bash
# DB를 /var/backups/haru에 저장하고 14일 지난 파일을 지웁니다. haru-backup.timer가 매일 실행하고,
# 배포 전에는 직접 실행합니다. 파일 이름에 시각까지 넣어 같은 날 여러 번 받아도 앞의 백업을 덮어쓰지 않습니다.
set -euo pipefail
dir=/var/backups/haru
install -d -m 700 -o postgres -g postgres "$dir"
file="$dir/haru-$(date +%F-%H%M%S).dump"
sudo -u postgres pg_dump -Fc haru > "$file.tmp"
mv "$file.tmp" "$file"
chown postgres:postgres "$file"; chmod 600 "$file"
find "$dir" -name 'haru-*.dump' -mtime +14 -delete
echo "백업: $file"
