/**
 * runner/runner.mts
 * Orquestrador principal da execução de cenários mobile via Maestro.
 */

import fs from 'node:fs';
import path from 'node:path';
import { validateScenarioTarget, findScenarioFile, resolveScenarioSelection, getAllScenarios, ScenarioSelectionError } from './scenario-selector.mts';
import { runPreflight, PreflightError } from './preflight.mts';
import { buildMaestroCommand, executeMaestro, MaestroExecutionError } from './maestro-process.mts';
import { getAuthenticationOtpCode, OtpClientError } from './otp-client.mjs';
import { writeReports, writeSuiteSummary } from './reporter.mts';
import type {
  RunScenarioOptions,
  RunScenarioResult,
  ScenarioInfo,
  ScenarioExecutionStatus,
  ControlledFailureCategory,
  RunSuiteOptions,
  RunSuiteResult,
  UnexecutedScenario,
  SessionState,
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
function safeWriteReports(
  result: RunScenarioResult,
  sessionDir: string,
  skipWriteReports?: boolean
): void {
  if (skipWriteReports) {
    return;
  }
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
  const allScenarios = getAllScenarios(projectRoot);
  const maxDiscovered = allScenarios.length > 0 ? Math.max(...allScenarios.map((s) => parseInt(s.id, 10))) : 14;
  const scenario =
    options.scenario ||
    findScenarioFile(validateScenarioTarget(options.target, Math.max(maxDiscovered, 14)), projectRoot);

  // 2. Preflight e resolução de variáveis não sensíveis
  const preflight = runPreflight(scenario.filePath, env, options.clearState || false);

  // 3. Preparação do diretório da sessão e evidências (sessão lógica única)
  const sessionId = options.sessionId || generateSessionId();
  const sessionDir = options.sessionDir || path.resolve(projectRoot, 'artifacts', 'results', sessionId);
  fs.mkdirSync(sessionDir, { recursive: true });

  // 4. Execução para cenários com autenticação completa via OTP (Cenário 12 e cenários com requires-otp)
  const isScenario12 = scenario.id === '12';
  const requiresOtp = isScenario12 || preflight.needsOtpApi === true;

  if (requiresOtp) {
    const stageAReportPath = path.resolve(
      sessionDir,
      isScenario12 ? 'report-stage-a.html' : `report-${scenario.id}-stage-a.html`
    );
    const stageBReportPath = path.resolve(
      sessionDir,
      isScenario12 ? 'report-stage-b.html' : `report-${scenario.id}-stage-b.html`
    );
    const scenarioReportPath = isScenario12
      ? stageBReportPath
      : (options.reportPath || path.resolve(sessionDir, `report-${scenario.id}.html`));

    const stageAFilePath = path.resolve(projectRoot, 'tests', 'authentication', '12-validate-complete-login.yaml');
    const stageAScenario: ScenarioInfo = isScenario12
      ? scenario
      : {
          id: '12',
          name: '12-validate-complete-login',
          fileName: '12-validate-complete-login.yaml',
          filePath: stageAFilePath,
        };

    const stageBFilePath = path.resolve(projectRoot, 'subflows', 'complete-login-stage-b.yaml');
    const stageBScenario: ScenarioInfo = {
      id: '12',
      name: isScenario12 ? scenario.name : 'complete-login-stage-b',
      fileName: 'complete-login-stage-b.yaml',
      filePath: stageBFilePath,
    };

    const isPostLogin = parseInt(scenario.id, 10) >= 13;

    // Gerenciamento e reutilização de sessão autenticada para cenários pós-login (13 a 29)
    if (isPostLogin && !options.clearState) {
      let sessionState = options.sessionState;

      // Se não há estado comprovado, verifica o estado real no dispositivo
      if (!sessionState || sessionState.status === 'UNKNOWN') {
        if (options.probeSession !== false) {
          const checkLoggedOutCommand = buildMaestroCommand({
            scenario: {
              id: 'check-logged-out',
              name: 'check-logged-out',
              fileName: 'check-logged-out.yaml',
              filePath: path.resolve(projectRoot, 'subflows', 'check-logged-out.yaml'),
            },
            reportPath: path.resolve(sessionDir, `report-${scenario.id}-check-logged-out.html`),
            sessionDir,
            extraArgs: ['-e', 'CLEAR_STATE=false'],
            platform,
            sourceEnv: env,
            childEnv: {},
          });

          try {
            const probeLoggedOutCode = await executeMaestro(checkLoggedOutCommand, options.spawnFn);
            if (probeLoggedOutCode === 0) {
              sessionState = { status: 'LOGGED_OUT', provenByRunner: false };
              if (options.sessionState) {
                options.sessionState.status = 'LOGGED_OUT';
                options.sessionState.authenticatedCpf = undefined;
                options.sessionState.provenByRunner = false;
              }
            } else {
              sessionState = { status: 'UNKNOWN', provenByRunner: false };
              if (options.sessionState) {
                options.sessionState.status = 'UNKNOWN';
                options.sessionState.provenByRunner = false;
              }
            }
          } catch {
            sessionState = { status: 'UNKNOWN', provenByRunner: false };
            if (options.sessionState) {
              options.sessionState.status = 'UNKNOWN';
              options.sessionState.provenByRunner = false;
            }
          }
        }
      }

      // 1. Estado desconhecido: falha de pré-condição imediata com diagnóstico claro
      if (!sessionState || sessionState.status === 'UNKNOWN') {
        const durationMs = 0;
        console.log('');
        console.log('============================================================');
        console.log(`Cenário: ${String(scenario.name)}`);
        console.log(`Sessão: ${String(sessionId)}`);
        console.log('============================================================');
        console.log('');
        console.log(`[FALHA DE PRÉ-CONDIÇÃO] Cenário ${scenario.id} — Estado da sessão desconhecido ou não comprovado.`);
        console.log('O dispositivo não se encontra comprovadamente deslogado nem possui sessão verificada pelo Runner.');
        console.log('Limitação registrada: Não existe mecanismo confiável para comprovar a identidade de uma sessão estabelecida antes da execução do Runner sem persistir credenciais ou inventar seletores.');
        console.log('Por segurança, a presença da Home não é considerada comprovação de identidade, não é realizado logout automático de conta desconhecida e não é executado clearState: true como fallback.');
        console.log('------------------------------------------------------------');
        console.log('Resultado: FAIL');
        console.log('Exit code: 1');
        console.log('Categoria: TECHNICAL_ERROR');
        console.log('============================================================');
        console.log('');

        const result: RunScenarioResult = {
          scenario,
          sessionId,
          reportPath: scenarioReportPath,
          sessionDir,
          durationMs,
          exitCode: 1,
          status: 'FAIL',
          failureCategory: 'TECHNICAL_ERROR',
          steps: [
            {
              name: 'precondition_check',
              description: 'Verificação de pré-condição da sessão',
              status: 'FAILED',
              exitCode: 1,
              failureCategory: 'TECHNICAL_ERROR',
            },
            {
              name: 'scenario_execution',
              description: 'Execução do fluxo funcional do cenário',
              status: 'NOT_RUN',
              exitCode: null,
            },
          ],
        };
        safeWriteReports(result, sessionDir, options.skipWriteReports);
        return result;
      }

      // 2. Estado autenticado: bloqueia se não for comprovado pelo Runner ou com identidade divergente
      if (sessionState.status === 'AUTHENTICATED') {
        const targetCpf = env.TEST_CPF || env.MAESTRO_TEST_CPF;
        const isProven = sessionState.provenByRunner === true;
        const isMatchingAccount = Boolean(
          sessionState.authenticatedCpf && targetCpf && sessionState.authenticatedCpf === targetCpf
        );

        if (!isProven || !isMatchingAccount) {
          const durationMs = 0;
          console.log('');
          console.log('============================================================');
          console.log(`Cenário: ${String(scenario.name)}`);
          console.log(`Sessão: ${String(sessionId)}`);
          console.log('============================================================');
          console.log('');
          console.log(`[FALHA DE PRÉ-CONDIÇÃO] Cenário ${scenario.id} — Sessão autenticada não comprovada pelo Runner ou com identidade divergente.`);
          console.log('Limitação registrada: A identidade da conta deve corresponder estritamente às credenciais de teste comprovadas pelo Runner.');
          console.log('------------------------------------------------------------');
          console.log('Resultado: FAIL');
          console.log('Exit code: 1');
          console.log('Categoria: TECHNICAL_ERROR');
          console.log('============================================================');
          console.log('');

          const result: RunScenarioResult = {
            scenario,
            sessionId,
            reportPath: scenarioReportPath,
            sessionDir,
            durationMs,
            exitCode: 1,
            status: 'FAIL',
            failureCategory: 'TECHNICAL_ERROR',
            steps: [
              {
                name: 'precondition_check',
                description: 'Verificação de pré-condição da sessão',
                status: 'FAILED',
                exitCode: 1,
                failureCategory: 'TECHNICAL_ERROR',
              },
              {
                name: 'scenario_execution',
                description: 'Execução do fluxo funcional do cenário',
                status: 'NOT_RUN',
                exitCode: null,
              },
            ],
          };
          safeWriteReports(result, sessionDir, options.skipWriteReports);
          return result;
        }

        console.log('');
        console.log('============================================================');
        console.log(`Cenário: ${String(scenario.name)}`);
        console.log(`Sessão: ${String(sessionId)}`);
        console.log('============================================================');
        console.log('');
        console.log(`[SESSÃO REUTILIZADA] Cenário ${scenario.id} — Reutilizando sessão autenticada comprovada pelo Runner.`);
        console.log(`Restabelecendo Home como estado inicial (execução única)...`);

        const startTime = performance.now();

        const establishHomeCommand = buildMaestroCommand({
          scenario: {
            id: 'establish-home',
            name: 'establish-authenticated-home',
            fileName: 'establish-authenticated-home.yaml',
            filePath: path.resolve(projectRoot, 'subflows', 'establish-authenticated-home.yaml'),
          },
          reportPath: path.resolve(sessionDir, `report-${scenario.id}-establish-home.html`),
          sessionDir,
          extraArgs: ['-e', 'CLEAR_STATE=false'],
          platform,
          sourceEnv: env,
          childEnv: {},
        });

        let homeExitCode = 1;
        try {
          homeExitCode = await executeMaestro(establishHomeCommand, options.spawnFn);
        } catch {
          homeExitCode = 1;
        }

        if (homeExitCode !== 0) {
          // Quando não for possível restabelecer a Home, verifica se a sessão comprovadamente expirou no dispositivo
          let sessionExpired = false;
          try {
            const checkLoggedOutCommand = buildMaestroCommand({
              scenario: {
                id: 'check-logged-out',
                name: 'check-logged-out',
                fileName: 'check-logged-out.yaml',
                filePath: path.resolve(projectRoot, 'subflows', 'check-logged-out.yaml'),
              },
              reportPath: path.resolve(sessionDir, `report-${scenario.id}-check-logged-out.html`),
              sessionDir,
              extraArgs: ['-e', 'CLEAR_STATE=false'],
              platform,
              sourceEnv: env,
              childEnv: {},
            });
            const probeLoggedOutCode = await executeMaestro(checkLoggedOutCommand, options.spawnFn);
            if (probeLoggedOutCode === 0) {
              sessionExpired = true;
            }
          } catch {
            sessionExpired = false;
          }

          if (sessionExpired) {
            console.log('');
            console.log(`[SESSÃO EXPIRADA] Cenário ${scenario.id} — Sessão autenticada comprovadamente expirou no dispositivo.`);
            console.log('Executando fluxo de autenticação completa uma única vez...');
            if (options.sessionState) {
              options.sessionState.status = 'LOGGED_OUT';
              options.sessionState.authenticatedCpf = undefined;
              options.sessionState.provenByRunner = false;
            }
            // Não encerra com erro: prossegue para o fluxo de autenticação abaixo (Etapa A + OTP + Etapa B + Cenário)
          } else {
            const durationMs = Math.round(performance.now() - startTime);
            console.log('');
            console.log(`[FALHA DE PRÉ-CONDIÇÃO] Cenário ${scenario.id} — Não foi possível restabelecer a Home e a sessão é irrecuperável.`);
            console.log('Limitação registrada: sem mecanismo confiável para comprovar a identidade da sessão prévia sem persistir credenciais ou inventar seletores.');
            console.log('------------------------------------------------------------');
            console.log('Resultado: FAIL');
            console.log(`Duração: ${durationMs}ms`);
            console.log('Exit code: 1');
            console.log('Categoria: TECHNICAL_ERROR');
            console.log('============================================================');
            console.log('');

            // Invalida o estado armazenado quando não for possível restabelecer a Home e não estiver comprovadamente deslogado
            if (options.sessionState) {
              options.sessionState.status = 'UNKNOWN';
              options.sessionState.provenByRunner = false;
            }

            const result: RunScenarioResult = {
              scenario,
              sessionId,
              reportPath: scenarioReportPath,
              sessionDir,
              durationMs,
              exitCode: 1,
              status: 'FAIL',
              failureCategory: 'TECHNICAL_ERROR',
              steps: [
                {
                  name: 'precondition_check',
                  description: 'Verificação de pré-condição da sessão',
                  status: 'FAILED',
                  exitCode: 1,
                  failureCategory: 'TECHNICAL_ERROR',
                },
                {
                  name: 'scenario_execution',
                  description: 'Execução do fluxo funcional do cenário',
                  status: 'NOT_RUN',
                  exitCode: null,
                },
              ],
            };
            safeWriteReports(result, sessionDir, options.skipWriteReports);
            return result;
          }
        } else {
          // homeExitCode === 0: Home restabelecida, executa cenário diretamente reutilizando a sessão
          console.log(`Home restabelecida. Executando fluxo funcional do Cenário ${scenario.id}...`);

          const scenarioCommand = buildMaestroCommand({
            scenario,
            reportPath: scenarioReportPath,
            sessionDir,
            extraArgs: ['-e', 'CLEAR_STATE=false'],
            platform,
            sourceEnv: env,
            childEnv: preflight.childEnv,
          });

          let scenarioExitCode = 1;
          try {
            scenarioExitCode = await executeMaestro(scenarioCommand, options.spawnFn);
          } catch (err) {
            const durationMs = Math.round(performance.now() - startTime);
            if (options.sessionState) {
              options.sessionState.status = 'UNKNOWN';
              options.sessionState.provenByRunner = false;
            }
            const errorResult: RunScenarioResult = {
              scenario,
              sessionId,
              reportPath: scenarioReportPath,
              sessionDir,
              durationMs,
              exitCode: 1,
              status: 'ERROR',
              failureCategory: 'TECHNICAL_ERROR',
              steps: [
                {
                  name: 'session_reuse',
                  description: 'Reutilização de sessão autenticada',
                  status: 'PASSED',
                  exitCode: 0,
                },
                {
                  name: 'scenario_execution',
                  description: 'Execução do fluxo funcional do cenário',
                  status: 'FAILED',
                  exitCode: null,
                  failureCategory: 'TECHNICAL_ERROR',
                },
              ],
            };
            safeWriteReports(errorResult, sessionDir, options.skipWriteReports);
            if (err && typeof err === 'object') {
              (err as any).scenarioResult = errorResult;
            }
            throw err;
          }

          const durationMs = Math.round(performance.now() - startTime);
          const safeScenarioCode = typeof scenarioExitCode === 'number' ? scenarioExitCode : 1;
          const isPassed = safeScenarioCode === 0;
          const resultStatus: ScenarioExecutionStatus = isPassed ? 'PASS' : 'FAIL';

          // Invalida o estado se for logout aprovado (Cenário 13).
          // Uma falha funcional em cenário de pagamento NÃO invalida automaticamente a sessão autenticada.
          if (options.sessionState) {
            if (scenario.id === '13' && isPassed) {
              options.sessionState.status = 'LOGGED_OUT';
              options.sessionState.authenticatedCpf = undefined;
              options.sessionState.provenByRunner = false;
            }
          }

          console.log('');
          console.log('------------------------------------------------------------');
          console.log(`Resultado: ${resultStatus}`);
          console.log(`Duração: ${durationMs}ms`);
          console.log(`Exit code: ${safeScenarioCode}`);
          console.log(`Relatório Cenário: ${String(scenarioReportPath)}`);
          console.log('============================================================');
          console.log('');

          const result: RunScenarioResult = {
            scenario,
            sessionId,
            reportPath: scenarioReportPath,
            sessionDir,
            durationMs,
            exitCode: safeScenarioCode,
            status: resultStatus,
            ...(isPassed ? {} : { failureCategory: 'MAESTRO_EXECUTION_FAILURE' as const }),
            steps: [
              {
                name: 'session_reuse',
                description: 'Reutilização de sessão autenticada',
                status: 'PASSED',
                exitCode: 0,
              },
              {
                name: 'scenario_execution',
                description: 'Execução do fluxo funcional do cenário',
                status: isPassed ? 'PASSED' : 'FAILED',
                exitCode: safeScenarioCode,
                ...(isPassed ? {} : { failureCategory: 'MAESTRO_EXECUTION_FAILURE' as const }),
              },
            ],
          };
          safeWriteReports(result, sessionDir, options.skipWriteReports);
          return result;
        }
      }
    }

    // Construção do comando da Etapa A: navegação, isolamento de estado e solicitação do SMS
    const stageACommand = buildMaestroCommand({
      scenario: stageAScenario,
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
    console.log(`Executando Cenário ${scenario.id} — Etapa A: Navegação e solicitação SMS...`);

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
          ...(isScenario12 ? [] : [{
            name: 'scenario_execution',
            description: 'Execução do fluxo funcional do cenário',
            status: 'NOT_RUN' as const,
            exitCode: null,
          }]),
        ],
      };
      safeWriteReports(errorResult, sessionDir, options.skipWriteReports);
      if (err && typeof err === 'object') {
        (err as any).scenarioResult = errorResult;
      }
      throw err;
    }

    const safeStageACode = typeof stageAExitCode === 'number' ? stageAExitCode : 1;

    // Se Etapa A falhar, encerra imediatamente sem consultar a API ou executar etapas posteriores
    if (safeStageACode !== 0) {
      const durationMs = Math.round(performance.now() - startTime);
      console.log('');
      console.log(`[FALHA] Cenário ${scenario.id} — Etapa A falhou. Consulta de OTP e etapas posteriores canceladas.`);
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
          ...(isScenario12 ? [] : [{
            name: 'scenario_execution',
            description: 'Execução do fluxo funcional do cenário',
            status: 'NOT_RUN' as const,
            exitCode: null,
          }]),
        ],
      };
      safeWriteReports(result, sessionDir, options.skipWriteReports);
      return result;
    }

    // Etapa A concluída com sucesso: consulta intermediária de OTP via API
    console.log('');
    console.log(`Executando Cenário ${scenario.id} — Consulta intermediária de OTP via API...`);

    let otpCode: string;
    try {
      otpCode = await getAuthenticationOtpCode({
        baseUrl: env.OTP_API_BASE_URL,
        cpf: env.TEST_CPF,
        fetchFn: options.fetchFn,
      });
    } catch (err) {
      const durationMs = Math.round(performance.now() - startTime);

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

      console.log('');
      console.log(`[FALHA] Cenário ${scenario.id} — Consulta de OTP via API falhou (categoria: ${failureCat}).`);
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
          ...(isScenario12 ? [] : [{
            name: 'scenario_execution',
            description: 'Execução do fluxo funcional do cenário',
            status: 'NOT_RUN' as const,
            exitCode: null,
          }]),
        ],
      };
      safeWriteReports(result, sessionDir, options.skipWriteReports);
      return result;
    }

    if (!otpCode || !/^\d{6}$/.test(otpCode)) {
      const durationMs = Math.round(performance.now() - startTime);
      console.log('');
      console.log(`[FALHA] Cenário ${scenario.id} — Código OTP retornado pela API é inválido.`);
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
          ...(isScenario12 ? [] : [{
            name: 'scenario_execution',
            description: 'Execução do fluxo funcional do cenário',
            status: 'NOT_RUN' as const,
            exitCode: null,
          }]),
        ],
      };
      safeWriteReports(result, sessionDir, options.skipWriteReports);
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
    console.log(`Executando Cenário ${scenario.id} — Etapa B: Preenchimento do OTP e validação da Home...`);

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
          ...(isScenario12 ? [] : [{
            name: 'scenario_execution',
            description: 'Execução do fluxo funcional do cenário',
            status: 'NOT_RUN' as const,
            exitCode: null,
          }]),
        ],
      };
      safeWriteReports(errorResult, sessionDir, options.skipWriteReports);
      if (err && typeof err === 'object') {
        (err as any).scenarioResult = errorResult;
      }
      throw err;
    }

    const safeStageBCode = typeof stageBExitCode === 'number' ? stageBExitCode : 1;

    // Se Etapa B falhar no Cenário 12 ou em cenários subsequentes
    if (safeStageBCode !== 0) {
      const durationMs = Math.round(performance.now() - startTime);
      console.log('');
      console.log(`[FALHA] Cenário ${scenario.id} — Etapa B falhou.`);
      console.log('------------------------------------------------------------');
      console.log('Resultado: FAIL');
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
        status: 'FAIL',
        failureCategory: 'MAESTRO_EXECUTION_FAILURE',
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
            exitCode: safeStageBCode,
            failureCategory: 'MAESTRO_EXECUTION_FAILURE',
          },
          ...(isScenario12 ? [] : [{
            name: 'scenario_execution',
            description: 'Execução do fluxo funcional do cenário',
            status: 'NOT_RUN' as const,
            exitCode: null,
          }]),
        ],
      };
      safeWriteReports(result, sessionDir, options.skipWriteReports);
      return result;
    }

    // Para o Cenário 12, a conclusão com sucesso da Etapa B encerra o cenário
    if (isScenario12) {
      if (options.sessionState) {
        options.sessionState.status = 'AUTHENTICATED';
        options.sessionState.authenticatedCpf = env.TEST_CPF || env.MAESTRO_TEST_CPF;
        options.sessionState.provenByRunner = true;
      }
      const durationMs = Math.round(performance.now() - startTime);
      console.log('');
      console.log('------------------------------------------------------------');
      console.log('Resultado: PASS');
      console.log(`Duração: ${durationMs}ms`);
      console.log('Exit code: 0');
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
      safeWriteReports(result, sessionDir, options.skipWriteReports);
      return result;
    }

    // Para cenários que dependem de autenticação completa prévia (ex.: Cenários 13 e 14),
    // marca a sessão como autenticada antes de prosseguir
    if (options.sessionState) {
      options.sessionState.status = 'AUTHENTICATED';
      options.sessionState.authenticatedCpf = env.TEST_CPF || env.MAESTRO_TEST_CPF;
      options.sessionState.provenByRunner = true;
    }

    console.log('');
    console.log(`Executando Cenário ${scenario.id} — Execução funcional: ${scenario.name}...`);

    const scenarioCommand = buildMaestroCommand({
      scenario,
      reportPath: scenarioReportPath,
      sessionDir,
      extraArgs: ['-e', 'CLEAR_STATE=false'],
      platform,
      sourceEnv: env,
      childEnv: preflight.childEnv,
    });

    let scenarioExitCode = 1;
    try {
      scenarioExitCode = await executeMaestro(scenarioCommand, options.spawnFn);
    } catch (err) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorResult: RunScenarioResult = {
        scenario,
        sessionId,
        reportPath: scenarioReportPath,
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
            status: 'PASSED',
            exitCode: 0,
          },
          {
            name: 'scenario_execution',
            description: 'Execução do fluxo funcional do cenário',
            status: 'FAILED',
            exitCode: null,
            failureCategory: 'TECHNICAL_ERROR',
          },
        ],
      };
      safeWriteReports(errorResult, sessionDir, options.skipWriteReports);
      if (err && typeof err === 'object') {
        (err as any).scenarioResult = errorResult;
      }
      throw err;
    }

    const durationMs = Math.round(performance.now() - startTime);
    const safeScenarioCode = typeof scenarioExitCode === 'number' ? scenarioExitCode : 1;
    const isPassed = safeScenarioCode === 0;
    const resultStatus: ScenarioExecutionStatus = isPassed ? 'PASS' : 'FAIL';

    // Se for o Cenário 13 (logout) e foi aprovado, encerra a sessão
    if (scenario.id === '13' && isPassed && options.sessionState) {
      options.sessionState.status = 'LOGGED_OUT';
      options.sessionState.authenticatedCpf = undefined;
    }

    console.log('');
    console.log('------------------------------------------------------------');
    console.log(`Resultado: ${resultStatus}`);
    console.log(`Duração: ${durationMs}ms`);
    console.log(`Exit code: ${safeScenarioCode}`);
    console.log(`Relatório Etapa A: ${String(stageAReportPath)}`);
    console.log(`Relatório Etapa B: ${String(stageBReportPath)}`);
    console.log(`Relatório Cenário: ${String(scenarioReportPath)}`);
    console.log('============================================================');
    console.log('');

    const result: RunScenarioResult = {
      scenario,
      sessionId,
      reportPath: scenarioReportPath,
      stageAReportPath,
      stageBReportPath,
      sessionDir,
      durationMs,
      exitCode: safeScenarioCode,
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
          status: 'PASSED',
          exitCode: 0,
        },
        {
          name: 'scenario_execution',
          description: 'Execução do fluxo funcional do cenário',
          status: isPassed ? 'PASSED' : 'FAILED',
          exitCode: safeScenarioCode,
          ...(isPassed ? {} : { failureCategory: 'MAESTRO_EXECUTION_FAILURE' as const }),
        },
      ],
    };
    safeWriteReports(result, sessionDir, options.skipWriteReports);
    return result;
  }

  // 5. Execução padrão para cenários de etapa única (01 a 11)
  const reportPath =
    options.reportPath ||
    path.resolve(sessionDir, options.sessionDir ? `report-${scenario.id}.html` : 'report.html');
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
    safeWriteReports(errorResult, sessionDir, options.skipWriteReports);
    if (err && typeof err === 'object') {
      (err as any).scenarioResult = errorResult;
    }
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
  safeWriteReports(result, sessionDir, options.skipWriteReports);
  return result;
}

