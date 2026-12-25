import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const dir = new URL('../deploy/ubuntu/', import.meta.url)
const scripts = readdirSync(dir).filter(f => f.endsWith('.sh'))
const bash = spawnSync('bash', ['--version']).status === 0

test('배포 스크립트: bash 문법 오류가 없다', { skip: !bash && 'bash 없음' }, () => {
  for (const f of scripts) {
    const r = spawnSync('bash', ['-n', new URL(f, dir).pathname.replace(/^\/([A-Za-z]:)/, '$1')], { encoding: 'utf8' })
    assert.equal(r.status, 0, `${f}: ${r.stderr}`)
  }
})

test('점검 스크립트: 읽기만 하고(지우기·재시작 없음), 백업 복사는 선택이며 실패해도 백업은 성공', () => {
  const check = readFileSync(new URL('check.sh', dir), 'utf8').split('\n').filter(l => !/^\s*#|bad "|echo /.test(l)).join('\n')
  assert.ok(!/\brm\b|-delete|systemctl (restart|stop|start)/.test(check), '점검은 바꾸지 않음')
  const backup = readFileSync(new URL('backup.sh', dir), 'utf8')
  assert.match(backup, /BACKUP_COPY_DIR/)
  assert.match(backup, /경고: VM 밖 복사 폴더/)
  assert.ok(!/exit 1/.test(backup.split('copy_dir=')[1]), '복사 실패로 백업 스크립트가 실패하지 않음')
})

test('휴대폰 접속: 내 기기에만 열고(인터넷 공개 없음), 설정은 추가 주소 한 줄만 바꾼다', () => {
  const s = readFileSync(new URL('phone.sh', dir), 'utf8').split('\n').filter(l => !/^\s*#/.test(l)).join('\n')
  assert.ok(!/funnel/.test(s))
  assert.match(s, /tailscale serve --bg --https="\$PHONE_PORT" http:\/\/127\.0\.0\.1:3000/)
  assert.match(s, /chown root:haru "\$tmp"; chmod 640 "\$tmp"/)
  assert.deepEqual([...s.matchAll(/grep -v '([^']+)'/g)].map(m => m[1]), ['^APP_ORIGIN_EXTRA='])
})

test('Windows 점검 스크립트: UTF-8 BOM(Windows PowerShell 5.1 한글), 헬스 체크 주소만 씀', () => {
  const buf = readFileSync(new URL('../deploy/windows/check-haru.ps1', import.meta.url))
  assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf])
  const urls = buf.toString('utf8').match(/https?:\/\/[^\s'"`]+/g)
  assert.deepEqual([...new Set(urls)], ['https://haru.test/api/v1/health'])
})

test('복원 연습: 운영 DB는 읽기만 하고, 자기가 만든 임시 DB만 지운다', () => {
  const s = readFileSync(new URL('restore-test.sh', dir), 'utf8').split('\n').filter(l => !/^\s*#/.test(l)).join('\n')
  const live = [...s.matchAll(/q "\$live" "([^"]*)/g)].map(m => m[1])
  assert.ok(live.length >= 2 && live.every(x => /^(select|\$rls)/.test(x)), live.join(' | '))
  assert.deepEqual(s.match(/dropdb \S+/g), ['dropdb "$tmp"'])
  assert.deepEqual(s.match(/pg_restore .*-d \S+/g), ['pg_restore --exit-on-error -d "$tmp"'])
})
