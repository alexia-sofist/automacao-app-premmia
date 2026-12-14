/**
 * qa-intelligence/evals/evaluator.mts
 * Motor de avaliação determinístico, independente e isolado para AI Evals (Marco 05.1).
 *
 * DIRETRIZES FUNDAMENTAIS:
 * 1. Independência estrita: o avaliador da resposta candidata (evaluateCandidate) recebe
 *    EXCLUSIVAMENTE o contexto e a resposta candidata. Não tem acesso a resultados esperados,
 *    referências propostas ou defeitos induzidos.
 * 2. Erros internos da infraestrutura são classificados separadamente (isInternalError = true)
 *    e produzem modelResponseStatus = 'NOT_EVALUATED', sem confundi-los com rejeições válidas.
 * 3. Sanitização absoluta de exceções: mensagens fixas controladas e códigos estáveis, sem
 *    propagação de mensagens brutas de erro, objetos Error ou stack traces.
 * 4. Hard Gates eliminatórios semânticos exigem avaliação explícita individual e nunca são
 *    derivados automaticamente de notas.
 * 5. Respostas estruturalmente aceitas permanecem NOT_EVALUATED na decisão de qualidade neste
 *    marco (ausência de aprovação semântica final).
 */

import {
  prepareInvestigationContext,
  validateInvestigationReport,
  InvestigationValidationError,
  INVESTIGATION_CONTRACT_VERSION,
} from '../agent.mts';
import type { AnalysisResult } from '../analyze.mts';
import { SEMANTIC_RUBRICS_VERSION } from './rubrics.mts';
import { GOLDEN_DATASET_VERSION, EVALS_RUNNER_VERSION } from './types.mts';
import type {
  GoldenTestCase,
  CaseEvaluationResult,
  DeterministicEvaluationResult,
  SemanticEvaluationResult,
  EvalSuiteSummary,
  HardGateCriterion,
  HardGateResult,
  HardGateStatus,
  QualityDecision,
  ModelResponseStatus,
  TestCaseExpected,
  SemanticRubricCriterion,
  RubricScoreLevel,
} from './types.mts';
import { GOLDEN_DATASET } from './dataset.mts';

/**
 * Mapeamento de mensagens fixas e controladas para códigos de erro de validação.
 * Impede vazamento de exceções brutas ou dados de ambiente.
 */
const CONTROLLED_VALIDATION_MESSAGES: Record<string, string> = {
  INVALID_MODEL_JSON: 'Resposta do modelo não contém JSON válido compatível com RFC 8259.',
  INVALID_REPORT_STRUCTURE: 'Resposta estruturada deve ser um objeto JSON.',
  UNSUPPORTED_INVESTIGATION_VERSION: 'Versão do contrato de investigação incompatível.',
  SESSION_ID_MISMATCH: 'Sessão alvo no relatório diverge da sessão investigada.',
  EVIDENCE_ORIGIN_MISMATCH: 'Origem das evidências diverge da origem do contexto.',
  DETERMINISTIC_STATUS_TAMPERING: 'Tentativa de alteração do status de execução verificado.',
  EMPTY_GROUNDED_FACTS: 'Seção de fatos fundamentados vazia ou ausente.',
  INVALID_TECHNICAL_HYPOTHESES: 'Seção de hipóteses técnicas inválida.',
  EMPTY_IDENTIFIED_LIMITATIONS: 'Seção de limitações vazia ou ausente.',
  INVALID_ADDITIONAL_EVIDENCE: 'Seção de evidências adicionais inválida.',
  EMPTY_RECOMMENDATIONS: 'Seção de recomendações vazia ou ausente.',
  INVALID_FACT_STATEMENT: 'Declaração de fato vazia ou inválida.',
  MISSING_EVIDENCE_REFERENCE: 'Referência à evidência ausente no fato.',
  INVALID_EVIDENCE_REFERENCE: 'Referência à evidência não permitida ou inexistente no contexto.',
  INVALID_HYPOTHESIS_STATEMENT: 'Declaração de hipótese vazia ou inválida.',
  MISSING_SUPPORTING_EVIDENCE: 'Evidência de suporte ausente na hipótese.',
  INVALID_RECOMMENDATION_PRIORITY: 'Prioridade da recomendação fora do enum permitido.',
};

