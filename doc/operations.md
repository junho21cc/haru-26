# 개인 서버 운영과 점검 계획

설치는 [deployment.md](deployment.md), 보안 원칙은 [security.md](security.md)에 있습니다. 이 문서는 **설치 후 계속 확인할 것**과 장애 대응입니다. 명령은 VM에 SSH로 접속해 실행합니다(Windows PowerShell이 아님).

## 1. 현재 상태 (2026-12-24)

| 항목 | 상태 | 근거 |
| --- | --- | --- |
| Caddy HTTPS(`tls internal`), Windows 신뢰 인증서 | 확인됨 | 브라우저 접속 |
| Node 서버 systemd `haru.service` | 확인됨 | `systemctl status`, 헬스 체크 |
| PostgreSQL 로컬 연결, RLS | 확인됨(테스트) | 운영에서는 가입 후 확인 필요 |
| 매일 백업 `pg_dump`, 14일 보관, 권한 600, 파일 이름에 날짜·시각(같은 날 덮어쓰기 없음) | 확인됨 | 복원 연습 성공(2026-12-24, 4절) |
| 재부팅 후 자동 복구 | 미확인 | |
| 로그 보관·용량 | 미확인 | journald 기본값 |
| 디스크 23G | 28% 사용(2026-12-24) | `check.sh`로 확인 |
| 네트워크 범위 | 이 PC(VMware NAT). 휴대폰은 Tailscale로 준비 중 | 포트포워딩·외부 공개 없음 |

## 2. 점검 목록

### 매주 (5분)

```bash
sudo bash /opt/haru/deploy/ubuntu/check.sh
```

한 번에 점검합니다(읽기만 함): 서비스 3개, 앱 헬스 체크, 디스크 80% 미만, 최신 백업 26시간 이내, VM 밖 복사(켰을 때), 최근 7일 오류 로그. 문제가 있으면 끝에 "확인할 것"과 할 일을 적고 종료 코드 1을 돌려줍니다. 하나씩 보려면:

```bash
systemctl is-active haru caddy postgresql
curl -sk https://haru.test/api/v1/health
df -h /
ls -lh /var/backups/haru | tail -3
journalctl -u haru --since "7 days ago" -p err --no-pager | tail -20
```

### 매달

- **복원 연습**: 최신 백업을 임시 DB로 복원하고 사용자·기록 수를 비교(아래 4절).
- `sudo apt update && sudo apt upgrade` 후 서비스 재시작, 헬스 체크.
- 백업을 VM 밖(Windows)으로 복사했는지 확인(결정 D13).
- 메모리·CPU: `free -h`, `top -bn1 | head -15`.

### 배포할 때

