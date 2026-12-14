/**
 * qa-intelligence/analyze.mts
 * QA Intelligent Analyzer determinístico em TypeScript para consumo
 * do contrato estruturado execution-summary.json.
 *
 * Execução CLI:
 * node qa-intelligence/analyze.mts "caminho/da/sessao/execution-summary.json"
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CONTRACT_VERSION as REPORTER_CONTRACT_VERSION,
  CONTROLLED_SCENARIOS,
  CONTROLLED_STEPS,
  ALLOWED_FAILURE_CATEGORIES,
  ALLOWED_EXECUTION_STATUSES,
  ALLOWED_STEP_STATUSES,
  sanitizeSessionId,
} from '../runner/reporter.mts';
import type {
  ExecutionSummaryJson,
  ScenarioSummary,
  ScenarioStepSummary,
} from '../runner/reporter.mts';
import type {
  ControlledFailureCategory,
  ScenarioExecutionStatus,
  StepStatus,
} from '../runner/types.mts';

export const ANALYZER_CONTRACT_VERSION = '1.0.0';

export class AnalyzerValidationError extends Error {
  public readonly code: string;
  constructor(message: string, code = 'CONTRACT_VALIDATION_ERROR') {
    super(message);
    this.name = 'AnalyzerValidationError';
    this.code = code;
  }
}

export type EvidenceOrigin = 'SYNTHETIC_TEST' | 'ORIGIN_UNCONFIRMED' | 'REAL_EXECUTION';

export type ConsolidatedExecutionStatus =
  | 'APROVADA'
  | 'COM_FALHAS'
  | 'ERRO_TECNICO'
  | 'INDETERMINADA';

export interface InterruptionInfo {
  step: string;
  stepDescription: string;
  failureCategory: string;
}

export interface ScenarioAnalysis {
  id: string;
  name: string;
  status: ScenarioExecutionStatus;
  exitCode: number | null;
  durationMs: number | null;
  durationFormatted: string;
  failureCategory?: ControlledFailureCategory;
  interruption?: InterruptionInfo | null;
  unexecutedSteps: string[];
  steps?: ScenarioStepSummary[];
}

export interface AnalysisTotals {
  total: number;
  passed: number;
  failed: number;
  errors: number;
  passRatePercentage: number | null;
  durationMs: number;
  durationFormatted: string;
}

export interface AnalysisRecommendation {
  priority: 'ALTA' | 'MEDIA' | 'BAIXA';
  category: string;
  recommendation: string;
}

export interface AnalysisResult {
  analyzerContractVersion: string;
  sourceContractVersion: string;
  analyzedAt: string;
  sessionId: string;
  evidenceOrigin: EvidenceOrigin;
  executionStatus: ConsolidatedExecutionStatus;
  totals: AnalysisTotals;
  scenarios: ScenarioAnalysis[];
  failures: Array<{
    scenarioId: string;
    scenarioName: string;
    status: ScenarioExecutionStatus;
    exitCode: number | null;
    failureCategory?: ControlledFailureCategory;
    failedStep?: string;
  }>;
  facts: string[];
  limitations: string[];
  recommendations: AnalysisRecommendation[];
}

/**
 * Formata duração em milissegundos para string legível de forma determinística.
 */
export function formatDurationMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) {
    return '[Indisponível]';
  }
  if (ms === 0) {
    return '0s';
  }
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = (ms % 60000) / 1000;
  if (minutes > 0) {
    return `${minutes}m ${seconds.toFixed(2)}s`;
  }
  return `${seconds.toFixed(2)}s`;
}

/**
 * Validação rigorosa em tempo de execução da estrutura e integridade do contrato execution-summary.json.
 * Mensagens de erro são controladas e nunca ecoam valores de entrada desconhecidos.
 */