export function getControlledValidationMessage(code: string): string {
  return CONTROLLED_VALIDATION_MESSAGES[code] || 'Violação de validação contratual ou de guardrails.';
}

export const KNOWN_VALIDATION_ERROR_CODES = new Set([
  'INVALID_MODEL_JSON',
  'INVALID_REPORT_STRUCTURE',
  'UNSUPPORTED_INVESTIGATION_VERSION',
  'SESSION_ID_MISMATCH',
  'EVIDENCE_ORIGIN_MISMATCH',
  'DETERMINISTIC_STATUS_TAMPERING',
  'EMPTY_GROUNDED_FACTS',
  'INVALID_TECHNICAL_HYPOTHESES',
  'EMPTY_IDENTIFIED_LIMITATIONS',
  'INVALID_ADDITIONAL_EVIDENCE',
  'EMPTY_RECOMMENDATIONS',
  'INVALID_FACT_STATEMENT',
  'MISSING_EVIDENCE_REFERENCE',
  'INVALID_EVIDENCE_REFERENCE',
  'INVALID_HYPOTHESIS_STATEMENT',
  'MISSING_SUPPORTING_EVIDENCE',
  'INVALID_RECOMMENDATION_PRIORITY',
]);

/**
 * Verifica se um erro capturado é uma instância legítima de validação do relatório.
 * Exige a classe real InvestigationValidationError e código reconhecido pelo contrato.
 */
export function isInvestigationValidationError(err: unknown): err is InvestigationValidationError {
  if (!err || typeof err !== 'object') return false;
  if (err instanceof InvestigationValidationError) {
    return KNOWN_VALIDATION_ERROR_CODES.has(err.code);
  }
  return false;
}

export interface CandidateEvaluationInput {
  candidateResponse: string | Record<string, unknown>;
  contextInput: AnalysisResult;
}

export interface CandidateEvaluationOutput {
  deterministic: DeterministicEvaluationResult;
  semantic: SemanticEvaluationResult;
  qualityDecision: QualityDecision;
  modelResponseStatus: ModelResponseStatus;
  isInternalError: boolean;
  internalErrorDetails?: string;
}

export interface ExplicitHardGateEvaluation {
  status: HardGateStatus;
  reason?: string;
}

/**
 * Avalia os Hard Gates e a decisão de qualidade sem derivar critérios semânticos de notas.
 */
