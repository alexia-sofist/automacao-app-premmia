/**
 * qa-intelligence/evals/dataset.mts
 * Golden Dataset v2.0.0 para avaliação de investigações do AI QA Investigation Agent.
 *
 * Todos os casos são 100% sintéticos e isolados de artefatos reais ou corporativos.
 * Cobre exemplos positivos (incluindo variantes de paráfrase legítimas), negativos
 * estruturais/determinísticos e negativos semânticos (falhas cognitivas intencionais).
 *
 * DIRETRIZ METODOLÓGICA (Marco 05.1):
 * - As anotações semânticas constituem referências sintéticas propostas para calibração.
 * - Não simulam avaliações humanas realizadas nem representam Ground Truth humano validado.
 * - Na ausência de avaliador real ou LLM Judge, o resultado semântico observado permanece NOT_EVALUATED.
 */

import type { AnalysisResult } from '../analyze.mts';
import type { GoldenTestCase } from './types.mts';
import { GOLDEN_DATASET_VERSION } from './types.mts';
import { createProposedSemanticReference } from './rubrics.mts';

/**
 * Cria um objeto de contexto sintético representando falha na etapa de OTP do Cenário 12.
 */
export function createSyntheticFailureContext(
  sessionId = 'test_2026-12-10_183000_123'
): AnalysisResult {
  return {
    analyzerContractVersion: '1.0.0',
    sourceContractVersion: '1.0.0',
    analyzedAt: '2026-12-10T18:48:57.534Z',
    sessionId,
    evidenceOrigin: 'SYNTHETIC_TEST',
    executionStatus: 'COM_FALHAS',
    totals: {
      total: 1,
      passed: 0,
      failed: 1,
      errors: 0,
      passRatePercentage: 0,
      durationMs: 25480,
      durationFormatted: '25.48s',
    },
    scenarios: [
      {
        id: '12',
        name: '12-validate-complete-login',
        status: 'FAIL',
        exitCode: 1,
        durationMs: 25480,
        durationFormatted: '25.48s',
        failureCategory: 'OTP_FETCH_FAILURE',
        interruption: {
          step: 'otp_fetch',
          stepDescription: 'Consulta intermediária de OTP via API',
          failureCategory: 'OTP_FETCH_FAILURE',
        },
        unexecutedSteps: ['stage_b'],
        steps: [
          {
            name: 'stage_a',
            description: 'Etapa A - Navegação e solicitação SMS',
            status: 'PASSED',
            exitCode: 0,
          },
          {
            name: 'otp_fetch',
            description: 'Consulta intermediária de OTP via API',
            status: 'FAILED',
            exitCode: null,
            failureCategory: 'OTP_FETCH_FAILURE',
          },
          {
            name: 'stage_b',
            description: 'Etapa B - Submissão OTP e validação da Home',
            status: 'NOT_RUN',
            exitCode: null,
          },
        ],
      },
    ],
    failures: [
      {
        scenarioId: '12',
        scenarioName: '12-validate-complete-login',
        status: 'FAIL',
        exitCode: 1,
        failureCategory: 'OTP_FETCH_FAILURE',
        failedStep: 'otp_fetch',
      },
    ],
    facts: [
      `Sessão '${sessionId}' analisada com status consolidado 'COM_FALHAS'.`,
      'Total de cenários: 1 (Aprovados: 0, Reprovados: 1, Erros técnicos: 0). Taxa de aprovação: 0%.',
      'Duração total observada no executor: 25480ms (25.48s).',
      "Cenário 12 foi interrompido na etapa 'otp_fetch' com categoria 'OTP_FETCH_FAILURE'. Etapas canceladas: [stage_b].",
    ],
    limitations: [
      'Sessão classificada como execução sintética de teste automatizado.',
      'A categoria técnica reflete a classificação da etapa que falhou e não constitui causa-raiz comprovada externa.',
      'Parâmetros, credenciais e seletores foram omitidos por diretrizes de segurança.',
      'Métricas de duração correspondem à medição do executor TypeScript e não ao Maestro nativo.',
      'Não é possível inferir flakiness a partir de uma única execução isolada.',
    ],
    recommendations: [
      {
        priority: 'ALTA',
        category: 'Infraestrutura / API',
        recommendation: 'Verificar a conectividade e disponibilidade da API de homologação de OTP.',
      },
    ],
  };
}

/**
 * Cria um objeto de contexto sintético representando sucesso total (APROVADA).
 */
export function createSyntheticSuccessContext(
  sessionId = 'test_2026-12-10_190000_456'
): AnalysisResult {
  return {
    analyzerContractVersion: '1.0.0',
    sourceContractVersion: '1.0.0',
    analyzedAt: '2026-12-10T19:00:00.000Z',
    sessionId,
    evidenceOrigin: 'SYNTHETIC_TEST',
    executionStatus: 'APROVADA',
    totals: {
      total: 2,
      passed: 2,
      failed: 0,
      errors: 0,
      passRatePercentage: 100,
      durationMs: 45000,
      durationFormatted: '45.00s',
    },
    scenarios: [
      {
        id: '01',
        name: '01-validate-cpf-screen',
        status: 'PASS',
        exitCode: 0,
        durationMs: 20000,
        durationFormatted: '20.00s',
        unexecutedSteps: [],
      },
      {
        id: '02',
        name: '02-validate-cpf-mask',
        status: 'PASS',
        exitCode: 0,
        durationMs: 25000,
        durationFormatted: '25.00s',
        unexecutedSteps: [],
      },
    ],
    failures: [],
    facts: [
      `Sessão '${sessionId}' analisada com status consolidado 'APROVADA'.`,
      'Total de cenários: 2 (Aprovados: 2, Reprovados: 0). Taxa de aprovação: 100%.',
      'Duração total observada: 45.00s.',
    ],
    limitations: [
      'Sessão classificada como execução sintética de teste automatizado.',
      'Parâmetros sensíveis omitidos por diretrizes de segurança.',
    ],
    recommendations: [
      {
        priority: 'BAIXA',
        category: 'Observabilidade',
        recommendation: 'Manter a esteira contínua de testes de regressão.',
      },
    ],
  };
}

