/**
 * runner/runner.test.mts
 * Testes unitários para o runner TypeScript do Maestro.
 * Execução: node --test runner/runner.test.mts
 */

import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';

import {
  validateScenarioTarget,
  findScenarioFile,
  getAllScenarios,
  selectScenariosByTag,
  selectScenariosByIds,
  resolveScenarioSelection,
  parseCliArgs,
  getKnownTags,
  extractTagsFromYaml,
  ScenarioSelectionError,
  isScenarioEligibleForSessionReuse,
  isScenarioEligibleForResume,
  isTransactionalScenario,
  getResumeContract,
  RESUME_CONTRACTS,
} from './scenario-selector.mts';
import {
  runPreflight,
  getFlowContentWithSubflows,
  PreflightError,
} from './preflight.mts';
import {
  resolveMaestroExecutable,
  filterChildEnv,
  buildMaestroCommand,
  executeMaestro,
  validateSafeArgument,
  MaestroExecutionError,
  ALLOWED_CHILD_MAESTRO_VARS,
} from './maestro-process.mts';
import {
  generateSessionId,
  formatDuration,
  runScenario as runScenarioImpl,
  runSuite as runSuiteImpl,
  isFatalError,
  getSafeDiagnosticCode,
} from './runner.mts';
import { validateExecutionSummary } from '../qa-intelligence/analyze.mts';
import type { RunScenarioOptions, RunSuiteOptions, ScenarioInfo } from './types.mts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

// Unit tests must never fall back to real child processes or network requests.
let blockedExternalCalls = 0;

const blockRealSpawn: NonNullable<RunScenarioOptions['spawnFn']> = () => {
  blockedExternalCalls++;
  throw new Error('Unexpected real child process in runner unit test');
};

const blockRealFetch: typeof fetch = async () => {
  blockedExternalCalls++;
  throw new Error('Unexpected real network request in runner unit test');
};

// Even if the runner catches an error, fail the test when a default guard fires.
afterEach(() => {
  const count = blockedExternalCalls;
  blockedExternalCalls = 0;
  assert.strictEqual(count, 0, 'Unexpected external operation: provide an explicit mock');
});

function runScenario(options: RunScenarioOptions) {
  return runScenarioImpl({
    ...options,
    env: options.env ?? {},
    spawnFn: options.spawnFn ?? blockRealSpawn,
    fetchFn: options.fetchFn ?? blockRealFetch,
  });
}

function runSuite(options: RunSuiteOptions) {
  return runSuiteImpl({
    ...options,
    env: options.env ?? {},
    spawnFn: options.spawnFn ?? blockRealSpawn,
    fetchFn: options.fetchFn ?? blockRealFetch,
  });
}

// Helper para criar child process simulado
function createMockChildProcess(options: {
  exitCode?: number;
  emitError?: Error | null;
  syncThrow?: boolean;
  delayMs?: number;
} = {}) {
  const { exitCode = 0, emitError = null, syncThrow = false, delayMs = 5 } = options;

  if (syncThrow) {
    throw new Error('Falha sincrona de spawn');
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

const createMockFetch = (otpValue: string = '654321', shouldFail: boolean = false, status: number = 200) => {
  return (async (_url: string | URL | Request) => {
    if (shouldFail) {
      throw new Error('Falha de comunicacao com a API de OTP');
    }
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => ({ token: otpValue }),
      text: async () => JSON.stringify({ token: otpValue }),
    } as any;
  }) as typeof fetch;
};

// Referências explícitas e independentes do catálogo para validação das expectativas de teste
const EXPECTED_ALL_DISCOVERED_IDS = Array.from({ length: 36 }, (_, i) =>
  String(i + 1).padStart(2, '0')
);
const EXPECTED_CONVENTIONAL_SCENARIO_IDS = EXPECTED_ALL_DISCOVERED_IDS.filter(
  (id) => id !== '33' && id !== '35' && id !== '36'
);
const EXPECTED_PAYMENT_SCENARIO_IDS = [
  '15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26', '27', '28', '29', '34',
];
const EXPECTED_REQUIRES_OTP_SCENARIO_IDS = [
  '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26', '27', '28', '29', '30', '31', '32', '34',
];

describe('Seleção válida e inválida de cenário', () => {
  it('deve aceitar e normalizar ID "02"', () => {
    const id = validateScenarioTarget('02');
    assert.strictEqual(id, '02');
  });

  it('deve aceitar e normalizar ID numérico "2" para "02"', () => {
    const id = validateScenarioTarget('2');
    assert.strictEqual(id, '02');
  });

  it('deve aceitar IDs válidos entre 01 e 14', () => {
    for (let i = 1; i <= 14; i++) {
      const input = String(i);
      const expected = String(i).padStart(2, '0');
      assert.strictEqual(validateScenarioTarget(input), expected);
    }
  });

  it('deve aceitar e normalizar identificadores do cenário 12 ("12", "012", "12-validate-complete-login")', () => {
    assert.strictEqual(validateScenarioTarget('12'), '12');
    assert.strictEqual(validateScenarioTarget('012'), '12');
    assert.strictEqual(validateScenarioTarget('12-validate-complete-login'), '12');
  });

  it('deve aceitar e normalizar identificadores dos cenários 13 e 14 ("13", "013", "13-validate-successful-logout", "14", "14-validate-logout-cancellation")', () => {
    assert.strictEqual(validateScenarioTarget('13'), '13');
    assert.strictEqual(validateScenarioTarget('013'), '13');
    assert.strictEqual(validateScenarioTarget('13-validate-successful-logout'), '13');
    assert.strictEqual(validateScenarioTarget('14'), '14');
    assert.strictEqual(validateScenarioTarget('014'), '14');
    assert.strictEqual(validateScenarioTarget('14-validate-logout-cancellation'), '14');
  });

  it('deve rejeitar alvo ausente ou vazio', () => {
    for (const empty of [undefined, '', '   ']) {
      assert.throws(
        () => validateScenarioTarget(empty as string),
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'TARGET_MISSING');
          return true;
        }
      );
    }
  });

  it('deve rejeitar IDs numéricos fora da faixa permitida (00, 15, 99)', () => {
    for (const outOfRange of ['00', '0', '15', '99']) {
      assert.throws(
        () => validateScenarioTarget(outOfRange),
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'OUT_OF_RANGE');
          return true;
        }
      );
    }
  });

  it('deve localizar com sucesso o arquivo do cenário 02 na estrutura real', () => {
    const scenario = findScenarioFile('02', projectRoot);
    assert.strictEqual(scenario.id, '02');
    assert.ok(scenario.name.includes('02-validate-cpf-mask'));
    assert.ok(scenario.filePath.endsWith('.yaml'));
    assert.ok(fs.existsSync(scenario.filePath));
  });

  it('deve localizar com sucesso o arquivo do cenário 12 na estrutura real', () => {
    const scenario = findScenarioFile('12', projectRoot);
    assert.strictEqual(scenario.id, '12');
    assert.ok(scenario.name.includes('12-validate-complete-login'));
    assert.ok(scenario.filePath.endsWith('.yaml'));
    assert.ok(fs.existsSync(scenario.filePath));
  });

  it('deve localizar com sucesso o arquivo do cenário 13 na estrutura real', () => {
    const scenario = findScenarioFile('13', projectRoot);
    assert.strictEqual(scenario.id, '13');
    assert.ok(scenario.name.includes('13-validate-successful-logout'));
    assert.ok(scenario.filePath.endsWith('.yaml'));
    assert.ok(fs.existsSync(scenario.filePath));
  });

  it('deve localizar com sucesso o arquivo do cenário 14 na estrutura real', () => {
    const scenario = findScenarioFile('14', projectRoot);
    assert.strictEqual(scenario.id, '14');
    assert.ok(scenario.name.includes('14-validate-logout-cancellation'));
    assert.ok(scenario.filePath.endsWith('.yaml'));
    assert.ok(fs.existsSync(scenario.filePath));
  });

  it('deve localizar com sucesso os arquivos dos cenários 30, 31 e 32 na estrutura real', () => {
    for (const id of ['30', '31', '32']) {
      const scenario = findScenarioFile(id, projectRoot);
      assert.strictEqual(scenario.id, id);
      assert.ok(scenario.filePath.endsWith('.yaml'));
      assert.ok(fs.existsSync(scenario.filePath));
    }
  });

  it('deve lançar erro com lista de cenários disponíveis se o arquivo não for encontrado', () => {
    assert.throws(
      () => findScenarioFile('99', projectRoot),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'SCENARIO_NOT_FOUND');
        assert.ok(err.message.includes('Cenarios disponiveis'));
        assert.ok(err.message.includes('12'));
        return true;
      }
    );
  });
});

describe('Validação e seleção de cenários no Marco 05.2 (all, tags e alvos)', () => {
  it('deve aceitar e normalizar "all" e "ALL" como alvo de suíte completa', () => {
    assert.strictEqual(validateScenarioTarget('all'), 'all');
    assert.strictEqual(validateScenarioTarget('ALL'), 'all');
  });

  it('deve rejeitar "suite" informando a faixa ou uso correto de "all"', () => {
    for (const target of ['suite', 'SUITE']) {
      assert.throws(
        () => validateScenarioTarget(target),
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'OUT_OF_RANGE');
          assert.ok(err.message.includes("'all'"));
          return true;
        }
      );
    }
  });

  it('deve rejeitar argumentos de tag passados inadvertidamente como identificador de alvo', () => {
    for (const tagTarget of ['--tag=smoke', '-Tag', '-t', 'authentication,cpf']) {
      assert.throws(
        () => validateScenarioTarget(tagTarget),
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'TAGS_NOT_SUPPORTED');
          assert.ok(err.message.includes('--tag'));
          return true;
        }
      );
    }
  });
});

describe('Construção segura da execução do Maestro e eliminação de DEP0190', () => {
  const dummyScenario: ScenarioInfo = {
    id: '02',
    name: '02-validate-cpf-mask',
    fileName: '02-validate-cpf-mask.yaml',
    filePath: path.resolve(projectRoot, 'tests', 'authentication', '02-validate-cpf-mask.yaml'),
  };

  it('deve resolver executável .bat no Windows e binary no Unix', () => {
    const unixExec = resolveMaestroExecutable('linux');
    assert.strictEqual(unixExec, 'maestro');

    const winExec = resolveMaestroExecutable('win32');
    assert.ok(winExec.toLowerCase().endsWith('.bat'));
  });

  it('deve configurar shell: false no Windows invocando cmd.exe explicitamente (sem DEP0190)', () => {
    const cmdWin = buildMaestroCommand({
      scenario: dummyScenario,
      reportPath: 'C:\\artifacts\\results\\session\\report.html',
      sessionDir: 'C:\\artifacts\\results\\session',
      extraArgs: ['-e', 'CLEAR_STATE=false'],
      platform: 'win32',
      sourceEnv: { ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
    });

    // Ausência da combinação depreciada DEP0190
    assert.strictEqual(cmdWin.options.shell, false);
    assert.strictEqual(cmdWin.executable, 'C:\\Windows\\System32\\cmd.exe');
    assert.strictEqual(cmdWin.args[0], '/d');
    assert.strictEqual(cmdWin.args[1], '/s');
    assert.strictEqual(cmdWin.args[2], '/c');
    assert.ok(cmdWin.args[3].toLowerCase().endsWith('.bat'));
    assert.ok(cmdWin.args.includes('test'));
    assert.ok(cmdWin.args.includes('--no-ansi'));
  });

  it('deve configurar shell: false no Unix executando o binário maestro diretamente', () => {
    const cmdUnix = buildMaestroCommand({
      scenario: dummyScenario,
      reportPath: '/artifacts/results/session/report.html',
      sessionDir: '/artifacts/results/session',
      extraArgs: ['-e', 'CLEAR_STATE=false'],
      platform: 'linux',
    });

    assert.strictEqual(cmdUnix.options.shell, false);
    assert.strictEqual(cmdUnix.executable, 'maestro');
    assert.strictEqual(cmdUnix.args[0], 'test');
    assert.strictEqual(cmdUnix.args[1], '--no-ansi');
  });

  it('deve suportar caminhos com espaços de forma segura', () => {
    const spaceReportPath = 'C:\\Meus Projetos\\maestro-poc\\artifacts\\results\\session\\report.html';
    const spaceSessionDir = 'C:\\Meus Projetos\\maestro-poc\\artifacts\\results\\session';

    const cmd = buildMaestroCommand({
      scenario: dummyScenario,
      reportPath: spaceReportPath,
      sessionDir: spaceSessionDir,
      extraArgs: ['-e', 'CLEAR_STATE=false'],
      platform: 'win32',
    });

    assert.ok(cmd.args.includes(`--output=${spaceReportPath}`));
    assert.ok(cmd.args.includes(`--test-output-dir=${spaceSessionDir}`));
    assert.strictEqual(cmd.options.shell, false);
  });

  it('deve validar e rejeitar caracteres perigosos do shell em argumentos', () => {
    const dangerousArgs = [
      'arg&echo hacked',
      'arg|dir',
      'arg>output.txt',
      'arg<input.txt',
      'arg%PATH%',
      'arg^carets',
      'arg"quotes',
      'arg\nnewline',
      'arg\rcarriage',
    ];

    for (const dangerous of dangerousArgs) {
      assert.throws(
        () => validateSafeArgument(dangerous),
        (err: any) => {
          assert.ok(err instanceof MaestroExecutionError);
          assert.strictEqual(err.code, 'UNSAFE_SHELL_CHARACTERS');
          return true;
        }
      );
    }
  });

  it('deve filtrar variáveis de ambiente e encaminhar apenas variáveis autorizadas ao processo filho', () => {
    const sourceEnv: NodeJS.ProcessEnv = {
      PATH: 'C:\\bin;C:\\Windows',
      JAVA_HOME: 'C:\\java',
      SUPER_SECRET_TOKEN: 'sensitive-token-12345',
      TEST_PASSWORD: 'secret-password-xyz',
      API_KEY: 'secret-key-999',
      MAESTRO_UNAUTHORIZED: 'danger-val',
      MAESTRO_CUSTOM_FLAG: 'custom_value',
    };

    const explicitChildEnv = {
      MAESTRO_TEST_CPF: '01234567890',
      MAESTRO_FORBIDDEN: 'should-not-pass',
    };

    const filtered = filterChildEnv(sourceEnv, explicitChildEnv);
    assert.strictEqual(filtered.PATH, 'C:\\bin;C:\\Windows');
    assert.strictEqual(filtered.JAVA_HOME, 'C:\\java');
    assert.strictEqual(filtered.MAESTRO_TEST_CPF, '01234567890');
    // Não herda variáveis não autorizadas do parent env
    assert.strictEqual(filtered.MAESTRO_UNAUTHORIZED, undefined);
    assert.strictEqual(filtered.MAESTRO_CUSTOM_FLAG, undefined);
    assert.strictEqual(filtered.SUPER_SECRET_TOKEN, undefined);
    assert.strictEqual(filtered.TEST_PASSWORD, undefined);
    assert.strictEqual(filtered.API_KEY, undefined);
    // Não encaminha variáveis fora da lista explícita permitida
    assert.strictEqual(filtered.MAESTRO_FORBIDDEN, undefined);
  });
});

describe('Proteção de dados sensíveis e preflight', () => {
  const dummyScenario: ScenarioInfo = {
    id: '02',
    name: '02-validate-cpf-mask',
    fileName: '02-validate-cpf-mask.yaml',
    filePath: path.resolve(projectRoot, 'tests', 'authentication', '02-validate-cpf-mask.yaml'),
  };

  it('preflight do cenário 02 não deve exigir credenciais sensíveis e deve definir CLEAR_STATE=false por padrão', () => {
    const preflight = runPreflight(dummyScenario.filePath, {}, false);
    assert.strictEqual(preflight.needsCpf, false);
    assert.strictEqual(preflight.needsPassword, false);
    assert.strictEqual(preflight.needsInvalidSmsCode, false);
    assert.deepStrictEqual(preflight.extraArgs, ['-e', 'CLEAR_STATE=false']);
    assert.deepStrictEqual(preflight.childEnv, {});
  });

  it('preflight deve aplicar CLEAR_STATE=true quando solicitado', () => {
    const preflight = runPreflight(dummyScenario.filePath, {}, true);
    assert.deepStrictEqual(preflight.extraArgs, ['-e', 'CLEAR_STATE=true']);
  });

  it('cenários sem credenciais não recebem dados sensíveis no childEnv ou argumentos', () => {
    const fullEnv = {
      TEST_CPF: '12345678901',
      TEST_PASSWORD: '123456',
      INVALID_SMS_CODE: '654321',
    };
    const preflight = runPreflight(dummyScenario.filePath, fullEnv, false);
    assert.strictEqual(preflight.needsCpf, false);
    assert.strictEqual(preflight.needsPassword, false);
    assert.strictEqual(preflight.needsInvalidSmsCode, false);
    assert.strictEqual(preflight.childEnv.MAESTRO_TEST_CPF, undefined);
    assert.strictEqual(preflight.childEnv.MAESTRO_TEST_PASSWORD, undefined);
    assert.strictEqual(preflight.childEnv.MAESTRO_INVALID_SMS_CODE, undefined);
  });

  it('cenários com credenciais recebem somente as variáveis necessárias considerando subflows', () => {
    const fullEnv = {
      TEST_CPF: '12345678901',
      TEST_PASSWORD: '123456',
      INVALID_SMS_CODE: '654321',
    };

    // Cenário 06: apenas CPF
    const sc06Path = path.resolve(projectRoot, 'tests', 'authentication', '06-navigate-to-password-screen.yaml');
    const p06 = runPreflight(sc06Path, fullEnv);
    assert.strictEqual(p06.needsCpf, true);
    assert.strictEqual(p06.needsPassword, false);
    assert.strictEqual(p06.needsInvalidSmsCode, false);
    assert.strictEqual(p06.childEnv.MAESTRO_TEST_CPF, '12345678901');
    assert.strictEqual(p06.childEnv.MAESTRO_TEST_PASSWORD, undefined);
    assert.strictEqual(p06.childEnv.MAESTRO_INVALID_SMS_CODE, undefined);

    // Cenário 07: utiliza navigate-to-password.yaml (apenas CPF)
    const sc07Path = path.resolve(projectRoot, 'tests', 'authentication', '07-validate-invalid-password.yaml');
    const p07 = runPreflight(sc07Path, fullEnv);
    assert.strictEqual(p07.needsCpf, true);
    assert.strictEqual(p07.needsPassword, false);
    assert.strictEqual(p07.needsInvalidSmsCode, false);
    assert.strictEqual(p07.childEnv.MAESTRO_TEST_CPF, '12345678901');
    assert.strictEqual(p07.childEnv.MAESTRO_TEST_PASSWORD, undefined);

    // Cenário 08: CPF e Senha
    const sc08Path = path.resolve(projectRoot, 'tests', 'authentication', '08-validate-successful-login.yaml');
    const p08 = runPreflight(sc08Path, fullEnv);
    assert.strictEqual(p08.needsCpf, true);
    assert.strictEqual(p08.needsPassword, true);
    assert.strictEqual(p08.needsInvalidSmsCode, false);
    assert.strictEqual(p08.childEnv.MAESTRO_TEST_CPF, '12345678901');
    assert.strictEqual(p08.childEnv.MAESTRO_TEST_PASSWORD, '123456');
    assert.strictEqual(p08.childEnv.MAESTRO_INVALID_SMS_CODE, undefined);

    // Cenário 11: CPF, Senha e Código SMS inválido
    const sc11Path = path.resolve(projectRoot, 'tests', 'authentication', '11-validate-invalid-sms-code.yaml');
    const p11 = runPreflight(sc11Path, fullEnv);
    assert.strictEqual(p11.needsCpf, true);
    assert.strictEqual(p11.needsPassword, true);
    assert.strictEqual(p11.needsInvalidSmsCode, true);
    assert.strictEqual(p11.childEnv.MAESTRO_TEST_CPF, '12345678901');
    assert.strictEqual(p11.childEnv.MAESTRO_TEST_PASSWORD, '123456');
    assert.strictEqual(p11.childEnv.MAESTRO_INVALID_SMS_CODE, '654321');
  });

  it('credenciais ausentes ou inválidas impedem a inicialização', () => {
    const sc06Path = path.resolve(projectRoot, 'tests', 'authentication', '06-navigate-to-password-screen.yaml');
    const sc08Path = path.resolve(projectRoot, 'tests', 'authentication', '08-validate-successful-login.yaml');
    const sc11Path = path.resolve(projectRoot, 'tests', 'authentication', '11-validate-invalid-sms-code.yaml');

    // TEST_CPF ausente
    assert.throws(
      () => runPreflight(sc06Path, {}),
      (err: any) => {
        assert.ok(err instanceof PreflightError);
        assert.strictEqual(err.code, 'MISSING_CONFIG');
        assert.ok(err.message.includes('TEST_CPF obrigatorio'));
        return true;
      }
    );

    // TEST_CPF com formato inválido (menos de 11 dígitos)
    assert.throws(
      () => runPreflight(sc06Path, { TEST_CPF: '12345' }),
      (err: any) => {
        assert.ok(err instanceof PreflightError);
        assert.strictEqual(err.code, 'INVALID_CONFIG');
        assert.ok(err.message.includes('11 digitos numericos'));
        assert.ok(!err.message.includes('12345')); // Não expõe o valor
        return true;
      }
    );

    // TEST_PASSWORD ausente no cenário 08
    assert.throws(
      () => runPreflight(sc08Path, { TEST_CPF: '12345678901' }),
      (err: any) => {
        assert.ok(err instanceof PreflightError);
        assert.strictEqual(err.code, 'MISSING_CONFIG');
        assert.ok(err.message.includes('TEST_PASSWORD obrigatorio'));
        return true;
      }
    );

    // TEST_PASSWORD com formato inválido (não 6 dígitos)
    assert.throws(
      () => runPreflight(sc08Path, { TEST_CPF: '12345678901', TEST_PASSWORD: '1234' }),
      (err: any) => {
        assert.ok(err instanceof PreflightError);
        assert.strictEqual(err.code, 'INVALID_CONFIG');
        assert.ok(err.message.includes('seis digitos numericos'));
        assert.ok(!err.message.includes('1234')); // Não expõe o valor
        return true;
      }
    );

    // INVALID_SMS_CODE ausente no cenário 11
    assert.throws(
      () => runPreflight(sc11Path, { TEST_CPF: '12345678901', TEST_PASSWORD: '123456' }),
      (err: any) => {
        assert.ok(err instanceof PreflightError);
        assert.strictEqual(err.code, 'MISSING_CONFIG');
        assert.ok(err.message.includes('INVALID_SMS_CODE obrigatorio'));
        return true;
      }
    );

    // INVALID_SMS_CODE com formato inválido (letras)
    assert.throws(
      () => runPreflight(sc11Path, { TEST_CPF: '12345678901', TEST_PASSWORD: '123456', INVALID_SMS_CODE: 'abcdef' }),
      (err: any) => {
        assert.ok(err instanceof PreflightError);
        assert.strictEqual(err.code, 'INVALID_CONFIG');
        assert.ok(err.message.includes('seis digitos numericos'));
        assert.ok(!err.message.includes('abcdef')); // Não expõe o valor
        return true;
      }
    );

    // OTP_API_BASE_URL ausente no cenário 12
    const sc12Path = path.resolve(projectRoot, 'tests', 'authentication', '12-validate-complete-login.yaml');
    assert.throws(
      () => runPreflight(sc12Path, { TEST_CPF: '12345678901', TEST_PASSWORD: '123456' }),
      (err: any) => {
        assert.ok(err instanceof PreflightError);
        assert.strictEqual(err.code, 'MISSING_CONFIG');
        assert.ok(err.message.includes('OTP_API_BASE_URL obrigatorio'));
        return true;
      }
    );

    // OTP_API_BASE_URL inválida (não HTTPS) no cenário 12
    assert.throws(
      () => runPreflight(sc12Path, {
        TEST_CPF: '12345678901',
        TEST_PASSWORD: '123456',
        OTP_API_BASE_URL: 'http://api-homologacao.exemplo.com/signin-otp',
      }),
      (err: any) => {
        assert.ok(err instanceof PreflightError);
        assert.strictEqual(err.code, 'INVALID_CONFIG');
        assert.ok(err.message.includes('HTTPS'));
        return true;
      }
    );
  });

  it('preflight do cenário 12 valida configurações e isola childEnv estritamente', () => {
    const sc12Path = path.resolve(projectRoot, 'tests', 'authentication', '12-validate-complete-login.yaml');
    const preflight = runPreflight(sc12Path, {
      TEST_CPF: '01234567890',
      TEST_PASSWORD: '012345',
      OTP_API_BASE_URL: 'https://api-homologacao.exemplo.com/signin-otp',
    });

    assert.strictEqual(preflight.needsCpf, true);
    assert.strictEqual(preflight.needsPassword, true);
    assert.strictEqual(preflight.needsOtpApi, true);
    assert.strictEqual(preflight.childEnv.MAESTRO_TEST_CPF, '01234567890');
    assert.strictEqual(preflight.childEnv.MAESTRO_TEST_PASSWORD, '012345');
    // OTP_API_BASE_URL e MAESTRO_OTP_CODE não devem constar no childEnv do preflight
    assert.strictEqual((preflight.childEnv as any).OTP_API_BASE_URL, undefined);
    assert.strictEqual((preflight.childEnv as any).MAESTRO_OTP_CODE, undefined);
  });

  it('preflight dos cenários 13 e 14 valida identificação de OTP (needsOtpApi, needsCpf, needsPassword)', () => {
    const fullEnv = {
      TEST_CPF: '01234567890',
      TEST_PASSWORD: '012345',
      OTP_API_BASE_URL: 'https://api-homologacao.exemplo.com/signin-otp',
    };

    const sc13Path = path.resolve(projectRoot, 'tests', 'authentication', '13-validate-successful-logout.yaml');
    const p13 = runPreflight(sc13Path, fullEnv);
    assert.strictEqual(p13.needsCpf, true);
    assert.strictEqual(p13.needsPassword, true);
    assert.strictEqual(p13.needsOtpApi, true);
    assert.strictEqual(p13.childEnv.MAESTRO_TEST_CPF, '01234567890');
    assert.strictEqual(p13.childEnv.MAESTRO_TEST_PASSWORD, '012345');

    const sc14Path = path.resolve(projectRoot, 'tests', 'authentication', '14-validate-logout-cancellation.yaml');
    const p14 = runPreflight(sc14Path, fullEnv);
    assert.strictEqual(p14.needsCpf, true);
    assert.strictEqual(p14.needsPassword, true);
    assert.strictEqual(p14.needsOtpApi, true);
    assert.strictEqual(p14.childEnv.MAESTRO_TEST_CPF, '01234567890');
    assert.strictEqual(p14.childEnv.MAESTRO_TEST_PASSWORD, '012345');
  });

  it('zeros à esquerda são rigorosamente preservados', () => {
    const sc11Path = path.resolve(projectRoot, 'tests', 'authentication', '11-validate-invalid-sms-code.yaml');
    const preflight = runPreflight(sc11Path, {
      TEST_CPF: '01234567890',
      TEST_PASSWORD: '012345',
      INVALID_SMS_CODE: '001234',
    });

    assert.strictEqual(preflight.childEnv.MAESTRO_TEST_CPF, '01234567890');
    assert.strictEqual(preflight.childEnv.MAESTRO_TEST_PASSWORD, '012345');
    assert.strictEqual(preflight.childEnv.MAESTRO_INVALID_SMS_CODE, '001234');
  });

  it('nenhum segredo aparece nos argumentos CLI produzidos pelo runner', () => {
    const sc08Path = path.resolve(projectRoot, 'tests', 'authentication', '08-validate-successful-login.yaml');
    const secretCpf = '01234567890';
    const secretPassword = '012345';
    const preflight = runPreflight(sc08Path, {
      TEST_CPF: secretCpf,
      TEST_PASSWORD: secretPassword,
    });

    const command = buildMaestroCommand({
      scenario: {
        id: '08',
        name: '08-validate-successful-login',
        fileName: '08-validate-successful-login.yaml',
        filePath: sc08Path,
      },
      reportPath: 'artifacts/results/test/report.html',
      sessionDir: 'artifacts/results/test',
      extraArgs: preflight.extraArgs,
      sourceEnv: { TEST_CPF: secretCpf, TEST_PASSWORD: secretPassword },
      childEnv: preflight.childEnv,
    });

    const joinedArgs = command.args.join(' ');
    assert.ok(!joinedArgs.includes(secretCpf), 'CPF não deve estar nos argumentos');
    assert.ok(!joinedArgs.includes(secretPassword), 'Senha não deve estar nos argumentos');
    assert.ok(!joinedArgs.includes('-e TEST_'), 'Não deve haver parâmetros -e para credenciais');
    assert.ok(!joinedArgs.includes('-e MAESTRO_TEST_'), 'Não deve haver parâmetros -e para variáveis MAESTRO_');
  });

  it('mantém bloqueio preventivo CREDENTIALS_BLOCKED_FOR_SECURITY para fluxos que ainda contêm variáveis legadas sem prefixo MAESTRO_', () => {
    const tempFlowPath = path.resolve(projectRoot, 'artifacts', 'temp-legacy-flow.yaml');
    try {
      fs.writeFileSync(tempFlowPath, 'appId: com.brapp.work\n---\n- inputText: ${TEST_CPF}\n');
      assert.throws(
        () => runPreflight(tempFlowPath, { TEST_CPF: '12345678901' }),
        (err: any) => {
          assert.ok(err instanceof PreflightError);
          assert.strictEqual(err.code, 'CREDENTIALS_BLOCKED_FOR_SECURITY');
          assert.ok(err.message.includes('TEST_CPF'));
          assert.ok(err.message.includes('MAESTRO_*'));
          return true;
        }
      );
    } finally {
      if (fs.existsSync(tempFlowPath)) {
        fs.unlinkSync(tempFlowPath);
      }
    }
  });

  it('as referências aos nomes de variáveis nos fluxos 01 a 14 e subflow da etapa B correspondem estritamente ao contrato do runner', () => {
    for (let i = 1; i <= 14; i++) {
      const id = String(i).padStart(2, '0');
      const sc = findScenarioFile(id, projectRoot);
      const content = getFlowContentWithSubflows(sc.filePath);
      assert.ok(
        !/(?<!MAESTRO_)TEST_CPF\b/.test(content),
        `Cenário ${id} não deve ter TEST_CPF sem prefixo MAESTRO_`
      );
      assert.ok(
        !/(?<!MAESTRO_)TEST_PASSWORD\b/.test(content),
        `Cenário ${id} não deve ter TEST_PASSWORD sem prefixo MAESTRO_`
      );
      assert.ok(
        !/(?<!MAESTRO_)INVALID_SMS_CODE\b/.test(content),
        `Cenário ${id} não deve ter INVALID_SMS_CODE sem prefixo MAESTRO_`
      );
      assert.ok(
        !/(?<!MAESTRO_)OTP_CODE\b/.test(content),
        `Cenário ${id} não deve ter OTP_CODE sem prefixo MAESTRO_`
      );
    }

    const stageBPath = path.resolve(projectRoot, 'subflows', 'complete-login-stage-b.yaml');
    const stageBContent = getFlowContentWithSubflows(stageBPath);
    assert.ok(
      !/(?<!MAESTRO_)TEST_CPF\b/.test(stageBContent),
      'Etapa B não deve ter TEST_CPF sem prefixo MAESTRO_'
    );
    assert.ok(
      !/(?<!MAESTRO_)TEST_PASSWORD\b/.test(stageBContent),
      'Etapa B não deve ter TEST_PASSWORD sem prefixo MAESTRO_'
    );
    assert.ok(
      !/(?<!MAESTRO_)OTP_CODE\b/.test(stageBContent),
      'Etapa B não deve ter OTP_CODE sem prefixo MAESTRO_'
    );
  });

  it('preflight deve ler subflows recursivamente via getFlowContentWithSubflows', () => {
    const content = getFlowContentWithSubflows(dummyScenario.filePath);
    assert.ok(content.length > 0);
    assert.ok(content.includes('CLEAR_STATE'));
  });
});

describe('Propagação de códigos de saída com processos simulados', () => {
  const dummyCommand = {
    executable: 'cmd.exe',
    args: ['/d', '/s', '/c', 'maestro.bat', 'test'],
    options: { shell: false },
  };

  it('deve propagar exitCode 0 quando o processo terminar com sucesso', async () => {
    const mockSpawn = () => createMockChildProcess({ exitCode: 0 });
    const code = await executeMaestro(dummyCommand, mockSpawn as any);
    assert.strictEqual(code, 0);
  });

  it('deve propagar exitCode 1 quando o processo terminar com falha de teste', async () => {
    const mockSpawn = () => createMockChildProcess({ exitCode: 1 });
    const code = await executeMaestro(dummyCommand, mockSpawn as any);
    assert.strictEqual(code, 1);
  });

  it('deve propagar exitCode arbitrário do child process (ex: 2)', async () => {
    const mockSpawn = () => createMockChildProcess({ exitCode: 2 });
    const code = await executeMaestro(dummyCommand, mockSpawn as any);
    assert.strictEqual(code, 2);
  });
});

describe('Tratamento de falhas na inicialização do processo', () => {
  const dummyCommand = {
    executable: 'maestro_inexistente',
    args: ['test'],
    options: { shell: false },
  };

  it('deve rejeitar com MaestroExecutionError quando o child process emitir evento de erro (ENOENT)', async () => {
    const enoent = new Error('spawn maestro ENOENT');
    (enoent as any).code = 'ENOENT';
    const mockSpawn = () => createMockChildProcess({ emitError: enoent });

    await assert.rejects(
      () => executeMaestro(dummyCommand, mockSpawn as any),
      (err: any) => {
        assert.ok(err instanceof MaestroExecutionError);
        assert.strictEqual(err.code, 'PROCESS_ERROR');
        assert.ok(err.message.includes('ENOENT'));
        return true;
      }
    );
  });

  it('deve rejeitar com MaestroExecutionError quando spawnFn lançar exceção síncrona', async () => {
    const mockSpawn = () => createMockChildProcess({ syncThrow: true });

    await assert.rejects(
      () => executeMaestro(dummyCommand, mockSpawn as any),
      (err: any) => {
        assert.ok(err instanceof MaestroExecutionError);
        assert.strictEqual(err.code, 'SPAWN_FAILED');
        assert.ok(err.message.includes('Falha sincrona'));
        return true;
      }
    );
  });

  it('não deve converter silenciosamente falha de inicialização em sucesso no runScenario nem suprimir por return em finally', async () => {
    const mockSpawn = () => createMockChildProcess({ syncThrow: true });
    const originalLog = console.log;
    console.log = () => {};

    try {
      await assert.rejects(
        () =>
          runScenario({
            target: '02',
            projectRoot,
            spawnFn: mockSpawn as any,
          }),
        (err: any) => {
          assert.ok(err instanceof MaestroExecutionError);
          assert.strictEqual(err.code, 'SPAWN_FAILED');
          return true;
        }
      );
    } finally {
      console.log = originalLog;
    }
  });
});

describe('Execução completa via runScenario e formatação da saída', () => {
  it('deve executar o cenário 08 via runScenario repassando credenciais exclusivamente no env do processo filho', async () => {
    let capturedOptions: any = null;
    const mockSpawn = (_cmd: string, _args: readonly string[], options: any) => {
      capturedOptions = options;
      return createMockChildProcess({ exitCode: 0, delayMs: 10 });
    };

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '08',
        projectRoot,
        env: {
          TEST_CPF: '01234567890',
          TEST_PASSWORD: '012345',
          INVALID_SMS_CODE: '001234',
        },
        spawnFn: mockSpawn as any,
      });

      assert.strictEqual(result.exitCode, 0);
      assert.strictEqual(result.scenario.id, '08');
      assert.ok(capturedOptions, 'options de spawn deve ser capturado');
      // Deve conter MAESTRO_TEST_CPF e MAESTRO_TEST_PASSWORD preservando zeros à esquerda
      assert.strictEqual(capturedOptions.env.MAESTRO_TEST_CPF, '01234567890');
      assert.strictEqual(capturedOptions.env.MAESTRO_TEST_PASSWORD, '012345');
      // Cenário 08 NÃO precisa de INVALID_SMS_CODE, então NÃO deve receber MAESTRO_INVALID_SMS_CODE
      assert.strictEqual(capturedOptions.env.MAESTRO_INVALID_SMS_CODE, undefined);
      // Não repassa chaves brutas de credenciais
      assert.strictEqual(capturedOptions.env.TEST_CPF, undefined);
      assert.strictEqual(capturedOptions.env.TEST_PASSWORD, undefined);
    } finally {
      console.log = originalLog;
    }
  });
  it('deve executar o cenário 02 com processo simulado, registrando sessão, evidências e duração', async () => {
    const mockSpawn = () => createMockChildProcess({ exitCode: 0, delayMs: 10 });
    const sessionId = 'test_session_20261209_002';

    const capturedLogs: string[] = [];
    const originalLog = console.log;
    console.log = (msg: string) => capturedLogs.push(String(msg));

    try {
      const result = await runScenario({
        target: '02',
        projectRoot,
        sessionId,
        spawnFn: mockSpawn as any,
      });

      assert.strictEqual(result.exitCode, 0);
      assert.strictEqual(result.scenario.id, '02');
      assert.ok(result.scenario.name.includes('02-validate-cpf-mask'));
      assert.strictEqual(result.sessionId, sessionId);
      assert.ok(result.sessionDir.includes(sessionId));
      assert.ok(result.reportPath.endsWith('report.html'));
      assert.ok(result.durationMs >= 5);
      assert.ok(fs.existsSync(result.sessionDir));

      // Validação da formatação do terminal (uma informação por linha, sem [object Object])
      const fullOutput = capturedLogs.join('\n');
      assert.ok(!fullOutput.includes('[object Object]'), 'Saída não deve conter [object Object]');
      assert.ok(capturedLogs.some((l) => l.startsWith('Resultado: PASS')), 'Deve conter linha de Resultado');
      assert.ok(capturedLogs.some((l) => l.startsWith('Duração: ')), 'Deve conter linha de Duração');
      assert.ok(capturedLogs.some((l) => l.startsWith('Exit code: 0')), 'Deve conter linha de Exit code');
      assert.ok(capturedLogs.some((l) => l.startsWith('Relatório: ')), 'Deve conter linha de Relatório');
    } finally {
      console.log = originalLog;
    }
  });

  it('deve formatar durações de forma legível', () => {
    assert.strictEqual(formatDuration(500), '0.50s');
    assert.strictEqual(formatDuration(1500), '1.50s');
    assert.strictEqual(formatDuration(65000), '1m 5s');
    assert.strictEqual(formatDuration(125000), '2m 5s');
  });

  it('deve gerar sessionId no formato yyyy-MM-dd_HHmmss_fff', () => {
    const date = new Date(2026, 11, 9, 14, 30, 45, 123);
    const sid = generateSessionId(date);
    assert.strictEqual(sid, '2026-12-09_143045_123');
  });
});

