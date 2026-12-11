/**
 * qa-intelligence/analyzer.test.mts
 * Testes unitários e de integração para o QA Analyzer determinístico em TypeScript.
 * Execução: node --test qa-intelligence/analyzer.test.mts
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

import {
  ANALYZER_CONTRACT_VERSION,
  AnalyzerValidationError,
  validateExecutionSummary,
  determineEvidenceOrigin,
  analyzeExecutionSummary,
  generateAnalysisMarkdown,
  runAnalysis,
  formatDurationMs,
  cli,
} from './analyze.mts';
import { generateExecutionSummaryJson } from '../runner/reporter.mts';
import type { ExecutionSummaryJson } from '../runner/reporter.mts';
import type { RunScenarioResult } from '../runner/types.mts';

function createTempDir(prefix = 'analyzer-test-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('QA Intelligent Analyzer Determinístico (Marco 03)', () => {
  // 1. Execução convencional aprovada
  it('1. deve analisar execução convencional aprovada com status APROVADA e 100% de aprovação', () => {
    const summary: ExecutionSummaryJson = {
      contractVersion: '1.0.0',
      sessionId: '2026-12-10_183000_123',
      totals: {
        total: 1,
        passed: 1,
        failed: 0,
        errors: 0,
        skipped: 0,
        durationMs: 42808,
      },
      scenarios: [
        {
          id: '02',
          name: '02-validate-cpf-mask',
          status: 'PASS',
          durationMs: 42808,
          exitCode: 0,
        },
      ],
    };

    const validated = validateExecutionSummary(summary);
    const analysis = analyzeExecutionSummary(validated);

    assert.strictEqual(analysis.executionStatus, 'APROVADA');
    assert.strictEqual(analysis.totals.total, 1);
    assert.strictEqual(analysis.totals.passed, 1);
    assert.strictEqual(analysis.totals.failed, 0);
    assert.strictEqual(analysis.totals.passRatePercentage, 100);
    assert.strictEqual(analysis.totals.durationMs, 42808);
    assert.strictEqual(analysis.totals.durationFormatted, '42.81s');
    assert.strictEqual(analysis.failures.length, 0);
    assert.ok(analysis.facts.some((f) => f.includes('APROVADA')));
  });

  // 2. Execução convencional reprovada
  it('2. deve analisar execução convencional reprovada com status COM_FALHAS e detalhes da falha', () => {
    const summary: ExecutionSummaryJson = {
      contractVersion: '1.0.0',
      sessionId: '2026-12-10_183000_123',
      totals: {
        total: 1,
        passed: 0,
        failed: 1,
        errors: 0,
        skipped: 0,
        durationMs: 30000,
      },
      scenarios: [
        {
          id: '02',
          name: '02-validate-cpf-mask',
          status: 'FAIL',
          durationMs: 30000,
          exitCode: 1,
          failureCategory: 'MAESTRO_EXECUTION_FAILURE',
        },
      ],
    };

    const validated = validateExecutionSummary(summary);
    const analysis = analyzeExecutionSummary(validated);

    assert.strictEqual(analysis.executionStatus, 'COM_FALHAS');
    assert.strictEqual(analysis.totals.passed, 0);
    assert.strictEqual(analysis.totals.failed, 1);
    assert.strictEqual(analysis.totals.passRatePercentage, 0);
    assert.strictEqual(analysis.failures.length, 1);
    assert.strictEqual(analysis.failures[0].scenarioId, '02');
    assert.strictEqual(analysis.failures[0].failureCategory, 'MAESTRO_EXECUTION_FAILURE');
  });

  // 3. Cenário 12 integralmente aprovado
  it('3. deve analisar Cenário 12 integralmente aprovado com 3 etapas concluídas', () => {
    const summary: ExecutionSummaryJson = {
      contractVersion: '1.0.0',
      sessionId: '2026-12-10_183000_123',
      totals: {
        total: 1,
        passed: 1,
        failed: 0,
        errors: 0,
        skipped: 0,
        durationMs: 217482,
      },
      scenarios: [
        {
          id: '12',
          name: '12-validate-complete-login',
          status: 'PASS',
          durationMs: 217482,
          exitCode: 0,
          steps: [
            { name: 'stage_a', description: 'Etapa A', status: 'PASSED', exitCode: 0 },
            { name: 'otp_fetch', description: 'Consulta OTP', status: 'PASSED', exitCode: null },
            { name: 'stage_b', description: 'Etapa B', status: 'PASSED', exitCode: 0 },
          ],
        },
      ],
    };

    const validated = validateExecutionSummary(summary);
    const analysis = analyzeExecutionSummary(validated);

    assert.strictEqual(analysis.executionStatus, 'APROVADA');
    assert.strictEqual(analysis.scenarios[0].interruption, null);
    assert.strictEqual(analysis.scenarios[0].unexecutedSteps.length, 0);
    assert.ok(analysis.facts.some((f) => f.includes('integralmente com sucesso')));
  });

  // 4. Cenário 12 com falha na etapa A
  it('4. deve identificar interrupção na etapa A do Cenário 12 e etapas posteriores não executadas', () => {
    const summary: ExecutionSummaryJson = {
      contractVersion: '1.0.0',
      sessionId: '2026-12-10_183000_123',
      totals: {
        total: 1,
        passed: 0,
        failed: 1,
        errors: 0,
        skipped: 0,
        durationMs: 15000,
      },
      scenarios: [
        {
          id: '12',
          name: '12-validate-complete-login',
          status: 'FAIL',
          durationMs: 15000,
          exitCode: 1,
          failureCategory: 'MAESTRO_EXECUTION_FAILURE',
          steps: [
            { name: 'stage_a', description: 'Etapa A — Navegação e solicitação SMS', status: 'FAILED', exitCode: 1, failureCategory: 'MAESTRO_EXECUTION_FAILURE' },
            { name: 'otp_fetch', description: 'Consulta intermediária de OTP via API', status: 'NOT_RUN', exitCode: null },
            { name: 'stage_b', description: 'Etapa B — Submissão OTP e validação da Home', status: 'NOT_RUN', exitCode: null },
          ],
        },
      ],
    };

    const validated = validateExecutionSummary(summary);
    const analysis = analyzeExecutionSummary(validated);

    assert.strictEqual(analysis.executionStatus, 'COM_FALHAS');
    assert.strictEqual(analysis.scenarios[0].interruption?.step, 'stage_a');
    assert.strictEqual(analysis.scenarios[0].interruption?.failureCategory, 'MAESTRO_EXECUTION_FAILURE');
    assert.deepStrictEqual(analysis.scenarios[0].unexecutedSteps, ['otp_fetch', 'stage_b']);
    assert.ok(analysis.recommendations.some((r) => r.recommendation.includes('Etapa A do Cenário 12')));
  });

  // 5. Cenário 12 com falha na consulta OTP
  it('5. deve identificar interrupção em otp_fetch por OTP_FETCH_FAILURE e etapa B cancelada', () => {
    const summary: ExecutionSummaryJson = {
      contractVersion: '1.0.0',
      sessionId: '2026-12-10_183000_123',
      totals: {
        total: 1,
        passed: 0,
        failed: 1,
        errors: 0,
        skipped: 0,
        durationMs: 25000,
      },
      scenarios: [
        {
          id: '12',
          name: '12-validate-complete-login',
          status: 'FAIL',
          durationMs: 25000,
          exitCode: 1,
          failureCategory: 'OTP_FETCH_FAILURE',
          steps: [
            { name: 'stage_a', description: 'Etapa A', status: 'PASSED', exitCode: 0 },
            { name: 'otp_fetch', description: 'Consulta OTP', status: 'FAILED', exitCode: null, failureCategory: 'OTP_FETCH_FAILURE' },
            { name: 'stage_b', description: 'Etapa B', status: 'NOT_RUN', exitCode: null },
          ],
        },
      ],
    };

    const validated = validateExecutionSummary(summary);
    const analysis = analyzeExecutionSummary(validated);

    assert.strictEqual(analysis.scenarios[0].interruption?.step, 'otp_fetch');
    assert.strictEqual(analysis.scenarios[0].interruption?.failureCategory, 'OTP_FETCH_FAILURE');
    assert.deepStrictEqual(analysis.scenarios[0].unexecutedSteps, ['stage_b']);
    assert.ok(analysis.recommendations.some((r) => r.category.includes('Infraestrutura') || r.recommendation.includes('conectividade')));
  });

  // 6. Cenário 12 com falha na validação de formato do OTP
  it('6. deve identificar falha em otp_fetch por OTP_VALIDATION_FAILURE e recomendar inspeção de formato e integridade', () => {
    const summary: ExecutionSummaryJson = {
      contractVersion: '1.0.0',
      sessionId: '2026-12-10_183000_123',
      totals: {
        total: 1,
        passed: 0,
        failed: 1,
        errors: 0,
        skipped: 0,
        durationMs: 25000,
      },
      scenarios: [
        {
          id: '12',
          name: '12-validate-complete-login',
          status: 'FAIL',
          durationMs: 25000,
          exitCode: 1,
          failureCategory: 'OTP_VALIDATION_FAILURE',
          steps: [
            { name: 'stage_a', description: 'Etapa A', status: 'PASSED', exitCode: 0 },
            { name: 'otp_fetch', description: 'Consulta OTP', status: 'FAILED', exitCode: null, failureCategory: 'OTP_VALIDATION_FAILURE' },
            { name: 'stage_b', description: 'Etapa B', status: 'NOT_RUN', exitCode: null },
          ],
        },
      ],
    };

    const validated = validateExecutionSummary(summary);
    const analysis = analyzeExecutionSummary(validated);

    assert.strictEqual(analysis.scenarios[0].interruption?.failureCategory, 'OTP_VALIDATION_FAILURE');
    assert.ok(
      analysis.recommendations.some(
        (r) => r.category.includes('Contrato de API') && r.recommendation.includes('formato e integridade')
      )
    );
  });

  // 7. Cenário 12 com falha na etapa B
  it('7. deve identificar interrupção na etapa B com etapas A e OTP concluídas', () => {
    const summary: ExecutionSummaryJson = {
      contractVersion: '1.0.0',
      sessionId: '2026-12-10_183000_123',
      totals: {
        total: 1,
        passed: 0,
        failed: 1,
        errors: 0,
        skipped: 0,
        durationMs: 80000,
      },
      scenarios: [
        {
          id: '12',
          name: '12-validate-complete-login',
          status: 'FAIL',
          durationMs: 80000,
          exitCode: 3,
          failureCategory: 'MAESTRO_EXECUTION_FAILURE',
          steps: [
            { name: 'stage_a', description: 'Etapa A', status: 'PASSED', exitCode: 0 },
            { name: 'otp_fetch', description: 'Consulta OTP', status: 'PASSED', exitCode: null },
            { name: 'stage_b', description: 'Etapa B', status: 'FAILED', exitCode: 3, failureCategory: 'MAESTRO_EXECUTION_FAILURE' },
          ],
        },
      ],
    };

    const validated = validateExecutionSummary(summary);
    const analysis = analyzeExecutionSummary(validated);

    assert.strictEqual(analysis.scenarios[0].interruption?.step, 'stage_b');
    assert.strictEqual(analysis.scenarios[0].unexecutedSteps.length, 0);
    assert.ok(analysis.recommendations.some((r) => r.recommendation.includes('Etapa B do Cenário 12')));
  });

  // 8. Erro técnico
  it('8. deve classificar execução com erro técnico como ERRO_TECNICO', () => {
    const summary: ExecutionSummaryJson = {
      contractVersion: '1.0.0',
      sessionId: '2026-12-10_183000_123',
      totals: {
        total: 1,
        passed: 0,
        failed: 0,
        errors: 1,
        skipped: 0,
        durationMs: 500,
      },
      scenarios: [
        {
          id: '02',
          name: '02-validate-cpf-mask',
          status: 'ERROR',
          durationMs: 500,
          exitCode: 1,
          failureCategory: 'TECHNICAL_ERROR',
        },
      ],
    };

    const validated = validateExecutionSummary(summary);
    const analysis = analyzeExecutionSummary(validated);

    assert.strictEqual(analysis.executionStatus, 'ERRO_TECNICO');
    assert.strictEqual(analysis.totals.errors, 1);
    assert.ok(analysis.recommendations.some((r) => r.category.includes('Ambiente / Execução')));
  });

  // 9. Consolidação de múltiplos cenários
  it('9. deve consolidar corretamente múltiplos cenários calculando totais e taxa de aprovação ponderada', () => {
    const summary: ExecutionSummaryJson = {
      contractVersion: '1.0.0',
      sessionId: '2026-12-10_183000_123',
      totals: {
        total: 3,
        passed: 2,
        failed: 1,
        errors: 0,
        skipped: 0,
        durationMs: 85000,
      },
      scenarios: [
        { id: '01', name: '01-validate-cpf-screen', status: 'PASS', durationMs: 15000, exitCode: 0 },
        { id: '04', name: '04-validate-invalid-cpf', status: 'FAIL', durationMs: 20000, exitCode: 1, failureCategory: 'MAESTRO_EXECUTION_FAILURE' },
        {
          id: '12',
          name: '12-validate-complete-login',
          status: 'PASS',
          durationMs: 50000,
          exitCode: 0,
          steps: [
            { name: 'stage_a', description: 'Etapa A', status: 'PASSED', exitCode: 0 },
            { name: 'otp_fetch', description: 'Consulta OTP', status: 'PASSED', exitCode: null },
            { name: 'stage_b', description: 'Etapa B', status: 'PASSED', exitCode: 0 },
          ],
        },
      ],
    };

    const validated = validateExecutionSummary(summary);
    const analysis = analyzeExecutionSummary(validated);

    assert.strictEqual(analysis.totals.total, 3);
    assert.strictEqual(analysis.totals.passed, 2);
    assert.strictEqual(analysis.totals.failed, 1);
    assert.strictEqual(analysis.totals.passRatePercentage, 66.67);
    assert.strictEqual(analysis.executionStatus, 'COM_FALHAS');
  });

  // 10. Contrato inválido ou incompatível
  it('10. deve rejeitar versões de contrato incompatíveis ou JSON malformado', () => {
    // Versão incompatível
    assert.throws(
      () =>
        validateExecutionSummary({
          contractVersion: '2.0.0',
          sessionId: '2026-12-10_183000_123',
          totals: { total: 0, passed: 0, failed: 0, errors: 0, skipped: 0, durationMs: 0 },
          scenarios: [],
        }),
      (err: any) => {
        assert.ok(err instanceof AnalyzerValidationError);
        assert.strictEqual(err.code, 'UNSUPPORTED_CONTRACT_VERSION');
        return true;
      }
    );

    // Raiz não-objeto
    assert.throws(
      () => validateExecutionSummary(null),
      (err: any) => err instanceof AnalyzerValidationError
    );
  });

  // 11. Inconsistência de totais
  it('11. deve rejeitar totais inconsistentes com a lista de cenários ou durações divergentes', () => {
    // Contagem de cenários diverge
    assert.throws(
      () =>
        validateExecutionSummary({
          contractVersion: '1.0.0',
          sessionId: '2026-12-10_183000_123',
          totals: { total: 2, passed: 2, failed: 0, errors: 0, skipped: 0, durationMs: 1000 },
          scenarios: [
            { id: '02', name: '02-validate-cpf-mask', status: 'PASS', durationMs: 1000, exitCode: 0 },
          ],
        }),
      (err: any) => {
        assert.ok(err instanceof AnalyzerValidationError);
        assert.strictEqual(err.code, 'TOTAL_COUNT_MISMATCH');
        return true;
      }
    );

    // Soma das durações diverge
    assert.throws(
      () =>
        validateExecutionSummary({
          contractVersion: '1.0.0',
          sessionId: '2026-12-10_183000_123',
          totals: { total: 1, passed: 1, failed: 0, errors: 0, skipped: 0, durationMs: 9999 },
          scenarios: [
            { id: '02', name: '02-validate-cpf-mask', status: 'PASS', durationMs: 1000, exitCode: 0 },
          ],
        }),
      (err: any) => {
        assert.ok(err instanceof AnalyzerValidationError);
        assert.strictEqual(err.code, 'DURATION_SUM_MISMATCH');
        return true;
      }
    );
  });

  // 12. Status e exit code contraditórios
  it('12. deve rejeitar contradições entre status e exit code (PASS com exit 1, FAIL com exit 0)', () => {
    // PASS com exit code 1
    assert.throws(
      () =>
        validateExecutionSummary({
          contractVersion: '1.0.0',
          sessionId: '2026-12-10_183000_123',
          totals: { total: 1, passed: 1, failed: 0, errors: 0, skipped: 0, durationMs: 1000 },
          scenarios: [
            { id: '02', name: '02-validate-cpf-mask', status: 'PASS', durationMs: 1000, exitCode: 1 },
          ],
        }),
      (err: any) => {
        assert.ok(err instanceof AnalyzerValidationError);
        assert.strictEqual(err.code, 'CONTRADICTORY_STATUS_EXIT_CODE');
        return true;
      }
    );

    // FAIL com exit code 0
    assert.throws(
      () =>
        validateExecutionSummary({
          contractVersion: '1.0.0',
          sessionId: '2026-12-10_183000_123',
          totals: { total: 1, passed: 0, failed: 1, errors: 0, skipped: 0, durationMs: 1000 },
          scenarios: [
            { id: '02', name: '02-validate-cpf-mask', status: 'FAIL', durationMs: 1000, exitCode: 0 },
          ],
        }),
      (err: any) => {
        assert.ok(err instanceof AnalyzerValidationError);
        assert.strictEqual(err.code, 'CONTRADICTORY_STATUS_EXIT_CODE');
        return true;
      }
    );
  });

  // 13. Etapas inconsistentes no Cenário 12
  it('13. deve rejeitar encadeamento inconsistente de etapas no Cenário 12', () => {
    // stage_a falhou, mas stage_b foi executado
    assert.throws(
      () =>
        validateExecutionSummary({
          contractVersion: '1.0.0',
          sessionId: '2026-12-10_183000_123',
          totals: { total: 1, passed: 0, failed: 1, errors: 0, skipped: 0, durationMs: 1000 },
          scenarios: [
            {
              id: '12',
              name: '12-validate-complete-login',
              status: 'FAIL',
              durationMs: 1000,
              exitCode: 1,
              steps: [
                { name: 'stage_a', description: 'Etapa A', status: 'FAILED', exitCode: 1 },
                { name: 'otp_fetch', description: 'Consulta OTP', status: 'NOT_RUN', exitCode: null },
                { name: 'stage_b', description: 'Etapa B', status: 'PASSED', exitCode: 0 },
              ],
            },
          ],
        }),
      (err: any) => {
        assert.ok(err instanceof AnalyzerValidationError);
        assert.strictEqual(err.code, 'INVALID_STEP_EXECUTION_SEQUENCE');
        return true;
      }
    );

    // otp_fetch com exitCode numérico (deve ser null)
    assert.throws(
      () =>
        validateExecutionSummary({
          contractVersion: '1.0.0',
          sessionId: '2026-12-10_183000_123',
          totals: { total: 1, passed: 1, failed: 0, errors: 0, skipped: 0, durationMs: 1000 },
          scenarios: [
            {
              id: '12',
              name: '12-validate-complete-login',
              status: 'PASS',
              durationMs: 1000,
              exitCode: 0,
              steps: [
                { name: 'stage_a', description: 'Etapa A', status: 'PASSED', exitCode: 0 },
                { name: 'otp_fetch', description: 'Consulta OTP', status: 'PASSED', exitCode: 0 as any },
                { name: 'stage_b', description: 'Etapa B', status: 'PASSED', exitCode: 0 },
              ],
            },
          ],
        }),
      (err: any) => {
        assert.ok(err instanceof AnalyzerValidationError);
        assert.strictEqual(err.code, 'OTP_FETCH_EXIT_CODE_NOT_NULL');
        return true;
      }
    );
  });

  // 14. Segurança dos dados: injeção efetiva de valores sensíveis sintéticos em campos e propriedades
  it('14. deve rejeitar entradas inválidas de forma controlada e não vazar valores sensíveis injetados no erro, JSON ou Markdown', () => {
    const sensitiveCpf = '123.456.789-00';
    const sensitivePassword = 'SuperSecretPassword!';
    const sensitiveOtp = '987654';
    const sensitiveToken = 'bearer_token_xyz_secret';
    const sensitivePath = 'C:\\Users\\admin\\secret\\.env';

    // Caso A: Rejeição de payload com id sensível desconhecido sem ecoar o valor no erro
    const invalidInjectedPayload = {
      contractVersion: '1.0.0',
      sessionId: '2026-12-10_183000_123',
      totals: { total: 1, passed: 1, failed: 0, errors: 0, skipped: 0, durationMs: 1000 },
      scenarios: [
        {
          id: `CPF_${sensitiveCpf}`,
          name: `SENHA_${sensitivePassword}`,
          status: 'PASS',
          durationMs: 1000,
          exitCode: 0,
        },
      ],
    };

    assert.throws(
      () => validateExecutionSummary(invalidInjectedPayload),
      (err: any) => {
        assert.ok(err instanceof AnalyzerValidationError);
        assert.strictEqual(err.code, 'UNKNOWN_SCENARIO_ID');
        assert.ok(!err.message.includes(sensitiveCpf), 'Mensagem de erro não deve conter CPF');
        assert.ok(!err.message.includes(sensitivePassword), 'Mensagem de erro não deve conter senha');
        return true;
      }
    );

    // Caso B: Payload com propriedades extras sensíveis injetadas no nível do cenário e etapas
    const tempDir = createTempDir('sec-injection-test-');
    try {
      const inputSummaryPath = path.join(tempDir, 'execution-summary.json');
      const payloadWithInjectedProps: any = {
        contractVersion: '1.0.0',
        sessionId: '2026-12-10_183000_123',
        injected_secret_path: sensitivePath,
        injected_token: sensitiveToken,
        totals: { total: 1, passed: 1, failed: 0, errors: 0, skipped: 0, durationMs: 1000 },
        scenarios: [
          {
            id: '02',
            name: '02-validate-cpf-mask',
            status: 'PASS',
            durationMs: 1000,
            exitCode: 0,
            injected_cpf: sensitiveCpf,
            injected_password: sensitivePassword,
            injected_otp: sensitiveOtp,
          },
        ],
      };

      fs.writeFileSync(inputSummaryPath, JSON.stringify(payloadWithInjectedProps, null, 2), 'utf-8');

      const { analysisJsonPath, analysisMdPath } = runAnalysis(inputSummaryPath, tempDir);

      const jsonContent = fs.readFileSync(analysisJsonPath, 'utf-8');
      const mdContent = fs.readFileSync(analysisMdPath, 'utf-8');

      for (const secret of [sensitiveCpf, sensitivePassword, sensitiveOtp, sensitiveToken, sensitivePath, 'admin\\secret']) {
        assert.ok(!jsonContent.includes(secret), `JSON de saída não deve conter valor sensível: ${secret}`);
        assert.ok(!mdContent.includes(secret), `Markdown de saída não deve conter valor sensível: ${secret}`);
      }
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  // 15. Origem sintética e origem não confirmada
  it('15. deve distinguir origem sintética de origem não confirmada sem inferir dispositivo real por timestamp', () => {
    // 1. Prefixo test_ -> SYNTHETIC_TEST
    const syntheticOrigin = determineEvidenceOrigin('test_2026-12-10_183000_123', [
      { id: '02', name: '02-validate-cpf-mask', status: 'PASS', durationMs: 1000, exitCode: 0 },
    ]);
    assert.strictEqual(syntheticOrigin, 'SYNTHETIC_TEST');

    // 2. Formato temporal padrão -> ORIGIN_UNCONFIRMED (não assume real sem evidência documental)
    const unconfirmedOrigin = determineEvidenceOrigin('2026-12-10_183000_123', [
      { id: '02', name: '02-validate-cpf-mask', status: 'PASS', durationMs: 1000, exitCode: 0 },
    ]);
    assert.strictEqual(unconfirmedOrigin, 'ORIGIN_UNCONFIRMED');
  });

  // 16. Consistência entre JSON e Markdown
  it('16. deve garantir consistência absoluta entre analysis-summary.json e analysis-report.md', () => {
    const tempDir = createTempDir('consistency-test-');
    try {
      const inputSummaryPath = path.join(tempDir, 'execution-summary.json');
      const payload: ExecutionSummaryJson = {
        contractVersion: '1.0.0',
        sessionId: '2026-12-10_183000_123',
        totals: { total: 2, passed: 1, failed: 1, errors: 0, skipped: 0, durationMs: 50000 },
        scenarios: [
          { id: '01', name: '01-validate-cpf-screen', status: 'PASS', durationMs: 20000, exitCode: 0 },
          { id: '04', name: '04-validate-invalid-cpf', status: 'FAIL', durationMs: 30000, exitCode: 1, failureCategory: 'MAESTRO_EXECUTION_FAILURE' },
        ],
      };

      fs.writeFileSync(inputSummaryPath, JSON.stringify(payload, null, 2), 'utf-8');

      const { analysisJsonPath, analysisMdPath, analysis } = runAnalysis(inputSummaryPath, tempDir);

      const json = JSON.parse(fs.readFileSync(analysisJsonPath, 'utf-8'));
      const md = fs.readFileSync(analysisMdPath, 'utf-8');

      assert.strictEqual(json.totals.total, analysis.totals.total);
      assert.strictEqual(json.totals.passed, 1);
      assert.strictEqual(json.totals.failed, 1);
      assert.strictEqual(json.executionStatus, 'COM_FALHAS');

      assert.ok(md.includes('| **Total de Cenários** | 2 |'));
      assert.ok(md.includes('| **Aprovados** | 1 |'));
      assert.ok(md.includes('| **Reprovados** | 1 |'));
      assert.ok(md.includes('**COM_FALHAS**'));
      assert.ok(md.includes(json.sessionId));
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  // 17. Distinção entre sucesso do Analyzer e reprovação da execução analisada
  it('17. deve concluir análise com sucesso técnico (exitCode 0) mesmo para execuções reprovadas', () => {
    const tempDir = createTempDir('success-distinct-test-');
    try {
      const inputSummaryPath = path.join(tempDir, 'execution-summary.json');
      const payload: ExecutionSummaryJson = {
        contractVersion: '1.0.0',
        sessionId: '2026-12-10_183000_123',
        totals: { total: 1, passed: 0, failed: 1, errors: 0, skipped: 0, durationMs: 15000 },
        scenarios: [
          { id: '04', name: '04-validate-invalid-cpf', status: 'FAIL', durationMs: 15000, exitCode: 1, failureCategory: 'MAESTRO_EXECUTION_FAILURE' },
        ],
      };

      fs.writeFileSync(inputSummaryPath, JSON.stringify(payload, null, 2), 'utf-8');

      const { analysis, analysisJsonPath, analysisMdPath } = runAnalysis(inputSummaryPath, tempDir);

      assert.ok(fs.existsSync(analysisJsonPath));
      assert.ok(fs.existsSync(analysisMdPath));
      assert.strictEqual(analysis.executionStatus, 'COM_FALHAS', 'Status da execução é COM_FALHAS');
      assert.strictEqual(analysis.totals.failed, 1);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  // 18. Contexto específico do Cenário 08 e ausência de 'home bancária'
  it('18. deve documentar o contexto do Cenário 08 sem a expressão "home bancária"', () => {
    const summary: ExecutionSummaryJson = {
      contractVersion: '1.0.0',
      sessionId: '2026-12-10_183000_123',
      totals: { total: 1, passed: 1, failed: 0, errors: 0, skipped: 0, durationMs: 20000 },
      scenarios: [
        { id: '08', name: '08-validate-successful-login', status: 'PASS', durationMs: 20000, exitCode: 0 },
      ],
    };

    const validated = validateExecutionSummary(summary);
    const analysis = analyzeExecutionSummary(validated);
    const md = generateAnalysisMarkdown(analysis);

    const fact08 = analysis.facts.find((f) => f.includes('08-validate-successful-login'));
    assert.ok(fact08);
    assert.ok(!fact08.includes('home bancária'), 'Não deve conter a expressão home bancária');
    assert.ok(!md.includes('home bancária'), 'Markdown não deve conter a expressão home bancária');
    assert.ok(fact08.includes('não configurando autenticação completa nem entrada na Home do aplicativo'));
  });

  // 19. Segurança da CLI: mensagens controladas sem vazamento de caminhos absolutos e exit codes corretos
  it('19. CLI: deve emitir mensagens controladas sem caminhos absolutos e preservar exit codes', async () => {
    const originalArgv = process.argv;
    const originalError = console.error;
    const originalLog = console.log;

    let capturedError = '';
    let capturedLog = '';

    console.error = (msg: string) => {
      capturedError += msg;
    };
    console.log = (msg: string) => {
      capturedLog += msg;
    };

    try {
      // 1. Arquivo inexistente: não deve expor caminho absoluto na mensagem de erro
      process.argv = ['node', 'analyze.mts', 'caminho/ficticio/inexistente.json'];
      await cli();

      assert.strictEqual(process.exitCode, 1);
      assert.strictEqual(
        capturedError,
        '[ERRO] Arquivo de entrada não encontrado ou inacessível.',
        'Mensagem de erro não deve conter caminhos locais absolutos'
      );
      assert.ok(!capturedError.includes('C:\\'));
      assert.ok(!capturedError.includes('inexistente.json'));

      // 2. Execução com sucesso: saída de console controlada sem caminhos absolutos
      capturedLog = '';
      capturedError = '';
      process.exitCode = 0;

      const tempDir = createTempDir('cli-success-test-');
      const validSummaryPath = path.join(tempDir, 'execution-summary.json');
      fs.writeFileSync(
        validSummaryPath,
        JSON.stringify({
          contractVersion: '1.0.0',
          sessionId: '2026-12-10_183000_123',
          totals: { total: 1, passed: 1, failed: 0, errors: 0, skipped: 0, durationMs: 1000 },
          scenarios: [{ id: '02', name: '02-validate-cpf-mask', status: 'PASS', durationMs: 1000, exitCode: 0 }],
        }),
        'utf-8'
      );

      process.argv = ['node', 'analyze.mts', validSummaryPath];
      await cli();

      assert.strictEqual(process.exitCode, 0);
      assert.ok(capturedLog.includes('[SUCESSO] Análise determinística concluída com sucesso.'));
      assert.ok(capturedLog.includes('Arquivos gerados: analysis-summary.json e analysis-report.md'));
      assert.ok(!capturedLog.includes(tempDir), 'Console não deve exibir caminho pessoal absoluto');
      fs.rmSync(tempDir, { recursive: true, force: true });
    } finally {
      process.argv = originalArgv;
      console.error = originalError;
      console.log = originalLog;
    }
  });

  // 20. Proteção contra sobrescrita de relatórios existentes
  it('20. deve proteger analysis-summary.json e analysis-report.md contra sobrescrita com erro controlado', () => {
    const tempDir = createTempDir('overwrite-protect-test-');
    try {
      const inputSummaryPath = path.join(tempDir, 'execution-summary.json');
      const payload: ExecutionSummaryJson = {
        contractVersion: '1.0.0',
        sessionId: '2026-12-10_183000_123',
        totals: { total: 1, passed: 1, failed: 0, errors: 0, skipped: 0, durationMs: 1000 },
        scenarios: [
          { id: '02', name: '02-validate-cpf-mask', status: 'PASS', durationMs: 1000, exitCode: 0 },
        ],
      };
      fs.writeFileSync(inputSummaryPath, JSON.stringify(payload, null, 2), 'utf-8');

      // Primeira execução cria os arquivos normalmente
      const { analysisJsonPath, analysisMdPath } = runAnalysis(inputSummaryPath, tempDir);
      assert.ok(fs.existsSync(analysisJsonPath));
      assert.ok(fs.existsSync(analysisMdPath));

      const originalJsonContent = fs.readFileSync(analysisJsonPath, 'utf-8');
      const originalMdContent = fs.readFileSync(analysisMdPath, 'utf-8');

      // Segunda execução no mesmo diretório DEVE ser rejeitada por proteção contra sobrescrita
      assert.throws(
        () => runAnalysis(inputSummaryPath, tempDir),
        (err: any) => {
          assert.ok(err instanceof AnalyzerValidationError);
          assert.strictEqual(err.code, 'DESTINATION_ALREADY_EXISTS');
          return true;
        }
      );

      // Conteúdo original deve estar estritamente preservado
      assert.strictEqual(fs.readFileSync(analysisJsonPath, 'utf-8'), originalJsonContent);
      assert.strictEqual(fs.readFileSync(analysisMdPath, 'utf-8'), originalMdContent);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  // 21. Integração direta Reporter -> Analyzer
  it('21. integração direta: deve validar e analisar os 4 casos estruturados gerados pelo Reporter', () => {
    // Caso A: Cenário convencional aprovado
    const runResultA: RunScenarioResult = {
      scenario: { id: '02', name: '02-validate-cpf-mask', fileName: '', filePath: '' },
      sessionId: '2026-12-10_183000_123',
      reportPath: 'report.html',
      sessionDir: 'artifacts/results/2026-12-10_183000_123',
      durationMs: 42808,
      exitCode: 0,
      status: 'PASS',
    };
    const jsonA = generateExecutionSummaryJson([runResultA]);
    const validatedA = validateExecutionSummary(jsonA);
    const analysisA = analyzeExecutionSummary(validatedA);
    assert.strictEqual(analysisA.executionStatus, 'APROVADA');
    assert.strictEqual(analysisA.totals.passed, 1);
    assert.strictEqual(analysisA.totals.durationMs, 42808);

    // Caso B: Cenário 12 integralmente aprovado
    const runResultB: RunScenarioResult = {
      scenario: { id: '12', name: '12-validate-complete-login', fileName: '', filePath: '' },
      sessionId: '2026-12-10_183000_123',
      reportPath: 'report-stage-b.html',
      sessionDir: 'artifacts/results/2026-12-10_183000_123',
      durationMs: 217482,
      exitCode: 0,
      status: 'PASS',
      steps: [
        { name: 'stage_a', description: 'Etapa A', status: 'PASSED', exitCode: 0 },
        { name: 'otp_fetch', description: 'Consulta OTP', status: 'PASSED', exitCode: null },
        { name: 'stage_b', description: 'Etapa B', status: 'PASSED', exitCode: 0 },
      ],
    };
    const jsonB = generateExecutionSummaryJson([runResultB]);
    const validatedB = validateExecutionSummary(jsonB);
    const analysisB = analyzeExecutionSummary(validatedB);
    assert.strictEqual(analysisB.executionStatus, 'APROVADA');
    assert.strictEqual(analysisB.scenarios[0].steps?.length, 3);
    assert.strictEqual(analysisB.scenarios[0].interruption, null);

    // Caso C: Cenário 12 interrompido na consulta OTP
    const runResultC: RunScenarioResult = {
      scenario: { id: '12', name: '12-validate-complete-login', fileName: '', filePath: '' },
      sessionId: '2026-12-10_183000_123',
      reportPath: 'report-stage-a.html',
      sessionDir: 'artifacts/results/2026-12-10_183000_123',
      durationMs: 25000,
      exitCode: 1,
      status: 'FAIL',
      failureCategory: 'OTP_FETCH_FAILURE',
      steps: [
        { name: 'stage_a', description: 'Etapa A', status: 'PASSED', exitCode: 0 },
        { name: 'otp_fetch', description: 'Consulta OTP', status: 'FAILED', exitCode: null, failureCategory: 'OTP_FETCH_FAILURE' },
        { name: 'stage_b', description: 'Etapa B', status: 'NOT_RUN', exitCode: null },
      ],
    };
    const jsonC = generateExecutionSummaryJson([runResultC]);
    const validatedC = validateExecutionSummary(jsonC);
    const analysisC = analyzeExecutionSummary(validatedC);
    assert.strictEqual(analysisC.executionStatus, 'COM_FALHAS');
    assert.strictEqual(analysisC.scenarios[0].interruption?.step, 'otp_fetch');
    assert.strictEqual(analysisC.scenarios[0].interruption?.failureCategory, 'OTP_FETCH_FAILURE');
    assert.deepStrictEqual(analysisC.scenarios[0].unexecutedSteps, ['stage_b']);

    // Caso D: Erro técnico
    const runResultD: RunScenarioResult = {
      scenario: { id: '02', name: '02-validate-cpf-mask', fileName: '', filePath: '' },
      sessionId: '2026-12-10_183000_123',
      reportPath: 'report.html',
      sessionDir: 'artifacts/results/2026-12-10_183000_123',
      durationMs: 0,
      exitCode: 1,
      status: 'ERROR',
      failureCategory: 'TECHNICAL_ERROR',
    };
    const jsonD = generateExecutionSummaryJson([runResultD]);
    const validatedD = validateExecutionSummary(jsonD);
    const analysisD = analyzeExecutionSummary(validatedD);
    assert.strictEqual(analysisD.executionStatus, 'ERRO_TECNICO');
    assert.strictEqual(analysisD.totals.errors, 1);
    assert.strictEqual(analysisD.scenarios[0].durationMs, 0, 'Preserva 0 distinto de null');
  });

  // 22. Diferenciação entre categoria técnica e causa-raiz comprovada
  it('22. deve registrar nas limitações que categorias técnicas não constituem causa-raiz comprovada', () => {
    const summary: ExecutionSummaryJson = {
      contractVersion: '1.0.0',
      sessionId: '2026-12-10_183000_123',
      totals: { total: 1, passed: 0, failed: 1, errors: 0, skipped: 0, durationMs: 1000 },
      scenarios: [
        { id: '04', name: '04-validate-invalid-cpf', status: 'FAIL', durationMs: 1000, exitCode: 1, failureCategory: 'MAESTRO_EXECUTION_FAILURE' },
      ],
    };
    const analysis = analyzeExecutionSummary(validateExecutionSummary(summary));
    assert.ok(
      analysis.limitations.some((l) =>
        l.includes('não constitui comprovação de causa-raiz externa')
      )
    );
  });

  // 23. Proteção e validação do formato de sessionId no Analyzer
  it('23. deve rejeitar sessionId com formato arbitrário ou não permitido no Analyzer', () => {
    assert.throws(
      () =>
        validateExecutionSummary({
          contractVersion: '1.0.0',
          sessionId: 'test_injected_arbitrary_secret_path_or_cpf',
          totals: { total: 1, passed: 1, failed: 0, errors: 0, skipped: 0, durationMs: 1000 },
          scenarios: [
            { id: '02', name: '02-validate-cpf-mask', status: 'PASS', durationMs: 1000, exitCode: 0 },
          ],
        }),
      (err: any) => {
        assert.ok(err instanceof AnalyzerValidationError);
        assert.strictEqual(err.code, 'INVALID_SESSION_ID_FORMAT');
        return true;
      }
    );
  });
});
