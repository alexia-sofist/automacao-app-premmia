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

$allTestFiles = Get-ChildItem -Path (Join-Path $ProjectRoot "tests") -Filter "*.yaml" -Recurse -File
$extraArgs = @()

# Parametrizacao estrategica de clearState (limpeza completa sob demanda)
if ($ClearState) {
    $extraArgs += @("-e", "CLEAR_STATE=true")
} else {
    $extraArgs += @("-e", "CLEAR_STATE=false")
}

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

    # Rastreia dependencias de credenciais nos cenarios selecionados e seus subflows
    $combinedContent = ($matchingFiles | ForEach-Object { Get-FlowContentWithSubflows -FilePath $_.FullName }) -join "`n"
    $needsCpf = ($combinedContent -match 'TEST_CPF')
    $needsPassword = ($combinedContent -match 'TEST_PASSWORD')
    $needsInvalidSmsCode = ($combinedContent -match 'INVALID_SMS_CODE')

    $normalizedTags = $requestedTags -join ','
    $selectedCount = $matchingFiles.Count
    $FlowPath = "."
    $TargetName = "Execucao por Tag(s): $normalizedTags ($selectedCount cenario(s))"
    $extraArgs += @("--include-tags=$normalizedTags")

} elseif ($Target -eq "all" -or $Target -eq "suite") {
    # --------------------------------------------------------------------------
    # 2. Execucao da Suite Completa
    # --------------------------------------------------------------------------
    $selectedCount = $allTestFiles.Count
    $FlowPath = "."
    $TargetName = "Suite Completa ($selectedCount cenario(s))"
    $needsCpf = $true
    $needsPassword = $true
    $needsInvalidSmsCode = $true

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
    $selectedCount = 1
    $FlowPath = $file.FullName
    $TargetName = $file.BaseName

    $combinedContent = Get-FlowContentWithSubflows -FilePath $FlowPath
    $needsCpf = ($combinedContent -match 'TEST_CPF')
    $needsPassword = ($combinedContent -match 'TEST_PASSWORD')
    $needsInvalidSmsCode = ($combinedContent -match 'INVALID_SMS_CODE')
}

# Verificacao e carregamento de credenciais necessarias sem expor valores
if ($needsCpf -or $needsPassword -or $needsInvalidSmsCode) {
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
}

# Configuracao de sessao unica para relatorio nativo e evidencias
$SessionId = Get-Date -Format "yyyy-MM-dd_HHmmss_fff"
$ResultsBaseDir = Join-Path $ProjectRoot "artifacts\results"
$SessionDir = Join-Path $ResultsBaseDir $SessionId
$ReportPath = Join-Path $SessionDir "report.html"

if (-not (Test-Path $SessionDir)) {
    [void](New-Item -ItemType Directory -Path $SessionDir -Force)
}

# Integracao nativa de relatorio estruturado HTML-DETAILED e diretorio de artefatos
$extraArgs += @(
    "--format=HTML-DETAILED",
    "--output=$ReportPath",
    "--test-output-dir=$SessionDir",
    "--test-suite-name=$TargetName"
)

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "Executando: $TargetName" -ForegroundColor Cyan
Write-Host "Sessao:     $SessionId" -ForegroundColor DarkGray
Write-Host "============================================================" -ForegroundColor Cyan

$sw = [System.Diagnostics.Stopwatch]::StartNew()
& $MaestroCmd test --no-ansi @extraArgs $FlowPath
$exitCode = $LASTEXITCODE
$sw.Stop()

$elapsed = $sw.Elapsed.ToString("mm\:ss")

# Contabilizacao de cenarios com evidencias baseada na presenca recursiva de manifest.json
$manifestFiles = Get-ChildItem -Path $SessionDir -Filter "manifest.json" -Recurse -File -ErrorAction SilentlyContinue
$executedCount = if ($manifestFiles) {
    @($manifestFiles | Select-Object -ExpandProperty DirectoryName -Unique).Count
} else {
    0
}

Write-Host "------------------------------------------------------------" -ForegroundColor DarkGray
if ($exitCode -eq 0) {
    Write-Host "Resultado:              APROVADO (PASS) em $elapsed" -ForegroundColor Green
} else {
    Write-Host "Resultado:              FALHOU (FAIL) em $elapsed" -ForegroundColor Red
}
Write-Host "Cenarios Selecionados:  $selectedCount" -ForegroundColor Cyan
Write-Host "Cenarios com Evidencia: $executedCount" -ForegroundColor Yellow
if (Test-Path $ReportPath) {
    Write-Host "Relatorio HTML:         $ReportPath" -ForegroundColor Cyan
}
Write-Host "Pasta de Evidencias:    $SessionDir" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

exit $exitCode