describe('Orquestração da autenticação completa (Cenário 12) em duas etapas com resolução de OTP', () => {
  const dummy12Env = {
    TEST_CPF: '01234567890',
    TEST_PASSWORD: '012345',
    OTP_API_BASE_URL: 'https://api-homologacao.exemplo.com/signin-otp',
  };

  it('deve executar a jornada na ordem correta: etapa A, API e etapa B', async () => {
    const executionOrder: string[] = [];
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const isStageA = args.some((a) => a.includes('12-validate-complete-login.yaml'));
      const isStageB = args.some((a) => a.includes('complete-login-stage-b.yaml'));
      if (isStageA) executionOrder.push('stage-a');
      if (isStageB) executionOrder.push('stage-b');
      return createMockChildProcess({ exitCode: 0, delayMs: 5 });
    };

    const mockFetch = async () => {
      executionOrder.push('api-otp');
      return {
        ok: true,
        status: 200,
        json: async () => ({ token: '654321' }),
      } as any;
    };

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '12',
        projectRoot,
        env: dummy12Env,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
      });

      assert.strictEqual(result.exitCode, 0);
      assert.deepStrictEqual(executionOrder, ['stage-a', 'api-otp', 'stage-b']);
    } finally {
      console.log = originalLog;
    }
  });

  it('deve interromper o fluxo quando a etapa A falhar (não consulta API nem executa etapa B)', async () => {
    let apiCalled = false;
    let stageBCalled = false;

    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const isStageB = args.some((a) => a.includes('complete-login-stage-b.yaml'));
      if (isStageB) stageBCalled = true;
      // Etapa A retorna código de falha do Maestro (ex: 2)
      return createMockChildProcess({ exitCode: 2, delayMs: 5 });
    };

    const mockFetch = async () => {
      apiCalled = true;
      return { ok: true, status: 200, text: async () => '654321' } as any;
    };

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '12',
        projectRoot,
        env: dummy12Env,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
      });

      assert.strictEqual(result.exitCode, 2, 'Preserva exit code da etapa A');
      assert.strictEqual(apiCalled, false, 'API não deve ser consultada se etapa A falhar');
      assert.strictEqual(stageBCalled, false, 'Etapa B não deve ser executada se etapa A falhar');
      assert.ok(result.stageAReportPath?.endsWith('report-stage-a.html'));
      assert.strictEqual(result.stageBReportPath, undefined);
    } finally {
      console.log = originalLog;
    }
  });

  it('deve interromper o fluxo quando a API falhar (não executa etapa B e retorna exit code não zero)', async () => {
    let stageBCalled = false;
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const isStageB = args.some((a) => a.includes('complete-login-stage-b.yaml'));
      if (isStageB) stageBCalled = true;
      return createMockChildProcess({ exitCode: 0, delayMs: 5 });
    };

    const mockFetch = createMockFetch('654321', true); // Falha de rede/comunicação

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '12',
        projectRoot,
        env: dummy12Env,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
      });

      assert.strictEqual(result.exitCode, 1);
      assert.strictEqual(stageBCalled, false, 'Etapa B não deve ser executada se a API falhar');
      assert.ok(result.stageAReportPath?.endsWith('report-stage-a.html'));
      assert.strictEqual(result.stageBReportPath, undefined);
    } finally {
      console.log = originalLog;
    }
  });

  it('deve interromper o fluxo quando a API retornar OTP em formato inválido', async () => {
    let stageBCalled = false;
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const isStageB = args.some((a) => a.includes('complete-login-stage-b.yaml'));
      if (isStageB) stageBCalled = true;
      return createMockChildProcess({ exitCode: 0, delayMs: 5 });
    };

    const mockFetch = createMockFetch('123'); // Menos de 6 dígitos

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '12',
        projectRoot,
        env: dummy12Env,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
      });

      assert.strictEqual(result.exitCode, 1);
      assert.strictEqual(stageBCalled, false);
    } finally {
      console.log = originalLog;
    }
  });

  it('deve propagar falha da etapa B preservando o exit code retornado pelo Maestro', async () => {
    let spawnCount = 0;
    const mockSpawn = () => {
      spawnCount++;
      if (spawnCount === 1) {
        // Etapa A passa
        return createMockChildProcess({ exitCode: 0, delayMs: 5 });
      }
      // Etapa B falha com exit code específico (ex: 3)
      return createMockChildProcess({ exitCode: 3, delayMs: 5 });
    };

    const mockFetch = createMockFetch('654321');

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '12',
        projectRoot,
        env: dummy12Env,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
      });

      assert.strictEqual(result.exitCode, 3, 'Deve propagar exatamente o exit code da etapa B');
      assert.ok(result.stageAReportPath?.endsWith('report-stage-a.html'));
      assert.ok(result.stageBReportPath?.endsWith('report-stage-b.html'));
    } finally {
      console.log = originalLog;
    }
  });

  it('deve considerar o cenário aprovado (PASS, exitCode 0) somente após sucesso de todas as etapas', async () => {
    const mockSpawn = () => createMockChildProcess({ exitCode: 0, delayMs: 5 });
    const mockFetch = createMockFetch('654321');

    const capturedLogs: string[] = [];
    const originalLog = console.log;
    console.log = (msg: string) => capturedLogs.push(String(msg));

    try {
      const result = await runScenario({
        target: '12',
        projectRoot,
        env: dummy12Env,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
      });

      assert.strictEqual(result.exitCode, 0);
      assert.strictEqual(result.scenario.id, '12');
      assert.ok(result.durationMs >= 5);
      assert.ok(result.stageAReportPath?.endsWith('report-stage-a.html'));
      assert.ok(result.stageBReportPath?.endsWith('report-stage-b.html'));

      const logOutput = capturedLogs.join('\n');
      assert.ok(logOutput.includes('Resultado: PASS'));
      assert.ok(logOutput.includes('Exit code: 0'));
      assert.ok(logOutput.includes('Relatório Etapa A:'));
      assert.ok(logOutput.includes('Relatório Etapa B:'));
    } finally {
      console.log = originalLog;
    }
  });

  it('deve encaminhar o OTP exclusivamente no ambiente da etapa B, sem contaminar etapa A ou process.env', async () => {
    const capturedEnvs: Record<string, any>[] = [];
    const mockSpawn = (_cmd: string, _args: readonly string[], options: any) => {
      capturedEnvs.push(options.env);
      return createMockChildProcess({ exitCode: 0, delayMs: 5 });
    };

    const mockFetch = createMockFetch('987654');

    const originalLog = console.log;
    console.log = () => {};
    try {
      await runScenario({
        target: '12',
        projectRoot,
        env: dummy12Env,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
      });

      assert.strictEqual(capturedEnvs.length, 2, 'Devem ocorrer 2 execuções de child process');

      const stageAEnv = capturedEnvs[0];
      const stageBEnv = capturedEnvs[1];

      // Etapa A: recebe credenciais necessárias, mas NÃO o OTP
      assert.strictEqual(stageAEnv.MAESTRO_TEST_CPF, '01234567890');
      assert.strictEqual(stageAEnv.MAESTRO_TEST_PASSWORD, '012345');
      assert.strictEqual(stageAEnv.MAESTRO_OTP_CODE, undefined, 'Etapa A não deve ter MAESTRO_OTP_CODE');

      // Etapa B: recebe exclusivamente o OTP, sem credenciais desnecessárias
      assert.strictEqual(stageBEnv.MAESTRO_OTP_CODE, '987654');
      assert.strictEqual(stageBEnv.MAESTRO_TEST_CPF, undefined, 'Etapa B não deve receber MAESTRO_TEST_CPF');
      assert.strictEqual(stageBEnv.MAESTRO_TEST_PASSWORD, undefined, 'Etapa B não deve receber MAESTRO_TEST_PASSWORD');

      // process.env global NÃO foi modificado
      assert.strictEqual(process.env.MAESTRO_OTP_CODE, undefined, 'process.env global não deve conter MAESTRO_OTP_CODE');
    } finally {
      console.log = originalLog;
    }
  });

  it('não deve incluir credenciais ou OTP nos argumentos CLI de nenhuma das etapas', async () => {
    const capturedArgs: string[][] = [];
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      capturedArgs.push([...args]);
      return createMockChildProcess({ exitCode: 0, delayMs: 5 });
    };

    const mockFetch = createMockFetch('987654');

    const originalLog = console.log;
    console.log = () => {};
    try {
      await runScenario({
        target: '12',
        projectRoot,
        env: dummy12Env,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
      });

      assert.strictEqual(capturedArgs.length, 2);

      const allArgsString = capturedArgs.map((a) => a.join(' ')).join(' | ');

      // Nenhuma ocorrência de valores sensíveis nos argumentos CLI
      assert.ok(!allArgsString.includes('01234567890'), 'CPF não deve constar nos argumentos');
      assert.ok(!allArgsString.includes('012345'), 'Senha não deve constar nos argumentos');
      assert.ok(!allArgsString.includes('987654'), 'OTP não deve constar nos argumentos');
      assert.ok(!allArgsString.includes('MAESTRO_TEST_'), 'Argumentos não devem ter -e MAESTRO_TEST_');
      assert.ok(!allArgsString.includes('MAESTRO_OTP_CODE'), 'Argumentos não devem ter -e MAESTRO_OTP_CODE');

      // Etapa B deve preservar CLEAR_STATE=false
      const stageBArgs = capturedArgs[1].join(' ');
      assert.ok(stageBArgs.includes('CLEAR_STATE=false'), 'Etapa B deve executar com CLEAR_STATE=false');
    } finally {
      console.log = originalLog;
    }
  });

  it('deve utilizar sessão lógica única com relatórios e artefatos separados para etapas A e B', async () => {
    const capturedArgs: string[][] = [];
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      capturedArgs.push([...args]);
      return createMockChildProcess({ exitCode: 0, delayMs: 5 });
    };

    const mockFetch = createMockFetch('654321');
    const sessionId = 'test_session_sc12_isolation';

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '12',
        projectRoot,
        sessionId,
        env: dummy12Env,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
      });

      assert.strictEqual(result.sessionId, sessionId);
      assert.ok(result.sessionDir.includes(sessionId));

      // Caminhos dos relatórios separados
      assert.strictEqual(result.stageAReportPath, path.resolve(result.sessionDir, 'report-stage-a.html'));
      assert.strictEqual(result.stageBReportPath, path.resolve(result.sessionDir, 'report-stage-b.html'));
      assert.notStrictEqual(result.stageAReportPath, result.stageBReportPath);

      // Verificação nos argumentos do Maestro
      const stageAArgsStr = capturedArgs[0].join(' ');
      const stageBArgsStr = capturedArgs[1].join(' ');

      assert.ok(stageAArgsStr.includes('report-stage-a.html'));
      assert.ok(stageBArgsStr.includes('report-stage-b.html'));
      assert.ok(stageAArgsStr.includes(sessionId));
      assert.ok(stageBArgsStr.includes(sessionId));
    } finally {
      console.log = originalLog;
    }
  });
});

const dummyLogoutEnv = {
  TEST_CPF: '01234567890',
  TEST_PASSWORD: '012345',
  OTP_API_BASE_URL: 'https://api-homologacao.exemplo.com/signin-otp',
};

describe('Marco 05.4 — Orquestração de Cenários com Autenticação Completa e Logout (Cenários 13 e 14)', () => {

  it('deve orquestrar as 4 etapas com sucesso para o cenário 13 (stage_a, otp_fetch, stage_b, scenario_execution)', async () => {
    const capturedCommands: { yaml: string; args: string[] }[] = [];
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
      capturedCommands.push({ yaml: path.basename(yamlArg), args: [...args] });
      return createMockChildProcess({ exitCode: 0, delayMs: 2 });
    };

    const mockFetch = createMockFetch('123456');
    const sessionId = 'test_session_sc13_success';

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '13',
        projectRoot,
        sessionId,
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        sessionState: { status: 'LOGGED_OUT' },
      });

      assert.strictEqual(result.scenario.id, '13');
      assert.strictEqual(result.status, 'PASS');
      assert.strictEqual(result.exitCode, 0);
      assert.strictEqual(result.steps?.length, 4);

      // Verificação das 4 etapas
      assert.strictEqual(result.steps?.[0].name, 'stage_a');
      assert.strictEqual(result.steps?.[0].status, 'PASSED');
      assert.strictEqual(result.steps?.[1].name, 'otp_fetch');
      assert.strictEqual(result.steps?.[1].status, 'PASSED');
      assert.strictEqual(result.steps?.[2].name, 'stage_b');
      assert.strictEqual(result.steps?.[2].status, 'PASSED');
      assert.strictEqual(result.steps?.[3].name, 'scenario_execution');
      assert.strictEqual(result.steps?.[3].status, 'PASSED');

      // Relatórios isolados por etapa e cenário
      assert.ok(result.stageAReportPath?.endsWith('report-13-stage-a.html'));
      assert.ok(result.stageBReportPath?.endsWith('report-13-stage-b.html'));
      assert.ok(result.reportPath.endsWith('report-13.html'));

      // 3 comandos Maestro disparados: Etapa A (auth), Etapa B (submit OTP), e Cenário 13 (logout)
      assert.strictEqual(capturedCommands.length, 3);
      assert.strictEqual(capturedCommands[0].yaml, '12-validate-complete-login.yaml');
      assert.strictEqual(capturedCommands[1].yaml, 'complete-login-stage-b.yaml');
      assert.strictEqual(capturedCommands[2].yaml, '13-validate-successful-logout.yaml');

      // Etapa B e execução do logout executam com CLEAR_STATE=false
      assert.ok(capturedCommands[1].args.includes('CLEAR_STATE=false'));
      assert.ok(capturedCommands[2].args.includes('CLEAR_STATE=false'));
    } finally {
      console.log = originalLog;
    }
  });

  it('deve interromper o cenário 13 se a etapa A falhar (não chama API, etapa B nem scenario_execution)', async () => {
    let callCount = 0;
    const mockSpawn = () => {
      callCount++;
      return createMockChildProcess({ exitCode: 1, delayMs: 2 });
    };

    let fetchCalled = false;
    const mockFetch = async () => {
      fetchCalled = true;
      return { ok: true, json: async () => ({ token: '123456' }) };
    };

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '13',
        projectRoot,
        sessionId: 'test_session_sc13_stage_a_fail',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        sessionState: { status: 'LOGGED_OUT' },
      });

      assert.strictEqual(result.status, 'FAIL');
      assert.strictEqual(result.exitCode, 1);
      assert.strictEqual(callCount, 1);
      assert.strictEqual(fetchCalled, false);
      assert.strictEqual(result.steps?.length, 4);
      assert.strictEqual(result.steps?.[0].status, 'FAILED');
      assert.strictEqual(result.steps?.[1].status, 'NOT_RUN');
      assert.strictEqual(result.steps?.[2].status, 'NOT_RUN');
      assert.strictEqual(result.steps?.[3].status, 'NOT_RUN');
    } finally {
      console.log = originalLog;
    }
  });

  it('deve interromper o cenário 13 se a consulta OTP via API falhar', async () => {
    const mockSpawn = () => createMockChildProcess({ exitCode: 0, delayMs: 2 });
    const mockFetch = async () => {
      throw new Error('Falha de rede simulada');
    };

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '13',
        projectRoot,
        sessionId: 'test_session_sc13_otp_fail',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        sessionState: { status: 'LOGGED_OUT' },
      });

      assert.strictEqual(result.status, 'FAIL');
      assert.strictEqual(result.failureCategory, 'OTP_FETCH_FAILURE');
      assert.strictEqual(result.steps?.length, 4);
      assert.strictEqual(result.steps?.[0].status, 'PASSED');
      assert.strictEqual(result.steps?.[1].status, 'FAILED');
      assert.strictEqual(result.steps?.[2].status, 'NOT_RUN');
      assert.strictEqual(result.steps?.[3].status, 'NOT_RUN');
    } finally {
      console.log = originalLog;
    }
  });

  it('deve interromper o cenário 13 se a etapa B falhar', async () => {
    let callCount = 0;
    const mockSpawn = () => {
      callCount++;
      // Etapa A passa, Etapa B falha
      return createMockChildProcess({ exitCode: callCount === 1 ? 0 : 1, delayMs: 2 });
    };

    const mockFetch = createMockFetch('123456');

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '13',
        projectRoot,
        sessionId: 'test_session_sc13_stage_b_fail',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        sessionState: { status: 'LOGGED_OUT' },
      });

      assert.strictEqual(result.status, 'FAIL');
      assert.strictEqual(callCount, 2);
      assert.strictEqual(result.steps?.length, 4);
      assert.strictEqual(result.steps?.[0].status, 'PASSED');
      assert.strictEqual(result.steps?.[1].status, 'PASSED');
      assert.strictEqual(result.steps?.[2].status, 'FAILED');
      assert.strictEqual(result.steps?.[3].status, 'NOT_RUN');
    } finally {
      console.log = originalLog;
    }
  });

  it('deve registrar falha no scenario_execution se o fluxo funcional do cenário 14 falhar', async () => {
    let callCount = 0;
    const mockSpawn = () => {
      callCount++;
      // Etapa A passa (1), Etapa B passa (2), Fluxo funcional do 14 falha (3)
      return createMockChildProcess({ exitCode: callCount === 3 ? 1 : 0, delayMs: 2 });
    };

    const mockFetch = createMockFetch('654321');

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '14',
        projectRoot,
        sessionId: 'test_session_sc14_func_fail',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        sessionState: { status: 'LOGGED_OUT' },
      });

      assert.strictEqual(result.scenario.id, '14');
      assert.strictEqual(result.status, 'FAIL');
      assert.strictEqual(result.exitCode, 1);
      assert.strictEqual(callCount, 3);
      assert.strictEqual(result.steps?.length, 4);
      assert.strictEqual(result.steps?.[0].status, 'PASSED');
      assert.strictEqual(result.steps?.[1].status, 'PASSED');
      assert.strictEqual(result.steps?.[2].status, 'PASSED');
      assert.strictEqual(result.steps?.[3].name, 'scenario_execution');
      assert.strictEqual(result.steps?.[3].status, 'FAILED');
      assert.strictEqual(result.failureCategory, 'MAESTRO_EXECUTION_FAILURE');
      assert.ok(result.reportPath.endsWith('report-14.html'));
    } finally {
      console.log = originalLog;
    }
  });
});

