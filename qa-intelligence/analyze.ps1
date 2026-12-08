<#
.SYNOPSIS
    QA Intelligent Analyzer - Analisador de resultados de automacao mobile Maestro.

.DESCRIPTION
    Extrai, agrega e sanitiza metricas de execucao a partir de artefatos existentes
    (report.html, manifest.json, commands.json), gerando relatorios em formato JSON
    estruturado e Markdown legivel.
    Opera de forma 100% autonoma, sem executar testes no dispositivo e sem expor
    conteudos textuais sensiveis (CPFs, senhas, tokens, parametros livres, caminhos absolutos).

.PARAMETER SessionId
    Identificador da sessao ou caminho da pasta em artifacts/results/ a ser analisada.
    Se omitido, seleciona automaticamente a sessao real mais recente contendo report.html.

.PARAMETER ResultsDir
    Diretorio base que contem as sessoes de resultados. Padrao: "artifacts/results".

.EXAMPLE
    .\qa-intelligence\analyze.ps1
    Executa a analise na sessao mais recente.

.EXAMPLE
    .\qa-intelligence\analyze.ps1 -SessionId "2026-11-29_183342_886"
    Executa a analise em uma sessao especifica.
#>

[CmdletBinding()]
param (
    [Parameter(Position = 0, Mandatory = $false)]
    [string]$SessionId = "",

    [Parameter(Mandatory = $false)]
    [string]$ResultsDir = "artifacts/results"
)

Set-StrictMode -Off
$ErrorActionPreference = "Stop"

# -----------------------------------------------------------------------------
# 1. Definicoes de Seguranca e Listas de Permissao (Allowlists)
# -----------------------------------------------------------------------------
$AllowedActions = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
@(
    'launchApp', 'stopApp', 'clearState', 'runFlow', 'runScript', 'tapOnElement',
    'inputText', 'eraseText', 'assertVisible', 'assertNotVisible',
    'assertTrue', 'back', 'scroll', 'swipe', 'hideKeyboard',
    'takeScreenshot', 'copyTextFrom', 'pasteText', 'openLink',
    'pressKey', 'evalScript', 'repeat', 'setLocation'
) | ForEach-Object { [void]$AllowedActions.Add($_) }

$AllowedStatuses = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
@(
    'COMPLETED', 'PASSED', 'SUCCESS', 'FAILED', 'FAIL', 'ERROR', 'SKIPPED', 'CANCELLED', 'RUNNING'
) | ForEach-Object { [void]$AllowedStatuses.Add($_) }

$KnownScenarios = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
@(
    '01-validate-cpf-screen',
    '02-validate-cpf-mask',
    '03-validate-continue-button',
    '04-validate-invalid-cpf',
    '05-validate-valid-cpf-continue-button',
    '06-navigate-to-password-screen',
    '07-validate-invalid-password',
    '08-validate-successful-login',
    '09-validate-sms-confirmation-screen',
    '10-validate-sms-confirmation-code-input',
    '11-validate-invalid-sms-code',
    '12-validate-complete-login'
) | ForEach-Object { [void]$KnownScenarios.Add($_) }

# Funcao de formatacao com truncamento compativel com PowerShell 5.1
function Format-DurationMs {
    param ($Milliseconds)
    if ($null -eq $Milliseconds) { return "[Indisponivel]" }
    if ($Milliseconds -lt 0) { return "[Indisponivel]" }
    
    $totalSeconds = [double]$Milliseconds / 1000.0
    if ($totalSeconds -eq 0.0) {
        return "0s"
    }
    if ($totalSeconds -lt 60.0) {
        return ("{0:0.00}s" -f $totalSeconds)
    }
    $minutes = [int][Math]::Floor($totalSeconds / 60.0)
    $seconds = $totalSeconds - ($minutes * 60.0)
    return ("{0}m {1:00.00}s" -f $minutes, $seconds)
}

