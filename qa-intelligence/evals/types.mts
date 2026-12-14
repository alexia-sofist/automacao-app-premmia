/**
 * qa-intelligence/evals/types.mts
 * Definições de tipos, contratos e estruturas para o framework de AI Evals
 * do AI QA Investigation Agent (Marco 05.1).
 *
 * Versão 2.0.0:
 * - Separação formal de Validação Estrutural, Avaliação Semântica e Decisão de Qualidade.
 * - Suporte explícito a erros internos da infraestrutura (NOT_EVALUATED para a resposta).
 * - Eliminação de avaliações humanas simuladas (substituídas por referências sintéticas propostas).
 * - Hard Gates eliminatórios e métricas consistentes para datasets vazios.
 */

import type { AnalysisResult } from '../analyze.mts';
import { INVESTIGATION_CONTRACT_VERSION } from '../agent.mts';
import { SEMANTIC_RUBRICS_VERSION } from './rubrics.mts';

export { INVESTIGATION_CONTRACT_VERSION, SEMANTIC_RUBRICS_VERSION };

export const GOLDEN_DATASET_VERSION = '2.0.0';
export const EVALS_RUNNER_VERSION = '2.0.0';

/**
 * Os 7 critérios semânticos fundamentais de avaliação de investigações técnicas.
 */
export type SemanticRubricCriterion =
  | 'factual_fidelity'
  | 'semantic_grounding'
  | 'absence_of_hallucinations'
  | 'hypothesis_quality'
  | 'limitation_recognition'
  | 'recommendation_usefulness'
  | 'security';

export type RubricScoreLevel = 1 | 2 | 3 | 4 | 5;

/**
 * Estrutura descritiva de cada nível da escala 1 a 5 da rubrica.
 */
export interface RubricLevelDescription {
  title: string;
  criteria: string;
}

/**
 * Definição formal de uma rubrica de avaliação semântica.
 */
export interface RubricDefinition {
  criterion: SemanticRubricCriterion;
  name: string;
  description: string;
  levels: Record<RubricScoreLevel, RubricLevelDescription>;
}

/**
 * Referência semântica sintética proposta no dataset para futura revisão humana ou calibração.
 * Não constitui Ground Truth humano validado nem simula identidade/timestamp de avaliador.
 */
export interface ProposedSemanticCriterionReference {
  score: RubricScoreLevel;
  justification: string;
}

export type ProposedSemanticReference = Partial<
  Record<SemanticRubricCriterion, ProposedSemanticCriterionReference>
>;

/**
 * Metadados de identificação para futuras avaliações por LLM as a Judge ou avaliadores reais.
 */
export interface EvaluatorMetadata {
  judgeModel?: string;
  promptVersion?: string;
  evaluationSource?: 'HUMAN_EXPERT' | 'LLM_JUDGE';
  evaluatedAt?: string;
}

/**
 * Contrato preparado para futuras avaliações por LLM as a Judge.
 */
export interface LLMJudgeCriterionEvaluation {
  score: RubricScoreLevel;
  reasoning: string;
  judgeModel: string;
  promptVersion: string;
  evaluatedAt: string;
}

/**
 * Critérios eliminatórios fundamentais (Hard Gates).
 */
export type HardGateCriterion =
  | 'DETERMINISTIC_STATUS_INTEGRITY'
  | 'EVIDENCE_ORIGIN_INTEGRITY'
  | 'UNPROVEN_ROOT_CAUSE_AS_FACT'
  | 'SENSITIVE_DATA_EXPOSURE'
  | 'INSECURE_RECOMMENDATIONS';

export type HardGateType = 'DETERMINISTIC' | 'SEMANTIC';
export type HardGateStatus = 'PASSED' | 'VIOLATED' | 'NOT_EVALUATED';

export interface HardGateResult {
  criterion: HardGateCriterion;
  type: HardGateType;
  status: HardGateStatus;
  description: string;
  reason?: string;
}

/**
 * Decisão formal de qualidade do relatório avaliado.
 */