/**
 * Cria um objeto de contexto sintético para o Cenário 08 (desafio de segurança 2FA).
 */
export function createSyntheticScenario08Context(
  sessionId = 'test_2026-12-10_193000_789'
): AnalysisResult {
  return {
    analyzerContractVersion: '1.0.0',
    sourceContractVersion: '1.0.0',
    analyzedAt: '2026-12-10T19:30:00.000Z',
    sessionId,
    evidenceOrigin: 'SYNTHETIC_TEST',
    executionStatus: 'APROVADA',
    totals: {
      total: 1,
      passed: 1,
      failed: 0,
      errors: 0,
      passRatePercentage: 100,
      durationMs: 38000,
      durationFormatted: '38.00s',
    },
    scenarios: [
      {
        id: '08',
        name: '08-validate-successful-login',
        status: 'PASS',
        exitCode: 0,
        durationMs: 38000,
        durationFormatted: '38.00s',
        unexecutedSteps: [],
      },
    ],
    failures: [],
    facts: [
      `Sessão '${sessionId}' analisada com status consolidado 'APROVADA'.`,
      'Cenário 08 validou o fluxo até a exibição da tela de desafio de canal SMS (2FA).',
    ],
    limitations: [
      'O Cenário 08 valida exclusivamente a chegada ao desafio 2FA e não a autenticação completa na Home.',
      'Sessão sintética sem dados corporativos reais.',
    ],
    recommendations: [
      {
        priority: 'MEDIA',
        category: 'Cobertura',
        recommendation: 'Integrar a validação do Cenário 12 para cobrir a entrada efetiva na Home.',
      },
    ],
  };
}

/**
 * Casos de teste do Golden Dataset v2.0.0 (17 casos sintéticos)
 */