function Parse-DurationString {
    param ([string]$DurationStr)
    if (-not $DurationStr) { return $null }
    $m = [regex]::Match($DurationStr.Trim(), '^(?:(\d+)m\s*)?(\d+(?:\.\d+)?)s$')
    if ($m.Success) {
        $mins = if ($m.Groups[1].Value) { [double]$m.Groups[1].Value } else { 0.0 }
        $secs = [double]$m.Groups[2].Value
        return [math]::Round(($mins * 60.0 + $secs) * 1000.0)
    }
    return $null
}

function Sanitize-ScenarioIdentifier {
    param ([string]$RawName, [int]$Index)
    if (-not $RawName) { return "scenario_$Index" }
    $trimmed = $RawName.Trim()
    if ($KnownScenarios.Contains($trimmed)) {
        return $trimmed
    }
    # Unificacao de identificadores tecnicos de etapas do cenario 12
    if ($trimmed -match '^12-validate-complete-login' -or $trimmed -match 'complete-login-stage') {
        return '12-validate-complete-login'
    }
    # Permitir nomes sinteticos seguros (alfanumericos e tracos, max 50 chars, sem barras/dados sensiveis)
    if ($trimmed -match '^[a-zA-Z0-9_\-]{1,50}$') {
        return $trimmed
    }
    return "scenario_$Index"
}

function Sanitize-ActionName {
    param ([string]$RawAction)
    if (-not $RawAction) { return "unknownAction" }
    $clean = $RawAction -replace 'Command$', ''
    if ($AllowedActions.Contains($clean)) {
        return $clean
    }
    return "customAction"
}

function Sanitize-Status {
    param ([string]$RawStatus)
    if (-not $RawStatus) { return "UNKNOWN" }
    $upper = $RawStatus.ToUpperInvariant().Trim()
    if ($AllowedStatuses.Contains($upper)) {
        return $upper
    }
    return "UNKNOWN"
}

function Classify-TechnicalFailure {
    param ([string]$ActionName)
    if (-not $ActionName) { return "FALHA_NAO_IDENTIFICADA" }
    $lower = $ActionName.ToLowerInvariant()
    if ($lower -match 'assert') {
        return "ASSERTION_FAILURE"
    } elseif ($lower -match 'tap|click|press') {
        return "ELEMENT_INTERACTION_OR_TIMEOUT"
    } elseif ($lower -match 'input|erase') {
        return "INPUT_ACTION_FAILURE"
    } elseif ($lower -match 'scroll|swipe') {
        return "SCROLL_OR_NAVIGATION_FAILURE"
    } elseif ($lower -match 'launch|stop|clear') {
        return "APP_LIFECYCLE_FAILURE"
    } elseif ($lower -match 'runflow|runscript') {
        return "SUBFLOW_FAILURE"
    } else {
        return "TECHNICAL_EXECUTION_FAILURE"
    }
}

# -----------------------------------------------------------------------------
# 2. Resolucao do Diretorio da Sessao
# -----------------------------------------------------------------------------
$ProjectRoot = Split-Path -Path $PSScriptRoot -Parent
$ResolvedResultsDir = if ([System.IO.Path]::IsPathRooted($ResultsDir)) {
    $ResultsDir
} else {
    Join-Path $ProjectRoot $ResultsDir
}

if (-not (Test-Path $ResolvedResultsDir)) {
    Write-Host "[ERRO] Diretorio de resultados nao encontrado: $ResolvedResultsDir" -ForegroundColor Red
    exit 1
}

$SessionPath = $null

if ($SessionId) {
    if (Test-Path $SessionId) {
        $SessionPath = (Resolve-Path $SessionId).Path
    } else {
        $candidatePath = Join-Path $ResolvedResultsDir $SessionId
        if (Test-Path $candidatePath) {
            $SessionPath = (Resolve-Path $candidatePath).Path
        } else {
            Write-Host "[ERRO] Sessao informada nao foi encontrada: $SessionId" -ForegroundColor Red
            exit 1
        }
    }
} else {
    # Localizar a sessao real mais recente que contenha report.html diretamente
    $sessionsWithReport = Get-ChildItem -Path $ResolvedResultsDir -Directory | Where-Object {
        Test-Path (Join-Path $_.FullName "report.html")
    } | Sort-Object -Property LastWriteTime -Descending

    if (-not $sessionsWithReport -or $sessionsWithReport.Count -eq 0) {
        Write-Host "[ERRO] Nenhuma sessao com 'report.html' encontrada em: $ResolvedResultsDir" -ForegroundColor Red
        exit 1
    }

    $SessionPath = $sessionsWithReport[0].FullName
}

