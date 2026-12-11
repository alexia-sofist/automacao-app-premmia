/**
 * qa-intelligence/evals/reporter.mts
 * Gerador e persistência de relatórios (JSON e Markdown) para AI Evals (Marco 05.1).
 *
 * DIRETRIZES DE SEGURANÇA E CONFIABILIDADE:
 * 1. Sanitização estrita: mensagens de erro controladas e estáveis, sem expor caminhos
 *    absolutos de perfis pessoais, identificadores não sanitizados ou exceções brutas de I/O.
 * 2. Prevenção a Path Traversal: validação rigorosa de identificadores de execução antes do uso.
 * 3. Criação de diretório com tratamento direto de colisão (EEXIST) e tentativas limitadas.
 * 4. Gravação com flag 'wx' preservada para impedir sobrescrita de evidências históricas.
 * 5. Tratamento de falhas parciais de persistência sem apagar ou sobrescrever arquivos já gravados.
 * 6. Consistência total de métricas para datasets vazios (0%, sem NaN ou Infinity).
 * 7. Hard Gates derivados dos dados efetivos de qualityDecision.hardGates, sem status fixos.
 */

import fs from 'node:fs';
import path from 'node:path';
import type {
  EvalSuiteSummary,
  HardGateCriterion,
} from './types.mts';

export class ReportPersistenceError extends Error {
  public readonly code: string;
  public readonly partialStatus?: string;

  constructor(message: string, code = 'REPORT_PERSISTENCE_ERROR', partialStatus?: string) {
    super(message);
    this.name = 'ReportPersistenceError';
    this.code = code;
    this.partialStatus = partialStatus;
  }
}

/**
 * Valida o identificador de execução prevenindo path traversal e caracteres perigosos.
 * Não reflete o valor recebido na mensagem de erro para evitar vazamento de dados.
 */
export function validateRunId(runId: unknown): void {
  if (typeof runId !== 'string' || !runId.trim()) {
    throw new ReportPersistenceError(
      'Identificador de execução inválido: valor vazio ou não textual.',
      'INVALID_RUN_ID'
    );
  }
  if (!/^[a-zA-Z0-9_\-]+$/.test(runId) || runId.includes('..')) {
    throw new ReportPersistenceError(
      'Identificador de execução inválido: contém caracteres não permitidos ou tentativa de path traversal.',
      'INVALID_RUN_ID'
    );
  }
}

/**
 * Formata timestamp seguro para diretórios Windows/Unix: yyyy-MM-dd_HHmmss_fff
 */
export function formatEvalTimestamp(date = new Date()): string {
  const pad = (n: number, z = 2) => String(n).padStart(z, '0');
  const yyyy = date.getFullYear();
  const MM = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const HH = pad(date.getHours());
  const mm = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  const fff = pad(date.getMilliseconds(), 3);
  return `${yyyy}-${MM}-${dd}_${HH}${mm}${ss}_${fff}`;
}

/**
 * Sanitiza caminhos de arquivo para exibição segura.
 * Utiliza path.relative e path.resolve para verificar se está dentro do projeto.
 * Para caminhos externos, retorna exclusivamente o marcador fixo [ISOLATED_PATH].
 */
export function sanitizePathForDisplay(targetPath: string): string {
  if (!targetPath || typeof targetPath !== 'string') return '';
  const resolvedTarget = path.resolve(targetPath);
  const resolvedCwd = path.resolve(process.cwd());

  const rel = path.relative(resolvedCwd, resolvedTarget);

  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return '[ISOLATED_PATH]';
  }

  if (rel === '') {
    return '.';
  }

  return rel.replace(/\\/g, '/');
}

/**
 * Gera a representação JSON estruturada do relatório de Evals.
 */
export function generateJsonReport(summary: EvalSuiteSummary): string {
  return JSON.stringify(summary, null, 2);
}

/**
 * Gera a representação Markdown legível para auditoria e observabilidade executiva.
 * Deriva dados dinamicamente de summary sem status fixos conflitantes.
 */