export const KNOWN_SAFE_DIAGNOSTIC_CODES = new Set<string>([
  'MAESTRO_EXEC_ERROR',
  'SPAWN_FAILED',
  'PROCESS_ERROR',
  'PREFLIGHT_ERROR',
  'CREDENTIALS_BLOCKED_FOR_SECURITY',
  'TESTS_DIR_NOT_FOUND',
  'SCENARIO_NOT_FOUND',
  'TAG_NOT_FOUND',
  'EMPTY_TAG',
  'MULTIPLE_TAGS_NOT_SUPPORTED',
  'EMPTY_SELECTION',
  'INCOMPATIBLE_OPTIONS',
  'TARGET_MISSING',
  'OUT_OF_RANGE',
  'TAGS_NOT_SUPPORTED',
  'UNKNOWN_OPTION',
  'TOO_MANY_TARGETS',
  'OTP_CLIENT_ERROR',
  'OTP_FETCH_FAILURE',
  'OTP_VALIDATION_FAILURE',
  'TECHNICAL_ERROR',
  'ENOENT',
  'EACCES',
]);

/**
 * Extrai um identificador técnico seguro para diagnóstico de exceções,
 * retornando exclusivamente códigos conhecidos e um fallback fixo.
 */
export function getSafeDiagnosticCode(err: unknown): string {
  if (!err || typeof err !== 'object') {
    return 'UNKNOWN_ERROR';
  }

  // Se houver propriedade code estritamente na lista de códigos permitidos
  const rawCode = (err as any).code;
  if (typeof rawCode === 'string' && KNOWN_SAFE_DIAGNOSTIC_CODES.has(rawCode)) {
    return rawCode;
  }

  if (err instanceof MaestroExecutionError) {
    return err.code && KNOWN_SAFE_DIAGNOSTIC_CODES.has(err.code)
      ? err.code
      : 'MAESTRO_EXEC_ERROR';
  }

  if (err instanceof PreflightError) {
    return err.code && KNOWN_SAFE_DIAGNOSTIC_CODES.has(err.code)
      ? err.code
      : 'PREFLIGHT_ERROR';
  }

  if (err instanceof OtpClientError) {
    return 'OTP_CLIENT_ERROR';
  }

  if (err instanceof ScenarioSelectionError) {
    return err.code && KNOWN_SAFE_DIAGNOSTIC_CODES.has(err.code)
      ? err.code
      : 'SCENARIO_NOT_FOUND';
  }

  return 'TECHNICAL_ERROR';
}

