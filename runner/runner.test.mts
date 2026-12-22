/**
 * runner/runner.test.mts
 * Testes unitários para o runner TypeScript do Maestro.
 * Execução: node --test runner/runner.test.mts
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';

import {
  validateScenarioTarget,
  findScenarioFile,
  getAllScenarios,
  selectScenariosByTag,
  resolveScenarioSelection,
  parseCliArgs,
  getKnownTags,
  extractTagsFromYaml,
  ScenarioSelectionError,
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
  runScenario,
  runSuite,
  isFatalError,
  getSafeDiagnosticCode,
} from './runner.mts';
import { validateExecutionSummary } from '../qa-intelligence/analyze.mts';
import type { ScenarioInfo } from './types.mts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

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
  ...process.env,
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

      // Os outros 14 cenários (16 a 29) são marcados como não executados sem disparar comandos repetidos
      assert.strictEqual(suiteResult.unexecutedScenarios.length, 14);
      assert.strictEqual(suiteResult.unexecutedScenarios[0].id, '16');
      assert.strictEqual(suiteResult.unexecutedScenarios[13].id, '29');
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
  it('deve descobrir e ordenar exatamente os 32 cenários funcionais existentes, excluindo subflows', () => {
    const scenarios = getAllScenarios(projectRoot);
    assert.strictEqual(scenarios.length, 32);
    assert.strictEqual(scenarios[0].id, '01');
    assert.strictEqual(scenarios[31].id, '32');

    // Verifica que IDs estão em ordem crescente estrita
    for (let i = 0; i < scenarios.length; i++) {
      const expectedId = String(i + 1).padStart(2, '0');
      assert.strictEqual(scenarios[i].id, expectedId);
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

  it('deve selecionar cenários corretamente pela tag requires-otp (13 a 32)', () => {
    const scenarios = selectScenariosByTag('requires-otp', projectRoot);
    assert.strictEqual(scenarios.length, 20);
    assert.strictEqual(scenarios[0].id, '13');
    assert.strictEqual(scenarios[19].id, '32');
  });

  it('deve selecionar cenários corretamente pela tag payment (15 a 29)', () => {
    const scenarios = selectScenariosByTag('payment', projectRoot);
    assert.strictEqual(scenarios.length, 15);
    assert.strictEqual(scenarios[0].id, '15');
    assert.strictEqual(scenarios[14].id, '29');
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
    assert.strictEqual(selection.scenarios.length, 32);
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
    ...process.env,
    TEST_CPF: '12345678901',
    TEST_PASSWORD: '123456',
    INVALID_SMS_CODE: '654321',
    OTP_API_BASE_URL: 'https://api.example.com/signin-otp',
  };

  it('deve executar sequencialmente a suíte completa com 32 cenários e exit code 0', async () => {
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

      assert.strictEqual(suiteResult.scope, 'all');
      assert.strictEqual(suiteResult.status, 'PASS');
      assert.strictEqual(suiteResult.exitCode, 0);
      assert.strictEqual(suiteResult.results.length, 32);
      assert.strictEqual(suiteResult.unexecutedScenarios.length, 0);
      assert.ok(suiteResult.durationMs >= 0);

      // Verificação de isolamento de relatórios: cada cenário tem seu próprio relatório
      const reportPaths = suiteResult.results.map((r) => r.reportPath);
      const uniqueReportPaths = new Set(reportPaths);
      assert.strictEqual(uniqueReportPaths.size, 32, 'Relatórios HTML individuais não devem se sobrescrever');

      // Verificação do contrato execution-summary.json gerado via validateExecutionSummary
      const summaryJsonContent = fs.readFileSync(suiteResult.executionSummaryPath, 'utf-8');
      const parsedSummary = JSON.parse(summaryJsonContent);
      const validated = validateExecutionSummary(parsedSummary);
      assert.strictEqual(validated.contractVersion, '1.0.0');
      assert.strictEqual(validated.totals.total, 32);
      assert.strictEqual(validated.totals.passed, 32);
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

      // Cenário 01 passou; Cenário 02 falhou fatalmente; Cenários 03 a 32 foram cancelados
      assert.strictEqual(suiteResult.results.length, 2);
      assert.strictEqual(suiteResult.results[0].status, 'PASS');
      assert.strictEqual(suiteResult.results[1].status, 'ERROR');

      // 30 cenários não executados (03 a 32)
      assert.strictEqual(suiteResult.unexecutedScenarios.length, 30);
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