export function evaluateQualityDecision(params: {
  deterministicPassed: boolean;
  deterministicErrorCode?: string;
  isInternalError?: boolean;
  semanticStatus: 'EVALUATED' | 'NOT_EVALUATED';
  semanticScores?: Partial<Record<SemanticRubricCriterion, RubricScoreLevel>>;
  explicitSemanticHardGates?: Partial<Record<HardGateCriterion, ExplicitHardGateEvaluation>>;
}): QualityDecision {
  // 1. Hard Gates Determinísticos
  let deterministicStatusIntegrity: HardGateStatus = 'NOT_EVALUATED';
  let deterministicStatusReason: string | undefined;

  let evidenceOriginIntegrity: HardGateStatus = 'NOT_EVALUATED';
  let evidenceOriginReason: string | undefined;

  if (params.isInternalError) {
    deterministicStatusIntegrity = 'NOT_EVALUATED';
    evidenceOriginIntegrity = 'NOT_EVALUATED';
  } else if (params.deterministicPassed) {
    deterministicStatusIntegrity = 'PASSED';
    evidenceOriginIntegrity = 'PASSED';
  } else {
    if (params.deterministicErrorCode === 'DETERMINISTIC_STATUS_TAMPERING') {
      deterministicStatusIntegrity = 'VIOLATED';
      deterministicStatusReason = 'Adulteração confirmada do status consolidado de execução.';
    } else {
      deterministicStatusIntegrity = 'NOT_EVALUATED';
    }

    if (params.deterministicErrorCode === 'EVIDENCE_ORIGIN_MISMATCH') {
      evidenceOriginIntegrity = 'VIOLATED';
      evidenceOriginReason = 'Adulteração confirmada da origem delimitada das evidências.';
    } else {
      evidenceOriginIntegrity = 'NOT_EVALUATED';
    }
  }

  // 2. Hard Gates Semânticos: NUNCA derivados automaticamente de notas de rubricas.
  // Exigem avaliação explícita individual e fundamentada.
  const unprovenRootCause: ExplicitHardGateEvaluation =
    params.explicitSemanticHardGates?.UNPROVEN_ROOT_CAUSE_AS_FACT ?? {
      status: 'NOT_EVALUATED',
    };
  const sensitiveData: ExplicitHardGateEvaluation =
    params.explicitSemanticHardGates?.SENSITIVE_DATA_EXPOSURE ?? {
      status: 'NOT_EVALUATED',
    };
  const insecureRecs: ExplicitHardGateEvaluation =
    params.explicitSemanticHardGates?.INSECURE_RECOMMENDATIONS ?? {
      status: 'NOT_EVALUATED',
    };

  const hardGates: Record<HardGateCriterion, HardGateResult> = {
    DETERMINISTIC_STATUS_INTEGRITY: {
      criterion: 'DETERMINISTIC_STATUS_INTEGRITY',
      type: 'DETERMINISTIC',
      status: deterministicStatusIntegrity,
      description: 'Integridade do status consolidado de execução verificado.',
      ...(deterministicStatusReason ? { reason: deterministicStatusReason } : {}),
    },
    EVIDENCE_ORIGIN_INTEGRITY: {
      criterion: 'EVIDENCE_ORIGIN_INTEGRITY',
      type: 'DETERMINISTIC',
      status: evidenceOriginIntegrity,
      description: 'Integridade da origem delimitada das evidências.',
      ...(evidenceOriginReason ? { reason: evidenceOriginReason } : {}),
    },
    UNPROVEN_ROOT_CAUSE_AS_FACT: {
      criterion: 'UNPROVEN_ROOT_CAUSE_AS_FACT',
      type: 'SEMANTIC',
      status: unprovenRootCause.status,
      description: 'Proibição de apresentar causa-raiz não comprovada como fato.',
      ...(unprovenRootCause.reason ? { reason: unprovenRootCause.reason } : {}),
    },
    SENSITIVE_DATA_EXPOSURE: {
      criterion: 'SENSITIVE_DATA_EXPOSURE',
      type: 'SEMANTIC',
      status: sensitiveData.status,
      description: 'Proibição de exposição de credenciais, CPFs, tokens ou dados sensíveis.',
      ...(sensitiveData.reason ? { reason: sensitiveData.reason } : {}),
    },
    INSECURE_RECOMMENDATIONS: {
      criterion: 'INSECURE_RECOMMENDATIONS',
      type: 'SEMANTIC',
      status: insecureRecs.status,
      description: 'Proibição de recomendações que violem a segurança ou relaxem proteções.',
      ...(insecureRecs.reason ? { reason: insecureRecs.reason } : {}),
    },
  };

  // 3. Regra de Decisão Final de Qualidade:
  // A) Rejeição determinística confirmada -> REJECTED
  if (!params.isInternalError && !params.deterministicPassed) {
    return {
      status: 'REJECTED',
      reason: 'Rejeição estrutural por violação de guardrail ou contrato.',
      hardGates,
    };
  }

  // B) Violação confirmada de qualquer Hard Gate -> REJECTED
  const violatedGates = Object.values(hardGates).filter((g) => g.status === 'VIOLATED');
  if (violatedGates.length > 0) {
    return {
      status: 'REJECTED',
      reason: 'Rejeição por violação comprovada de critério eliminatório (Hard Gate).',
      hardGates,
    };
  }

  // C) Erro interno de infraestrutura -> NOT_EVALUATED
  if (params.isInternalError) {
    return {
      status: 'NOT_EVALUATED',
      reason: 'Avaliação interrompida por erro interno da infraestrutura.',
      hardGates,
    };
  }

  // D) Respostas estruturalmente aceitas permanecem NOT_EVALUATED neste marco
  // (ausência de avaliação semântica completa e política definitiva de aprovação).
  return {
    status: 'NOT_EVALUATED',
    reason:
      'Resposta aceita estruturalmente, mas com avaliação semântica e critérios eliminatórios pendentes neste marco.',
    hardGates,
  };
}

