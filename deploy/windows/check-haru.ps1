# 하루씩 서버가 응답하는지 이 PC에서 확인합니다. 응답이 없으면 알림 창을 띄우고 기록을 남깁니다.
#   확인만:      powershell -ExecutionPolicy Bypass -File deploy\windows\check-haru.ps1
#   매시간 확인 등록: powershell -ExecutionPolicy Bypass -File deploy\windows\check-haru.ps1 -Register
#   등록 해제:   powershell -ExecutionPolicy Bypass -File deploy\windows\check-haru.ps1 -Unregister
# 기록: %LOCALAPPDATA%\haru-check.log (실패와 회복만 남김). 서버에 보내는 것은 헬스 체크 요청 하나뿐입니다.
param(
  [string]$Url = 'https://haru.test/api/v1/health',
  [switch]$Register,
  [switch]$Unregister
)
$ErrorActionPreference = 'Stop'
$task = 'haru-health-check'
$log = Join-Path $env:LOCALAPPDATA 'haru-check.log'
$state = Join-Path $env:LOCALAPPDATA 'haru-check.state'

if ($Unregister) {
  Unregister-ScheduledTask -TaskName $task -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host "작업 스케줄러에서 '$task'를 지웠어요."
  exit 0
}
if ($Register) {
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Url `"$Url`""
  $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddMinutes(5) -RepetitionInterval (New-TimeSpan -Hours 1)
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries
  Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Description '하루씩 서버 헬스 체크(매시간)' -Force | Out-Null
  Write-Host "작업 스케줄러에 '$task'를 등록했어요. 매시간 확인하고, 실패하면 알림 창을 띄워요."
  exit 0
}

function Write-Log($text) { Add-Content -Path $log -Value ("{0:yyyy-MM-dd HH:mm:ss} {1}" -f (Get-Date), $text) -Encoding UTF8 }

$okNow = $false
$why = ''
try {
  $res = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 10
  $okNow = $res.StatusCode -eq 200 -and $res.Content -match '"ok"\s*:\s*true'
  if (-not $okNow) { $why = "응답 $($res.StatusCode)" }
} catch {
  $why = $_.Exception.Message
}

$wasOk = -not (Test-Path $state) -or ((Get-Content $state -ErrorAction SilentlyContinue) -ne 'down')
if ($okNow) {
  if (-not $wasOk) { Write-Log '회복: 서버가 다시 응답해요.' }
  Set-Content -Path $state -Value 'up'
  Write-Host '정상: 하루씩 서버가 응답해요.'
  exit 0
}

Write-Log "실패: $why"
Set-Content -Path $state -Value 'down'
Write-Host "실패: $why" -ForegroundColor Yellow
# 같은 장애로 매시간 창이 뜨지 않게, 정상 → 실패로 바뀔 때만 알립니다.
if ($wasOk) {
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show("하루씩 서버가 응답하지 않아요.`n`n$why`n`nVM이 켜져 있는지 확인하고, VM에서 'sudo bash /opt/haru/deploy/ubuntu/check.sh'를 실행해 보세요.", '하루씩 서버 점검') | Out-Null
}
exit 1