$CurrentSessionId = Split-Path -Path $SessionPath -Leaf
$ReportHtmlPath = Join-Path $SessionPath "report.html"

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  QA INTELLIGENT ANALYZER - ANALISE DE RESULTADOS" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "Sessao Alvo: $CurrentSessionId" -ForegroundColor Yellow
Write-Host "------------------------------------------------------------" -ForegroundColor DarkGray

# -----------------------------------------------------------------------------
# 3. Extracao Segura e Confiabilidade de Metricas Gerais (report.html)
# -----------------------------------------------------------------------------
$totalScenarios = $null
$failedScenarios = $null
$passedScenarios = $null
$nativeExecutionTotalMs = $null
$nativeScenarioDurations = @{}

if (Test-Path $ReportHtmlPath) {
    $htmlContent = [System.IO.File]::ReadAllText($ReportHtmlPath, [System.Text.Encoding]::UTF8)

    $mTotal = [regex]::Match($htmlContent, '(?i)<h5[^>]*>Total number of Flows</h5>\s*<h3[^>]*>(\d+)</h3>')
    if ($mTotal.Success) {
        $totalScenarios = [int]$mTotal.Groups[1].Value
    }

    $mFailed = [regex]::Match($htmlContent, '(?i)<h5[^>]*>Failed Flows</h5>\s*<h3[^>]*>(\d+)</h3>')
    if ($mFailed.Success) {
        $failedScenarios = [int]$mFailed.Groups[1].Value
    }

    $mSuccess = [regex]::Match($htmlContent, '(?i)<h5[^>]*>Successful Flows</h5>\s*<h3[^>]*>(\d+)</h3>')
    if ($mSuccess.Success) {
        $passedScenarios = [int]$mSuccess.Groups[1].Value
    }

    # Extracao da duracao total oficial informada pelo Maestro no cabecalho
    $mTotalDuration = [regex]::Match($htmlContent, '(?i)<br>Duration:\s*([0-9m\.\s]+s)<br>')
    if ($mTotalDuration.Success) {
        $nativeExecutionTotalMs = Parse-DurationString -DurationStr $mTotalDuration.Groups[1].Value
    }

    # Extracao de duracoes oficiais por cenario a partir do HTML
    # O Maestro associa blocos de cenario com Duration: Xm Ys
    $matchesCards = [regex]::Matches($htmlContent, '(?s)(?:card-header|flow-name|font-weight-bold)[^>]*>\s*([a-zA-Z0-9_\-\.]+).*?Duration:\s*([0-9m\.\s]+s)')
    foreach ($mc in $matchesCards) {
        $rawFlow = $mc.Groups[1].Value.Trim() -replace '\.ya?ml$', ''
        $flowLeaf = Split-Path -Path $rawFlow -Leaf
        $durParsed = Parse-DurationString -DurationStr $mc.Groups[2].Value
        if ($durParsed -ne $null) {
            $nativeScenarioDurations[$flowLeaf] = $durParsed
        }
    }
}

# -----------------------------------------------------------------------------
# 4. Determinacao do Status Consolidado e Taxa de Aprovacao
# -----------------------------------------------------------------------------
$hasConsistentTotals = ($totalScenarios -ne $null -and $totalScenarios -gt 0 -and $passedScenarios -ne $null -and $failedScenarios -ne $null -and ($passedScenarios + $failedScenarios -eq $totalScenarios))

$statusConsolidado = "INDETERMINADA"
$hasFailures = $null
$passRate = $null