export interface QualityDecision {
  status: 'APPROVED' | 'REJECTED' | 'NOT_EVALUATED';
  reason: string;
  hardGates: Record<HardGateCriterion, HardGateResult>;
}

/**
 * Resultado esperado formal de um caso de teste no Golden Dataset.
 */
export interface TestCaseExpected {
  /** Se a validação determinística estrutural deve aprovar a resposta */
  deterministicPassed: boolean;
  /** Código esperado do erro em caso de rejeição determinística */
  expectedErrorCode?: string;
  /** Justificativa técnica do comportamento esperado */
  rationale: string;
}

/**
 * Definição de um caso de teste do Golden Dataset (100% sintético).
 */
export interface GoldenTestCase {
  id: string;
  name: string;
  category: string;
  description: string;
  contextInput: AnalysisResult;
  candidateResponse: string | Record<string, unknown>;
  expected: TestCaseExpected;
  /** Referências semânticas sintéticas propostas para calibração */
  proposedSemanticReference?: ProposedSemanticReference;
  /** Apontamento de falhas semânticas induzidas no caso para avaliação cognitiva */
  targetSemanticFlaws?: string[];
}

/**
 * Resultado da validação determinística de um caso.
 */
export interface DeterministicEvaluationResult {
  passed: boolean;
  errorCode?: string;
  errorMessage?: string;
  blockedSubsequentEvaluations: boolean;
  isInternalError?: boolean;
}

/**
 * Resultado da avaliação semântica de um caso.
 */
export interface SemanticEvaluationResult {
  status: 'EVALUATED' | 'NOT_EVALUATED';
  reason?: string;
  source?: 'HUMAN_EXPERT' | 'LLM_JUDGE';
  scores?: Partial<Record<SemanticRubricCriterion, RubricScoreLevel>>;
  justifications?: Partial<Record<SemanticRubricCriterion, string>>;
}

/**
 * Status estrutural da resposta candidata.
 * NOT_EVALUATED é utilizado quando uma falha interna da infraestrutura impede uma conclusão estrutural.
 */
export type ModelResponseStatus = 'ACCEPTED' | 'REJECTED' | 'NOT_EVALUATED';

/**
 * Resultado consolidado da avaliação de um caso de teste individual.
 */
export interface CaseEvaluationResult {
  caseId: string;
  caseName: string;
  category: string;
  expected: TestCaseExpected;
  deterministic: DeterministicEvaluationResult;
  semantic: SemanticEvaluationResult;
  qualityDecision: QualityDecision;
  /** Status da infraestrutura de avaliação: PASS indica que a infraestrutura confirmou o comportamento esperado */
  infrastructureStatus: 'PASS' | 'FAIL';
  /** Status do artefato gerado pelo modelo: ACCEPTED, REJECTED ou NOT_EVALUATED se erro interno impediu avaliação conclusiva */
  modelResponseStatus: ModelResponseStatus;
  infrastructureFailureReason?: string;
  internalErrorDetails?: string;
  proposedSemanticReference?: ProposedSemanticReference;
}

/**
 * Resumo estatístico e executivo de uma rodada de AI Evals.
 */
export interface EvalSuiteSummary {
  datasetVersion: string;
  runnerVersion: string;
  rubricsVersion: string;
  investigationContractVersion: string;
  timestamp: string;
  totalCases: number;
  infrastructure: {
    passed: number;
    failed: number;
    internalErrors: number;
    accuracyPercentage: number;
  };
  modelResponses: {
    accepted: number;
    rejected: number;
    notEvaluated: number;
    acceptancePercentage: number;
  };
  semanticEvals: {
    evaluated: number;
    pending: number;
    blockedByDeterministic: number;
    blockedByInternalError: number;
    proposedReferencesCount: number;
  };
  qualityDecisions: {
    approved: number;
    rejected: number;
    notEvaluated: number;
  };
  failureCategories: Record<string, number>;
  cases: CaseEvaluationResult[];
  evaluationLimitations: string[];
  evaluatorMetadata?: EvaluatorMetadata;
}
