#!/usr/bin/env bash
# CI 전용: 새 PostgreSQL에 가상 기록을 넣고 backup.sh → restore-test.sh를 실제로 실행합니다.
# DB haru를 새로 만들므로 이미 있으면 멈춥니다. VM에서는 실행하지 마세요.
set -euo pipefail
[ "${CI:-}" = true ] || { echo "CI에서만 실행합니다."; exit 1; }
root=$(cd "$(dirname "$0")/.." && pwd); ops="$root/deploy/ubuntu"
pg() { (cd / && sudo -u postgres psql -XAtq -v ON_ERROR_STOP=1 "$@"); }
left() { pg -c "select count(*) from pg_database where datname like 'haru_restore_test%'"; }
fail() { echo "실패: $1"; exit 1; }
[ "$(pg -c "select count(*) from pg_database where datname = 'haru'")" = 0 ] || fail "DB haru가 이미 있음"
(cd / && sudo -u postgres createdb haru)
for f in "$root"/db/*.sql; do pg -d haru < "$f" > /dev/null; done
pg -d haru -c "insert into app_users (username, password_hash) values ('ci_user', 'x')"

echo '== 정상 백업'
sudo bash "$ops/backup.sh"
sudo bash "$ops/restore-test.sh"
[ "$(left)" = 0 ] || fail "임시 DB가 남음"

echo '== 백업 뒤 늘어난 기록은 정상'
pg -d haru -c "insert into app_users (username, password_hash) values ('ci_user2', 'x')"
sudo bash "$ops/restore-test.sh"

echo '== 깨진 백업은 실패, 임시 DB는 지움'
good=$(sudo find /var/backups/haru -name 'haru-*.dump' | head -1)
sudo head -c 3000 "$good" > /tmp/broken.dump
if sudo bash "$ops/restore-test.sh" /tmp/broken.dump; then fail "깨진 백업이 통과함"; fi
[ "$(left)" = 0 ] || fail "임시 DB가 남음"

echo '== 표가 비어 있는 백업은 실패'
pg -c "create database haru_empty template template0"
for f in "$root"/db/*.sql; do pg -d haru_empty < "$f" > /dev/null; done
(cd / && sudo -u postgres pg_dump -Fc haru_empty) > /tmp/empty.dump
if sudo bash "$ops/restore-test.sh" /tmp/empty.dump; then fail "빈 백업이 통과함"; fi
[ "$(pg -d haru -c 'select count(*) from app_users')" = 2 ] || fail "운영 DB가 바뀜"

echo '== VM 밖 복사: 실패하면 시각을 남기지 않고, 되면 남김'
sudo mkdir -p /etc/haru
echo 'BACKUP_COPY_DIR=/dev/shm/none' | sudo tee /etc/haru/haru.env > /dev/null
sudo bash "$ops/backup.sh"
if sudo test -f /var/backups/haru/last-copy; then fail "복사하지 않았는데 시각이 남음"; fi
sudo mkdir -p /mnt/haru-full && sudo mount -t tmpfs -o size=4k tmpfs /mnt/haru-full
echo 'BACKUP_COPY_DIR=/mnt/haru-full' | sudo tee /etc/haru/haru.env > /dev/null
sudo bash "$ops/backup.sh"
if sudo test -f /var/backups/haru/last-copy; then fail "공간이 없어 복사 못 했는데 시각이 남음"; fi
sudo mkdir -p /mnt/haru-ok
echo 'BACKUP_COPY_DIR=/mnt/haru-ok' | sudo tee /etc/haru/haru.env > /dev/null
sudo bash "$ops/backup.sh"
sudo test -f /var/backups/haru/last-copy || fail "복사했는데 시각이 없음"
sudo cat /var/backups/haru/restore-tests.log
echo '모두 통과'
