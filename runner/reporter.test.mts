/**
 * runner/reporter.test.mts
 * Testes unitários e de integração para o módulo de relatórios estruturados (JSON e JUnit XML).
 * Execução: node --test runner/reporter.test.mts
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';

import {
  CONTRACT_VERSION,
  CONTROLLED_SCENARIOS,
  CONTROLLED_STEPS,
  getControlledScenarioInfo,
  getControlledStepInfo,
  validateStepStatus,
  validateExecutionStatus,
  validateFailureCategory,
  sanitizeSessionId,
  escapeXml,
  generateExecutionSummaryJson,
  generateJunitXml,
  writeReports,
} from './reporter.mts';
import { runScenario, generateSessionId } from './runner.mts';
import { OtpClientError } from './otp-client.mjs';
import type { RunScenarioResult } from './types.mts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const valid12Env = {
  ...process.env,
  TEST_CPF: '12345678909',
  TEST_PASSWORD: '123456',
  OTP_API_BASE_URL: 'https://api-homologacao.exemplo.com/signin-otp',
};

// Helper para criar child process simulado
function createMockChildProcess(options: {
  exitCode?: number;
  emitError?: Error | null;
  syncThrow?: boolean;
  delayMs?: number;
} = {}) {
  const { exitCode = 0, emitError = null, syncThrow = false, delayMs = 5 } = options;

  if (syncThrow) {
    throw new Error('Falha síncrona de spawn');
  }

  const child = new EventEmitter() as any;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.pid = 99999;
  child.kill = () => true;

  setTimeout(() => {
    if (emitError) {
      child.emit('error', emitError);
    } else {
      child.emit('close', exitCode);
    }
  }, delayMs);

  return child;
}

describe('Contrato de resultados e módulo de relatórios (Marco 02)', () => {
  // 1. Cenário convencional aprovado
  it('1. deve gerar relatório estruturado para cenário convencional aprovado', async () => {
    const sessionId = generateSessionId();
    const mockSpawn = () => createMockChildProcess({ exitCode: 0 });
    const originalLog = console.log;
    console.log = () => {};

    try {
      const result = await runScenario({
        target: '02',
        projectRoot,
        sessionId,
        spawnFn: mockSpawn as any,
      });

      assert.strictEqual(result.exitCode, 0);
      assert.strictEqual(result.status, 'PASS');

      const jsonPath = path.resolve(result.sessionDir, 'execution-summary.json');
      const xmlPath = path.resolve(result.sessionDir, 'junit.xml');

      assert.ok(fs.existsSync(jsonPath), 'execution-summary.json deve existir');
      assert.ok(fs.existsSync(xmlPath), 'junit.xml deve existir');

      const json = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
      assert.strictEqual(json.contractVersion, CONTRACT_VERSION);
      assert.strictEqual(json.sessionId, sessionId);
      assert.strictEqual(json.totals.total, 1);
      assert.strictEqual(json.totals.passed, 1);
      assert.strictEqual(json.totals.failed, 0);
      assert.strictEqual(json.totals.errors, 0);
      assert.strictEqual(json.scenarios[0].id, '02');
      assert.strictEqual(json.scenarios[0].status, 'PASS');
      assert.strictEqual(json.scenarios[0].exitCode, 0);

      const xml = fs.readFileSync(xmlPath, 'utf-8');
      assert.ok(xml.includes('name="02-validate-cpf-mask"'));
      assert.ok(!xml.includes('<failure'));
      assert.ok(!xml.includes('<error'));
    } finally {
      console.log = originalLog;
    }
  });

  // 2. Cenário convencional reprovado
  it('2. deve registrar falha funcional para cenário convencional reprovado', async () => {
    const sessionId = generateSessionId();
    const mockSpawn = () => createMockChildProcess({ exitCode: 1 });
    const originalLog = console.log;
    console.log = () => {};

    try {
      const result = await runScenario({
        target: '02',
        projectRoot,
        sessionId,
        spawnFn: mockSpawn as any,
      });

      assert.strictEqual(result.exitCode, 1);
      assert.strictEqual(result.status, 'FAIL');
      assert.strictEqual(result.failureCategory, 'MAESTRO_EXECUTION_FAILURE');

      const jsonPath = path.resolve(result.sessionDir, 'execution-summary.json');
      const xmlPath = path.resolve(result.sessionDir, 'junit.xml');

      const json = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
      assert.strictEqual(json.totals.total, 1);
      assert.strictEqual(json.totals.passed, 0);
      assert.strictEqual(json.totals.failed, 1);
      assert.strictEqual(json.scenarios[0].status, 'FAIL');
      assert.strictEqual(json.scenarios[0].exitCode, 1);
      assert.strictEqual(json.scenarios[0].failureCategory, 'MAESTRO_EXECUTION_FAILURE');

      const xml = fs.readFileSync(xmlPath, 'utf-8');
      assert.ok(xml.includes('<failure message="MAESTRO_EXECUTION_FAILURE" type="MAESTRO_EXECUTION_FAILURE"/>'));
    } finally {
      console.log = originalLog;
    }
  });

  // 3. Cenário 12 integralmente aprovado
  it('3. deve gerar relatório completo para o Cenário 12 integralmente aprovado com 3 etapas', async () => {
    const sessionId = generateSessionId();
    const mockSpawn = () => createMockChildProcess({ exitCode: 0 });
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ token: '654321' }),
    });
    const originalLog = console.log;
    console.log = () => {};

    try {
      const result = await runScenario({
        target: '12',
        projectRoot,
        sessionId,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        env: valid12Env,
      });

      assert.strictEqual(result.exitCode, 0);
      assert.strictEqual(result.status, 'PASS');
      assert.strictEqual(result.steps?.length, 3);
      assert.strictEqual(result.steps[0].status, 'PASSED');
      assert.strictEqual(result.steps[1].status, 'PASSED');
      assert.strictEqual(result.steps[2].status, 'PASSED');

      const json = JSON.parse(
        fs.readFileSync(path.resolve(result.sessionDir, 'execution-summary.json'), 'utf-8')
      );
      assert.strictEqual(json.totals.passed, 1);
      assert.strictEqual(json.totals.failed, 0);
      assert.strictEqual(json.scenarios[0].id, '12');
      assert.strictEqual(json.scenarios[0].status, 'PASS');
      assert.strictEqual(json.scenarios[0].steps.length, 3);
      assert.strictEqual(json.scenarios[0].steps[0].name, 'stage_a');
      assert.strictEqual(json.scenarios[0].steps[0].status, 'PASSED');
      assert.strictEqual(json.scenarios[0].steps[1].name, 'otp_fetch');
      assert.strictEqual(json.scenarios[0].steps[1].status, 'PASSED');
      assert.strictEqual(json.scenarios[0].steps[1].exitCode, null, 'Consulta HTTP não deve inventar exit code');
      assert.strictEqual(json.scenarios[0].steps[2].name, 'stage_b');
      assert.strictEqual(json.scenarios[0].steps[2].status, 'PASSED');

      const xml = fs.readFileSync(path.resolve(result.sessionDir, 'junit.xml'), 'utf-8');
      const testcaseMatches = xml.match(/<testcase /g);
      assert.strictEqual(testcaseMatches?.length, 1, 'Cenário 12 deve gerar exatamente um testcase');
      assert.ok(xml.includes('name="12-validate-complete-login"'));
      assert.ok(!xml.includes('<failure'));
    } finally {
      console.log = originalLog;
    }
  });

  // 4. Cenário 12 com falha na Etapa A
  it('4. deve registrar falha na Etapa A e marcar etapas posteriores como NOT_RUN', async () => {
    const sessionId = generateSessionId();
    const mockSpawn = () => createMockChildProcess({ exitCode: 1 });
    const originalLog = console.log;
    console.log = () => {};

    try {
      const result = await runScenario({
        target: '12',
        projectRoot,
        sessionId,
        spawnFn: mockSpawn as any,
        env: valid12Env,
      });

      assert.strictEqual(result.exitCode, 1);
      assert.strictEqual(result.status, 'FAIL');
      assert.strictEqual(result.failureCategory, 'MAESTRO_EXECUTION_FAILURE');
      assert.strictEqual(result.steps?.[0].status, 'FAILED');
      assert.strictEqual(result.steps?.[1].status, 'NOT_RUN');
      assert.strictEqual(result.steps?.[2].status, 'NOT_RUN');

      const json = JSON.parse(
        fs.readFileSync(path.resolve(result.sessionDir, 'execution-summary.json'), 'utf-8')
      );
      assert.strictEqual(json.totals.failed, 1);
      assert.strictEqual(json.scenarios[0].steps[0].status, 'FAILED');
      assert.strictEqual(json.scenarios[0].steps[1].status, 'NOT_RUN');
      assert.strictEqual(json.scenarios[0].steps[2].status, 'NOT_RUN');

      const xml = fs.readFileSync(path.resolve(result.sessionDir, 'junit.xml'), 'utf-8');
      assert.ok(xml.includes('<failure message="stage_a: MAESTRO_EXECUTION_FAILURE" type="MAESTRO_EXECUTION_FAILURE"/>'));
    } finally {
      console.log = originalLog;
    }
  });

  // 5. Cenário 12 com falha na consulta OTP
  it('5. deve registrar falha técnica na consulta OTP e marcar Etapa B como NOT_RUN', async () => {
    const sessionId = generateSessionId();
    const mockSpawn = () => createMockChildProcess({ exitCode: 0 });
    const mockFetch = async () => {
      throw new Error('Falha de conexão com a API de OTP');
    };
    const originalLog = console.log;
    console.log = () => {};

    try {
      const result = await runScenario({
        target: '12',
        projectRoot,
        sessionId,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        env: valid12Env,
      });

      assert.strictEqual(result.exitCode, 1);
      assert.strictEqual(result.status, 'FAIL');
      assert.strictEqual(result.failureCategory, 'OTP_FETCH_FAILURE');
      assert.strictEqual(result.steps?.[0].status, 'PASSED');
      assert.strictEqual(result.steps?.[1].status, 'FAILED');
      assert.strictEqual(result.steps?.[1].failureCategory, 'OTP_FETCH_FAILURE');
      assert.strictEqual(result.steps?.[1].exitCode, null);
      assert.strictEqual(result.steps?.[2].status, 'NOT_RUN');

      const json = JSON.parse(
        fs.readFileSync(path.resolve(result.sessionDir, 'execution-summary.json'), 'utf-8')
      );
      assert.strictEqual(json.scenarios[0].steps[1].failureCategory, 'OTP_FETCH_FAILURE');
      assert.strictEqual(json.scenarios[0].steps[2].status, 'NOT_RUN');

      const xml = fs.readFileSync(path.resolve(result.sessionDir, 'junit.xml'), 'utf-8');
      assert.ok(xml.includes('<failure message="otp_fetch: OTP_FETCH_FAILURE" type="OTP_FETCH_FAILURE"/>'));
    } finally {
      console.log = originalLog;
    }
  });

  // 6. Cenário 12 com OTP inválido
  it('6. deve registrar erro de validação de formato de OTP e cancelar Etapa B', async () => {
    const sessionId = generateSessionId();
    const mockSpawn = () => createMockChildProcess({ exitCode: 0 });
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ token: '123' }), // Inválido: apenas 3 dígitos
    });
    const originalLog = console.log;
    console.log = () => {};

    try {
      const result = await runScenario({
        target: '12',
        projectRoot,
        sessionId,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        env: valid12Env,
      });

      assert.strictEqual(result.exitCode, 1);
      assert.strictEqual(result.status, 'FAIL');
      assert.strictEqual(result.failureCategory, 'OTP_VALIDATION_FAILURE');
      assert.strictEqual(result.steps?.[0].status, 'PASSED');
      assert.strictEqual(result.steps?.[1].status, 'FAILED');
      assert.strictEqual(result.steps?.[1].failureCategory, 'OTP_VALIDATION_FAILURE');
      assert.strictEqual(result.steps?.[2].status, 'NOT_RUN');

      const json = JSON.parse(
        fs.readFileSync(path.resolve(result.sessionDir, 'execution-summary.json'), 'utf-8')
      );
      assert.strictEqual(json.scenarios[0].steps[1].failureCategory, 'OTP_VALIDATION_FAILURE');

      const xml = fs.readFileSync(path.resolve(result.sessionDir, 'junit.xml'), 'utf-8');
      assert.ok(xml.includes('<failure message="otp_fetch: OTP_VALIDATION_FAILURE" type="OTP_VALIDATION_FAILURE"/>'));
    } finally {
      console.log = originalLog;
    }
  });

  // 7. Cenário 12 com falha na Etapa B
  it('7. deve propagar exit code da Etapa B e registrá-la como FAILED mantendo A e OTP como PASSED', async () => {
    const sessionId = generateSessionId();
    let callCount = 0;
    const mockSpawn = () => {
      callCount++;
      return createMockChildProcess({ exitCode: callCount === 1 ? 0 : 3 });
    };
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ token: '654321' }),
    });
    const originalLog = console.log;
    console.log = () => {};

    try {
      const result = await runScenario({
        target: '12',
        projectRoot,
        sessionId,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        env: valid12Env,
      });

      assert.strictEqual(result.exitCode, 3, 'Deve propagar exit code 3 retornado na etapa B');
      assert.strictEqual(result.status, 'FAIL');
      assert.strictEqual(result.steps?.[0].status, 'PASSED');
      assert.strictEqual(result.steps?.[1].status, 'PASSED');
      assert.strictEqual(result.steps?.[2].status, 'FAILED');
      assert.strictEqual(result.steps?.[2].exitCode, 3);

      const json = JSON.parse(
        fs.readFileSync(path.resolve(result.sessionDir, 'execution-summary.json'), 'utf-8')
      );
      assert.strictEqual(json.scenarios[0].exitCode, 3);
      assert.strictEqual(json.scenarios[0].steps[2].status, 'FAILED');
      assert.strictEqual(json.scenarios[0].steps[2].exitCode, 3);

      const xml = fs.readFileSync(path.resolve(result.sessionDir, 'junit.xml'), 'utf-8');
      assert.ok(xml.includes('<failure message="stage_b: MAESTRO_EXECUTION_FAILURE" type="MAESTRO_EXECUTION_FAILURE"/>'));
    } finally {
      console.log = originalLog;
    }
  });

  // 8. Exceção técnica durante a execução
  it('8. deve registrar erro técnico no relatório quando houver exceção após início da execução e re-lançar a exceção', async () => {
    const sessionId = generateSessionId();
    const mockSpawn = () => createMockChildProcess({ syncThrow: true });
    const originalLog = console.log;
    console.log = () => {};

    try {
      await assert.rejects(
        () =>
          runScenario({
            target: '02',
            projectRoot,
            sessionId,
            spawnFn: mockSpawn as any,
          }),
        (err: any) => {
          assert.strictEqual(err.code, 'SPAWN_FAILED');
          return true;
        }
      );

      const sessionDir = path.resolve(projectRoot, 'artifacts', 'results', sessionId);
      const jsonPath = path.resolve(sessionDir, 'execution-summary.json');
      const xmlPath = path.resolve(sessionDir, 'junit.xml');

      assert.ok(fs.existsSync(jsonPath), 'Deve gravar execution-summary.json no erro técnico');
      assert.ok(fs.existsSync(xmlPath), 'Deve gravar junit.xml no erro técnico');

      const json = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
      assert.strictEqual(json.totals.errors, 1);
      assert.strictEqual(json.scenarios[0].status, 'ERROR');
      assert.strictEqual(json.scenarios[0].failureCategory, 'TECHNICAL_ERROR');

      const xml = fs.readFileSync(xmlPath, 'utf-8');
      assert.ok(xml.includes('errors="1"'));
      assert.ok(xml.includes('<error message="TECHNICAL_ERROR" type="TECHNICAL_ERROR"/>'));
    } finally {
      console.log = originalLog;
    }
  });

  // 9. Consolidação sintética de múltiplos cenários
  it('9. deve consolidar corretamente múltiplos cenários sintéticos em uma única suíte', () => {
    const syntheticResults: RunScenarioResult[] = [
      {
        scenario: { id: '01', name: '01-validate-cpf-screen', fileName: '', filePath: '' },
        sessionId: '2026-12-10_183000_123',
        reportPath: 'report.html',
        sessionDir: '2026-12-10_183000_123',
        durationMs: 15000,
        exitCode: 0,
        status: 'PASS',
      },
      {
        scenario: { id: '04', name: '04-validate-invalid-cpf', fileName: '', filePath: '' },
        sessionId: '2026-12-10_183000_123',
        reportPath: 'report.html',
        sessionDir: '2026-12-10_183000_123',
        durationMs: 20000,
        exitCode: 1,
        status: 'FAIL',
        failureCategory: 'MAESTRO_EXECUTION_FAILURE',
      },
      {
        scenario: { id: '12', name: '12-validate-complete-login', fileName: '', filePath: '' },
        sessionId: '2026-12-10_183000_123',
        reportPath: 'report.html',
        sessionDir: '2026-12-10_183000_123',
        durationMs: 50000,
        exitCode: 0,
        status: 'PASS',
        steps: [
          { name: 'stage_a', description: 'Etapa A — Navegação e solicitação SMS', status: 'PASSED', exitCode: 0 },
          { name: 'otp_fetch', description: 'Consulta intermediária de OTP via API', status: 'PASSED', exitCode: null },
          { name: 'stage_b', description: 'Etapa B — Submissão OTP e validação da Home', status: 'PASSED', exitCode: 0 },
        ],
      },
    ];

    const json = generateExecutionSummaryJson(syntheticResults);
    assert.strictEqual(json.totals.total, 3);
    assert.strictEqual(json.totals.passed, 2);
    assert.strictEqual(json.totals.failed, 1);
    assert.strictEqual(json.totals.errors, 0);
    assert.strictEqual(json.totals.durationMs, 85000);

    const xml = generateJunitXml(syntheticResults);
    assert.ok(xml.includes('tests="3"'));
    assert.ok(xml.includes('failures="1"'));
    assert.ok(xml.includes('time="85.000"'));
  });

  // 10. Cenário 12 contabilizado uma única vez
  it('10. deve assegurar que o Cenário 12 seja contabilizado uma única vez tanto no JSON quanto no JUnit XML', () => {
    const scenario12Result: RunScenarioResult = {
      scenario: { id: '12', name: '12-validate-complete-login', fileName: '', filePath: '' },
      sessionId: '2026-12-10_183000_123',
      reportPath: 'report-stage-b.html',
      sessionDir: '2026-12-10_183000_123',
      durationMs: 217482,
      exitCode: 0,
      status: 'PASS',
      steps: [
        { name: 'stage_a', description: 'Etapa A — Navegação e solicitação SMS', status: 'PASSED', exitCode: 0 },
        { name: 'otp_fetch', description: 'Consulta intermediária de OTP via API', status: 'PASSED', exitCode: null },
        { name: 'stage_b', description: 'Etapa B — Submissão OTP e validação da Home', status: 'PASSED', exitCode: 0 },
      ],
    };

    const json = generateExecutionSummaryJson([scenario12Result]);
    assert.strictEqual(json.totals.total, 1, 'JSON total deve ser exatamente 1');
    assert.strictEqual(json.scenarios.length, 1);

    const xml = generateJunitXml([scenario12Result]);
    const matches = xml.match(/<testcase /g);
    assert.strictEqual(matches?.length, 1, 'XML deve conter exatamente 1 testcase');
  });

  // 11. Consistência entre JSON e JUnit XML
  it('11. deve garantir consistência absoluta entre totais de JSON e JUnit XML', () => {
    const results: RunScenarioResult[] = [
      {
        scenario: { id: '02', name: '02-validate-cpf-mask', fileName: '', filePath: '' },
        sessionId: '2026-12-10_183000_123',
        reportPath: 'report.html',
        sessionDir: '2026-12-10_183000_123',
        durationMs: 12345,
        exitCode: 0,
        status: 'PASS',
      },
      {
        scenario: { id: '07', name: '07-validate-invalid-password', fileName: '', filePath: '' },
        sessionId: '2026-12-10_183000_123',
        reportPath: 'report.html',
        sessionDir: '2026-12-10_183000_123',
        durationMs: 6789,
        exitCode: 1,
        status: 'FAIL',
        failureCategory: 'MAESTRO_EXECUTION_FAILURE',
      },
    ];

    const json = generateExecutionSummaryJson(results);
    const xml = generateJunitXml(results);

    assert.ok(xml.includes(`tests="${json.totals.total}"`));
    assert.ok(xml.includes(`failures="${json.totals.failed}"`));
    assert.ok(xml.includes(`errors="${json.totals.errors}"`));
    assert.ok(xml.includes(`time="${(json.totals.durationMs / 1000).toFixed(3)}"`));
  });

  // 12. Escape de caracteres XML isolado
  it('12. deve escapar corretamente caracteres especiais XML (&, <, >, ", \') de forma isolada', () => {
    assert.strictEqual(escapeXml('A&B <C> "D" \'E\''), 'A&amp;B &lt;C&gt; &quot;D&quot; &apos;E&apos;');
    assert.strictEqual(escapeXml(null), '');
    assert.strictEqual(escapeXml(undefined), '');
    assert.strictEqual(escapeXml(123), '123');
    assert.strictEqual(escapeXml('normal-text'), 'normal-text');
  });

  // 13. Proteção rigorosa dos campos exportados com valores sensíveis sintéticos
  it('13. deve descartar valores sensíveis sintéticos em todos os campos e usar valores fixos seguros', () => {
    const sensitiveCpf = '123.456.789-00';
    const sensitivePassword = 'SuperSecretPassword!';
    const sensitiveOtp = '987654';
    const sensitiveApiKey = 'api_key_secret_xyz123';
    const sensitivePath = 'C:\\Users\\admin\\secrets\\project\\.env';
    const arbitraryFailureCat = 'UNSAFE_INJECTED_FAILURE_CATEGORY' as any;

    const untrustedResult: RunScenarioResult = {
      scenario: {
        id: `CPF: ${sensitiveCpf}`,
        name: `SENHA: ${sensitivePassword}`,
        fileName: '',
        filePath: sensitivePath,
      },
      sessionId: sensitivePath, // sessionId inválido contendo path e segredo
      reportPath: sensitivePath,
      sessionDir: sensitivePath,
      durationMs: 25000,
      exitCode: 1,
      status: 'INVALID_STATUS' as any,
      failureCategory: arbitraryFailureCat,
      steps: [
        {
          name: `TOKEN: ${sensitiveOtp}`,
          description: `API_KEY: ${sensitiveApiKey}`,
          status: 'UNRECOGNIZED_STATUS' as any,
          exitCode: 1,
          failureCategory: arbitraryFailureCat,
        },
      ],
    };

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reporter-sec-test-'));
    try {
      const { jsonPath, junitPath } = writeReports([untrustedResult], tempDir);
      const jsonContent = fs.readFileSync(jsonPath, 'utf-8');
      const xmlContent = fs.readFileSync(junitPath, 'utf-8');

      // 1. Nenhum valor sensível ou arbitrário deve constar no JSON ou XML
      const forbiddenValues = [
        sensitiveCpf,
        sensitivePassword,
        sensitiveOtp,
        sensitiveApiKey,
        sensitivePath,
        arbitraryFailureCat,
        'admin\\secrets',
      ];

      for (const forbidden of forbiddenValues) {
        assert.ok(
          !jsonContent.includes(forbidden),
          `JSON não deve conter dado proibido: ${forbidden}`
        );
        assert.ok(
          !xmlContent.includes(forbidden),
          `XML não deve conter dado proibido: ${forbidden}`
        );
      }

      // 2. Cenário desconhecido deve adotar valores fixos pré-definidos
      const json = JSON.parse(jsonContent);
      assert.strictEqual(json.scenarios[0].id, 'unknown');
      assert.strictEqual(json.scenarios[0].name, 'unknown-scenario');

      // 3. SessionId inválido deve adotar fallback seguro
      assert.strictEqual(json.sessionId, 'unknown_session');

      // 4. Etapa desconhecida deve adotar valores fixos pré-definidos
      assert.strictEqual(json.scenarios[0].steps[0].name, 'unknown_step');
      assert.strictEqual(json.scenarios[0].steps[0].description, 'Etapa não reconhecida');

      // 5. Categorias arbitrárias de falha devem ser descartadas
      assert.strictEqual(json.scenarios[0].failureCategory, undefined);
      assert.strictEqual(json.scenarios[0].steps[0].failureCategory, undefined);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  // 13b. Preservação de identificadores e descrições legítimas
  it('13b. deve preservar estritamente identificadores, nomes e descrições legítimas do catálogo', () => {
    const legitimateResult: RunScenarioResult = {
      scenario: {
        id: '12',
        name: '12-validate-complete-login',
        fileName: '',
        filePath: '',
      },
      sessionId: '2026-12-10_183000_123',
      reportPath: 'report.html',
      sessionDir: 'artifacts/results/2026-12-10_183000_123',
      durationMs: 217482,
      exitCode: 0,
      status: 'PASS',
      steps: [
        {
          name: 'stage_a',
          description: 'Etapa A — Navegação e solicitação SMS',
          status: 'PASSED',
          exitCode: 0,
        },
        {
          name: 'otp_fetch',
          description: 'Consulta intermediária de OTP via API',
          status: 'PASSED',
          exitCode: null,
        },
        {
          name: 'stage_b',
          description: 'Etapa B — Submissão OTP e validação da Home',
          status: 'PASSED',
          exitCode: 0,
        },
      ],
    };

    const json = generateExecutionSummaryJson([legitimateResult]);
    assert.strictEqual(json.sessionId, '2026-12-10_183000_123');
    assert.strictEqual(json.scenarios[0].id, '12');
    assert.strictEqual(json.scenarios[0].name, '12-validate-complete-login');
    assert.strictEqual(json.scenarios[0].steps?.[0].name, 'stage_a');
    assert.strictEqual(json.scenarios[0].steps?.[0].description, 'Etapa A — Navegação e solicitação SMS');
    assert.strictEqual(json.scenarios[0].steps?.[1].name, 'otp_fetch');
    assert.strictEqual(json.scenarios[0].steps?.[1].description, 'Consulta intermediária de OTP via API');
    assert.strictEqual(json.scenarios[0].steps?.[2].name, 'stage_b');
    assert.strictEqual(json.scenarios[0].steps?.[2].description, 'Etapa B — Submissão OTP e validação da Home');

    const xml = generateJunitXml([legitimateResult]);
    assert.ok(xml.includes('name="12-validate-complete-login"'));
  });

  // 14. Preservação do exit code funcional com mensagem de I/O sanitizada
  it('14. deve preservar o exit code funcional e emitir mensagem controlada sem dados brutos de I/O', async () => {
    const sessionId = generateSessionId();
    const mockSpawn = () => createMockChildProcess({ exitCode: 0 });

    const sessionDir = path.resolve(projectRoot, 'artifacts', 'results', sessionId);
    fs.mkdirSync(sessionDir, { recursive: true });
    const jsonPath = path.resolve(sessionDir, 'execution-summary.json');
    // Criar como diretório para forçar falha no writeFileSync
    fs.mkdirSync(jsonPath, { recursive: true });

    const originalError = console.error;
    let capturedWarning = '';
    console.error = (msg: string) => {
      capturedWarning += msg;
    };
    const originalLog = console.log;
    console.log = () => {};

    try {
      const result = await runScenario({
        target: '02',
        projectRoot,
        sessionId,
        spawnFn: mockSpawn as any,
      });

      // 1. Exit code funcional DEVE continuar sendo 0!
      assert.strictEqual(result.exitCode, 0, 'Exit code funcional deve ser preservado');
      assert.strictEqual(result.status, 'PASS');

      // 2. Mensagem deve ser estritamente a mensagem controlada, sem expor caminhos ou erro bruto de I/O
      assert.strictEqual(
        capturedWarning,
        '[AVISO] Falha ao gravar relatórios estruturados da sessão.',
        'Mensagem de falha de relatório deve ser controlada e não vazar paths ou stack'
      );
    } finally {
      console.error = originalError;
      console.log = originalLog;
      fs.rmSync(jsonPath, { recursive: true, force: true });
    }
  });

  // 15. Classificação estruturada de falhas de OTP e imunidade a mensagens livres
  it('15. deve classificar falhas de OTP exclusivamente via contrato estruturado, sem inferência por mensagem livre', async () => {
    const originalLog = console.log;
    console.log = () => {};

    try {
      // Caso 1: Categoria 'Resposta inválida' -> OTP_VALIDATION_FAILURE
      const resultValidation = await runScenario({
        target: '12',
        projectRoot,
        sessionId: generateSessionId(),
        spawnFn: (() => createMockChildProcess({ exitCode: 0 })) as any,
        fetchFn: (async () => {
          throw new OtpClientError('Erro qualquer de comunicacao', {
            category: 'Resposta inválida',
          });
        }) as any,
        env: valid12Env,
      });
      assert.strictEqual(resultValidation.failureCategory, 'OTP_VALIDATION_FAILURE');
      assert.strictEqual(resultValidation.steps?.[1].failureCategory, 'OTP_VALIDATION_FAILURE');

      // Caso 2: Categoria 'JSON inválido' -> OTP_VALIDATION_FAILURE
      const resultJson = await runScenario({
        target: '12',
        projectRoot,
        sessionId: generateSessionId(),
        spawnFn: (() => createMockChildProcess({ exitCode: 0 })) as any,
        fetchFn: (async () => {
          throw new OtpClientError('Falha ao processar corpo', {
            category: 'JSON inválido',
          });
        }) as any,
        env: valid12Env,
      });
      assert.strictEqual(resultJson.failureCategory, 'OTP_VALIDATION_FAILURE');

      // Caso 3: Categoria 'Falha de conexão' -> OTP_FETCH_FAILURE
      const resultConn = await runScenario({
        target: '12',
        projectRoot,
        sessionId: generateSessionId(),
        spawnFn: (() => createMockChildProcess({ exitCode: 0 })) as any,
        fetchFn: (async () => {
          throw new OtpClientError('Host inacessivel', {
            category: 'Falha de conexão',
          });
        }) as any,
        env: valid12Env,
      });
      assert.strictEqual(resultConn.failureCategory, 'OTP_FETCH_FAILURE');

      // Caso 4: Mensagem livre ardilosa contendo palavras "formato" e "invalido",
      // mas com categoria 'Falha de conexão': DEVE ser classificado como OTP_FETCH_FAILURE!
      const resultDeceptive = await runScenario({
        target: '12',
        projectRoot,
        sessionId: generateSessionId(),
        spawnFn: (() => createMockChildProcess({ exitCode: 0 })) as any,
        fetchFn: (async () => {
          throw new OtpClientError(
            'Texto livre com formato invalido de token',
            { category: 'Falha de conexão' }
          );
        }) as any,
        env: valid12Env,
      });
      assert.strictEqual(
        resultDeceptive.failureCategory,
        'OTP_FETCH_FAILURE',
        'Mensagem livre com "formato invalido" não deve ditar a categoria'
      );

      // Caso 5: Exceção genérica sem categoria estruturada -> fallback seguro para OTP_FETCH_FAILURE
      const resultGeneric = await runScenario({
        target: '12',
        projectRoot,
        sessionId: generateSessionId(),
        spawnFn: (() => createMockChildProcess({ exitCode: 0 })) as any,
        fetchFn: (async () => {
          throw new Error('Falha opaca sem categoria');
        }) as any,
        env: valid12Env,
      });
      assert.strictEqual(resultGeneric.failureCategory, 'OTP_FETCH_FAILURE');
    } finally {
      console.log = originalLog;
    }
  });

  // 16. Testes direcionados para sanitizeSessionId com identificador realista e entradas com prefixo test_
  it('16. sanitizeSessionId: deve aceitar identificador realista e rejeitar entradas com prefixo test_', () => {
    // 1. Identificador realista válido gerado pelo runner (formato temporal)
    const validRealId = '2026-12-10_183000_123';
    assert.strictEqual(sanitizeSessionId(validRealId), validRealId);

    const validTestId = 'test_2026-12-10_183000_123';
    assert.strictEqual(sanitizeSessionId(validTestId), validTestId);

    // 2. Entradas sintéticas confidenciais precedidas de test_ (devem adotar fallback seguro)
    assert.strictEqual(sanitizeSessionId('test_12345678900'), 'unknown_session');
    assert.strictEqual(sanitizeSessionId('test_SuperSecretPassword'), 'unknown_session');
    assert.strictEqual(sanitizeSessionId('test_token_987654'), 'unknown_session');
    assert.strictEqual(sanitizeSessionId('test_CPF_99988877766'), 'unknown_session');
    assert.strictEqual(sanitizeSessionId('test_C:\\Users\\admin\\.env'), 'unknown_session');
    assert.strictEqual(sanitizeSessionId('test_arbitrary_words'), 'unknown_session');
    assert.strictEqual(sanitizeSessionId('test_'), 'unknown_session');
    assert.strictEqual(sanitizeSessionId(''), 'unknown_session');
    assert.strictEqual(sanitizeSessionId(null), 'unknown_session');
    assert.strictEqual(sanitizeSessionId(undefined), 'unknown_session');
  });

  // 17. Testes direcionados para Object.hasOwn em CONTROLLED_SCENARIOS e CONTROLLED_STEPS
  it('17. catálogos: deve rejeitar propriedades herdadas de Object.prototype com Object.hasOwn', () => {
    // Cenários herdados
    for (const inherited of ['toString', 'constructor', 'valueOf', '__proto__', 'hasOwnProperty']) {
      const scenario = getControlledScenarioInfo({ id: inherited });
      assert.strictEqual(scenario.id, 'unknown', `Cenário herdado '${inherited}' deve retornar unknown`);
      assert.strictEqual(scenario.name, 'unknown-scenario');

      const step = getControlledStepInfo(inherited);
      assert.strictEqual(step.name, 'unknown_step', `Etapa herdada '${inherited}' deve retornar unknown_step`);
      assert.strictEqual(step.description, 'Etapa não reconhecida');
    }

    // Cenários válidos do catálogo próprio
    assert.strictEqual(getControlledScenarioInfo({ id: '02' }).name, '02-validate-cpf-mask');
    assert.strictEqual(getControlledScenarioInfo({ id: '12' }).name, '12-validate-complete-login');
    assert.strictEqual(getControlledStepInfo('stage_a').name, 'stage_a');
    assert.strictEqual(getControlledStepInfo('otp_fetch').name, 'otp_fetch');
    assert.strictEqual(getControlledStepInfo('stage_b').name, 'stage_b');
  });

  // 18. Testes direcionados para validateExecutionStatus
  it('18. validateExecutionStatus: deve impedir resultado contraditório como PASS com exitCode !== 0 e preservar ERROR', () => {
    // 1. Contradição: PASS com exitCode não zero -> DEVE sinalizar ERROR
    assert.strictEqual(validateExecutionStatus('PASS', 1), 'ERROR');
    assert.strictEqual(validateExecutionStatus('PASS', 2), 'ERROR');
    assert.strictEqual(validateExecutionStatus('PASS', -1), 'ERROR');
    assert.strictEqual(validateExecutionStatus('PASS', null), 'ERROR');

    // 2. Erro técnico explicitamente identificado -> preserva ERROR
    assert.strictEqual(validateExecutionStatus('ERROR', 1), 'ERROR');
    assert.strictEqual(validateExecutionStatus('ERROR', 0), 'ERROR');
    assert.strictEqual(validateExecutionStatus('ERROR', null), 'ERROR');

    // 3. Contradição: FAIL com exitCode zero -> sinaliza ERROR
    assert.strictEqual(validateExecutionStatus('FAIL', 0), 'ERROR');

    // 4. Execuções legítimas válidas
    assert.strictEqual(validateExecutionStatus('PASS', 0), 'PASS');
    assert.strictEqual(validateExecutionStatus('FAIL', 1), 'FAIL');
    assert.strictEqual(validateExecutionStatus('FAIL', 3), 'FAIL');

    // 5. Fallback determinístico sem status explícito
    assert.strictEqual(validateExecutionStatus(undefined, 0), 'PASS');
    assert.strictEqual(validateExecutionStatus(undefined, 1), 'FAIL');
    assert.strictEqual(validateExecutionStatus(undefined, null), 'ERROR');
    assert.strictEqual(validateExecutionStatus('UNRECOGNIZED', 1), 'FAIL');
    assert.strictEqual(validateExecutionStatus('UNRECOGNIZED', null), 'ERROR');
  });
});