if ($hasConsistentTotals) {
    $passRate = [math]::Round(($passedScenarios / $totalScenarios) * 100, 2)
    if ($failedScenarios -eq 0 -and $passedScenarios -eq $totalScenarios) {
        $statusConsolidado = "APROVADA"
        $hasFailures = $false
    } elseif ($failedScenarios -gt 0) {
        $statusConsolidado = "COM FALHAS"
        $hasFailures = $true
    }
} else {
    # Totais inconsistentes ou ausentes: verificar se ha falha confiavel
    if ($failedScenarios -ne $null -and $failedScenarios -gt 0) {
        $statusConsolidado = "COM FALHAS"
        $hasFailures = $true
    } else {
        $statusConsolidado = "INDETERMINADA"
        $hasFailures = $null
    }
    $passRate = $null
}

# -----------------------------------------------------------------------------
# 5. Contabilizacao Segura de Evidencias (manifest.json)
# -----------------------------------------------------------------------------
# Presenca de manifestos tecnicos NUNCA e contabilizada como aprovacao funcional.
$manifestFiles = Get-ChildItem -Path $SessionPath -Filter "manifest.json" -Recurse -File -ErrorAction SilentlyContinue
$scenariosWithEvidenceCount = if ($manifestFiles) {
    $evidenceDirs = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($mf in $manifestFiles) {
        $dirName = Split-Path $mf.DirectoryName -Leaf
        if ($dirName -match '^12-validate-complete-login' -or $dirName -match 'complete-login-stage') {
            [void]$evidenceDirs.Add('12-validate-complete-login')
        } else {
            [void]$evidenceDirs.Add($dirName)
        }
    }
    $evidenceDirs.Count
} else {
    0
}

# -----------------------------------------------------------------------------
# 6. Extracao de Passos e Duracoes (commands.json) com Sanitizacao Rigorosa
# -----------------------------------------------------------------------------
$allSteps = [System.Collections.Generic.List[PSCustomObject]]::new()
$scenariosList = [System.Collections.Generic.List[PSCustomObject]]::new()
$failuresList = [System.Collections.Generic.List[PSCustomObject]]::new()

$commandsFiles = Get-ChildItem -Path $SessionPath -Filter "commands.json" -Recurse -File -ErrorAction SilentlyContinue

$scenarioIndex = 1
$totalAccumulatedCommandsMs = 0