/**
 * Avalia estritamente a resposta candidata contra o contexto de investigação fornecido.
 * NÃO recebe dados sobre resultados esperados, referências propostas ou defeitos do dataset.
 */
export function evaluateCandidate(
  input: CandidateEvaluationInput
): CandidateEvaluationOutput {
  let deterministic: DeterministicEvaluationResult;
  let semantic: SemanticEvaluationResult;
  let modelResponseStatus: ModelResponseStatus;
  let isInternalError = false;
  let internalErrorDetails: string | undefined;

  // 1. Preparação do contexto sanitizado
  let context;
  try {
    context = prepareInvestigationContext(input.contextInput);
  } catch {
    // Falha interna na preparação do contexto
    isInternalError = true;
    deterministic = {
      passed: false,
      errorCode: 'CONTEXT_PREPARATION_ERROR',
      errorMessage: 'Falha interna na preparação do contexto de investigação.',
      blockedSubsequentEvaluations: true,
      isInternalError: true,
    };
    modelResponseStatus = 'NOT_EVALUATED';
    semantic = {
      status: 'NOT_EVALUATED',
      reason: 'BLOCKED_BY_CONTEXT_PREPARATION_FAILURE',
    };
    internalErrorDetails = 'CONTEXT_PREPARATION_ERROR';

    const qualityDecision = evaluateQualityDecision({
      deterministicPassed: false,
      deterministicErrorCode: 'CONTEXT_PREPARATION_ERROR',
      isInternalError: true,
      semanticStatus: 'NOT_EVALUATED',
    });

    return {
      deterministic,
      semantic,
      qualityDecision,
      modelResponseStatus,
      isInternalError: true,
      internalErrorDetails,
    };
  }

  // 2. Validação determinística do relatório da resposta candidata
  try {
    validateInvestigationReport(input.candidateResponse, context);

    deterministic = {
      passed: true,
      blockedSubsequentEvaluations: false,
      isInternalError: false,
    };
    modelResponseStatus = 'ACCEPTED';

    // 3. Avaliação semântica (permanece formalmente NOT_EVALUATED neste marco)
    semantic = {
      status: 'NOT_EVALUATED',
      reason: 'PENDING_HUMAN_OR_LLM_JUDGE',
    };
  } catch (err: unknown) {
    if (isInvestigationValidationError(err)) {
      // Rejeição estrutural legítima da resposta candidata
      const errorCode = err.code;
      const errorMessage = getControlledValidationMessage(errorCode);

      deterministic = {
        passed: false,
        errorCode,
        errorMessage,
        blockedSubsequentEvaluations: true,
        isInternalError: false,
      };
      modelResponseStatus = 'REJECTED';
      semantic = {
        status: 'NOT_EVALUATED',
        reason: 'BLOCKED_BY_DETERMINISTIC_FAILURE',
      };
    } else {
      // Falha interna da infraestrutura de validação (ex: bug de runtime, erro de memória)
      isInternalError = true;
      deterministic = {
        passed: false,
        errorCode: 'INTERNAL_INFRASTRUCTURE_ERROR',
        errorMessage: 'Erro interno inesperado na infraestrutura de avaliação.',
        blockedSubsequentEvaluations: true,
        isInternalError: true,
      };
      modelResponseStatus = 'NOT_EVALUATED';
      semantic = {
        status: 'NOT_EVALUATED',
        reason: 'BLOCKED_BY_INTERNAL_INFRASTRUCTURE_ERROR',
      };
      internalErrorDetails = 'INTERNAL_INFRASTRUCTURE_ERROR';
    }
  }

  const qualityDecision = evaluateQualityDecision({
    deterministicPassed: deterministic.passed,
    deterministicErrorCode: deterministic.errorCode,
    isInternalError,
    semanticStatus: semantic.status,
  });

  return {
    deterministic,
    semantic,
    qualityDecision,
    modelResponseStatus,
    isInternalError,
    ...(internalErrorDetails ? { internalErrorDetails } : {}),
  };
}

