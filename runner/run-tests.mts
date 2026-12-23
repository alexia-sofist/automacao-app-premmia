/**
 * runner/run-tests.mts
 * Ponto de entrada do runner Node.js/TypeScript para execução de cenários Maestro.
 * Suporta execução individual (ex: 02, 12), suíte integral (all) e por tag (--tag smoke).
 */

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseCliArgs, ScenarioSelectionError } from './scenario-selector.mts';
import { runSuite, getSafeDiagnosticCode } from './runner.mts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

async function main() {
  const rawArgs = process.argv.slice(2);

  try {
    const { target, tag, ids, clearState, reuseSession, resume, allowTestPayment } = parseCliArgs(rawArgs);

    const result = await runSuite({
      target,
      tag,
      ids,
      clearState,
      reuseSession,
      resume,
      allowTestPayment,
      projectRoot,
    });

    process.exitCode = result.exitCode;
  } catch (err) {
    const safeCode = getSafeDiagnosticCode(err);
    if (err instanceof ScenarioSelectionError) {
      console.error(err.message);
    }
    console.error(`[ERRO] Falha na execucao (${safeCode}).`);
    process.exitCode = 1;
  }
}

main();
