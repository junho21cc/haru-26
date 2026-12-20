# VM의 하루씩에 이 PC에서 접속하도록 설정합니다. 관리자 PowerShell에서 실행하세요.
#   powershell -ExecutionPolicy Bypass -File deploy\windows\connect-vm.ps1 -Ip 192.168.xx.xx [-Domain haru.test]
# 하는 일: 1) VM의 내부 루트 인증서를 이 사용자의 "신뢰할 수 있는 루트"에 등록(확인 창이 뜸)
#          2) hosts 파일에 "IP 도메인" 한 줄 추가   3) 연결 확인
param(
  [Parameter(Mandatory = $true)][string]$Ip,
  [string]$Domain = 'haru.test'
)
$ErrorActionPreference = 'Stop'

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Host '관리자 권한이 필요해요. PowerShell을 "관리자 권한으로 실행"한 뒤 다시 실행하세요.' -ForegroundColor Yellow; exit 1 }
if ($Ip -notmatch '^\d{1,3}(\.\d{1,3}){3}$') { Write-Host "IP 주소 형식이 아니에요: $Ip" -ForegroundColor Yellow; exit 1 }

Write-Host '1/3 루트 인증서 받기·등록'
$crt = Join-Path $env:TEMP 'haru-root.crt'
Invoke-WebRequest -UseBasicParsing -Uri "http://$Ip/haru-root.crt" -OutFile $crt
$cert = Import-Certificate -FilePath $crt -CertStoreLocation Cert:\CurrentUser\Root
Write-Host ("  등록: " + $cert.Subject)

Write-Host '2/3 hosts 파일'
$hosts = "$env:SystemRoot\System32\drivers\etc\hosts"
$lines = @(Get-Content $hosts -ErrorAction SilentlyContinue | Where-Object { $_ -notmatch ("\s" + [regex]::Escape($Domain) + "(\s|$)") })
$lines += "$Ip $Domain"
# 백신·광고 차단 프로그램(AdGuard 등)이 hosts를 잠깐 잡고 있으면 쓰기가 실패하므로 몇 번 다시 시도합니다.
$written = $false
for ($i = 1; $i -le 10 -and -not $written; $i++) {
  try {
    [IO.File]::WriteAllText($hosts, (($lines -join "`r`n") + "`r`n"), [Text.Encoding]::ASCII)
    $written = $true
  } catch {
    Start-Sleep -Milliseconds 500
  }
}
if (-not $written) {
  Write-Host '  hosts 파일을 쓸 수 없어요. AdGuard 같은 프로그램이 hosts를 보호하고 있을 수 있어요.' -ForegroundColor Yellow
  Write-Host "  메모장(관리자)으로 $hosts 를 열어 맨 아래에 다음 한 줄을 추가하세요: $Ip $Domain"
  exit 1
}
ipconfig /flushdns | Out-Null
Write-Host "  추가: $Ip $Domain"

Write-Host '3/3 연결 확인'
try {
  $r = Invoke-WebRequest -UseBasicParsing -Uri "https://$Domain/api/v1/health"
  Write-Host ("  응답: " + $r.Content) -ForegroundColor Green
  Write-Host "완료. 브라우저를 모두 닫았다가 다시 열고 https://$Domain 에 접속하세요."
} catch {
  Write-Host ("  아직 연결되지 않아요: " + $_.Exception.Message) -ForegroundColor Yellow
  Write-Host '  VM이 켜져 있는지, IP가 맞는지 확인하세요(VM에서 hostname -I).'
}