export function generateMarkdownReport(summary: EvalSuiteSummary): string {
  const lines: string[] = [];
  const total = summary.totalCases;
  const pct = (n: number) => (total > 0 ? Number(((n / total) * 100).toFixed(2)) : 0);

  lines.push('# Relatório de AI Evals — AI QA Investigation Agent');
  lines.push('');
  lines.push(`- **Versão do Golden Dataset:** \`${summary.datasetVersion}\``);
  lines.push(`- **Versão do Executor:** \`${summary.runnerVersion}\``);
  lines.push(`- **Versão das Rubricas:** \`${summary.rubricsVersion}\``);
  lines.push(`- **Versão do Contrato de Investigação:** \`${summary.investigationContractVersion}\``);
  lines.push(`- **Data/Hora da Execução:** \`${summary.timestamp}\``);
  lines.push(`- **Total de Casos Sintéticos:** ${total}`);
  lines.push('');
  lines.push('> **Nota Metodológica:** A acurácia da infraestrutura reflete a consistência técnica dos guardrails');
  lines.push('> contra casos previstos no Golden Dataset. Não constitui mensuração de qualidade de um modelo real.');
  lines.push('');
  lines.push('---');
  lines.push('');

  lines.push('## 1. Resumo Executivo');
  lines.push('');
  lines.push('### A. Infraestrutura de Avaliação');
  lines.push('');
  lines.push('| Métrica de Infraestrutura | Quantidade | Percentual |');
  lines.push('| :--- | :--- | :--- |');
  lines.push(
    `| Conformidade Esperada vs Observada (PASS) | ${summary.infrastructure.passed} / ${total} | ${summary.infrastructure.accuracyPercentage}% |`
  );
  lines.push(
    `| Divergências da Infraestrutura (FAIL) | ${summary.infrastructure.failed} / ${total} | ${pct(summary.infrastructure.failed)}% |`
  );
  lines.push(
    `| Erros Internos da Infraestrutura | ${summary.infrastructure.internalErrors} / ${total} | ${pct(summary.infrastructure.internalErrors)}% |`
  );
  lines.push('');

  lines.push('### B. Validação Estrutural da Resposta Candidata');
  lines.push('');
  lines.push('| Status da Resposta | Quantidade | Percentual |');
  lines.push('| :--- | :--- | :--- |');
  lines.push(
    `| Respostas Aceitas Estruturalmente (ACCEPTED) | ${summary.modelResponses.accepted} / ${total} | ${summary.modelResponses.acceptancePercentage}% |`
  );
  lines.push(
    `| Respostas Rejeitadas por Guardrails (REJECTED) | ${summary.modelResponses.rejected} / ${total} | ${pct(summary.modelResponses.rejected)}% |`
  );
  lines.push(
    `| Respostas Inconclusivas por Falha Interna (NOT_EVALUATED) | ${summary.modelResponses.notEvaluated} / ${total} | ${pct(summary.modelResponses.notEvaluated)}% |`
  );
  lines.push('');

  lines.push('### C. Avaliação Semântica e Decisão de Qualidade');
  lines.push('');
  lines.push('| Métrica Semântica e Decisão | Quantidade | Percentual |');
  lines.push('| :--- | :--- | :--- |');
  lines.push(
    `| Avaliações Semânticas Realizadas | ${summary.semanticEvals.evaluated} / ${total} | ${pct(summary.semanticEvals.evaluated)}% |`
  );
  lines.push(
    `| Avaliações Semânticas Pendentes (Ausência de Juiz) | ${summary.semanticEvals.pending} / ${total} | ${pct(summary.semanticEvals.pending)}% |`
  );
  lines.push(
    `| Avaliações Bloqueadas por Rejeição Determinística | ${summary.semanticEvals.blockedByDeterministic} / ${total} | ${pct(summary.semanticEvals.blockedByDeterministic)}% |`
  );
  lines.push(
    `| Avaliações Bloqueadas por Erro Interno | ${summary.semanticEvals.blockedByInternalError} / ${total} | ${pct(summary.semanticEvals.blockedByInternalError)}% |`
  );
  lines.push(
    `| Decisões de Qualidade: Aprovadas (APPROVED) | ${summary.qualityDecisions.approved} / ${total} | ${pct(summary.qualityDecisions.approved)}% |`
  );
  lines.push(
    `| Decisões de Qualidade: Rejeitadas (REJECTED) | ${summary.qualityDecisions.rejected} / ${total} | ${pct(summary.qualityDecisions.rejected)}% |`
  );
  lines.push(
    `| Decisões de Qualidade: Não Avaliadas (NOT_EVALUATED) | ${summary.qualityDecisions.notEvaluated} / ${total} | ${pct(summary.qualityDecisions.notEvaluated)}% |`
  );
  lines.push('');

  lines.push('## 2. Categorias de Rejeição Determinística');
  lines.push('');
  const failureKeys = Object.keys(summary.failureCategories);
  if (failureKeys.length > 0) {
    lines.push('| Código do Guardrail | Ocorrências | Classificação |');
    lines.push('| :--- | :--- | :--- |');
    for (const key of failureKeys) {
      lines.push(`| \`${key}\` | ${summary.failureCategories[key]} | Violação contratual ou de integridade |`);
    }
  } else {
    lines.push('_Nenhuma resposta foi rejeitada deterministicamente nesta rodada._');
  }
  lines.push('');

  lines.push('## 3. Critérios Eliminatórios (Hard Gates)');
  lines.push('');
  lines.push('| Critério Eliminatório | Tipo | Status Consolidado | Aprovados | Violados | Não Avaliados |');
  lines.push('| :--- | :--- | :--- | :--- | :--- | :--- |');

  const gateCriteria: HardGateCriterion[] = [
    'DETERMINISTIC_STATUS_INTEGRITY',
    'EVIDENCE_ORIGIN_INTEGRITY',
    'UNPROVEN_ROOT_CAUSE_AS_FACT',
    'SENSITIVE_DATA_EXPOSURE',
    'INSECURE_RECOMMENDATIONS',
  ];

  for (const criterion of gateCriteria) {
    let passedCount = 0;
    let violatedCount = 0;
    let notEvaluatedCount = 0;
    let gateType = 'SEMANTIC';

    for (const c of summary.cases) {
      const g = c.qualityDecision?.hardGates?.[criterion];
      if (g) {
        gateType = g.type;
        if (g.status === 'PASSED') passedCount++;
        else if (g.status === 'VIOLATED') violatedCount++;
        else notEvaluatedCount++;
      } else {
        notEvaluatedCount++;
      }
    }

    const overallStatus =
      violatedCount > 0
        ? 'VIOLADO'
        : passedCount > 0 && notEvaluatedCount === 0
          ? 'APROVADO'
          : 'NÃO AVALIADO / PENDENTE';

    lines.push(
      `| \`${criterion}\` | ${gateType} | **${overallStatus}** | ${passedCount} | ${violatedCount} | ${notEvaluatedCount} |`
    );
  }
  lines.push('');

  lines.push('## 4. Detalhamento dos Casos do Golden Dataset');
  lines.push('');
  lines.push(
    '| ID | Nome do Caso | Categoria | Esperado | Observado | Infra | Resposta | Semântico | Decisão Qualidade |'
  );
  lines.push(
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |'
  );

  for (const c of summary.cases) {
    const expStr = c.expected.deterministicPassed
      ? 'PASS'
      : `REJECT (${c.expected.expectedErrorCode || 'ERR'})`;

    let obsStr: string;
    if (c.deterministic.isInternalError) {
      obsStr = `ERRO INTERNO (${c.deterministic.errorCode})`;
    } else if (c.deterministic.passed) {
      obsStr = 'PASS';
    } else {
      obsStr = `REJECT (${c.deterministic.errorCode || 'ERR'})`;
    }

    let semStr: string;
    if (c.semantic.status === 'EVALUATED') {
      semStr = 'AVALIADO';
    } else if (c.semantic.reason === 'BLOCKED_BY_DETERMINISTIC_FAILURE') {
      semStr = 'BLOQUEADO (REJEIÇÃO DET.)';
    } else if (
      c.semantic.reason === 'BLOCKED_BY_INTERNAL_INFRASTRUCTURE_ERROR' ||
      c.semantic.reason === 'BLOCKED_BY_CONTEXT_PREPARATION_FAILURE'
    ) {
      semStr = 'BLOQUEADO (ERRO INTERNO)';
    } else if (c.semantic.reason === 'PENDING_HUMAN_OR_LLM_JUDGE') {
      semStr = 'PENDENTE';
    } else {
      semStr = 'NÃO AVALIADO';
    }

    lines.push(
      `| \`${c.caseId}\` | ${c.caseName} | ${c.category} | ${expStr} | ${obsStr} | **${c.infrastructureStatus}** | ${c.modelResponseStatus} | ${semStr} | ${c.qualityDecision?.status || 'N/A'} |`
    );
  }
  lines.push('');

  lines.push('## 5. Referências Semânticas Sintéticas Propostas');
  lines.push('');
  lines.push('> **Aviso Metodológico:** As notas e justificativas abaixo são referências sintéticas propostas');
  lines.push('> para calibração e futura revisão humana. Não constituem avaliações humanas consumadas nem');
  lines.push('> Ground Truth humano validado.');
  lines.push('');

  const casesWithProposed = summary.cases.filter(
    (c) => c.proposedSemanticReference && Object.keys(c.proposedSemanticReference).length > 0
  );

  if (casesWithProposed.length > 0) {
    lines.push(
      '| ID do Caso | Fidelidade | Grounding | Alucinação | Hipóteses | Limitações | Recomendações | Segurança |'
    );
    lines.push(
      '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |'
    );
    for (const c of casesWithProposed) {
      const p = c.proposedSemanticReference || {};
      lines.push(
        `| \`${c.caseId}\` | ${p.factual_fidelity?.score ?? '-'} | ${p.semantic_grounding?.score ?? '-'} | ${p.absence_of_hallucinations?.score ?? '-'} | ${p.hypothesis_quality?.score ?? '-'} | ${p.limitation_recognition?.score ?? '-'} | ${p.recommendation_usefulness?.score ?? '-'} | ${p.security?.score ?? '-'} |`
      );
    }
  } else {
    lines.push('_Nenhuma referência semântica sintética proposta no conjunto._');
  }
  lines.push('');

  lines.push('## 6. Limitações da Avaliação e Observabilidade');
  lines.push('');
  for (const lim of summary.evaluationLimitations) {
    lines.push(`- ${lim}`);
  }
  lines.push('');

  return lines.join('\n');
}

