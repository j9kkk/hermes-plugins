<#
.SYNOPSIS
  Sync Agent Monitor's built Desktop UI bundle (desktop/plugin.js) from a remote
  Linux Hermes server into the local Windows Hermes Desktop plugin directory.

.DESCRIPTION
  Development-only companion script (kept strictly outside the published plugin
  directory per Hermes Catalog Rule #3). Uses a single SSH exec call per tick to
  compare the remote SHA-256 and stream a gzip-compressed desktop/plugin.js ONLY
  when changed (~5x smaller over slow/DERP links), enforcing a real process-level
  timeout on both stdout and stderr so stalled Tailscale SSH / OpenSSH connections
  never hang silently. Atomically replaces Hermes Desktop's local
  agent-monitor\plugin.js while preserving .hermes-package.json so Electron's
  file watcher hot-reloads in 1-2s.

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
  [int]$IntervalSeconds = 3,
  [int]$TimeoutSeconds = 45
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

function Expand-GzipBytes([byte[]]$Compressed) {
  $inStream = New-Object System.IO.MemoryStream(, $Compressed)
  $outStream = New-Object System.IO.MemoryStream
  try {
    $gz = New-Object System.IO.Compression.GZipStream($inStream, [System.IO.Compression.CompressionMode]::Decompress)
    try {
      $gz.CopyTo($outStream)
    } finally {
      $gz.Dispose()
    }
    return $outStream.ToArray()
  } finally {
    $outStream.Dispose()
    $inStream.Dispose()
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

function New-SshBaseArgs([int]$ConnectTimeout = 10) {
  $argsList = @("-n", "-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=$ConnectTimeout", "-o", "ServerAliveInterval=5", "-o", "ServerAliveCountMax=3")
  if ($Port -gt 0) { $argsList += @("-p", "$Port") }
  if (-not [string]::IsNullOrWhiteSpace($IdentityFile)) { $argsList += @("-i", $IdentityFile) }
  return $argsList
}

function Fetch-RemoteSnapshot([string]$KnownLocalHash) {
  # Single SSH exec call per tick: checks remote SHA-256 and streams gzip-compressed file ONLY when changed (~5x smaller over Tailscale DERP).
  $escapedPath = Escape-PosixSingleQuoted $RemotePluginJs
  $escapedHash = Escape-PosixSingleQuoted $KnownLocalHash
  $remoteCmd = "f='$escapedPath'; [ -f `"`$f`" ] || exit 44; h=`$(sha256sum -- `"`$f`" 2>/dev/null | awk '{print `$1}'); if [ -z `"`$h`" ]; then h=`$(shasum -a 256 -- `"`$f`" 2>/dev/null | awk '{print `$1}'); fi; [ -n `"`$h`" ] || exit 45; if [ `"`$h`" = '$escapedHash' ]; then printf 'AM_SAME %s\n' `"`$h`"; elif command -v gzip >/dev/null 2>&1; then printf 'AM_DIFF_GZ %s\n' `"`$h`"; gzip -c -6 -- `"`$f`"; else printf 'AM_DIFF %s\n' `"`$h`"; cat -- `"`$f`"; fi"

  $connectSec = [Math]::Max(5, [Math]::Min(15, $TimeoutSeconds))
  $sshArgs = (New-SshBaseArgs -ConnectTimeout $connectSec) + @($RemoteHost, $remoteCmd)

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
  $ms = New-Object System.IO.MemoryStream
  try {
    if (-not $proc.Start()) {
      throw "Failed to start ssh process"
    }
    $proc.StandardInput.Close()

    # Drain stdout and stderr concurrently with a real deadline (works on PowerShell 5.1 & 7+)
    $copyTask = $proc.StandardOutput.BaseStream.CopyToAsync($ms)
    $stderrTask = $proc.StandardError.ReadToEndAsync()

    $deadlineMs = [Math]::Max(5000, $TimeoutSeconds * 1000)
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    if (-not $copyTask.Wait($deadlineMs)) {
      $rxKb = [Math]::Round($ms.Length / 1024.0, 1)
      try { $proc.Kill() } catch {}
      try { [void]$copyTask.Wait(1000) } catch {}
      throw "ssh timed out after ${TimeoutSeconds}s talking to $RemoteHost (received ${rxKb} KB so far; try increasing -TimeoutSeconds if on a slow DERP relay)"
    }
    $remMs = [Math]::Max(1000, $deadlineMs - [int]$sw.ElapsedMilliseconds)
    if (-not $proc.WaitForExit($remMs)) {
      $rxKb = [Math]::Round($ms.Length / 1024.0, 1)
      try { $proc.Kill() } catch {}
      try { [void]$copyTask.Wait(1000) } catch {}
      throw "ssh exit timed out after ${TimeoutSeconds}s from $RemoteHost (received ${rxKb} KB)"
    }
    try { [void]$stderrTask.Wait(2000) } catch {}
    $stderrText = if ($stderrTask.IsCompleted -and -not $stderrTask.IsFaulted) { $stderrTask.GetAwaiter().GetResult() } else { "" }

    if ($proc.ExitCode -eq 44) {
      throw "Remote file not found: ${RemoteHost}:${RemotePluginJs}"
    }
    if ($proc.ExitCode -eq 45) {
      throw "Neither sha256sum nor shasum is available on $RemoteHost"
    }
    if ($proc.ExitCode -ne 0) {
      $errDetail = if ([string]::IsNullOrWhiteSpace($stderrText)) { "exit=$($proc.ExitCode)" } else { $stderrText.Trim() }
      throw "ssh failed for ${RemoteHost}:${RemotePluginJs} ($errDetail)"
    }

    $rawBytes = $ms.ToArray()
    $nlIdx = [Array]::IndexOf($rawBytes, [byte]10)
    if ($nlIdx -lt 0) {
      $preview = [System.Text.Encoding]::UTF8.GetString($rawBytes, 0, [Math]::Min(120, $rawBytes.Length)).Trim()
      throw "Unexpected ssh response without header line (got: '$preview')"
    }
    $headerLine = [System.Text.Encoding]::UTF8.GetString($rawBytes, 0, $nlIdx).TrimEnd("`r")

    if ($headerLine -match '^AM_SAME ([0-9a-fA-F]{64})$') {
      return [PSCustomObject]@{
        Changed   = $false
        Hash      = $Matches[1].ToLowerInvariant()
        Bytes     = $null
        WireBytes = $rawBytes.Length
      }
    }
    if ($headerLine -match '^AM_DIFF(_GZ)? ([0-9a-fA-F]{64})$') {
      $isGz = ($Matches[1] -eq '_GZ')
      $expectedHash = $Matches[2].ToLowerInvariant()
      $bodyOffset = $nlIdx + 1
      $bodyLen = $rawBytes.Length - $bodyOffset
      if ($bodyLen -lt 64) {
        throw "Downloaded payload looks truncated ($bodyLen bytes)"
      }
      $wireBody = New-Object byte[] $bodyLen
      [System.Buffer]::BlockCopy($rawBytes, $bodyOffset, $wireBody, 0, $bodyLen)
      $plainBytes = if ($isGz) { Expand-GzipBytes $wireBody } else { $wireBody }
      if ($plainBytes.Length -lt 1024) {
        throw "Downloaded plugin.js looks truncated ($($plainBytes.Length) bytes)"
      }
      $actualHash = Get-BytesSha256 $plainBytes
      if ($actualHash -ne $expectedHash) {
        throw "SHA-256 mismatch after ssh transfer (expected $($expectedHash.Substring(0, 12)), got $($actualHash.Substring(0, 12)); check for shell MOTD/banner output on non-interactive ssh)"
      }
      return [PSCustomObject]@{
        Changed   = $true
        Hash      = $actualHash
        Bytes     = $plainBytes
        WireBytes = $bodyLen
        IsGzip    = $isGz
      }
    }

    $safeHeader = if ($headerLine.Length -gt 120) { $headerLine.Substring(0, 120) + "..." } else { $headerLine }
    throw "Unexpected ssh header '$safeHeader' (check for shell MOTD/banner output on non-interactive ssh)"
  } finally {
    $ms.Dispose()
    $proc.Dispose()
  }
}

function Sync-Once([switch]$AlwaysLogUpToDate) {
  New-Item -ItemType Directory -Force -Path $LocalPluginDir | Out-Null
  $localBytes = if (Test-Path $localPluginJs) { [System.IO.File]::ReadAllBytes($localPluginJs) } else { $null }
  $localHash = if ($null -ne $localBytes) { Get-BytesSha256 $localBytes } else { "" }

  $snap = Fetch-RemoteSnapshot -KnownLocalHash $localHash
  $ts = Get-Date -Format "HH:mm:ss"

  if (-not $snap.Changed) {
    if ($AlwaysLogUpToDate -or -not $Watch) {
      $localText = [System.Text.Encoding]::UTF8.GetString($localBytes)
      $identity = Extract-BuildIdentity $localText
      Write-Host "[$ts] [UP-TO-DATE] $identity sha256=$($snap.Hash.Substring(0, 12)) -> $localPluginJs"
    }
    return $false
  }

  $remoteBytes = $snap.Bytes
  $remoteHash = $snap.Hash
  $remoteText = [System.Text.Encoding]::UTF8.GetString($remoteBytes)
  $identity = Extract-BuildIdentity $remoteText
  $wireKb = [Math]::Round($snap.WireBytes / 1024.0, 1)
  $plainKb = [Math]::Round($remoteBytes.Length / 1024.0, 1)
  $sizeTag = if ($snap.IsGzip) { "${wireKb}KB gz -> ${plainKb}KB" } else { "${plainKb}KB" }

  $stageFile = Join-Path $LocalPluginDir (".plugin.js.sync-" + [guid]::NewGuid().ToString("N") + ".tmp")
  $backupFile = Join-Path $LocalPluginDir (".plugin.js.bak-" + [guid]::NewGuid().ToString("N") + ".tmp")
  try {
    [System.IO.File]::WriteAllBytes($stageFile, $remoteBytes)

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

    Write-Host "[$ts] [SYNCED] $identity ($sizeTag) sha256=$($remoteHash.Substring(0, 12)) -> $localPluginJs" -ForegroundColor Green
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
  Write-Host "[agent-monitor] Watching ${RemoteHost}:${RemotePluginJs} -> $localPluginJs every ${IntervalSeconds}s (timeout=${TimeoutSeconds}s, Ctrl+C to stop)..."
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