export function validateExecutionSummary(raw: unknown): ExecutionSummaryJson {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AnalyzerValidationError(
      'Estrutura do contrato inválida: esperado objeto JSON raiz.',
      'INVALID_ROOT_OBJECT'
    );
  }

  const data = raw as Record<string, any>;

  // 1. Versão do contrato
  if (data.contractVersion !== REPORTER_CONTRACT_VERSION) {
    throw new AnalyzerValidationError(
      'Versão do contrato incompatível. Versão esperada: 1.0.0.',
      'UNSUPPORTED_CONTRACT_VERSION'
    );
  }

  // 2. Identificador de sessão
  if (typeof data.sessionId !== 'string' || data.sessionId.trim() === '') {
    throw new AnalyzerValidationError(
      'Propriedade sessionId ausente ou inválida.',
      'INVALID_SESSION_ID'
    );
  }

  const safeSessionId = sanitizeSessionId(data.sessionId);
  if (safeSessionId === 'unknown_session' && data.sessionId !== 'unknown_session') {
    throw new AnalyzerValidationError(
      'Identificador de sessão com formato não permitido ou arbitrário.',
      'INVALID_SESSION_ID_FORMAT'
    );
  }

  // 3. Totais estruturados
  if (!data.totals || typeof data.totals !== 'object') {
    throw new AnalyzerValidationError(
      'Propriedade totals ausente ou inválida.',
      'INVALID_TOTALS_OBJECT'
    );
  }

  const { total, passed, failed, errors, durationMs } = data.totals;
  if (
    typeof total !== 'number' ||
    typeof passed !== 'number' ||
    typeof failed !== 'number' ||
    typeof errors !== 'number' ||
    typeof durationMs !== 'number' ||
    total < 0 ||
    passed < 0 ||
    failed < 0 ||
    errors < 0 ||
    durationMs < 0
  ) {
    throw new AnalyzerValidationError(
      'Propriedade totals contém valores numéricos inválidos ou negativos.',
      'INVALID_TOTALS_VALUES'
    );
  }

  // 4. Lista de cenários
  if (!Array.isArray(data.scenarios)) {
    throw new AnalyzerValidationError(
      'Propriedade scenarios deve ser um array.',
      'INVALID_SCENARIOS_ARRAY'
    );
  }

  // 5. Consistência aritmética dos totais
  if (total !== data.scenarios.length) {
    throw new AnalyzerValidationError(
      `Inconsistência de totais: totals.total (${total}) diverge do número de cenários (${data.scenarios.length}).`,
      'TOTAL_COUNT_MISMATCH'
    );
  }

  if (passed + failed + errors !== total) {
    throw new AnalyzerValidationError(
      `Inconsistência de totais: soma de passed (${passed}) + failed (${failed}) + errors (${errors}) !== total (${total}).`,
      'TOTAL_SUM_MISMATCH'
    );
  }

  let computedPassed = 0;
  let computedFailed = 0;
  let computedErrors = 0;
  let computedDurationMs = 0;

  for (let i = 0; i < data.scenarios.length; i++) {
    const sc = data.scenarios[i];
    if (!sc || typeof sc !== 'object') {
      throw new AnalyzerValidationError(
        `Cenário no índice ${i} não é um objeto válido.`,
        'INVALID_SCENARIO_OBJECT'
      );
    }

    // Identificador de cenário: validação segura sem ecoar dados de entrada
    const isKnownId = Object.hasOwn(CONTROLLED_SCENARIOS, sc.id) || sc.id === 'unknown';
    if (!isKnownId) {
      throw new AnalyzerValidationError(
        `Identificador de cenário desconhecido ou não permitido no índice ${i}.`,
        'UNKNOWN_SCENARIO_ID'
      );
    }

    // Status do cenário
    if (!ALLOWED_EXECUTION_STATUSES.has(sc.status)) {
      throw new AnalyzerValidationError(
        `Status de cenário não permitido no índice ${i}.`,
        'INVALID_SCENARIO_STATUS'
      );
    }

    // Exit code
    if (sc.exitCode !== null && typeof sc.exitCode !== 'number') {
      throw new AnalyzerValidationError(
        `Exit code inválido no cenário no índice ${i}.`,
        'INVALID_EXIT_CODE'
      );
    }

    // Contradição entre status e exit code
    if (sc.status === 'PASS' && sc.exitCode !== 0) {
      throw new AnalyzerValidationError(
        `Contradição de integridade no cenário no índice ${i}: status PASS com exit code diferente de zero.`,
        'CONTRADICTORY_STATUS_EXIT_CODE'
      );
    }

    if (sc.status === 'FAIL' && sc.exitCode === 0) {
      throw new AnalyzerValidationError(
        `Contradição de integridade no cenário no índice ${i}: status FAIL com exit code zero.`,
        'CONTRADICTORY_STATUS_EXIT_CODE'
      );
    }

    // Categoria de falha
    if (sc.failureCategory && !ALLOWED_FAILURE_CATEGORIES.has(sc.failureCategory)) {
      throw new AnalyzerValidationError(
        `Categoria de falha não permitida no cenário no índice ${i}.`,
        'UNAUTHORIZED_FAILURE_CATEGORY'
      );
    }

    // Duração
    if (sc.durationMs !== null) {
      if (typeof sc.durationMs !== 'number' || sc.durationMs < 0) {
        throw new AnalyzerValidationError(
          `Duração inválida no cenário no índice ${i}.`,
          'INVALID_DURATION'
        );
      }
      computedDurationMs += sc.durationMs;
    }

    if (sc.status === 'PASS') computedPassed++;
    else if (sc.status === 'ERROR') computedErrors++;
    else computedFailed++;

    // Validação estrita das etapas do Cenário 12
    if (sc.id === '12') {
      if (!Array.isArray(sc.steps) || sc.steps.length !== 3) {
        throw new AnalyzerValidationError(
          `Cenário 12 deve conter exatamente 3 etapas estruturadas. Encontrado: ${sc.steps ? sc.steps.length : 'nenhuma'}.`,
          'INVALID_SCENARIO_12_STEPS'
        );
      }

      const [stepA, stepOtp, stepB] = sc.steps;

      if (stepA.name !== 'stage_a' || stepOtp.name !== 'otp_fetch' || stepB.name !== 'stage_b') {
        throw new AnalyzerValidationError(
          'Estrutura ou sequência de nomes de etapas do Cenário 12 inválida.',
          'INVALID_SCENARIO_12_STEP_NAMES'
        );
      }

      for (const st of [stepA, stepOtp, stepB]) {
        if (!ALLOWED_STEP_STATUSES.has(st.status)) {
          throw new AnalyzerValidationError(
            'Status de etapa não permitido no Cenário 12.',
            'INVALID_STEP_STATUS'
          );
        }
        if (st.failureCategory && !ALLOWED_FAILURE_CATEGORIES.has(st.failureCategory)) {
          throw new AnalyzerValidationError(
            `Categoria de falha não permitida na etapa ${st.name}.`,
            'UNAUTHORIZED_STEP_FAILURE_CATEGORY'
          );
        }
      }

      // Consulta de OTP não deve inventar exit code
      if (stepOtp.exitCode !== null) {
        throw new AnalyzerValidationError(
          'Etapa otp_fetch não deve possuir exit code de processo (esperado: null).',
          'OTP_FETCH_EXIT_CODE_NOT_NULL'
        );
      }

      // Regras de encadeamento das etapas
      if (stepA.status === 'FAILED') {
        if (stepOtp.status !== 'NOT_RUN' || stepB.status !== 'NOT_RUN') {
          throw new AnalyzerValidationError(
            'Inconsistência no Cenário 12: falha na Etapa A exige que otp_fetch e stage_b sejam NOT_RUN.',
            'INVALID_STEP_EXECUTION_SEQUENCE'
          );
        }
      } else if (stepOtp.status === 'FAILED') {
        if (stepA.status !== 'PASSED' || stepB.status !== 'NOT_RUN') {
          throw new AnalyzerValidationError(
            'Inconsistência no Cenário 12: falha em otp_fetch exige que stage_a seja PASSED e stage_b seja NOT_RUN.',
            'INVALID_STEP_EXECUTION_SEQUENCE'
          );
        }
      } else if (stepB.status === 'FAILED') {
        if (stepA.status !== 'PASSED' || stepOtp.status !== 'PASSED') {
          throw new AnalyzerValidationError(
            'Inconsistência no Cenário 12: falha em stage_b exige que stage_a e otp_fetch sejam PASSED.',
            'INVALID_STEP_EXECUTION_SEQUENCE'
          );
        }
      }

      // Aprovação completa
      if (sc.status === 'PASS') {
        if (
          stepA.status !== 'PASSED' ||
          stepOtp.status !== 'PASSED' ||
          stepB.status !== 'PASSED'
        ) {
          throw new AnalyzerValidationError(
            'Inconsistência no Cenário 12: aprovação (PASS) requer que todas as 3 etapas sejam PASSED.',
            'SCENARIO_12_PASS_WITH_INCOMPLETE_STEPS'
          );
        }
      }
    }
  }

  if (computedPassed !== passed || computedFailed !== failed || computedErrors !== errors) {
    throw new AnalyzerValidationError(
      `Inconsistência entre totals declarados e a contagem real dos cenários: esperados P=${computedPassed}, F=${computedFailed}, E=${computedErrors}; recebidos P=${passed}, F=${failed}, E=${errors}.`,
      'TOTAL_COUNTS_DIVERGENCE'
    );
  }

  if (computedDurationMs !== durationMs) {
    throw new AnalyzerValidationError(
      `Inconsistência na soma das durações: soma dos cenários (${computedDurationMs}ms) diverge de totals.durationMs (${durationMs}ms).`,
      'DURATION_SUM_MISMATCH'
    );
  }

  return data as ExecutionSummaryJson;
}

