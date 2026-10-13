<#
  Pity Counts - find your gacha history link
  Supports: Genshin Impact / Honkai: Star Rail / Zenless Zone Zero (Global and CN clients)

  What it does (read-only):
    1. Reads the game's own log file to find where the game is installed.
    2. Copies the game's web cache file (webCaches\...\Cache_Data\data_2) to a temp file.
    3. Extracts the newest gacha history URL (it contains a temporary, read-only "authkey").
    4. Copies that URL to your clipboard and deletes the temp file.

  It does not modify any game file, does not send anything anywhere, and needs no admin rights.
  Open the gacha history page in game first, then run:
      iex (irm 'https://<this-site>/scripts/get-gacha-url.ps1')
#>

$ErrorActionPreference = 'Stop'

function U([string]$s) { [regex]::Unescape($s) }   # keep this file ASCII-only for PowerShell 5.1

$low = Join-Path $env:USERPROFILE 'AppData\LocalLow'
$games = @(
  @{ Name = 'Genshin Impact';                Logs = @("$low\miHoYo\Genshin Impact\output_log.txt", "$low\miHoYo\Genshin Impact\Player.log");  Data = '(?<p>[A-Za-z]:/[^\r\n]*?(GenshinImpact_Data|YuanShen_Data))' },
  @{ Name = (U '\u539f\u795e (CN)');        Logs = @("$low\miHoYo\$(U '\u539f\u795e')\output_log.txt", "$low\miHoYo\$(U '\u539f\u795e')\Player.log"); Data = '(?<p>[A-Za-z]:/[^\r\n]*?(GenshinImpact_Data|YuanShen_Data))' },
  @{ Name = 'Honkai: Star Rail';            Logs = @("$low\Cognosphere\Star Rail\Player.log", "$low\Cognosphere\Star Rail\Player-prev.log"); Data = '(?<p>[A-Za-z]:/[^\r\n]*?StarRail_Data)' },
  @{ Name = (U '\u5d29\u574f\uff1a\u661f\u7a79\u94c1\u9053 (CN)'); Logs = @("$low\miHoYo\$(U '\u5d29\u574f\uff1a\u661f\u7a79\u94c1\u9053')\Player.log", "$low\miHoYo\$(U '\u5d29\u574f\uff1a\u661f\u7a79\u94c1\u9053')\Player-prev.log"); Data = '(?<p>[A-Za-z]:/[^\r\n]*?StarRail_Data)' },
  @{ Name = 'Zenless Zone Zero';            Logs = @("$low\miHoYo\ZenlessZoneZero\Player.log", "$low\miHoYo\ZenlessZoneZero\Player-prev.log"); Data = '(?<p>[A-Za-z]:/[^\r\n]*?ZenlessZoneZero_Data)' },
  @{ Name = (U '\u7edd\u533a\u96f6 (CN)');  Logs = @("$low\miHoYo\$(U '\u7edd\u533a\u96f6')\Player.log", "$low\miHoYo\$(U '\u7edd\u533a\u96f6')\Player-prev.log"); Data = '(?<p>[A-Za-z]:/[^\r\n]*?ZenlessZoneZero_Data)' }
)

function Read-Shared([string]$path) {
  # The running game keeps its log and web cache open. Open them the way the game expects
  # other readers to (sharing read, write AND delete), so we never need to close the game.
  try {
    $share = [System.IO.FileShare]::ReadWrite -bor [System.IO.FileShare]::Delete
    $fs = [System.IO.File]::Open($path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, $share)
    try {
      $ms = New-Object System.IO.MemoryStream
      $fs.CopyTo($ms)
      return ,$ms.ToArray()   # leading comma: return the byte[] as-is instead of unrolling it
    } finally { $fs.Dispose() }
  } catch {
    # Fallback: copy to a temp file first (some setups still refuse a direct read).
    $tmp = [System.IO.Path]::GetTempFileName()
    try {
      Copy-Item -LiteralPath $path -Destination $tmp -Force -ErrorAction Stop
      return ,[System.IO.File]::ReadAllBytes($tmp)
    } finally { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
  }
}

function Find-DataDir($game) {
  foreach ($log in $game.Logs) {
    if (-not (Test-Path -LiteralPath $log)) { continue }
    $text = [System.Text.Encoding]::UTF8.GetString((Read-Shared $log))
    $m = [regex]::Matches($text, $game.Data)
    if ($m.Count -gt 0) { return ($m[$m.Count - 1].Groups['p'].Value -replace '/', '\') }
  }
  return $null
}

function Find-Url([string]$dataDir) {
  $root = Join-Path $dataDir 'webCaches'
  if (-not (Test-Path -LiteralPath $root)) { return $null }
  $candidates = Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue |
    ForEach-Object { Join-Path $_.FullName 'Cache\Cache_Data\data_2' } |
    Where-Object { Test-Path -LiteralPath $_ } |
    Sort-Object { (Get-Item -LiteralPath $_).LastWriteTime } -Descending
  foreach ($cache in $candidates) {
    try {
      # data_2 is binary; Latin-1 maps every byte 1:1 so the ASCII URLs survive intact.
      $text = [System.Text.Encoding]::GetEncoding(28591).GetString((Read-Shared $cache))
    } catch {
      Write-Host ("  (warn) cannot read {0}: {1}" -f $cache, $_.Exception.Message) -ForegroundColor DarkYellow
      continue
    }
    $urls = [regex]::Matches($text, 'https://[!-~]+?authkey=[!-~]+') |
      ForEach-Object { $_.Value } |
      Where-Object { $_ -match 'gacha|getGachaLog|getLdGachaLog' }
    if ($urls) { return @($urls)[-1] }
  }
  return $null
}

Write-Host ''
Write-Host 'Pity Counts - looking for gacha history links...' -ForegroundColor Cyan
$found = @()
foreach ($g in $games) {
  try {
    $dir = Find-DataDir $g
    if (-not $dir) { continue }
    $url = Find-Url $dir
  } catch {
    # One broken install must not stop the others from being checked.
    Write-Host ("  (error) {0}: {1}" -f $g.Name, $_.Exception.Message) -ForegroundColor Red
    continue
  }
  if ($url) {
    $found += [pscustomobject]@{ Name = $g.Name; Url = $url }
    Write-Host ("  [{0}] {1}" -f $found.Count, $g.Name) -ForegroundColor Green
  } else {
    Write-Host ("  (skip) {0}: open the gacha history page in game first" -f $g.Name) -ForegroundColor DarkYellow
  }
}

if ($found.Count -eq 0) {
  Write-Host ''
  Write-Host 'No link found. Start the game, open Wish/Warp/Signal Search > History, wait for it to load, then run this again.' -ForegroundColor Red
  return
}

$pick = $found[0]
if ($found.Count -gt 1) {
  $n = Read-Host ("Which game? (1-{0})" -f $found.Count)
  if ($n -match '^\d+$' -and [int]$n -ge 1 -and [int]$n -le $found.Count) { $pick = $found[[int]$n - 1] }
}

Set-Clipboard -Value $pick.Url
Write-Host ''
Write-Host ("Copied the {0} link to your clipboard. Paste it on the Pity Counts import page." -f $pick.Name) -ForegroundColor Green
Write-Host 'The link expires in about 24 hours. Do not share it publicly.' -ForegroundColor DarkGray