describe('Marco 05.5 — Reutilização de Sessão e Gerenciamento de Estado', () => {
  it('deve orquestrar autenticação completa quando deslogado (status: LOGGED_OUT)', async () => {
    const capturedCommands: { yaml: string }[] = [];
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
      capturedCommands.push({ yaml: path.basename(yamlArg) });
      return createMockChildProcess({ exitCode: 0, delayMs: 2 });
    };
    const mockFetch = createMockFetch('123456');

    const sessionState = { status: 'LOGGED_OUT' as const };
    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '15',
        projectRoot,
        sessionId: 'test_sc15_logged_out',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        sessionState,
      });

      assert.strictEqual(result.status, 'PASS');
      assert.strictEqual(result.steps?.length, 4);
      assert.strictEqual(result.steps?.[0].name, 'stage_a');
      assert.strictEqual(result.steps?.[1].name, 'otp_fetch');
      assert.strictEqual(result.steps?.[2].name, 'stage_b');
      assert.strictEqual(result.steps?.[3].name, 'scenario_execution');
      assert.strictEqual(sessionState.status, 'AUTHENTICATED');
      assert.strictEqual(sessionState.provenByRunner, true);
    } finally {
      console.log = originalLog;
    }
  });

  it('deve reutilizar sessão autenticada comprovada pelo Runner (session_reuse e scenario_execution)', async () => {
    const capturedCommands: { yaml: string }[] = [];
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
      capturedCommands.push({ yaml: path.basename(yamlArg) });
      return createMockChildProcess({ exitCode: 0, delayMs: 2 });
    };

    const sessionState = {
      status: 'AUTHENTICATED' as const,
      authenticatedCpf: '01234567890',
      provenByRunner: true,
    };

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '15',
        projectRoot,
        sessionId: 'test_sc15_reuse',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        sessionState,
      });

      assert.strictEqual(result.scenario.id, '15');
      assert.strictEqual(result.status, 'PASS');
      assert.strictEqual(result.exitCode, 0);
      assert.strictEqual(result.steps?.length, 2);
      assert.strictEqual(result.steps?.[0].name, 'session_reuse');
      assert.strictEqual(result.steps?.[0].status, 'PASSED');
      assert.strictEqual(result.steps?.[1].name, 'scenario_execution');
      assert.strictEqual(result.steps?.[1].status, 'PASSED');

      // Restabelece a Home uma única vez e executa o cenário funcional (2 comandos)
      assert.strictEqual(capturedCommands.length, 2);
      assert.strictEqual(capturedCommands[0].yaml, 'establish-authenticated-home.yaml');
      assert.strictEqual(capturedCommands[1].yaml, '15-validate-available-products.yaml');
    } finally {
      console.log = originalLog;
    }
  });

  it('deve preservar comportamento com --clear-state mesmo se sessão for previamente marcada como autenticada', async () => {
    const capturedCommands: { yaml: string }[] = [];
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
      capturedCommands.push({ yaml: path.basename(yamlArg) });
      return createMockChildProcess({ exitCode: 0, delayMs: 2 });
    };
    const mockFetch = createMockFetch('123456');

    const sessionState = {
      status: 'AUTHENTICATED' as const,
      authenticatedCpf: '01234567890',
      provenByRunner: true,
    };

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '15',
        clearState: true,
        projectRoot,
        sessionId: 'test_sc15_clear_state',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        sessionState,
      });

      assert.strictEqual(result.status, 'PASS');
      assert.strictEqual(result.steps?.length, 4);
      assert.strictEqual(result.steps?.[0].name, 'stage_a');
      assert.strictEqual(result.steps?.[1].name, 'otp_fetch');
      assert.strictEqual(result.steps?.[2].name, 'stage_b');
      assert.strictEqual(result.steps?.[3].name, 'scenario_execution');
      assert.strictEqual(capturedCommands.length, 3);
      assert.strictEqual(capturedCommands[0].yaml, '12-validate-complete-login.yaml');
      assert.strictEqual(capturedCommands[1].yaml, 'complete-login-stage-b.yaml');
      assert.strictEqual(capturedCommands[2].yaml, '15-validate-available-products.yaml');
    } finally {
      console.log = originalLog;
    }
  });

  it('deve falhar de forma segura com diagnóstico claro diante de estado desconhecido (precondition_check)', async () => {
    let spawnCalled = false;
    const mockSpawn = () => {
      spawnCalled = true;
      return createMockChildProcess({ exitCode: 0, delayMs: 2 });
    };

    const sessionState = { status: 'UNKNOWN' as const };

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '15',
        projectRoot,
        sessionId: 'test_sc15_unknown',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        sessionState,
        probeSession: false,
      });

      assert.strictEqual(result.status, 'FAIL');
      assert.strictEqual(result.exitCode, 1);
      assert.strictEqual(result.failureCategory, 'TECHNICAL_ERROR');
      assert.strictEqual(spawnCalled, false);
      assert.strictEqual(result.steps?.length, 2);
      assert.strictEqual(result.steps?.[0].name, 'precondition_check');
      assert.strictEqual(result.steps?.[0].status, 'FAILED');
      assert.strictEqual(result.steps?.[1].name, 'scenario_execution');
      assert.strictEqual(result.steps?.[1].status, 'NOT_RUN');
    } finally {
      console.log = originalLog;
    }
  });

  it('não deve reutilizar sessão se ela não foi comprovada pelo próprio Runner', async () => {
    const mockSpawn = () => createMockChildProcess({ exitCode: 0, delayMs: 2 });
    const sessionState = {
      status: 'AUTHENTICATED' as const,
      authenticatedCpf: '01234567890',
      provenByRunner: false,
    };

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '15',
        projectRoot,
        sessionId: 'test_sc15_unproven',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        sessionState,
        probeSession: false,
      });

      assert.strictEqual(result.status, 'FAIL');
      assert.strictEqual(result.exitCode, 1);
      assert.strictEqual(result.steps?.[0].name, 'precondition_check');
      assert.strictEqual(result.steps?.[0].status, 'FAILED');
    } finally {
      console.log = originalLog;
    }
  });

  it('não deve reutilizar sessão se a identidade do CPF for divergente da conta autorizada', async () => {
    const mockSpawn = () => createMockChildProcess({ exitCode: 0, delayMs: 2 });
    const sessionState = {
      status: 'AUTHENTICATED' as const,
      authenticatedCpf: '99999999999',
      provenByRunner: true,
    };

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '15',
        projectRoot,
        sessionId: 'test_sc15_divergent_cpf',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        sessionState,
        probeSession: false,
      });

      assert.strictEqual(result.status, 'FAIL');
      assert.strictEqual(result.exitCode, 1);
      assert.strictEqual(result.steps?.[0].name, 'precondition_check');
      assert.strictEqual(result.steps?.[0].status, 'FAILED');
    } finally {
      console.log = originalLog;
    }
  });

  it('deve invalidar o estado para LOGGED_OUT após aprovação do logout (Cenário 13)', async () => {
    const mockSpawn = () => createMockChildProcess({ exitCode: 0, delayMs: 2 });

    const sessionState = {
      status: 'AUTHENTICATED' as const,
      authenticatedCpf: '01234567890',
      provenByRunner: true,
    };

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '13',
        projectRoot,
        sessionId: 'test_sc13_logout_invalidation',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        sessionState,
      });

      assert.strictEqual(result.status, 'PASS');
      assert.strictEqual(sessionState.status, 'LOGGED_OUT');
      assert.strictEqual(sessionState.authenticatedCpf, undefined);
      assert.strictEqual(sessionState.provenByRunner, false);
    } finally {
      console.log = originalLog;
    }
  });

  it('deve invalidar o estado para UNKNOWN em caso de falha ao restabelecer a Home', async () => {
    const mockSpawn = () => createMockChildProcess({ exitCode: 1, delayMs: 2 });

    const sessionState = {
      status: 'AUTHENTICATED' as const,
      authenticatedCpf: '01234567890',
      provenByRunner: true,
    };

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '15',
        projectRoot,
        sessionId: 'test_sc15_home_fail',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        sessionState,
      });

      assert.strictEqual(result.status, 'FAIL');
      assert.strictEqual(result.steps?.[0].name, 'precondition_check');
      assert.strictEqual(result.steps?.[0].status, 'FAILED');
      assert.strictEqual(sessionState.status, 'UNKNOWN');
      assert.strictEqual(sessionState.provenByRunner, false);
    } finally {
      console.log = originalLog;
    }
  });

  it('deve realizar uma autenticação completa seguida de reutilização da sessão no próximo cenário', async () => {
    const capturedCommands: { yaml: string }[] = [];
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
      capturedCommands.push({ yaml: path.basename(yamlArg) });
      return createMockChildProcess({ exitCode: 0, delayMs: 2 });
    };
    let otpFetchCalls = 0;
    const mockFetch = (async () => {
      otpFetchCalls++;
      return {
        ok: true,
        status: 200,
        json: async () => ({ token: '123456' }),
        text: async () => JSON.stringify({ token: '123456' }),
      } as any;
    }) as typeof fetch;

    const sessionState = { status: 'LOGGED_OUT' as const };
    const originalLog = console.log;
    console.log = () => {};
    try {
      // 1. Primeiro cenário (15): executa autenticação completa
      const result15 = await runScenario({
        target: '15',
        projectRoot,
        sessionId: 'test_sc15_auth_then_reuse',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        sessionState,
      });

      assert.strictEqual(result15.status, 'PASS');
      assert.strictEqual(result15.steps?.length, 4);
      assert.strictEqual(sessionState.status, 'AUTHENTICATED');
      assert.strictEqual(sessionState.provenByRunner, true);
      assert.strictEqual(otpFetchCalls, 1);

      // 2. Segundo cenário (16): reutiliza a sessão autenticada sem reautenticar
      const result16 = await runScenario({
        target: '16',
        projectRoot,
        sessionId: 'test_sc16_auth_then_reuse',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        sessionState,
      });

      assert.strictEqual(result16.status, 'PASS');
      assert.strictEqual(result16.steps?.length, 2);
      assert.strictEqual(result16.steps?.[0].name, 'session_reuse');
      assert.strictEqual(result16.steps?.[1].name, 'scenario_execution');
      // OTP não deve ser consultado novamente
      assert.strictEqual(otpFetchCalls, 1);
      // establish-authenticated-home.yaml executado antes do cenário 16
      const lastCommands = capturedCommands.slice(-2);
      assert.strictEqual(lastCommands[0].yaml, 'establish-authenticated-home.yaml');
      assert.strictEqual(lastCommands[1].yaml, '16-validate-product-selection-and-switching.yaml');
    } finally {
      console.log = originalLog;
    }
  });

  it('não deve invalidar a sessão por falha funcional e deve recuperar a Home no próximo cenário', async () => {
    const capturedCommands: { yaml: string }[] = [];
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
      const yamlName = path.basename(yamlArg);
      capturedCommands.push({ yaml: yamlName });
      // Cenário 15 falha funcionalmente (exitCode 1); establishHome e Cenário 16 passam (exitCode 0)
      const exitCode = yamlName.includes('15-validate-available-products') ? 1 : 0;
      return createMockChildProcess({ exitCode, delayMs: 2 });
    };

    const sessionState = {
      status: 'AUTHENTICATED' as const,
      authenticatedCpf: '01234567890',
      provenByRunner: true,
    };

    const originalLog = console.log;
    console.log = () => {};
    try {
      // 1. Cenário 15 sofre falha funcional
      const result15 = await runScenario({
        target: '15',
        projectRoot,
        sessionId: 'test_sc15_functional_fail',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        sessionState,
      });

      assert.strictEqual(result15.status, 'FAIL');
      assert.strictEqual(result15.steps?.[1].name, 'scenario_execution');
      assert.strictEqual(result15.steps?.[1].status, 'FAILED');

      // A sessão NÃO deve ser invalidada para UNKNOWN após falha funcional
      assert.strictEqual(sessionState.status, 'AUTHENTICATED');
      assert.strictEqual(sessionState.provenByRunner, true);
      assert.strictEqual(sessionState.authenticatedCpf, '01234567890');

      // 2. Cenário 16 recupera a Home e executa com sucesso na mesma sessão
      const result16 = await runScenario({
        target: '16',
        projectRoot,
        sessionId: 'test_sc16_recover_home',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        sessionState,
      });

      assert.strictEqual(result16.status, 'PASS');
      assert.strictEqual(result16.steps?.[0].name, 'session_reuse');
      assert.strictEqual(result16.steps?.[0].status, 'PASSED');
      assert.strictEqual(result16.steps?.[1].name, 'scenario_execution');
      assert.strictEqual(result16.steps?.[1].status, 'PASSED');
    } finally {
      console.log = originalLog;
    }
  });

  it('deve reautenticar ao detectar que a sessão comprovadamente expirou no dispositivo', async () => {
    const capturedCommands: { yaml: string }[] = [];
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
      const yamlName = path.basename(yamlArg);
      capturedCommands.push({ yaml: yamlName });

      // establish-authenticated-home falha porque a sessão expirou
      if (yamlName.includes('establish-authenticated-home')) {
        return createMockChildProcess({ exitCode: 1, delayMs: 2 });
      }
      // check-logged-out confirma que está deslogado (sessão expirou)
      if (yamlName.includes('check-logged-out')) {
        return createMockChildProcess({ exitCode: 0, delayMs: 2 });
      }
      // Demais comandos (etapa A, etapa B, cenário funcional) passam
      return createMockChildProcess({ exitCode: 0, delayMs: 2 });
    };

    let otpCalled = false;
    const mockFetch = (async () => {
      otpCalled = true;
      return {
        ok: true,
        status: 200,
        json: async () => ({ token: '654321' }),
        text: async () => JSON.stringify({ token: '654321' }),
      } as any;
    }) as typeof fetch;

    const sessionState = {
      status: 'AUTHENTICATED' as const,
      authenticatedCpf: '01234567890',
      provenByRunner: true,
    };

    const originalLog = console.log;
    console.log = () => {};
    try {
      const result = await runScenario({
        target: '15',
        projectRoot,
        sessionId: 'test_sc15_session_expired',
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        sessionState,
      });

      assert.strictEqual(result.status, 'PASS');
      assert.strictEqual(otpCalled, true);
      assert.strictEqual(result.steps?.length, 4);
      assert.strictEqual(result.steps?.[0].name, 'stage_a');
      assert.strictEqual(result.steps?.[1].name, 'otp_fetch');
      assert.strictEqual(result.steps?.[2].name, 'stage_b');
      assert.strictEqual(result.steps?.[3].name, 'scenario_execution');

      // Estado atualizado para AUTHENTICATED com provenByRunner: true
      assert.strictEqual(sessionState.status, 'AUTHENTICATED');
      assert.strictEqual(sessionState.provenByRunner, true);

      // Verificação da ordem de comandos: establish-home -> check-logged-out -> stage A -> stage B -> cenário
      assert.strictEqual(capturedCommands[0].yaml, 'establish-authenticated-home.yaml');
      assert.strictEqual(capturedCommands[1].yaml, 'check-logged-out.yaml');
      assert.strictEqual(capturedCommands[2].yaml, '12-validate-complete-login.yaml');
      assert.strictEqual(capturedCommands[3].yaml, 'complete-login-stage-b.yaml');
      assert.strictEqual(capturedCommands[4].yaml, '15-validate-available-products.yaml');
    } finally {
      console.log = originalLog;
    }
  });

  it('deve interromper a suíte de forma controlada sem repetir falhas em cascata diante de pré-condição irrecuperável', async () => {
    let callCount = 0;
    const executedScenarios: string[] = [];
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      callCount++;
      const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
      executedScenarios.push(path.basename(yamlArg));
      return createMockChildProcess({ exitCode: 0, delayMs: 2 });
    };

    const sessionId = 'test_cascade_interruption';

    const originalLog = console.log;
    const originalWarn = console.warn;
    console.log = () => {};
    console.warn = () => {};
    try {
      const suiteResult = await runSuite({
        tag: 'payment',
        projectRoot,
        sessionId,
        env: dummyLogoutEnv,
        spawnFn: mockSpawn as any,
        sessionState: { status: 'UNKNOWN' },
        probeSession: false,
      });

      // Apenas o primeiro cenário (15) é executado e falha na pré-condição
      assert.strictEqual(suiteResult.results.length, 1);
      assert.strictEqual(suiteResult.results[0].scenario.id, '15');
      assert.strictEqual(suiteResult.results[0].status, 'FAIL');
      assert.strictEqual(suiteResult.results[0].failureCategory, 'TECHNICAL_ERROR');
      assert.strictEqual(suiteResult.results[0].steps?.[0].name, 'precondition_check');
      assert.strictEqual(suiteResult.results[0].steps?.[0].status, 'FAILED');

      // Os outros cenários de payment (16 a 29 e 34) são marcados como não executados sem disparar comandos repetidos
      const expectedUnexecuted = EXPECTED_PAYMENT_SCENARIO_IDS.slice(1);
      assert.strictEqual(suiteResult.unexecutedScenarios.length, expectedUnexecuted.length);
      assert.strictEqual(suiteResult.unexecutedScenarios[0].id, expectedUnexecuted[0]);
      assert.strictEqual(
        suiteResult.unexecutedScenarios[expectedUnexecuted.length - 1].id,
        expectedUnexecuted[expectedUnexecuted.length - 1]
      );
      assert.deepStrictEqual(
        suiteResult.unexecutedScenarios.map((s) => s.id),
        expectedUnexecuted
      );
      for (const unexecuted of suiteResult.unexecutedScenarios) {
        assert.ok(unexecuted.reason.includes('interrupcao controlada'));
      }

      // Status geral da suíte reflete interrupção controlada
      assert.strictEqual(suiteResult.status, 'ERROR');
      assert.strictEqual(suiteResult.exitCode, 1);
    } finally {
      console.log = originalLog;
      console.warn = originalWarn;
    }
  });
});

describe('Marco 05.2 — Descoberta e Seleção de Cenários (all e tags)', () => {
  it('deve descobrir e ordenar exatamente os 36 cenários funcionais existentes, excluindo subflows', () => {
    const scenarios = getAllScenarios(projectRoot);
    assert.strictEqual(scenarios.length, EXPECTED_ALL_DISCOVERED_IDS.length);
    assert.strictEqual(scenarios[0].id, EXPECTED_ALL_DISCOVERED_IDS[0]);
    assert.strictEqual(
      scenarios[scenarios.length - 1].id,
      EXPECTED_ALL_DISCOVERED_IDS[EXPECTED_ALL_DISCOVERED_IDS.length - 1]
    );

    // Verifica que IDs estão em ordem crescente estrita
    assert.deepStrictEqual(
      scenarios.map((s) => s.id),
      EXPECTED_ALL_DISCOVERED_IDS
    );
    for (let i = 0; i < scenarios.length; i++) {
      assert.strictEqual(scenarios[i].id, EXPECTED_ALL_DISCOVERED_IDS[i]);
      assert.ok(!scenarios[i].filePath.toLowerCase().includes('subflows'));
    }
  });

  it('deve mapear todas as tags reais existentes nos arquivos YAML', () => {
    const { knownTags } = getKnownTags(projectRoot);
    const expectedTags = ['authentication', 'cpf', 'e2e', 'geolocation', 'home', 'logout', 'negative', 'otp', 'password', 'payment', 'positive', 'requires-otp', 'smoke'];
    for (const tag of expectedTags) {
      assert.ok(knownTags.has(tag), `Tag esperada '${tag}' ausente nas tags mapeadas`);
    }
  });

  it('deve selecionar cenários corretamente pela tag smoke (01 e 08)', () => {
    const scenarios = selectScenariosByTag('smoke', projectRoot);
    assert.strictEqual(scenarios.length, 2);
    assert.strictEqual(scenarios[0].id, '01');
    assert.strictEqual(scenarios[1].id, '08');
  });

  it('deve selecionar todos os 14 cenários pela tag authentication', () => {
    const scenarios = selectScenariosByTag('authentication', projectRoot);
    assert.strictEqual(scenarios.length, 14);
  });

  it('deve selecionar cenários corretamente pela tag otp (09, 10, 11, 12)', () => {
    const scenarios = selectScenariosByTag('otp', projectRoot);
    assert.strictEqual(scenarios.length, 4);
    assert.deepStrictEqual(scenarios.map((s) => s.id), ['09', '10', '11', '12']);
  });

  it('deve selecionar cenários corretamente pela tag logout (13 e 14)', () => {
    const scenarios = selectScenariosByTag('logout', projectRoot);
    assert.strictEqual(scenarios.length, 2);
    assert.deepStrictEqual(scenarios.map((s) => s.id), ['13', '14']);
  });

  it('deve selecionar cenários corretamente pela tag requires-otp (13 a 32 e 34)', () => {
    const scenarios = selectScenariosByTag('requires-otp', projectRoot);
    assert.strictEqual(scenarios.length, EXPECTED_REQUIRES_OTP_SCENARIO_IDS.length);
    assert.strictEqual(scenarios[0].id, EXPECTED_REQUIRES_OTP_SCENARIO_IDS[0]);
    assert.strictEqual(
      scenarios[scenarios.length - 1].id,
      EXPECTED_REQUIRES_OTP_SCENARIO_IDS[EXPECTED_REQUIRES_OTP_SCENARIO_IDS.length - 1]
    );
    assert.deepStrictEqual(
      scenarios.map((s) => s.id),
      EXPECTED_REQUIRES_OTP_SCENARIO_IDS
    );
  });

  it('deve selecionar cenários corretamente pela tag payment (15 a 29 e 34)', () => {
    const scenarios = selectScenariosByTag('payment', projectRoot);
    assert.strictEqual(scenarios.length, EXPECTED_PAYMENT_SCENARIO_IDS.length);
    assert.strictEqual(scenarios[0].id, EXPECTED_PAYMENT_SCENARIO_IDS[0]);
    assert.strictEqual(
      scenarios[scenarios.length - 1].id,
      EXPECTED_PAYMENT_SCENARIO_IDS[EXPECTED_PAYMENT_SCENARIO_IDS.length - 1]
    );
    assert.deepStrictEqual(
      scenarios.map((s) => s.id),
      EXPECTED_PAYMENT_SCENARIO_IDS
    );
  });

  it('deve selecionar cenários corretamente pela tag geolocation (30 a 32)', () => {
    const scenarios = selectScenariosByTag('geolocation', projectRoot);
    assert.strictEqual(scenarios.length, 3);
    assert.deepStrictEqual(scenarios.map((s) => s.id), ['30', '31', '32']);
  });

  it('deve selecionar cenários corretamente pela tag home (30 a 32)', () => {
    const scenarios = selectScenariosByTag('home', projectRoot);
    assert.strictEqual(scenarios.length, 3);
    assert.deepStrictEqual(scenarios.map((s) => s.id), ['30', '31', '32']);
  });

  it('deve rejeitar tags inexistentes (regression, auth, deep) com erro TAG_NOT_FOUND e listagem de tags válidas', () => {
    for (const invalidTag of ['regression', 'auth', 'deep']) {
      assert.throws(
        () => selectScenariosByTag(invalidTag, projectRoot),
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'TAG_NOT_FOUND');
          assert.ok(err.message.includes(`Tag '${invalidTag}' nao existe`));
          assert.ok(err.message.includes('smoke'));
          assert.ok(err.message.includes('authentication'));
          return true;
        }
      );
    }
  });

  it('deve rejeitar tag vazia ou tags múltiplas separadas por vírgula', () => {
    assert.throws(
      () => selectScenariosByTag('', projectRoot),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'EMPTY_TAG');
        return true;
      }
    );

    assert.throws(
      () => selectScenariosByTag('smoke,negative', projectRoot),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'MULTIPLE_TAGS_NOT_SUPPORTED');
        return true;
      }
    );
  });

  it('deve resolver seleção completa com all', () => {
    const selection = resolveScenarioSelection({ target: 'all', projectRoot });
    assert.strictEqual(selection.scope, 'all');
    assert.strictEqual(selection.scenarios.length, EXPECTED_CONVENTIONAL_SCENARIO_IDS.length);
    assert.deepStrictEqual(
      selection.scenarios.map((s) => s.id),
      EXPECTED_CONVENTIONAL_SCENARIO_IDS
    );
  });

  it('deve rejeitar combinações incompatíveis entre alvo e tag', () => {
    assert.throws(
      () => resolveScenarioSelection({ target: 'all', tag: 'smoke', projectRoot }),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
        return true;
      }
    );

    assert.throws(
      () => resolveScenarioSelection({ target: '02', tag: 'smoke', projectRoot }),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
        return true;
      }
    );
  });

  it('deve interpretar argumentos CLI via parseCliArgs com segurança', () => {
    // all sem clear-state
    const cli1 = parseCliArgs(['all']);
    assert.strictEqual(cli1.target, 'all');
    assert.strictEqual(cli1.clearState, false);
    assert.strictEqual(cli1.tag, undefined);

    // all com --clear-state
    const cli2 = parseCliArgs(['all', '--clear-state']);
    assert.strictEqual(cli2.target, 'all');
    assert.strictEqual(cli2.clearState, true);

    // tag smoke
    const cli3 = parseCliArgs(['--tag', 'smoke']);
    assert.strictEqual(cli3.tag, 'smoke');
    assert.strictEqual(cli3.target, undefined);

    // tag inline
    const cli4 = parseCliArgs(['--tag=authentication', '--clear-state']);
    assert.strictEqual(cli4.tag, 'authentication');
    assert.strictEqual(cli4.clearState, true);

    // Rejeição de opção desconhecida
    assert.throws(
      () => parseCliArgs(['all', '--unsupported-option']),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'UNKNOWN_OPTION');
        return true;
      }
    );

    // Rejeição de múltiplos alvos posicionais
    assert.throws(
      () => parseCliArgs(['01', '02']),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'TOO_MANY_TARGETS');
        return true;
      }
    );
  });
});