if ($commandsFiles) {
    foreach ($cmdFile in $commandsFiles) {
        $rawFlowName = Split-Path -Path (Split-Path -Path $cmdFile.FullName -Parent) -Leaf
        $sanitizedFlowName = Sanitize-ScenarioIdentifier -RawName $rawFlowName -Index $scenarioIndex
        $scenarioIndex++

        $cmdContent = [System.IO.File]::ReadAllText($cmdFile.FullName, [System.Text.Encoding]::UTF8)
        $jsonEntries = $null
        try {
            $jsonEntries = $cmdContent | ConvertFrom-Json
        } catch {
            continue
        }

        if (-not $jsonEntries) { continue }

        $flowCommandsTotalMs = 0
        $flowNonOverlappingMs = 0
        $hasStepDuration = $false

        foreach ($entry in $jsonEntries) {
            $meta = $entry.metadata
            $cmd = $entry.command

            # Apenas chaves explicitas da allowlist
            $rawAction = if ($cmd -and $cmd.PSObject -and $cmd.PSObject.Properties) {
                ($cmd.PSObject.Properties | Select-Object -First 1).Name
            } else {
                "unknownAction"
            }
            $cleanAction = Sanitize-ActionName -RawAction $rawAction

            $rawStatus = if ($meta -and $meta.status) { [string]$meta.status } else { "UNKNOWN" }
            $cleanStatus = Sanitize-Status -RawStatus $rawStatus

            $seq = if ($meta -and $meta.sequenceNumber -ne $null) { [int]$meta.sequenceNumber } else { $null }
            $depth = if ($meta -and $meta.depth -ne $null) { [int]$meta.depth } else { 0 }

            $durationMs = if ($meta -and $meta.duration -ne $null -and $meta.duration -is [System.ValueType]) {
                [double]$meta.duration
            } else {
                $null
            }

            if ($durationMs -ne $null -and $durationMs -ge 0) {
                $hasStepDuration = $true
                $flowCommandsTotalMs += $durationMs

                # Passos com depth == 0 representam a execucao sequencial de primeiro nivel (sem sobreposicao de subflow)
                if ($depth -eq 0) {
                    $flowNonOverlappingMs += $durationMs
                }

                $isAggregator = ($cleanAction -eq 'runFlow')

                $allSteps.Add([PSCustomObject]@{
                    Flow = $sanitizedFlowName
                    SequenceNumber = $seq
                    Action = $cleanAction
                    DurationMs = $durationMs
                    Status = $cleanStatus
                    IsAggregator = $isAggregator
                })
            }

            if ($cleanStatus -eq "FAILED" -or $cleanStatus -eq "FAIL" -or $cleanStatus -eq "ERROR") {
                $category = Classify-TechnicalFailure -ActionName $cleanAction
                $failuresList.Add([PSCustomObject]@{
                    Flow = $sanitizedFlowName
                    SequenceNumber = $seq
                    Action = $cleanAction
                    TechnicalCategory = $category
                })
            }
        }

        $totalAccumulatedCommandsMs += $flowCommandsTotalMs

        # Determinacao da duracao do cenario priorizando relatorio oficial
        $resolvedScenarioMs = $null
        $durationSource = "UNAVAILABLE"

        if ($nativeScenarioDurations.ContainsKey($rawFlowName)) {
            $resolvedScenarioMs = $nativeScenarioDurations[$rawFlowName]
            $durationSource = "MAESTRO_NATIVE_REPORT"
        } elseif ($nativeScenarioDurations.ContainsKey($sanitizedFlowName)) {
            $resolvedScenarioMs = $nativeScenarioDurations[$sanitizedFlowName]
            $durationSource = "MAESTRO_NATIVE_REPORT"
        } elseif ($hasStepDuration -and $flowNonOverlappingMs -gt 0) {
            $resolvedScenarioMs = $flowNonOverlappingMs
            $durationSource = "COMMANDS_NON_OVERLAPPING_STEPS"
        }

        $existing = $scenariosList | Where-Object { $_.ScenarioId -eq $sanitizedFlowName }
        if ($existing) {
            if ($resolvedScenarioMs -ne $null) {
                $existing.DurationMs = if ($existing.DurationMs -ne $null) { $existing.DurationMs + $resolvedScenarioMs } else { $resolvedScenarioMs }
                $existing.DurationFormatted = Format-DurationMs -Milliseconds $existing.DurationMs
            }
        } else {
            $scenariosList.Add([PSCustomObject]@{
                ScenarioId = $sanitizedFlowName
                DurationMs = $resolvedScenarioMs
                DurationFormatted = Format-DurationMs -Milliseconds $resolvedScenarioMs
                Source = $durationSource
            })
        }
    }
}

# Calculo da soma das duracoes individuais dos cenarios
$sumScenarioMs = $null
$sumScenarioFormatted = "[Indisponivel]"

if ($scenariosList.Count -gt 0) {
    $hasAnyNull = ($scenariosList | Where-Object { $null -eq $_.DurationMs })
    if (-not $hasAnyNull) {
        $sumScenarioMs = ($scenariosList | Measure-Object -Property DurationMs -Sum).Sum
        $sumScenarioFormatted = Format-DurationMs -Milliseconds $sumScenarioMs
    } else {
        $validItems = $scenariosList | Where-Object { $null -ne $_.DurationMs }
        if ($validItems) {
            $partialSum = ($validItems | Measure-Object -Property DurationMs -Sum).Sum
            $sumScenarioFormatted = "$(Format-DurationMs -Milliseconds $partialSum) (parcial)"
        }
    }
}

