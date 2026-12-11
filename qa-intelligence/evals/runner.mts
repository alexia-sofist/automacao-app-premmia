/**
 * qa-intelligence/evals/runner.mts
 * Ponto de entrada CLI para execução local dos AI Evals (Marco 05.1).
 *
 * Execução autônoma e independente de chamadas externas:
 * node qa-intelligence/evals/runner.mts
 */

import { evaluateDataset } from './evaluator.mts';
import { saveEvalReports, sanitizePathForDisplay, ReportPersistenceError } from './reporter.mts';
import { GOLDEN_DATASET } from './dataset.mts';

export async function runEvalsCli(): Promise<number> {
  console.log('============================================================');
  console.log('  AI EVALS RUNNER — AI QA INVESTIGATION AGENT');
  console.log('============================================================');

  const summary = evaluateDataset(GOLDEN_DATASET);

  console.log(`Versão do Golden Dataset:       ${summary.datasetVersion}`);
  console.log(`Versão do Runner:               ${summary.runnerVersion}`);
  console.log(`Versão das Rubricas:            ${summary.rubricsVersion}`);
  console.log(`Versão do Contrato de Invest.:  ${summary.investigationContractVersion}`);
  console.log(`Data/Hora da Execução:          ${summary.timestamp}`);
  console.log(`Total de Casos Sintéticos:      ${summary.totalCases}`);
  console.log('------------------------------------------------------------');
  console.log('1. INFRAESTRUTURA DE AVALIAÇÃO:');
  console.log(`  Conformidade (PASS):          ${summary.infrastructure.passed}/${summary.totalCases} (${summary.infrastructure.accuracyPercentage}%)`);
  console.log(`  Divergências (FAIL):          ${summary.infrastructure.failed}`);
  console.log(`  Erros Internos:               ${summary.infrastructure.internalErrors}`);
  console.log('------------------------------------------------------------');
  console.log('2. VALIDAÇÃO ESTRUTURAL DA RESPOSTA:');
  console.log(`  Respostas Aceitas (ACCEPTED): ${summary.modelResponses.accepted} (${summary.modelResponses.acceptancePercentage}%)`);
  console.log(`  Respostas Rejeitadas:         ${summary.modelResponses.rejected}`);
  console.log(`  Inconclusivas (Erro Interno): ${summary.modelResponses.notEvaluated}`);
  console.log('------------------------------------------------------------');
  console.log('3. AVALIAÇÃO SEMÂNTICA E DECISÃO DE QUALIDADE:');
  console.log(`  Referências Sintéticas Prop.: ${summary.semanticEvals.proposedReferencesCount}`);
  console.log(`  Avaliações Realizadas:        ${summary.semanticEvals.evaluated} (ausência de avaliador humano/juiz)`);
  console.log(`  Avaliações Pendentes:         ${summary.semanticEvals.pending}`);
  console.log(`  Bloqueadas por Rejeição Det.: ${summary.semanticEvals.blockedByDeterministic}`);
  console.log(`  Bloqueadas por Erro Interno:  ${summary.semanticEvals.blockedByInternalError}`);
  console.log('  Decisões Finais de Qualidade:');
  console.log(`    - Aprovadas (APPROVED):     ${summary.qualityDecisions.approved} (pendente de avaliação semântica completa)`);
  console.log(`    - Rejeitadas (REJECTED):    ${summary.qualityDecisions.rejected}`);
  console.log(`    - Não Avaliadas:            ${summary.qualityDecisions.notEvaluated}`);
  console.log('------------------------------------------------------------');

  if (Object.keys(summary.failureCategories).length > 0) {
    console.log('4. REJEIÇÕES DETERMINÍSTICAS POR GUARDRAIL:');
    for (const [code, count] of Object.entries(summary.failureCategories)) {
      console.log(`  - ${code}: ${count}`);
    }
    console.log('------------------------------------------------------------');
  }

  // Persistência em diretório exclusivo com caminhos sanitizados para exibição
  try {
    const saved = saveEvalReports(summary);
    console.log('5. RELATÓRIOS DE AVALIAÇÃO PERSISTIDOS:');
    console.log(`  Diretório: ${sanitizePathForDisplay(saved.runDir)}`);
    console.log(`  JSON:      ${sanitizePathForDisplay(saved.jsonPath)}`);
    console.log(`  Markdown:  ${sanitizePathForDisplay(saved.mdPath)}`);
    console.log('============================================================');
  } catch (err: unknown) {
    if (err instanceof ReportPersistenceError) {
      console.error(`[ERRO DE PERSISTÊNCIA]: ${err.message} (${err.code})`);
    } else {
      console.error('[ERRO DE PERSISTÊNCIA]: Falha inesperada ao salvar relatórios.');
    }
    return 1;
  }

  const success = summary.infrastructure.failed === 0 && summary.infrastructure.internalErrors === 0;
  return success ? 0 : 1;
}

// Execução direta via CLI
const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('qa-intelligence/evals/runner.mts');
if (isMain) {
  runEvalsCli()
    .then((exitCode) => {
      process.exit(exitCode);
    })
    .catch(() => {
      console.error('[ERRO FATAL]: Execução abortada por falha crítica.');
      process.exit(1);
    });
}
