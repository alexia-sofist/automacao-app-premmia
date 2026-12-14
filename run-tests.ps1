param (
    [Parameter(Position = 0, Mandatory = $false)]
    [string]$Target = "all",

    [Parameter(Mandatory = $false)]
    [string]$Tag = "",

    [Parameter(Mandatory = $false)]
    [switch]$ClearState
)

$ProjectRoot = $PSScriptRoot
$MaestroCmd = if (Test-Path "C:\maestro\maestro\bin\maestro.bat") { "C:\maestro\maestro\bin\maestro.bat" } else { "maestro" }

# Inspeciona recursivamente o conteudo de um fluxo e de seus subflows
function Get-FlowContentWithSubflows {
    param (
        [string]$FilePath,
        [System.Collections.Generic.HashSet[string]]$Visited = ([System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase))
    )

    if (-not (Test-Path $FilePath) -or $Visited.Contains($FilePath)) {
        return ""
    }
    [void]$Visited.Add($FilePath)

    $content = Get-Content $FilePath -Raw
    $allContent = $content + "`n"

    $dir = Split-Path $FilePath -Parent
    $matchesList = [regex]::Matches($content, '(?m)^\s*(?:-\s*runFlow:[ \t]+|\bfile:[ \t]+)([^\r\n#]+\.ya?ml)')
    foreach ($m in $matchesList) {
        $subPath = $m.Groups[1].Value.Trim()
        $resolved = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($dir, $subPath))
        $allContent += Get-FlowContentWithSubflows -FilePath $resolved -Visited $Visited
    }

    return $allContent
}

