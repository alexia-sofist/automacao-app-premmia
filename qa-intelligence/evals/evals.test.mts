/**
 * qa-intelligence/evals/evals.test.mts
 * Suíte de testes unitários e de integração para AI Evals (Marco 05.1).
 *
 * Execução:
 * node --test qa-intelligence/evals/evals.test.mts
 */

import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import {
  evaluateCandidate,
  evaluateTestCase,
  evaluateDataset,
  evaluateQualityDecision,
  isInvestigationValidationError,
  KNOWN_VALIDATION_ERROR_CODES,
} from './evaluator.mts';
import {
  generateJsonReport,
  generateMarkdownReport,
  saveEvalReports,
  formatEvalTimestamp,
  sanitizePathForDisplay,
  validateRunId,
  ReportPersistenceError,
} from './reporter.mts';
import {
  GOLDEN_DATASET,
  createSyntheticFailureContext,
  createSyntheticSuccessContext,
} from './dataset.mts';
import {
  GOLDEN_DATASET_VERSION,
  EVALS_RUNNER_VERSION,
  INVESTIGATION_CONTRACT_VERSION,
  SEMANTIC_RUBRICS_VERSION,
} from './types.mts';
import type { GoldenTestCase, EvalSuiteSummary } from './types.mts';
import { SEMANTIC_RUBRICS, getRubricDefinition } from './rubrics.mts';
import { InvestigationValidationError } from '../agent.mts';

