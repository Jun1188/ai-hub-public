param(
  [Parameter(Mandatory=$true)][string]$Setup,
  [Parameter(Mandatory=$true)][string]$OutputRoot
)
$ErrorActionPreference='Stop'
$targetRoot=[IO.Path]::GetFullPath($OutputRoot)
if(Test-Path -LiteralPath $targetRoot){throw 'Choose a new empty validation directory.'}
New-Item -ItemType Directory -Path $targetRoot | Out-Null
$installRoot=Join-Path $targetRoot 'installed'
$before=[DateTime]::UtcNow.ToString('o')
$setupPath=(Resolve-Path -LiteralPath $Setup).Path
Write-Host 'Starting per-user setup'
$installed=Start-Process -FilePath $setupPath -ArgumentList @('/S',('/D='+$installRoot)) -WindowStyle Hidden -PassThru
if(!$installed.WaitForExit(90000)){
  Write-Host ('Files expanded: '+@(Get-ChildItem -LiteralPath $installRoot -Recurse -File -ErrorAction SilentlyContinue).Count)
  throw 'Setup did not exit within 90 seconds.'
}
if($installed.ExitCode -ne 0){
  if($env:GITHUB_ACTIONS -eq 'true'){
    Get-WinEvent -FilterHashtable @{LogName='Application';Id=1000;StartTime=[datetime]::Parse($before)} -ErrorAction SilentlyContinue |
      Where-Object { $_.Properties[0].Value -like 'AI-Hub-Lite-Setup-*.exe' } |
      ForEach-Object { Write-Host ('Setup fault module {0}, exception {1}, offset {2}' -f $_.Properties[3].Value,$_.Properties[6].Value,$_.Properties[7].Value) }
    Write-Host ('Files expanded: '+@(Get-ChildItem -LiteralPath $installRoot -Recurse -File -ErrorAction SilentlyContinue).Count)
  }
  throw ('Setup exit '+$installed.ExitCode)
}
Write-Host 'Checking installed files'
$appExe=Join-Path $installRoot 'AI Hub Lite.exe'
if(!(Test-Path -LiteralPath $appExe)){throw 'Installed app executable is missing.'}
$spec=Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'release-runtimes.json')|ConvertFrom-Json
if((Get-FileHash -LiteralPath (Join-Path $installRoot 'resources/runtime/node.exe') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $spec.node.sha256){throw 'Installed Node hash mismatch.'}
$herdrRoot=Join-Path $installRoot 'resources/herdr'
$herdrManifest=Get-Content -Raw -LiteralPath (Join-Path $herdrRoot 'herdr-manifest.json')|ConvertFrom-Json
foreach($entry in $herdrManifest.files.PSObject.Properties){
  if((Get-FileHash -LiteralPath (Join-Path $herdrRoot $entry.Name) -Algorithm SHA256).Hash.ToLowerInvariant() -ne $entry.Value){throw ('Installed HerdR file hash mismatch: '+$entry.Name)}
}
$vendorVersion=Join-Path $targetRoot 'herdr-version.txt'
$vendorProcess=Start-Process -FilePath (Join-Path $herdrRoot 'herdr.exe') -ArgumentList '--version' -WindowStyle Hidden -PassThru -RedirectStandardOutput $vendorVersion
if(!$vendorProcess.WaitForExit(30000)){throw 'Version command timed out.'}
if($vendorProcess.ExitCode -ne 0 -or (Get-Content -Raw -LiteralPath $vendorVersion) -notmatch [regex]::Escape($spec.herdr.version)){throw 'Installed HerdR version command failed.'}
Write-Host 'Starting installed application with isolated user data'
$report=Join-Path $targetRoot 'first-launch.json'
$previousAppData=$env:APPDATA
$env:APPDATA=Join-Path $targetRoot 'profile-roaming'
$env:AIHUB_PUBLIC_VALIDATION=$report
try {
  $appProcess=Start-Process -FilePath $appExe -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $targetRoot 'app-stdout.txt') -RedirectStandardError (Join-Path $targetRoot 'app-stderr.txt')
  if(!$appProcess.WaitForExit(90000)){throw 'First launch did not finish within 90 seconds; keep evidence and investigate the exact test process.'}
} finally {
  $env:APPDATA=$previousAppData
  Remove-Item Env:\AIHUB_PUBLIC_VALIDATION -ErrorAction SilentlyContinue
}
if(!(Test-Path -LiteralPath $report)){throw 'First-launch report is missing.'}
$first=Get-Content -LiteralPath $report -Raw | ConvertFrom-Json
if($env:GITHUB_ACTIONS -eq 'true'){
  Write-Host ('External request counts: '+($first.external | ConvertTo-Json -Compress))
  Write-Host ('Local checks: '+($first.ui.localTools | ConvertTo-Json -Compress))
  Write-Host ('Visible tabs: '+($first.ui.visibleTabs -join ','))
  Write-Host ('Renderer errors: '+@($first.errors).Count)
}
if(!$first.pass){throw 'First-launch report failed.'}
# Inspect the installed first-party payload, including files not expected in a public package.
$appRoot=Join-Path $installRoot 'resources/app'
$reviewed=0
$patterns='(?i)(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|AIza|xox[baprs]-)[a-zA-Z0-9_-]{28,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|AKIA[A-Z0-9]{16}|[a-z0-9._%+-]+@(?:gmail\.com|naver\.com|outlook\.com|daum\.net)|\b010[- ]?\d{4}[- ]?\d{4}\b|[a-z]:[\\/]+users[\\/]+user[\\/]+|\b(?:desktop|laptop)-[a-z0-9]{7}\b'
foreach($item in Get-ChildItem -LiteralPath $appRoot -File -Recurse -Force){
  $relative=$item.FullName.Substring($appRoot.Length+1)
  if($relative -match '^node_modules\\|^ui\\vendor\\|^THIRD-PARTY-LICENSES\\'){continue}
  if($item.Name -match '^(\.env($|\.)|config\.local\.json|credentials\.json|id_rsa)|\.(pem|key|pfx|db|sqlite|log)$'){throw 'Unexpected private file in application payload'}
  if($item.Extension -notin '.js','.cjs','.json','.html','.css','.md','.ps1','.txt'){continue}
  $reviewed++
  if([IO.File]::ReadAllText($item.FullName) -match $patterns){throw ('Review packaged file: '+$relative)}
}
if($reviewed -lt 100){throw 'Unexpectedly small application inventory'}
Write-Host ('Public package scan passed. Text files reviewed: '+$reviewed)
$uninstall=Join-Path $installRoot 'Uninstall AI Hub Lite.exe'
if(!(Test-Path -LiteralPath $uninstall)){throw 'Uninstaller is missing.'}
Write-Host 'Starting uninstall'
$removed=Start-Process -FilePath $uninstall -ArgumentList @('/S',('_?='+$installRoot)) -WindowStyle Hidden -PassThru
if(!$removed.WaitForExit(90000)){throw 'Uninstall did not exit within 90 seconds.'}
if($removed.ExitCode -ne 0){throw ('Uninstaller exit '+$removed.ExitCode)}
if(Test-Path -LiteralPath $appExe){throw 'Application executable remained after uninstall.'}
# _?= runs in place so the caller cleans only the known test uninstaller afterward.
if(Test-Path -LiteralPath $uninstall){Remove-Item -LiteralPath $uninstall -Force}
if(@(Get-ChildItem -LiteralPath $installRoot -Force -ErrorAction SilentlyContinue).Count){throw 'Application files remained after uninstall.'}
if(Test-Path -LiteralPath $installRoot){Remove-Item -LiteralPath $installRoot -Force}
$receipt=[ordered]@{startedAtUtc=$before;finishedAtUtc=[DateTime]::UtcNow.ToString('o');setupSha256=(Get-FileHash -LiteralPath $setupPath -Algorithm SHA256).Hash.ToLowerInvariant();setupExit=$installed.ExitCode;installedRuntimeHashesVerified=$true;herdrVersionCommand=([IO.File]::ReadAllText($vendorVersion)).Trim();firstLaunch=$first;uninstallExit=$removed.ExitCode;appRemoved=$true;installationDirectoryRemoved=$true;environment=$(if($env:GITHUB_ACTIONS -eq 'true'){'fresh-github-windows-runner'}else{'local-windows-isolated-profile'});limits='Installer and isolated-profile first-paint observation. Physical other-PC, real-provider, upgrade and full interactive acceptance remain separate.'}
[IO.File]::WriteAllText((Join-Path $targetRoot 'installation-result.json'),($receipt|ConvertTo-Json -Depth 8),[Text.UTF8Encoding]::new($false))
$receipt|ConvertTo-Json -Depth 8