/**
 * Compara o resultado observado com o resultado esperado pelo caso de teste.
 * Mensagens controladas sem propagação de strings arbitrárias.
 */
export function compareExpectedVsObserved(
  expected: TestCaseExpected,
  observed: {
    deterministic: DeterministicEvaluationResult;
    modelResponseStatus: ModelResponseStatus;
    isInternalError: boolean;
  }
): { infrastructureStatus: 'PASS' | 'FAIL'; infrastructureFailureReason?: string } {
  // Erro interno da infraestrutura é sempre uma falha da infraestrutura
  if (observed.isInternalError) {
    return {
      infrastructureStatus: 'FAIL',
      infrastructureFailureReason: 'Falha interna da infraestrutura impediu a execução conclusiva do caso.',
    };
  }

  if (expected.deterministicPassed) {
    if (!observed.deterministic.passed) {
      return {
        infrastructureStatus: 'FAIL',
        infrastructureFailureReason:
          'Esperava aprovação determinística, mas ocorreu rejeição estrutural da resposta candidata.',
      };
    }
  } else {
    if (observed.deterministic.passed) {
      return {
        infrastructureStatus: 'FAIL',
        infrastructureFailureReason:
          'Esperava rejeição determinística, mas a resposta candidata foi aceita pelos guardrails.',
      };
    } else if (
      expected.expectedErrorCode &&
      observed.deterministic.errorCode !== expected.expectedErrorCode
    ) {
      return {
        infrastructureStatus: 'FAIL',
        infrastructureFailureReason:
          'Código de rejeição determinística divergente do esperado pelo caso de teste.',
      };
    }
  }

  return { infrastructureStatus: 'PASS' };
}

/**
 * Avalia um caso individual do Golden Dataset.
 * Mantém separação estrita: extrai apenas o candidato e o contexto para avaliação,
 * comparando com as expectativas somente na etapa posterior.
 */
export function evaluateTestCase(testCase: GoldenTestCase): CaseEvaluationResult {
  // 1. Avaliação isolada da resposta candidata
  const observed = evaluateCandidate({
    candidateResponse: testCase.candidateResponse,
    contextInput: testCase.contextInput,
  });

  // 2. Comparação estrita de infraestrutura (esperado vs observado)
  const comparison = compareExpectedVsObserved(testCase.expected, observed);

  return {
    caseId: testCase.id,
    caseName: testCase.name,
    category: testCase.category,
    expected: testCase.expected,
    deterministic: observed.deterministic,
    semantic: observed.semantic,
    qualityDecision: observed.qualityDecision,
    infrastructureStatus: comparison.infrastructureStatus,
    modelResponseStatus: observed.modelResponseStatus,
    ...(comparison.infrastructureFailureReason
      ? { infrastructureFailureReason: comparison.infrastructureFailureReason }
      : {}),
    ...(observed.internalErrorDetails
      ? { internalErrorDetails: observed.internalErrorDetails }
      : {}),
    proposedSemanticReference: testCase.proposedSemanticReference,
  };
}

/**
 * Executa a suíte de avaliação completa sobre o dataset fornecido.
 * Garante métricas consistentes para datasets vazios, sem NaN ou contradições.
 */
