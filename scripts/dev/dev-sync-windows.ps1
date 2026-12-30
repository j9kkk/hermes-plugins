<#
.SYNOPSIS
  Sync Agent Monitor's built Desktop UI bundle (desktop/plugin.js) from a remote
  Linux Hermes server into the local Windows Hermes Desktop plugin directory.

.DESCRIPTION
  Development-only companion script (kept strictly outside the published plugin
  directory per Hermes Catalog Rule #3). Checks the remote SHA-256 over SSH
  before transferring desktop/plugin.js and atomically updates Hermes Desktop's
  local agent-monitor\plugin.js ONLY when the content hash changes, preserving
  .hermes-package.json so Electron's file watcher hot-reloads in 1-2s.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\dev\dev-sync-windows.ps1 -RemoteHost user@hermes-server

.EXAMPLE
  $env:AGENT_MONITOR_REMOTE_HOST = "user@hermes-server"
  powershell -ExecutionPolicy Bypass -File .\scripts\dev\dev-sync-windows.ps1 -Watch

.NOTES
  Works with both Windows built-in PowerShell 5.1 (powershell) and PowerShell 7+ (pwsh).
#>
[CmdletBinding()]
param(
  [string]$RemoteHost = $env:AGENT_MONITOR_REMOTE_HOST,
  [string]$RemotePluginJs = "project/hermes-plugins/agent-monitor/desktop/plugin.js",
  [string]$LocalPluginDir = "",
  [int]$Port = 0,
  [string]$IdentityFile = "",
  [switch]$Watch,
  [int]$IntervalSeconds = 2
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($RemoteHost)) {
  throw "RemoteHost is required. Pass -RemoteHost <user@host> or set `$env:AGENT_MONITOR_REMOTE_HOST."
}

if ([string]::IsNullOrWhiteSpace($LocalPluginDir)) {
  $candidates = @()
  if (-not [string]::IsNullOrWhiteSpace($env:USERPROFILE)) {
    $candidates += (Join-Path $env:USERPROFILE ".hermes\desktop-plugins")
  }
  if (-not [string]::IsNullOrWhiteSpace($env:APPDATA)) {
    $candidates += (Join-Path $env:APPDATA "hermes\desktop-plugins")
    $candidates += (Join-Path $env:APPDATA "Hermes Agent\desktop-plugins")
    $candidates += (Join-Path $env:APPDATA "hermes-desktop\desktop-plugins")
  }
  if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
    $candidates += (Join-Path $env:LOCALAPPDATA "hermes\desktop-plugins")
    $candidates += (Join-Path $env:LOCALAPPDATA "Hermes Agent\desktop-plugins")
  }

  # Prefer the candidate that already has an installed agent-monitor plugin.js or .hermes-package.json
  $detectedRoot = $candidates | Where-Object {
    (Test-Path (Join-Path $_ "agent-monitor\plugin.js")) -or (Test-Path (Join-Path $_ "agent-monitor\.hermes-package.json"))
  } | Select-Object -First 1
  if (-not $detectedRoot) {
    $detectedRoot = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
  }
  if (-not $detectedRoot) {
    if ($candidates.Count -gt 0) {
      $detectedRoot = $candidates[0]
    } else {
      throw "Could not determine Hermes Desktop plugin directory (LOCALAPPDATA/APPDATA/USERPROFILE unset). Pass -LocalPluginDir explicitly."
    }
  }
  $LocalPluginDir = Join-Path $detectedRoot "agent-monitor"
}

$localPluginJs = Join-Path $LocalPluginDir "plugin.js"

function Get-BytesSha256([byte[]]$Bytes) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    return ([System.BitConverter]::ToString($sha.ComputeHash($Bytes)) -replace '-', '').ToLowerInvariant()
  } finally {
    $sha.Dispose()
  }
}

function Extract-BuildIdentity([string]$Text) {
  $ver = if ($Text -match 'const PLUGIN_VERSION = "([^"]+)"') { $Matches[1] } else { "unknown" }
  $build = if ($Text -match 'const UI_BUILD = "([^"]+)"') { $Matches[1] } else { "unknown" }
  return "v$ver ($build)"
}