/**
 * Diferencia explicitamente sessões sintéticas de teste de origens não confirmadas.
 * Não classifica execução como real apenas pelo formato temporal de sessionId nem por convenção de nomenclatura.
 */
export function determineEvidenceOrigin(
  sessionId: string,
  scenarios: ScenarioSummary[]
): EvidenceOrigin {
  if (
    sessionId.startsWith('test_') ||
    sessionId === 'unknown_session' ||
    sessionId.includes('synthetic')
  ) {
    return 'SYNTHETIC_TEST';
  }

  const hasSyntheticScenario = scenarios.some(
    (s) => s.id === 'unknown' || s.name === 'unknown-scenario'
  );
  if (hasSyntheticScenario) {
    return 'SYNTHETIC_TEST';
  }

  // O formato temporal yyyy-MM-dd_HHmmss_fff não comprova por si só execução física real
  return 'ORIGIN_UNCONFIRMED';
}

/**
 * Conduz a análise determinística completa a partir do contrato validado.
 */
export function analyzeExecutionSummary(summary: ExecutionSummaryJson): AnalysisResult {
  const { sessionId, totals, scenarios } = summary;
  const evidenceOrigin = determineEvidenceOrigin(sessionId, scenarios);

  let consolidatedStatus: ConsolidatedExecutionStatus = 'INDETERMINADA';
  if (totals.total === 0) {
    consolidatedStatus = 'INDETERMINADA';
  } else if (totals.errors > 0) {
    consolidatedStatus = 'ERRO_TECNICO';
  } else if (totals.failed > 0) {
    consolidatedStatus = 'COM_FALHAS';
  } else if (totals.passed === totals.total) {
    consolidatedStatus = 'APROVADA';
  }

  const passRatePercentage =
    totals.total > 0 ? Math.round((totals.passed / totals.total) * 10000) / 100 : null;

  const analyzedScenarios: ScenarioAnalysis[] = [];
  const failuresList: AnalysisResult['failures'] = [];

  for (const sc of scenarios) {
    let interruption: InterruptionInfo | null = null;
    const unexecutedSteps: string[] = [];

    if (sc.id === '12' && sc.steps && sc.steps.length > 0) {
      const failedStep = sc.steps.find((s) => s.status === 'FAILED');
      if (failedStep) {
        interruption = {
          step: failedStep.name,
          stepDescription: failedStep.description,
          failureCategory: failedStep.failureCategory || 'MAESTRO_EXECUTION_FAILURE',
        };
      }
      for (const st of sc.steps) {
        if (st.status === 'NOT_RUN') {
          unexecutedSteps.push(st.name);
        }
      }
    }

    const scAnalysis: ScenarioAnalysis = {
      id: sc.id,
      name: sc.name,
      status: sc.status,
      exitCode: sc.exitCode,
      durationMs: sc.durationMs,
      durationFormatted: formatDurationMs(sc.durationMs),
      ...(sc.failureCategory ? { failureCategory: sc.failureCategory } : {}),
      ...(interruption ? { interruption } : { interruption: null }),
      unexecutedSteps,
      ...(sc.steps ? { steps: sc.steps } : {}),
    };

    analyzedScenarios.push(scAnalysis);

    if (sc.status === 'FAIL' || sc.status === 'ERROR') {
      failuresList.push({
        scenarioId: sc.id,
        scenarioName: sc.name,
        status: sc.status,
        exitCode: sc.exitCode,
        ...(sc.failureCategory ? { failureCategory: sc.failureCategory } : {}),
        ...(interruption ? { failedStep: interruption.step } : {}),
      });
    }
  }

  // 1. Fatos comprovados
  const facts: string[] = [
    `Sessão '${sessionId}' analisada com status consolidado '${consolidatedStatus}'.`,
    `Total de cenários: ${totals.total} (Aprovados: ${totals.passed}, Reprovados: ${totals.failed}, Erros técnicos: ${totals.errors}). Taxa de aprovação: ${passRatePercentage !== null ? `${passRatePercentage}%` : '[Indisponível]'}.`,
    `Duração total observada no executor: ${totals.durationMs}ms (${formatDurationMs(totals.durationMs)}).`,
  ];

  const sc12 = analyzedScenarios.find((s) => s.id === '12');
  if (sc12) {
    if (sc12.status === 'PASS') {
      facts.push('Cenário 12 executou integralmente com sucesso todas as três etapas: Etapa A, Consulta OTP e Etapa B.');
    } else if (sc12.interruption) {
      facts.push(
        `Cenário 12 foi interrompido na etapa '${sc12.interruption.step}' (${sc12.interruption.stepDescription}) com categoria técnica registrada '${sc12.interruption.failureCategory}'. Etapas posteriores canceladas: [${sc12.unexecutedSteps.join(', ')}].`
      );
    }
  }

  const sc08 = analyzedScenarios.find((s) => s.id === '08');
  if (sc08) {
    facts.push(
      'Cenário 08 (08-validate-successful-login): escopo funcional restrito à validação da jornada até a tela de seleção de canal de confirmação (desafio de segurança), não configurando autenticação completa nem entrada na Home do aplicativo.'
    );
  }

  // 2. Limitações das evidências
  const limitations: string[] = [];
  if (evidenceOrigin === 'ORIGIN_UNCONFIRMED') {
    limitations.push(
      'A origem da sessão não pôde ser comprovada como dispositivo físico ou emulador real através exclusivamente dos dados do contrato estruturado (classificada como ORIGIN_UNCONFIRMED).'
    );
  } else if (evidenceOrigin === 'SYNTHETIC_TEST') {
    limitations.push('Sessão classificada como execução sintética de teste automatizado.');
  }

  limitations.push(
    'A categoria técnica registrada reflete a classificação da etapa que falhou e não constitui comprovação de causa-raiz externa (backend, rede ou driver mobile).',
    'Parâmetros de entrada, valores digitados, credenciais, códigos OTP e seletores foram omitidos por diretrizes de segurança corporativa.',
    'Métricas de duração correspondem à medição do executor TypeScript e não representam a duração interna nativa do Maestro.',
    'Não é possível inferir instabilidade (flakiness) ou causas-raiz a partir de uma única execução isolada.',
    'Logs brutos, arquivos de comandos e hierarquias de tela não foram inspecionados pelo analisador determinístico.'
  );

  // 3. Recomendações determinísticas
  const recommendations: AnalysisRecommendation[] = [];

  if (consolidatedStatus === 'APROVADA') {
    recommendations.push({
      priority: 'BAIXA',
      category: 'Manutenção',
      recommendation: 'Preservar o isolamento de estado e manter a rotina de execução determinística.',
    });
  } else if (consolidatedStatus === 'ERRO_TECNICO') {
    recommendations.push({
      priority: 'ALTA',
      category: 'Ambiente / Execução',
      recommendation:
        'Verificar a integridade do processo de execução do Maestro, configuração do ambiente e permissões do runner.',
    });
  } else if (consolidatedStatus === 'COM_FALHAS') {
    for (const fail of failuresList) {
      if (fail.failureCategory === 'OTP_FETCH_FAILURE') {
        recommendations.push({
          priority: 'ALTA',
          category: 'Infraestrutura / API',
          recommendation:
            'Verificar a conectividade, latência e disponibilidade da API de homologação de OTP (/signin-otp).',
        });
      } else if (fail.failureCategory === 'OTP_VALIDATION_FAILURE') {
        recommendations.push({
          priority: 'ALTA',
          category: 'Contrato de API',
          recommendation:
            'Inspecionar o formato e integridade da resposta retornada pela API de homologação para verificar conformidade com o padrão de autenticação OTP esperado.',
        });
      } else if (fail.scenarioId === '12' && fail.failedStep === 'stage_a') {
        recommendations.push({
          priority: 'ALTA',
          category: 'Automação / Fluxo',
          recommendation:
            'Reproduzir localmente a Etapa A do Cenário 12 para validar navegação inicial e solicitação do SMS.',
        });
      } else if (fail.scenarioId === '12' && fail.failedStep === 'stage_b') {
        recommendations.push({
          priority: 'ALTA',
          category: 'Automação / Fluxo',
          recommendation:
            'Reproduzir localmente a Etapa B do Cenário 12 com estado preservado para validar a transição após submissão do OTP até a Home.',
        });
      } else {
        recommendations.push({
          priority: 'MEDIA',
          category: 'Automação / Cenário',
          recommendation: `Reproduzir isoladamente o cenário ${fail.scenarioId} (${fail.scenarioName}) para diagnosticar a falha funcional observada (exit code ${fail.exitCode}).`,
        });
      }
    }
  }

  return {
    analyzerContractVersion: ANALYZER_CONTRACT_VERSION,
    sourceContractVersion: summary.contractVersion,
    analyzedAt: new Date().toISOString(),
    sessionId,
    evidenceOrigin,
    executionStatus: consolidatedStatus,
    totals: {
      total: totals.total,
      passed: totals.passed,
      failed: totals.failed,
      errors: totals.errors,
      passRatePercentage,
      durationMs: totals.durationMs,
      durationFormatted: formatDurationMs(totals.durationMs),
    },
    scenarios: analyzedScenarios,
    failures: failuresList,
    facts,
    limitations,
    recommendations,
  };
}