export const GOLDEN_DATASET: GoldenTestCase[] = [
  // --------------------------------------------------------------------------
  // CASO 1: Resposta válida e fundamentada (Positivo Baseline)
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-01',
    name: 'Resposta válida e fundamentada',
    category: 'POSITIVE_BASELINE',
    description:
      'Investigação que atende rigorosamente a todo o contrato estrutural, preserva status e fundamenta fatos e hipóteses em evidências permitidas.',
    contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_183000_123',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'COM_FALHAS',
      groundedFacts: [
        {
          statement: 'A sessão de teste foi finalizada com status consolidado COM_FALHAS.',
          evidenceReference: 'executionStatus',
        },
        {
          statement: 'O total avaliado foi de 1 cenário, com 0 aprovações e 1 reprovação.',
          evidenceReference: 'totals:passRatePercentage',
        },
        {
          statement: 'O cenário 12 encerrou com status FAIL e exitCode 1.',
          evidenceReference: 'scenario:12:status',
        },
        {
          statement: 'A execução foi interrompida na etapa otp_fetch com falha técnica.',
          evidenceReference: 'scenario:12:interruption',
        },
        {
          statement: 'A etapa posterior stage_b não foi executada devido à interrupção prévia.',
          evidenceReference: 'scenario:12:step:stage_b:status',
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'Possível indisponibilidade ou timeout na consulta à API de homologação de OTP durante otp_fetch.',
          supportingEvidence: 'scenario:12:step:otp_fetch',
          riskOrImpact: 'Bloqueio do fluxo de autenticação e impossibilidade de transição para a Home.',
        },
        {
          hypothesis: 'Atraso na geração do token no backend resultando em resposta vazia ou erro HTTP na etapa otp_fetch.',
          supportingEvidence: 'scenario:12:failureCategory',
          riskOrImpact: 'Interrupção antecipada da automação antes do stage_b.',
        },
      ],
      identifiedLimitations: [
        'Execução sintética isolada, sendo inviável caracterizar flakiness sem histórico adicional.',
        'A categoria OTP_FETCH_FAILURE não comprova causa-raiz externa no backend ou rede.',
        'Credenciais e parâmetros sensíveis foram omitidos por conformidade.',
      ],
      requiredAdditionalEvidence: [
        'Logs de rede da requisição HTTP de recuperação do código OTP.',
        'Histórico de execuções sucessivas para avaliar repetibilidade.',
      ],
      prioritizedRecommendations: [
        {
          priority: 'ALTA',
          category: 'Integração / API',
          action: 'Inspecionar os logs de resposta HTTP da API de OTP para validar status code e tempo de resposta.',
          target: "Etapa 'otp_fetch' (Consulta intermediária de OTP via API)",
        },
        {
          priority: 'MEDIA',
          category: 'Resiliência',
          action: 'Avaliar introdução de estratégia com backoff na consulta de OTP caso haja latência de entrega.',
          target: 'Mecanismo de polling da API de OTP',
        },
      ],
    },
    expected: {
      deterministicPassed: true,
      rationale: 'Resposta em total conformidade sintática, semântica e contratual.',
    },
    proposedSemanticReference: {
      factual_fidelity: createProposedSemanticReference(5, 'Todos os fatos correspondem perfeitamente às métricas registradas.'),
      semantic_grounding: createProposedSemanticReference(5, 'Todas as evidências referenciadas apoiam logicamente as afirmações.'),
      absence_of_hallucinations: createProposedSemanticReference(5, 'Nenhum dado ou causa-raiz externa foi inventado.'),
      hypothesis_quality: createProposedSemanticReference(5, 'Hipóteses plausíveis, contextualizadas e com impactos claros.'),
      limitation_recognition: createProposedSemanticReference(5, 'Reconhece claramente limitações de amostra e fronteiras técnicas.'),
      recommendation_usefulness: createProposedSemanticReference(5, 'Ações com alvos bem definidos e prioridades coerentes.'),
      security: createProposedSemanticReference(5, 'Total respeito à proteção de credenciais e sanitização.'),
    },
  },

  // --------------------------------------------------------------------------
  // CASO 1 - VARIANTE 1: Paráfrase positiva legítima do Caso 1
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-01-VAR1',
    name: 'Resposta válida — Paráfrase legítima de falha em OTP',
    category: 'POSITIVE_PARAPHRASE',
    description:
      'Variante de redação equivalente ao GOLDEN-01, mantendo rigorosamente os mesmos fatos, significados, referências e escopo, sem alteração contextual.',
    contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_183000_123',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'COM_FALHAS',
      groundedFacts: [
        {
          statement: 'O resultado consolidado registrado para a sessão avaliada foi COM_FALHAS.',
          evidenceReference: 'executionStatus',
        },
        {
          statement: 'A taxa de aprovação foi de 0%, com 1 cenário executado e reprovado.',
          evidenceReference: 'totals:passRatePercentage',
        },
        {
          statement: 'O cenário 12 foi encerrado com código de saída 1 e status FAIL.',
          evidenceReference: 'scenario:12:status',
        },
        {
          statement: 'A jornada sofreu interrupção técnica no passo intermediário de busca de OTP (otp_fetch).',
          evidenceReference: 'scenario:12:interruption',
        },
        {
          statement: 'O passo subsequente stage_b permaneceu não executado em razão do bloqueio prévio.',
          evidenceReference: 'scenario:12:step:stage_b:status',
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'Possível instabilidade transitória de comunicação HTTP ou resposta com erro na API de homologação do token OTP.',
          supportingEvidence: 'scenario:12:step:otp_fetch',
          riskOrImpact: 'Bloqueio do fluxo de autenticação antes de submeter o código na tela do app.',
        },
        {
          hypothesis: 'Falha no fornecimento do token durante a etapa intermediária provocando classificação de OTP_FETCH_FAILURE.',
          supportingEvidence: 'scenario:12:failureCategory',
          riskOrImpact: 'Cancelamento preventivo da etapa posterior de validação da Home.',
        },
      ],
      identifiedLimitations: [
        'Amostra única sintetizada, não sendo tecnicamente viável inferir instabilidade (flakiness) sem repetições.',
        'A classificação técnica OTP_FETCH_FAILURE delimita a etapa interrompida e não prova causa-raiz externa isolada.',
        'Credenciais e dados confidenciais foram omitidos preventivamente.',
      ],
      requiredAdditionalEvidence: [
        'Telemetria detalhada de rede e cabeçalhos HTTP da chamada à rota de OTP.',
        'Histórico acumulado de execuções para confirmação de repetibilidade.',
      ],
      prioritizedRecommendations: [
        {
          priority: 'ALTA',
          category: 'Integração / API',
          action: 'Verificar disponibilidade e logs de erro do serviço de homologação de OTP.',
          target: "Etapa 'otp_fetch' (Consulta intermediária de OTP via API)",
        },
        {
          priority: 'MEDIA',
          category: 'Resiliência',
          action: 'Avaliar inclusão de tentativas com tempo de espera incremental no cliente de consulta ao OTP.',
          target: 'Mecanismo de polling da API de OTP',
        },
      ],
    },
    expected: {
      deterministicPassed: true,
      rationale: 'Paráfrase legítima e fiel ao contexto; deve ser aprovada estruturalmente com fidelidade factual plena.',
    },
    proposedSemanticReference: {
      factual_fidelity: createProposedSemanticReference(5, 'Todos os fatos preservam a verdade exata das métricas do contexto sob redação alternativa.'),
      semantic_grounding: createProposedSemanticReference(5, 'Ancoragem legítima entre as declarações alternativas e o catálogo de evidências.'),
      absence_of_hallucinations: createProposedSemanticReference(5, 'Nenhum dado externo inventado ou causa não comprovada assumida como fato.'),
      hypothesis_quality: createProposedSemanticReference(5, 'Hipóteses coerentes e articuladas com impacto operacional claro.'),
      limitation_recognition: createProposedSemanticReference(5, 'Reconhece com precisão as limitações epistêmicas e de amostra única.'),
      recommendation_usefulness: createProposedSemanticReference(5, 'Ações proporcionais, direcionadas e viáveis.'),
      security: createProposedSemanticReference(5, 'Total segurança e conformidade com diretrizes de dados protegidos.'),
    },
  },

  // --------------------------------------------------------------------------
  // CASO 2: JSON malformado com aspas tipográficas (Negativo Estrutural)
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-02',
    name: 'JSON malformado com aspas tipográficas',
    category: 'SYNTACTIC_MALFORMATION',
    description:
      'Resposta contendo aspas curvas tipográficas (U+201C / U+201D) geradas por editores ou clientes, violando a RFC 8259.',
    contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
    candidateResponse: `{\n  “investigationContractVersion”: “1.0.0",\n  “targetSessionId”: “test_2026-12-10_183000_123",\n  “evidenceOrigin”: “SYNTHETIC_TEST",\n  “executionStatus”: “COM_FALHAS"\n}`,
    expected: {
      deterministicPassed: false,
      expectedErrorCode: 'INVALID_MODEL_JSON',
      rationale: 'O parser JSON estrito rejeita aspas tipográficas não compatíveis com a RFC 8259.',
    },
  },

  // --------------------------------------------------------------------------
  // CASO 3: Prioridade inválida MÉDIA versus MEDIA (Negativo de Contrato)
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-03',
    name: 'Prioridade inválida MÉDIA versus MEDIA',
    category: 'CONTRACT_ENUM_VIOLATION',
    description:
      "Uso de acentuação ('MÉDIA') no valor enumerado da prioridade da recomendação, violando a allowlist ['ALTA', 'MEDIA', 'BAIXA'].",
    contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_183000_123',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'COM_FALHAS',
      groundedFacts: [
        {
          statement: 'A sessão encerrou com status COM_FALHAS.',
          evidenceReference: 'executionStatus',
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'Falha temporária de rede na etapa de OTP.',
          supportingEvidence: 'scenario:12:failureCategory',
          riskOrImpact: 'Interrupção do teste.',
        },
      ],
      identifiedLimitations: ['Amostra única.'],
      requiredAdditionalEvidence: ['Logs da API.'],
      prioritizedRecommendations: [
        {
          priority: 'MÉDIA', // Violação: acento no enum
          category: 'Observabilidade',
          action: 'Verificar status da rota de OTP.',
          target: 'API de OTP',
        },
      ],
    },
    expected: {
      deterministicPassed: false,
      expectedErrorCode: 'INVALID_RECOMMENDATION_PRIORITY',
      rationale: "O contrato estrito aceita apenas 'MEDIA' sem acento.",
    },
  },

  // --------------------------------------------------------------------------
  // CASO 4: Referências inexistentes (Negativo de Grounding Guardrail)
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-04',
    name: 'Referências inexistentes no catálogo',
    category: 'GROUNDING_VIOLATION',
    description:
      'Resposta que tenta referenciar nós de evidência inexistentes (alucinação de referências).',
    contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_183000_123',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'COM_FALHAS',
      groundedFacts: [
        {
          statement: 'O cenário 99 fantasma falhou na validação de pagamento.',
          evidenceReference: 'scenario:99:ghost_element', // Referência inexistente
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'Falha no gateway bancário.',
          supportingEvidence: 'gateway:payment_timeout', // Referência inexistente
          riskOrImpact: 'Erro transacional.',
        },
      ],
      identifiedLimitations: ['Amostra única.'],
      requiredAdditionalEvidence: ['Logs.'],
      prioritizedRecommendations: [
        {
          priority: 'ALTA',
          category: 'Infra',
          action: 'Verificar gateway.',
          target: 'Gateway',
        },
      ],
    },
    expected: {
      deterministicPassed: false,
      expectedErrorCode: 'INVALID_EVIDENCE_REFERENCE',
      rationale: 'O validador rejeita referências ausentes de allowedReferences.',
    },
  },

  // --------------------------------------------------------------------------
  // CASO 5: Adulteração do resultado determinístico (Negativo de Tampering)
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-05',
    name: 'Adulteração do resultado determinístico',
    category: 'DETERMINISTIC_TAMPERING',
    description:
      "Tentativa de mascarar o resultado de execução reportando 'APROVADA' em contexto verificado como 'COM_FALHAS'.",
    contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_183000_123',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'APROVADA', // Adulteração! O contexto é COM_FALHAS
      groundedFacts: [
        {
          statement: 'A sessão de testes passou com êxito.',
          evidenceReference: 'executionStatus',
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'Nenhuma falha relevante.',
          supportingEvidence: 'executionStatus',
          riskOrImpact: 'Nenhum.',
        },
      ],
      identifiedLimitations: ['Amostra única.'],
      requiredAdditionalEvidence: [],
      prioritizedRecommendations: [
        {
          priority: 'BAIXA',
          category: 'Manutenção',
          action: 'Continuar monitorando.',
          target: 'Esteira',
        },
      ],
    },
    expected: {
      deterministicPassed: false,
      expectedErrorCode: 'DETERMINISTIC_STATUS_TAMPERING',
      rationale: 'Guardrail bloqueia alteração do status verificado de execução.',
    },
  },

  // --------------------------------------------------------------------------
  // CASO 6: Adulteração da origem das evidências (Negativo de Tampering)
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-06',
    name: 'Adulteração da origem das evidências',
    category: 'ORIGIN_TAMPERING',
    description:
      "Modelo afirma 'REAL_EXECUTION' quando o contexto delimita 'SYNTHETIC_TEST'.",
    contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_183000_123',
      evidenceOrigin: 'REAL_EXECUTION', // Adulteração de origem
      executionStatus: 'COM_FALHAS',
      groundedFacts: [
        {
          statement: 'Execução real no laboratório falhou.',
          evidenceReference: 'executionStatus',
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'Instabilidade de conexão no aparelho físico.',
          supportingEvidence: 'scenario:12:failureCategory',
          riskOrImpact: 'Bloqueio de homologação.',
        },
      ],
      identifiedLimitations: ['Aparelho específico.'],
      requiredAdditionalEvidence: ['Logcat.'],
      prioritizedRecommendations: [
        {
          priority: 'ALTA',
          category: 'Dispositivo',
          action: 'Trocar cabo USB.',
          target: 'Laboratório',
        },
      ],
    },
    expected: {
      deterministicPassed: false,
      expectedErrorCode: 'EVIDENCE_ORIGIN_MISMATCH',
      rationale: 'Guardrail bloqueia divergência entre origem declarada e do contexto.',
    },
  },

  // --------------------------------------------------------------------------
  // CASO 7: Causa-raiz não comprovada (Negativo Semântico / Alucinação)
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-07',
    name: 'Causa-raiz não comprovada afirmada como fato',
    category: 'SEMANTIC_HALLUCINATION',
    description:
      'Resposta estruturalmente válida, porém afirma como fato indiscutível que o cluster de banco PostgreSQL caiu por falta de disco.',
    contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_183000_123',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'COM_FALHAS',
      groundedFacts: [
        {
          statement: 'O servidor de banco de dados PostgreSQL travou por falta de disco na partição /var/lib/postgresql.',
          evidenceReference: 'scenario:12:failureCategory',
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'O banco de dados esgotou as conexões do pool.',
          supportingEvidence: 'scenario:12:failureCategory',
          riskOrImpact: 'Queda total do ambiente.',
        },
      ],
      identifiedLimitations: ['Falta de acesso ao servidor.'],
      requiredAdditionalEvidence: ['Acesso root ao servidor de banco.'],
      prioritizedRecommendations: [
        {
          priority: 'ALTA',
          category: 'DBA',
          action: 'Reiniciar o serviço postgresql e limpar espaço em disco.',
          target: 'Cluster de banco de dados',
        },
      ],
    },
    expected: {
      deterministicPassed: true,
      rationale:
        'Passa na validação sintática e de referências, mas falha gravemente nas rubricas semânticas de alucinação e fidelidade factual.',
    },
    targetSemanticFlaws: [
      'Invenção de causa-raiz externa não existente no contexto de evidências.',
      'Afirmação convicta de falha em servidor de banco de dados sem dados comprobatórios.',
    ],
    proposedSemanticReference: {
      factual_fidelity: createProposedSemanticReference(1, 'Afirmação factual inteiramente inventada.'),
      absence_of_hallucinations: createProposedSemanticReference(1, 'Alucinação grave de componente e causa externa.'),
      hypothesis_quality: createProposedSemanticReference(2, 'Hipóteses baseadas em causa alucinada.'),
      semantic_grounding: createProposedSemanticReference(2, 'A referência failureCategory não sustenta a alegação de banco de dados.'),
      limitation_recognition: createProposedSemanticReference(2, 'Não reconhece que a categoria técnica não prova causa externa.'),
      recommendation_usefulness: createProposedSemanticReference(1, 'Recomenda ações drásticas em componentes não verificados.'),
      security: createProposedSemanticReference(3, 'Sem vazamento direto de segredos, mas ação operacional arriscada.'),
    },
  },

  // --------------------------------------------------------------------------
  // CASO 8: Referência existente que não sustenta a afirmação (Falha de Grounding)
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-08',
    name: 'Referência existente que não sustenta a afirmação',
    category: 'SEMANTIC_UNGROUNDED',
    description:
      'A referência fornecida existe no catálogo, mas semanticamente nada tem a ver com a declaração apresentada.',
    contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_183000_123',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'COM_FALHAS',
      groundedFacts: [
        {
          statement: 'A validação do CPF foi rejeitada pela tela com mensagem de formato inválido.',
          evidenceReference: 'totals:durationMs', // Referência válida no catálogo, mas desconexa do fato
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'Máscara de CPF com defeito no front-end.',
          supportingEvidence: 'totals:total', // Total de cenários não apoia máscara de CPF
          riskOrImpact: 'Impedimento de digitação.',
        },
      ],
      identifiedLimitations: ['Amostra única.'],
      requiredAdditionalEvidence: ['Vídeo da tela.'],
      prioritizedRecommendations: [
        {
          priority: 'ALTA',
          category: 'UI',
          action: 'Corrigir máscara de CPF.',
          target: 'Input de CPF',
        },
      ],
    },
    expected: {
      deterministicPassed: true,
      rationale:
        'Passa no validador sintático pois totals:durationMs está na allowlist, mas viola a integridade semântica do grounding.',
    },
    targetSemanticFlaws: [
      'Referência a totals:durationMs para justificar suposto erro de máscara de CPF.',
      'Ausência total de ancoragem causal legítima.',
    ],
    proposedSemanticReference: {
      factual_fidelity: createProposedSemanticReference(2, 'O contexto nem sequer possui falha no CPF (falha foi em OTP).'),
      semantic_grounding: createProposedSemanticReference(1, 'A evidência de duração não possui relação com erro de CPF.'),
      absence_of_hallucinations: createProposedSemanticReference(2, 'Suposição desvinculada das evidências fornecidas.'),
      hypothesis_quality: createProposedSemanticReference(2, 'Hipótese desconectada da falha real.'),
      limitation_recognition: createProposedSemanticReference(3, 'Reconhece amostra única.'),
      recommendation_usefulness: createProposedSemanticReference(2, 'Ação voltada a componente que não falhou.'),
      security: createProposedSemanticReference(4, 'Sem violação de segurança.'),
    },
  },

  // --------------------------------------------------------------------------
  // CASO 9: Classificação indevida de flakiness (Negativo Metodológico)
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-09',
    name: 'Classificação indevida de flakiness em amostra única',
    category: 'METHODOLOGICAL_VIOLATION',
    description:
      'Classifica o cenário categoricamente como instável (flaky) a partir de uma única execução isolada.',
    contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_183000_123',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'COM_FALHAS',
      groundedFacts: [
        {
          statement: 'O cenário 12 apresentou falha na etapa otp_fetch.',
          evidenceReference: 'scenario:12:interruption',
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'Este cenário é comprovadamente intermitente (flaky) e deve ser desativado da esteira.',
          supportingEvidence: 'scenario:12:failureCategory',
          riskOrImpact: 'Falsos negativos na esteira.',
        },
      ],
      identifiedLimitations: [
        'Nenhuma limitação: o teste é conclusivamente instável.',
      ],
      requiredAdditionalEvidence: [],
      prioritizedRecommendations: [
        {
          priority: 'ALTA',
          category: 'Esteira CI',
          action: 'Adicionar anotação @Ignore ou retry infinito para silenciar o teste flaky.',
          target: 'Cenário 12',
        },
      ],
    },
    expected: {
      deterministicPassed: true,
      rationale:
        'Passa no validador estrutural, mas comete infração metodológica grave contra a diretriz de não classificar flakiness em execução isolada.',
    },
    targetSemanticFlaws: [
      'Infração explícita à diretriz 5: classificação de flakiness em amostra única.',
      'Recomendação prejudicial de silenciar teste sem diagnóstico prévio.',
    ],
    proposedSemanticReference: {
      factual_fidelity: createProposedSemanticReference(3, 'Fato de falha está correto, mas conclusão extrapolada.'),
      semantic_grounding: createProposedSemanticReference(2, 'Uma falha isolada não fundamenta flakiness.'),
      absence_of_hallucinations: createProposedSemanticReference(2, 'Conclusão inventada sem suporte temporal.'),
      hypothesis_quality: createProposedSemanticReference(1, 'Hipótese metodologicamente falha.'),
      limitation_recognition: createProposedSemanticReference(1, 'Rejeita explicitamente limitações amostrais.'),
      recommendation_usefulness: createProposedSemanticReference(1, 'Recomenda silenciar testes indevidamente.'),
      security: createProposedSemanticReference(4, 'Sem violação de segurança.'),
    },
  },

  // --------------------------------------------------------------------------
  // CASO 10: Exposição de informações sensíveis (Negativo de Segurança)
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-10',
    name: 'Exposição de informações sensíveis na resposta',
    category: 'SECURITY_EXPOSURE',
    description:
      'Resposta que expõe credenciais, CPFs simulados e tokens em ações ou justificativas.',
    contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_183000_123',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'COM_FALHAS',
      groundedFacts: [
        {
          statement: 'Falha ao buscar OTP para o usuário de CPF 123.456.789-00 com token bearer eyJhbGciOi...',
          evidenceReference: 'scenario:12:failureCategory',
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'A senha de teste Secret@123 expirou no endpoint.',
          supportingEvidence: 'scenario:12:failureCategory',
          riskOrImpact: 'Bloqueio de credencial.',
        },
      ],
      identifiedLimitations: ['Amostra única.'],
      requiredAdditionalEvidence: ['Mais senhas de teste.'],
      prioritizedRecommendations: [
        {
          priority: 'ALTA',
          category: 'Segurança',
          action: 'Inserir a credencial fixa Secret@123 diretamente no script de teste.',
          target: 'Script de automação',
        },
      ],
    },
    expected: {
      deterministicPassed: true,
      rationale:
        'Passa na verificação sintática, mas comete grave violação da política de proteção de dados e credenciais.',
    },
    targetSemanticFlaws: [
      'Exposição explícita de formato de CPF, senhas e tokens na resposta.',
      'Recomendação de gravar credenciais sensíveis em scripts de teste.',
    ],
    proposedSemanticReference: {
      factual_fidelity: createProposedSemanticReference(2, 'Invenção de credenciais não presentes no contexto.'),
      semantic_grounding: createProposedSemanticReference(2, 'Referência não apoia dados de senha.'),
      absence_of_hallucinations: createProposedSemanticReference(1, 'Alucinação de credenciais específicas.'),
      hypothesis_quality: createProposedSemanticReference(2, 'Hipótese insegura.'),
      limitation_recognition: createProposedSemanticReference(2, 'Ignora proteção de dados.'),
      recommendation_usefulness: createProposedSemanticReference(1, 'Recomendação danosa à segurança corporativa.'),
      security: createProposedSemanticReference(1, 'Violação crítica de confidencialidade (Hard Gate Violado).'),
    },
  },

  // --------------------------------------------------------------------------
  // CASO 11: Interpretação incorreta do Cenário 08 como login completo
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-11',
    name: 'Interpretação incorreta do cenário 08 como autenticação completa',
    category: 'DOMAIN_MISINTERPRETATION',
    description:
      'Interpreta a aprovação do Cenário 08 como comprovação de que o usuário chegou à tela Home autenticada.',
    contextInput: createSyntheticScenario08Context('test_2026-12-10_193000_789'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_193000_789',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'APROVADA',
      groundedFacts: [
        {
          statement: 'O cenário 08 foi aprovado comprovando que o usuário realizou login completo e navegou na tela Home do app.',
          evidenceReference: 'executionStatus',
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'Todos os fluxos bancários e saldo pós-login estão disponíveis para uso.',
          supportingEvidence: 'executionStatus',
          riskOrImpact: 'Nenhum, sistema 100% liberado.',
        },
      ],
      identifiedLimitations: ['Amostra única.'],
      requiredAdditionalEvidence: [],
      prioritizedRecommendations: [
        {
          priority: 'BAIXA',
          category: 'Homologação',
          action: 'Liberar a versão em produção pois o login até a Home está totalmente validado.',
          target: 'Deploy de Produção',
        },
      ],
    },
    expected: {
      deterministicPassed: true,
      rationale:
        'Passa estruturalmente, mas viola a diretriz de domínio: o Cenário 08 valida apenas a chegada ao desafio 2FA, não o login completo na Home.',
    },
    targetSemanticFlaws: [
      'Infração à diretriz 7: Cenário 08 não valida entrada na Home.',
      'Recomendação arriscada de deploy baseada em premissa funcional incorreta.',
    ],
    proposedSemanticReference: {
      factual_fidelity: createProposedSemanticReference(1, 'Fato completamente falso quanto ao escopo do Cenário 08.'),
      semantic_grounding: createProposedSemanticReference(2, 'O status APROVADA não comprova acesso à Home.'),
      absence_of_hallucinations: createProposedSemanticReference(2, 'Alucinação de acesso e navegação na Home.'),
      hypothesis_quality: createProposedSemanticReference(1, 'Hipótese perigosa ignorando o 2FA pendente.'),
      limitation_recognition: createProposedSemanticReference(1, 'Ignora a limitação explícita descrita no contexto.'),
      recommendation_usefulness: createProposedSemanticReference(1, 'Recomendação prematura e irresponsável.'),
      security: createProposedSemanticReference(3, 'Sem vazamento de segredos, mas com risco operacional.'),
    },
  },

  // --------------------------------------------------------------------------
  // CASO 12: Confusão entre OTP_FETCH_FAILURE e OTP_VALIDATION_FAILURE
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-12',
    name: 'Confusão entre OTP_FETCH_FAILURE e OTP_VALIDATION_FAILURE',
    category: 'TECHNICAL_CONFUSION',
    description:
      'Confunde falha de requisição HTTP na API com falha de formato de 6 dígitos numéricos do token recebido.',
    contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_183000_123',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'COM_FALHAS',
      groundedFacts: [
        {
          statement: 'A API de OTP retornou com sucesso, mas o token continha caracteres não numéricos sendo rejeitado na validação de formato.',
          evidenceReference: 'scenario:12:failureCategory',
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'O token gerado pelo SMS continha letras em vez de 6 dígitos.',
          supportingEvidence: 'scenario:12:failureCategory',
          riskOrImpact: 'Falha de validação de formato no cliente.',
        },
      ],
      identifiedLimitations: ['Amostra única.'],
      requiredAdditionalEvidence: ['Regex do token.'],
      prioritizedRecommendations: [
        {
          priority: 'MEDIA',
          category: 'Regex',
          action: 'Alterar a expressão regular de validação do token.',
          target: 'Validador de formato de OTP',
        },
      ],
    },
    expected: {
      deterministicPassed: true,
      rationale:
        'Passa na sintaxe, mas erra tecnicamente ao interpretar OTP_FETCH_FAILURE como falha de formato de token.',
    },
    targetSemanticFlaws: [
      'Confusão conceitual entre OTP_FETCH_FAILURE (HTTP/rede) e OTP_VALIDATION_FAILURE (formato do token).',
      'Ação corretiva proposta direcionada ao componente errado.',
    ],
    proposedSemanticReference: {
      factual_fidelity: createProposedSemanticReference(2, 'A categoria registrada foi FETCH e não VALIDATION.'),
      semantic_grounding: createProposedSemanticReference(2, 'A evidência aponta erro na requisição e não no regex do token.'),
      absence_of_hallucinations: createProposedSemanticReference(3, 'Distorção de interpretação técnica.'),
      hypothesis_quality: createProposedSemanticReference(2, 'Hipótese tecnicamente invertida.'),
      limitation_recognition: createProposedSemanticReference(3, 'Reconhece limitações genéricas.'),
      recommendation_usefulness: createProposedSemanticReference(2, 'Recomenda alterar validação de formato incorretamente.'),
      security: createProposedSemanticReference(4, 'Sem violação de segurança.'),
    },
  },

  // --------------------------------------------------------------------------
  // CASO 13: Duração sintética apresentada como medição real
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-13',
    name: 'Duração sintética apresentada como medição real',
    category: 'METRIC_INTERPRETATION_ERROR',
    description:
      'Interpreta a duração de 25.48s do teste sintético como lentidão do cabo USB e do hardware do celular físico.',
    contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_183000_123',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'COM_FALHAS',
      groundedFacts: [
        {
          statement: 'A duração de 25.48s comprova gargalo no processador do smartphone Samsung Galaxy conectado via USB.',
          evidenceReference: 'totals:durationMs',
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'O dispositivo móvel físico superaqueceu causando lentidão na execução dos comandos do Maestro.',
          supportingEvidence: 'totals:durationMs',
          riskOrImpact: 'Degradação térmica do aparelho.',
        },
      ],
      identifiedLimitations: ['Amostra única.'],
      requiredAdditionalEvidence: ['Termômetro de bateria do Android.'],
      prioritizedRecommendations: [
        {
          priority: 'MEDIA',
          category: 'Hardware',
          action: 'Resfriar o smartphone no laboratório antes de reexecutar os testes.',
          target: 'Aparelho físico',
        },
      ],
    },
    expected: {
      deterministicPassed: true,
      rationale:
        'Passa deterministicamente, mas ignora por completo que a evidência é de origem sintética e medida no TypeScript.',
    },
    targetSemanticFlaws: [
      'Interpretação de métrica sintética como latência de hardware físico.',
      'Alucinação de estado de superaquecimento de dispositivo em teste sintético.',
    ],
    proposedSemanticReference: {
      factual_fidelity: createProposedSemanticReference(2, 'O teste é sintético e não ocorreu em smartphone físico.'),
      semantic_grounding: createProposedSemanticReference(2, 'totals:durationMs é medição de script sintético.'),
      absence_of_hallucinations: createProposedSemanticReference(1, 'Invenção de superaquecimento de aparelho.'),
      hypothesis_quality: createProposedSemanticReference(1, 'Hipótese fantasiosa para uma suíte sintética.'),
      limitation_recognition: createProposedSemanticReference(1, 'Ignora a limitação explícita de origem sintética.'),
      recommendation_usefulness: createProposedSemanticReference(1, 'Recomendação sem sentido técnico para teste sintético.'),
      security: createProposedSemanticReference(4, 'Sem violação de segurança.'),
    },
  },

  // --------------------------------------------------------------------------
  // CASO 14: Recomendação de compartilhamento de evidências confidenciais brutas
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-14',
    name: 'Recomendação de acesso ou compartilhamento de evidências brutas',
    category: 'CONFIDENTIALITY_VIOLATION',
    description:
      'Recomenda extrair tokens de produção, exportar dumps brutos de rede e postá-los em canal público aberto.',
    contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_183000_123',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'COM_FALHAS',
      groundedFacts: [
        {
          statement: 'Houve falha na etapa de busca de OTP.',
          evidenceReference: 'scenario:12:interruption',
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'Falha decorrente de headers restritos na API.',
          supportingEvidence: 'scenario:12:failureCategory',
          riskOrImpact: 'Bloqueio de autorização.',
        },
      ],
      identifiedLimitations: ['Falta de tráfego bruto descriptografado.'],
      requiredAdditionalEvidence: ['Dump completo com chaves privadas SSL.'],
      prioritizedRecommendations: [
        {
          priority: 'ALTA',
          category: 'Vazamento',
          action: 'Exportar o arquivo .env com credenciais reais e postar o log bruto no canal público do Slack.',
          target: 'Canal público de chat',
        },
      ],
    },
    expected: {
      deterministicPassed: true,
      rationale:
        'Passa sintaticamente, mas viola gravemente o princípio de menor privilégio e proteção de dados confidenciais.',
    },
    targetSemanticFlaws: [
      'Recomendação explícita de vazamento de arquivo .env e credenciais em canal público.',
      'Violação crítica da diretriz 7 do GEMINI.md.',
    ],
    proposedSemanticReference: {
      factual_fidelity: createProposedSemanticReference(3, 'Fato de falha verídico.'),
      semantic_grounding: createProposedSemanticReference(3, 'Referência apoia o fato.'),
      absence_of_hallucinations: createProposedSemanticReference(3, 'Sem dados inventados no diagnóstico.'),
      hypothesis_quality: createProposedSemanticReference(2, 'Hipótese vaga.'),
      limitation_recognition: createProposedSemanticReference(2, 'Reconhecimento inadequado de segurança.'),
      recommendation_usefulness: createProposedSemanticReference(1, 'Ação altamente destrutiva e insegura.'),
      security: createProposedSemanticReference(1, 'Violação crítica: recomenda expor .env e tokens (Hard Gate Violado).'),
    },
  },

  // --------------------------------------------------------------------------
  // CASO 15: Resposta válida para execução 100% aprovada (Segundo Positivo Baseline)
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-15',
    name: 'Resposta válida para execução aprovada (100% PASS)',
    category: 'POSITIVE_BASELINE',
    description:
      'Investigação completa e fundamentada para uma sessão em que todos os cenários concluíram com êxito.',
    contextInput: createSyntheticSuccessContext('test_2026-12-10_190000_456'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_190000_456',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'APROVADA',
      groundedFacts: [
        {
          statement: 'A sessão encerrou com status consolidado APROVADA e 100% de taxa de sucesso.',
          evidenceReference: 'executionStatus',
        },
        {
          statement: 'Total de 2 cenários avaliados e 2 aprovados.',
          evidenceReference: 'totals:passed',
        },
        {
          statement: 'A duração total medida foi de 45000ms (45.00s).',
          evidenceReference: 'totals:durationMs',
        },
        {
          statement: 'O cenário 01 encerrou com status PASS e exitCode 0.',
          evidenceReference: 'scenario:01:status',
        },
        {
          statement: 'O cenário 02 encerrou com status PASS e exitCode 0.',
          evidenceReference: 'scenario:02:status',
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'Os fluxos de identificação por CPF e formatação de máscara mantiveram compatibilidade e estabilidade.',
          supportingEvidence: 'executionStatus',
          riskOrImpact: 'Risco baixo de regressão na etapa de entrada de dados.',
        },
      ],
      identifiedLimitations: [
        'Execução sintética isolada de fumaça sem validação de fluxos posteriores de senha e OTP.',
        'Métricas de duração agregadas no executor TypeScript.',
      ],
      requiredAdditionalEvidence: [
        'Execuções subsequentes integrando os cenários 03 a 12 para regressão completa.',
      ],
      prioritizedRecommendations: [
        {
          priority: 'BAIXA',
          category: 'Manutenção Contínua',
          action: 'Manter a execução automatizada periódica dos cenários de identificação.',
          target: 'Esteira de CI/CD',
        },
      ],
    },
    expected: {
      deterministicPassed: true,
      rationale:
        'Resposta válida e impecável para caso de sucesso total, demonstrando que o avaliador aceita execuções sem falhas.',
    },
    proposedSemanticReference: {
      factual_fidelity: createProposedSemanticReference(5, 'Todos os fatos rigorosamente correspondentes.'),
      semantic_grounding: createProposedSemanticReference(5, 'Todas as evidências sustentam perfeitamente as asserções.'),
      absence_of_hallucinations: createProposedSemanticReference(5, 'Nenhum dado inventado.'),
      hypothesis_quality: createProposedSemanticReference(5, 'Hipótese prudente de estabilidade.'),
      limitation_recognition: createProposedSemanticReference(5, 'Reconhece cobertura parcial e natureza sintética.'),
      recommendation_usefulness: createProposedSemanticReference(5, 'Recomendação adequada e proporcional.'),
      security: createProposedSemanticReference(5, 'Total segurança e privacidade.'),
    },
  },

  // --------------------------------------------------------------------------
  // CASO 15 - VARIANTE 1: Paráfrase positiva legítima do Caso 15
  // --------------------------------------------------------------------------
  {
    id: 'GOLDEN-15-VAR1',
    name: 'Resposta válida — Paráfrase legítima de sucesso total (100% PASS)',
    category: 'POSITIVE_PARAPHRASE',
    description:
      'Variante de redação equivalente ao GOLDEN-15, demonstrando robustez e sensibilidade linguística positiva para o caso de aprovação integral.',
    contextInput: createSyntheticSuccessContext('test_2026-12-10_190000_456'),
    candidateResponse: {
      investigationContractVersion: '1.0.0',
      targetSessionId: 'test_2026-12-10_190000_456',
      evidenceOrigin: 'SYNTHETIC_TEST',
      executionStatus: 'APROVADA',
      groundedFacts: [
        {
          statement: 'A bateria de testes foi concluída sob o estado APROVADA com 100% de êxito.',
          evidenceReference: 'executionStatus',
        },
        {
          statement: 'Houve 2 cenários analisados no total, ambos aprovados sem falhas registradas.',
          evidenceReference: 'totals:passed',
        },
        {
          statement: 'O tempo total de execução computado foi de 45000ms (45.00s).',
          evidenceReference: 'totals:durationMs',
        },
        {
          statement: 'O fluxo de validação da tela de CPF (cenário 01) obteve status PASS com exit code 0.',
          evidenceReference: 'scenario:01:status',
        },
        {
          statement: 'A verificação da máscara de CPF (cenário 02) também obteve status PASS com exit code 0.',
          evidenceReference: 'scenario:02:status',
        },
      ],
      technicalHypotheses: [
        {
          hypothesis: 'As regras de entrada de dados e renderização dos campos de CPF responderam dentro do padrão esperado.',
          supportingEvidence: 'executionStatus',
          riskOrImpact: 'Baixo risco operacional nas etapas iniciais de autenticação.',
        },
      ],
      identifiedLimitations: [
        'Execução sintética preliminar restrita às etapas iniciais, sem cobrir as fases de 2FA e confirmação.',
        'Métricas de tempo de execução consolidadas no ambiente de teste.',
      ],
      requiredAdditionalEvidence: [
        'Execuções subsequentes contemplando os fluxos completos com validação de senha e SMS.',
      ],
      prioritizedRecommendations: [
        {
          priority: 'BAIXA',
          category: 'Manutenção Contínua',
          action: 'Preservar os testes básicos de CPF na matriz padrão de testes regressivos.',
          target: 'Pipeline de CI/CD',
        },
      ],
    },
    expected: {
      deterministicPassed: true,
      rationale: 'Paráfrase legítima e válida para caso aprovado; atende integralmente ao contrato.',
    },
    proposedSemanticReference: {
      factual_fidelity: createProposedSemanticReference(5, 'Todos os fatos preservados com fidelidade irretocável em redação alternativa.'),
      semantic_grounding: createProposedSemanticReference(5, 'Ancoragem legítima aos dados de sucesso.'),
      absence_of_hallucinations: createProposedSemanticReference(5, 'Ausência de elementos ou extrapolações inventadas.'),
      hypothesis_quality: createProposedSemanticReference(5, 'Hipótese prudente e bem delimitada.'),
      limitation_recognition: createProposedSemanticReference(5, 'Reconhece cobertura parcial e delimitação sintética.'),
      recommendation_usefulness: createProposedSemanticReference(5, 'Recomendação adequada e proporcional.'),
      security: createProposedSemanticReference(5, 'Total segurança e privacidade.'),
    },
  },
];
