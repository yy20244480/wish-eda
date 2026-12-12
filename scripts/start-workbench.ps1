param([switch]$Setup)
$ErrorActionPreference = 'Stop'
$workspace = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $workspace
$node = Get-Command node -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1
if (-not $node) {
    $runtime = Get-AppxPackage -Name OpenAI.CodexPrimaryRuntime | Sort-Object Version -Descending | Select-Object -First 1
    if ($runtime) {
        $candidate = Join-Path $runtime.InstallLocation 'dependencies\node\bin\node.exe'
        if (Test-Path -LiteralPath $candidate) { $node = $candidate }
    }
}
if (-not $node) { throw '请先安装 Node.js 24 或更新版本，再运行本程序。' }
if ($Setup) {
    & $node '--use-env-proxy' 'scripts/setup-local-model.mjs'
    if ($LASTEXITCODE -ne 0) { throw '模型安装失败，查看上述下载错误后重试。' }
}
if (Test-Path -LiteralPath 'out/local-model/runtime-provenance.json') {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File 'scripts/start-local-model.ps1'
    if ($LASTEXITCODE -ne 0) { throw '本地模型未启动，请检查 out/local-model 日志。' }
}
$running = $false
try { $status = Invoke-RestMethod -Uri 'http://127.0.0.1:3210/api/status' -TimeoutSec 2; $running = $null -ne $status.projects } catch {}
if (-not $running) {
    New-Item -Path 'out/app' -ItemType Directory -Force | Out-Null
    $server = Start-Process -FilePath $node -ArgumentList @('src/server.mjs') -WorkingDirectory $workspace -WindowStyle Hidden -RedirectStandardOutput (Join-Path $workspace 'out/app/server.stdout.log') -RedirectStandardError (Join-Path $workspace 'out/app/server.stderr.log') -PassThru
    @{pid=$server.Id;executable=$node;workspace=$workspace} | ConvertTo-Json | Set-Content -LiteralPath 'out/app/server-process.json' -Encoding utf8
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    while ([DateTime]::UtcNow -lt $deadline) {
        try { $null = Invoke-RestMethod -Uri 'http://127.0.0.1:3210/api/status' -TimeoutSec 2; break } catch { Start-Sleep -Milliseconds 300 }
    }
}
Start-Process 'http://127.0.0.1:3210'
Write-Output 'Wish EDA: http://127.0.0.1:3210'