# Funcao reutilizavel para recuperacao de OTP de homologacao via Invoke-RestMethod
function Get-AuthenticationOtpCode {
    param (
        [string]$BaseUrl,
        [string]$Cpf,
        [int]$TimeoutSec = 15
    )

    if (-not $BaseUrl) {
        throw "OTP_API_BASE_URL nao configurada."
    }

    $rawUrl = $BaseUrl.Trim()
    if (-not $rawUrl.StartsWith("https://", [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "OTP_API_BASE_URL deve utilizar o protocolo HTTPS."
    }

    if ($rawUrl.Contains("?") -or $rawUrl.Contains("#")) {
        throw "OTP_API_BASE_URL nao deve conter query string ou fragmento."
    }

    $cleanUrl = $rawUrl.TrimEnd('/')
    if (-not $cleanUrl.EndsWith("/signin-otp", [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "OTP_API_BASE_URL deve terminar com o segmento '/signin-otp'."
    }

    if ($cleanUrl -match '\d{11}') {
        throw "OTP_API_BASE_URL nao deve conter CPF embutido na URL."
    }

    if (-not $Cpf) {
        throw "TEST_CPF nao configurado."
    }

    $cleanCpf = ($Cpf -replace '\D', '').Trim()
    if ($cleanCpf.Length -ne 11) {
        throw "TEST_CPF deve conter exatamente 11 digitos numericos."
    }

    $requestUrl = "$cleanUrl/$cleanCpf"

    try {
        $response = Invoke-RestMethod -Uri $requestUrl -Method Get -TimeoutSec $TimeoutSec -ErrorAction Stop
    } catch {
        $statusMsg = if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
            "HTTP $([int]$_.Exception.Response.StatusCode)"
        } else {
            "Falha de comunicacao com a API de homologacao"
        }
        throw "Erro ao consultar a API de homologacao ($statusMsg)."
    }

    if ($null -eq $response) {
        throw "Resposta nula recebida da API de homologacao."
    }

    $token = $null
    if ($response.PSObject -and $response.PSObject.Properties['token']) {
        $token = [string]$response.token
    } elseif ($response -is [System.Collections.IDictionary] -and $response.Contains('token')) {
        $token = [string]$response['token']
    }

    if ($null -eq $token -or $token.Trim() -eq "") {
        throw "Propriedade 'token' ausente na resposta da API de homologacao."
    }

    $trimmedToken = $token.Trim()
    if ($trimmedToken -notmatch '^[0-9]{6}$') {
        throw "Formato do token recebido e invalido (esperado exatamente 6 digitos numericos)."
    }

    return $trimmedToken
}

# Gera o resumo consolidado independente dos relatorios preservando artefatos nativos
function Merge-MaestroHtmlReports {
    param (
        [string]$ReportPath,
        [string]$BatchReportPath,
        [string]$StageAReportPath,
        [string]$StageBReportPath,
        [int]$SelectedCount,
        [bool]$Scenario12Passed,
        [string]$TotalElapsedFormatted
    )

    $batchPassed = 0
    $batchFailed = 0
    $batchTotal = 0

    if ($BatchReportPath -and (Test-Path $BatchReportPath)) {
        $batchContent = [System.IO.File]::ReadAllText($BatchReportPath, [System.Text.Encoding]::UTF8)
        $mTotal = [regex]::Match($batchContent, '(?i)<h5[^>]*>Total number of Flows</h5>\s*<h3[^>]*>(\d+)</h3>')
        if ($mTotal.Success) {
            $batchTotal = [int]$mTotal.Groups[1].Value
        }
        $mPassed = [regex]::Match($batchContent, '(?i)<h5[^>]*>Successful Flows</h5>\s*<h3[^>]*>(\d+)</h3>')
        if ($mPassed.Success) {
            $batchPassed = [int]$mPassed.Groups[1].Value
        }
        $mFailed = [regex]::Match($batchContent, '(?i)<h5[^>]*>Failed Flows</h5>\s*<h3[^>]*>(\d+)</h3>')
        if ($mFailed.Success) {
            $batchFailed = [int]$mFailed.Groups[1].Value
        }
    }

    # Calculo dos totais funcionais com bloco if/else convencional compativel com PS 5.1
    # O cenario 12 e contabilizado exatamente uma vez
    if ($SelectedCount -gt 0) {
        $totalFlows = $SelectedCount
    } else {
        if ($batchTotal -gt 0) {
            $totalFlows = $batchTotal + 1
        } else {
            $totalFlows = 1
        }
    }

    if ($Scenario12Passed) {
        $passedFlows = $batchPassed + 1
        $failedFlows = $batchFailed
    } else {
        $passedFlows = $batchPassed
        $failedFlows = $batchFailed + 1
    }

    $overallResult = "FAILED"
    if ($failedFlows -eq 0 -and $passedFlows -eq $totalFlows) {
        $overallResult = "PASSED"
    }

    # Formatacao de duracao compativel com Parse-DurationString (Xm Ys ou Xs)
    $durationStr = $TotalElapsedFormatted
    if ($durationStr -match '^(\d+):(\d+)$') {
        $durationStr = "{0}m {1}s" -f [int]$Matches[1], $Matches[2]
    } elseif ($durationStr -and $durationStr -notmatch 's$') {
        $durationStr = "$durationStr" + "s"
    }
    if (-not $durationStr) { $durationStr = "0s" }

    # Determinacao segura do status e duracao do Cenario 12
    # Nao permite que uma falha da etapa B seja representada como aprovacao da etapa A
    $sc12Status = if ($Scenario12Passed) { "PASSED" } else { "FAILED" }
    $sc12BadgeClass = if ($Scenario12Passed) { "badge-pass" } else { "badge-fail" }
    $sc12Duration = "N/A"

    if ($Scenario12Passed -and $StageBReportPath -and (Test-Path $StageBReportPath)) {
        $bContent = [System.IO.File]::ReadAllText($StageBReportPath, [System.Text.Encoding]::UTF8)
        $mDur = [regex]::Match($bContent, '(?i)<br>Duration:\s*([0-9m\.\s]+s)<br>')
        if ($mDur.Success) { $sc12Duration = $mDur.Groups[1].Value }
    } elseif ($StageBReportPath -and (Test-Path $StageBReportPath)) {
        $bContent = [System.IO.File]::ReadAllText($StageBReportPath, [System.Text.Encoding]::UTF8)
        $mDur = [regex]::Match($bContent, '(?i)<br>Duration:\s*([0-9m\.\s]+s)<br>')
        if ($mDur.Success) { $sc12Duration = $mDur.Groups[1].Value }
    } elseif ($StageAReportPath -and (Test-Path $StageAReportPath)) {
        $aContent = [System.IO.File]::ReadAllText($StageAReportPath, [System.Text.Encoding]::UTF8)
        $mDur = [regex]::Match($aContent, '(?i)<br>Duration:\s*([0-9m\.\s]+s)<br>')
        if ($mDur.Success) { $sc12Duration = $mDur.Groups[1].Value }
    }

    # Artefatos nativos preservados (sem modificacao de conteudo)
    $artifactsList = [System.Collections.Generic.List[string]]::new()
    if ($BatchReportPath -and (Test-Path $BatchReportPath)) {
        $artifactsList.Add("<li>Suite Preliminar: <code>$([System.IO.Path]::GetFileName($BatchReportPath))</code></li>")
    }
    if ($StageAReportPath -and (Test-Path $StageAReportPath)) {
        $artifactsList.Add("<li>Cenario 12 - Etapa A: <code>$([System.IO.Path]::GetFileName($StageAReportPath))</code></li>")
    }
    if ($StageBReportPath -and (Test-Path $StageBReportPath)) {
        $artifactsList.Add("<li>Cenario 12 - Etapa B: <code>$([System.IO.Path]::GetFileName($StageBReportPath))</code></li>")
    }
    $artifactsHtml = ($artifactsList -join "`n        ")

    # Montagem do resumo consolidado independente em HTML estruturado
    # Preserva total compatibilidade com os seletores regex do analisador
    $htmlContent = @"
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Relatorio Consolidado de Execucao - Maestro</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; margin: 24px; background-color: #f8f9fa; color: #212529; }
    .container { max-width: 960px; margin: 0 auto; background: #fff; padding: 28px; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.06); }
    .header { border-bottom: 2px solid #e9ecef; padding-bottom: 16px; margin-bottom: 24px; }
    .header h2 { margin: 0 0 12px 0; color: #1a1a1a; }
    .meta { font-size: 0.95rem; color: #495057; line-height: 1.6; }
    .summary-cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-bottom: 28px; }
    .card { background: #fff; border: 1px solid #dee2e6; border-radius: 6px; padding: 18px; text-align: center; }
    .card h5 { margin: 0 0 8px 0; font-size: 0.95rem; color: #6c757d; font-weight: 600; }
    .card h3 { margin: 0; font-size: 2rem; font-weight: 700; }
    .card.total h3 { color: #0d6efd; }
    .card.passed h3 { color: #198754; }
    .card.failed h3 { color: #dc3545; }
    .section-title { font-size: 1.15rem; font-weight: 600; margin: 24px 0 12px 0; color: #212529; }
    .card-header { font-weight: bold; padding: 14px 18px; background-color: #fdfdfd; border: 1px solid #dee2e6; border-radius: 6px; margin-bottom: 12px; }
    .badge { display: inline-block; padding: 4px 10px; font-size: 0.82rem; font-weight: 700; border-radius: 4px; color: #fff; }
    .badge-pass { background-color: #198754; }
    .badge-fail { background-color: #dc3545; }
    .artifacts-box { background: #f1f5f9; border-left: 4px solid #0d6efd; padding: 14px 18px; border-radius: 4px; margin-top: 24px; font-size: 0.9rem; }
    .artifacts-box ul { margin: 6px 0 0 20px; padding: 0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h2>Relatorio Consolidado de Execucao</h2>
      <div class="meta">
        <br>Test Result: $overallResult<br>
        <br>Duration: $durationStr<br>
      </div>
    </div>
    <div class="summary-cards">
      <div class="card total">
        <h5>Total number of Flows</h5>
        <h3>$totalFlows</h3>
      </div>
      <div class="card passed">
        <h5>Successful Flows</h5>
        <h3>$passedFlows</h3>
      </div>
      <div class="card failed">
        <h5>Failed Flows</h5>
        <h3>$failedFlows</h3>
      </div>
    </div>
    <div class="section-title">Detalhamento dos Cenarios</div>
    <div class="card mb-4">
      <div class="card-header font-weight-bold">12-validate-complete-login <span class="badge $sc12BadgeClass">$sc12Status</span> - Duration: $sc12Duration</div>
    </div>
    <div class="artifacts-box">
      <strong>Relatorios Nativos Individuais Preservados:</strong>
      <ul>
        $artifactsHtml
      </ul>
    </div>
  </div>
</body>
</html>
"@

    [System.IO.File]::WriteAllText($ReportPath, $htmlContent, [System.Text.Encoding]::UTF8)
}

$allTestFiles = Get-ChildItem -Path (Join-Path $ProjectRoot "tests") -Filter "*.yaml" -Recurse -File
$extraArgs = @()

# Parametrizacao estrategica de clearState (limpeza completa sob demanda)
if ($ClearState) {
    $extraArgs += @("-e", "CLEAR_STATE=true")
} else {
    $extraArgs += @("-e", "CLEAR_STATE=false")
}

$selectedFiles = @()
$isScenario12Included = $false
$FlowPath = "."

if ($Tag) {
    # --------------------------------------------------------------------------
    # 1. Execucao por Tags (mecanismo nativo do Maestro: --include-tags)
    # --------------------------------------------------------------------------
    $knownTags = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($tf in $allTestFiles) {
        $fileContent = Get-Content $tf.FullName -Raw
        if ($fileContent -match '(?ms)^tags:\s*\r?\n(.*?)(?=^\s*---)') {
            foreach ($line in ($matches[1] -split '\r?\n')) {
                if ($line -match '^\s*-\s*([a-zA-Z0-9_\-]+)') {
                    [void]$knownTags.Add($matches[1].Trim().ToLower())
                }
            }
        }
    }

    $requestedTags = $Tag.Split(",") | ForEach-Object { $_.Trim().ToLower() } | Where-Object { $_ }
    if ($requestedTags.Count -eq 0) {
        Write-Host "[ERRO] Nenhuma tag valida foi informada no parametro -Tag." -ForegroundColor Red
        exit 1
    }

    foreach ($t in $requestedTags) {
        if (-not $knownTags.Contains($t)) {
            Write-Host "[ERRO] Tag '$t' nao existe nos cenarios de teste." -ForegroundColor Red
            Write-Host "Tags disponiveis: $(($knownTags | Sort-Object) -join ', ')" -ForegroundColor Yellow
            exit 1
        }
    }

    # Identifica os cenarios correspondentes as tags solicitadas
    $matchingFiles = $allTestFiles | Where-Object {
        $c = Get-Content $_.FullName -Raw
        if ($c -match '(?ms)^tags:\s*\r?\n(.*?)(?=^\s*---)') {
            $fileTags = ($matches[1] -split '\r?\n') | ForEach-Object {
                if ($_ -match '^\s*-\s*([a-zA-Z0-9_\-]+)') { $matches[1].Trim().ToLower() }
            } | Where-Object { $_ }

            $hasMatch = $false
            foreach ($rt in $requestedTags) {
                if ($fileTags -contains $rt) {
                    $hasMatch = $true
                    break
                }
            }
            $hasMatch
        } else {
            $false
        }
    }

    if (-not $matchingFiles -or $matchingFiles.Count -eq 0) {
        Write-Host "[ERRO] Nenhum cenario encontrado para a(s) tag(s): $Tag." -ForegroundColor Red
        exit 1
    }

    $selectedFiles = @($matchingFiles)
    $normalizedTags = $requestedTags -join ','
    $selectedCount = $selectedFiles.Count
    $TargetName = "Execucao por Tag(s): $normalizedTags ($selectedCount cenario(s))"
    $FlowPath = "."

} elseif ($Target -eq "all" -or $Target -eq "suite") {
    # --------------------------------------------------------------------------
    # 2. Execucao da Suite Completa de Cenarios Disponiveis em tests/
    # --------------------------------------------------------------------------
    $selectedFiles = @($allTestFiles)
    $selectedCount = $selectedFiles.Count
    $FlowPath = "."
    $TargetName = "Suite Completa ($selectedCount cenario(s))"

} else {
    # --------------------------------------------------------------------------
    # 3. Execucao Individual por Identificador
    # --------------------------------------------------------------------------
    $pattern = if ($Target -match '^\d+$') { "{0:D2}*.yaml" -f [int]$Target } else { "*$Target*.yaml" }
    $file = $allTestFiles | Where-Object { $_.Name -like $pattern } | Select-Object -First 1
    if (-not $file) {
        $availableIds = ($allTestFiles | ForEach-Object { if ($_.Name -match '^(\d+)') { $matches[1] } } | Sort-Object -Unique) -join ', '
        Write-Host "[ERRO] Cenario '$Target' nao encontrado em tests/." -ForegroundColor Red
        Write-Host "Cenarios disponiveis: $availableIds." -ForegroundColor Yellow
        exit 1
    }
    $selectedFiles = @($file)
    $selectedCount = 1
    $FlowPath = $file.FullName
    $TargetName = $file.BaseName
}

# Rastreia presenca do cenario 12 e dependencias de credenciais
$isScenario12Included = [bool]($selectedFiles | Where-Object { $_.Name -like "*12-validate-complete-login*.yaml" })
$combinedContent = ($selectedFiles | ForEach-Object { Get-FlowContentWithSubflows -FilePath $_.FullName }) -join "`n"

$needsCpf = ($combinedContent -match 'TEST_CPF') -or $isScenario12Included
$needsPassword = ($combinedContent -match 'TEST_PASSWORD') -or $isScenario12Included
$needsInvalidSmsCode = ($combinedContent -match 'INVALID_SMS_CODE')
$needsOtpApi = ($combinedContent -match 'OTP_API_BASE_URL') -or $isScenario12Included

$cleanUrl = ""

# Verificacao e carregamento de credenciais necessarias sem expor valores
if ($needsCpf -or $needsPassword -or $needsInvalidSmsCode -or $needsOtpApi) {
    $envFile = Join-Path $ProjectRoot ".env"
    if (-not (Test-Path $envFile)) {
        Write-Host "[ERRO] Arquivo .env nao encontrado. Copie .env.example para .env e preencha as credenciais." -ForegroundColor Red
        exit 1
    }
    $envVars = @{}
    Get-Content $envFile | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
            $parts = $line.Split("=", 2)
            $envVars[$parts[0].Trim()] = $parts[1].Trim()
        }
    }

    if ($needsCpf) {
        if (-not $envVars.ContainsKey("TEST_CPF") -or -not $envVars["TEST_CPF"]) {
            Write-Host "[ERRO] TEST_CPF obrigatorio mas ausente ou vazio no .env." -ForegroundColor Red
            exit 1
        }
        $extraArgs += @("-e", "TEST_CPF=$($envVars['TEST_CPF'])")
    }

    if ($needsPassword) {
        if (-not $envVars.ContainsKey("TEST_PASSWORD") -or -not $envVars["TEST_PASSWORD"]) {
            Write-Host "[ERRO] TEST_PASSWORD obrigatorio mas ausente ou vazio no .env." -ForegroundColor Red
            exit 1
        }
        if ($envVars["TEST_PASSWORD"] -notmatch '^\d{6}$') {
            Write-Host "[ERRO] TEST_PASSWORD no .env deve conter exatamente seis digitos numericos." -ForegroundColor Red
            exit 1
        }
        $extraArgs += @("-e", "TEST_PASSWORD=$($envVars['TEST_PASSWORD'])")
    }

    if ($needsInvalidSmsCode) {
        if (-not $envVars.ContainsKey("INVALID_SMS_CODE") -or -not $envVars["INVALID_SMS_CODE"]) {
            Write-Host "[ERRO] INVALID_SMS_CODE obrigatorio mas ausente ou vazio no .env." -ForegroundColor Red
            exit 1
        }
        if ($envVars["INVALID_SMS_CODE"] -notmatch '^[0-9]{6}$') {
            Write-Host "[ERRO] INVALID_SMS_CODE no .env deve conter exatamente seis digitos numericos." -ForegroundColor Red
            exit 1
        }
        $extraArgs += @("-e", "INVALID_SMS_CODE=$($envVars['INVALID_SMS_CODE'])")
    }

    if ($needsOtpApi) {
        if (-not $envVars.ContainsKey("OTP_API_BASE_URL") -or -not $envVars["OTP_API_BASE_URL"]) {
            Write-Host "[ERRO] OTP_API_BASE_URL obrigatorio mas ausente ou vazio no .env." -ForegroundColor Red
            exit 1
        }
        $rawUrl = $envVars["OTP_API_BASE_URL"].Trim()

        if (-not $rawUrl.StartsWith("https://", [System.StringComparison]::OrdinalIgnoreCase)) {
            Write-Host "[ERRO] OTP_API_BASE_URL deve utilizar o protocolo HTTPS." -ForegroundColor Red
            exit 1
        }

        if ($rawUrl.Contains("?") -or $rawUrl.Contains("#")) {
            Write-Host "[ERRO] OTP_API_BASE_URL nao deve conter query string ('?') ou fragmento ('#')." -ForegroundColor Red
            exit 1
        }

        $cleanUrl = $rawUrl.TrimEnd('/')
        if (-not $cleanUrl.EndsWith("/signin-otp", [System.StringComparison]::OrdinalIgnoreCase)) {
            Write-Host "[ERRO] OTP_API_BASE_URL deve terminar com o segmento '/signin-otp'." -ForegroundColor Red
            exit 1
        }

        if ($cleanUrl -match '\d{11}') {
            Write-Host "[ERRO] OTP_API_BASE_URL nao deve conter CPF embutido na URL." -ForegroundColor Red
            exit 1
        }
    }
}

# Configuracao de sessao unica para relatorio nativo e evidencias
$SessionId = Get-Date -Format "yyyy-MM-dd_HHmmss_fff"
$ResultsBaseDir = Join-Path $ProjectRoot "artifacts\results"
$SessionDir = Join-Path $ResultsBaseDir $SessionId
$ReportPath = Join-Path $SessionDir "report.html"

if (-not (Test-Path $SessionDir)) {
    [void](New-Item -ItemType Directory -Path $SessionDir -Force)
}

$exitCode = 0
$reportGenerationFailed = $false
$sw = [System.Diagnostics.Stopwatch]::StartNew()

if (-not $isScenario12Included) {
    # --------------------------------------------------------------------------
    # Execucao Padrao do Maestro para cenarios 01 a 11 (sem cenario 12)
    # --------------------------------------------------------------------------
    $extraArgs += @(
        "--format=HTML-DETAILED",
        "--output=$ReportPath",
        "--test-output-dir=$SessionDir",
        "--test-suite-name=$TargetName"
    )

    if ($Tag) {
        $extraArgs += @("--include-tags=$normalizedTags")
    }

    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host "Executando: $TargetName" -ForegroundColor Cyan
    Write-Host "Sessao:     $SessionId" -ForegroundColor DarkGray
    Write-Host "============================================================" -ForegroundColor Cyan

    & $MaestroCmd test --no-ansi @extraArgs $FlowPath
    $exitCode = $LASTEXITCODE

} else {
    # --------------------------------------------------------------------------
    # Orquestracao Autonoma com Suporte ao Cenario 12 (Etapa A -> OTP -> Etapa B)
    # --------------------------------------------------------------------------
    $otherFiles = @($selectedFiles | Where-Object { $_.Name -notlike "*12-validate-complete-login*.yaml" } | Sort-Object Name)
    $file12 = ($selectedFiles | Where-Object { $_.Name -like "*12-validate-complete-login*.yaml" })[0]
    $stageBFile = Join-Path $ProjectRoot "subflows\complete-login-stage-b.yaml"

    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host "Executando: $TargetName" -ForegroundColor Cyan
    Write-Host "Sessao:     $SessionId" -ForegroundColor DarkGray
    Write-Host "============================================================" -ForegroundColor Cyan

    $batchReportPath = $null
    if ($otherFiles.Count -gt 0) {
        $batchReportPath = Join-Path $SessionDir "report-batch.html"
        $batchArgs = @()
        if ($ClearState) { $batchArgs += @("-e", "CLEAR_STATE=true") } else { $batchArgs += @("-e", "CLEAR_STATE=false") }
        if ($needsCpf) { $batchArgs += @("-e", "TEST_CPF=$($envVars['TEST_CPF'])") }
        if ($needsPassword) { $batchArgs += @("-e", "TEST_PASSWORD=$($envVars['TEST_PASSWORD'])") }
        if ($needsInvalidSmsCode) { $batchArgs += @("-e", "INVALID_SMS_CODE=$($envVars['INVALID_SMS_CODE'])") }
        $batchArgs += @(
            "--format=HTML-DETAILED",
            "--output=$batchReportPath",
            "--test-output-dir=$SessionDir",
            "--test-suite-name=Suite Preliminar"
        )
        $otherPaths = @($otherFiles | ForEach-Object { $_.FullName })
        Write-Host "Executando suite preliminar ($($otherFiles.Count) cenario(s))..." -ForegroundColor Cyan
        & $MaestroCmd test --no-ansi @batchArgs @otherPaths
        $batchExitCode = $LASTEXITCODE
        if ($batchExitCode -ne 0) {
            $exitCode = $batchExitCode
        }
    }

    # Execucao do Cenario 12 — Etapa A (Maestro)
    $stageAReportPath = Join-Path $SessionDir "report-stage-a.html"
    $stageAArgs = @()
    if ($ClearState) { $stageAArgs += @("-e", "CLEAR_STATE=true") } else { $stageAArgs += @("-e", "CLEAR_STATE=false") }
    if ($needsCpf) { $stageAArgs += @("-e", "TEST_CPF=$($envVars['TEST_CPF'])") }
    if ($needsPassword) { $stageAArgs += @("-e", "TEST_PASSWORD=$($envVars['TEST_PASSWORD'])") }
    $stageAArgs += @(
        "--format=HTML-DETAILED",
        "--output=$stageAReportPath",
        "--test-output-dir=$SessionDir",
        "--test-suite-name=12-validate-complete-login"
    )

    Write-Host "Executando Cenario 12 - Etapa A: Navegacao e solicitacao SMS..." -ForegroundColor Cyan
    & $MaestroCmd test --no-ansi @stageAArgs $file12.FullName
    $stageAExitCode = $LASTEXITCODE

    $scenario12Success = $false
    $stageBReportPath = Join-Path $SessionDir "report-stage-b.html"

    if ($stageAExitCode -eq 0) {
        Write-Host "Executando Cenario 12 - Consulta intermediaria de OTP via API..." -ForegroundColor Cyan
        $otpCode = $null
        try {
            $otpCode = Get-AuthenticationOtpCode -BaseUrl $cleanUrl -Cpf $envVars['TEST_CPF']
        } catch {
            Write-Host "[FALHA] Cenario 12 - $($_.Exception.Message)" -ForegroundColor Red
            if ($exitCode -eq 0) { $exitCode = 1 }
        }

        if ($otpCode) {
            Write-Host "Executando Cenario 12 - Etapa B: Preenchimento do OTP e validacao da Home..." -ForegroundColor Cyan
            $stageBArgs = @(
                "-e", "CLEAR_STATE=false",
                "--format=HTML-DETAILED",
                "--output=$stageBReportPath",
                "--test-output-dir=$SessionDir",
                "--test-suite-name=12-validate-complete-login"
            )
            try {
                $env:MAESTRO_OTP_CODE = $otpCode
                & $MaestroCmd test --no-ansi @stageBArgs $stageBFile
                $stageBExitCode = $LASTEXITCODE
                if ($stageBExitCode -eq 0) {
                    $scenario12Success = $true
                } else {
                    if ($exitCode -eq 0) { $exitCode = $stageBExitCode }
                }
            } finally {
                Remove-Item env:MAESTRO_OTP_CODE -ErrorAction SilentlyContinue
            }
        }
    } else {
        Write-Host "[FALHA] Cenario 12 - Etapa A falhou. Consulta de OTP e Etapa B canceladas." -ForegroundColor Red
        if ($exitCode -eq 0) { $exitCode = $stageAExitCode }
    }

    $elapsedForReport = if ($sw.Elapsed.TotalMinutes -ge 1) {
        "{0}m {1:d2}s" -f [int][Math]::Floor($sw.Elapsed.TotalMinutes), $sw.Elapsed.Seconds
    } else {
        "{0}s" -f [int]$sw.Elapsed.TotalSeconds
    }

    $mergeParams = @{
        ReportPath            = $ReportPath
        BatchReportPath       = $batchReportPath
        StageAReportPath      = $stageAReportPath
        StageBReportPath      = $stageBReportPath
        SelectedCount         = $selectedCount
        Scenario12Passed      = $scenario12Success
        TotalElapsedFormatted = $elapsedForReport
    }

    try {
        Merge-MaestroHtmlReports @mergeParams
    } catch {
        $reportGenerationFailed = $true
        Write-Host "[ERRO] Falha na consolidacao do relatorio HTML: $($_.Exception.Message)" -ForegroundColor Red
    }
}

$sw.Stop()
$elapsed = $sw.Elapsed.ToString("mm\:ss")

# Contabilizacao de cenarios com evidencias unificando etapas tecnicas do cenario 12
$manifestFiles = Get-ChildItem -Path $SessionDir -Filter "manifest.json" -Recurse -File -ErrorAction SilentlyContinue
$scenarioNamesWithEvidence = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
if ($manifestFiles) {
    foreach ($mf in $manifestFiles) {
        $dirName = Split-Path $mf.DirectoryName -Leaf
        if ($dirName -match '^12-validate-complete-login' -or $dirName -match 'complete-login-stage') {
            [void]$scenarioNamesWithEvidence.Add('12-validate-complete-login')
        } else {
            [void]$scenarioNamesWithEvidence.Add($dirName)
        }
    }
}
$executedCount = $scenarioNamesWithEvidence.Count

$functionalExitCode = $exitCode

Write-Host "------------------------------------------------------------" -ForegroundColor DarkGray
if ($functionalExitCode -eq 0) {
    Write-Host "Resultado Funcional:    APROVADO (PASS) em $elapsed" -ForegroundColor Green
} else {
    Write-Host "Resultado Funcional:    FALHOU (FAIL) em $elapsed" -ForegroundColor Red
}

if ($reportGenerationFailed) {
    Write-Host "Relatorio Consolidado:  FALHA NA GERACAO" -ForegroundColor Red
}

Write-Host "Cenarios Selecionados:  $selectedCount" -ForegroundColor Cyan
Write-Host "Cenarios com Evidencia: $executedCount" -ForegroundColor Yellow
if (Test-Path $ReportPath) {
    Write-Host "Relatorio HTML:         $ReportPath" -ForegroundColor Cyan
}
Write-Host "Pasta de Evidencias:    $SessionDir" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

$finalExitCode = if ($functionalExitCode -ne 0) { $functionalExitCode } elseif ($reportGenerationFailed) { 1 } else { 0 }
exit $finalExitCode