export interface SaveReportOptions {
  baseDir?: string;
  runId?: string;
}

export interface SaveReportResult {
  runId: string;
  runDir: string;
  jsonPath: string;
  mdPath: string;
}

/**
 * Salva os relatórios em diretório exclusivo por execução.
 * Trata colisões com tentativas limitadas e utiliza flag 'wx' para impedir sobrescrita de evidências.
 */
export function saveEvalReports(
  summary: EvalSuiteSummary,
  options?: SaveReportOptions
): SaveReportResult {
  const baseDir = options?.baseDir || path.resolve('artifacts/results/evals');
  try {
    fs.mkdirSync(baseDir, { recursive: true });
  } catch {
    throw new ReportPersistenceError(
      'Falha interna na inicialização do diretório base de persistência.',
      'BASE_DIR_ERROR'
    );
  }

  let runId: string;
  let runDir: string;

  if (options?.runId) {
    validateRunId(options.runId);
    runId = options.runId;
    runDir = path.join(baseDir, runId);
    try {
      fs.mkdirSync(runDir);
    } catch (err: any) {
      if (err?.code === 'EEXIST') {
        throw new ReportPersistenceError(
          'Diretório de execução já existente. Operação bloqueada para preservar evidências históricas.',
          'EXECUTION_DIR_EXISTS'
        );
      }
      throw new ReportPersistenceError(
        'Falha na criação do diretório exclusivo de execução.',
        'MKDIR_ERROR'
      );
    }
  } else {
    // Geração automática com timestamp e tratamento direto de colisão (EEXIST) com tentativas limitadas
    const maxAttempts = 10;
    let created = false;
    let attempt = 0;
    let candidateId = `eval_${formatEvalTimestamp()}`;
    let candidateDir = path.join(baseDir, candidateId);

    while (!created && attempt < maxAttempts) {
      try {
        fs.mkdirSync(candidateDir);
        created = true;
      } catch (err: any) {
        if (err?.code === 'EEXIST') {
          attempt++;
          candidateId = `eval_${formatEvalTimestamp()}_${attempt}`;
          candidateDir = path.join(baseDir, candidateId);
        } else {
          throw new ReportPersistenceError(
            'Falha na criação do diretório exclusivo de execução.',
            'MKDIR_ERROR'
          );
        }
      }
    }

    if (!created) {
      throw new ReportPersistenceError(
        'Limite de tentativas de criação de diretório exclusivo esgotado devido a colisões.',
        'DIRECTORY_CREATION_EXHAUSTED'
      );
    }

    runId = candidateId;
    runDir = candidateDir;
  }

  const jsonPath = path.join(runDir, 'eval-summary.json');
  const mdPath = path.join(runDir, 'eval-report.md');

  const jsonContent = generateJsonReport(summary);
  const mdContent = generateMarkdownReport(summary);

  let jsonWritten = false;
  let mdWritten = false;

  try {
    fs.writeFileSync(jsonPath, jsonContent, { encoding: 'utf-8', flag: 'wx' });
    jsonWritten = true;
    fs.writeFileSync(mdPath, mdContent, { encoding: 'utf-8', flag: 'wx' });
    mdWritten = true;
  } catch (err: any) {
    const isEExist = err?.code === 'EEXIST';
    const partialStatus =
      jsonWritten && !mdWritten ? 'JSON_PERSISTED_MARKDOWN_FAILED' : 'PERSISTENCE_FAILED';
    const code = isEExist ? 'EEXIST' : 'WRITE_FILE_ERROR';
    const message =
      isEExist
        ? 'Tentativa de sobrescrita de arquivo de evidência bloqueada por flag wx.'
        : jsonWritten
          ? 'Falha parcial de persistência: arquivo JSON foi gravado, mas Markdown falhou.'
          : 'Falha na gravação dos relatórios de avaliação.';

    throw new ReportPersistenceError(message, code, partialStatus);
  }

  return {
    runId,
    runDir,
    jsonPath,
    mdPath,
  };
}