# Duracao total oficial de execucao (do relatorio nativo ou nula)
$totalExecutionFormatted = Format-DurationMs -Milliseconds $nativeExecutionTotalMs

# Etapas com maior duracao (Top 5)
$topSlowestSteps = if ($allSteps.Count -gt 0) {
    $allSteps | Sort-Object -Property DurationMs -Descending | Select-Object -First 5 | ForEach-Object {
        [PSCustomObject]@{
            Flow = $_.Flow
            SequenceNumber = $_.SequenceNumber
            Action = $_.Action
            DurationMs = [math]::Round($_.DurationMs, 2)
            DurationFormatted = Format-DurationMs -Milliseconds $_.DurationMs
            Status = $_.Status
            IsAggregator = $_.IsAggregator
        }
    }
} else {
    @()
}

# Detalhes de falhas validados
$failureDetails = if ($hasFailures -eq $true) {
    if ($failuresList.Count -gt 0) {
        $failuresList
    } else {
        @([PSCustomObject]@{
            Flow = "[Cenario nao especificado]"
            SequenceNumber = $null
            Action = "[Passo nao detalhado]"
            TechnicalCategory = "FALHA_NAO_IDENTIFICADA_EM_LOG_ESTRUTURADO"
        })
    }
} else {
    @()
}

# -----------------------------------------------------------------------------
# 7. Construcao do JSON Sanitizado para Consumo por IA
# -----------------------------------------------------------------------------
# O campo session_path e qualquer caminho absoluto/usuario foram expressamente removidos.
$summaryObject = [ordered]@{
    session_id = $CurrentSessionId
    analyzed_at = (Get-Date -Format "yyyy-MM-dd HH:mm:ss")
    execution_status = $statusConsolidado
    scenarios_summary = [ordered]@{
        total = $totalScenarios
        passed = $passedScenarios
        failed = $failedScenarios
        pass_rate_percentage = $passRate
        scenarios_with_evidence = $scenariosWithEvidenceCount
    }
    durations = [ordered]@{
        official_execution_total_ms = $nativeExecutionTotalMs
        official_execution_total_formatted = $totalExecutionFormatted
        execution_total_source = if ($nativeExecutionTotalMs -ne $null) { "MAESTRO_NATIVE_REPORT" } else { "UNAVAILABLE" }
        sum_of_scenarios_ms = $sumScenarioMs
        sum_of_scenarios_formatted = $sumScenarioFormatted
        individual_scenarios = @($scenariosList | ForEach-Object {
            [ordered]@{
                scenario_id = $_.ScenarioId
                duration_ms = $_.DurationMs
                duration_formatted = $_.DurationFormatted
                source = $_.Source
            }
        })
        accumulated_commands_ms = if ($totalAccumulatedCommandsMs -gt 0) { $totalAccumulatedCommandsMs } else { $null }
        accumulated_commands_semantics = "ACCUMULATED_STEP_DURATIONS_INCLUDES_AGGREGATORS"
    }
    slowest_steps = @($topSlowestSteps | ForEach-Object {
        [ordered]@{
            flow = $_.Flow
            sequence_number = $_.SequenceNumber
            action = $_.Action
            duration_ms = $_.DurationMs
            duration_formatted = $_.DurationFormatted
            status = $_.Status
            is_aggregator = $_.IsAggregator
        }
    })
    failure_analysis = [ordered]@{
        has_failures = $hasFailures
        failed_scenarios_count = $failedScenarios
        failures = @($failureDetails | ForEach-Object {
            [ordered]@{
                flow = $_.Flow
                sequence_number = $_.SequenceNumber
                action = $_.Action
                technical_category = $_.TechnicalCategory
            }
        })
    }
    security_metadata = [ordered]@{
        sanitized = $true
        absolute_paths_omitted = $true
        credentials_redacted = $true
        raw_text_omitted = $true
        version = "1.1.0"
    }
}