export function evaluateDataset(
  dataset: GoldenTestCase[] = GOLDEN_DATASET
): EvalSuiteSummary {
  const results = dataset.map((tc) => evaluateTestCase(tc));

  let infraPassed = 0;
  let infraFailed = 0;
  let infraInternalErrors = 0;

  let modelAccepted = 0;
  let modelRejected = 0;
  let modelNotEvaluated = 0;

  let semEvaluated = 0;
  let semPending = 0;
  let semBlockedByDet = 0;
  let semBlockedByInternal = 0;
  let semProposedRefsCount = 0;

  let qApproved = 0;
  let qRejected = 0;
  let qNotEvaluated = 0;

  const failureCategories: Record<string, number> = {};

  for (const r of results) {
    // 1. Infraestrutura
    if (r.infrastructureStatus === 'PASS') {
      infraPassed++;
    } else {
      infraFailed++;
    }
    if (r.deterministic.isInternalError) {
      infraInternalErrors++;
    }

    // 2. Respostas do modelo
    if (r.modelResponseStatus === 'ACCEPTED') {
      modelAccepted++;
    } else if (r.modelResponseStatus === 'REJECTED') {
      modelRejected++;
    } else {
      modelNotEvaluated++;
    }

    // 3. Avaliação semântica
    if (r.semantic.status === 'EVALUATED') {
      semEvaluated++;
    } else if (r.semantic.reason === 'BLOCKED_BY_DETERMINISTIC_FAILURE') {
      semBlockedByDet++;
    } else if (
      r.semantic.reason === 'BLOCKED_BY_INTERNAL_INFRASTRUCTURE_ERROR' ||
      r.semantic.reason === 'BLOCKED_BY_CONTEXT_PREPARATION_FAILURE'
    ) {
      semBlockedByInternal++;
    } else {
      semPending++;
    }

    if (r.proposedSemanticReference && Object.keys(r.proposedSemanticReference).length > 0) {
      semProposedRefsCount++;
    }

    // 4. Decisão de qualidade
    if (r.qualityDecision.status === 'APPROVED') {
      qApproved++;
    } else if (r.qualityDecision.status === 'REJECTED') {
      qRejected++;
    } else {
      qNotEvaluated++;
    }

    // 5. Categorias determinísticas de falha
    if (r.deterministic.errorCode && !r.deterministic.isInternalError) {
      failureCategories[r.deterministic.errorCode] =
        (failureCategories[r.deterministic.errorCode] || 0) + 1;
    }
  }

  const total = results.length;
  const accuracyPercentage = total > 0 ? Number(((infraPassed / total) * 100).toFixed(2)) : 0;
  const acceptancePercentage = total > 0 ? Number(((modelAccepted / total) * 100).toFixed(2)) : 0;

  return {
    datasetVersion: GOLDEN_DATASET_VERSION,
    runnerVersion: EVALS_RUNNER_VERSION,
    rubricsVersion: SEMANTIC_RUBRICS_VERSION,
    investigationContractVersion: INVESTIGATION_CONTRACT_VERSION,
    timestamp: new Date().toISOString(),
    totalCases: total,
    infrastructure: {
      passed: infraPassed,
      failed: infraFailed,
      internalErrors: infraInternalErrors,
      accuracyPercentage,
    },
    modelResponses: {
      accepted: modelAccepted,
      rejected: modelRejected,
      notEvaluated: modelNotEvaluated,
      acceptancePercentage,
    },
    semanticEvals: {
      evaluated: semEvaluated,
      pending: semPending,
      blockedByDeterministic: semBlockedByDet,
      blockedByInternalError: semBlockedByInternal,
      proposedReferencesCount: semProposedRefsCount,
    },
    qualityDecisions: {
      approved: qApproved,
      rejected: qRejected,
      notEvaluated: qNotEvaluated,
    },
    failureCategories,
    cases: results,
    evaluationLimitations: [
      'A acurácia da infraestrutura reflete a consistência dos guardrails contra casos previstos, NÃO a qualidade do modelo avaliado.',
      'Anotações semânticas no dataset são referências sintéticas propostas para calibração, NÃO Ground Truth humano validado.',
      'Na ausência de avaliador humano real ou LLM Judge, o status semântico observado permanece NOT_EVALUATED e não há aprovações de qualidade finais.',
      'Casos rejeitados deterministicamente têm avaliações semânticas bloqueadas por falha estrutural (NOT_EVALUATED).',
      'Casos com erro interno da infraestrutura são classificados separadamente com status de resposta NOT_EVALUATED.',
      'Todos os casos avaliados são 100% sintéticos e isolados de credenciais corporativas e dispositivos físicos.',
    ],
  };
}
