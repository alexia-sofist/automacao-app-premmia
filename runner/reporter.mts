/**
 * runner/reporter.mts
 * Módulo de geração de relatórios estruturados (JSON e JUnit XML)
 * a partir de resultados normalizados de execução do Maestro.
 */

import fs from 'node:fs';
import path from 'node:path';
import type {
  RunScenarioResult,
  ControlledFailureCategory,
  ScenarioExecutionStatus,
  StepStatus,
  ExecutionScope,
  UnexecutedScenario,
  SuiteSummaryJson,
  ScenarioInfo,
  SessionOrigin,
  ExecutionMode,
} from './types.mts';

export const CONTRACT_VERSION = '1.0.0';

/**
 * Catálogo fechado de identificadores e nomes canônicos e controlados de cenários do projeto.
 */
export const CONTROLLED_SCENARIOS: Record<string, string> = {
  '01': '01-validate-cpf-screen',
  '02': '02-validate-cpf-mask',
  '03': '03-validate-continue-button',
  '04': '04-validate-invalid-cpf',
  '05': '05-validate-valid-cpf-continue-button',
  '06': '06-navigate-to-password-screen',
  '07': '07-validate-invalid-password',
  '08': '08-validate-successful-login',
  '09': '09-validate-sms-confirmation-screen',
  '10': '10-validate-sms-confirmation-code-input',
  '11': '11-validate-invalid-sms-code',
  '12': '12-validate-complete-login',
  '13': '13-validate-successful-logout',
  '14': '14-validate-logout-cancellation',
  '15': '15-validate-available-products',
  '16': '16-validate-product-selection-and-switching',
  '17': '17-validate-zero-amount',
  '18': '18-validate-amount-shortcuts',
  '19': '19-validate-manual-amount-entry',
  '20': '20-validate-amount-above-maximum-limit',
  '21': '21-validate-return-after-limit-exceeded',
  '22': '22-validate-proceed-with-valid-amount',
  '23': '23-validate-amount-immediately-below-maximum-limit',
  '24': '24-validate-amount-at-maximum-limit',
  '25': '25-validate-product-selection-cancellation',
  '26': '26-validate-amount-screen-return',
  '27': '27-validate-amount-below-minimum-limit',
  '28': '28-validate-amount-screen-cancellation',
  '29': '29-validate-checkout-cancellation',
  '30': '30-validate-distant-gas-station',
  '31': '31-validate-multiple-nearby-gas-stations',
  '32': '32-validate-single-nearby-gas-station',
  '33': '33-validate-successful-manual-card-payment',
  '34': '34-validate-checkout-cancellation-dismissal',
  '35': '35-validate-partial-balance-payment',
  '36': '36-validate-adaptive-balance-payment',
};

/**
 * Catálogo fechado de etapas conhecidas do projeto.
 */
export const CONTROLLED_STEPS: Record<string, { name: string; description: string }> = {
  stage_a: {
    name: 'stage_a',
    description: 'Etapa A — Navegação e solicitação SMS',
  },
  otp_fetch: {
    name: 'otp_fetch',
    description: 'Consulta intermediária de OTP via API',
  },
  stage_b: {
    name: 'stage_b',
    description: 'Etapa B — Submissão OTP e validação da Home',
  },
  session_reuse: {
    name: 'session_reuse',
    description: 'Reutilização de sessão autenticada',
  },
  precondition_check: {
    name: 'precondition_check',
    description: 'Verificação de pré-condição da sessão',
  },
  scenario_execution: {
    name: 'scenario_execution',
    description: 'Execução do fluxo funcional do cenário',
  },
};

export const ALLOWED_STEP_STATUSES = new Set<StepStatus>(['PASSED', 'FAILED', 'NOT_RUN']);

export const ALLOWED_EXECUTION_STATUSES = new Set<ScenarioExecutionStatus>([
  'PASS',
  'FAIL',
  'ERROR',
]);

export const ALLOWED_FAILURE_CATEGORIES = new Set<ControlledFailureCategory>([
  'MAESTRO_EXECUTION_FAILURE',
  'OTP_FETCH_FAILURE',
  'OTP_VALIDATION_FAILURE',
  'TECHNICAL_ERROR',
]);

export interface ScenarioStepSummary {
  name: string;
  description: string;
  status: StepStatus;
  exitCode: number | null;
  failureCategory?: ControlledFailureCategory;
}

