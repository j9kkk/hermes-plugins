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
  if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
    $candidates += (Join-Path $env:LOCALAPPDATA "hermes\desktop-plugins")
  }
  if (-not [string]::IsNullOrWhiteSpace($env:APPDATA)) {
    $candidates += (Join-Path $env:APPDATA "hermes\desktop-plugins")
  }
  if (-not [string]::IsNullOrWhiteSpace($env:USERPROFILE)) {
    $candidates += (Join-Path $env:USERPROFILE ".hermes\desktop-plugins")
  }

  $detectedRoot = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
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

function Get-RemoteSha256 {
  $sshArgs = @("-o", "BatchMode=yes", "-o", "ConnectTimeout=5")
  if ($Port -gt 0) { $sshArgs += @("-p", "$Port") }
  if (-not [string]::IsNullOrWhiteSpace($IdentityFile)) { $sshArgs += @("-i", $IdentityFile) }
  $escaped = $RemotePluginJs.Replace("'", "'""'""'")
  $remoteCmd = "if command -v sha256sum >/dev/null 2>&1; then sha256sum -- '$escaped' | awk '{print `$1}'; elif command -v shasum >/dev/null 2>&1; then shasum -a 256 -- '$escaped' | awk '{print `$1}'; fi"
  $sshArgs += @($RemoteHost, $remoteCmd)
  try {
    $out = (& ssh @sshArgs 2>$null)
    if ($LASTEXITCODE -ne 0 -or $null -eq $out) {
      return ""
    }
    $firstLine = $out | Select-Object -First 1
    if ($null -eq $firstLine -or [string]::IsNullOrWhiteSpace([string]$firstLine)) {
      return ""
    }
    $hash = ([string]$firstLine).Trim().ToLowerInvariant()
    if ($hash -match '^[0-9a-f]{64}$') {
      return $hash
    }
  } catch {
    # Fallback to scp if ssh hash probe is unavailable
  }
  return ""
}

function Sync-Once {
  New-Item -ItemType Directory -Force -Path $LocalPluginDir | Out-Null
  $localBytes = if (Test-Path $localPluginJs) { [System.IO.File]::ReadAllBytes($localPluginJs) } else { $null }
  $localHash = if ($null -ne $localBytes) { Get-BytesSha256 $localBytes } else { "" }
  $ts = Get-Date -Format "HH:mm:ss"

  # Lightweight remote SHA-256 check avoids re-downloading ~470 KB over scp every watch tick
  if (-not [string]::IsNullOrWhiteSpace($localHash)) {
    $probedHash = Get-RemoteSha256
    if (-not [string]::IsNullOrWhiteSpace($probedHash) -and $probedHash -eq $localHash) {
      if (-not $Watch) {
        $localText = [System.Text.Encoding]::UTF8.GetString($localBytes)
        $identity = Extract-BuildIdentity $localText
        Write-Host "[$ts] [UP-TO-DATE] $identity sha256=$($localHash.Substring(0, 12)) -> $localPluginJs"
      }
      return $false
    }
  }

  $stageFile = Join-Path $LocalPluginDir (".plugin.js.sync-" + [guid]::NewGuid().ToString("N") + ".tmp")
  try {
    $scpArgs = @("-q")
    if ($Port -gt 0) { $scpArgs += @("-P", "$Port") }
    if (-not [string]::IsNullOrWhiteSpace($IdentityFile)) { $scpArgs += @("-i", $IdentityFile) }
    $scpArgs += @("${RemoteHost}:${RemotePluginJs}", $stageFile)
    & scp @scpArgs
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $stageFile)) {
      throw "scp failed (exit=$LASTEXITCODE) from ${RemoteHost}:${RemotePluginJs}"
    }

    $remoteBytes = [System.IO.File]::ReadAllBytes($stageFile)
    if ($remoteBytes.Length -lt 1024) {
      throw "Downloaded plugin.js looks truncated ($($remoteBytes.Length) bytes)"
    }
    $remoteHash = Get-BytesSha256 $remoteBytes
    $remoteText = [System.Text.Encoding]::UTF8.GetString($remoteBytes)
    $identity = Extract-BuildIdentity $remoteText
    $ts = Get-Date -Format "HH:mm:ss"

    if ($remoteHash -eq $localHash) {
      if (-not $Watch) {
        Write-Host "[$ts] [UP-TO-DATE] $identity sha256=$($remoteHash.Substring(0, 12)) -> $localPluginJs"
      }
      return $false
    }

    # Same-volume atomic replace with short retry loop for transient Electron read locks
    for ($attempt = 1; $attempt -le 3; $attempt++) {
      try {
        if (Test-Path $localPluginJs) {
          [System.IO.File]::Replace($stageFile, $localPluginJs, $null)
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
  }
}

if ($Watch) {
  Write-Host "[agent-monitor] Watching ${RemoteHost}:${RemotePluginJs} every ${IntervalSeconds}s (Ctrl+C to stop)..."
  while ($true) {
    try {
      [void](Sync-Once)
    } catch {
      $ts = Get-Date -Format "HH:mm:ss"
      Write-Warning "[$ts] Sync attempt failed: $($_.Exception.Message)"
    }
    Start-Sleep -Seconds ([Math]::Max(1, $IntervalSeconds))
  }
} else {
  [void](Sync-Once)
}