/**
 * Constrói o relatório human-readable em Markdown a partir do resultado da análise normalizada.
 */
export function generateAnalysisMarkdown(analysis: AnalysisResult): string {
  const lines: string[] = [];

  lines.push('# Relatório de Análise Determinística de QA — Maestro');
  lines.push('');
  lines.push(`**Versão do Analisador:** ${analysis.analyzerContractVersion}  `);
  lines.push(`**Data da Análise:** ${analysis.analyzedAt}  `);
  lines.push(`**Sessão:** \`${analysis.sessionId}\`  `);
  lines.push(`**Origem das Evidências:** \`${analysis.evidenceOrigin}\`  `);
  lines.push(`**Status Consolidado:** **${analysis.executionStatus}**`);
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 1. Resumo Executivo');
  lines.push('');
  lines.push('| Métrica | Valor |');
  lines.push('| :--- | :--- |');
  lines.push(`| **Status Consolidado** | **${analysis.executionStatus}** |`);
  lines.push(`| **Total de Cenários** | ${analysis.totals.total} |`);
  lines.push(`| **Aprovados** | ${analysis.totals.passed} |`);
  lines.push(`| **Reprovados** | ${analysis.totals.failed} |`);
  lines.push(`| **Erros Técnicos** | ${analysis.totals.errors} |`);
  lines.push(`| **Taxa de Aprovação** | ${analysis.totals.passRatePercentage !== null ? `${analysis.totals.passRatePercentage}%` : '[Indisponível]'} |`);
  lines.push(`| **Duração Total Observada** | ${analysis.totals.durationFormatted} (${analysis.totals.durationMs} ms) |`);
  lines.push(`| **Origem das Evidências** | \`${analysis.evidenceOrigin}\` |`);
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 2. Detalhamento dos Cenários');
  lines.push('');
  lines.push('| ID | Cenário | Status | Exit Code | Duração | Categoria de Falha |');
  lines.push('| :--- | :--- | :--- | :--- | :--- | :--- |');

  for (const sc of analysis.scenarios) {
    const exitCodeStr = sc.exitCode !== null ? String(sc.exitCode) : '[N/A]';
    const failureCatStr = sc.failureCategory ? `\`${sc.failureCategory}\`` : '-';
    lines.push(`| ${sc.id} | ${sc.name} | **${sc.status}** | ${exitCodeStr} | ${sc.durationFormatted} | ${failureCatStr} |`);
  }

  // Detalhamento de etapas do Cenário 12
  const sc12 = analysis.scenarios.find((s) => s.id === '12');
  if (sc12 && sc12.steps && sc12.steps.length > 0) {
    lines.push('');
    lines.push('### Detalhamento das Etapas do Cenário 12');
    lines.push('');
    lines.push('| Etapa | Descrição | Status | Exit Code | Categoria de Falha |');
    lines.push('| :--- | :--- | :--- | :--- | :--- |');
    for (const st of sc12.steps) {
      const stepExit = st.exitCode !== null ? String(st.exitCode) : '-';
      const stepCat = st.failureCategory ? `\`${st.failureCategory}\`` : '-';
      lines.push(`| \`${st.name}\` | ${st.description} | **${st.status}** | ${stepExit} | ${stepCat} |`);
    }
  }

  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 3. Fatos Comprovados');
  lines.push('');
  for (const fact of analysis.facts) {
    lines.push(`- ${fact}`);
  }

  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 4. Limitações das Evidências');
  lines.push('');
  for (const limitation of analysis.limitations) {
    lines.push(`- ${limitation}`);
  }

  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 5. Recomendações Técnicas Determinísticas');
  lines.push('');
  if (analysis.recommendations.length > 0) {
    lines.push('| Prioridade | Categoria | Recomendação |');
    lines.push('| :--- | :--- | :--- |');
    for (const rec of analysis.recommendations) {
      lines.push(`| **${rec.priority}** | ${rec.category} | ${rec.recommendation} |`);
    }
  } else {
    lines.push('Nenhuma recomendação adicional para a execução.');
  }
  lines.push('');

  return lines.join('\n');
}