/**
 * Determina se um erro ocorrido na execução de um cenário é fatal para a suíte.
 * Baseia-se estritamente em classes e códigos de erro conhecidos.
 * Erros desconhecidos são tratados preventivamente como fatais para evitar execuções inseguras.
 */
export function isFatalError(err: unknown): boolean {
  if (!err) {
    return true;
  }

  // Falha recuperável marcada explicitamente (ex: em testes ou falhas parciais controladas)
  if ((err as any).isRecoverable === true) {
    return false;
  }

  // Códigos de erro explícitos da infraestrutura
  const code = (err as any)?.code;
  if (
    code === 'ENOENT' ||
    code === 'SPAWN_FAILED' ||
    code === 'PROCESS_ERROR' ||
    code === 'TESTS_DIR_NOT_FOUND' ||
    code === 'MAESTRO_NOT_FOUND' ||
    code === 'EACCES' ||
    code === 'MODULE_NOT_FOUND'
  ) {
    return true;
  }

  // Falha na inicialização do Maestro
  if (err instanceof MaestroExecutionError) {
    return true;
  }

  // Erro de diretório de testes inexistente
  if (err instanceof ScenarioSelectionError && err.code === 'TESTS_DIR_NOT_FOUND') {
    return true;
  }

  // Causa raiz do erro
  const causeCode = (err as any)?.cause?.code;
  if (causeCode === 'ENOENT' || causeCode === 'SPAWN_FAILED') {
    return true;
  }

  // Por padrão de segurança, exceções desconhecidas não são assumidas como recuperáveis
  return true;
}