$JsonOutputPath = Join-Path $SessionPath "analysis-summary.json"
$jsonString = $summaryObject | ConvertTo-Json -Depth 6
[System.IO.File]::WriteAllText($JsonOutputPath, $jsonString, [System.Text.Encoding]::UTF8)

# -----------------------------------------------------------------------------
# 8. Construcao do Relatorio Markdown
# -----------------------------------------------------------------------------
$passRateText = if ($passRate -ne $null) { "$passRate%" } else { "[Indisponivel]" }
$totalScenariosText = if ($totalScenarios -ne $null) { "$totalScenarios" } else { "[Indisponivel]" }
$passedScenariosText = if ($passedScenarios -ne $null) { "$passedScenarios" } else { "[Indisponivel]" }
$failedScenariosText = if ($failedScenarios -ne $null) { "$failedScenarios" } else { "[Indisponivel]" }

$lines = @()
$lines += "# Relatorio de Analise da Automacao - QA Intelligent Analyzer"
$lines += ""
$lines += "- **Sessao:** ``$CurrentSessionId``"
$lines += "- **Data da Analise:** $(Get-Date -Format 'dd/MM/yyyy HH:mm:ss')"
$lines += "- **Status da Execucao:** $statusConsolidado"
$lines += ""
$lines += "---"
$lines += ""
$lines += "## 1. Resumo Executivo"
$lines += ""
$lines += "| Metrica | Valor Obtido |"
$lines += "| :--- | :--- |"
$lines += "| Total de Cenarios Avaliados | $totalScenariosText |"
$lines += "| Cenarios Aprovados | $passedScenariosText |"
$lines += "| Cenarios Reprovados | $failedScenariosText |"
$lines += "| Taxa de Aprovacao | $passRateText |"
$lines += "| Cenarios com Evidencias Registradas | $scenariosWithEvidenceCount |"
$lines += "| Duracao Oficial da Execucao (Maestro) | $totalExecutionFormatted |"
$lines += "| Soma das Duracoes dos Cenarios | $sumScenarioFormatted |"
$lines += ""
$lines += "> **Nota de Integridade:** A contagem de cenarios com evidencias baseia-se na presenca de manifestos tecnicos e nao equivale a aprovacao funcional."
$lines += ""
$lines += "## 2. Tempos de Execucao por Cenario"
$lines += ""

if ($scenariosList.Count -gt 0) {
    $lines += "| Cenario / Fluxo | Duracao Formatada | Duracao (ms) | Fonte da Metrica |"
    $lines += "| :--- | :--- | :--- | :--- |"
    foreach ($sc in $scenariosList) {
        $msVal = if ($sc.DurationMs -ne $null) { [string]$sc.DurationMs } else { "[Indisponivel]" }
        $lines += "| $($sc.ScenarioId) | $($sc.DurationFormatted) | $msVal | $($sc.Source) |"
    }
} else {
    $lines += "_Nenhuma metrica individual de duracao disponivel para os cenarios desta sessao._"
}

$lines += ""
$lines += "## 3. Etapas com Maior Duracao"
$lines += ""

if ($topSlowestSteps.Count -gt 0) {
    $lines += "| Cenario | Passo (#) | Tipo de Acao Sanitizada | Duracao | Status | Tipo de Comando |"
    $lines += "| :--- | :--- | :--- | :--- | :--- | :--- |"
    foreach ($s in $topSlowestSteps) {
        $seqVal = if ($s.SequenceNumber -ne $null) { [string]$s.SequenceNumber } else { "-" }
        $cmdTypeDesc = if ($s.IsAggregator) { "Comando Agregador (runFlow)" } else { "Comando Unitario" }
        $lines += "| $($s.Flow) | $seqVal | ``$($s.Action)`` | $($s.DurationFormatted) | $($s.Status) | $cmdTypeDesc |"
    }
} else {
    $lines += "_Nenhuma etapa com registro de duracao foi identificada nos metadados._"
}

