$ErrorActionPreference = 'Stop'
$workspace = Split-Path -Parent $PSScriptRoot
$modelRoot = Join-Path $workspace 'out\local-model'
$metadata = Get-Content -LiteralPath (Join-Path $modelRoot 'runtime-provenance.json') -Raw | ConvertFrom-Json
$runtimeDir = Join-Path $modelRoot ('runtime-' + $metadata.release)
if (-not (Test-Path -LiteralPath $runtimeDir)) { Expand-Archive -LiteralPath $metadata.archive -DestinationPath $runtimeDir }
$server = Get-ChildItem -LiteralPath $runtimeDir -Recurse -Filter llama-server.exe | Select-Object -First 1
if (-not $server) { throw 'Runtime archive does not contain llama-server.exe' }
$model = Join-Path $modelRoot 'qwen2.5-1.5b-instruct-q4_k_m.gguf'
if (-not (Test-Path -LiteralPath $model)) { throw 'Local model has not been downloaded' }
try {
    $models = Invoke-RestMethod -Uri 'http://127.0.0.1:8087/v1/models' -TimeoutSec 2
    if ($models.data.id -contains 'wish-local') { Write-Output 'Local model is already running'; exit 0 }
    throw 'Port 8087 is occupied by another model service'
} catch {
    if ($_.Exception.Message -like '*occupied*') { throw }
}
$arguments = @('-m', ('"' + $model + '"'), '--host', '127.0.0.1', '--port', '8087', '-c', '4096', '-t', '4', '--alias', 'wish-local', '-ngl', '0')
$process = Start-Process -FilePath $server.FullName -ArgumentList $arguments -WorkingDirectory $runtimeDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $modelRoot 'server.stdout.log') -RedirectStandardError (Join-Path $modelRoot 'server.stderr.log') -PassThru
@{ pid = $process.Id; started_at = [DateTime]::UtcNow.ToString('o'); executable = $server.FullName } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $modelRoot 'server-process.json') -Encoding utf8
$deadline = [DateTime]::UtcNow.AddSeconds(50)
while ([DateTime]::UtcNow -lt $deadline) {
    if ($process.HasExited) { throw 'Local model server exited; inspect out/local-model/server.stderr.log' }
    try {
        $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8087/health' -TimeoutSec 2
        if ($health.status -eq 'ok') { Write-Output ('Local Qwen model ready on 127.0.0.1:8087; PID ' + $process.Id); exit 0 }
    } catch { }
    Start-Sleep -Milliseconds 500
}
throw 'Model process started but is not ready yet; inspect server logs before retrying'