/**
 * Executa uma suíte de cenários sequencialmente (all ou por tag), consolidando os relatórios.
 */
export async function runSuite(options: RunSuiteOptions): Promise<RunSuiteResult> {
  const projectRoot = options.projectRoot || path.resolve(process.cwd());
  const env = options.env || process.env;
  const platform = options.platform || process.platform;

  // 1. Seleção e validação do conjunto de cenários
  const selection = resolveScenarioSelection({
    target: options.target,
    tag: options.tag,
    projectRoot,
  });

  const { scope, tag, scenarios } = selection;

  // 2. Identificador único de sessão e diretório de artefatos
  const sessionId = options.sessionId || generateSessionId();
  const sessionDir = path.resolve(projectRoot, 'artifacts', 'results', sessionId);
  fs.mkdirSync(sessionDir, { recursive: true });

  // 3. Documentação do risco de reutilização de sessão quando executado sem ClearState
  if (!options.clearState) {
    console.log(
      '[INFO] Execucao sem --clear-state: o estado previo do aplicativo sera preservado entre cenarios. Risco de interferencia ou reutilizacao indesejada de sessao autenticada.'
    );
  }

  // 4. Cabeçalho estruturado da suíte
  const scopeDescription =
    scope === 'all'
      ? 'Todos os cenários (all)'
      : scope === 'tag'
      ? `Por tag: '${tag}'`
      : `Cenário individual: ${scenarios[0]?.id}`;

  console.log('');
  console.log('============================================================');
  console.log('Maestro Test Runner — Execução de Suíte Mobile');
  console.log(`Sessão:     ${sessionId}`);
  console.log(`Escopo:     ${scopeDescription}`);
  console.log(`Cenários:   ${scenarios.length} selecionado(s) (${scenarios.map((s) => s.id).join(', ')})`);
  console.log(`ClearState: ${options.clearState ? 'Sim (CLEAR_STATE=true)' : 'Não (CLEAR_STATE=false)'}`);
  console.log('============================================================');
  console.log('');

  const suiteStartTime = performance.now();
  const results: RunScenarioResult[] = [];
  const unexecutedScenarios: UnexecutedScenario[] = [];

  // Gerenciamento de sessão autenticada ao longo da suíte (inicia como UNKNOWN sem presumir LOGGED_OUT)
  const sessionState: SessionState = options.sessionState || { status: 'UNKNOWN' };

  // 5. Execução sequencial estrita dos cenários selecionados
  for (let i = 0; i < scenarios.length; i++) {
    const scenario = scenarios[i];
    const isScenario12 = scenario.id === '12';
    const scenarioReportPath = isScenario12
      ? undefined
      : path.resolve(sessionDir, `report-${scenario.id}.html`);

    console.log(`>>> [${i + 1}/${scenarios.length}] Executando Cenário ${scenario.id}: ${scenario.name}...`);

    const scenarioStartTime = performance.now();

    try {
      const result = await runScenario({
        target: scenario.id,
        scenario,
        clearState: options.clearState,
        projectRoot,
        sessionId,
        sessionDir,
        reportPath: scenarioReportPath,
        skipWriteReports: true,
        spawnFn: options.spawnFn,
        env,
        platform,
        fetchFn: options.fetchFn,
        sessionState,
        probeSession: options.probeSession,
      });

      results.push(result);

      // Interrupção controlada de falhas em cascata:
      // Se uma pré-condição irrecuperável de sessão impediu a execução,
      // registra uma única falha técnica e marca os demais cenários dependentes como não executados.
      const isUnrecoverablePrecondition =
        result.status === 'FAIL' &&
        result.failureCategory === 'TECHNICAL_ERROR' &&
        result.steps?.some(
          (step) => step.name === 'precondition_check' && step.status === 'FAILED'
        );

      if (isUnrecoverablePrecondition) {
        console.warn('');
        console.warn(`[AVISO] Falha de pré-condição irrecuperável no Cenário ${scenario.id}.`);
        console.warn('[AVISO] Interrompendo execução da suíte para evitar falhas em cascata nos cenários dependentes.');
        console.warn('');

        for (let j = i + 1; j < scenarios.length; j++) {
          const unexecuted = scenarios[j];
          unexecutedScenarios.push({
            id: unexecuted.id,
            name: unexecuted.name,
            reason: `Execucao cancelada: interrupcao controlada por falha de pre-condicao irrecuperavel no cenario ${scenario.id}.`,
          });
        }
        break;
      }
    } catch (err) {
      const elapsedMs = Math.round(performance.now() - scenarioStartTime);
      const safeCode = getSafeDiagnosticCode(err);
      const fatal = isFatalError(err);

      // Preservação do resultado parcial gerado internamente por runScenario
      let errorResult: RunScenarioResult;
      if (err && typeof err === 'object' && (err as any).scenarioResult) {
        errorResult = (err as any).scenarioResult;
        if (typeof errorResult.durationMs !== 'number' || errorResult.durationMs <= 0) {
          errorResult.durationMs = elapsedMs;
        }
      } else {
        errorResult = {
          scenario,
          sessionId,
          reportPath: scenarioReportPath || path.resolve(sessionDir, `report-${scenario.id}.html`),
          sessionDir,
          durationMs: elapsedMs,
          exitCode: 1,
          status: 'ERROR',
          failureCategory: 'TECHNICAL_ERROR',
        };
      }
      results.push(errorResult);

      if (fatal) {
        console.error('');
        console.error(`[FATAL] Falha fatal de infraestrutura no Cenário ${scenario.id} (codigo: ${safeCode}).`);
        console.error('[FATAL] Interrompendo a execução da suíte para os cenários restantes.');
        console.error('');

        for (let j = i + 1; j < scenarios.length; j++) {
          const unexecuted = scenarios[j];
          unexecutedScenarios.push({
            id: unexecuted.id,
            name: unexecuted.name,
            reason: `Execucao cancelada: interrupcao por falha fatal (${safeCode}) no cenario ${scenario.id}.`,
          });
        }
        break;
      } else {
        console.warn('');
        console.warn(`[AVISO] Falha recuperável no Cenário ${scenario.id} (codigo: ${safeCode}). Prosseguindo para o próximo cenário.`);
        console.warn('');
      }
    }
  }

  // 6. Medição da duração observada total da suíte (tempo de relógio, sem soma de etapas aninhadas)
  const suiteDurationMs = Math.round(performance.now() - suiteStartTime);

  // 7. Determinação do status geral e exit code
  let overallStatus: ScenarioExecutionStatus = 'PASS';
  if (results.some((r) => r.status === 'ERROR') || unexecutedScenarios.length > 0) {
    overallStatus = 'ERROR';
  } else if (results.some((r) => r.status === 'FAIL')) {
    overallStatus = 'FAIL';
  } else if (results.length === 0) {
    overallStatus = 'ERROR';
  }

  const exitCode = overallStatus === 'PASS' ? 0 : 1;

  // 8. Emissão de relatórios estruturados consolidados
  const { jsonPath, junitPath } = writeReports(results, sessionDir);
  const suiteSummaryPath = writeSuiteSummary({
    sessionId,
    scope,
    tag,
    selectedScenarios: scenarios,
    results,
    unexecutedScenarios,
    durationMs: suiteDurationMs,
    overallStatus,
    exitCode,
    outputDir: sessionDir,
  });

  // 9. Resumo final legível no console
  const passedCount = results.filter((r) => r.status === 'PASS').length;
  const failedCount = results.filter((r) => r.status === 'FAIL').length;
  const errorCount = results.filter((r) => r.status === 'ERROR').length;
  const notRunCount = unexecutedScenarios.length;

  console.log('');
  console.log('============================================================');
  console.log('Resumo Consolidado da Suíte');
  console.log('------------------------------------------------------------');
  console.log(`Sessão:        ${sessionId}`);
  console.log(`Status Geral:  ${overallStatus}`);
  console.log(`Exit Code:     ${exitCode}`);
  console.log(`Duração Total: ${formatDuration(suiteDurationMs)} (${suiteDurationMs}ms)`);
  console.log(
    `Cenários:      ${scenarios.length} total | ${passedCount} pass | ${failedCount} fail | ${errorCount} error | ${notRunCount} não executado(s)`
  );
  if (notRunCount > 0) {
    console.log('Cenários não executados:');
    for (const u of unexecutedScenarios) {
      console.log(`  - ${u.id} (${u.name}): ${u.reason}`);
    }
  }
  console.log(`Relatório JSON:  ${jsonPath}`);
  console.log(`Relatório JUnit: ${junitPath}`);
  console.log(`Resumo da Suíte: ${suiteSummaryPath}`);
  console.log('============================================================');
  console.log('');

  return {
    sessionId,
    sessionDir,
    scope,
    tag,
    selectedScenarios: scenarios,
    results,
    unexecutedScenarios,
    durationMs: suiteDurationMs,
    exitCode,
    status: overallStatus,
    executionSummaryPath: jsonPath,
    junitPath,
    suiteSummaryPath,
  };
}