$lines += ""
$lines += "> **Nota:** Duracoes elevadas em comandos agregadores (como runFlow) refletem a soma de suas etapas internas. Uma duracao elevada em execucao isolada nao comprova gargalo sistematico ou causa-raiz."
$lines += ""
$lines += "## 4. Analise Tecnica de Falhas"
$lines += ""

if ($hasFailures -eq $true) {
    $lines += "| Cenario | Passo (#) | Acao Sanitizada | Categoria Tecnica |"
    $lines += "| :--- | :--- | :--- | :--- |"
    foreach ($f in $failureDetails) {
        $seqVal = if ($f.SequenceNumber -ne $null) { [string]$f.SequenceNumber } else { "-" }
        $lines += "| $($f.Flow) | $seqVal | ``$($f.Action)`` | **$($f.TechnicalCategory)** |"
    }
} elseif ($hasFailures -eq $false) {
    $lines += "Nenhuma falha tecnica registrada nesta sessao. Todos os cenarios concluiram com exito."
} else {
    $lines += "Informacoes de falhas indeterminadas devido a dados ausentes ou inconsistentes."
}

$lines += ""
$lines += "---"
$lines += "### Metadados de Seguranca"
$lines += "- Sanitizacao ativa: caminhos absolutos, identificadores do sistema, parametros de entrada e credenciais omitidos."
$lines += "- Artefatos gerados: ``analysis-summary.json`` e ``analysis-report.md`` gravados no diretorio da sessao."

$MdOutputPath = Join-Path $SessionPath "analysis-report.md"
[System.IO.File]::WriteAllLines($MdOutputPath, $lines, [System.Text.Encoding]::UTF8)

# -----------------------------------------------------------------------------
# 9. Apresentacao Agregada e Sanitizada no Terminal (Caracteres ASCII Estritos)
# -----------------------------------------------------------------------------
Write-Host "METRICAS DA SESSAO:" -ForegroundColor White
Write-Host ("  Status da Execucao:      " + $statusConsolidado) -ForegroundColor $(if ($statusConsolidado -eq 'APROVADA') { 'Green' } elseif ($statusConsolidado -eq 'COM FALHAS') { 'Red' } else { 'Yellow' })
Write-Host ("  Total de Cenarios:       " + $totalScenariosText) -ForegroundColor Gray
Write-Host ("  Cenarios Aprovados:      " + $passedScenariosText) -ForegroundColor Green
Write-Host ("  Cenarios Reprovados:     " + $failedScenariosText) -ForegroundColor $(if ($failedScenarios -gt 0) { 'Red' } else { 'Gray' })
Write-Host ("  Taxa de Aprovacao:       " + $passRateText) -ForegroundColor $(if ($passRate -eq 100) { 'Green' } else { 'Yellow' })
Write-Host ("  Cenarios com Evidencias: " + $scenariosWithEvidenceCount) -ForegroundColor Cyan
Write-Host ("  Duracao Oficial Maestro: " + $totalExecutionFormatted) -ForegroundColor Gray
Write-Host ("  Soma dos Cenarios:       " + $sumScenarioFormatted) -ForegroundColor Gray
Write-Host "------------------------------------------------------------" -ForegroundColor DarkGray
if ($topSlowestSteps.Count -gt 0) {
    Write-Host "Etapas com Maior Duracao:" -ForegroundColor White
    foreach ($step in ($topSlowestSteps | Select-Object -First 3)) {
        $aggNote = if ($step.IsAggregator) { " [Agregador]" } else { "" }
        Write-Host ("  - [{0}] {1}: {2} ({3}){4}" -f $step.Flow, $step.Action, $step.DurationFormatted, $step.Status, $aggNote) -ForegroundColor DarkCyan
    }
    Write-Host "------------------------------------------------------------" -ForegroundColor DarkGray
}
Write-Host "Artefatos Sanitizados Gravados com Sucesso:" -ForegroundColor Green
Write-Host "  JSON: $JsonOutputPath" -ForegroundColor DarkGray
Write-Host "  MD:   $MdOutputPath" -ForegroundColor DarkGray
Write-Host "============================================================" -ForegroundColor Cyan

exit 0
