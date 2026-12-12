$ErrorActionPreference = 'Stop'
$workspace = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $workspace
$destination = Join-Path $workspace ('out\release\Wish-EDA-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
$resolvedParent = [IO.Path]::GetFullPath((Join-Path $workspace 'out\release'))
if (-not ([IO.Path]::GetFullPath($destination)).StartsWith($resolvedParent + '\')) { throw 'Release path outside workspace' }
New-Item -Path $destination -ItemType Directory -Force | Out-Null
$files = @('README.md','ACCEPTANCE.md','SUBMISSION.md','DEVELOPMENT.md','THIRD_PARTY.md','LICENSE','package.json','.gitignore','.gitattributes','start-wish-eda.cmd','setup-local-model.cmd')
foreach ($file in $files) { Copy-Item -LiteralPath $file -Destination $destination }
foreach ($directory in @('src','web','test','docs','examples','submission')) { Copy-Item -LiteralPath $directory -Destination $destination -Recurse }
New-Item -Path (Join-Path $destination 'config') -ItemType Directory -Force | Out-Null
Get-ChildItem -LiteralPath 'config' -Filter '*.example.json' | Copy-Item -Destination (Join-Path $destination 'config')
$scriptNames = @('acceptance.mjs','record-demo.mjs','setup-browser-tools.mjs','setup-local-model.mjs','download-runtime.mjs','start-local-model.ps1','start-workbench.ps1','video-to-mp4.mjs','package-submission.mjs','build-release.ps1','publish-github.mjs','jlc-smoke.mjs','jlc-call.mjs','jlc-discover.mjs','jlc-query.mjs','demo.mjs')
New-Item -Path (Join-Path $destination 'scripts') -ItemType Directory -Force | Out-Null
foreach ($name in $scriptNames) { Copy-Item -LiteralPath (Join-Path 'scripts' $name) -Destination (Join-Path $destination 'scripts') }
foreach ($directory in @('agent','jlc')) { Copy-Item -LiteralPath (Join-Path 'scripts' $directory) -Destination (Join-Path $destination 'scripts') -Recurse }
Compress-Archive -LiteralPath $destination -DestinationPath ($destination + '.zip')
Write-Output ('Release archive: ' + $destination + '.zip')