function Format-WinArg([string]$Arg) {
  if ([string]::IsNullOrEmpty($Arg)) { return '""' }
  if ($Arg -notmatch '[\s"]') { return $Arg }
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.Append('"')
  $bsCount = 0
  for ($i = 0; $i -lt $Arg.Length; $i++) {
    $ch = $Arg[$i]
    if ($ch -eq '\') {
      $bsCount++
    } elseif ($ch -eq '"') {
      [void]$sb.Append('\', $bsCount * 2 + 1)
      [void]$sb.Append('"')
      $bsCount = 0
    } else {
      if ($bsCount -gt 0) {
        [void]$sb.Append('\', $bsCount)
        $bsCount = 0
      }
      [void]$sb.Append($ch)
    }
  }
  if ($bsCount -gt 0) {
    [void]$sb.Append('\', $bsCount * 2)
  }
  [void]$sb.Append('"')
  return $sb.ToString()
}

function Escape-PosixSingleQuoted([string]$Text) {
  return $Text.Replace("'", "'""'""'")
}

function New-SshBaseArgs([int]$ConnectTimeout = 8) {
  $argsList = @("-n", "-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=$ConnectTimeout", "-o", "ServerAliveInterval=5", "-o", "ServerAliveCountMax=2")
  if ($Port -gt 0) { $argsList += @("-p", "$Port") }
  if (-not [string]::IsNullOrWhiteSpace($IdentityFile)) { $argsList += @("-i", $IdentityFile) }
  return $argsList
}

function Get-RemoteSha256 {
  $escaped = Escape-PosixSingleQuoted $RemotePluginJs
  $remoteCmd = "sha256sum -- '$escaped' 2>/dev/null || shasum -a 256 -- '$escaped' 2>/dev/null"
  $sshArgs = (New-SshBaseArgs -ConnectTimeout 8) + @($RemoteHost, $remoteCmd)
  try {
    $out = (& ssh @sshArgs 2>$null)
    if ($LASTEXITCODE -ne 0 -or $null -eq $out) {
      return ""
    }
    foreach ($line in @($out)) {
      if ($null -ne $line -and ([string]$line) -match '^\s*([0-9a-fA-F]{64})\b') {
        return $Matches[1].ToLowerInvariant()
      }
    }
  } catch {
    # Fallback to full download if hash probe is unavailable
  }
  return ""
}

function Copy-RemoteFileViaSsh([string]$DestPath) {
  # Uses ssh exec ("cat") instead of scp/SFTP so Tailscale SSH and OpenSSH 9.5+ work identically without SFTP stalls.
  $escaped = Escape-PosixSingleQuoted $RemotePluginJs
  $remoteCmd = "cat -- '$escaped'"
  $sshArgs = (New-SshBaseArgs -ConnectTimeout 10) + @($RemoteHost, $remoteCmd)

  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = "ssh"
  $psi.Arguments = (($sshArgs | ForEach-Object { Format-WinArg $_ }) -join ' ')
  $psi.UseShellExecute = $false
  $psi.RedirectStandardInput = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.CreateNoWindow = $true

  $proc = New-Object System.Diagnostics.Process
  $proc.StartInfo = $psi
  try {
    if (-not $proc.Start()) {
      throw "Failed to start ssh process"
    }
    $proc.StandardInput.Close()
    $stderrTask = $proc.StandardError.ReadToEndAsync()
    $fs = [System.IO.File]::Create($DestPath)
    try {
      $proc.StandardOutput.BaseStream.CopyTo($fs)
    } finally {
      $fs.Dispose()
    }
    if (-not $proc.WaitForExit(15000)) {
      try { $proc.Kill() } catch {}
      throw "ssh cat timed out after 15s from ${RemoteHost}:${RemotePluginJs}"
    }
    $stderrText = $stderrTask.GetAwaiter().GetResult()
    if ($proc.ExitCode -ne 0) {
      $errDetail = if ([string]::IsNullOrWhiteSpace($stderrText)) { "exit=$($proc.ExitCode)" } else { $stderrText.Trim() }
      throw "ssh cat failed from ${RemoteHost}:${RemotePluginJs} ($errDetail)"
    }
  } finally {
    $proc.Dispose()
  }
}

function Sync-Once([switch]$AlwaysLogUpToDate) {
  New-Item -ItemType Directory -Force -Path $LocalPluginDir | Out-Null
  $localBytes = if (Test-Path $localPluginJs) { [System.IO.File]::ReadAllBytes($localPluginJs) } else { $null }
  $localHash = if ($null -ne $localBytes) { Get-BytesSha256 $localBytes } else { "" }
  $ts = Get-Date -Format "HH:mm:ss"

  # Lightweight remote SHA-256 check avoids re-downloading ~680 KB every watch tick
  $probedHash = Get-RemoteSha256
  if (-not [string]::IsNullOrWhiteSpace($localHash) -and -not [string]::IsNullOrWhiteSpace($probedHash) -and $probedHash -eq $localHash) {
    if ($AlwaysLogUpToDate -or -not $Watch) {
      $localText = [System.Text.Encoding]::UTF8.GetString($localBytes)
      $identity = Extract-BuildIdentity $localText
      Write-Host "[$ts] [UP-TO-DATE] $identity sha256=$($localHash.Substring(0, 12)) -> $localPluginJs"
    }
    return $false
  }

  $stageFile = Join-Path $LocalPluginDir (".plugin.js.sync-" + [guid]::NewGuid().ToString("N") + ".tmp")
  $backupFile = Join-Path $LocalPluginDir (".plugin.js.bak-" + [guid]::NewGuid().ToString("N") + ".tmp")
  try {
    Copy-RemoteFileViaSsh -DestPath $stageFile
    if (-not (Test-Path $stageFile)) {
      throw "Downloaded file missing at $stageFile"
    }

    $remoteBytes = [System.IO.File]::ReadAllBytes($stageFile)
    if ($remoteBytes.Length -lt 1024) {
      throw "Downloaded plugin.js looks truncated ($($remoteBytes.Length) bytes)"
    }
    $remoteHash = Get-BytesSha256 $remoteBytes
    if (-not [string]::IsNullOrWhiteSpace($probedHash) -and $remoteHash -ne $probedHash) {
      throw "SHA-256 mismatch after ssh transfer (expected $($probedHash.Substring(0, 12)), got $($remoteHash.Substring(0, 12)); check for shell MOTD/banner output on non-interactive ssh)"
    }
    $remoteText = [System.Text.Encoding]::UTF8.GetString($remoteBytes)
    $identity = Extract-BuildIdentity $remoteText
    $ts = Get-Date -Format "HH:mm:ss"

    if ($remoteHash -eq $localHash) {
      if ($AlwaysLogUpToDate -or -not $Watch) {
        Write-Host "[$ts] [UP-TO-DATE] $identity sha256=$($remoteHash.Substring(0, 12)) -> $localPluginJs"
      }
      return $false
    }

    # Same-volume atomic replace with short retry loop for transient Electron read locks.
    # Pass a concrete temp backup path (not $null, which PowerShell 5.1 coerces to "" and triggers ArgumentException).
    for ($attempt = 1; $attempt -le 3; $attempt++) {
      try {
        if (Test-Path $localPluginJs) {
          [System.IO.File]::Replace($stageFile, $localPluginJs, $backupFile)
        } else {
          [System.IO.File]::Move($stageFile, $localPluginJs)
        }
        break
      } catch [System.IO.IOException], [System.UnauthorizedAccessException] {
        if ($attempt -eq 3) { throw }
        Start-Sleep -Milliseconds 100
      }
    }

    Write-Host "[$ts] [SYNCED] $identity sha256=$($remoteHash.Substring(0, 12)) -> $localPluginJs" -ForegroundColor Green
    Write-Host "         Hermes Desktop should hot-reload within 1-2s (or press Ctrl+K -> Reload desktop plugins)."
    return $true
  } finally {
    if (Test-Path $stageFile) {
      Remove-Item -Force $stageFile -ErrorAction SilentlyContinue
    }
    if (Test-Path $backupFile) {
      Remove-Item -Force $backupFile -ErrorAction SilentlyContinue
    }
  }
}

if ($Watch) {
  Write-Host "[agent-monitor] Watching ${RemoteHost}:${RemotePluginJs} -> $localPluginJs every ${IntervalSeconds}s (Ctrl+C to stop)..."
  $firstTick = $true
  while ($true) {
    try {
      [void](Sync-Once -AlwaysLogUpToDate:$firstTick)
      $firstTick = $false
    } catch {
      $ts = Get-Date -Format "HH:mm:ss"
      Write-Warning "[$ts] Sync attempt failed: $($_.Exception.Message)"
    }
    Start-Sleep -Seconds ([Math]::Max(1, $IntervalSeconds))
  }
} else {
  [void](Sync-Once -AlwaysLogUpToDate)
}
