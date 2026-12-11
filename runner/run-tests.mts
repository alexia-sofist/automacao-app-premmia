/**
 * runner/run-tests.mts
 * Ponto de entrada do runner Node.js/TypeScript para execução de cenários Maestro.
 * Execução: node --env-file=.env runner/run-tests.mts 02
 */

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { runScenario } from './runner.mts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

async function main() {
  const args = process.argv.slice(2);

  const hasTagArg = args.some(
    (a) =>
      a.startsWith('--tag') ||
      a.startsWith('-tag') ||
      a.startsWith('-Tag') ||
      a === '-t' ||
      a.startsWith('-t=')
  );
  if (hasTagArg) {
    console.error('[ERRO] Execucao por tags nao e permitida nesta etapa.');
    process.exitCode = 1;
    return;
  }

  const clearState = args.includes('--clear-state') || args.includes('-ClearState');
  const targetArg = args.find((a) => !a.startsWith('-'));

  try {
    const result = await runScenario({
      target: targetArg,
      clearState,
      projectRoot,
    });
    process.exitCode = typeof result?.exitCode === 'number' ? result.exitCode : 1;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.error(errMsg);
    process.exitCode = 1;
  }
}

main();