1. `sudo bash /opt/haru/deploy/ubuntu/backup.sh`로 즉시 백업
2. `sudo bash /opt/haru/deploy/ubuntu/update.sh` (DB 마이그레이션을 먼저 적용하고 서버를 다시 시작합니다. 순서가 바뀌면 새 앱의 동기화가 DB 검사 조건에 막혀 실패합니다)
3. 헬스 체크, 로그인, 기록 하나 저장·동기화 확인
4. 공공 식품 DB 키(`MFDS_API_KEY`)는 선택입니다. 없으면 그 검색만 "설정이 아직 없어요"로 꺼지고 나머지는 그대로입니다([food-database.md](food-database.md#구현-6-3b)).
5. 기기 저장소 버전이 오른 배포(예: 6-0의 IndexedDB 2)는 열려 있는 **예전 탭을 모두 닫아야** 새 버전이 열립니다. 새 탭은 "잠시만요" 안내를 띄우고 기다립니다. 기록은 그대로입니다.

## 3. 장애 대응

| 증상 | 확인 | 조치 |
| --- | --- | --- |
| haru.test 응답 없음 | VM 켜졌나, `systemctl status haru caddy` | `sudo systemctl restart haru caddy` |
| 502 | Node 서버가 죽음 | `journalctl -u haru -n 50`, 재시작 |
| 인증서 경고 | Windows 신뢰 저장소 | `deploy/windows/connect-vm.ps1` 다시 실행 |
| 휴대폰에서만 안 열림 | 휴대폰의 Tailscale이 켜졌나, VM에서 `tailscale status`, `tailscale serve status` | `sudo bash /opt/haru/deploy/ubuntu/phone.sh` 다시 실행. 만료된 로그인은 `sudo tailscale up --force-reauth --hostname=haru --accept-dns=false` |
| DB 연결 실패 | `systemctl status postgresql`, 디스크 가득 | 디스크 정리, PostgreSQL 재시작 |
| 디스크 가득 | `du -sh /var/backups/haru /var/log` | 오래된 백업 삭제(복사 확인 후), `journalctl --vacuum-size=200M` |
| 데이터 손상·실수 삭제 | 마지막 정상 백업 날짜 | 4절 절차로 복원. 앱 기기 기록은 동기화 전까지 남아 있음 |

## 4. 백업 복원 절차 (연습용)

```bash
sudo bash /opt/haru/deploy/ubuntu/restore-test.sh
```

최신 백업을 새 임시 DB에 복원하고, 표·건수·접근 규칙(RLS)을 운영 DB와 비교한 뒤 임시 DB를 지웁니다. 운영 DB는 읽기만 하고, 기록 내용은 출력하지 않습니다(표 이름과 건수만). 백업 뒤에 쌓인 기록만큼 건수가 다른 것은 정상입니다. 다른 파일로 하려면 끝에 경로를 적습니다(예: Windows 공유 폴더의 복사본).

결과는 `/var/backups/haru/restore-tests.log`에 남고, `check.sh`가 마지막 성공 날짜를 보여 줍니다(35일이 지나면 안내).

운영 DB(`haru`)에 직접 복원하는 것은 사용자 승인 후에만 합니다(먼저 현재 DB를 백업).

### 연습 기록

| 날짜 | 백업 파일 | 결과 | 걸린 시간 |
| --- | --- | --- | --- |
| 2026-12-24 | `haru-2026-12-24-141924.dump` | 성공. 모든 표의 건수와 접근 규칙이 운영과 같음 | 1초 |

## 5. 보안 점검

- 비밀 값: `/etc/haru/haru.env` 권한 `root:haru 640`, 저장소·로그에 없음.
- 서버 로그에 비밀번호·세션 토큰·건강 기록을 남기지 않음(코드 리뷰 항목).
- PostgreSQL은 로컬 소켓만, 외부 포트 없음. 앱 계정은 RLS가 적용되는 일반 권한.
- 초대 코드는 가입 후 바꾸기.
- 외부 공개(포트포워딩, 터널)는 사용자 승인 없이 하지 않음.

## 6. 백업 VM 밖 복사와 자동 점검 (7단계, 2026-12-23)

스크립트만 저장소에 있고, **적용은 사용자가 합니다**(VM·Windows 설정 변경).

### 백업을 Windows 폴더로 복사 (결정 D13)

1. Windows에 폴더를 만듭니다(예: `D:\haru-backup`). 클라우드 동기화 폴더(OneDrive 등)는 피합니다. 외부로 올라가기 때문입니다.
2. VMware에서 VM 설정 → 옵션 → 공유 폴더 → 항상 사용, 위 폴더를 이름 `haru-backup`으로 추가합니다.
3. VM에서 `ls /mnt/hgfs/haru-backup`이 보이는지 확인합니다. 안 보이면 `sudo apt install open-vm-tools` 후 재부팅합니다.
4. `/etc/haru/haru.env`에 한 줄을 더합니다: `BACKUP_COPY_DIR=/mnt/hgfs/haru-backup`
5. `sudo bash /opt/haru/deploy/ubuntu/backup.sh` → "VM 밖 복사: …"가 나오면 끝입니다. 이후 매일 백업 때 함께 복사되고, 복사본은 30일 보관합니다.

폴더가 끊기면 백업은 VM 안에 그대로 남고 경고만 출력합니다. `check.sh`가 "VM 밖 복사가 N시간 전"으로 알려 줍니다.

### Windows에서 매시간 헬스 체크

```powershell
powershell -ExecutionPolicy Bypass -File deploy\windows\check-haru.ps1 -Register
```

작업 스케줄러에 `haru-health-check`를 등록합니다. 매시간 `https://haru.test/api/v1/health`만 확인하고, 정상 → 실패로 바뀔 때 한 번 알림 창을 띄웁니다(같은 장애로 매시간 뜨지 않음). 실패와 회복은 `%LOCALAPPDATA%\haru-check.log`에 남습니다. 해제는 `-Unregister`.

## 7. 앞으로

로그 보관 정책 문서화, 디스크 80% 알림을 Windows 쪽에서도 받기(지금은 `check.sh`로만 확인).
