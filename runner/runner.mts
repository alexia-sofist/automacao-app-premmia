/**
 * runner/runner.mts
 * Orquestrador principal da execução de cenários mobile via Maestro.
 */

import fs from 'node:fs';
import path from 'node:path';
import { validateScenarioTarget, findScenarioFile } from './scenario-selector.mts';
import { runPreflight } from './preflight.mts';
import { buildMaestroCommand, executeMaestro } from './maestro-process.mts';
import { getAuthenticationOtpCode, OtpClientError } from './otp-client.mjs';
import { writeReports } from './reporter.mts';
import type {
  RunScenarioOptions,
  RunScenarioResult,
  ScenarioInfo,
  ScenarioExecutionStatus,
  ControlledFailureCategory,
} from './types.mts';

/**
 * Gera o identificador único de sessão no formato yyyy-MM-dd_HHmmss_fff.
 */
export function generateSessionId(now: Date = new Date()): string {
  const pad = (n: number, width: number = 2) => String(n).padStart(width, '0');
  const yyyy = now.getFullYear();
  const MM = pad(now.getMonth() + 1);
  const dd = pad(now.getDate());
  const HH = pad(now.getHours());
  const mm = pad(now.getMinutes());
  const ss = pad(now.getSeconds());
  const fff = pad(now.getMilliseconds(), 3);
  return `${yyyy}-${MM}-${dd}_${HH}${mm}${ss}_${fff}`;
}

