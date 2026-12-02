$ErrorActionPreference = "Stop"
$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $AppDir
$WwwDir = Join-Path $AppDir "www"

New-Item -ItemType Directory -Force -Path (Join-Path $WwwDir "web"), (Join-Path $WwwDir "shared"), (Join-Path $WwwDir "shell") | Out-Null
Copy-Item -Path (Join-Path $RootDir "web\*") -Destination (Join-Path $WwwDir "web") -Recurse -Force
Copy-Item -Path (Join-Path $RootDir "shared\*") -Destination (Join-Path $WwwDir "shared") -Recurse -Force
Copy-Item -Path (Join-Path $AppDir "shell\*") -Destination (Join-Path $WwwDir "shell") -Recurse -Force

# Keep root app/www/index.html pointed at the mobile app shell
$EntryHtml = @"
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="refresh" content="0; url=shell/index.html" />
  <title>SURYA Fashion Premium</title>
</head>
<body>
  <script>window.location.replace("shell/index.html");</script>
</body>
</html>
"@
Set-Content -Path (Join-Path $WwwDir "index.html") -Value $EntryHtml -Encoding UTF8

Write-Host "Synced web/, shared/, and app/shell/ into app/www/"