describe('Marco 05.2 — Orquestração de Suíte e Resiliência (runSuite)', () => {
  const dummySuiteEnv = {
    TEST_CPF: '12345678901',
    TEST_PASSWORD: '123456',
    INVALID_SMS_CODE: '654321',
    OTP_API_BASE_URL: 'https://api.example.com/signin-otp',
  };

  it('deve executar sequencialmente a suíte completa com 33 cenários convencionais e exit code 0', async () => {
    const executedScenarios: string[] = [];
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      // Captura o cenário executado pelo argumento do arquivo .yaml
      const yamlArg = args.find((a) => a.endsWith('.yaml'));
      if (yamlArg) {
        executedScenarios.push(path.basename(yamlArg));
      }
      return createMockChildProcess({ exitCode: 0, delayMs: 2 });
    };

    const mockFetch = createMockFetch('987654');
    const sessionId = 'test_2026-12-11_120000_100';

    const originalLog = console.log;
    console.log = () => {};
    try {
      const suiteResult = await runSuite({
        target: 'all',
        projectRoot,
        sessionId,
        env: dummySuiteEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
      });

      const expectedTotal = EXPECTED_CONVENTIONAL_SCENARIO_IDS.length;
      assert.strictEqual(suiteResult.scope, 'all');
      assert.strictEqual(suiteResult.status, 'PASS');
      assert.strictEqual(suiteResult.exitCode, 0);
      assert.strictEqual(suiteResult.results.length, expectedTotal);
      assert.deepStrictEqual(
        suiteResult.results.map((r) => r.scenario.id),
        EXPECTED_CONVENTIONAL_SCENARIO_IDS
      );
      assert.strictEqual(suiteResult.unexecutedScenarios.length, 0);
      assert.ok(suiteResult.durationMs >= 0);

      // Verificação de isolamento de relatórios: cada cenário tem seu próprio relatório
      const reportPaths = suiteResult.results.map((r) => r.reportPath);
      const uniqueReportPaths = new Set(reportPaths);
      assert.strictEqual(uniqueReportPaths.size, expectedTotal, 'Relatórios HTML individuais não devem se sobrescrever');

      // Verificação do contrato execution-summary.json gerado via validateExecutionSummary
      const summaryJsonContent = fs.readFileSync(suiteResult.executionSummaryPath, 'utf-8');
      const parsedSummary = JSON.parse(summaryJsonContent);
      const validated = validateExecutionSummary(parsedSummary);
      assert.strictEqual(validated.contractVersion, '1.0.0');
      assert.strictEqual(validated.totals.total, expectedTotal);
      assert.strictEqual(validated.totals.passed, expectedTotal);
      assert.strictEqual(validated.totals.failed, 0);
      assert.strictEqual(validated.totals.errors, 0);

      // Verificação da geração de suite-summary.json
      assert.ok(fs.existsSync(path.resolve(suiteResult.sessionDir, 'suite-summary.json')));
      assert.ok(fs.existsSync(suiteResult.junitPath));
    } finally {
      console.log = originalLog;
    }
  });

  it('deve propagar --clear-state para todos os cenários da suíte preservando CLEAR_STATE=false na etapa B do 12', async () => {
    const clearStateByScenario = new Map<string, string>();
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const yamlArg = args.find((a) => a.endsWith('.yaml'));
      const clearStateArg = args.find((a) => a.startsWith('CLEAR_STATE='));
      if (yamlArg && clearStateArg) {
        clearStateByScenario.set(path.basename(yamlArg), clearStateArg);
      }
      return createMockChildProcess({ exitCode: 0, delayMs: 2 });
    };

    const mockFetch = createMockFetch('987654');
    const sessionId = 'test_2026-12-11_120000_101';

    const originalLog = console.log;
    console.log = () => {};
    try {
      const suiteResult = await runSuite({
        target: 'all',
        clearState: true,
        projectRoot,
        sessionId,
        env: dummySuiteEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
      });

      assert.strictEqual(suiteResult.status, 'PASS');
      // Cenários convencionais receberam CLEAR_STATE=true
      assert.strictEqual(clearStateByScenario.get('01-validate-cpf-screen.yaml'), 'CLEAR_STATE=true');
      assert.strictEqual(clearStateByScenario.get('12-validate-complete-login.yaml'), 'CLEAR_STATE=true');
      // Etapa B do 12 NUNCA executa ClearState
      assert.strictEqual(clearStateByScenario.get('complete-login-stage-b.yaml'), 'CLEAR_STATE=false');
      // Execução dos cenários de logout NUNCA executa ClearState pós-login
      assert.strictEqual(clearStateByScenario.get('13-validate-successful-logout.yaml'), 'CLEAR_STATE=false');
      assert.strictEqual(clearStateByScenario.get('14-validate-logout-cancellation.yaml'), 'CLEAR_STATE=false');
    } finally {
      console.log = originalLog;
    }
  });

  it('deve continuar a execução da suíte após falha funcional recuperável em cenário individual', async () => {
    // Cenário 01 falha com exit code 1; Cenário 08 passa com exit code 0
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const is01 = args.some((a) => a.includes('01-validate-cpf-screen'));
      return createMockChildProcess({ exitCode: is01 ? 1 : 0, delayMs: 2 });
    };

    const sessionId = 'test_2026-12-11_120000_102';

    const originalLog = console.log;
    console.log = () => {};
    try {
      const suiteResult = await runSuite({
        tag: 'smoke',
        projectRoot,
        sessionId,
        env: dummySuiteEnv,
        spawnFn: mockSpawn as any,
      });

      // Suíte executou ambos os cenários (continuidade confirmada)
      assert.strictEqual(suiteResult.results.length, 2);
      assert.strictEqual(suiteResult.results[0].scenario.id, '01');
      assert.strictEqual(suiteResult.results[0].status, 'FAIL');
      assert.strictEqual(suiteResult.results[1].scenario.id, '08');
      assert.strictEqual(suiteResult.results[1].status, 'PASS');

      // Status geral e exit code refletem a falha
      assert.strictEqual(suiteResult.status, 'FAIL');
      assert.strictEqual(suiteResult.exitCode, 1);
      assert.strictEqual(suiteResult.unexecutedScenarios.length, 0);

      // execution-summary.json consistente com os contratos do Analyzer
      const summaryJsonContent = fs.readFileSync(suiteResult.executionSummaryPath, 'utf-8');
      const validated = validateExecutionSummary(JSON.parse(summaryJsonContent));
      assert.strictEqual(validated.totals.total, 2);
      assert.strictEqual(validated.totals.passed, 1);
      assert.strictEqual(validated.totals.failed, 1);
      assert.strictEqual(validated.totals.errors, 0);
    } finally {
      console.log = originalLog;
    }
  });

  it('deve interromper a suíte após falha fatal de infraestrutura, registrando cenários não executados com justificativas seguras', async () => {
    let callCount = 0;
    const mockSpawn = () => {
      callCount++;
      if (callCount === 1) {
        // Primeiro cenário (01) passa
        return createMockChildProcess({ exitCode: 0, delayMs: 2 });
      }
      // Segundo cenário (08) sofre falha fatal de spawn (ex: executável sumiu/ENOENT)
      const fatalErr = new MaestroExecutionError('Spawn falhou', 'SPAWN_FAILED');
      throw fatalErr;
    };

    const sessionId = 'test_2026-12-11_120000_103';

    const originalLog = console.log;
    const originalError = console.error;
    console.log = () => {};
    console.error = () => {};
    try {
      const suiteResult = await runSuite({
        target: 'all',
        projectRoot,
        sessionId,
        env: dummySuiteEnv,
        spawnFn: mockSpawn as any,
      });

      const expectedUnexecutedIds = EXPECTED_CONVENTIONAL_SCENARIO_IDS.slice(2);
      // Cenário 01 passou; Cenário 02 falhou fatalmente; Cenários 03 a 32 e 34 foram cancelados
      assert.strictEqual(suiteResult.results.length, 2);
      assert.strictEqual(suiteResult.results[0].status, 'PASS');
      assert.strictEqual(suiteResult.results[1].status, 'ERROR');

      // 31 cenários não executados (03 a 32 e 34)
      assert.strictEqual(suiteResult.unexecutedScenarios.length, expectedUnexecutedIds.length);
      assert.strictEqual(suiteResult.unexecutedScenarios[0].id, expectedUnexecutedIds[0]);
      assert.strictEqual(
        suiteResult.unexecutedScenarios[expectedUnexecutedIds.length - 1].id,
        expectedUnexecutedIds[expectedUnexecutedIds.length - 1]
      );
      assert.deepStrictEqual(
        suiteResult.unexecutedScenarios.map((s) => s.id),
        expectedUnexecutedIds
      );
      assert.strictEqual(suiteResult.status, 'ERROR');
      assert.strictEqual(suiteResult.exitCode, 1);

      // Verificação de ausência de vazamento de mensagens brutas ou segredos nas justificativas
      for (const unexecuted of suiteResult.unexecutedScenarios) {
        assert.ok(!unexecuted.reason.includes('password'), 'Justificativa não deve expor termos de credenciais');
        assert.ok(!unexecuted.reason.includes('http'), 'Justificativa não deve expor URLs');
        assert.ok(unexecuted.reason.includes('SPAWN_FAILED'), 'Justificativa deve conter código técnico controlado');
      }

      // Verificação de duração real (sem durationMs: 0 artificial no cenário que falhou)
      assert.ok(suiteResult.results[1].durationMs >= 0);
    } finally {
      console.log = originalLog;
      console.error = originalError;
    }
  });

  it('deve preservar as etapas reais e categorias de erro do Cenário 12 em caso de falha na Etapa B', async () => {
    let stageCount = 0;
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      stageCount++;
      if (stageCount === 1) {
        // Etapa A passa
        return createMockChildProcess({ exitCode: 0, delayMs: 2 });
      }
      // Etapa B falha com erro de processo
      return createMockChildProcess({ exitCode: 1, delayMs: 2 });
    };

    const mockFetch = createMockFetch('999888');
    const sessionId = 'test_2026-12-11_120000_104';

    const originalLog = console.log;
    console.log = () => {};
    try {
      const suiteResult = await runSuite({
        target: '12',
        projectRoot,
        sessionId,
        env: dummySuiteEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
      });

      assert.strictEqual(suiteResult.results.length, 1);
      const sc12Result = suiteResult.results[0];
      assert.strictEqual(sc12Result.scenario.id, '12');
      assert.strictEqual(sc12Result.status, 'FAIL');
      assert.strictEqual(sc12Result.steps?.length, 3);
      assert.strictEqual(sc12Result.steps?.[0].status, 'PASSED');
      assert.strictEqual(sc12Result.steps?.[1].status, 'PASSED');
      assert.strictEqual(sc12Result.steps?.[2].status, 'FAILED');
      assert.strictEqual(sc12Result.steps?.[2].failureCategory, 'MAESTRO_EXECUTION_FAILURE');
    } finally {
      console.log = originalLog;
    }
  });

  it('deve extrair códigos de diagnóstico seguros via getSafeDiagnosticCode', () => {
    const errWithCode = { code: 'SPAWN_FAILED', message: 'Senha TEST_PASSWORD vazada' };
    assert.strictEqual(getSafeDiagnosticCode(errWithCode), 'SPAWN_FAILED');

    const errMaestro = new MaestroExecutionError('Mensagem com segredos e caminhos C:\\Users\\...');
    assert.strictEqual(getSafeDiagnosticCode(errMaestro), 'MAESTRO_EXEC_ERROR');

    const errUnknown = new Error('Segredo sensível em texto puro');
    assert.strictEqual(getSafeDiagnosticCode(errUnknown), 'TECHNICAL_ERROR');
  });

  it('deve classificar falhas de infraestrutura estritamente em isFatalError', () => {
    assert.strictEqual(isFatalError(new MaestroExecutionError('falha', 'SPAWN_FAILED')), true);
    assert.strictEqual(isFatalError({ code: 'ENOENT' }), true);
    assert.strictEqual(isFatalError({ code: 'PROCESS_ERROR' }), true);
    assert.strictEqual(isFatalError({ isRecoverable: true }), false);
  });
});

const dummySuiteEnv = {
  TEST_CPF: '12345678901',
  TEST_PASSWORD: '123456',
  INVALID_SMS_CODE: '654321',
  OTP_API_BASE_URL: 'https://api.example.com/signin-otp',
};

describe('Seleção de Múltiplos Cenários por ID (--ids)', () => {
  it('deve selecionar múltiplos IDs válidos preservando a ordem informada (22, 24, 29 e 29, 22, 24)', () => {
    // Ordem 22, 24, 29
    const scenariosA = selectScenariosByIds('22,24,29', projectRoot);
    assert.strictEqual(scenariosA.length, 3);
    assert.deepStrictEqual(scenariosA.map((s) => s.id), ['22', '24', '29']);
    assert.strictEqual(scenariosA[0].name, '22-validate-proceed-with-valid-amount');
    assert.strictEqual(scenariosA[1].name, '24-validate-amount-at-maximum-limit');
    assert.strictEqual(scenariosA[2].name, '29-validate-checkout-cancellation');

    // Ordem invertida preservada 29, 22, 24
    const scenariosB = selectScenariosByIds('29,22,24', projectRoot);
    assert.strictEqual(scenariosB.length, 3);
    assert.deepStrictEqual(scenariosB.map((s) => s.id), ['29', '22', '24']);

    // Espaços ao redor dos IDs
    const scenariosC = selectScenariosByIds('  22 ,  24 , 29  ', projectRoot);
    assert.strictEqual(scenariosC.length, 3);
    assert.deepStrictEqual(scenariosC.map((s) => s.id), ['22', '24', '29']);

    // Normalização de IDs de dígito único ("2" -> "02")
    const scenariosD = selectScenariosByIds('2, 5, 12', projectRoot);
    assert.strictEqual(scenariosD.length, 3);
    assert.deepStrictEqual(scenariosD.map((s) => s.id), ['02', '05', '12']);
  });

  it('deve rejeitar lista vazia e elementos vazios na opção --ids', () => {
    // Lista vazia ou apenas espaços
    for (const empty of ['', '   ']) {
      assert.throws(
        () => selectScenariosByIds(empty, projectRoot),
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'EMPTY_IDS');
          return true;
        }
      );
    }

    // Elementos vazios entre vírgulas
    for (const withEmptyEl of ['22,,29', '22, ,29', ',22,29', '22,29,']) {
      assert.throws(
        () => selectScenariosByIds(withEmptyEl, projectRoot),
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'EMPTY_ID_ELEMENT');
          return true;
        }
      );
    }
  });

  it('deve rejeitar IDs inexistentes, fora da faixa ou inválidos na opção --ids', () => {
    // ID fora da faixa (99, 00)
    assert.throws(
      () => selectScenariosByIds('22,99', projectRoot),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'OUT_OF_RANGE');
        return true;
      }
    );

    assert.throws(
      () => selectScenariosByIds('00,24', projectRoot),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'OUT_OF_RANGE');
        return true;
      }
    );

    // ID não numérico
    assert.throws(
      () => selectScenariosByIds('abc,24', projectRoot),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'OUT_OF_RANGE');
        return true;
      }
    );

    // 'all' dentro de --ids
    assert.throws(
      () => selectScenariosByIds('22,all', projectRoot),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'OUT_OF_RANGE');
        return true;
      }
    );
  });

  it('deve rejeitar IDs duplicados, inclusive após normalização, na opção --ids', () => {
    // Duplicata direta
    assert.throws(
      () => selectScenariosByIds('22,22', projectRoot),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'DUPLICATE_SCENARIO_ID');
        assert.ok(err.message.includes('22'));
        return true;
      }
    );

    // Duplicata após normalização (ex: "2" e "02")
    assert.throws(
      () => selectScenariosByIds('2,02', projectRoot),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'DUPLICATE_SCENARIO_ID');
        assert.ok(err.message.includes('02'));
        return true;
      }
    );

    // Duplicata com prefixo de nome de arquivo
    assert.throws(
      () => selectScenariosByIds('13,13-validate-successful-logout', projectRoot),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'DUPLICATE_SCENARIO_ID');
        return true;
      }
    );
  });

  it('deve interpretar argumentos CLI com --ids via parseCliArgs', () => {
    // Formato com espaço
    const cli1 = parseCliArgs(['--ids', '22,24,29']);
    assert.strictEqual(cli1.ids, '22,24,29');
    assert.strictEqual(cli1.target, undefined);
    assert.strictEqual(cli1.tag, undefined);
    assert.strictEqual(cli1.clearState, false);

    // Com aspas e espaços ao redor dos IDs
    const cli2 = parseCliArgs(['--ids', '22, 24, 29', '--clear-state']);
    assert.strictEqual(cli2.ids, '22, 24, 29');
    assert.strictEqual(cli2.clearState, true);

    // Formato inline (--ids=...)
    const cli3 = parseCliArgs(['--ids=22,24,29']);
    assert.strictEqual(cli3.ids, '22,24,29');

    // Variação -ids
    const cli4 = parseCliArgs(['-ids', '22,24']);
    assert.strictEqual(cli4.ids, '22,24');

    // Rejeição de --ids sem valor
    assert.throws(
      () => parseCliArgs(['--ids']),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'EMPTY_IDS');
        return true;
      }
    );

    // Rejeição de --ids com string vazia
    assert.throws(
      () => parseCliArgs(['--ids', '']),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'EMPTY_IDS');
        return true;
      }
    );

    // Rejeição de --ids seguido de outra flag
    assert.throws(
      () => parseCliArgs(['--ids', '--clear-state']),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'EMPTY_IDS');
        return true;
      }
    );

    // Rejeição de múltiplas opções --ids
    assert.throws(
      () => parseCliArgs(['--ids', '22', '--ids', '24']),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'MULTIPLE_IDS_NOT_SUPPORTED');
        return true;
      }
    );
  });

  it('deve rejeitar combinações conflitantes entre --ids, alvo individual, all e --tag', () => {
    // --ids com --tag
    assert.throws(
      () => resolveScenarioSelection({ ids: '22,24', tag: 'payment', projectRoot }),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
        return true;
      }
    );

    // --ids com alvo individual
    assert.throws(
      () => resolveScenarioSelection({ target: '01', ids: '22,24', projectRoot }),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
        return true;
      }
    );

    // --ids com 'all'
    assert.throws(
      () => resolveScenarioSelection({ target: 'all', ids: '22,24', projectRoot }),
      (err: any) => {
        assert.ok(err instanceof ScenarioSelectionError);
        assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
        return true;
      }
    );
  });

  it('deve preservar a seleção individual e por tag sem regressão', () => {
    const singleSel = resolveScenarioSelection({ target: '02', projectRoot });
    assert.strictEqual(singleSel.scope, 'single');
    assert.strictEqual(singleSel.scenarios.length, 1);
    assert.strictEqual(singleSel.scenarios[0].id, '02');

    const allSel = resolveScenarioSelection({ target: 'all', projectRoot });
    assert.strictEqual(allSel.scope, 'all');
    assert.strictEqual(allSel.scenarios.length, EXPECTED_CONVENTIONAL_SCENARIO_IDS.length);
    assert.deepStrictEqual(
      allSel.scenarios.map((s) => s.id),
      EXPECTED_CONVENTIONAL_SCENARIO_IDS
    );

    const tagSel = resolveScenarioSelection({ tag: 'smoke', projectRoot });
    assert.strictEqual(tagSel.scope, 'tag');
    assert.strictEqual(tagSel.scenarios.length, 2);
  });

  it('deve executar suíte com --ids reutilizando o mecanismo existente e gerando relatórios consolidados', async () => {
    const executedScenarios: string[] = [];
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const yamlArg = args.find((a) => a.endsWith('.yaml'));
      if (yamlArg) {
        executedScenarios.push(path.basename(yamlArg));
      }
      return createMockChildProcess({ exitCode: 0, delayMs: 2 });
    };

    const mockFetch = createMockFetch('987654');
    const sessionId = 'test_2026-12-11_120000_105';

    const originalLog = console.log;
    console.log = () => {};
    try {
      const suiteResult = await runSuite({
        ids: '22,24,29',
        projectRoot,
        sessionId,
        env: dummySuiteEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
      });

      assert.strictEqual(suiteResult.scope, 'ids');
      assert.strictEqual(suiteResult.status, 'PASS');
      assert.strictEqual(suiteResult.exitCode, 0);
      assert.strictEqual(suiteResult.results.length, 3);
      assert.deepStrictEqual(suiteResult.results.map((r) => r.scenario.id), ['22', '24', '29']);
      assert.strictEqual(suiteResult.unexecutedScenarios.length, 0);

      // Verificação do contrato execution-summary.json
      const summaryJsonContent = fs.readFileSync(suiteResult.executionSummaryPath, 'utf-8');
      const parsedSummary = JSON.parse(summaryJsonContent);
      const validated = validateExecutionSummary(parsedSummary);
      assert.strictEqual(validated.totals.total, 3);
      assert.strictEqual(validated.totals.passed, 3);
      assert.strictEqual(validated.totals.failed, 0);
      assert.strictEqual(validated.totals.errors, 0);

      // Verificação de suite-summary.json
      const suiteSummaryContent = fs.readFileSync(path.resolve(suiteResult.sessionDir, 'suite-summary.json'), 'utf-8');
      const parsedSuite = JSON.parse(suiteSummaryContent);
      assert.strictEqual(parsedSuite.scope, 'ids');
      assert.strictEqual(parsedSuite.selectedScenarios.length, 3);
      assert.deepStrictEqual(parsedSuite.selectedScenarios.map((s: any) => s.id), ['22', '24', '29']);
      assert.ok(fs.existsSync(suiteResult.junitPath));
    } finally {
      console.log = originalLog;
    }
  });

  it('deve ser compatível com --clear-state ao executar múltiplos IDs', async () => {
    const clearStateByScenario = new Map<string, string>();
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const yamlArg = args.find((a) => a.endsWith('.yaml'));
      const clearStateArg = args.find((a) => a.startsWith('CLEAR_STATE='));
      if (yamlArg && clearStateArg) {
        clearStateByScenario.set(path.basename(yamlArg), clearStateArg);
      }
      return createMockChildProcess({ exitCode: 0, delayMs: 2 });
    };

    const mockFetch = createMockFetch('987654');
    const sessionId = 'test_2026-12-11_120000_106';

    const originalLog = console.log;
    console.log = () => {};
    try {
      const suiteResult = await runSuite({
        ids: '22,24',
        clearState: true,
        projectRoot,
        sessionId,
        env: dummySuiteEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
      });

      assert.strictEqual(suiteResult.status, 'PASS');
      assert.strictEqual(suiteResult.results.length, 2);
      // Etapa A de autenticação do 22 recebe CLEAR_STATE=true
      assert.strictEqual(clearStateByScenario.get('12-validate-complete-login.yaml'), 'CLEAR_STATE=true');
      // Etapa B nunca executa ClearState
      assert.strictEqual(clearStateByScenario.get('complete-login-stage-b.yaml'), 'CLEAR_STATE=false');
    } finally {
      console.log = originalLog;
    }
  });

  it('deve realizar uma autenticação seguida de reutilização da sessão entre múltiplos IDs (22, 24, 29)', async () => {
    const capturedCommands: { yaml: string }[] = [];
    const mockSpawn = (_cmd: string, args: readonly string[]) => {
      const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
      capturedCommands.push({ yaml: path.basename(yamlArg) });
      return createMockChildProcess({ exitCode: 0, delayMs: 2 });
    };

    let otpFetchCalls = 0;
    const mockFetch = (async () => {
      otpFetchCalls++;
      return {
        ok: true,
        status: 200,
        json: async () => ({ token: '123456' }),
        text: async () => JSON.stringify({ token: '123456' }),
      } as any;
    }) as typeof fetch;

    const sessionId = 'test_2026-12-11_120000_107';
    // Inicia com sessão LOGGED_OUT (dispositivo deslogado)
    const sessionState = { status: 'LOGGED_OUT' as const };

    const originalLog = console.log;
    console.log = () => {};
    try {
      const suiteResult = await runSuite({
        ids: '22,24,29',
        projectRoot,
        sessionId,
        env: dummySuiteEnv,
        spawnFn: mockSpawn as any,
        fetchFn: mockFetch as any,
        sessionState,
      });

      assert.strictEqual(suiteResult.status, 'PASS');
      assert.strictEqual(suiteResult.results.length, 3);

      // Cenário 22 autenticou completamente (Etapa A + OTP + Etapa B + Cenário 22)
      const res22 = suiteResult.results[0];
      assert.strictEqual(res22.scenario.id, '22');
      assert.strictEqual(res22.status, 'PASS');
      assert.strictEqual(res22.steps?.length, 4);

      // OTP foi chamado EXATAMENTE UMA VEZ na sessão inteira
      assert.strictEqual(otpFetchCalls, 1);

      // Cenário 24 reutilizou a sessão autenticada (session_reuse + scenario_execution)
      const res24 = suiteResult.results[1];
      assert.strictEqual(res24.scenario.id, '24');
      assert.strictEqual(res24.status, 'PASS');
      assert.strictEqual(res24.steps?.length, 2);
      assert.strictEqual(res24.steps?.[0].name, 'session_reuse');
      assert.strictEqual(res24.steps?.[0].status, 'PASSED');
      assert.strictEqual(res24.steps?.[1].name, 'scenario_execution');
      assert.strictEqual(res24.steps?.[1].status, 'PASSED');

      // Cenário 29 reutilizou a sessão autenticada
      const res29 = suiteResult.results[2];
      assert.strictEqual(res29.scenario.id, '29');
      assert.strictEqual(res29.status, 'PASS');
      assert.strictEqual(res29.steps?.length, 2);
      assert.strictEqual(res29.steps?.[0].name, 'session_reuse');
      assert.strictEqual(res29.steps?.[0].status, 'PASSED');
      assert.strictEqual(res29.steps?.[1].name, 'scenario_execution');
      assert.strictEqual(res29.steps?.[1].status, 'PASSED');

      // OTP NÃO foi chamado novamente
      assert.strictEqual(otpFetchCalls, 1);

      // O estado da sessão ao final permanece AUTHENTICATED e comprovado
      assert.strictEqual(sessionState.status, 'AUTHENTICATED');
    } finally {
      console.log = originalLog;
    }
  });
});