export interface ScenarioSummary {
  id: string;
  name: string;
  status: ScenarioExecutionStatus;
  durationMs: number | null;
  exitCode: number | null;
  failureCategory?: ControlledFailureCategory;
  sessionOrigin?: SessionOrigin;
  executionMode?: ExecutionMode;
  resumeRequestedState?: string;
  resumeState?: string;
  steps?: ScenarioStepSummary[];
}

export interface ExecutionTotals {
  total: number;
  passed: number;
  failed: number;
  errors: number;
  skipped: number;
  durationMs: number;
}

export interface ExecutionSummaryJson {
  contractVersion: string;
  sessionId: string;
  totals: ExecutionTotals;
  scenarios: ScenarioSummary[];
}

/**
 * Mapeia o cenário contra o catálogo controlado utilizando Object.hasOwn().
 * Cenários desconhecidos ou propriedades herdadas utilizam estritamente valores fixos pré-definidos,
 * impedindo a propagação de qualquer dado sensível passado como identificador ou nome.
 */
export function getControlledScenarioInfo(scenario: { id?: string; name?: string }): {
  id: string;
  name: string;
} {
  const normalizedId = String(scenario?.id ?? '').padStart(2, '0');
  if (Object.hasOwn(CONTROLLED_SCENARIOS, normalizedId)) {
    return {
      id: normalizedId,
      name: CONTROLLED_SCENARIOS[normalizedId],
    };
  }
  return { id: 'unknown', name: 'unknown-scenario' };
}

/**
 * Valida o nome e descrição da etapa contra o catálogo fechado utilizando Object.hasOwn().
 * Etapas desconhecidas ou propriedades herdadas recebem valores fixos pré-definidos.
 */
export function getControlledStepInfo(rawName: unknown): { name: string; description: string } {
  const key = typeof rawName === 'string' ? rawName.toLowerCase().trim() : '';
  if (Object.hasOwn(CONTROLLED_STEPS, key)) {
    return CONTROLLED_STEPS[key];
  }
  return {
    name: 'unknown_step',
    description: 'Etapa não reconhecida',
  };
}

/**
 * Valida o status da etapa contra valores permitidos em tempo de execução.
 */
export function validateStepStatus(rawStatus: unknown): StepStatus {
  if (typeof rawStatus === 'string' && ALLOWED_STEP_STATUSES.has(rawStatus as StepStatus)) {
    return rawStatus as StepStatus;
  }
  return 'NOT_RUN';
}

/**
 * Valida o status de execução do cenário em tempo de execução.
 * Impede que resultados contraditórios sejam contabilizados como PASS quando exitCode !== 0.
 * Preserva ERROR quando explicitamente identificado e sinaliza erro de integridade para inconsistências.
 */
export function validateExecutionStatus(
  rawStatus: unknown,
  exitCode: number | null | undefined
): ScenarioExecutionStatus {
  // 1. Preservar erro técnico explicitamente identificado
  if (rawStatus === 'ERROR') {
    return 'ERROR';
  }

  // 2. Validação de status PASS: exige estritamente exit code zero
  if (rawStatus === 'PASS') {
    if (exitCode === 0) {
      return 'PASS';
    }
    // Contradição: PASS com exitCode !== 0 é erro de integridade
    return 'ERROR';
  }

  // 3. Validação de status FAIL: exige estritamente exitCode !== 0
  if (rawStatus === 'FAIL') {
    if (typeof exitCode === 'number' && exitCode !== 0) {
      return 'FAIL';
    }
    // Contradição: FAIL com exitCode === 0 é erro de integridade
    return 'ERROR';
  }

  // 4. Fallback determinístico caso rawStatus não seja fornecido ou seja desconhecido
  if (exitCode === 0) {
    return 'PASS';
  }
  if (typeof exitCode === 'number' && exitCode !== 0) {
    return 'FAIL';
  }

  // Sem evidência conclusiva válida: erro de integridade
  return 'ERROR';
}

/**
 * Valida a categoria técnica de falha contra a lista fechada em tempo de execução.
 */
export function validateFailureCategory(rawCategory: unknown): ControlledFailureCategory | undefined {
  if (
    typeof rawCategory === 'string' &&
    ALLOWED_FAILURE_CATEGORIES.has(rawCategory as ControlledFailureCategory)
  ) {
    return rawCategory as ControlledFailureCategory;
  }
  return undefined;
}

/**
 * Valida o sessionId contra o formato temporal real yyyy-MM-dd_HHmmss_fff gerado pelo runner
 * ou formato temporal controlado de teste, rejeitando conteúdo alfanumérico arbitrário.
 */
