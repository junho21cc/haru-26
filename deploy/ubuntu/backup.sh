#!/usr/bin/env bash
# 매일 DB를 /var/backups/haru에 저장하고 14일 지난 파일을 지웁니다. haru-backup.timer가 실행합니다.
set -euo pipefail
dir=/var/backups/haru
install -d -m 700 -o postgres -g postgres "$dir"
file="$dir/haru-$(date +%F).dump"
sudo -u postgres pg_dump -Fc haru > "$file.tmp"
mv "$file.tmp" "$file"
chown postgres:postgres "$file"; chmod 600 "$file"
find "$dir" -name 'haru-*.dump' -mtime +14 -delete
echo "백업: $file"