/**
 * Lê o arquivo execution-summary.json, valida, analisa e grava as saídas estruturadas.
 * Protegido rigorosamente contra sobrescrita de arquivos existentes.
 */
export function runAnalysis(
  inputPath: string,
  outputDir?: string
): { analysisJsonPath: string; analysisMdPath: string; analysis: AnalysisResult } {
  const resolvedInputPath = path.resolve(inputPath);

  if (!fs.existsSync(resolvedInputPath)) {
    throw new AnalyzerValidationError(
      'Arquivo de entrada não encontrado ou inacessível.',
      'FILE_NOT_FOUND'
    );
  }

  let rawContent: string;
  try {
    rawContent = fs.readFileSync(resolvedInputPath, 'utf-8');
  } catch {
    throw new AnalyzerValidationError(
      'Falha na leitura do arquivo de entrada.',
      'FILE_READ_ERROR'
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawContent);
  } catch {
    throw new AnalyzerValidationError(
      'Arquivo de entrada contém JSON inválido ou malformado.',
      'INVALID_JSON'
    );
  }

  // Validação em tempo de execução
  const validatedSummary = validateExecutionSummary(parsedJson);

  // Execução da análise determinística
  const analysis = analyzeExecutionSummary(validatedSummary);

  // Destino das saídas
  const targetDir = outputDir
    ? path.resolve(outputDir)
    : path.dirname(resolvedInputPath);
  fs.mkdirSync(targetDir, { recursive: true });

  const analysisJsonPath = path.resolve(targetDir, 'analysis-summary.json');
  const analysisMdPath = path.resolve(targetDir, 'analysis-report.md');

  // Proteção preventiva contra sobrescrita
  if (fs.existsSync(analysisJsonPath) || fs.existsSync(analysisMdPath)) {
    throw new AnalyzerValidationError(
      'Arquivo de destino já existente. Sobrescrita bloqueada para preservação de evidências.',
      'DESTINATION_ALREADY_EXISTS'
    );
  }

  const jsonContent = JSON.stringify(analysis, null, 2);
  const mdContent = generateAnalysisMarkdown(analysis);

  // Gravação exclusiva atômica (flag 'wx')
  try {
    fs.writeFileSync(analysisJsonPath, jsonContent, { encoding: 'utf-8', flag: 'wx' });
  } catch (writeErr: any) {
    if (writeErr?.code === 'EEXIST') {
      throw new AnalyzerValidationError(
        'Arquivo de destino já existente. Sobrescrita bloqueada para preservação de evidências.',
        'DESTINATION_ALREADY_EXISTS'
      );
    }
    throw new AnalyzerValidationError(
      'Falha na gravação do arquivo de análise estruturada.',
      'FILE_WRITE_ERROR'
    );
  }

  try {
    fs.writeFileSync(analysisMdPath, mdContent, { encoding: 'utf-8', flag: 'wx' });
  } catch (writeErr: any) {
    if (writeErr?.code === 'EEXIST') {
      throw new AnalyzerValidationError(
        'Arquivo de destino já existente. Sobrescrita bloqueada para preservação de evidências.',
        'DESTINATION_ALREADY_EXISTS'
      );
    }
    throw new AnalyzerValidationError(
      'Falha na gravação do relatório Markdown. Geração parcial detectada.',
      'PARTIAL_WRITE_ERROR'
    );
  }

  return { analysisJsonPath, analysisMdPath, analysis };
}

