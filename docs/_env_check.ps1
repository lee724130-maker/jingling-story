# 环境健康一键诊断（Windows PowerShell 5.1）
# 用途：遇到"Cocos/微信工具启动异常""E2E 全挂""PowerShell Start-Process 报重复键"时，先跑这个。
# 运行：powershell -NoProfile -ExecutionPolicy Bypass -File docs\_env_check.ps1
# 注意：本脚本刻意用 [Environment] 静态方法读取环境变量，绕开 PowerShell 5.1
#       Env: 提供程序在"大小写重复键"时会抛异常的经典坑（见 工具链避坑速查.md）。

Write-Output "===== 精灵物语 · 环境健康诊断 ====="
Write-Output ("时间: " + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))

# 1) 环境变量大小写重复（本项目踩过的大坑）
Write-Output "`n[1] 代理环境变量大小写重复检测"
$vars = [Environment]::GetEnvironmentVariables()
$names = @($vars.Keys | Where-Object { $_ -match 'proxy' } | Sort-Object)
$lower = @{}
$dupFound = $false
foreach ($n in $names) {
  $k = $n.ToLowerInvariant()
  if ($lower.ContainsKey($k)) {
    Write-Output "  [!] 重复键: $($lower[$k]) 与 $n"
    $dupFound = $true
  } else { $lower[$k] = $n }
}
if (-not $dupFound) { Write-Output "  [OK] 无大小写重复" }
else { Write-Output "  -> 修复: [Environment]::SetEnvironmentVariable('小写键名',`$null,'Process')，或用 docs/工具链避坑速查.md 的方法" }

# 2) 关键服务端口
Write-Output "`n[2] 服务端口"
foreach ($spec in @(@(5180,'Web前端'), @(3001,'后端API'))) {
  $port = $spec[0]; $label = $spec[1]
  $r = $false
  try {
    $tcp = New-Object System.Net.Sockets.TcpClient
    $iar = $tcp.BeginConnect('127.0.0.1', [int]$port, $null, $null)
    $r = $iar.AsyncWaitHandle.WaitOne(800, $false)
    $tcp.Close()
  } catch { $r = $false }
  if ($r) { Write-Output "  [OK] $label $port 可达" }
  else { Write-Output "  [!] $label $port 不可达 (启动: npm run dev:web / dev:server)" }
}

# 3) 微信开发者工具进程与状态
Write-Output "`n[3] 微信开发者工具进程"
$procs = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*WeChatDevTools*' })
if ($procs.Count -eq 0) {
  Write-Output "  [i] 未运行（正常，需人工双击启动）"
} else {
  Write-Output "  进程数: $($procs.Count)"
  foreach ($p in $procs) {
    $win = if ($p.MainWindowHandle -ne 0) { "有窗口:$($p.MainWindowTitle)" } else { "无窗口(可能挂起)" }
    Write-Output "    PID=$($p.Id) $win Mem=$([math]::Round($p.WorkingSet64/1MB))MB"
  }
  $cli = Get-NetTCPConnection -LocalPort 9420 -State Listen -ErrorAction SilentlyContinue
  if ($cli) { Write-Output "  [OK] CLI 服务端口 9420 已开" }
  else { Write-Output "  [i] CLI 服务端口 9420 未开（需工具内 设置→安全设置→服务端口开）" }
}

# 4) .cli 残留（单实例挂起根因）
Write-Output "`n[4] .cli 单实例残留"
$cliFile = "C:\Users\Administrator\AppData\Local\微信开发者工具\User Data\e00fce0264ac7adab14cdefae9cdb59a\Default\.cli"
if (Test-Path $cliFile) {
  Write-Output "  [!] 存在残留 .cli 内容=$(Get-Content $cliFile -Raw) -> 工具若挂起，先删此文件"
} else { Write-Output "  [OK] 无残留" }

# 5) 日志新鲜度
Write-Output "`n[5] 微信工具日志新鲜度"
$logRoot = "C:\Users\Administrator\AppData\Local\微信开发者工具\User Data"
$lastLog = Get-ChildItem $logRoot -Recurse -Filter '*.log' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($lastLog) {
  $ageMin = [math]::Round(((Get-Date) - $lastLog.LastWriteTime).TotalMinutes)
  Write-Output "  最新日志: $($lastLog.Name) @ $($lastLog.LastWriteTime.ToString('HH:mm:ss')) ($ageMin 分钟前)"
  if ($ageMin -lt 5) { Write-Output "  [OK] 工具近期活跃" }
} else { Write-Output "  [i] 无日志" }

Write-Output "`n===== 诊断完成 ====="