/**
 * Formata duração em milissegundos para string amigável (ex: "1m 15s" ou "2.50s").
 */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const millis = ms % 1000;
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}.${String(millis).padStart(3, '0').slice(0, 2)}s`;
}

/**
 * Grava relatórios estruturados de forma segura, sem mascarar ou alterar o fluxo funcional em caso de erro.
 */
function safeWriteReports(result: RunScenarioResult, sessionDir: string): void {
  try {
    writeReports([result], sessionDir);
  } catch {
    console.error('[AVISO] Falha ao gravar relatórios estruturados da sessão.');
  }
}

/**
 * Executa um cenário individual do Maestro.
 */
export async function runScenario(options: RunScenarioOptions): Promise<RunScenarioResult> {
  const projectRoot = options.projectRoot || path.resolve(process.cwd());
  const env = options.env || process.env;
  const platform = options.platform || process.platform;

  // 1. Validação e seleção do cenário (erros prévios à sessão lançam exceção sem criar diretório de resultados)
  const targetId = validateScenarioTarget(options.target);
  const scenario = findScenarioFile(targetId, projectRoot);

  // 2. Preflight e resolução de variáveis não sensíveis
  const preflight = runPreflight(scenario.filePath, env, options.clearState || false);

  // 3. Preparação do diretório da sessão e evidências (sessão lógica única)
  const sessionId = options.sessionId || generateSessionId();
  const sessionDir = path.resolve(projectRoot, 'artifacts', 'results', sessionId);
  fs.mkdirSync(sessionDir, { recursive: true });

  // 4. Execução especializada para o Cenário 12 (Autenticação completa com OTP em duas etapas)
  if (scenario.id === '12') {
    const stageAReportPath = path.resolve(sessionDir, 'report-stage-a.html');
    const stageBReportPath = path.resolve(sessionDir, 'report-stage-b.html');
    const stageBFilePath = path.resolve(projectRoot, 'subflows', 'complete-login-stage-b.yaml');

    const stageBScenario: ScenarioInfo = {
      id: '12',
      name: scenario.name,
      fileName: 'complete-login-stage-b.yaml',
      filePath: stageBFilePath,
    };

    // Construção do comando da Etapa A: navegação, isolamento de estado e solicitação do SMS
    const stageACommand = buildMaestroCommand({
      scenario,
      reportPath: stageAReportPath,
      sessionDir,
      extraArgs: preflight.extraArgs,
      platform,
      sourceEnv: env,
      childEnv: {
        MAESTRO_TEST_CPF: preflight.childEnv.MAESTRO_TEST_CPF,
        MAESTRO_TEST_PASSWORD: preflight.childEnv.MAESTRO_TEST_PASSWORD,
      },
    });

    console.log('');
    console.log('============================================================');
    console.log(`Cenário: ${String(scenario.name)}`);
    console.log(`Sessão: ${String(sessionId)}`);
    console.log('============================================================');
    console.log('');
    console.log('Executando Cenário 12 — Etapa A: Navegação e solicitação SMS...');

    const startTime = performance.now();
    let stageAExitCode = 1;

    try {
      stageAExitCode = await executeMaestro(stageACommand, options.spawnFn);
    } catch (err) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorResult: RunScenarioResult = {
        scenario,
        sessionId,
        reportPath: stageAReportPath,
        stageAReportPath,
        sessionDir,
        durationMs,
        exitCode: 1,
        status: 'ERROR',
        failureCategory: 'TECHNICAL_ERROR',
        steps: [
          {
            name: 'stage_a',
            description: 'Etapa A — Navegação e solicitação SMS',
            status: 'FAILED',
            exitCode: null,
            failureCategory: 'TECHNICAL_ERROR',
          },
          {
            name: 'otp_fetch',
            description: 'Consulta intermediária de OTP via API',
            status: 'NOT_RUN',
            exitCode: null,
          },
          {
            name: 'stage_b',
            description: 'Etapa B — Submissão OTP e validação da Home',
            status: 'NOT_RUN',
            exitCode: null,
          },
        ],
      };
      safeWriteReports(errorResult, sessionDir);
      throw err;
    }

    const safeStageACode = typeof stageAExitCode === 'number' ? stageAExitCode : 1;

    // Se Etapa A falhar, encerra imediatamente sem consultar a API ou executar Etapa B
    if (safeStageACode !== 0) {
      const durationMs = Math.round(performance.now() - startTime);
      console.log('');
      console.log('[FALHA] Cenário 12 — Etapa A falhou. Consulta de OTP e Etapa B canceladas.');
      console.log('------------------------------------------------------------');
      console.log('Resultado: FAIL');
      console.log(`Duração: ${durationMs}ms`);
      console.log(`Exit code: ${safeStageACode}`);
      console.log(`Relatório Etapa A: ${String(stageAReportPath)}`);
      console.log('============================================================');
      console.log('');

      const result: RunScenarioResult = {
        scenario,
        sessionId,
        reportPath: stageAReportPath,
        stageAReportPath,
        sessionDir,
        durationMs,
        exitCode: safeStageACode,
        status: 'FAIL',
        failureCategory: 'MAESTRO_EXECUTION_FAILURE',
        steps: [
          {
            name: 'stage_a',
            description: 'Etapa A — Navegação e solicitação SMS',
            status: 'FAILED',
            exitCode: safeStageACode,
            failureCategory: 'MAESTRO_EXECUTION_FAILURE',
          },
          {
            name: 'otp_fetch',
            description: 'Consulta intermediária de OTP via API',
            status: 'NOT_RUN',
            exitCode: null,
          },
          {
            name: 'stage_b',
            description: 'Etapa B — Submissão OTP e validação da Home',
            status: 'NOT_RUN',
            exitCode: null,
          },
        ],
      };
      safeWriteReports(result, sessionDir);
      return result;
    }

    // Etapa A concluída com sucesso: consulta intermediária de OTP via API
    console.log('');
    console.log('Executando Cenário 12 — Consulta intermediária de OTP via API...');

    let otpCode: string;
    try {
      otpCode = await getAuthenticationOtpCode({
        baseUrl: env.OTP_API_BASE_URL,
        cpf: env.TEST_CPF,
        fetchFn: options.fetchFn,
      });
    } catch (err) {
      const durationMs = Math.round(performance.now() - startTime);
      const errMsg = err instanceof Error ? err.message : String(err);
      console.log('');
      console.log(`[FALHA] Cenário 12 — Consulta de OTP via API falhou: ${errMsg}`);
      console.log('------------------------------------------------------------');
      console.log('Resultado: FAIL');
      console.log(`Duração: ${durationMs}ms`);
      console.log('Exit code: 1');
      console.log(`Relatório Etapa A: ${String(stageAReportPath)}`);
      console.log('============================================================');
      console.log('');

      let failureCat: ControlledFailureCategory = 'OTP_FETCH_FAILURE';
      if (err instanceof OtpClientError || typeof (err as any)?.category === 'string') {
        const category = (err as any).category;
        if (category === 'Resposta inválida' || category === 'JSON inválido') {
          failureCat = 'OTP_VALIDATION_FAILURE';
        } else if (
          category === 'Falha de conexão' ||
          category === 'Timeout' ||
          category === 'Status HTTP inválido'
        ) {
          failureCat = 'OTP_FETCH_FAILURE';
        }
      }

      const result: RunScenarioResult = {
        scenario,
        sessionId,
        reportPath: stageAReportPath,
        stageAReportPath,
        sessionDir,
        durationMs,
        exitCode: 1,
        status: 'FAIL',
        failureCategory: failureCat,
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
            status: 'FAILED',
            exitCode: null,
            failureCategory: failureCat,
          },
          {
            name: 'stage_b',
            description: 'Etapa B — Submissão OTP e validação da Home',
            status: 'NOT_RUN',
            exitCode: null,
          },
        ],
      };
      safeWriteReports(result, sessionDir);
      return result;
    }

    if (!otpCode || !/^\d{6}$/.test(otpCode)) {
      const durationMs = Math.round(performance.now() - startTime);
      console.log('');
      console.log('[FALHA] Cenário 12 — Código OTP retornado pela API é inválido.');
      console.log('------------------------------------------------------------');
      console.log('Resultado: FAIL');
      console.log(`Duração: ${durationMs}ms`);
      console.log('Exit code: 1');
      console.log(`Relatório Etapa A: ${String(stageAReportPath)}`);
      console.log('============================================================');
      console.log('');

      const result: RunScenarioResult = {
        scenario,
        sessionId,
        reportPath: stageAReportPath,
        stageAReportPath,
        sessionDir,
        durationMs,
        exitCode: 1,
        status: 'FAIL',
        failureCategory: 'OTP_VALIDATION_FAILURE',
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
            status: 'FAILED',
            exitCode: null,
            failureCategory: 'OTP_VALIDATION_FAILURE',
          },
          {
            name: 'stage_b',
            description: 'Etapa B — Submissão OTP e validação da Home',
            status: 'NOT_RUN',
            exitCode: null,
          },
        ],
      };
      safeWriteReports(result, sessionDir);
      return result;
    }

    // Consulta de OTP bem-sucedida: comando da Etapa B com preservação de estado e OTP restrito
    const stageBCommand = buildMaestroCommand({
      scenario: stageBScenario,
      reportPath: stageBReportPath,
      sessionDir,
      extraArgs: ['-e', 'CLEAR_STATE=false'],
      platform,
      sourceEnv: env,
      childEnv: {
        MAESTRO_OTP_CODE: otpCode,
      },
    });

    console.log('');
    console.log('Executando Cenário 12 — Etapa B: Preenchimento do OTP e validação da Home...');

    let stageBExitCode = 1;
    try {
      stageBExitCode = await executeMaestro(stageBCommand, options.spawnFn);
    } catch (err) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorResult: RunScenarioResult = {
        scenario,
        sessionId,
        reportPath: stageBReportPath,
        stageAReportPath,
        stageBReportPath,
        sessionDir,
        durationMs,
        exitCode: 1,
        status: 'ERROR',
        failureCategory: 'TECHNICAL_ERROR',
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
            status: 'FAILED',
            exitCode: null,
            failureCategory: 'TECHNICAL_ERROR',
          },
        ],
      };
      safeWriteReports(errorResult, sessionDir);
      throw err;
    }

    const durationMs = Math.round(performance.now() - startTime);
    const safeStageBCode = typeof stageBExitCode === 'number' ? stageBExitCode : 1;
    const isPassed = safeStageBCode === 0;
    const resultStatus: ScenarioExecutionStatus = isPassed ? 'PASS' : 'FAIL';

    console.log('');
    console.log('------------------------------------------------------------');
    console.log(`Resultado: ${resultStatus}`);
    console.log(`Duração: ${durationMs}ms`);
    console.log(`Exit code: ${safeStageBCode}`);
    console.log(`Relatório Etapa A: ${String(stageAReportPath)}`);
    console.log(`Relatório Etapa B: ${String(stageBReportPath)}`);
    console.log('============================================================');
    console.log('');

    const result: RunScenarioResult = {
      scenario,
      sessionId,
      reportPath: stageBReportPath,
      stageAReportPath,
      stageBReportPath,
      sessionDir,
      durationMs,
      exitCode: safeStageBCode,
      status: resultStatus,
      ...(isPassed ? {} : { failureCategory: 'MAESTRO_EXECUTION_FAILURE' as const }),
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
          status: isPassed ? 'PASSED' : 'FAILED',
          exitCode: safeStageBCode,
          ...(isPassed ? {} : { failureCategory: 'MAESTRO_EXECUTION_FAILURE' as const }),
        },
      ],
    };
    safeWriteReports(result, sessionDir);
    return result;
  }

  // 5. Execução padrão para cenários de etapa única (01 a 11)
  const reportPath = path.resolve(sessionDir, 'report.html');
  const command = buildMaestroCommand({
    scenario,
    reportPath,
    sessionDir,
    extraArgs: preflight.extraArgs,
    platform,
    sourceEnv: env,
    childEnv: preflight.childEnv,
  });

  // Cabeçalho de início com separação legível
  console.log('');
  console.log('============================================================');
  console.log(`Cenário: ${String(scenario.name)}`);
  console.log(`Sessão: ${String(sessionId)}`);
  console.log('============================================================');
  console.log('');

  // Execução do processo e medição da duração
  const startTime = performance.now();
  let exitCode = 1;
  let durationMs = 0;

  try {
    exitCode = await executeMaestro(command, options.spawnFn);
  } catch (err) {
    durationMs = Math.round(performance.now() - startTime);
    const errorResult: RunScenarioResult = {
      scenario,
      sessionId,
      reportPath,
      sessionDir,
      durationMs,
      exitCode: 1,
      status: 'ERROR',
      failureCategory: 'TECHNICAL_ERROR',
    };
    safeWriteReports(errorResult, sessionDir);
    throw err;
  }

  durationMs = Math.round(performance.now() - startTime);
  const safeExitCode = typeof exitCode === 'number' ? exitCode : 1;
  const isPassed = safeExitCode === 0;
  const resultStatus: ScenarioExecutionStatus = isPassed ? 'PASS' : 'FAIL';

  // Resumo de finalização: uma informação por linha, sem concatenação com a saída do Maestro
  console.log('');
  console.log('------------------------------------------------------------');
  console.log(`Resultado: ${resultStatus}`);
  console.log(`Duração: ${durationMs}ms`);
  console.log(`Exit code: ${safeExitCode}`);
  console.log(`Relatório: ${String(reportPath)}`);
  console.log('============================================================');
  console.log('');

  const result: RunScenarioResult = {
    scenario,
    sessionId,
    reportPath,
    sessionDir,
    durationMs,
    exitCode: safeExitCode,
    status: resultStatus,
    ...(isPassed ? {} : { failureCategory: 'MAESTRO_EXECUTION_FAILURE' as const }),
  };
  safeWriteReports(result, sessionDir);
  return result;
}