export function sanitizeSessionId(rawSessionId: unknown): string {
  if (typeof rawSessionId === 'string') {
    // Formato temporal real gerado pelo runner: yyyy-MM-dd_HHmmss_fff
    if (/^\d{4}-\d{2}-\d{2}_\d{6}_\d{3}$/.test(rawSessionId)) {
      return rawSessionId;
    }
    // Formato temporal de teste controlado: test_ seguido estritamente pelo padrão temporal
    if (/^test_\d{4}-\d{2}-\d{2}_\d{6}_\d{3}$/.test(rawSessionId)) {
      return rawSessionId;
    }
  }
  return 'unknown_session';
}

/**
 * Escapa caracteres especiais para formatação válida em XML.
 */
export function escapeXml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Constrói o objeto estruturado JSON de resumo da execução por projeção estrita de campos permitidos.
 */
export function generateExecutionSummaryJson(results: RunScenarioResult[]): ExecutionSummaryJson {
  const sessionId = sanitizeSessionId(results[0]?.sessionId);

  let totalDurationMs = 0;
  let passedCount = 0;
  let failedCount = 0;
  let errorsCount = 0;
  const skippedCount = 0;

  const scenarios: ScenarioSummary[] = results.map((result) => {
    const controlled = getControlledScenarioInfo(result.scenario);
    const resolvedStatus = validateExecutionStatus(result.status, result.exitCode);

    if (resolvedStatus === 'PASS') {
      passedCount++;
    } else if (resolvedStatus === 'ERROR') {
      errorsCount++;
    } else {
      failedCount++;
    }

    if (typeof result.durationMs === 'number' && result.durationMs >= 0) {
      totalDurationMs += result.durationMs;
    }

    const item: ScenarioSummary = {
      id: controlled.id,
      name: controlled.name,
      status: resolvedStatus,
      durationMs: typeof result.durationMs === 'number' ? result.durationMs : null,
      exitCode: typeof result.exitCode === 'number' ? result.exitCode : null,
      ...(result.sessionOrigin ? { sessionOrigin: result.sessionOrigin } : {}),
      ...(result.executionMode ? { executionMode: result.executionMode } : {}),
      ...(result.resumeRequestedState ? { resumeRequestedState: result.resumeRequestedState } : {}),
      ...(result.resumeState ? { resumeState: result.resumeState } : {}),
    };

    const validCategory = validateFailureCategory(result.failureCategory);
    if (validCategory) {
      item.failureCategory = validCategory;
    }

    if (result.steps && result.steps.length > 0) {
      item.steps = result.steps.map((st) => {
        const stepInfo = getControlledStepInfo(st.name);
        const validStepCategory = validateFailureCategory(st.failureCategory);
        const stepStatus = validateStepStatus(st.status);

        return {
          name: stepInfo.name,
          description: stepInfo.description,
          status: stepStatus,
          exitCode: typeof st.exitCode === 'number' ? st.exitCode : null,
          ...(validStepCategory ? { failureCategory: validStepCategory } : {}),
        };
      });
    }

    return item;
  });

  return {
    contractVersion: CONTRACT_VERSION,
    sessionId,
    totals: {
      total: scenarios.length,
      passed: passedCount,
      failed: failedCount,
      errors: errorsCount,
      skipped: skippedCount,
      durationMs: totalDurationMs,
    },
    scenarios,
  };
}

/**
 * Constrói o relatório no formato JUnit XML padrão a partir dos resultados.
 * Cada cenário gera exatamente um único elemento <testcase>, inclusive o Cenário 12.
 */
