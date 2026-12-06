$ErrorActionPreference = 'Stop'

$appRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..\web')).Path
$appOrigin = 'http://localhost:8000'
$ollamaBaseUrl = 'http://127.0.0.1:11434'
$ollamaExe = (Get-Command ollama.exe -ErrorAction SilentlyContinue).Source

if ([string]::IsNullOrWhiteSpace($ollamaExe)) {
  $ollamaExe = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
}
if (-not (Test-Path -LiteralPath $ollamaExe)) {
  throw 'Ollama was not found. Install Ollama, then run this launcher again.'
}

$userOrigins = [Environment]::GetEnvironmentVariable('OLLAMA_ORIGINS', 'User')
if ([string]::IsNullOrWhiteSpace($userOrigins)) {
  $userOrigins = $env:OLLAMA_ORIGINS
}
$origins = @($userOrigins -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
if ($origins -notcontains $appOrigin) {
  $origins += $appOrigin
}
$ollamaOrigins = $origins -join ','
[Environment]::SetEnvironmentVariable('OLLAMA_ORIGINS', $ollamaOrigins, 'User')
$env:OLLAMA_ORIGINS = $ollamaOrigins
Write-Host "Configured Ollama browser access for $appOrigin."

function Test-OllamaCors {
  try {
    $response = Invoke-WebRequest `
      -Uri "$ollamaBaseUrl/api/chat" `
      -Method Options `
      -Headers @{
        Origin = $appOrigin
        'Access-Control-Request-Method' = 'POST'
        'Access-Control-Request-Headers' = 'content-type'
      } `
      -UseBasicParsing `
      -TimeoutSec 3
    $allowedOrigins = @($response.Headers['Access-Control-Allow-Origin'])
    return ($allowedOrigins -contains $appOrigin) -or ($allowedOrigins -contains '*')
  } catch {
    return $false
  }
}

function Wait-ForOllama {
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    try {
      return Invoke-RestMethod -Uri "$ollamaBaseUrl/api/tags" -TimeoutSec 2
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  throw 'Ollama did not become ready on port 11434.'
}

$ollamaListeners = @(
  Get-NetTCPConnection -LocalPort 11434 -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique
)

if ($ollamaListeners.Count -gt 0 -and -not (Test-OllamaCors)) {
  $serverProcesses = @()
  foreach ($ownerPid in $ollamaListeners) {
    $serverProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $ownerPid"
    $isOllamaServe = $serverProcess -and
      [string]::Equals($serverProcess.ExecutablePath, $ollamaExe, [StringComparison]::OrdinalIgnoreCase) -and
      $serverProcess.CommandLine -match '(?i)\sserve(\s|$)'
    if (-not $isOllamaServe) {
      throw "Port 11434 is occupied by a process that is not Ollama. Close that app and retry; the launcher will not stop it."
    }
    $serverProcesses += $serverProcess
  }

  foreach ($serverProcess in $serverProcesses) {
    Stop-Process -Id $serverProcess.ProcessId -ErrorAction Stop
  }
  Start-Sleep -Seconds 2
}

$ollamaListeners = @(
  Get-NetTCPConnection -LocalPort 11434 -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique
)
if ($ollamaListeners.Count -eq 0) {
  Start-Process -FilePath $ollamaExe -ArgumentList 'serve' -WindowStyle Hidden | Out-Null
}

$ollamaTags = Wait-ForOllama
Write-Host 'Ollama API is ready.'

$hasDefaultModel = @($ollamaTags.models | Where-Object { $_.name -match '^llama3\.2(?::|$)' }).Count -gt 0
if (-not $hasDefaultModel) {
  $downloadModel = Read-Host 'The UTS default Ollama model (llama3.2) is missing. Download it now? [y/N]'
  if ($downloadModel -match '^(y|yes)$') {
    & $ollamaExe pull llama3.2
    if ($LASTEXITCODE -ne 0) {
      throw 'Ollama failed to download llama3.2.'
    }
  } else {
    Write-Warning 'No llama3.2 model was found. Install one with "ollama pull llama3.2" or select an installed model in UTS.'
  }
}

$webListeners = @(
  Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique
)
if ($webListeners.Count -gt 0) {
  try {
    $existingPage = Invoke-WebRequest -Uri "$appOrigin/" -UseBasicParsing -TimeoutSec 5
  } catch {
    throw 'Port 8000 is occupied, but the service there did not respond. Close it or free port 8000, then retry.'
  }
  if ($existingPage.Content -notmatch '(?i)<title>\s*Ultimate Tool for Student \(UTS\)\s*</title>') {
    throw 'Port 8000 is serving a different site. Close that server or free port 8000, then retry.'
  }
  Write-Host 'Reusing the existing UTS web server.'
} else {
  $python = Get-Command python.exe -ErrorAction SilentlyContinue
  $pythonLauncher = $false
  if (-not $python) {
    $python = Get-Command py.exe -ErrorAction SilentlyContinue
    $pythonLauncher = $true
  }
  if (-not $python) {
    throw 'Python was not found. Install Python, then run this launcher again.'
  }

  $pythonArguments = if ($pythonLauncher) {
    "-3 -m http.server 8000 --bind 127.0.0.1 --directory `"$appRoot`""
  } else {
    "-m http.server 8000 --bind 127.0.0.1 --directory `"$appRoot`""
  }
  Start-Process -FilePath $python.Source -ArgumentList $pythonArguments -WindowStyle Hidden | Out-Null

  $siteReady = $false
  for ($attempt = 0; $attempt -lt 20; $attempt++) {
    try {
      $page = Invoke-WebRequest -Uri "$appOrigin/" -UseBasicParsing -TimeoutSec 2
      if ($page.Content -match '(?i)<title>\s*Ultimate Tool for Student \(UTS\)\s*</title>') {
        $siteReady = $true
        break
      }
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  if (-not $siteReady) {
    throw 'The UTS local web server did not start on port 8000.'
  }
  Write-Host 'Started the UTS local web server.'
}

$launchUrl = "$appOrigin/?provider=ollama"
Start-Process $launchUrl
Write-Host "UTS opened with Ollama selected: $launchUrl"
