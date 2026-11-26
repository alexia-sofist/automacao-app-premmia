param (
    [Parameter(Position = 0, Mandatory = $false)]
    [string]$Target = "all"
)

$ProjectRoot = $PSScriptRoot
$MaestroCmd = if (Test-Path "C:\maestro\maestro\bin\maestro.bat") { "C:\maestro\maestro\bin\maestro.bat" } else { "maestro" }

# Resolucao do alvo (suporta 01 a 08 ou all)
if ($Target -eq "all" -or $Target -eq "suite") {
    $FlowPath = "."
    $TargetName = "Suite Completa (01 a 08)"
} else {
    $pattern = if ($Target -match '^\d+$') { "{0:D2}*.yaml" -f [int]$Target } else { "*$Target*.yaml" }
    $file = Get-ChildItem -Path (Join-Path $ProjectRoot "tests") -Filter $pattern -Recurse -File | Select-Object -First 1
    if (-not $file) {
        Write-Host "[ERRO] Cenario '$Target' nao encontrado em tests/." -ForegroundColor Red
        Write-Host "Cenarios disponiveis: 01 a 08." -ForegroundColor Yellow
        exit 1
    }
    $FlowPath = $file.FullName
    $TargetName = $file.BaseName
}

# Verificacao granular de credenciais necessarias
$rawContent = if ($FlowPath -ne ".") { Get-Content $FlowPath -Raw } else { "" }
$needsCpf = ($FlowPath -eq ".") -or ($rawContent -match 'TEST_CPF') -or ($rawContent -match 'navigate-to-password')
$needsPassword = ($FlowPath -eq ".") -or ($rawContent -match 'TEST_PASSWORD')

$extraArgs = @()

if ($needsCpf -or $needsPassword) {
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
}

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "Executando: $TargetName" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

$sw = [System.Diagnostics.Stopwatch]::StartNew()
& $MaestroCmd test --no-ansi @extraArgs $FlowPath
$exitCode = $LASTEXITCODE
$sw.Stop()

$elapsed = $sw.Elapsed.ToString("mm\:ss")
Write-Host "------------------------------------------------------------" -ForegroundColor DarkGray
if ($exitCode -eq 0) {
    Write-Host "Resultado: APROVADO (PASS) em $elapsed" -ForegroundColor Green
} else {
    Write-Host "Resultado: FALHOU (FAIL) em $elapsed" -ForegroundColor Red
}
Write-Host "Artefatos: artifacts/results/"
Write-Host "============================================================" -ForegroundColor Cyan

exit $exitCode