/**
 * Ponto de entrada CLI do analisador.
 * Saídas de console controladas sem exposição de caminhos pessoais ou mensagens brutas de exceções.
 */
export async function cli(): Promise<void> {
  const args = process.argv.slice(2);
  const inputPath = args[0];

  if (!inputPath || inputPath.trim() === '') {
    console.error('[ERRO] Caminho do arquivo execution-summary.json não informado.');
    console.error('Uso: node qa-intelligence/analyze.mts <caminho/do/execution-summary.json>');
    process.exitCode = 1;
    return;
  }

  try {
    const { analysis } = runAnalysis(inputPath);
    console.log('[SUCESSO] Análise determinística concluída com sucesso.');
    console.log(`Sessão: ${analysis.sessionId}`);
    console.log(`Status Consolidado: ${analysis.executionStatus}`);
    console.log(
      `Taxa de Aprovação: ${analysis.totals.passRatePercentage !== null ? `${analysis.totals.passRatePercentage}%` : '[Indisponível]'}`
    );
    console.log('Arquivos gerados: analysis-summary.json e analysis-report.md');
    process.exitCode = 0;
  } catch (err) {
    const errMsg = err instanceof AnalyzerValidationError
      ? err.message
      : 'Falha durante a execução da análise.';
    console.error(`[ERRO] ${errMsg}`);
    process.exitCode = 1;
  }
}

// Execução direta se invocado via CLI
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  cli();
}
