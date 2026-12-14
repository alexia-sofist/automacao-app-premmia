/**
 * runner/maestro-process.mts
 * Construção segura de comandos, validação de argumentos e execução do processo child do Maestro.
 */

import fs from 'node:fs';
import { spawn } from 'node:child_process';
import type { SpawnOptions, ChildProcess } from 'node:child_process';
import type { MaestroCommand, ScenarioInfo, SpawnFunction } from './types.mts';

export class MaestroExecutionError extends Error {
  code: string;
  constructor(message: string, code: string = 'MAESTRO_EXEC_ERROR') {
    super(message);
    this.name = 'MaestroExecutionError';
    this.code = code;
  }
}

/**
 * Padrão de caracteres perigosos para interpretação no shell (cmd.exe / sh).
 * Bloqueia operadores de encadeamento, redirecionamento, expansão de variáveis e quebras de linha.
 */
export const DANGEROUS_SHELL_PATTERN = /[%&|<>^`"\r\n]/;

/**
 * Valida individualmente se um argumento contém caracteres perigosos antes de iniciar o processo.
 * Suporta caminhos com espaços de forma segura.
 */
export function validateSafeArgument(arg: string): void {
  if (typeof arg !== 'string') {
    throw new MaestroExecutionError(
      `[ERRO] Argumento invalido (esperado tipo string): ${typeof arg}`,
      'INVALID_ARGUMENT_TYPE'
    );
  }
  if (DANGEROUS_SHELL_PATTERN.test(arg)) {
    throw new MaestroExecutionError(
      `[ERRO] Argumento contem caracteres nao suportados para execucao segura no shell.`,
      'UNSAFE_SHELL_CHARACTERS'
    );
  }
}

/**
 * Resolve o caminho ou nome do executável do Maestro dependendo da plataforma.
 */
export function resolveMaestroExecutable(platform: string = process.platform): string {
  if (platform === 'win32') {
    const configuredBat = 'C:\\maestro\\maestro\\bin\\maestro.bat';
    if (fs.existsSync(configuredBat)) {
      return configuredBat;
    }
    return 'maestro.bat';
  }
  return 'maestro';
}

/**
 * Lista explícita de variáveis de ambiente com prefixo MAESTRO_* autorizadas para o processo filho.
 */
export const ALLOWED_CHILD_MAESTRO_VARS = new Set([
  'MAESTRO_TEST_CPF',
  'MAESTRO_TEST_PASSWORD',
  'MAESTRO_INVALID_SMS_CODE',
  'MAESTRO_OTP_CODE',
]);

/**
 * Filtra as variáveis de ambiente repassadas ao processo filho.
 * Encaminha exclusivamente variáveis operacionais essenciais do sistema e
 * variáveis MAESTRO_* explicitamente permitidas e validadas para o cenário.
 * Não herda indiscriminadamente variáveis MAESTRO_* ou segredos do processo pai.
 */
export function filterChildEnv(
  sourceEnv: NodeJS.ProcessEnv = process.env,
  childEnv: Record<string, string | undefined> = {}
): NodeJS.ProcessEnv {
  const allowedExactKeys = [
    'PATH',
    'Path',
    'PATHEXT',
    'SYSTEMROOT',
    'SystemRoot',
    'TEMP',
    'TMP',
    'USERPROFILE',
    'HOME',
    'HOMEPATH',
    'HOMEDRIVE',
    'ANDROID_HOME',
    'ANDROID_SDK_ROOT',
    'JAVA_HOME',
    'ComSpec',
    'COMSPEC',
  ];

  const filtered: NodeJS.ProcessEnv = {};
  for (const key of Object.keys(sourceEnv)) {
    if (allowedExactKeys.some((k) => k.toLowerCase() === key.toLowerCase())) {
      filtered[key] = sourceEnv[key];
    }
  }

  // Encaminha exclusivamente as variáveis necessárias ao cenário, mediante lista explícita permitida
  for (const [key, value] of Object.entries(childEnv)) {
    if (value !== undefined && ALLOWED_CHILD_MAESTRO_VARS.has(key)) {
      filtered[key] = value;
    }
  }

  return filtered;
}

/**
 * Constrói a estrutura de comando e argumentos controlados para o Maestro.
 * Elimina DEP0190 utilizando shell: false em todas as plataformas.
 * No Windows, invoca explicitamente o cmd.exe com argumentos estruturados.
 * No Unix, executa o binário diretamente.
 */
export function buildMaestroCommand({
  scenario,
  reportPath,
  sessionDir,
  extraArgs = [],
  platform = process.platform,
  sourceEnv = process.env,
  childEnv = {},
}: {
  scenario: ScenarioInfo;
  reportPath: string;
  sessionDir: string;
  extraArgs?: string[];
  platform?: string;
  sourceEnv?: NodeJS.ProcessEnv;
  childEnv?: Record<string, string>;
}): MaestroCommand {
  const rawExecutable = resolveMaestroExecutable(platform);

  // Lista de argumentos específicos do Maestro
  const maestroArgs: string[] = [
    'test',
    '--no-ansi',
    ...extraArgs,
    '--format=HTML-DETAILED',
    `--output=${reportPath}`,
    `--test-output-dir=${sessionDir}`,
    `--test-suite-name=${scenario.name}`,
    scenario.filePath,
  ];

  // Validação preventiva de segurança em todos os argumentos
  for (const arg of maestroArgs) {
    validateSafeArgument(arg);
  }

  let executable: string;
  let args: string[];

  if (platform === 'win32') {
    // Invocação explícita de cmd.exe com shell: false para evitar DEP0190
    validateSafeArgument(rawExecutable);
    executable = sourceEnv.ComSpec || process.env.ComSpec || 'cmd.exe';
    args = ['/d', '/s', '/c', rawExecutable, ...maestroArgs];
  } else {
    // Em sistemas Unix, execução direta do binário
    executable = rawExecutable;
    args = maestroArgs;
  }

  const options: SpawnOptions = {
    stdio: 'inherit',
    shell: false, // shell: false elimina integralmente o aviso DEP0190
    env: filterChildEnv(sourceEnv, childEnv),
  };

  return { executable, args, options };
}

/**
 * Executa o comando do Maestro e monitora o ciclo de vida do processo filho.
 */
export async function executeMaestro(
  command: MaestroCommand,
  spawnFn: SpawnFunction = spawn
): Promise<number> {
  return new Promise((resolve, reject) => {
    let child: ChildProcess;
    try {
      child = spawnFn(command.executable, command.args, command.options);
    } catch (err) {
      reject(
        new MaestroExecutionError(
          `[ERRO] Falha ao inicializar o processo do Maestro: ${(err as Error).message}`,
          'SPAWN_FAILED'
        )
      );
      return;
    }

    child.on('error', (err) => {
      reject(
        new MaestroExecutionError(
          `[ERRO] Falha na execucao do processo do Maestro: ${err.message}`,
          'PROCESS_ERROR'
        )
      );
    });

    child.on('close', (code) => {
      resolve(typeof code === 'number' ? code : 1);
    });
  });
}