export function generateJunitXml(results: RunScenarioResult[]): string {
  const summary = generateExecutionSummaryJson(results);
  const totalSeconds = (summary.totals.durationMs / 1000).toFixed(3);

  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(
    `<testsuites name="Maestro Tests" tests="${summary.totals.total}" failures="${summary.totals.failed}" errors="${summary.totals.errors}" skipped="${summary.totals.skipped}" time="${totalSeconds}">`
  );
  lines.push(
    `  <testsuite name="authentication" tests="${summary.totals.total}" failures="${summary.totals.failed}" errors="${summary.totals.errors}" skipped="${summary.totals.skipped}" time="${totalSeconds}">`
  );

  for (const sc of summary.scenarios) {
    const scTime = sc.durationMs !== null ? (sc.durationMs / 1000).toFixed(3) : '0.000';
    const displayName = sc.executionMode === 'resume' ? `${sc.name} [resume]` : sc.name;
    const escapedName = escapeXml(displayName);
    const escapedClassname = 'authentication';

    if (sc.status === 'PASS') {
      lines.push(`    <testcase classname="${escapedClassname}" name="${escapedName}" time="${scTime}"/>`);
    } else if (sc.status === 'ERROR') {
      const errorType = sc.failureCategory || 'TECHNICAL_ERROR';
      const escapedType = escapeXml(errorType);
      lines.push(`    <testcase classname="${escapedClassname}" name="${escapedName}" time="${scTime}">`);
      lines.push(`      <error message="${escapedType}" type="${escapedType}"/>`);
      lines.push('    </testcase>');
    } else {
      // Falha funcional
      let failureMessage = sc.failureCategory || 'MAESTRO_EXECUTION_FAILURE';
      const failedStep = sc.steps?.find((s) => s.status === 'FAILED');
      if (failedStep) {
        failureMessage = `${failedStep.name}: ${failedStep.failureCategory || failureMessage}`;
      }
      const failureType = failedStep?.failureCategory || sc.failureCategory || 'MAESTRO_EXECUTION_FAILURE';
      const escapedMsg = escapeXml(failureMessage);
      const escapedType = escapeXml(failureType);

      lines.push(`    <testcase classname="${escapedClassname}" name="${escapedName}" time="${scTime}">`);
      lines.push(`      <failure message="${escapedMsg}" type="${escapedType}"/>`);
      lines.push('    </testcase>');
    }
  }

  lines.push('  </testsuite>');
  lines.push('</testsuites>');
  return lines.join('\n') + '\n';
}

/**
 * Grava execution-summary.json e junit.xml no diretório informado (diretório da sessão).
 */
export function writeReports(
  results: RunScenarioResult[],
  outputDir: string
): { jsonPath: string; junitPath: string } {
  fs.mkdirSync(outputDir, { recursive: true });

  const summary = generateExecutionSummaryJson(results);
  const jsonContent = JSON.stringify(summary, null, 2);
  const jsonPath = path.resolve(outputDir, 'execution-summary.json');
  fs.writeFileSync(jsonPath, jsonContent, 'utf-8');

  const xmlContent = generateJunitXml(results);
  const junitPath = path.resolve(outputDir, 'junit.xml');
  fs.writeFileSync(junitPath, xmlContent, 'utf-8');

  return { jsonPath, junitPath };
}

/**
 * Grava suite-summary.json no diretório informado, detalhando escopo, cenários selecionados e não executados.
 */
export function writeSuiteSummary(options: {
  sessionId: string;
  scope: ExecutionScope;
  tag?: string;
  ids?: string;
  resume?: boolean;
  selectedScenarios: ScenarioInfo[];
  results: RunScenarioResult[];
  unexecutedScenarios: UnexecutedScenario[];
  durationMs: number;
  overallStatus: ScenarioExecutionStatus;
  exitCode: number;
  outputDir: string;
}): string {
  fs.mkdirSync(options.outputDir, { recursive: true });

  const summaryJson = generateExecutionSummaryJson(options.results);
  const suiteSummary: SuiteSummaryJson = {
    contractVersion: CONTRACT_VERSION,
    sessionId: sanitizeSessionId(options.sessionId),
    scope: options.scope,
    ...(options.tag ? { tag: options.tag } : {}),
    ...(options.ids ? { ids: options.ids } : {}),
    ...(options.resume ? { resume: options.resume } : {}),
    selectedScenarios: options.selectedScenarios.map((s) => ({ id: s.id, name: s.name })),
    totals: summaryJson.totals,
    scenarios: summaryJson.scenarios,
    unexecutedScenarios: options.unexecutedScenarios,
    overallStatus: options.overallStatus,
    exitCode: options.exitCode,
    durationMs: options.durationMs,
    artifacts: {
      executionSummaryJson: 'execution-summary.json',
      junitXml: 'junit.xml',
      scenarioReports: Object.fromEntries(
        options.results.map((r) => {
          const reports = [path.basename(r.reportPath)];
          if (r.stageAReportPath && !reports.includes(path.basename(r.stageAReportPath))) {
            reports.push(path.basename(r.stageAReportPath));
          }
          if (r.stageBReportPath && !reports.includes(path.basename(r.stageBReportPath))) {
            reports.push(path.basename(r.stageBReportPath));
          }
          return [r.scenario.id, reports];
        })
      ),
    },
  };

  const suiteJsonPath = path.resolve(options.outputDir, 'suite-summary.json');
  fs.writeFileSync(suiteJsonPath, JSON.stringify(suiteSummary, null, 2), 'utf-8');
  return suiteJsonPath;
}
