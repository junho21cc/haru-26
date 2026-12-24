#!/usr/bin/env bash
# 백업 복원 연습: 백업을 임시 DB에 복원해 보고 운영 DB와 비교한 뒤 임시 DB를 지웁니다.
#   sudo bash /opt/haru/deploy/ubuntu/restore-test.sh [백업 파일]     (파일을 안 적으면 최신 백업)
# 운영 DB(haru)는 건수를 읽기만 합니다. 기록 내용은 출력하지 않고 표 이름과 건수만 보여 줍니다.
# 실패: 복원 오류, 운영에 있는 표나 접근 규칙(RLS)이 빠짐, 운영에 기록이 있는데 복원한 표가 비어 있음.
# 백업 뒤에 쌓인 기록 때문에 건수가 다른 것은 정상이라 차이만 보여 줍니다.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "sudo로 실행하세요: sudo bash $0"; exit 1; }
dir=/var/backups/haru
file=${1:-$(find "$dir" -maxdepth 1 -name 'haru-*.dump' -printf '%T@ %p\n' 2>/dev/null | sort -rn | head -1 | cut -d' ' -f2-)}
[ -n "$file" ] && [ -f "$file" ] || { echo "백업 파일이 없어요. 먼저 실행하세요: sudo bash /opt/haru/deploy/ubuntu/backup.sh"; exit 1; }
file=$(realpath "$file")
cd /

live=haru
tmp="haru_restore_test_$(date +%Y%m%d%H%M%S)_$$"   # 매번 새 이름이라 이미 있는 DB를 지우지 않습니다
created=0; result=실패; started=$SECONDS
finish() {
  if [ "$created" -eq 1 ]; then sudo -u postgres dropdb "$tmp" || echo "경고: 임시 DB $tmp 를 지우지 못했어요." >&2; fi
  echo "$(date -Is) $result $(basename "$file") $((SECONDS - started))초" >> "$dir/restore-tests.log"
  echo "결과: $result · $(basename "$file") · $((SECONDS - started))초"
}
trap finish EXIT
q() { sudo -u postgres psql -XAtq -v ON_ERROR_STOP=1 -d "$1" -c "$2"; }

echo "복원 연습: $(basename "$file") → 임시 DB $tmp"
sudo -u postgres createdb -T template0 "$tmp"; created=1
# 파일은 root가 열어 넘깁니다(백업 폴더 밖의 파일도 읽을 수 있게).
sudo -u postgres pg_restore --exit-on-error -d "$tmp" < "$file"

problems=()
tables=$(q "$live" "select tablename from pg_tables where schemaname = 'public' order by 1")
[ -n "$tables" ] || problems+=("운영 DB에 표가 없음")
printf '  %-16s %8s %8s\n' '표' '복원' '운영'
for t in $tables; do
  now=$(q "$live" "select count(*) from public.\"$t\"")
  if [ "$(q "$tmp" "select to_regclass('public.\"$t\"') is not null")" != t ]; then
    printf '  %-16s %8s %8s\n' "$t" 없음 "$now"; problems+=("표 $t 가 백업에 없음(백업 뒤 업데이트했다면 새로 백업하고 다시 실행)"); continue
  fi
  back=$(q "$tmp" "select count(*) from public.\"$t\"")
  printf '  %-16s %8s %8s\n' "$t" "$back" "$now"
  case "$t" in app_users|records) if [ "$back" -eq 0 ] && [ "$now" -gt 0 ]; then problems+=("표 $t 가 비어 있음"); fi;; esac
done
rls="select coalesce(string_agg(tablename || '.' || policyname, ',' order by tablename, policyname), '') from pg_policies where schemaname = 'public'"
[ "$(q "$tmp" "$rls")" = "$(q "$live" "$rls")" ] || problems+=("접근 규칙(RLS)이 운영과 다름")

if [ ${#problems[@]} -gt 0 ]; then printf '확인할 것:\n'; printf ' - %s\n' "${problems[@]}"; exit 1; fi
result=성공
echo "백업으로 복원할 수 있어요. 건수 차이는 백업 뒤에 쌓인 기록이에요."