describe('Evolução do Gerenciamento de Sessão — --reuse-session', () => {
  // Critério 1: Reconhecimento da opção --reuse-session na CLI
  describe('1. Reconhecimento da opção --reuse-session na CLI', () => {
    it('deve reconhecer --reuse-session em execução individual', () => {
      const parsed = parseCliArgs(['22', '--reuse-session']);
      assert.strictEqual(parsed.target, '22');
      assert.strictEqual(parsed.reuseSession, true);
      assert.strictEqual(parsed.clearState, false);
    });

    it('deve reconhecer aliases -reuse-session e -ReuseSession com --ids e --tag', () => {
      const parsedIds = parseCliArgs(['--ids', '22,24', '-reuse-session']);
      assert.strictEqual(parsedIds.ids, '22,24');
      assert.strictEqual(parsedIds.reuseSession, true);

      const parsedTag = parseCliArgs(['--tag', 'manual-payment', '-ReuseSession']);
      assert.strictEqual(parsedTag.tag, 'manual-payment');
      assert.strictEqual(parsedTag.reuseSession, true);
    });

    it('deve manter reuseSession: false quando a flag não for informada', () => {
      const parsed = parseCliArgs(['22']);
      assert.strictEqual(parsed.target, '22');
      assert.strictEqual(parsed.reuseSession, false);
    });
  });

  // Critério 2: Compatibilidade com execução individual, tags e múltiplos IDs
  describe('2. Compatibilidade com execução individual, tags e múltiplos IDs', () => {
    it('deve ser compatível com execução individual de cenário elegível', () => {
      const selection = resolveScenarioSelection({ target: '22', projectRoot });
      assert.strictEqual(selection.scope, 'single');
      assert.strictEqual(selection.scenarios.length, 1);
      assert.strictEqual(isScenarioEligibleForSessionReuse(selection.scenarios[0]), true);
    });

    it('deve ser compatível com seleção múltipla por --ids de cenários elegíveis', () => {
      const selection = resolveScenarioSelection({ ids: '22,24,29', projectRoot });
      assert.strictEqual(selection.scope, 'ids');
      assert.strictEqual(selection.scenarios.length, 3);
      for (const sc of selection.scenarios) {
        assert.strictEqual(isScenarioEligibleForSessionReuse(sc), true);
      }
    });

    it('deve ser compatível com seleção por --tag de cenários elegíveis', () => {
      const selection = resolveScenarioSelection({ tag: 'manual-payment', projectRoot });
      assert.strictEqual(selection.scope, 'tag');
      assert.ok(selection.scenarios.length > 0);
      for (const sc of selection.scenarios) {
        assert.strictEqual(isScenarioEligibleForSessionReuse(sc), true);
      }
    });
  });

  // Critério 3: Rejeição de combinação com --clear-state
  describe('3. Rejeição de combinação com --clear-state', () => {
    it('deve rejeitar antecipadamente --reuse-session com --clear-state na CLI', () => {
      assert.throws(
        () => parseCliArgs(['22', '--clear-state', '--reuse-session']),
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          assert.ok(err.message.includes('--reuse-session'));
          assert.ok(err.message.includes('--clear-state'));
          return true;
        }
      );
    });

    it('deve rejeitar antecipadamente combinação em runSuite', async () => {
      await assert.rejects(
        async () => {
          await runSuite({
            target: '22',
            clearState: true,
            reuseSession: true,
            projectRoot,
          });
        },
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          return true;
        }
      );
    });

    it('deve rejeitar antecipadamente combinação em runScenario', async () => {
      await assert.rejects(
        async () => {
          await runScenario({
            target: '22',
            clearState: true,
            reuseSession: true,
            projectRoot,
          });
        },
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          return true;
        }
      );
    });
  });

  // Critério 4: Rejeição de seleção que contenha cenários incompatíveis
  describe('4. Rejeição de seleção que contenha cenários incompatíveis', () => {
    it('deve rejeitar execução individual de cenário incompatível (ex.: 02)', async () => {
      await assert.rejects(
        async () => {
          await runSuite({
            target: '02',
            reuseSession: true,
            projectRoot,
          });
        },
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          assert.ok(err.message.includes('02'));
          return true;
        }
      );
    });

    it('deve rejeitar seleção por múltiplos IDs que contenha cenário incompatível (ex.: 02,22)', async () => {
      await assert.rejects(
        async () => {
          await runSuite({
            ids: '02,22',
            reuseSession: true,
            projectRoot,
          });
        },
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          assert.ok(err.message.includes('02'));
          return true;
        }
      );
    });

    it('deve rejeitar Cenário 12 (login completo) como incompatível com --reuse-session', async () => {
      await assert.rejects(
        async () => {
          await runSuite({
            target: '12',
            reuseSession: true,
            projectRoot,
          });
        },
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          assert.ok(err.message.includes('12'));
          return true;
        }
      );
    });

    it('deve classificar corretamente a elegibilidade via isScenarioEligibleForSessionReuse', () => {
      const sc01 = { id: '01', name: '01-validate-cpf-screen', fileName: '01.yaml', filePath: '' };
      const sc12 = { id: '12', name: '12-validate-complete-login', fileName: '12.yaml', filePath: '' };
      const sc13 = { id: '13', name: '13-validate-successful-logout', fileName: '13.yaml', filePath: '' };
      const sc22 = { id: '22', name: '22-validate-proceed-with-valid-amount', fileName: '22.yaml', filePath: '' };

      assert.strictEqual(isScenarioEligibleForSessionReuse(sc01), false);
      assert.strictEqual(isScenarioEligibleForSessionReuse(sc12), false);
      assert.strictEqual(isScenarioEligibleForSessionReuse(sc13), true);
      assert.strictEqual(isScenarioEligibleForSessionReuse(sc22), true);
    });
  });

  // Critério 5: Sessão preexistente válida, sem autenticação ou consulta de OTP
  describe('5. Sessão preexistente válida, sem autenticação ou consulta de OTP', () => {
    it('deve estabelecer Home e executar cenário sem Etapa A, OTP ou Etapa B', async () => {
      const capturedCommands: { yaml: string }[] = [];
      let otpFetchCount = 0;

      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        capturedCommands.push({ yaml: path.basename(yamlArg) });
        return createMockChildProcess({ exitCode: 0, delayMs: 2 });
      };

      const mockFetch = async () => {
        otpFetchCount++;
        return { ok: true, json: async () => ({ code: '123456' }) } as any;
      };

      const sessionState = { status: 'UNKNOWN' as const };
      const originalLog = console.log;
      console.log = () => {};

      try {
        const result = await runScenario({
          target: '22',
          reuseSession: true,
          projectRoot,
          sessionId: 'test_reuse_preexisting_single',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState,
        });

        assert.strictEqual(result.status, 'PASS');
        assert.strictEqual(result.exitCode, 0);
        assert.strictEqual(result.sessionOrigin, 'OPERATOR_CONFIRMED');

        // Etapas: exatamente session_reuse e scenario_execution
        assert.strictEqual(result.steps?.length, 2);
        assert.strictEqual(result.steps?.[0].name, 'session_reuse');
        assert.strictEqual(result.steps?.[0].status, 'PASSED');
        assert.strictEqual(result.steps?.[1].name, 'scenario_execution');
        assert.strictEqual(result.steps?.[1].status, 'PASSED');

        // Validação da ordem e quantidade de comandos executados
        assert.strictEqual(capturedCommands.length, 2);
        assert.strictEqual(capturedCommands[0].yaml, 'establish-authenticated-home.yaml');
        assert.strictEqual(capturedCommands[1].yaml, '22-validate-proceed-with-valid-amount.yaml');

        // NENHUMA etapa de autenticação ou verificação deslogada deve ser executada
        assert.strictEqual(otpFetchCount, 0);
        assert.ok(!capturedCommands.some((c) => c.yaml === 'check-logged-out.yaml'));
        assert.ok(!capturedCommands.some((c) => c.yaml === '12-validate-complete-login.yaml'));
        assert.ok(!capturedCommands.some((c) => c.yaml === 'complete-login-stage-b.yaml'));

        // Contrato de segurança da sessão preexistente
        assert.strictEqual(sessionState.status, 'AUTHENTICATED');
        assert.strictEqual(sessionState.origin, 'OPERATOR_CONFIRMED');
        assert.strictEqual(sessionState.provenByRunner, false);
        assert.strictEqual(sessionState.authenticatedCpf, undefined);
      } finally {
        console.log = originalLog;
      }
    });
  });

  // Critério 6: Reutilização da sessão preexistente entre múltiplos cenários
  describe('6. Reutilização da sessão preexistente entre múltiplos cenários', () => {
    it('deve reutilizar sessão confirmada entre múltiplos IDs (22, 24, 29) sem chamar OTP', async () => {
      const capturedCommands: { yaml: string }[] = [];
      let otpFetchCount = 0;

      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        capturedCommands.push({ yaml: path.basename(yamlArg) });
        return createMockChildProcess({ exitCode: 0, delayMs: 2 });
      };

      const mockFetch = async () => {
        otpFetchCount++;
        return { ok: true, json: async () => ({ code: '123456' }) } as any;
      };

      const sessionState = { status: 'UNKNOWN' as const };
      const originalLog = console.log;
      console.log = () => {};

      try {
        const suiteResult = await runSuite({
          ids: '22,24,29',
          reuseSession: true,
          projectRoot,
          sessionId: 'test_reuse_preexisting_multi',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState,
        });

        assert.strictEqual(suiteResult.status, 'PASS');
        assert.strictEqual(suiteResult.results.length, 3);
        assert.strictEqual(otpFetchCount, 0);

        // Cada cenário executa establish-authenticated-home e seu fluxo funcional
        assert.strictEqual(capturedCommands.length, 6);
        assert.strictEqual(capturedCommands[0].yaml, 'establish-authenticated-home.yaml');
        assert.strictEqual(capturedCommands[1].yaml, '22-validate-proceed-with-valid-amount.yaml');
        assert.strictEqual(capturedCommands[2].yaml, 'establish-authenticated-home.yaml');
        assert.strictEqual(capturedCommands[3].yaml, '24-validate-amount-at-maximum-limit.yaml');
        assert.strictEqual(capturedCommands[4].yaml, 'establish-authenticated-home.yaml');
        assert.strictEqual(capturedCommands[5].yaml, '29-validate-checkout-cancellation.yaml');

        // Todos os resultados mantêm a origem OPERATOR_CONFIRMED
        for (const res of suiteResult.results) {
          assert.strictEqual(res.status, 'PASS');
          assert.strictEqual(res.sessionOrigin, 'OPERATOR_CONFIRMED');
          assert.strictEqual(res.steps?.length, 2);
          assert.strictEqual(res.steps?.[0].name, 'session_reuse');
          assert.strictEqual(res.steps?.[1].name, 'scenario_execution');
        }

        // Estado final
        assert.strictEqual(sessionState.status, 'AUTHENTICATED');
        assert.strictEqual(sessionState.origin, 'OPERATOR_CONFIRMED');
        assert.strictEqual(sessionState.provenByRunner, false);
      } finally {
        console.log = originalLog;
      }
    });
  });

  // Critério 7: Aplicativo deslogado, realizando uma única autenticação antes da reutilização
  describe('7. Aplicativo deslogado, realizando uma única autenticação antes da reutilização', () => {
    it('deve autenticar uma única vez após comprovar estado deslogado e reutilizar nos subsequentes', async () => {
      const capturedCommands: { yaml: string }[] = [];
      let otpFetchCount = 0;

      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        const base = path.basename(yamlArg);
        capturedCommands.push({ yaml: base });

        // A primeira tentativa de establish-home falha (app está deslogado)
        if (base === 'establish-authenticated-home.yaml' && capturedCommands.length === 1) {
          return createMockChildProcess({ exitCode: 1, delayMs: 2 });
        }
        // check-logged-out confirma que está deslogado (exitCode 0)
        return createMockChildProcess({ exitCode: 0, delayMs: 2 });
      };

      const mockFetch = async () => {
        otpFetchCount++;
        return {
          ok: true,
          status: 200,
          json: async () => ({ token: '654321' }),
          text: async () => JSON.stringify({ token: '654321' }),
        } as any;
      };

      const sessionState = { status: 'UNKNOWN' as const };
      const originalLog = console.log;
      console.log = () => {};

      try {
        const suiteResult = await runSuite({
          ids: '22,24',
          reuseSession: true,
          projectRoot,
          sessionId: 'test_reuse_logged_out_fallback',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState,
        });

        assert.strictEqual(suiteResult.status, 'PASS');
        assert.strictEqual(suiteResult.results.length, 2);

        // OTP chamado exatamente uma vez na sessão inteira
        assert.strictEqual(otpFetchCount, 1);

        // Primeiro cenário fez autenticação completa (4 etapas)
        const res22 = suiteResult.results[0];
        assert.strictEqual(res22.scenario.id, '22');
        assert.strictEqual(res22.status, 'PASS');
        assert.strictEqual(res22.steps?.length, 4);
        assert.strictEqual(res22.sessionOrigin, 'RUNNER_AUTHENTICATED');

        // Segundo cenário reutilizou a sessão autenticada pelo Runner
        const res24 = suiteResult.results[1];
        assert.strictEqual(res24.scenario.id, '24');
        assert.strictEqual(res24.status, 'PASS');
        assert.strictEqual(res24.steps?.length, 2);
        assert.strictEqual(res24.steps?.[0].name, 'session_reuse');
        assert.strictEqual(res24.sessionOrigin, 'RUNNER_AUTHENTICATED');

        // Estado final
        assert.strictEqual(sessionState.status, 'AUTHENTICATED');
        assert.strictEqual(sessionState.origin, 'RUNNER_AUTHENTICATED');
        assert.strictEqual(sessionState.provenByRunner, true);
      } finally {
        console.log = originalLog;
      }
    });
  });

  // Critério 8: Sessão expirada, com autenticação somente após comprovação do estado deslogado
  describe('8. Sessão expirada, com autenticação somente após comprovação do estado deslogado', () => {
    it('deve autenticar apenas após check-logged-out comprovar que a sessão expirou', async () => {
      const capturedCommands: { yaml: string }[] = [];
      let otpFetchCount = 0;

      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        const base = path.basename(yamlArg);
        capturedCommands.push({ yaml: base });

        // establish-home falha porque a sessão expirou
        if (base === 'establish-authenticated-home.yaml') {
          return createMockChildProcess({ exitCode: 1, delayMs: 2 });
        }
        // check-logged-out comprova o estado deslogado
        return createMockChildProcess({ exitCode: 0, delayMs: 2 });
      };

      const mockFetch = async () => {
        otpFetchCount++;
        return {
          ok: true,
          status: 200,
          json: async () => ({ token: '654321' }),
          text: async () => JSON.stringify({ token: '654321' }),
        } as any;
      };

      const sessionState = {
        status: 'AUTHENTICATED' as const,
        origin: 'OPERATOR_CONFIRMED' as const,
        provenByRunner: false,
      };

      const originalLog = console.log;
      console.log = () => {};

      try {
        const result = await runScenario({
          target: '22',
          reuseSession: true,
          projectRoot,
          sessionId: 'test_reuse_expired_session',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState,
        });

        assert.strictEqual(result.status, 'PASS');
        assert.strictEqual(otpFetchCount, 1);
        assert.strictEqual(result.sessionOrigin, 'RUNNER_AUTHENTICATED');

        // Sequência: establish-home falhou -> check-logged-out provou deslogado -> Stage A -> Stage B -> Cenário
        assert.strictEqual(capturedCommands[0].yaml, 'establish-authenticated-home.yaml');
        assert.strictEqual(capturedCommands[1].yaml, 'check-logged-out.yaml');
        assert.strictEqual(capturedCommands[2].yaml, '12-validate-complete-login.yaml');
        assert.strictEqual(capturedCommands[3].yaml, 'complete-login-stage-b.yaml');
        assert.strictEqual(capturedCommands[4].yaml, '22-validate-proceed-with-valid-amount.yaml');

        assert.strictEqual(sessionState.status, 'AUTHENTICATED');
        assert.strictEqual(sessionState.origin, 'RUNNER_AUTHENTICATED');
        assert.strictEqual(sessionState.provenByRunner, true);
      } finally {
        console.log = originalLog;
      }
    });
  });

  // Critério 9: Sessão desconhecida, com interrupção controlada e ausência de falhas em cascata
  describe('9. Sessão desconhecida, com interrupção controlada e ausência de falhas em cascata', () => {
    it('deve interromper a suíte e marcar dependentes como não executados quando sessão é irrecuperável', async () => {
      const capturedCommands: { yaml: string }[] = [];

      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        capturedCommands.push({ yaml: path.basename(yamlArg) });
        // Ambas as verificações falham (Home e check-logged-out)
        return createMockChildProcess({ exitCode: 1, delayMs: 2 });
      };

      const sessionState = { status: 'UNKNOWN' as const };
      const originalLog = console.log;
      console.log = () => {};

      try {
        const suiteResult = await runSuite({
          ids: '22,24,29',
          reuseSession: true,
          projectRoot,
          sessionId: 'test_reuse_unknown_interruption',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          sessionState,
        });

        assert.strictEqual(suiteResult.status, 'ERROR');
        assert.strictEqual(suiteResult.results.length, 1);
        assert.strictEqual(suiteResult.unexecutedScenarios.length, 2);

        // Cenário 22 falhou na pré-condição
        const res22 = suiteResult.results[0];
        assert.strictEqual(res22.scenario.id, '22');
        assert.strictEqual(res22.status, 'FAIL');
        assert.strictEqual(res22.failureCategory, 'TECHNICAL_ERROR');
        assert.strictEqual(res22.steps?.[0].name, 'precondition_check');
        assert.strictEqual(res22.steps?.[0].status, 'FAILED');
        assert.strictEqual(res22.steps?.[1].name, 'scenario_execution');
        assert.strictEqual(res22.steps?.[1].status, 'NOT_RUN');

        // Cenários 24 e 29 marcados como não executados
        assert.strictEqual(suiteResult.unexecutedScenarios[0].id, '24');
        assert.strictEqual(suiteResult.unexecutedScenarios[1].id, '29');

        // Confiança perdida na sessão
        assert.strictEqual(sessionState.trustLost, true);
        assert.strictEqual(sessionState.status, 'UNKNOWN');

        // Nenhuma autenticação ou logout foi disparado
        assert.ok(!capturedCommands.some((c) => c.yaml === '12-validate-complete-login.yaml'));
      } finally {
        console.log = originalLog;
      }
    });
  });

  // Critério 10: Preservação do comportamento padrão sem --reuse-session
  describe('10. Preservação do comportamento padrão sem --reuse-session', () => {
    it('deve rejeitar sessão autenticada se não foi comprovada pelo Runner quando --reuse-session não for informado', async () => {
      const mockSpawn = () => createMockChildProcess({ exitCode: 0, delayMs: 2 });
      const sessionState = {
        status: 'AUTHENTICATED' as const,
        authenticatedCpf: '01234567890',
        provenByRunner: false,
      };

      const originalLog = console.log;
      console.log = () => {};

      try {
        const result = await runScenario({
          target: '22',
          // reuseSession: false (padrão)
          projectRoot,
          sessionId: 'test_default_no_reuse_unproven',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          sessionState,
        });

        assert.strictEqual(result.status, 'FAIL');
        assert.strictEqual(result.failureCategory, 'TECHNICAL_ERROR');
        assert.strictEqual(result.steps?.[0].name, 'precondition_check');
        assert.strictEqual(result.steps?.[0].status, 'FAILED');
      } finally {
        console.log = originalLog;
      }
    });
  });

  // Critério 11: Distinção entre a origem OPERATOR_CONFIRMED e RUNNER_AUTHENTICATED nos resultados
  describe('11. Distinção entre a origem OPERATOR_CONFIRMED e RUNNER_AUTHENTICATED nos resultados', () => {
    it('deve distinguir estritamente sessionOrigin entre operador e runner nos resultados', async () => {
      const mockSpawn = () => createMockChildProcess({ exitCode: 0, delayMs: 2 });
      const originalLog = console.log;
      console.log = () => {};

      try {
        // Sessão preexistente confirmada pelo operador
        const resOperator = await runScenario({
          target: '22',
          reuseSession: true,
          projectRoot,
          sessionId: 'test_origin_operator',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          sessionState: { status: 'UNKNOWN' },
        });
        assert.strictEqual(resOperator.sessionOrigin, 'OPERATOR_CONFIRMED');

        // Sessão comprovada pelo Runner
        const resRunner = await runScenario({
          target: '24',
          projectRoot,
          sessionId: 'test_origin_runner',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          sessionState: {
            status: 'AUTHENTICATED',
            authenticatedCpf: dummySuiteEnv.TEST_CPF,
            provenByRunner: true,
            origin: 'RUNNER_AUTHENTICATED',
          },
        });
        assert.strictEqual(resRunner.sessionOrigin, 'RUNNER_AUTHENTICATED');
      } finally {
        console.log = originalLog;
      }
    });
  });

  // Critério 12: Recuperação após falha funcional sem nova autenticação desnecessária
  describe('12. Recuperação após falha funcional sem nova autenticação desnecessária', () => {
    it('deve preservar sessão após falha funcional e recuperar Home no cenário seguinte sem chamar OTP', async () => {
      const capturedCommands: { yaml: string }[] = [];
      let otpFetchCount = 0;

      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        const base = path.basename(yamlArg);
        capturedCommands.push({ yaml: base });

        // Falha funcional exclusivamente na execução do Cenário 22
        if (base === '22-validate-proceed-with-valid-amount.yaml') {
          return createMockChildProcess({ exitCode: 1, delayMs: 2 });
        }
        return createMockChildProcess({ exitCode: 0, delayMs: 2 });
      };

      const mockFetch = async () => {
        otpFetchCount++;
        return { ok: true, json: async () => ({ code: '123456' }) } as any;
      };

      const sessionState = { status: 'UNKNOWN' as const };
      const originalLog = console.log;
      console.log = () => {};

      try {
        const suiteResult = await runSuite({
          ids: '22,24',
          reuseSession: true,
          projectRoot,
          sessionId: 'test_reuse_functional_failure_recovery',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState,
        });

        // Cenário 22 falhou funcionalmente
        const res22 = suiteResult.results[0];
        assert.strictEqual(res22.scenario.id, '22');
        assert.strictEqual(res22.status, 'FAIL');
        assert.strictEqual(res22.failureCategory, 'MAESTRO_EXECUTION_FAILURE');
        assert.strictEqual(res22.sessionOrigin, 'OPERATOR_CONFIRMED');

        // Cenário 24 recuperou a Home e passou sem re-autenticação
        const res24 = suiteResult.results[1];
        assert.strictEqual(res24.scenario.id, '24');
        assert.strictEqual(res24.status, 'PASS');
        assert.strictEqual(res24.sessionOrigin, 'OPERATOR_CONFIRMED');

        // OTP NUNCA foi chamado
        assert.strictEqual(otpFetchCount, 0);

        // Estado da sessão permaneceu AUTHENTICATED
        assert.strictEqual(sessionState.status, 'AUTHENTICATED');
        assert.strictEqual(sessionState.origin, 'OPERATOR_CONFIRMED');
      } finally {
        console.log = originalLog;
      }
    });
  });

  // Critério 13: Refinamento Arquitetural de Reutilização de Sessão e Infraestrutura
  describe('13. Refinamento Arquitetural de Reutilização de Sessão e Infraestrutura', () => {
    // 1. A Home não é estabelecida duas vezes no mesmo cenário quando a sessão preexistente é confirmada
    it('deve garantir que a Home não é estabelecida duas vezes no mesmo cenário quando a sessão preexistente é confirmada', async () => {
      const capturedCommands: { yaml: string }[] = [];
      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        capturedCommands.push({ yaml: path.basename(yamlArg) });
        return createMockChildProcess({ exitCode: 0, delayMs: 2 });
      };

      const originalLog = console.log;
      console.log = () => {};
      try {
        const result = await runScenario({
          target: '22',
          reuseSession: true,
          projectRoot,
          sessionId: 'test_home_not_established_twice',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          sessionState: { status: 'UNKNOWN' },
        });

        assert.strictEqual(result.status, 'PASS');
        const homeCommands = capturedCommands.filter((c) => c.yaml === 'establish-authenticated-home.yaml');
        assert.strictEqual(homeCommands.length, 1, 'establish-authenticated-home.yaml deve ser executado exatamente uma vez');
        assert.strictEqual(capturedCommands.length, 2);
        assert.strictEqual(capturedCommands[0].yaml, 'establish-authenticated-home.yaml');
        assert.strictEqual(capturedCommands[1].yaml, '22-validate-proceed-with-valid-amount.yaml');
      } finally {
        console.log = originalLog;
      }
    });

    // 2. Um cenário futuro sem a tag requires-otp não é elegível apenas por possuir um ID superior a 32
    it('não deve considerar elegível cenário futuro sem a tag requires-otp apenas por possuir ID superior a 32', () => {
      const tempScenarioPath = path.resolve(projectRoot, 'artifacts', 'temp-future-scenario-no-tag.yaml');
      try {
        fs.writeFileSync(
          tempScenarioPath,
          'appId: com.brapp.work\ntags:\n  - payment\n  - positive\n---\n- runFlow: subflows/load-pages.yaml\n',
          'utf-8'
        );
        const sc35 = {
          id: '35',
          name: '35-future-scenario',
          fileName: '35-future-scenario.yaml',
          filePath: tempScenarioPath,
        };
        assert.strictEqual(isScenarioEligibleForSessionReuse(sc35, projectRoot), false);

        // Cenário com arquivo inexistente também não deve ser considerado elegível
        const scNonExistent = {
          id: '40',
          name: '40-non-existent',
          fileName: '40.yaml',
          filePath: path.resolve(projectRoot, 'tests', 'payment', '40-non-existent.yaml'),
        };
        assert.strictEqual(isScenarioEligibleForSessionReuse(scNonExistent, projectRoot), false);
      } finally {
        if (fs.existsSync(tempScenarioPath)) {
          fs.unlinkSync(tempScenarioPath);
        }
      }
    });

    // 3. Um cenário futuro com a tag requires-otp pode ser elegível independentemente de sua numeração (exceto 12)
    it('deve considerar elegível cenário com a tag requires-otp independentemente de sua numeração (exceto 12)', () => {
      const tempScenarioPath = path.resolve(projectRoot, 'artifacts', 'temp-future-scenario-with-tag.yaml');
      try {
        fs.writeFileSync(
          tempScenarioPath,
          'appId: com.brapp.work\ntags:\n  - payment\n  - requires-otp\n  - positive\n---\n- runFlow: subflows/load-pages.yaml\n',
          'utf-8'
        );
        const sc05WithTag = {
          id: '05',
          name: '05-custom-payment',
          fileName: '05-custom-payment.yaml',
          filePath: tempScenarioPath,
        };
        const sc99WithTag = {
          id: '99',
          name: '99-future-scenario',
          fileName: '99-future-scenario.yaml',
          filePath: tempScenarioPath,
        };
        const sc12WithTag = {
          id: '12',
          name: '12-validate-complete-login',
          fileName: '12-validate-complete-login.yaml',
          filePath: tempScenarioPath,
        };

        assert.strictEqual(isScenarioEligibleForSessionReuse(sc05WithTag, projectRoot), true);
        assert.strictEqual(isScenarioEligibleForSessionReuse(sc99WithTag, projectRoot), true);
        assert.strictEqual(isScenarioEligibleForSessionReuse(sc12WithTag, projectRoot), false);
      } finally {
        if (fs.existsSync(tempScenarioPath)) {
          fs.unlinkSync(tempScenarioPath);
        }
      }
    });

    // 4. Uma exceção de infraestrutura ao estabelecer a Home não dispara nova tentativa de comprovação de logout nem autenticação
    it('não deve disparar check-logged-out nem autenticação diante de exceção de infraestrutura ao estabelecer a Home', async () => {
      const capturedCommands: { yaml: string }[] = [];
      let otpFetchCount = 0;

      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        const base = path.basename(yamlArg);
        capturedCommands.push({ yaml: base });

        if (base === 'establish-authenticated-home.yaml') {
          throw new MaestroExecutionError('[ERRO] Falha ao inicializar o processo do Maestro', 'SPAWN_FAILED');
        }
        return createMockChildProcess({ exitCode: 0, delayMs: 2 });
      };

      const mockFetch = async () => {
        otpFetchCount++;
        return {
          ok: true,
          status: 200,
          json: async () => ({ token: '123456' }),
          text: async () => JSON.stringify({ token: '123456' }),
        } as any;
      };

      const sessionState = { status: 'UNKNOWN' as const };
      const originalLog = console.log;
      console.log = () => {};

      try {
        await assert.rejects(
          async () => {
            await runScenario({
              target: '22',
              reuseSession: true,
              projectRoot,
              sessionId: 'test_infra_exception_home',
              env: dummySuiteEnv,
              spawnFn: mockSpawn as any,
              fetchFn: mockFetch as any,
              sessionState,
            });
          },
          (err: any) => {
            assert.ok(err instanceof MaestroExecutionError);
            assert.strictEqual(err.code, 'SPAWN_FAILED');
            assert.ok(isFatalError(err));
            assert.strictEqual(getSafeDiagnosticCode(err), 'SPAWN_FAILED');
            assert.ok(err.scenarioResult);
            assert.strictEqual(err.scenarioResult.status, 'ERROR');
            assert.strictEqual(err.scenarioResult.failureCategory, 'TECHNICAL_ERROR');
            return true;
          }
        );

        // NUNCA deve executar check-logged-out.yaml nem etapas de autenticação
        assert.ok(!capturedCommands.some((c) => c.yaml === 'check-logged-out.yaml'));
        assert.ok(!capturedCommands.some((c) => c.yaml === '12-validate-complete-login.yaml'));
        assert.ok(!capturedCommands.some((c) => c.yaml === 'complete-login-stage-b.yaml'));
        assert.strictEqual(otpFetchCount, 0);

        // Confiança deve ser invalidada
        assert.strictEqual(sessionState.trustLost, true);
        assert.strictEqual(sessionState.status, 'UNKNOWN');
      } finally {
        console.log = originalLog;
      }
    });

    // 5. A chamada direta de runScenario sem sessionState mantém um estado coerente e não repete desnecessariamente as verificações
    it('deve manter estado coerente e não repetir verificações quando runScenario for chamado diretamente sem sessionState', async () => {
      const capturedCommands: { yaml: string }[] = [];
      let otpFetchCount = 0;

      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        capturedCommands.push({ yaml: path.basename(yamlArg) });
        return createMockChildProcess({ exitCode: 0, delayMs: 2 });
      };

      const mockFetch = async () => {
        otpFetchCount++;
        return {
          ok: true,
          status: 200,
          json: async () => ({ token: '123456' }),
          text: async () => JSON.stringify({ token: '123456' }),
        } as any;
      };

      const originalLog = console.log;
      console.log = () => {};

      try {
        const result = await runScenario({
          target: '22',
          reuseSession: true,
          projectRoot,
          sessionId: 'test_direct_run_no_session_state',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
        });

        assert.strictEqual(result.status, 'PASS');
        assert.strictEqual(result.exitCode, 0);
        assert.strictEqual(result.sessionOrigin, 'OPERATOR_CONFIRMED');

        // Home estabelecida exatamente uma vez e fluxo funcional executado
        assert.strictEqual(capturedCommands.length, 2);
        assert.strictEqual(capturedCommands[0].yaml, 'establish-authenticated-home.yaml');
        assert.strictEqual(capturedCommands[1].yaml, '22-validate-proceed-with-valid-amount.yaml');

        assert.strictEqual(otpFetchCount, 0);
        assert.strictEqual(result.steps?.length, 2);
        assert.strictEqual(result.steps?.[0].name, 'session_reuse');
        assert.strictEqual(result.steps?.[0].status, 'PASSED');
        assert.strictEqual(result.steps?.[1].name, 'scenario_execution');
        assert.strictEqual(result.steps?.[1].status, 'PASSED');
      } finally {
        console.log = originalLog;
      }
    });
  });

  describe('Marco 05.6 — Gerenciamento de Estado e Retomada Controlada (--resume)', () => {
    // 1. Reconhecimento de --resume pelo parser
    it('1. deve reconhecer a opção --resume pelo parser em conjunto com --reuse-session', () => {
      const parsed1 = parseCliArgs(['22', '--reuse-session', '--resume']);
      assert.strictEqual(parsed1.target, '22');
      assert.strictEqual(parsed1.reuseSession, true);
      assert.strictEqual(parsed1.resume, true);
      assert.strictEqual(parsed1.clearState, false);

      const parsedAliases = parseCliArgs(['22', '-reuse-session', '-resume']);
      assert.strictEqual(parsedAliases.resume, true);

      const parsedCase = parseCliArgs(['22', '-ReuseSession', '-Resume']);
      assert.strictEqual(parsedCase.resume, true);

      const defaultParsed = parseCliArgs(['22']);
      assert.strictEqual(defaultParsed.resume, false);
    });

    // 2. Rejeição de --resume sem --reuse-session
    it('2. deve rejeitar a opção --resume quando utilizada sem --reuse-session', async () => {
      assert.throws(
        () => parseCliArgs(['22', '--resume']),
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          assert.ok(err.message.includes('--resume requer explicitamente a opcao --reuse-session'));
          return true;
        }
      );

      await assert.rejects(
        async () => {
          await runScenario({
            target: '22',
            resume: true,
            projectRoot,
            env: dummySuiteEnv,
          });
        },
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          return true;
        }
      );

      await assert.rejects(
        async () => {
          await runSuite({
            target: '22',
            resume: true,
            projectRoot,
            env: dummySuiteEnv,
          });
        },
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          return true;
        }
      );
    });

    // 3. Rejeição das combinações incompatíveis (--clear-state, --ids, --tag, all)
    it('3. deve rejeitar combinações incompatíveis com --resume (--clear-state, --ids, --tag e all)', async () => {
      // Com --clear-state
      assert.throws(
        () => parseCliArgs(['22', '--clear-state', '--reuse-session', '--resume']),
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          return true;
        }
      );

      await assert.rejects(
        async () => {
          await runScenario({
            target: '22',
            clearState: true,
            reuseSession: true,
            resume: true,
            projectRoot,
            env: dummySuiteEnv,
          });
        },
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          return true;
        }
      );

      // Com --ids
      assert.throws(
        () => parseCliArgs(['--ids', '22', '--reuse-session', '--resume']),
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          return true;
        }
      );

      await assert.rejects(
        async () => {
          await runSuite({
            ids: '22',
            reuseSession: true,
            resume: true,
            projectRoot,
            env: dummySuiteEnv,
          });
        },
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          return true;
        }
      );

      // Com --tag
      assert.throws(
        () => parseCliArgs(['--tag', 'payment', '--reuse-session', '--resume']),
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          return true;
        }
      );

      await assert.rejects(
        async () => {
          await runSuite({
            tag: 'payment',
            reuseSession: true,
            resume: true,
            projectRoot,
            env: dummySuiteEnv,
          });
        },
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          return true;
        }
      );

      // Com all
      assert.throws(
        () => parseCliArgs(['all', '--reuse-session', '--resume']),
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          return true;
        }
      );

      await assert.rejects(
        async () => {
          await runSuite({
            target: 'all',
            reuseSession: true,
            resume: true,
            projectRoot,
            env: dummySuiteEnv,
          });
        },
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INCOMPATIBLE_OPTIONS');
          return true;
        }
      );
    });

    // 4. Aceitação do cenário 22 pelo contrato explícito de retomada
    it('4. deve aceitar o cenário 22 pelo contrato explícito de retomada cadastrado', async () => {
      assert.strictEqual(isScenarioEligibleForResume('22'), true);
      const contract = getResumeContract('22');
      assert.ok(contract);
      assert.strictEqual(contract?.scenarioId, '22');
      assert.strictEqual(contract?.targetState, 'MANUAL_PRODUCTS_SELECTION');
      assert.strictEqual(contract?.validationSubflow, 'subflows/validate-manual-products-ready.yaml');
      assert.strictEqual(contract?.envVarName, 'RESUME_AT_PRODUCTS');

      const mockSpawn = () => createMockChildProcess({ exitCode: 0, delayMs: 1 });
      const originalLog = console.log;
      console.log = () => {};
      try {
        const result = await runScenario({
          target: '22',
          reuseSession: true,
          resume: true,
          projectRoot,
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          sessionState: { status: 'UNKNOWN' },
        });

        assert.strictEqual(result.status, 'PASS');
        assert.strictEqual(result.exitCode, 0);
        assert.strictEqual(result.executionMode, 'resume');
        assert.strictEqual(result.resumeRequestedState, 'MANUAL_PRODUCTS_SELECTION');
        assert.strictEqual(result.resumeState, 'MANUAL_PRODUCTS_SELECTION');
      } finally {
        console.log = originalLog;
      }
    });

    // 5. Rejeição de cenário não elegível
    it('5. deve rejeitar cenários não cadastrados para retomada (ex.: 25, 01, 12, 14, 15, 16, 30)', async () => {
      assert.strictEqual(isScenarioEligibleForResume('25'), false);
      assert.strictEqual(isScenarioEligibleForResume('01'), false);
      assert.strictEqual(isScenarioEligibleForResume('12'), false);
      assert.strictEqual(isScenarioEligibleForResume('14'), false);
      assert.strictEqual(isScenarioEligibleForResume('15'), false);
      assert.strictEqual(isScenarioEligibleForResume('16'), false);
      assert.strictEqual(isScenarioEligibleForResume('30'), false);

      await assert.rejects(
        async () => {
          await runScenario({
            target: '25',
            reuseSession: true,
            resume: true,
            projectRoot,
            env: dummySuiteEnv,
          });
        },
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INELIGIBLE_FOR_RESUME');
          assert.ok(err.message.includes('25'));
          return true;
        }
      );

      await assert.rejects(
        async () => {
          await runSuite({
            target: '25',
            reuseSession: true,
            resume: true,
            projectRoot,
            env: dummySuiteEnv,
          });
        },
        (err: any) => {
          assert.ok(err instanceof ScenarioSelectionError);
          assert.strictEqual(err.code, 'INELIGIBLE_FOR_RESUME');
          assert.ok(err.message.includes('25'));
          return true;
        }
      );
    });

    // 6. Retomada aprovada sem restabelecimento da Home
    it('6. deve executar a retomada aprovada sem restabelecer a Home (establish-authenticated-home.yaml)', async () => {
      const capturedCommands: { yaml: string; args: readonly string[] }[] = [];
      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        capturedCommands.push({ yaml: path.basename(yamlArg), args });
        return createMockChildProcess({ exitCode: 0, delayMs: 1 });
      };

      const originalLog = console.log;
      console.log = () => {};
      try {
        const result = await runScenario({
          target: '22',
          reuseSession: true,
          resume: true,
          projectRoot,
          sessionId: 'test_resume_no_home',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          sessionState: { status: 'UNKNOWN' },
        });

        assert.strictEqual(result.status, 'PASS');
        assert.strictEqual(result.exitCode, 0);

        // Deve conter exatamente 2 invocações do Maestro:
        // 1. Verificação de pré-condição (validate-manual-products-ready.yaml)
        // 2. Execução do fluxo funcional compartilhado (22-validate-proceed-with-valid-amount.yaml)
        assert.strictEqual(capturedCommands.length, 2);
        assert.strictEqual(capturedCommands[0].yaml, 'validate-manual-products-ready.yaml');
        assert.strictEqual(capturedCommands[1].yaml, '22-validate-proceed-with-valid-amount.yaml');

        // NUNCA deve invocar establish-authenticated-home.yaml
        const homeCommands = capturedCommands.filter((c) => c.yaml === 'establish-authenticated-home.yaml');
        assert.strictEqual(homeCommands.length, 0, 'establish-authenticated-home.yaml não deve ser executado no modo resume');
      } finally {
        console.log = originalLog;
      }
    });

    // 7. Ausência de login, OTP e verificação de deslogado durante a retomada aprovada
    it('7. não deve executar check-logged-out, login ou consulta OTP durante a retomada aprovada', async () => {
      let otpFetchCount = 0;
      const capturedCommands: { yaml: string }[] = [];
      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        capturedCommands.push({ yaml: path.basename(yamlArg) });
        return createMockChildProcess({ exitCode: 0, delayMs: 1 });
      };

      const mockFetch = async () => {
        otpFetchCount++;
        return {
          ok: true,
          status: 200,
          json: async () => ({ token: '123456' }),
        } as any;
      };

      const originalLog = console.log;
      console.log = () => {};
      try {
        const result = await runScenario({
          target: '22',
          reuseSession: true,
          resume: true,
          projectRoot,
          sessionId: 'test_resume_no_otp_no_login',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState: { status: 'UNKNOWN' },
        });

        assert.strictEqual(result.status, 'PASS');
        assert.strictEqual(otpFetchCount, 0, 'Nenhuma chamada à API de OTP deve ser realizada no modo resume');

        const forbiddenSubflows = [
          'check-logged-out.yaml',
          '12-validate-complete-login.yaml',
          'complete-login-stage-b.yaml',
          'configure-gps-location.yaml',
        ];

        for (const forbidden of forbiddenSubflows) {
          assert.strictEqual(
            capturedCommands.some((c) => c.yaml === forbidden),
            false,
            `${forbidden} não deve ser invocado no modo resume`
          );
        }
      } finally {
        console.log = originalLog;
      }
    });

    // 8. Falha de pré-condição impedindo execução funcional
    it('8. deve interromper a execução com status FAIL e TECHNICAL_ERROR quando a pré-condição falhar, registrando resumeRequestedState sem preencher resumeState', async () => {
      const capturedCommands: { yaml: string }[] = [];
      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        capturedCommands.push({ yaml: path.basename(yamlArg) });
        // Simula falha na verificação da tela de produtos (ex.: posto divergente ou tela incorreta)
        return createMockChildProcess({ exitCode: 1, delayMs: 1 });
      };

      const sessionState = { status: 'UNKNOWN' as const };
      const originalLog = console.log;
      console.log = () => {};
      try {
        const result = await runScenario({
          target: '22',
          reuseSession: true,
          resume: true,
          projectRoot,
          sessionId: 'test_resume_precondition_failed',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          sessionState,
        });

        assert.strictEqual(result.status, 'FAIL');
        assert.strictEqual(result.exitCode, 1);
        assert.strictEqual(result.failureCategory, 'TECHNICAL_ERROR');
        assert.strictEqual(result.sessionOrigin, 'OPERATOR_CONFIRMED');
        assert.strictEqual(result.executionMode, 'resume');
        assert.strictEqual(result.resumeRequestedState, 'MANUAL_PRODUCTS_SELECTION');
        assert.strictEqual(result.resumeState, undefined, 'resumeState não deve ser preenchido quando a pré-condição falhar');

        // Confiança perdida para evitar falhas em cascata
        assert.strictEqual(sessionState.status, 'UNKNOWN');
        assert.strictEqual((sessionState as any).trustLost, true);

        // Apenas a verificação inicial foi tentada; o cenário funcional NÃO foi executado
        assert.strictEqual(capturedCommands.length, 1);
        assert.strictEqual(capturedCommands[0].yaml, 'validate-manual-products-ready.yaml');

        assert.strictEqual(result.steps?.length, 2);
        assert.strictEqual(result.steps?.[0].name, 'precondition_check');
        assert.strictEqual(result.steps?.[0].status, 'FAILED');
        assert.strictEqual(result.steps?.[0].failureCategory, 'TECHNICAL_ERROR');
        assert.strictEqual(result.steps?.[1].name, 'scenario_execution');
        assert.strictEqual(result.steps?.[1].status, 'NOT_RUN');
      } finally {
        console.log = originalLog;
      }
    });

    // 9. Falha de infraestrutura impedindo qualquer fallback de autenticação
    it('9. deve preservar erro de infraestrutura sem tentar fallback de autenticação, registrando resumeRequestedState', async () => {
      const capturedCommands: { yaml: string }[] = [];
      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        capturedCommands.push({ yaml: path.basename(yamlArg) });
        // Simula falha de infraestrutura no spawn
        return createMockChildProcess({
          syncThrow: false,
          emitError: new MaestroExecutionError('Falha no spawn do executável', 'SPAWN_FAILED'),
        });
      };

      const sessionState = { status: 'UNKNOWN' as const };
      const originalLog = console.log;
      console.log = () => {};
      try {
        await assert.rejects(
          async () => {
            await runScenario({
              target: '22',
              reuseSession: true,
              resume: true,
              projectRoot,
              sessionId: 'test_resume_infra_failure',
              env: dummySuiteEnv,
              spawnFn: mockSpawn as any,
              sessionState,
            });
          },
          (err: any) => {
            assert.strictEqual(err.code, 'PROCESS_ERROR');
            assert.ok(err.scenarioResult);
            assert.strictEqual(err.scenarioResult.status, 'ERROR');
            assert.strictEqual(err.scenarioResult.failureCategory, 'TECHNICAL_ERROR');
            assert.strictEqual(err.scenarioResult.executionMode, 'resume');
            assert.strictEqual(err.scenarioResult.resumeRequestedState, 'MANUAL_PRODUCTS_SELECTION');
            assert.strictEqual(err.scenarioResult.resumeState, undefined);
            return true;
          }
        );

        assert.strictEqual(capturedCommands.length, 1);
        assert.strictEqual(capturedCommands[0].yaml, 'validate-manual-products-ready.yaml');
        assert.strictEqual((sessionState as any).trustLost, true);
      } finally {
        console.log = originalLog;
      }
    });

    // 10. Encaminhamento correto do parâmetro interno e preservação de confiança após falha funcional
    it('10. deve encaminhar RESUME_AT_PRODUCTS=true apenas no modo --resume e preservar a confiança da sessão após falha funcional', async () => {
      const capturedArgs: { yaml: string; args: string[] }[] = [];
      let scenarioExecutionCount = 0;
      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        const yaml = path.basename(yamlArg);
        capturedArgs.push({ yaml, args: [...args] });
        if (yaml === '22-validate-proceed-with-valid-amount.yaml') {
          scenarioExecutionCount++;
          // Simula falha funcional no cenário (exitCode 1)
          return createMockChildProcess({ exitCode: 1, delayMs: 1 });
        }
        return createMockChildProcess({ exitCode: 0, delayMs: 1 });
      };

      const sessionState = { status: 'UNKNOWN' as const };
      const originalLog = console.log;
      console.log = () => {};
      try {
        // Execução no modo resume: deve conter RESUME_AT_PRODUCTS=true tanto na pré-condição quanto no cenário
        const result = await runScenario({
          target: '22',
          reuseSession: true,
          resume: true,
          projectRoot,
          sessionId: 'test_param_forwarding_resume',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          sessionState,
        });

        assert.strictEqual(result.status, 'FAIL');
        assert.strictEqual(result.failureCategory, 'MAESTRO_EXECUTION_FAILURE');
        assert.strictEqual(result.executionMode, 'resume');
        assert.strictEqual(result.resumeRequestedState, 'MANUAL_PRODUCTS_SELECTION');
        assert.strictEqual(result.resumeState, 'MANUAL_PRODUCTS_SELECTION');

        // Preservação da confiança: falha funcional do cenário NÃO invalida a sessão autenticada
        assert.strictEqual(sessionState.status, 'AUTHENTICATED');
        assert.strictEqual((sessionState as any).trustLost, undefined);

        const precondCmd = capturedArgs.find((c) => c.yaml === 'validate-manual-products-ready.yaml');
        assert.ok(precondCmd?.args.includes('RESUME_AT_PRODUCTS=true'), 'Pré-condição deve receber RESUME_AT_PRODUCTS=true');

        const scenCmd = capturedArgs.find((c) => c.yaml === '22-validate-proceed-with-valid-amount.yaml');
        assert.ok(scenCmd?.args.includes('RESUME_AT_PRODUCTS=true'), 'Cenário funcional deve receber RESUME_AT_PRODUCTS=true');

        // Execução no modo convencional (--reuse-session sem --resume): NÃO deve conter RESUME_AT_PRODUCTS=true
        capturedArgs.length = 0;
        await runScenario({
          target: '22',
          reuseSession: true,
          resume: false,
          projectRoot,
          sessionId: 'test_param_forwarding_normal',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          sessionState: { status: 'UNKNOWN' },
        });

        const normalScenCmd = capturedArgs.find((c) => c.yaml === '22-validate-proceed-with-valid-amount.yaml');
        assert.strictEqual(
          normalScenCmd?.args.includes('RESUME_AT_PRODUCTS=true'),
          false,
          'O parâmetro RESUME_AT_PRODUCTS=true NÃO deve ser passado no modo convencional'
        );
      } finally {
        console.log = originalLog;
      }
    });

    // 11. Identificação correta do modo de retomada no resultado e relatórios
    it('11. deve identificar corretamente o modo de retomada no resultado, execution-summary.json, junit.xml e suite-summary.json com distinção de estado solicitado e comprovado', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'maestro-resume-report-test-'));
      const mockSpawn = () => createMockChildProcess({ exitCode: 0, delayMs: 1 });

      const originalLog = console.log;
      console.log = () => {};
      try {
        const suiteResult = await runSuite({
          target: '22',
          reuseSession: true,
          resume: true,
          projectRoot,
          sessionId: 'test_resume_reporting',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
        });

        assert.strictEqual(suiteResult.status, 'PASS');
        assert.strictEqual(suiteResult.exitCode, 0);
        assert.strictEqual(suiteResult.resume, true);

        const scenarioResult = suiteResult.results[0];
        assert.strictEqual(scenarioResult.executionMode, 'resume');
        assert.strictEqual(scenarioResult.resumeRequestedState, 'MANUAL_PRODUCTS_SELECTION');
        assert.strictEqual(scenarioResult.resumeState, 'MANUAL_PRODUCTS_SELECTION');
        assert.strictEqual(scenarioResult.sessionOrigin, 'OPERATOR_CONFIRMED');

        // Validação de execution-summary.json
        const summaryJsonContent = fs.readFileSync(suiteResult.executionSummaryPath, 'utf-8');
        const summary = JSON.parse(summaryJsonContent);
        assert.strictEqual(summary.scenarios[0].executionMode, 'resume');
        assert.strictEqual(summary.scenarios[0].resumeRequestedState, 'MANUAL_PRODUCTS_SELECTION');
        assert.strictEqual(summary.scenarios[0].resumeState, 'MANUAL_PRODUCTS_SELECTION');
        assert.strictEqual(summary.scenarios[0].sessionOrigin, 'OPERATOR_CONFIRMED');

        // Validação de junit.xml
        const junitContent = fs.readFileSync(suiteResult.junitPath, 'utf-8');
        assert.ok(
          junitContent.includes('22-validate-proceed-with-valid-amount [resume]'),
          'JUnit XML deve identificar a execução retomada no nome do testcase'
        );

        // Validação de suite-summary.json
        if (suiteResult.suiteSummaryPath) {
          const suiteSummaryContent = fs.readFileSync(suiteResult.suiteSummaryPath, 'utf-8');
          const suiteSummary = JSON.parse(suiteSummaryContent);
          assert.strictEqual(suiteSummary.resume, true);
        }
      } finally {
        console.log = originalLog;
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {}
      }
    });

    // 12. Preservação dos modos convencionais, inclusive --clear-state e --reuse-session sem retomada
    it('12. deve preservar integralmente os modos convencionais de execução (--reuse-session e --clear-state)', async () => {
      const capturedCommands: { yaml: string; args: readonly string[] }[] = [];
      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        capturedCommands.push({ yaml: path.basename(yamlArg), args });
        return createMockChildProcess({ exitCode: 0, delayMs: 1 });
      };

      const mockFetch = async () => {
        return {
          ok: true,
          status: 200,
          json: async () => ({ token: '123456' }),
          text: async () => JSON.stringify({ token: '123456' }),
        } as any;
      };

      const originalLog = console.log;
      console.log = () => {};
      try {
        // Modo convencional com --reuse-session (sem --resume): deve restabelecer Home
        const resultReuse = await runScenario({
          target: '22',
          reuseSession: true,
          projectRoot,
          sessionId: 'test_conventional_reuse',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          sessionState: { status: 'UNKNOWN' },
        });

        assert.strictEqual(resultReuse.status, 'PASS');
        assert.strictEqual(resultReuse.executionMode, undefined);
        assert.strictEqual(capturedCommands.length, 2);
        assert.strictEqual(capturedCommands[0].yaml, 'establish-authenticated-home.yaml');
        assert.strictEqual(capturedCommands[1].yaml, '22-validate-proceed-with-valid-amount.yaml');
        assert.strictEqual(
          capturedCommands[1].args.includes('RESUME_AT_PRODUCTS=true'),
          false
        );

        // Modo convencional com --clear-state: deve executar isolamento
        capturedCommands.length = 0;
        const resultClear = await runScenario({
          target: '22',
          clearState: true,
          projectRoot,
          sessionId: 'test_conventional_clear',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState: { status: 'UNKNOWN' },
        });

        assert.strictEqual(resultClear.status, 'PASS');
        assert.strictEqual(resultClear.executionMode, undefined);
        assert.ok(capturedCommands.length >= 1);
        const lastCommand = capturedCommands[capturedCommands.length - 1];
        assert.strictEqual(lastCommand.yaml, '22-validate-proceed-with-valid-amount.yaml');
        assert.strictEqual(
          lastCommand.args.includes('RESUME_AT_PRODUCTS=true'),
          false
        );
      } finally {
        console.log = originalLog;
      }
    });

    // 13. Registro e elegibilidade dos novos contratos de retomada da jornada manual (Marco B.2)
    it('13. deve registrar e validar os contratos de retomada de todos os 12 cenários elegíveis e rejeitar cenários inelegíveis', () => {
      const eligibleIds = ['17', '18', '19', '20', '21', '22', '23', '24', '26', '27', '28', '29'];
      const ineligibleIds = ['01', '02', '08', '12', '13', '14', '15', '16', '25', '30', '31', '32'];

      for (const id of eligibleIds) {
        assert.strictEqual(isScenarioEligibleForResume(id), true, `Cenário ${id} deve ser elegível para retomada`);
        const contract = getResumeContract(id);
        assert.ok(contract, `Contrato de retomada deve existir para cenário ${id}`);
        assert.strictEqual(contract?.scenarioId, id);
        assert.strictEqual(contract?.targetState, 'MANUAL_PRODUCTS_SELECTION');
        assert.strictEqual(contract?.validationSubflow, 'subflows/validate-manual-products-ready.yaml');
        assert.strictEqual(contract?.envVarName, 'RESUME_AT_PRODUCTS');
        assert.strictEqual(contract?.description, 'Seleção de produtos da jornada manual');
      }

      for (const id of ineligibleIds) {
        assert.strictEqual(isScenarioEligibleForResume(id), false, `Cenário ${id} não deve ser elegível para retomada`);
        assert.strictEqual(getResumeContract(id), undefined, `Contrato de retomada não deve existir para cenário ${id}`);
      }
    });

    // 14. Execução bem-sucedida de cenários recém-habilitados (cenários 24 e 29)
    it('14. deve orquestrar a retomada bem-sucedida de cenários recém-habilitados (24 e 29) com pré-condição, RESUME_AT_PRODUCTS=true e sem autenticação/OTP/Home', async () => {
      const testCases = [
        { id: '24', expectedYaml: '24-validate-amount-at-maximum-limit.yaml' },
        { id: '29', expectedYaml: '29-validate-checkout-cancellation.yaml' },
      ];

      for (const tc of testCases) {
        let otpFetchCount = 0;
        const capturedCommands: { yaml: string; args: readonly string[] }[] = [];
        const mockSpawn = (_cmd: string, args: readonly string[]) => {
          const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
          capturedCommands.push({ yaml: path.basename(yamlArg), args });
          return createMockChildProcess({ exitCode: 0, delayMs: 1 });
        };

        const mockFetch = async () => {
          otpFetchCount++;
          return {
            ok: true,
            status: 200,
            json: async () => ({ token: '123456' }),
            text: async () => JSON.stringify({ token: '123456' }),
          } as any;
        };

        const originalLog = console.log;
        console.log = () => {};
        try {
          const result = await runScenario({
            target: tc.id,
            reuseSession: true,
            resume: true,
            projectRoot,
            sessionId: `test_resume_success_${tc.id}`,
            env: dummySuiteEnv,
            spawnFn: mockSpawn as any,
            fetchFn: mockFetch as any,
            sessionState: { status: 'UNKNOWN' },
          });

          assert.strictEqual(result.status, 'PASS', `Cenário ${tc.id} deve ter status PASS`);
          assert.strictEqual(result.exitCode, 0, `Cenário ${tc.id} deve ter exitCode 0`);
          assert.strictEqual(result.executionMode, 'resume');
          assert.strictEqual(result.resumeRequestedState, 'MANUAL_PRODUCTS_SELECTION');
          assert.strictEqual(result.resumeState, 'MANUAL_PRODUCTS_SELECTION');
          assert.strictEqual(result.sessionOrigin, 'OPERATOR_CONFIRMED');

          // Comprova que foram executados exatamente 2 comandos:
          // 1. Subflow de pré-condição validate-manual-products-ready.yaml
          // 2. Cenário funcional
          assert.strictEqual(capturedCommands.length, 2);
          assert.strictEqual(capturedCommands[0].yaml, 'validate-manual-products-ready.yaml');
          assert.ok(
            capturedCommands[0].args.includes('RESUME_AT_PRODUCTS=true'),
            'Subflow de pré-condição deve receber RESUME_AT_PRODUCTS=true'
          );
          assert.strictEqual(capturedCommands[1].yaml, tc.expectedYaml);
          assert.ok(
            capturedCommands[1].args.includes('RESUME_AT_PRODUCTS=true'),
            'Cenário funcional deve receber RESUME_AT_PRODUCTS=true'
          );

          // Comprova ausência total de restabelecimento da Home e autenticação/OTP
          const homeCommands = capturedCommands.filter((c) => c.yaml === 'establish-authenticated-home.yaml');
          assert.strictEqual(homeCommands.length, 0, 'establish-authenticated-home.yaml não deve ser invocado');
          assert.strictEqual(otpFetchCount, 0, 'Nenhuma consulta OTP deve ser realizada');

          const forbiddenSubflows = [
            'check-logged-out.yaml',
            '12-validate-complete-login.yaml',
            'complete-login-stage-b.yaml',
            'configure-gps-location.yaml',
          ];
          for (const forbidden of forbiddenSubflows) {
            assert.strictEqual(
              capturedCommands.some((c) => c.yaml === forbidden),
              false,
              `${forbidden} não deve ser invocado no modo resume`
            );
          }
        } finally {
          console.log = originalLog;
        }
      }
    });

    // 15. Falha de pré-condição para cenário recém-habilitado (cenário 24)
    it('15. deve interromper a execução do cenário recém-habilitado (24) quando a pré-condição falhar, sem fallback e sem executar o fluxo funcional', async () => {
      const capturedCommands: { yaml: string }[] = [];
      const mockSpawn = (_cmd: string, args: readonly string[]) => {
        const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
        capturedCommands.push({ yaml: path.basename(yamlArg) });
        // Simula falha na verificação da tela de produtos
        return createMockChildProcess({ exitCode: 1, delayMs: 1 });
      };

      const mockFetch = async () => {
        return {
          ok: true,
          status: 200,
          json: async () => ({ token: '123456' }),
          text: async () => JSON.stringify({ token: '123456' }),
        } as any;
      };

      const sessionState = { status: 'UNKNOWN' as const };
      const originalLog = console.log;
      console.log = () => {};
      try {
        const result = await runScenario({
          target: '24',
          reuseSession: true,
          resume: true,
          projectRoot,
          sessionId: 'test_resume_precond_failed_24',
          env: dummySuiteEnv,
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState,
        });

        assert.strictEqual(result.status, 'FAIL');
        assert.strictEqual(result.exitCode, 1);
        assert.strictEqual(result.failureCategory, 'TECHNICAL_ERROR');
        assert.strictEqual(result.sessionOrigin, 'OPERATOR_CONFIRMED');
        assert.strictEqual(result.executionMode, 'resume');
        assert.strictEqual(result.resumeRequestedState, 'MANUAL_PRODUCTS_SELECTION');
        assert.strictEqual(result.resumeState, undefined, 'resumeState não deve ser preenchido quando a pré-condição falhar');

        // Sessão marcada com trustLost para prevenir falsos positivos subsequentes
        assert.strictEqual(sessionState.status, 'UNKNOWN');
        assert.strictEqual((sessionState as any).trustLost, true);

        // Apenas a pré-condição foi tentada; o cenário funcional 24 NÃO foi executado
        assert.strictEqual(capturedCommands.length, 1);
        assert.strictEqual(capturedCommands[0].yaml, 'validate-manual-products-ready.yaml');

        assert.strictEqual(result.steps?.length, 2);
        assert.strictEqual(result.steps?.[0].name, 'precondition_check');
        assert.strictEqual(result.steps?.[0].status, 'FAILED');
        assert.strictEqual(result.steps?.[0].failureCategory, 'TECHNICAL_ERROR');
        assert.strictEqual(result.steps?.[1].name, 'scenario_execution');
        assert.strictEqual(result.steps?.[1].status, 'NOT_RUN');
      } finally {
        console.log = originalLog;
      }
    });

    // 16. Preservação da execução convencional de cenários recém-habilitados (cenários 24 e 29)
    it('16. deve preservar a execução convencional de cenários recém-habilitados (24 e 29) sem acionar contrato de retomada e sem propagar RESUME_AT_PRODUCTS', async () => {
      const testCases = [
        { id: '24', expectedYaml: '24-validate-amount-at-maximum-limit.yaml' },
        { id: '29', expectedYaml: '29-validate-checkout-cancellation.yaml' },
      ];

      for (const tc of testCases) {
        const capturedCommands: { yaml: string; args: readonly string[] }[] = [];
        const mockSpawn = (_cmd: string, args: readonly string[]) => {
          const yamlArg = args.find((a) => a.endsWith('.yaml')) || '';
          capturedCommands.push({ yaml: path.basename(yamlArg), args });
          return createMockChildProcess({ exitCode: 0, delayMs: 1 });
        };

        const mockFetch = async () => {
          return {
            ok: true,
            status: 200,
            json: async () => ({ token: '123456' }),
            text: async () => JSON.stringify({ token: '123456' }),
          } as any;
        };

        const originalLog = console.log;
        console.log = () => {};
        try {
          // Execução convencional com --reuse-session (sem --resume)
          const resultReuse = await runScenario({
            target: tc.id,
            reuseSession: true,
            projectRoot,
            sessionId: `test_conventional_reuse_${tc.id}`,
            env: dummySuiteEnv,
            spawnFn: mockSpawn as any,
            fetchFn: mockFetch as any,
            sessionState: { status: 'UNKNOWN' },
          });

          assert.strictEqual(resultReuse.status, 'PASS');
          assert.strictEqual(resultReuse.executionMode, undefined);
          assert.strictEqual(capturedCommands.length, 2);
          assert.strictEqual(capturedCommands[0].yaml, 'establish-authenticated-home.yaml');
          assert.strictEqual(capturedCommands[1].yaml, tc.expectedYaml);
          assert.strictEqual(
            capturedCommands[1].args.includes('RESUME_AT_PRODUCTS=true'),
            false,
            `Cenário ${tc.id} no modo convencional NÃO deve receber RESUME_AT_PRODUCTS=true`
          );

          // Execução convencional com --clear-state
          capturedCommands.length = 0;
          const resultClear = await runScenario({
            target: tc.id,
            clearState: true,
            projectRoot,
            sessionId: `test_conventional_clear_${tc.id}`,
            env: dummySuiteEnv,
            spawnFn: mockSpawn as any,
            fetchFn: mockFetch as any,
            sessionState: { status: 'UNKNOWN' },
          });

          assert.strictEqual(resultClear.status, 'PASS');
          assert.strictEqual(resultClear.executionMode, undefined);
          assert.ok(capturedCommands.length >= 1);
          const lastCommand = capturedCommands[capturedCommands.length - 1];
          assert.strictEqual(lastCommand.yaml, tc.expectedYaml);
          assert.strictEqual(
            lastCommand.args.includes('RESUME_AT_PRODUCTS=true'),
            false,
            `Cenário ${tc.id} com --clear-state NÃO deve receber RESUME_AT_PRODUCTS=true`
          );
        } finally {
          console.log = originalLog;
        }
      }
    });
  });

  describe('Marco C — Proteção Transacional e Cenários 33, 35 e 36', () => {
    it('deve aceitar o cenário 33 com autorização válida e repassar parâmetros ao Maestro', async () => {
      const capturedCommands: Array<{ yaml: string; args: string[] }> = [];
      const mockSpawn = (_cmd: string, args: string[]) => {
        const yaml = path.basename(args[args.length - 1]);
        capturedCommands.push({ yaml, args: [...args] });
        return createMockChildProcess({ exitCode: 0 });
      };
      const mockFetch = createMockFetch('654321', false, 200);

      const originalLog = console.log;
      console.log = () => {};
      try {
        const result = await runScenario({
          target: '33',
          reuseSession: true,
          allowTestPayment: true,
          projectRoot,
          sessionId: 'test_scenario_33_authorized',
          env: {
            ...dummySuiteEnv,
            TEST_PAYMENT_CARD_REF: 'Visa*1234',
          },
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState: { status: 'UNKNOWN' },
        });

        assert.strictEqual(result.status, 'PASS');
        assert.strictEqual(result.exitCode, 0);
        assert.ok(capturedCommands.length >= 2);
        const lastCmd = capturedCommands[capturedCommands.length - 1];
        assert.strictEqual(lastCmd.yaml, '33-validate-successful-manual-card-payment.yaml');
        assert.ok(lastCmd.args.includes('ALLOW_TEST_PAYMENT=true'));
        assert.ok(lastCmd.args.includes('TEST_PAYMENT_CARD_REF=Visa*1234'));
      } finally {
        console.log = originalLog;
      }
    });

    it('deve aceitar o cenário 35 com autorização válida e repassar parâmetros ao Maestro', async () => {
      const capturedCommands: Array<{ yaml: string; args: string[] }> = [];
      const mockSpawn = (_cmd: string, args: string[]) => {
        const yaml = path.basename(args[args.length - 1]);
        capturedCommands.push({ yaml, args: [...args] });
        return createMockChildProcess({ exitCode: 0 });
      };
      const mockFetch = createMockFetch('654321', false, 200);

      const originalLog = console.log;
      console.log = () => {};
      try {
        const result = await runScenario({
          target: '35',
          reuseSession: true,
          allowTestPayment: true,
          projectRoot,
          sessionId: 'test_scenario_35_authorized',
          env: {
            ...dummySuiteEnv,
            TEST_PAYMENT_CARD_REF: 'Visa*1234',
          },
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState: { status: 'UNKNOWN' },
        });

        assert.strictEqual(result.status, 'PASS');
        assert.strictEqual(result.exitCode, 0);
        assert.ok(capturedCommands.length >= 2);
        const lastCmd = capturedCommands[capturedCommands.length - 1];
        assert.strictEqual(lastCmd.yaml, '35-validate-partial-balance-payment.yaml');
        assert.ok(lastCmd.args.includes('ALLOW_TEST_PAYMENT=true'));
        assert.ok(lastCmd.args.includes('TEST_PAYMENT_CARD_REF=Visa*1234'));
      } finally {
        console.log = originalLog;
      }
    });

    it('deve aceitar o cenário 36 adaptativo com autorização válida e repassar parâmetros ao Maestro', async () => {
      const capturedCommands: Array<{ yaml: string; args: string[] }> = [];
      const mockSpawn = (_cmd: string, args: string[]) => {
        const yaml = path.basename(args[args.length - 1]);
        capturedCommands.push({ yaml, args: [...args] });
        return createMockChildProcess({ exitCode: 0 });
      };
      const mockFetch = createMockFetch('654321', false, 200);

      const originalLog = console.log;
      console.log = () => {};
      try {
        const result = await runScenario({
          target: '36',
          reuseSession: true,
          allowTestPayment: true,
          projectRoot,
          sessionId: 'test_scenario_36_authorized',
          env: {
            ...dummySuiteEnv,
            TEST_PAYMENT_CARD_REF: 'Visa*1234',
            TEST_PAYMENT_AMOUNT_CENTS: '5002',
            TEST_PAYMENT_EXPECTED_BALANCE_MODE: 'surplus',
          },
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState: { status: 'UNKNOWN' },
        });

        assert.strictEqual(result.status, 'PASS');
        assert.strictEqual(result.exitCode, 0);
        assert.ok(capturedCommands.length >= 2);
        const lastCmd = capturedCommands[capturedCommands.length - 1];
        assert.strictEqual(lastCmd.yaml, '36-validate-adaptive-balance-payment.yaml');
        assert.ok(lastCmd.args.includes('ALLOW_TEST_PAYMENT=true'));
        assert.ok(lastCmd.args.includes('TEST_PAYMENT_CARD_REF=Visa*1234'));
        assert.ok(lastCmd.args.includes('TEST_PAYMENT_AMOUNT_CENTS=5002'));
        assert.ok(lastCmd.args.includes('TEST_PAYMENT_EXPECTED_BALANCE_MODE=surplus'));
      } finally {
        console.log = originalLog;
      }
    });

    it('deve aceitar o cenário 33 via runSuite com autorização válida', async () => {
      const mockSpawn = () => createMockChildProcess({ exitCode: 0 });
      const mockFetch = createMockFetch('654321', false, 200);

      const originalLog = console.log;
      console.log = () => {};
      try {
        const result = await runSuite({
          target: '33',
          reuseSession: true,
          allowTestPayment: true,
          projectRoot,
          sessionId: 'test_suite_33_authorized',
          env: {
            ...dummySuiteEnv,
            TEST_PAYMENT_CARD_REF: 'Visa*1234',
          },
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
        });

        assert.strictEqual(result.status, 'PASS');
        assert.strictEqual(result.exitCode, 0);
        assert.strictEqual(result.results.length, 1);
        assert.strictEqual(result.results[0].scenario.id, '33');
      } finally {
        console.log = originalLog;
      }
    });

    it('deve aceitar o cenário 35 via runSuite com autorização válida', async () => {
      const mockSpawn = () => createMockChildProcess({ exitCode: 0 });
      const mockFetch = createMockFetch('654321', false, 200);

      const originalLog = console.log;
      console.log = () => {};
      try {
        const result = await runSuite({
          target: '35',
          reuseSession: true,
          allowTestPayment: true,
          projectRoot,
          sessionId: 'test_suite_35_authorized',
          env: {
            ...dummySuiteEnv,
            TEST_PAYMENT_CARD_REF: 'Visa*1234',
          },
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
        });

        assert.strictEqual(result.status, 'PASS');
        assert.strictEqual(result.exitCode, 0);
        assert.strictEqual(result.results.length, 1);
        assert.strictEqual(result.results[0].scenario.id, '35');
      } finally {
        console.log = originalLog;
      }
    });

    it('deve aceitar o cenário 36 adaptativo via runSuite com autorização válida', async () => {
      const mockSpawn = () => createMockChildProcess({ exitCode: 0 });
      const mockFetch = createMockFetch('654321', false, 200);

      const originalLog = console.log;
      console.log = () => {};
      try {
        const result = await runSuite({
          target: '36',
          reuseSession: true,
          allowTestPayment: true,
          projectRoot,
          sessionId: 'test_suite_36_authorized',
          env: {
            ...dummySuiteEnv,
            TEST_PAYMENT_CARD_REF: 'Visa*1234',
            TEST_PAYMENT_AMOUNT_CENTS: '5002',
          },
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
        });

        assert.strictEqual(result.status, 'PASS');
        assert.strictEqual(result.exitCode, 0);
        assert.strictEqual(result.results.length, 1);
        assert.strictEqual(result.results[0].scenario.id, '36');
      } finally {
        console.log = originalLog;
      }
    });

    it('deve rejeitar o cenário 33 sem autorização explícita ou sem referência de cartão', async () => {
      // Rejeição via parseCliArgs sem --allow-test-payment
      assert.throws(
        () => parseCliArgs(['33', '--reuse-session']),
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'ALLOW_TEST_PAYMENT_REQUIRED'
      );

      // Rejeição via runScenario sem allowTestPayment
      await assert.rejects(
        async () => {
          await runScenario({
            target: '33',
            reuseSession: true,
            allowTestPayment: false,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: 'Visa*1234' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'ALLOW_TEST_PAYMENT_REQUIRED'
      );

      // Rejeição via runScenario com TEST_PAYMENT_CARD_REF ausente
      await assert.rejects(
        async () => {
          await runScenario({
            target: '33',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: '' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'MISSING_CONFIG'
      );

      // Rejeição via runScenario com TEST_PAYMENT_CARD_REF contendo dados financeiros integrais (PAN)
      await assert.rejects(
        async () => {
          await runScenario({
            target: '33',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: '4111111111111234' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'INVALID_CARD_REF'
      );

      // Rejeição via runScenario com TEST_PAYMENT_CARD_REF em formato genérico ou inválido
      await assert.rejects(
        async () => {
          await runScenario({
            target: '33',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: 'Visa*' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'INVALID_CARD_REF'
      );

      // Rejeição via runSuite sem allowTestPayment
      await assert.rejects(
        async () => {
          await runSuite({
            target: '33',
            reuseSession: true,
            allowTestPayment: false,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: 'Visa*1234' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'ALLOW_TEST_PAYMENT_REQUIRED'
      );
    });

    it('deve rejeitar o cenário 35 sem autorização explícita ou sem referência de cartão', async () => {
      // Rejeição via parseCliArgs sem --allow-test-payment
      assert.throws(
        () => parseCliArgs(['35', '--reuse-session']),
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'ALLOW_TEST_PAYMENT_REQUIRED'
      );

      // Rejeição via runScenario sem allowTestPayment
      await assert.rejects(
        async () => {
          await runScenario({
            target: '35',
            reuseSession: true,
            allowTestPayment: false,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: 'Visa*1234' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'ALLOW_TEST_PAYMENT_REQUIRED'
      );

      // Rejeição via runScenario com TEST_PAYMENT_CARD_REF ausente
      await assert.rejects(
        async () => {
          await runScenario({
            target: '35',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: '' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'MISSING_CONFIG'
      );

      // Rejeição via runScenario com TEST_PAYMENT_CARD_REF contendo dados financeiros integrais (PAN)
      await assert.rejects(
        async () => {
          await runScenario({
            target: '35',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: '4111111111111234' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'INVALID_CARD_REF'
      );

      // Rejeição via runScenario com TEST_PAYMENT_CARD_REF em formato genérico ou inválido
      await assert.rejects(
        async () => {
          await runScenario({
            target: '35',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: 'Visa*' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'INVALID_CARD_REF'
      );

      // Rejeição via runSuite sem allowTestPayment
      await assert.rejects(
        async () => {
          await runSuite({
            target: '35',
            reuseSession: true,
            allowTestPayment: false,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: 'Visa*1234' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'ALLOW_TEST_PAYMENT_REQUIRED'
      );
    });

    it('deve rejeitar o cenário 36 sem autorização explícita ou sem referência de cartão', async () => {
      // Rejeição via parseCliArgs sem --allow-test-payment
      assert.throws(
        () => parseCliArgs(['36', '--reuse-session']),
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'ALLOW_TEST_PAYMENT_REQUIRED'
      );

      // Rejeição via runScenario sem allowTestPayment
      await assert.rejects(
        async () => {
          await runScenario({
            target: '36',
            reuseSession: true,
            allowTestPayment: false,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: 'Visa*1234' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'ALLOW_TEST_PAYMENT_REQUIRED'
      );

      // Rejeição via runScenario com TEST_PAYMENT_CARD_REF ausente
      await assert.rejects(
        async () => {
          await runScenario({
            target: '36',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: '' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'MISSING_CONFIG'
      );

      // Rejeição via runScenario com TEST_PAYMENT_CARD_REF contendo dados financeiros integrais (PAN)
      await assert.rejects(
        async () => {
          await runScenario({
            target: '36',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: '4111111111111234', TEST_PAYMENT_AMOUNT_CENTS: '5002' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'INVALID_CARD_REF'
      );

      // Rejeição via runScenario com TEST_PAYMENT_CARD_REF em formato genérico ou inválido
      await assert.rejects(
        async () => {
          await runScenario({
            target: '36',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: 'Visa*', TEST_PAYMENT_AMOUNT_CENTS: '5002' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'INVALID_CARD_REF'
      );

      // Rejeição via runSuite sem allowTestPayment
      await assert.rejects(
        async () => {
          await runSuite({
            target: '36',
            reuseSession: true,
            allowTestPayment: false,
            projectRoot,
            env: { ...dummySuiteEnv, TEST_PAYMENT_CARD_REF: 'Visa*1234', TEST_PAYMENT_AMOUNT_CENTS: '5002' },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'ALLOW_TEST_PAYMENT_REQUIRED'
      );
    });

    it('deve rejeitar o cenário 36 adaptativo com TEST_PAYMENT_AMOUNT_CENTS ausente, fora dos limites ou inválido', async () => {
      // Rejeição com TEST_PAYMENT_AMOUNT_CENTS ausente
      await assert.rejects(
        async () => {
          await runScenario({
            target: '36',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: {
              ...dummySuiteEnv,
              TEST_PAYMENT_CARD_REF: 'Visa*1234',
              TEST_PAYMENT_AMOUNT_CENTS: '',
            },
          });
        },
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'MISSING_CONFIG'
      );

      // Rejeição com TEST_PAYMENT_AMOUNT_CENTS abaixo do piso de R$ 0,50 (49 centavos)
      await assert.rejects(
        async () => {
          await runScenario({
            target: '36',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: {
              ...dummySuiteEnv,
              TEST_PAYMENT_CARD_REF: 'Visa*1234',
              TEST_PAYMENT_AMOUNT_CENTS: '49',
            },
          });
        },
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INVALID_PAYMENT_AMOUNT'
      );

      // Rejeição com TEST_PAYMENT_AMOUNT_CENTS acima do teto de R$ 3.000,00 (300001 centavos)
      await assert.rejects(
        async () => {
          await runScenario({
            target: '36',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: {
              ...dummySuiteEnv,
              TEST_PAYMENT_CARD_REF: 'Visa*1234',
              TEST_PAYMENT_AMOUNT_CENTS: '300001',
            },
          });
        },
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INVALID_PAYMENT_AMOUNT'
      );

      // Rejeição com TEST_PAYMENT_AMOUNT_CENTS não numérico
      await assert.rejects(
        async () => {
          await runScenario({
            target: '36',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: {
              ...dummySuiteEnv,
              TEST_PAYMENT_CARD_REF: 'Visa*1234',
              TEST_PAYMENT_AMOUNT_CENTS: 'cinquenta',
            },
          });
        },
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INVALID_PAYMENT_AMOUNT'
      );

      // Rejeição com TEST_PAYMENT_EXPECTED_BALANCE_MODE inválido
      await assert.rejects(
        async () => {
          await runScenario({
            target: '36',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: {
              ...dummySuiteEnv,
              TEST_PAYMENT_CARD_REF: 'Visa*1234',
              TEST_PAYMENT_AMOUNT_CENTS: '5002',
              TEST_PAYMENT_EXPECTED_BALANCE_MODE: 'invalido',
            },
          });
        },
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INVALID_CONFIG'
      );
    });

    it('deve rejeitar a autorização transacional em combinações inválidas', async () => {
      // Rejeição sem --reuse-session (33, 35 e 36)
      assert.throws(
        () => parseCliArgs(['33', '--allow-test-payment']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );
      assert.throws(
        () => parseCliArgs(['35', '--allow-test-payment']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );
      assert.throws(
        () => parseCliArgs(['36', '--allow-test-payment']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );

      // Rejeição com --clear-state (33, 35 e 36)
      assert.throws(
        () => parseCliArgs(['33', '--reuse-session', '--allow-test-payment', '--clear-state']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );
      assert.throws(
        () => parseCliArgs(['35', '--reuse-session', '--allow-test-payment', '--clear-state']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );
      assert.throws(
        () => parseCliArgs(['36', '--reuse-session', '--allow-test-payment', '--clear-state']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );

      // Rejeição com --resume (33, 35 e 36)
      assert.throws(
        () => parseCliArgs(['33', '--reuse-session', '--allow-test-payment', '--resume']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );
      assert.throws(
        () => parseCliArgs(['35', '--reuse-session', '--allow-test-payment', '--resume']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );
      assert.throws(
        () => parseCliArgs(['36', '--reuse-session', '--allow-test-payment', '--resume']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );

      // Rejeição com --ids (33, 35 e 36)
      assert.throws(
        () => parseCliArgs(['--ids', '33', '--reuse-session', '--allow-test-payment']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );
      assert.throws(
        () => parseCliArgs(['--ids', '35', '--reuse-session', '--allow-test-payment']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );
      assert.throws(
        () => parseCliArgs(['--ids', '36', '--reuse-session', '--allow-test-payment']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );

      // Rejeição com --tag
      assert.throws(
        () => parseCliArgs(['--tag', 'payment', '--reuse-session', '--allow-test-payment']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );

      // Rejeição com all
      assert.throws(
        () => parseCliArgs(['all', '--reuse-session', '--allow-test-payment']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );

      // Rejeição com outro cenário (ex: 22)
      assert.throws(
        () => parseCliArgs(['22', '--reuse-session', '--allow-test-payment']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );

      // Rejeição em runScenario quando allowTestPayment é passado para cenário convencional
      await assert.rejects(
        async () => {
          await runScenario({
            target: '22',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: dummySuiteEnv,
          });
        },
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );
    });

    it('deve excluir explicitamente os cenários 33, 35 e 36 das seleções convencionais (all e --tag)', () => {
      const originalLog = console.log;
      console.log = () => {};
      try {
        // Seleção por all
        const allSelection = resolveScenarioSelection({ target: 'all', projectRoot });
        assert.strictEqual(
          allSelection.scenarios.some((s) => s.id === '33'),
          false,
          'Cenário 33 NÃO deve estar presente na seleção all'
        );
        assert.strictEqual(
          allSelection.scenarios.some((s) => s.id === '35'),
          false,
          'Cenário 35 NÃO deve estar presente na seleção all'
        );
        assert.strictEqual(
          allSelection.scenarios.some((s) => s.id === '36'),
          false,
          'Cenário 36 NÃO deve estar presente na seleção all'
        );

        // Seleção por tag 'payment'
        const tagPaymentSelection = resolveScenarioSelection({ tag: 'payment', projectRoot });
        assert.strictEqual(
          tagPaymentSelection.scenarios.some((s) => s.id === '33'),
          false,
          'Cenário 33 NÃO deve estar presente na seleção por tag payment'
        );
        assert.strictEqual(
          tagPaymentSelection.scenarios.some((s) => s.id === '35'),
          false,
          'Cenário 35 NÃO deve estar presente na seleção por tag payment'
        );
        assert.strictEqual(
          tagPaymentSelection.scenarios.some((s) => s.id === '36'),
          false,
          'Cenário 36 NÃO deve estar presente na seleção por tag payment'
        );

        // Seleção por tag 'manual-payment'
        const tagManualSelection = resolveScenarioSelection({ tag: 'manual-payment', projectRoot });
        assert.strictEqual(
          tagManualSelection.scenarios.some((s) => s.id === '33'),
          false,
          'Cenário 33 NÃO deve estar presente na seleção por tag manual-payment'
        );
        assert.strictEqual(
          tagManualSelection.scenarios.some((s) => s.id === '35'),
          false,
          'Cenário 35 NÃO deve estar presente na seleção por tag manual-payment'
        );
        assert.strictEqual(
          tagManualSelection.scenarios.some((s) => s.id === '36'),
          false,
          'Cenário 36 NÃO deve estar presente na seleção por tag manual-payment'
        );

        // Seleção direta por selectScenariosByTag
        const tagDirect = selectScenariosByTag('payment', projectRoot);
        assert.strictEqual(
          tagDirect.some((s) => s.id === '33'),
          false,
          'Cenário 33 NÃO deve ser retornado por selectScenariosByTag'
        );
        assert.strictEqual(
          tagDirect.some((s) => s.id === '35'),
          false,
          'Cenário 35 NÃO deve ser retornado por selectScenariosByTag'
        );
        assert.strictEqual(
          tagDirect.some((s) => s.id === '36'),
          false,
          'Cenário 36 NÃO deve ser retornado por selectScenariosByTag'
        );
      } finally {
        console.log = originalLog;
      }
    });

    it('deve rejeitar listas --ids que incluam o cenário 33, 35 ou 36', () => {
      // Apenas 33, 35 ou 36
      assert.throws(
        () => selectScenariosByIds('33', projectRoot),
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'TRANSACTIONAL_SCENARIO_NOT_ALLOWED'
      );
      assert.throws(
        () => selectScenariosByIds('35', projectRoot),
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'TRANSACTIONAL_SCENARIO_NOT_ALLOWED'
      );
      assert.throws(
        () => selectScenariosByIds('36', projectRoot),
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'TRANSACTIONAL_SCENARIO_NOT_ALLOWED'
      );

      // No meio ou final da lista
      assert.throws(
        () => selectScenariosByIds('22, 33', projectRoot),
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'TRANSACTIONAL_SCENARIO_NOT_ALLOWED'
      );
      assert.throws(
        () => selectScenariosByIds('33, 24', projectRoot),
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'TRANSACTIONAL_SCENARIO_NOT_ALLOWED'
      );
      assert.throws(
        () => selectScenariosByIds('22, 35', projectRoot),
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'TRANSACTIONAL_SCENARIO_NOT_ALLOWED'
      );
      assert.throws(
        () => selectScenariosByIds('35, 24', projectRoot),
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'TRANSACTIONAL_SCENARIO_NOT_ALLOWED'
      );
      assert.throws(
        () => selectScenariosByIds('22, 36', projectRoot),
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'TRANSACTIONAL_SCENARIO_NOT_ALLOWED'
      );
      assert.throws(
        () => selectScenariosByIds('36, 24', projectRoot),
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'TRANSACTIONAL_SCENARIO_NOT_ALLOWED'
      );
    });

    it('deve preservar os contratos e comportamentos dos cenários anteriores', () => {
      const maxDiscovered = getAllScenarios(projectRoot).length;
      // Normalização de alvos anteriores
      assert.strictEqual(validateScenarioTarget('22', maxDiscovered), '22');
      assert.strictEqual(validateScenarioTarget('01', maxDiscovered), '01');

      // Seleção por IDs anteriores preservada
      const idsSelection = selectScenariosByIds('22, 24, 29', projectRoot);
      assert.deepStrictEqual(
        idsSelection.map((s) => s.id),
        ['22', '24', '29']
      );

      // Elegibilidade de retomada mantida para cenários cadastrados e negada para os transacionais 33, 35 e 36
      assert.strictEqual(isScenarioEligibleForResume('22'), true);
      assert.strictEqual(isScenarioEligibleForResume('33'), false);
      assert.strictEqual(getResumeContract('33'), undefined);
      assert.strictEqual(isScenarioEligibleForResume('35'), false);
      assert.strictEqual(getResumeContract('35'), undefined);
      assert.strictEqual(isScenarioEligibleForResume('36'), false);
      assert.strictEqual(getResumeContract('36'), undefined);
    });

    it('não deve realizar reexecução automática após resultado transacional inconclusivo no cenário 33', async () => {
      const capturedCommands: Array<{ yaml: string; args: string[] }> = [];
      const mockSpawn = (_cmd: string, args: string[]) => {
        const yaml = path.basename(args[args.length - 1]);
        capturedCommands.push({ yaml, args: [...args] });
        // Home passa, mas cenário 33 falha (exit code 1)
        if (yaml === '33-validate-successful-manual-card-payment.yaml') {
          return createMockChildProcess({ exitCode: 1 });
        }
        return createMockChildProcess({ exitCode: 0 });
      };
      const mockFetch = createMockFetch('654321', false, 200);

      const originalLog = console.log;
      const originalWarn = console.warn;
      let warnCalled = false;
      console.log = () => {};
      console.warn = (msg?: any) => {
        if (typeof msg === 'string' && msg.includes('Resultado transacional inconclusivo')) {
          warnCalled = true;
        }
      };

      try {
        const result = await runScenario({
          target: '33',
          reuseSession: true,
          allowTestPayment: true,
          projectRoot,
          sessionId: 'test_scenario_33_failure_no_retry',
          env: {
            ...dummySuiteEnv,
            TEST_PAYMENT_CARD_REF: 'Visa*1234',
          },
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState: { status: 'UNKNOWN' },
        });

        assert.strictEqual(result.status, 'FAIL');
        assert.strictEqual(result.exitCode, 1);
        assert.strictEqual(warnCalled, true, 'Deve emitir aviso de resultado transacional inconclusivo');

        // Confirma que o cenário 33 foi executado exatamente UMA vez (sem repetição automática)
        const executionsOf33 = capturedCommands.filter(
          (c) => c.yaml === '33-validate-successful-manual-card-payment.yaml'
        );
        assert.strictEqual(
          executionsOf33.length,
          1,
          'Cenário 33 não deve ser reexecutado automaticamente após falha'
        );
      } finally {
        console.log = originalLog;
        console.warn = originalWarn;
      }
    });

    it('não deve realizar reexecução automática após resultado transacional inconclusivo no cenário 35', async () => {
      const capturedCommands: Array<{ yaml: string; args: string[] }> = [];
      const mockSpawn = (_cmd: string, args: string[]) => {
        const yaml = path.basename(args[args.length - 1]);
        capturedCommands.push({ yaml, args: [...args] });
        // Home passa, mas cenário 35 falha (exit code 1)
        if (yaml === '35-validate-partial-balance-payment.yaml') {
          return createMockChildProcess({ exitCode: 1 });
        }
        return createMockChildProcess({ exitCode: 0 });
      };
      const mockFetch = createMockFetch('654321', false, 200);

      const originalLog = console.log;
      const originalWarn = console.warn;
      let warnCalled = false;
      console.log = () => {};
      console.warn = (msg?: any) => {
        if (typeof msg === 'string' && msg.includes('Resultado transacional inconclusivo')) {
          warnCalled = true;
        }
      };

      try {
        const result = await runScenario({
          target: '35',
          reuseSession: true,
          allowTestPayment: true,
          projectRoot,
          sessionId: 'test_scenario_35_failure_no_retry',
          env: {
            ...dummySuiteEnv,
            TEST_PAYMENT_CARD_REF: 'Visa*1234',
          },
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState: { status: 'UNKNOWN' },
        });

        assert.strictEqual(result.status, 'FAIL');
        assert.strictEqual(result.exitCode, 1);
        assert.strictEqual(warnCalled, true, 'Deve emitir aviso de resultado transacional inconclusivo');

        // Confirma que o cenário 35 foi executado exatamente UMA vez (sem repetição automática)
        const executionsOf35 = capturedCommands.filter(
          (c) => c.yaml === '35-validate-partial-balance-payment.yaml'
        );
        assert.strictEqual(
          executionsOf35.length,
          1,
          'Cenário 35 não deve ser reexecutado automaticamente após falha'
        );
      } finally {
        console.log = originalLog;
        console.warn = originalWarn;
      }
    });

    it('não deve realizar reexecução automática após resultado transacional inconclusivo no cenário 36 adaptativo', async () => {
      const capturedCommands: Array<{ yaml: string; args: string[] }> = [];
      const mockSpawn = (_cmd: string, args: string[]) => {
        const yaml = path.basename(args[args.length - 1]);
        capturedCommands.push({ yaml, args: [...args] });
        // Home passa, mas cenário 36 falha (exit code 1)
        if (yaml === '36-validate-adaptive-balance-payment.yaml') {
          return createMockChildProcess({ exitCode: 1 });
        }
        return createMockChildProcess({ exitCode: 0 });
      };
      const mockFetch = createMockFetch('654321', false, 200);

      const originalLog = console.log;
      const originalWarn = console.warn;
      let warnCalled = false;
      console.log = () => {};
      console.warn = (msg?: any) => {
        if (typeof msg === 'string' && msg.includes('Resultado transacional inconclusivo')) {
          warnCalled = true;
        }
      };

      try {
        const result = await runScenario({
          target: '36',
          reuseSession: true,
          allowTestPayment: true,
          projectRoot,
          sessionId: 'test_scenario_36_failure_no_retry',
          env: {
            ...dummySuiteEnv,
            TEST_PAYMENT_CARD_REF: 'Visa*1234',
            TEST_PAYMENT_AMOUNT_CENTS: '5002',
          },
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState: { status: 'UNKNOWN' },
        });

        assert.strictEqual(result.status, 'FAIL');
        assert.strictEqual(result.exitCode, 1);
        assert.strictEqual(warnCalled, true, 'Deve emitir aviso de resultado transacional inconclusivo');

        // Confirma que o cenário 36 foi executado exatamente UMA vez (sem repetição automática)
        const executionsOf36 = capturedCommands.filter(
          (c) => c.yaml === '36-validate-adaptive-balance-payment.yaml'
        );
        assert.strictEqual(
          executionsOf36.length,
          1,
          'Cenário 36 não deve ser reexecutado automaticamente após falha'
        );
      } finally {
        console.log = originalLog;
        console.warn = originalWarn;
      }
    });
  });

  describe('Cenário 36 Adaptativo — Funções Monetárias, Formato e Classificação', () => {
    // Carrega isoladamente o Page Object payment.js em sandbox seguro
    const paymentJsPath = path.resolve(projectRoot, 'pages', 'payment.js');
    const paymentJsCode = fs.readFileSync(paymentJsPath, 'utf-8');
    const sandbox: { output: { payment?: any } } = { output: {} };
    vm.runInNewContext(paymentJsCode, sandbox);
    const payment = sandbox.output.payment;

    it('deve validar e extrair centavos inteiros do formato estrito "Total disponível: R$ XX,XX"', () => {
      // Formato válido com saldo positivo
      assert.strictEqual(payment.validateAvailableBalanceDescription('Total disponível: R$ 231,34'), true);
      assert.strictEqual(payment.parsePremmiaAvailableBalanceToCents('Total disponível: R$ 231,34'), 23134);

      // Formato válido com saldo zerado (diferenciando de null/erro)
      assert.strictEqual(payment.validateAvailableBalanceDescription('Total disponível: R$ 0,00'), true);
      assert.strictEqual(payment.parsePremmiaAvailableBalanceToCents('Total disponível: R$ 0,00'), 0);

      // Formato válido sem acento e com separador de milhar
      assert.strictEqual(payment.validateAvailableBalanceDescription('Total disponivel: R$ 1.250,50'), true);
      assert.strictEqual(payment.parsePremmiaAvailableBalanceToCents('Total disponivel: R$ 1.250,50'), 125050);

      // Formatos inválidos devem retornar false e null (não interpretar como zero)
      assert.strictEqual(payment.validateAvailableBalanceDescription(''), false);
      assert.strictEqual(payment.parsePremmiaAvailableBalanceToCents(''), null);
      assert.strictEqual(payment.validateAvailableBalanceDescription('Saldo disponível: R$ 10,00'), false);
      assert.strictEqual(payment.parsePremmiaAvailableBalanceToCents('Saldo disponível: R$ 10,00'), null);
      assert.strictEqual(payment.validateAvailableBalanceDescription('R$ 50,00'), false);
      assert.strictEqual(payment.parsePremmiaAvailableBalanceToCents('R$ 50,00'), null);
      assert.strictEqual(payment.validateAvailableBalanceDescription(null), false);
      assert.strictEqual(payment.parsePremmiaAvailableBalanceToCents(null), null);
    });

    it('deve validar limites monetários da compra (piso operacional R$ 0,50 e teto pré-Pix R$ 3.000,00)', () => {
      // Valores válidos
      assert.strictEqual(payment.validatePaymentAmountCents(50), true); // Piso R$ 0,50
      assert.strictEqual(payment.validatePaymentAmountCents(5002), true); // R$ 50,02
      assert.strictEqual(payment.validatePaymentAmountCents(300000), true); // Teto R$ 3.000,00

      // Valores inválidos / fora dos limites
      assert.strictEqual(payment.validatePaymentAmountCents(49), false); // Abaixo do piso
      assert.strictEqual(payment.validatePaymentAmountCents(0), false); // Zerado
      assert.strictEqual(payment.validatePaymentAmountCents(-50), false); // Negativo
      assert.strictEqual(payment.validatePaymentAmountCents(300001), false); // Acima do teto (Pix exclusivo)
      assert.strictEqual(payment.validatePaymentAmountCents(50.5), false); // Não inteiro
      assert.strictEqual(payment.validatePaymentAmountCents('5002' as any), false); // Não numérico
      assert.strictEqual(payment.validatePaymentAmountCents(null as any), false);
    });

    it('deve classificar determinística e mutuamente exclusiva as quatro condições de saldo', () => {
      // 1. Condição 'zero': saldo zero
      assert.strictEqual(payment.classifyAdaptiveBalanceCondition(0, 5002), 'zero');

      // 2. Condição 'partial': saldo inferior à compra
      assert.strictEqual(payment.classifyAdaptiveBalanceCondition(2000, 5002), 'partial');

      // 3. Condição 'exact': saldo igual à compra
      assert.strictEqual(payment.classifyAdaptiveBalanceCondition(5002, 5002), 'exact');

      // 4. Condição 'surplus': saldo superior à compra
      assert.strictEqual(payment.classifyAdaptiveBalanceCondition(23134, 5002), 'surplus');

      // Entradas inválidas retornam null
      assert.strictEqual(payment.classifyAdaptiveBalanceCondition(-1, 5002), null);
      assert.strictEqual(payment.classifyAdaptiveBalanceCondition(5002, 0), null);
      assert.strictEqual(payment.classifyAdaptiveBalanceCondition('zero' as any, 5002), null);
    });

    it('deve calcular determinística e estritamente os valores monetários em centavos para as quatro condições', () => {
      // 1. 'zero': compra 100% no cartão, saldo remanescente 0
      const zeroCalc = payment.calculateAdaptiveAmounts(0, 5002);
      assert.strictEqual(zeroCalc.condition, 'zero');
      assert.strictEqual(zeroCalc.balanceCents, 0);
      assert.strictEqual(zeroCalc.purchaseCents, 5002);
      assert.strictEqual(zeroCalc.usedBalanceCents, 0);
      assert.strictEqual(zeroCalc.complementaryCents, 5002);
      assert.strictEqual(zeroCalc.remainingBalanceCents, 0);

      // 2. 'partial': abate saldo, paga diferença no cartão, remanescente 0
      const partialCalc = payment.calculateAdaptiveAmounts(2000, 5002);
      assert.strictEqual(partialCalc.condition, 'partial');
      assert.strictEqual(partialCalc.balanceCents, 2000);
      assert.strictEqual(partialCalc.purchaseCents, 5002);
      assert.strictEqual(partialCalc.usedBalanceCents, 2000);
      assert.strictEqual(partialCalc.complementaryCents, 3002);
      assert.strictEqual(partialCalc.remainingBalanceCents, 0);

      // 3. 'exact': compra 100% no saldo, complementar 0, remanescente 0
      const exactCalc = payment.calculateAdaptiveAmounts(18132, 18132);
      assert.strictEqual(exactCalc.condition, 'exact');
      assert.strictEqual(exactCalc.balanceCents, 18132);
      assert.strictEqual(exactCalc.purchaseCents, 18132);
      assert.strictEqual(exactCalc.usedBalanceCents, 18132);
      assert.strictEqual(exactCalc.complementaryCents, 0);
      assert.strictEqual(exactCalc.remainingBalanceCents, 0);

      // 4. 'surplus': compra 100% no saldo, complementar 0, remanescente = saldo - compra
      const surplusCalc = payment.calculateAdaptiveAmounts(23134, 5002);
      assert.strictEqual(surplusCalc.condition, 'surplus');
      assert.strictEqual(surplusCalc.balanceCents, 23134);
      assert.strictEqual(surplusCalc.purchaseCents, 5002);
      assert.strictEqual(surplusCalc.usedBalanceCents, 5002);
      assert.strictEqual(surplusCalc.complementaryCents, 0);
      assert.strictEqual(surplusCalc.remainingBalanceCents, 18132);
    });

    it('deve gerar regex com prefixo estrito "Total disponível:" via formatCentsToDescriptionPattern', () => {
      const zeroPattern = new RegExp(payment.formatCentsToDescriptionPattern(0).replace(/^\(\?i\)/, ''), 'i');
      assert.ok(zeroPattern.test('Total disponível: R$ 0,00'));
      assert.ok(zeroPattern.test('Total disponivel: R$ 0,00'));
      assert.ok(!zeroPattern.test('Saldo disponível: R$ 0,00'));

      const surplusPattern = new RegExp(payment.formatCentsToDescriptionPattern(18132).replace(/^\(\?i\)/, ''), 'i');
      assert.ok(surplusPattern.test('Total disponível: R$ 181,32'));
      assert.ok(surplusPattern.test('Total disponivel: R$ 181,32'));
      assert.ok(!surplusPattern.test('Total disponível: R$ 231,34'));
    });
  });

  describe('Marco — Proteção Transacional do Cenário 53 (Resgate Smiles com pontos e cartão)', () => {
    // Carrega isoladamente o Page Object exchange.js em sandbox seguro
    const exchangeJsPath = path.resolve(projectRoot, 'pages', 'exchange.js');
    const exchangeJsCode = fs.readFileSync(exchangeJsPath, 'utf-8');
    const sandbox: { output: { exchange?: any } } = { output: {} };
    vm.runInNewContext(exchangeJsCode, sandbox);
    const exchange = sandbox.output.exchange;

    it('deve reconhecer o cenário 53 como transacional em isTransactionalScenario', () => {
      assert.strictEqual(isTransactionalScenario('53'), true);
      assert.strictEqual(isTransactionalScenario('053'), true);
      assert.strictEqual(isTransactionalScenario('33'), true);
      assert.strictEqual(isTransactionalScenario('35'), true);
      assert.strictEqual(isTransactionalScenario('36'), true);
      assert.strictEqual(isTransactionalScenario('52'), false);
      assert.strictEqual(isTransactionalScenario('22'), false);
      assert.strictEqual(isTransactionalScenario('01'), false);
    });

    it('deve aceitar o cenário 53 com autorização válida e repassar parâmetros ao Maestro', async () => {
      const capturedCommands: Array<{ yaml: string; args: string[] }> = [];
      const mockSpawn = (_cmd: string, args: string[]) => {
        const yaml = path.basename(args[args.length - 1]);
        capturedCommands.push({ yaml, args: [...args] });
        return createMockChildProcess({ exitCode: 0 });
      };
      const mockFetch = createMockFetch('654321', false, 200);

      const originalLog = console.log;
      console.log = () => {};
      try {
        const result = await runScenario({
          target: '53',
          reuseSession: true,
          allowTestPayment: true,
          projectRoot,
          sessionId: 'test_scenario_53_authorized',
          env: {
            ...dummySuiteEnv,
            TEST_PAYMENT_CARD_REF: 'Visa*1234',
          },
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState: { status: 'UNKNOWN' },
        });

        assert.strictEqual(result.status, 'PASS');
        assert.strictEqual(result.exitCode, 0);
        assert.ok(capturedCommands.length >= 2);
        const lastCmd = capturedCommands[capturedCommands.length - 1];
        assert.strictEqual(lastCmd.yaml, '53-validate-mixed-redemption-with-points-and-card.yaml');
        assert.ok(lastCmd.args.includes('ALLOW_TEST_PAYMENT=true'));
        assert.ok(lastCmd.args.includes('TEST_PAYMENT_CARD_REF=Visa*1234'));
      } finally {
        console.log = originalLog;
      }
    });

    it('deve aceitar o cenário 53 via runSuite com autorização válida', async () => {
      const mockSpawn = () => createMockChildProcess({ exitCode: 0 });
      const mockFetch = createMockFetch('654321', false, 200);

      const originalLog = console.log;
      console.log = () => {};
      try {
        const result = await runSuite({
          target: '53',
          reuseSession: true,
          allowTestPayment: true,
          projectRoot,
          sessionId: 'test_suite_53_authorized',
          env: {
            ...dummySuiteEnv,
            TEST_PAYMENT_CARD_REF: 'Visa*1234',
          },
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
        });

        assert.strictEqual(result.status, 'PASS');
        assert.strictEqual(result.exitCode, 0);
        assert.strictEqual(result.results.length, 1);
        assert.strictEqual(result.results[0].scenario.id, '53');
      } finally {
        console.log = originalLog;
      }
    });

    it('deve rejeitar o cenário 53 sem autorização explícita (--allow-test-payment)', async () => {
      assert.throws(
        () => parseCliArgs(['53', '--reuse-session']),
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'ALLOW_TEST_PAYMENT_REQUIRED'
      );

      await assert.rejects(
        async () => {
          await runScenario({
            target: '53',
            reuseSession: true,
            projectRoot,
            env: {
              ...dummySuiteEnv,
              TEST_PAYMENT_CARD_REF: 'Visa*1234',
            },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'ALLOW_TEST_PAYMENT_REQUIRED'
      );

      await assert.rejects(
        async () => {
          await runSuite({
            target: '53',
            reuseSession: true,
            projectRoot,
            env: {
              ...dummySuiteEnv,
              TEST_PAYMENT_CARD_REF: 'Visa*1234',
            },
          });
        },
        (err: any) =>
          err instanceof ScenarioSelectionError && err.code === 'ALLOW_TEST_PAYMENT_REQUIRED'
      );
    });

    it('deve rejeitar o cenário 53 sem --reuse-session', () => {
      assert.throws(
        () => parseCliArgs(['53', '--allow-test-payment']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );
    });

    it('deve rejeitar o cenário 53 com combinações incompatíveis (--clear-state, --resume, --ids)', () => {
      assert.throws(
        () => parseCliArgs(['53', '--reuse-session', '--allow-test-payment', '--clear-state']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );
      assert.throws(
        () => parseCliArgs(['53', '--reuse-session', '--allow-test-payment', '--resume']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );
      assert.throws(
        () => parseCliArgs(['--ids', '53', '--reuse-session', '--allow-test-payment']),
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INCOMPATIBLE_OPTIONS'
      );
    });

    it('deve excluir explicitamente o cenário 53 das seleções convencionais (all e --tag)', () => {
      const originalLog = console.log;
      console.log = () => {};
      try {
        const allSelection = resolveScenarioSelection({ target: 'all', projectRoot });
        assert.strictEqual(
          allSelection.scenarios.some((s) => s.id === '53'),
          false,
          'Cenário 53 NÃO deve estar presente na seleção all'
        );

        const tagExchangeSelection = resolveScenarioSelection({ tag: 'exchange', projectRoot });
        assert.strictEqual(
          tagExchangeSelection.scenarios.some((s) => s.id === '53'),
          false,
          'Cenário 53 NÃO deve estar presente na seleção por tag exchange'
        );

        const tagPaymentSelection = resolveScenarioSelection({ tag: 'payment', projectRoot });
        assert.strictEqual(
          tagPaymentSelection.scenarios.some((s) => s.id === '53'),
          false,
          'Cenário 53 NÃO deve estar presente na seleção por tag payment'
        );
      } finally {
        console.log = originalLog;
      }
    });

    it('deve rejeitar listas --ids que incluam o cenário 53', () => {
      assert.throws(
        () => selectScenariosByIds('53', projectRoot),
        (err: any) =>
          err instanceof ScenarioSelectionError &&
          err.code === 'TRANSACTIONAL_SCENARIO_NOT_ALLOWED'
      );

      assert.throws(
        () => selectScenariosByIds('37,53', projectRoot),
        (err: any) =>
          err instanceof ScenarioSelectionError &&
          err.code === 'TRANSACTIONAL_SCENARIO_NOT_ALLOWED'
      );
    });

    it('deve rejeitar o cenário 53 com TEST_PAYMENT_CARD_REF ausente ou inválido', async () => {
      await assert.rejects(
        async () => {
          await runScenario({
            target: '53',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: {
              ...dummySuiteEnv,
              TEST_PAYMENT_CARD_REF: '',
            },
          });
        },
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'MISSING_CONFIG'
      );

      await assert.rejects(
        async () => {
          await runScenario({
            target: '53',
            reuseSession: true,
            allowTestPayment: true,
            projectRoot,
            env: {
              ...dummySuiteEnv,
              TEST_PAYMENT_CARD_REF: '4111111111111111',
            },
          });
        },
        (err: any) => err instanceof ScenarioSelectionError && err.code === 'INVALID_CARD_REF'
      );
    });

    it('não deve realizar reexecução automática após resultado transacional inconclusivo no cenário 53', async () => {
      const capturedCommands: Array<{ yaml: string; args: string[] }> = [];
      const mockSpawn = (_cmd: string, args: string[]) => {
        const yaml = path.basename(args[args.length - 1]);
        capturedCommands.push({ yaml, args: [...args] });
        if (yaml === '53-validate-mixed-redemption-with-points-and-card.yaml') {
          return createMockChildProcess({ exitCode: 1 });
        }
        return createMockChildProcess({ exitCode: 0 });
      };
      const mockFetch = createMockFetch('654321', false, 200);

      const originalLog = console.log;
      const originalWarn = console.warn;
      let warnCalled = false;
      console.log = () => {};
      console.warn = (msg?: any) => {
        if (typeof msg === 'string' && msg.includes('Resultado transacional inconclusivo')) {
          warnCalled = true;
        }
      };

      try {
        const result = await runScenario({
          target: '53',
          reuseSession: true,
          allowTestPayment: true,
          projectRoot,
          sessionId: 'test_scenario_53_failure_no_retry',
          env: {
            ...dummySuiteEnv,
            TEST_PAYMENT_CARD_REF: 'Visa*1234',
          },
          spawnFn: mockSpawn as any,
          fetchFn: mockFetch as any,
          sessionState: { status: 'UNKNOWN' },
        });

        assert.strictEqual(result.status, 'FAIL');
        assert.strictEqual(result.exitCode, 1);
        assert.strictEqual(warnCalled, true, 'Deve emitir aviso de resultado transacional inconclusivo');

        const executionsOf53 = capturedCommands.filter(
          (c) => c.yaml === '53-validate-mixed-redemption-with-points-and-card.yaml'
        );
        assert.strictEqual(
          executionsOf53.length,
          1,
          'Cenário 53 não deve ser reexecutado automaticamente após falha'
        );
      } finally {
        console.log = originalLog;
        console.warn = originalWarn;
      }
    });

    it('deve validar funções de extração e teto operacional em pages/exchange.js', () => {
      // Extração de pontos e reais combinados
      const parsed = exchange.parsePointsAndCents('800 pts + R$ 10,00');
      assert.strictEqual(parsed.points, 800);
      assert.strictEqual(parsed.cents, 1000);

      assert.strictEqual(exchange.extractPointsOnly('800 pts + R$ 10,00'), 800);
      assert.strictEqual(exchange.extractCentsOnly('800 pts + R$ 10,00'), 1000);

      // Não misturar com os números do título (10.000 milhas, 40%)
      const parsedFromTitle = exchange.parsePointsAndCents('10.000 milhas smiles + 40% de bonus exclusivo, 800 pts + R$ 10,00');
      assert.strictEqual(parsedFromTitle.points, 800);
      assert.strictEqual(parsedFromTitle.cents, 1000);

      // Identificação da oferta Smiles
      assert.strictEqual(exchange.isSmilesOffer('10.000 milhas smiles + 40% de bonus exclusivo'), true);
      assert.strictEqual(exchange.isSmilesOffer('10.000 milhas LATAM Pass'), false);

      // Teto operacional autorizado (R$ 10,00 = 1000 centavos)
      assert.strictEqual(exchange.validateOperationalMaxCents(1000), true);
      assert.strictEqual(exchange.validateOperationalMaxCents(500), true);
      assert.strictEqual(exchange.validateOperationalMaxCents(1001), false);
      assert.strictEqual(exchange.validateOperationalMaxCents(0), false);
      assert.strictEqual(exchange.validateOperationalMaxCents(-10), false);
    });
  });
});
