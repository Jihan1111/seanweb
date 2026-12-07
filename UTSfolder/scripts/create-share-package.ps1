$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$utsRoot = Join-Path $projectRoot 'UTSfolder'
$releaseDirectory = Join-Path $projectRoot 'release'
$version = (Get-Content -LiteralPath (Join-Path $utsRoot 'package.json') -Raw | ConvertFrom-Json).version
$appName = "UTS-Portable-$version.exe"
$appPath = Join-Path $releaseDirectory $appName

if (-not (Test-Path -LiteralPath $appPath -PathType Leaf)) {
  throw "Build the Windows portable app first. Expected: $appPath"
}

$stagingDirectory = Join-Path ([System.IO.Path]::GetTempPath()) "UTS-Share-Package-$([Guid]::NewGuid().ToString('N'))"
$packageDirectory = Join-Path $stagingDirectory "UTS-Share-Package-$version"
$outputPath = Join-Path $releaseDirectory "UTS-Share-Package-$version.zip"

try {
  New-Item -ItemType Directory -Path $packageDirectory -Force | Out-Null
  Copy-Item -LiteralPath (Join-Path $utsRoot 'share\START-HERE.txt') -Destination $packageDirectory
  Copy-Item -LiteralPath (Join-Path $utsRoot 'share\Start UTS.bat') -Destination $packageDirectory
  Copy-Item -LiteralPath (Join-Path $utsRoot 'share\Start UTS.html') -Destination $packageDirectory
  Copy-Item -LiteralPath $appPath -Destination $packageDirectory

  $supabaseDirectory = Join-Path $packageDirectory 'supabase'
  New-Item -ItemType Directory -Path $supabaseDirectory | Out-Null
  Copy-Item -LiteralPath (Join-Path $utsRoot 'supabase\setup.sql') -Destination $supabaseDirectory
  Copy-Item -LiteralPath (Join-Path $utsRoot 'supabase\README.md') -Destination $supabaseDirectory

  $hash = (Get-FileHash -LiteralPath (Join-Path $packageDirectory $appName) -Algorithm SHA256).Hash.ToLowerInvariant()
  [System.IO.File]::WriteAllText(
    (Join-Path $packageDirectory 'SHA256SUMS.txt'),
    "$hash  $appName`r`n",
    [System.Text.Encoding]::ASCII
  )

  Compress-Archive -Path (Join-Path $packageDirectory '*') -DestinationPath $outputPath -CompressionLevel Optimal -Force
  if (-not (Test-Path -LiteralPath $outputPath -PathType Leaf)) {
    throw 'The share package ZIP was not created.'
  }

  Write-Output "Created $outputPath"
} finally {
  if (Test-Path -LiteralPath $stagingDirectory -PathType Container) {
    $resolvedStagingDirectory = (Resolve-Path -LiteralPath $stagingDirectory).Path
    $temporaryRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath())
    if ($resolvedStagingDirectory.StartsWith($temporaryRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
      Remove-Item -LiteralPath $resolvedStagingDirectory -Recurse -Force
    }
  }
}
