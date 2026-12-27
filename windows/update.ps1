# StarkTV update helper. StarkTV starts this just before it closes:
#   1. wait for StarkTV to close   2. copy the new version over the old one   3. start the new version
# The new version has already been downloaded and unpacked to -Src; nothing here needs the internet.
param([string]$Src = '', [string]$Dest = '', [string]$NewExe = '', [string]$OldExe = '', [string]$LogFile = '')
$ErrorActionPreference = 'Continue'

function Write-Note([string]$Text) {
  if (-not $LogFile) { return }
  try { Add-Content -LiteralPath $LogFile -Value ((Get-Date).ToUniversalTime().ToString('o') + ' update: ' + $Text) } catch {}
}
function Start-App([string]$ExePath) {
  if (-not ($ExePath -and (Test-Path -LiteralPath $ExePath))) { Write-Note ('cannot start, missing: ' + $ExePath); return }
  # a freshly downloaded program can be blocked by Windows (mark-of-the-web), which stops it launching – clear it
  try { Get-ChildItem -LiteralPath $Dest -Recurse -Include *.exe,*.dll -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue } catch {}
  try { Start-Process -FilePath $ExePath -WorkingDirectory $Dest; Write-Note ('started ' + (Split-Path -Leaf $ExePath)) }
  catch {
    Write-Note ('start failed: ' + $_.Exception.Message); Start-Sleep -Milliseconds 800
    try { Start-Process -FilePath $ExePath -WorkingDirectory $Dest; Write-Note 'started on retry' }
    catch { Write-Note ('start failed again: ' + $_.Exception.Message) }
  }
}

Write-Note ('installer started (pid ' + $PID + '): ' + $NewExe + ' into ' + $Dest)
if (-not $Src -or -not $Dest -or -not $NewExe -or -not (Test-Path -LiteralPath (Join-Path $Src $NewExe))) { Write-Note 'nothing to install'; exit 1 }
$folder = $Dest.TrimEnd('\') + '\'
$target = Join-Path $Dest $NewExe

# 1. wait until every StarkTV process from this folder has gone (the window and its background parts)
function Get-Ours { @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($folder, [System.StringComparison]::OrdinalIgnoreCase) }) }
$deadline = (Get-Date).AddSeconds(40)
while (((Get-Ours).Count -gt 0) -and ((Get-Date) -lt $deadline)) { Start-Sleep -Milliseconds 500 }
foreach ($left in (Get-Ours)) { try { Stop-Process -Id $left.Id -Force -ErrorAction SilentlyContinue } catch {} }
Start-Sleep -Milliseconds 700

# 2. copy the new files in (robocopy retries files that are still letting go; 8 or more means it failed)
& robocopy.exe $Src $Dest /E /IS /IT /R:8 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
$copied = $LASTEXITCODE
if (($copied -ge 8) -or -not (Test-Path -LiteralPath $target)) {
  Write-Note ('copy failed (robocopy ' + $copied + ') - starting the version that is there')
  if (Test-Path -LiteralPath $target) { Start-App $target } else { Start-App $OldExe }
  exit 1
}

# the program file is named after its version (StarkTV v4.26.exe): point shortcuts at the new one, remove the old ones
$stale = @(Get-ChildItem -LiteralPath $Dest -Filter 'StarkTV*.exe' -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne $NewExe })
if ($stale.Count -gt 0) {
  try {
    $wsh = New-Object -ComObject WScript.Shell
    $places = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('CommonDesktopDirectory'),
      [Environment]::GetFolderPath('StartMenu'), [Environment]::GetFolderPath('CommonStartMenu'),
      (Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned')) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
    $names = @($stale | ForEach-Object { $_.FullName })
    foreach ($place in $places) {
      foreach ($link in @(Get-ChildItem -LiteralPath $place -Filter '*.lnk' -Recurse -Depth 3 -ErrorAction SilentlyContinue)) {
        try {
          $cut = $wsh.CreateShortcut($link.FullName)
          if ($names -contains $cut.TargetPath) { $cut.TargetPath = $target; $cut.Save(); Write-Note ('shortcut now opens ' + $NewExe + ': ' + $link.Name) }
        } catch {}
      }
    }
  } catch { Write-Note ('shortcuts: ' + $_.Exception.Message) }
  foreach ($old in $stale) { try { Remove-Item -LiteralPath $old.FullName -Force -ErrorAction Stop } catch { Write-Note ('could not remove ' + $old.Name) } }
}

# 3. start the new version
Write-Note ('installed ' + $NewExe)
Start-App $target
exit 0