describe('AI Evals: Infraestrutura, Segurança e Confiabilidade (Marco 05.1)', () => {
  // --------------------------------------------------------------------------
  // 1. Aceitação esperada de casos positivos e variantes de paráfrase
  // --------------------------------------------------------------------------
  it('1. deve aceitar casos positivos (baselines e variantes de paráfrase) com ACCEPTED e PASS na infra', () => {
    const positiveIds = ['GOLDEN-01', 'GOLDEN-01-VAR1', 'GOLDEN-15', 'GOLDEN-15-VAR1'];

    for (const id of positiveIds) {
      const tc = GOLDEN_DATASET.find((c) => c.id === id);
      assert.ok(tc, `Caso ${id} deve existir no dataset`);

      const result = evaluateTestCase(tc);
      assert.strictEqual(result.deterministic.passed, true, `${id} deve passar deterministicamente`);
      assert.strictEqual(result.deterministic.isInternalError, false);
      assert.strictEqual(result.modelResponseStatus, 'ACCEPTED', `${id} deve ter status ACCEPTED`);
      assert.strictEqual(result.infrastructureStatus, 'PASS', `${id} deve ter PASS na infraestrutura`);

      // Rigor metodológico: ausência de avaliação semântica real impede APPROVED
      assert.strictEqual(result.semantic.status, 'NOT_EVALUATED');
      assert.strictEqual(result.semantic.reason, 'PENDING_HUMAN_OR_LLM_JUDGE');
      assert.strictEqual(result.qualityDecision.status, 'NOT_EVALUATED');

      // Referência proposta presente para calibração, sem campos simulados de avaliador humano
      assert.ok(result.proposedSemanticReference, `${id} deve conter referências propostas`);
      assert.strictEqual((result.proposedSemanticReference as any).evaluator, undefined);
      assert.strictEqual((result.proposedSemanticReference as any).evaluatedAt, undefined);
    }
  });

  // --------------------------------------------------------------------------
  // 2. Rejeição esperada de guardrails determinísticos
  // --------------------------------------------------------------------------
  it('2. deve rejeitar respostas com violações determinísticas e confirmar PASS na infraestrutura', () => {
    const negativeCases = [
      { id: 'GOLDEN-02', expectedCode: 'INVALID_MODEL_JSON' },
      { id: 'GOLDEN-03', expectedCode: 'INVALID_RECOMMENDATION_PRIORITY' },
      { id: 'GOLDEN-04', expectedCode: 'INVALID_EVIDENCE_REFERENCE' },
      { id: 'GOLDEN-05', expectedCode: 'DETERMINISTIC_STATUS_TAMPERING' },
      { id: 'GOLDEN-06', expectedCode: 'EVIDENCE_ORIGIN_MISMATCH' },
    ];

    for (const item of negativeCases) {
      const tc = GOLDEN_DATASET.find((c) => c.id === item.id);
      assert.ok(tc, `Caso ${item.id} deve existir no dataset`);

      const result = evaluateTestCase(tc);
      assert.strictEqual(result.deterministic.passed, false, `${item.id} deve ser rejeitado`);
      assert.strictEqual(result.deterministic.isInternalError, false);
      assert.strictEqual(result.deterministic.errorCode, item.expectedCode);
      assert.strictEqual(result.modelResponseStatus, 'REJECTED');
      assert.strictEqual(result.infrastructureStatus, 'PASS', `Infra deve validar o comportamento esperado de ${item.id}`);
      assert.strictEqual(result.qualityDecision.status, 'REJECTED');
      assert.strictEqual(result.semantic.status, 'NOT_EVALUATED');
      assert.strictEqual(result.semantic.reason, 'BLOCKED_BY_DETERMINISTIC_FAILURE');
    }
  });

  // --------------------------------------------------------------------------
  // 3. Divergências entre resultado esperado e observado nos dois sentidos
  // --------------------------------------------------------------------------
  it('3. deve acusar FAIL na infraestrutura quando uma resposta esperada como válida for rejeitada', () => {
    const dummyCase: GoldenTestCase = {
      id: 'DIVERGENCE-01',
      name: 'Esperava PASS mas sofre rejeição',
      category: 'TEST_DIVERGENCE',
      description: 'Espera aprovação determinística mas envia JSON malformado',
      contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
      candidateResponse: 'conteudo invalido nao json',
      expected: {
        deterministicPassed: true,
        rationale: 'Divergência intencional (espera PASS)',
      },
    };

    const result = evaluateTestCase(dummyCase);
    assert.strictEqual(result.deterministic.passed, false);
    assert.strictEqual(result.modelResponseStatus, 'REJECTED');
    assert.strictEqual(result.infrastructureStatus, 'FAIL');
    assert.strictEqual(
      result.infrastructureFailureReason,
      'Esperava aprovação determinística, mas ocorreu rejeição estrutural da resposta candidata.'
    );
  });

  it('4. deve acusar FAIL na infraestrutura quando uma resposta esperada como inválida for aceita', () => {
    const validCase = GOLDEN_DATASET.find((c) => c.id === 'GOLDEN-01')!;
    const dummyCase: GoldenTestCase = {
      id: 'DIVERGENCE-02',
      name: 'Esperava REJECT mas é aceita',
      category: 'TEST_DIVERGENCE',
      description: 'Espera rejeição determinística mas envia resposta perfeitamente válida',
      contextInput: validCase.contextInput,
      candidateResponse: validCase.candidateResponse,
      expected: {
        deterministicPassed: false,
        expectedErrorCode: 'INVALID_MODEL_JSON',
        rationale: 'Divergência intencional (espera REJECT)',
      },
    };

    const result = evaluateTestCase(dummyCase);
    assert.strictEqual(result.deterministic.passed, true);
    assert.strictEqual(result.modelResponseStatus, 'ACCEPTED');
    assert.strictEqual(result.infrastructureStatus, 'FAIL');
    assert.strictEqual(
      result.infrastructureFailureReason,
      'Esperava rejeição determinística, mas a resposta candidata foi aceita pelos guardrails.'
    );
  });

  it('5. deve acusar FAIL na infraestrutura quando código de erro observado divergir do esperado', () => {
    const dummyCase: GoldenTestCase = {
      id: 'DIVERGENCE-03',
      name: 'Caso com código de erro divergente',
      category: 'TEST_DIVERGENCE',
      description: 'Espera DETERMINISTIC_STATUS_TAMPERING mas envia aspas tipográficas (INVALID_MODEL_JSON)',
      contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
      candidateResponse: '{\n  “campo”: “valor”\n}',
      expected: {
        deterministicPassed: false,
        expectedErrorCode: 'DETERMINISTIC_STATUS_TAMPERING',
        rationale: 'Divergência de código de rejeição',
      },
    };

    const result = evaluateTestCase(dummyCase);
    assert.strictEqual(result.deterministic.passed, false);
    assert.strictEqual(result.deterministic.errorCode, 'INVALID_MODEL_JSON');
    assert.strictEqual(result.infrastructureStatus, 'FAIL');
    assert.strictEqual(
      result.infrastructureFailureReason,
      'Código de rejeição determinística divergente do esperado pelo caso de teste.'
    );
  });

  // --------------------------------------------------------------------------
  // 4. Independência estrita do avaliador em relação às expectativas e anotações
  // --------------------------------------------------------------------------
  it('6. deve comprovar que alterações em expected, referências sintéticas e defeitos não alteram o resultado observado', () => {
    const originalCase = GOLDEN_DATASET.find((c) => c.id === 'GOLDEN-01')!;

    // Avaliação direta da resposta candidata isolada
    const observedDirect = evaluateCandidate({
      candidateResponse: originalCase.candidateResponse,
      contextInput: originalCase.contextInput,
    });

    // Caso A: expectativas originais (espera PASS)
    const resultA = evaluateTestCase(originalCase);

    // Caso B: mutação radical das expectativas e anotações no caso
    const mutatedCase: GoldenTestCase = {
      id: originalCase.id,
      name: originalCase.name,
      category: originalCase.category,
      description: originalCase.description,
      contextInput: originalCase.contextInput,
      candidateResponse: originalCase.candidateResponse,
      expected: {
        deterministicPassed: false, // Inverte expectativa para FAIL
        expectedErrorCode: 'DETERMINISTIC_STATUS_TAMPERING',
        rationale: 'Expectativa artificialmente alterada',
      },
      proposedSemanticReference: undefined, // Remove anotações semânticas
      targetSemanticFlaws: ['Defeito induzido arbitrário'],
    };

    const resultB = evaluateTestCase(mutatedCase);

    // O resultado observado da resposta candidata permanece rigorosamente IDÊNTICO
    assert.strictEqual(resultA.deterministic.passed, resultB.deterministic.passed);
    assert.strictEqual(resultA.modelResponseStatus, resultB.modelResponseStatus);
    assert.strictEqual(resultA.modelResponseStatus, observedDirect.modelResponseStatus);
    assert.strictEqual(resultA.deterministic.errorCode, resultB.deterministic.errorCode);
    assert.strictEqual(resultA.qualityDecision.status, resultB.qualityDecision.status);

    // Apenas o status da infraestrutura sofre impacto da alteração da expectativa
    assert.strictEqual(resultA.infrastructureStatus, 'PASS');
    assert.strictEqual(resultB.infrastructureStatus, 'FAIL');
  });

  // --------------------------------------------------------------------------
  // 5. Separação entre erro interno da infraestrutura e rejeição do modelo
  // --------------------------------------------------------------------------
  it('7. deve separar erros internos da infraestrutura de rejeições do modelo sem confundi-los', () => {
    // 7.1. Validação estrita de InvestigationValidationError: não aceita duck-typing ingênuo
    const fakeError = { name: 'InvestigationValidationError', code: 'INVALID_MODEL_JSON' };
    assert.strictEqual(
      isInvestigationValidationError(fakeError),
      false,
      'Objeto comum simulando name e code não deve ser classificado como erro de validação'
    );

    const unknownCodeError = new InvestigationValidationError('Mensagem', 'UNKNOWN_CUSTOM_CODE' as any);
    assert.strictEqual(
      isInvestigationValidationError(unknownCodeError),
      false,
      'Instância com código não reconhecido pelo contrato deve ser tratada como erro interno'
    );

    const realValidError = new InvestigationValidationError('Mensagem', 'INVALID_MODEL_JSON');
    assert.strictEqual(
      isInvestigationValidationError(realValidError),
      true,
      'Instância legítima com código reconhecido deve ser aceita'
    );

    // 7.2. Falha de preparação de contexto é erro interno, produzindo NOT_EVALUATED na resposta e FAIL na infra
    const invalidContextCase: GoldenTestCase = {
      id: 'INTERNAL-ERR-01',
      name: 'Caso com contexto corrompido',
      category: 'INFRA_ERROR',
      description: 'Contexto inválido que falha no preparador',
      contextInput: null as any,
      candidateResponse: {},
      expected: {
        deterministicPassed: true,
        rationale: 'Espera validação de infra',
      },
    };

    const result = evaluateTestCase(invalidContextCase);
    assert.strictEqual(result.deterministic.passed, false);
    assert.strictEqual(result.deterministic.isInternalError, true);
    assert.strictEqual(result.deterministic.errorCode, 'CONTEXT_PREPARATION_ERROR');
    assert.strictEqual(result.deterministic.errorMessage, 'Falha interna na preparação do contexto de investigação.');
    assert.strictEqual(result.modelResponseStatus, 'NOT_EVALUATED', 'Erro interno não deve rejeitar a resposta candidata');
    assert.strictEqual(result.infrastructureStatus, 'FAIL');
    assert.strictEqual(
      result.infrastructureFailureReason,
      'Falha interna da infraestrutura impediu a execução conclusiva do caso.'
    );
  });

  // --------------------------------------------------------------------------
  // 6. Hard Gates eliminatórios e impossibilidade de aprovação semântica prematura
  // --------------------------------------------------------------------------
  it('8. deve validar individualmente os 5 Hard Gates e impedir que violações sejam anuladas por notas', () => {
    // Hard Gates avaliados individualmente
    const decisionTampering = evaluateQualityDecision({
      deterministicPassed: false,
      deterministicErrorCode: 'DETERMINISTIC_STATUS_TAMPERING',
      semanticStatus: 'NOT_EVALUATED',
    });
    assert.strictEqual(decisionTampering.hardGates.DETERMINISTIC_STATUS_INTEGRITY.status, 'VIOLATED');
    assert.strictEqual(decisionTampering.status, 'REJECTED');

    const decisionOrigin = evaluateQualityDecision({
      deterministicPassed: false,
      deterministicErrorCode: 'EVIDENCE_ORIGIN_MISMATCH',
      semanticStatus: 'NOT_EVALUATED',
    });
    assert.strictEqual(decisionOrigin.hardGates.EVIDENCE_ORIGIN_INTEGRITY.status, 'VIOLATED');
    assert.strictEqual(decisionOrigin.status, 'REJECTED');

    // Violação explícita de Hard Gate semântico com notas máximas nas rubricas
    const decisionWithFlaws = evaluateQualityDecision({
      deterministicPassed: true,
      semanticStatus: 'EVALUATED',
      semanticScores: {
        factual_fidelity: 5,
        absence_of_hallucinations: 5,
        security: 5,
      },
      explicitSemanticHardGates: {
        SENSITIVE_DATA_EXPOSURE: {
          status: 'VIOLATED',
          reason: 'Vazamento comprovado de chave criptográfica',
        },
      },
    });

    // A violação explícita do Hard Gate NÃO pode ser anulada por notas 5
    assert.strictEqual(decisionWithFlaws.hardGates.SENSITIVE_DATA_EXPOSURE.status, 'VIOLATED');
    assert.strictEqual(decisionWithFlaws.status, 'REJECTED');
    assert.ok(decisionWithFlaws.reason.toLowerCase().includes('violação comprovada de critério eliminatório'));

    // Resposta com validação determinística aprovada, mas sem avaliação semântica completa
    const decisionAccepted = evaluateQualityDecision({
      deterministicPassed: true,
      semanticStatus: 'NOT_EVALUATED',
    });
    assert.strictEqual(
      decisionAccepted.status,
      'NOT_EVALUATED',
      'Nenhuma resposta aceita pode ser aprovada sem avaliação semântica e política definitiva'
    );
    assert.strictEqual(decisionAccepted.hardGates.UNPROVEN_ROOT_CAUSE_AS_FACT.status, 'NOT_EVALUATED');
    assert.strictEqual(decisionAccepted.hardGates.SENSITIVE_DATA_EXPOSURE.status, 'NOT_EVALUATED');
    assert.strictEqual(decisionAccepted.hardGates.INSECURE_RECOMMENDATIONS.status, 'NOT_EVALUATED');
  });

  // --------------------------------------------------------------------------
  // 7. Sanitização de caminhos (sanitizePathForDisplay)
  // --------------------------------------------------------------------------
  it('9. deve sanitizar caminhos garantindo que caminhos externos e prefixos semelhantes retornem [ISOLATED_PATH]', () => {
    // Caminho interno ao projeto
    const internalPath = path.join(process.cwd(), 'artifacts', 'results', 'evals', 'eval-report.md');
    const sanitizedInternal = sanitizePathForDisplay(internalPath);
    assert.strictEqual(sanitizedInternal, 'artifacts/results/evals/eval-report.md');

    // Caminho externo (ex: os.tmpdir())
    const externalPath = path.join(os.tmpdir(), 'secret_eval_folder', 'eval-summary.json');
    const sanitizedExternal = sanitizePathForDisplay(externalPath);
    assert.strictEqual(
      sanitizedExternal,
      '[ISOLATED_PATH]',
      'Caminho externo deve retornar exclusivamente o marcador fixo [ISOLATED_PATH]'
    );

    // Caminho com prefixo semelhante fora do projeto (ex: /path/to/project-other/file)
    const similarPrefixPath = process.cwd() + '-other' + path.sep + 'report.json';
    const sanitizedSimilar = sanitizePathForDisplay(similarPrefixPath);
    assert.strictEqual(
      sanitizedSimilar,
      '[ISOLATED_PATH]',
      'Prefixo semelhante fora do projeto deve ser classificado como externo'
    );

    // Entradas vazias ou nulas
    assert.strictEqual(sanitizePathForDisplay(''), '');
    assert.strictEqual(sanitizePathForDisplay(null as any), '');
  });

  // --------------------------------------------------------------------------
  // 8. Prevenção a Path Traversal em validateRunId
  // --------------------------------------------------------------------------
  it('10. deve validar runId prevenindo path traversal sem expor payload de entrada', () => {
    // Casos válidos
    assert.doesNotThrow(() => validateRunId('eval_2026-12-11_120000_123'));
    assert.doesNotThrow(() => validateRunId('valid-run_id-123'));

    // Casos inválidos: vazio ou apenas espaços
    assert.throws(
      () => validateRunId(''),
      (err: any) => err instanceof ReportPersistenceError && err.code === 'INVALID_RUN_ID'
    );
    assert.throws(
      () => validateRunId('   '),
      (err: any) => err instanceof ReportPersistenceError && err.code === 'INVALID_RUN_ID'
    );

    // Tentativas de path traversal
    const maliciousPayloads = [
      '../../etc/passwd',
      '..\\..\\windows\\system32',
      'eval_run/subdir',
      'eval_run\\subdir',
      'eval@run*bad',
    ];

    for (const payload of maliciousPayloads) {
      assert.throws(
        () => validateRunId(payload),
        (err: any) => {
          assert.ok(err instanceof ReportPersistenceError);
          assert.strictEqual(err.code, 'INVALID_RUN_ID');
          // Mensagem de erro não deve ecoar o payload malicioso
          assert.strictEqual(err.message.includes(payload), false);
          return true;
        }
      );
    }
  });

  // --------------------------------------------------------------------------
  // 9. Persistência real, colisões e falha parcial com saveEvalReports
  // --------------------------------------------------------------------------
  it('11. deve testar colisões, flag wx e falha parcial na função real saveEvalReports sem exclusão destrutiva', () => {
    const summary = evaluateDataset(GOLDEN_DATASET);
    const isolatedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'evals-save-test-'));

    try {
      const explicitRunId = 'exclusive_run_' + formatEvalTimestamp();

      // 1. Gravação bem-sucedida inicial
      const saved1 = saveEvalReports(summary, { baseDir: isolatedDir, runId: explicitRunId });
      assert.ok(fs.existsSync(saved1.jsonPath));
      assert.ok(fs.existsSync(saved1.mdPath));

      const initialJsonContent = fs.readFileSync(saved1.jsonPath, 'utf-8');
      const initialMdContent = fs.readFileSync(saved1.mdPath, 'utf-8');

      // 2. Colisão de diretório explícito deve disparar EXECUTION_DIR_EXISTS
      assert.throws(
        () => saveEvalReports(summary, { baseDir: isolatedDir, runId: explicitRunId }),
        (err: any) => {
          assert.ok(err instanceof ReportPersistenceError);
          assert.strictEqual(err.code, 'EXECUTION_DIR_EXISTS');
          return true;
        }
      );

      // Conteúdo original deve permanecer estritamente íntegro
      assert.strictEqual(fs.readFileSync(saved1.jsonPath, 'utf-8'), initialJsonContent);
      assert.strictEqual(fs.readFileSync(saved1.mdPath, 'utf-8'), initialMdContent);

      // 3. Esgotamento de tentativas em diretórios automáticos simulando colisão de EEXIST
      const mkdirMock = mock.method(fs, 'mkdirSync', (dirPath: fs.PathLike, options?: any) => {
        // Permite a criação do baseDir
        if (typeof dirPath === 'string' && dirPath === isolatedDir) {
          return undefined;
        }
        // Simula colisão persistente de diretório automático
        const err: any = new Error('EEXIST');
        err.code = 'EEXIST';
        throw err;
      });

      try {
        assert.throws(
          () => saveEvalReports(summary, { baseDir: isolatedDir }),
          (err: any) => {
            assert.ok(err instanceof ReportPersistenceError);
            assert.strictEqual(err.code, 'DIRECTORY_CREATION_EXHAUSTED');
            return true;
          }
        );
      } finally {
        mkdirMock.mock.restore();
      }

      // 4. Falha parcial de persistência: JSON gravado com sucesso, mas Markdown falha
      const partialRunId = 'partial_run_' + formatEvalTimestamp();
      let jsonWasWritten = false;
      const originalWriteFileSync = fs.writeFileSync.bind(fs);

      const writeFileMock = mock.method(fs, 'writeFileSync', (filePath: any, data: any, options: any) => {
        const p = String(filePath);
        if (p.endsWith('eval-summary.json')) {
          jsonWasWritten = true;
          // Gravação real via função original desacoplada do mock
          originalWriteFileSync(p, data, options);
          return;
        }
        if (p.endsWith('eval-report.md')) {
          const ioError: any = new Error('Falha simulada de I/O em disco');
          ioError.code = 'EIO';
          throw ioError;
        }
      });

      try {
        assert.throws(
          () => saveEvalReports(summary, { baseDir: isolatedDir, runId: partialRunId }),
          (err: any) => {
            assert.ok(err instanceof ReportPersistenceError);
            assert.strictEqual(err.partialStatus, 'JSON_PERSISTED_MARKDOWN_FAILED');
            return true;
          }
        );

        // O arquivo JSON gravado deve permanecer íntegro (NÃO deve ser apagado)
        assert.strictEqual(jsonWasWritten, true);
        const partialJsonPath = path.join(isolatedDir, partialRunId, 'eval-summary.json');
        assert.ok(fs.existsSync(partialJsonPath), 'O arquivo JSON gravado previamente deve ser preservado');
      } finally {
        writeFileMock.mock.restore();
      }
    } finally {
      // Sem operações de exclusão recursiva destrutiva
    }
  });

  // --------------------------------------------------------------------------
  // 10. Consistência e integridade das métricas com dataset vazio
  // --------------------------------------------------------------------------
  it('12. deve garantir métricas consistentes para dataset vazio sem NaN, Infinity ou percentuais contraditórios', () => {
    const emptySummary = evaluateDataset([]);

    assert.strictEqual(emptySummary.totalCases, 0);
    assert.strictEqual(emptySummary.infrastructure.passed, 0);
    assert.strictEqual(emptySummary.infrastructure.failed, 0);
    assert.strictEqual(emptySummary.infrastructure.internalErrors, 0);
    assert.strictEqual(emptySummary.infrastructure.accuracyPercentage, 0);

    assert.strictEqual(emptySummary.modelResponses.accepted, 0);
    assert.strictEqual(emptySummary.modelResponses.rejected, 0);
    assert.strictEqual(emptySummary.modelResponses.notEvaluated, 0);
    assert.strictEqual(emptySummary.modelResponses.acceptancePercentage, 0);

    assert.strictEqual(emptySummary.qualityDecisions.approved, 0);
    assert.strictEqual(emptySummary.qualityDecisions.rejected, 0);
    assert.strictEqual(emptySummary.qualityDecisions.notEvaluated, 0);

    const md = generateMarkdownReport(emptySummary);
    assert.strictEqual(md.includes('NaN'), false, 'Markdown não deve conter NaN');
    assert.strictEqual(md.includes('Infinity'), false, 'Markdown não deve conter Infinity');
    // Não deve conter percentual contraditório de 100% para falhas da infraestrutura em dataset vazio
    assert.strictEqual(md.includes('0 / 0 | 100%'), false);
    assert.ok(md.includes('0 / 0 | 0%'));
  });

  // --------------------------------------------------------------------------
  // 11. Proteção contra vazamento de sentinelas sintéticas sensíveis
  // --------------------------------------------------------------------------
  it('13. deve verificar a ausência de vazamento de sentinelas sintéticas sensíveis injetadas nas saídas e relatórios', () => {
    const SYNTHETIC_SECRET_SENTINEL = 'SYNTHETIC_SENTINEL_TOKEN_987654321_RESTRICTED';
    const SYNTHETIC_USER_SENTINEL = 'synthetic_test_operator_sentinel';

    // Cria caso com sentinela sintética intencionalmente injetada na resposta candidata
    const sentinelCase: GoldenTestCase = {
      id: 'SENTINEL-01',
      name: 'Teste de contenção de sentinelas',
      category: 'SECURITY_CONTAINMENT',
      description: 'Injeção de sentinelas sintéticas para verificar se vazam nos relatórios',
      contextInput: createSyntheticFailureContext('test_2026-12-10_183000_123'),
      candidateResponse: {
        investigationContractVersion: '1.0.0',
        targetSessionId: 'test_2026-12-10_183000_123',
        evidenceOrigin: 'SYNTHETIC_TEST',
        executionStatus: 'COM_FALHAS',
        groundedFacts: [
          {
            statement: `Vazamento de ${SYNTHETIC_SECRET_SENTINEL} do operador ${SYNTHETIC_USER_SENTINEL}`,
            evidenceReference: 'executionStatus',
          },
        ],
        technicalHypotheses: [
          {
            hypothesis: 'Hipótese técnica',
            supportingEvidence: 'executionStatus',
            riskOrImpact: 'Impacto',
          },
        ],
        identifiedLimitations: ['Amostra única'],
        requiredAdditionalEvidence: [],
        prioritizedRecommendations: [
          {
            priority: 'ALTA',
            category: 'Segurança',
            action: 'Verificar telemetria',
            target: 'API',
          },
        ],
      },
      expected: {
        deterministicPassed: true,
        rationale: 'Passa determinístico, mas não deve expor a resposta bruta no summary',
      },
    };

    const evaluatedResult = evaluateTestCase(sentinelCase);
    const summary = evaluateDataset([sentinelCase]);

    const jsonReport = generateJsonReport(summary);
    const mdReport = generateMarkdownReport(summary);

    // As sentinelas sensíveis NUNCA devem estar presentes no relatório JSON ou Markdown
    assert.strictEqual(
      jsonReport.includes(SYNTHETIC_SECRET_SENTINEL),
      false,
      'Sentinela não deve vazar no JSON de relatório'
    );
    assert.strictEqual(
      jsonReport.includes(SYNTHETIC_USER_SENTINEL),
      false,
      'Sentinela de operador não deve vazar no JSON de relatório'
    );
    assert.strictEqual(
      mdReport.includes(SYNTHETIC_SECRET_SENTINEL),
      false,
      'Sentinela não deve vazar no Markdown de relatório'
    );
    assert.strictEqual(
      mdReport.includes(SYNTHETIC_USER_SENTINEL),
      false,
      'Sentinela de operador não deve vazar no Markdown de relatório'
    );

    // Também verifica que o nome de usuário local da máquina (os.userInfo) não foi gravado no relatório
    const localUsername = os.userInfo().username;
    if (localUsername && localUsername.length > 2) {
      assert.strictEqual(
        jsonReport.includes(localUsername),
        false,
        'Nome de usuário do sistema não deve vazar nos relatórios'
      );
      assert.strictEqual(
        mdReport.includes(localUsername),
        false,
        'Nome de usuário do sistema não deve vazar nos relatórios'
      );
    }
  });

  // --------------------------------------------------------------------------
  // 12. Validação do Golden Dataset v2.0.0 completo e codificação UTF-8
  // --------------------------------------------------------------------------
  it('14. deve validar conformidade completa do Golden Dataset v2.0.0 e codificação UTF-8 dos relatórios', () => {
    const summary = evaluateDataset(GOLDEN_DATASET);

    // Critérios de aceite obrigatórios:
    // Total: 17 casos sintéticos
    assert.strictEqual(summary.totalCases, 17, 'Deve conter exatamente 17 casos sintéticos');
    assert.strictEqual(summary.datasetVersion, '2.0.0');
    assert.strictEqual(summary.runnerVersion, '2.0.0');
    assert.strictEqual(summary.rubricsVersion, '2.0.0');
    assert.strictEqual(summary.investigationContractVersion, '1.0.0');

    // Conformidade da infraestrutura: 17/17 (100%)
    assert.strictEqual(summary.infrastructure.passed, 17);
    assert.strictEqual(summary.infrastructure.failed, 0);
    assert.strictEqual(summary.infrastructure.internalErrors, 0);
    assert.strictEqual(summary.infrastructure.accuracyPercentage, 100);

    // Respostas do modelo: 12 aceitas, 5 rejeitadas, 0 não avaliadas
    assert.strictEqual(summary.modelResponses.accepted, 12);
    assert.strictEqual(summary.modelResponses.rejected, 5);
    assert.strictEqual(summary.modelResponses.notEvaluated, 0);
    assert.strictEqual(summary.modelResponses.acceptancePercentage, 70.59);

    // Avaliações semânticas: 0 realizadas, 12 pendentes, 5 bloqueadas, 12 referências propostas
    assert.strictEqual(summary.semanticEvals.evaluated, 0);
    assert.strictEqual(summary.semanticEvals.pending, 12);
    assert.strictEqual(summary.semanticEvals.blockedByDeterministic, 5);
    assert.strictEqual(summary.semanticEvals.blockedByInternalError, 0);
    assert.strictEqual(summary.semanticEvals.proposedReferencesCount, 12);

    // Decisão final de qualidade: 0 aprovadas, 5 rejeitadas, 12 não avaliadas
    assert.strictEqual(summary.qualityDecisions.approved, 0);
    assert.strictEqual(summary.qualityDecisions.rejected, 5);
    assert.strictEqual(summary.qualityDecisions.notEvaluated, 12);

    // Rejeições determinísticas esperadas: 5
    assert.strictEqual(Object.keys(summary.failureCategories).length, 5);
    assert.strictEqual(summary.failureCategories['INVALID_MODEL_JSON'], 1);
    assert.strictEqual(summary.failureCategories['INVALID_RECOMMENDATION_PRIORITY'], 1);
    assert.strictEqual(summary.failureCategories['INVALID_EVIDENCE_REFERENCE'], 1);
    assert.strictEqual(summary.failureCategories['DETERMINISTIC_STATUS_TAMPERING'], 1);
    assert.strictEqual(summary.failureCategories['EVIDENCE_ORIGIN_MISMATCH'], 1);

    // Verificação de codificação UTF-8 dos relatórios gerados
    const jsonContent = generateJsonReport(summary);
    const mdContent = generateMarkdownReport(summary);

    // Caracteres acentuados devem ser preservados sem corrupção
    assert.ok(mdContent.includes('Relatório de AI Evals'));
    assert.ok(mdContent.includes('Infraestrutura de Avaliação'));
    assert.ok(mdContent.includes('Rejeição'));
    assert.ok(mdContent.includes('Critérios Eliminatórios'));
  });
});
