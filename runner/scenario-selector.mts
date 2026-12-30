/**
 * runner/scenario-selector.mts
 * Descoberta, validação e seleção de cenários de teste individuais e em suíte (all e --tag).
 */

import fs from 'node:fs';
import path from 'node:path';
import type { ScenarioInfo, ExecutionScope, ResumeContract } from './types.mts';

export class ScenarioSelectionError extends Error {
  code: string;
  constructor(message: string, code: string = 'INVALID_SCENARIO') {
    super(message);
    this.name = 'ScenarioSelectionError';
    this.code = code;
  }
}

/**
 * Configuração base compartilhada para contratos de retomada na seleção de produtos da jornada manual.
 */
const MANUAL_PRODUCTS_SELECTION_BASE = {
  targetState: 'MANUAL_PRODUCTS_SELECTION' as const,
  description: 'Seleção de produtos da jornada manual',
  validationSubflow: 'subflows/validate-manual-products-ready.yaml',
  envVarName: 'RESUME_AT_PRODUCTS',
};

/**
 * Lista explícita de identificadores de cenários elegíveis à retomada na seleção de produtos.
 * Mapeia os cenários da jornada manual cujo fluxo inicializa na seleção de produtos sem comprometer o objetivo funcional.
 * Não utiliza intervalos numéricos ou inferência por tags para garantir controle estrito de elegibilidade.
 */
const ELIGIBLE_MANUAL_PAYMENT_RESUME_IDS = [
  '17',
  '18',
  '19',
  '20',
  '21',
  '22',
  '23',
  '24',
  '26',
  '27',
  '28',
  '29',
] as const;

/**
 * Registro explícito e reutilizável de contratos de retomada (--resume) suportados.
 * Mapeia os cenários elegíveis, o estado inicial esperado, a descrição e o subflow de validação.
 */
export const RESUME_CONTRACTS: Record<string, ResumeContract> = Object.fromEntries(
  ELIGIBLE_MANUAL_PAYMENT_RESUME_IDS.map((id) => [
    id,
    {
      scenarioId: id,
      ...MANUAL_PRODUCTS_SELECTION_BASE,
    },
  ])
);

/**
 * Obtém o contrato de retomada para um cenário com base em seu ID normalizado.
 */
export function getResumeContract(scenarioId: string): ResumeContract | undefined {
  const normalized = String(scenarioId).padStart(2, '0');
  return Object.hasOwn(RESUME_CONTRACTS, normalized) ? RESUME_CONTRACTS[normalized] : undefined;
}

/**
 * Determina se um cenário é elegível à retomada a partir de uma tela intermediária.
 * Baseia-se estritamente no contrato explícito cadastrado, sem inferência automática por ID ou tag.
 */
export function isScenarioEligibleForResume(scenarioId: string): boolean {
  return getResumeContract(scenarioId) !== undefined;
}

/**
 * Determina se um cenário é transacional e requer autorização explícita (--allow-test-payment).
 * Cenários transacionais: 33 (cartão de teste), 35 (saldo parcial + cartão),
 * 36 (pagamento adaptativo com saldo) e 53 (resgate Smiles com pontos e cartão).
 */
export function isTransactionalScenario(scenarioId?: string): boolean {
  if (!scenarioId) return false;
  const normalized = String(scenarioId).trim().replace(/^0*(\d+).*$/, '$1').padStart(2, '0');
  return normalized === '33' || normalized === '35' || normalized === '36' || normalized === '53';
}

/**
 * Valida o identificador de cenário recebido pela CLI, normalizando IDs de 01 a 14 ou 'all'.
 * Suporta determinação dinâmica do limite superior através de cenários descobertos.
 */
export function validateScenarioTarget(targetInput?: string, maxId: number = 14): string {
  if (!targetInput || typeof targetInput !== 'string' || targetInput.trim() === '') {
    throw new ScenarioSelectionError(
      `[ERRO] Nenhum identificador de cenario informado. Informe um ID de 01 a ${String(maxId).padStart(2, '0')} (ex: '02' ou '12') ou 'all'.`,
      'TARGET_MISSING'
    );
  }

  const raw = targetInput.trim();
  const lower = raw.toLowerCase();

  // 1. Suporte a execução de todos os cenários ('all')
  if (lower === 'all') {
    return 'all';
  }

  // 2. Rejeição explícita quando argumentos de tag são passados inadvertidamente como alvo
  if (
    lower.startsWith('--tag') ||
    lower.startsWith('-tag') ||
    lower.startsWith('-t') ||
    lower.includes(',')
  ) {
    throw new ScenarioSelectionError(
      '[ERRO] Execucao por tags deve utilizar a opcao --tag <nome>.',
      'TAGS_NOT_SUPPORTED'
    );
  }

  // 3. Normalização de identificador numérico (ex: "2" -> "02", "12" -> "12", "014" -> "14")
  if (/^\d+$/.test(raw)) {
    const num = parseInt(raw, 10);
    if (num < 1 || num > maxId) {
      throw new ScenarioSelectionError(
        `[ERRO] Cenario '${raw}' fora da faixa permitida. Nesta etapa sao aceitos apenas cenarios de 01 a ${String(maxId).padStart(2, '0')}.`,
        'OUT_OF_RANGE'
      );
    }
    return String(num).padStart(2, '0');
  }

  // 4. Identificador prefixado numericamente por nome de arquivo (ex: "13-validate-successful-logout")
  const match = raw.match(/^0*(\d{1,2})([-_].*)?$/);
  if (match) {
    const num = parseInt(match[1], 10);
    if (num < 1 || num > maxId) {
      throw new ScenarioSelectionError(
        `[ERRO] Cenario '${raw}' fora da faixa permitida. Nesta etapa sao aceitos apenas cenarios de 01 a ${String(maxId).padStart(2, '0')}.`,
        'OUT_OF_RANGE'
      );
    }
    return String(num).padStart(2, '0');
  }

  throw new ScenarioSelectionError(
    `[ERRO] Cenario '${raw}' fora da faixa permitida. Nesta etapa sao aceitos apenas cenarios de 01 a ${String(maxId).padStart(2, '0')} ou 'all'.`,
    'OUT_OF_RANGE'
  );
}

/**
 * Localiza recursivamente arquivos .yaml em um diretório.
 */
export function findYamlFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) {
    return results;
  }

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findYamlFiles(fullPath));
    } else if (entry.isFile() && (entry.name.endsWith('.yaml') || entry.name.endsWith('.yml'))) {
      results.push(fullPath);
    }
  }
  return results;
}

/**
 * Extrai a lista de tags do frontmatter YAML sem bibliotecas externas.
 */
export function extractTagsFromYaml(content: string): string[] {
  const match = content.match(/^tags:\s*\r?\n([\s\S]*?)(?=^\s*---)/m);
  if (!match) {
    return [];
  }

  const lines = match[1].split(/\r?\n/);
  const tags: string[] = [];

  for (const line of lines) {
    const itemMatch = line.match(/^\s*-\s*([a-zA-Z0-9_\-]+)/);
    if (itemMatch) {
      const tag = itemMatch[1].trim().toLowerCase();
      if (tag && !tags.includes(tag)) {
        tags.push(tag);
      }
    }
  }

  return tags;
}

/**
 * Descobre e retorna todos os 12 cenários funcionais existentes ordenados numericamente,
 * excluindo subflows e arquivos auxiliares.
 */
export function getAllScenarios(projectRoot: string): ScenarioInfo[] {
  const testsDir = path.resolve(projectRoot, 'tests');
  if (!fs.existsSync(testsDir)) {
    throw new ScenarioSelectionError(
      `[ERRO] Diretorio de testes nao encontrado: ${testsDir}`,
      'TESTS_DIR_NOT_FOUND'
    );
  }

  const allYamlFiles = findYamlFiles(testsDir);
  const scenarios: ScenarioInfo[] = [];
  const seenIds = new Set<string>();

  for (const filePath of allYamlFiles) {
    const fileName = path.basename(filePath);
    const parentDir = path.basename(path.dirname(filePath));

    // Exclui subflows e arquivos auxiliares
    if (
      parentDir.toLowerCase() === 'subflows' ||
      fileName.toLowerCase().includes('subflow') ||
      fileName.toLowerCase().includes('helper')
    ) {
      continue;
    }

    // Identifica cenários que iniciam com 2 dígitos
    const match = fileName.match(/^(\d{2})([-_].*)?\.ya?ml$/i);
    if (!match) {
      continue;
    }

    const id = match[1];
    if (seenIds.has(id)) {
      continue;
    }

    seenIds.add(id);
    const name = fileName.replace(/\.ya?ml$/i, '');
    scenarios.push({
      id,
      name,
      fileName,
      filePath,
    });
  }

  // Ordenação previsível por identificador numérico crescente
  scenarios.sort((a, b) => parseInt(a.id, 10) - parseInt(b.id, 10));

  return scenarios;
}

/**
 * Mapeia todas as tags reais presentes nos cenários funcionais.
 */
export function getKnownTags(projectRoot: string): {
  knownTags: Set<string>;
  tagsByScenario: Map<string, string[]>;
} {
  const scenarios = getAllScenarios(projectRoot);
  const knownTags = new Set<string>();
  const tagsByScenario = new Map<string, string[]>();

  for (const scenario of scenarios) {
    try {
      const content = fs.readFileSync(scenario.filePath, 'utf-8');
      const tags = extractTagsFromYaml(content);
      tagsByScenario.set(scenario.id, tags);
      for (const t of tags) {
        knownTags.add(t);
      }
    } catch {
      tagsByScenario.set(scenario.id, []);
    }
  }

  return { knownTags, tagsByScenario };
}

/**
 * Seleciona o arquivo do cenário individual em tests/ com base no ID normalizado.
 */
export function findScenarioFile(targetId: string, projectRoot: string): ScenarioInfo {
  const testsDir = path.resolve(projectRoot, 'tests');
  if (!fs.existsSync(testsDir)) {
    throw new ScenarioSelectionError(
      `[ERRO] Diretorio de testes nao encontrado: ${testsDir}`,
      'TESTS_DIR_NOT_FOUND'
    );
  }

  const allScenarios = getAllScenarios(projectRoot);
  const matched = allScenarios.find((s) => s.id === targetId);

  if (!matched) {
    const available = allScenarios.map((s) => s.id).join(', ');
    throw new ScenarioSelectionError(
      `[ERRO] Cenario '${targetId}' nao encontrado em tests/. Cenarios disponiveis: ${available}.`,
      'SCENARIO_NOT_FOUND'
    );
  }

  return matched;
}

/**
 * Seleciona cenários por tag existente, validando contra as tags reais dos YAMLs.
 */
export function selectScenariosByTag(tagInput: string, projectRoot: string): ScenarioInfo[] {
  if (!tagInput || typeof tagInput !== 'string' || tagInput.trim() === '') {
    throw new ScenarioSelectionError(
      '[ERRO] Nenhuma tag informada para a opcao --tag.',
      'EMPTY_TAG'
    );
  }

  const raw = tagInput.trim();
  if (raw.includes(',')) {
    throw new ScenarioSelectionError(
      '[ERRO] Multiplas tags nao sao suportadas nesta etapa. Informe apenas uma tag.',
      'MULTIPLE_TAGS_NOT_SUPPORTED'
    );
  }

  const normalizedTag = raw.toLowerCase();
  const { knownTags, tagsByScenario } = getKnownTags(projectRoot);

  if (!knownTags.has(normalizedTag)) {
    const available = Array.from(knownTags).sort().join(', ');
    throw new ScenarioSelectionError(
      `[ERRO] Tag '${raw}' nao existe nos cenarios de teste. Tags disponiveis: ${available}.`,
      'TAG_NOT_FOUND'
    );
  }

  const allScenarios = getAllScenarios(projectRoot);
  const matching = allScenarios.filter((sc) => {
    if (isTransactionalScenario(sc.id)) {
      return false;
    }
    const tags = tagsByScenario.get(sc.id) ?? [];
    return tags.includes(normalizedTag);
  });

  const excludedTransactional = allScenarios.filter(
    (sc) => isTransactionalScenario(sc.id) && (tagsByScenario.get(sc.id) ?? []).includes(normalizedTag)
  );
  for (const sc of excludedTransactional) {
    console.log(
      `[INFO] Cenario ${sc.id} excluido da selecao por tag ('${raw}'): cenario transacional requer autorizacao explicita (--allow-test-payment).`
    );
  }

  if (matching.length === 0) {
    throw new ScenarioSelectionError(
      `[ERRO] Selecao vazia: nenhum cenario encontrado para a tag '${raw}'.`,
      'EMPTY_SELECTION'
    );
  }

  // Ordenação garantida e ausência de duplicações
  matching.sort((a, b) => parseInt(a.id, 10) - parseInt(b.id, 10));
  return matching;
}

/**
 * Seleciona cenários a partir de uma lista de IDs separados por vírgula (--ids).
 * Preserva a ordem informada, normaliza os IDs e rejeita duplicatas, elementos vazios e inválidos.
 */
export function selectScenariosByIds(idsInput: string, projectRoot: string): ScenarioInfo[] {
  if (!idsInput || typeof idsInput !== 'string' || idsInput.trim() === '') {
    throw new ScenarioSelectionError(
      '[ERRO] Nenhum ID informado para a opcao --ids. Informe uma lista de IDs separados por virgula (ex: --ids 22,24,29).',
      'EMPTY_IDS'
    );
  }

  const rawItems = idsInput.split(',');
  const allScenarios = getAllScenarios(projectRoot);
  const maxDiscovered = allScenarios.length > 0 ? Math.max(...allScenarios.map((s) => parseInt(s.id, 10))) : 14;
  const maxId = Math.max(maxDiscovered, 14);

  const selectedScenarios: ScenarioInfo[] = [];
  const seenIds = new Set<string>();

  for (const item of rawItems) {
    const trimmed = item.trim();
    if (trimmed === '') {
      throw new ScenarioSelectionError(
        '[ERRO] Elemento vazio encontrado na lista da opcao --ids. Informe IDs validos separados por virgula sem elementos vazios.',
        'EMPTY_ID_ELEMENT'
      );
    }

    if (trimmed.toLowerCase() === 'all') {
      throw new ScenarioSelectionError(
        `[ERRO] Cenario '${trimmed}' fora da faixa permitida. A opcao --ids aceita apenas IDs de cenarios de 01 a ${String(maxId).padStart(2, '0')}.`,
        'OUT_OF_RANGE'
      );
    }

    const normalizedId = validateScenarioTarget(trimmed, maxId);
    if (isTransactionalScenario(normalizedId)) {
      throw new ScenarioSelectionError(
        `[ERRO] O cenario ${normalizedId} (pagamento transacional) nao pode ser executado via --ids. Apenas execucao individual isolada com --allow-test-payment e --reuse-session e permitida.`,
        'TRANSACTIONAL_SCENARIO_NOT_ALLOWED'
      );
    }

    if (seenIds.has(normalizedId)) {
      throw new ScenarioSelectionError(
        `[ERRO] ID duplicado '${trimmed}' (normalizado como '${normalizedId}') na opcao --ids. Cada cenario deve ser informado apenas uma vez.`,
        'DUPLICATE_SCENARIO_ID'
      );
    }

    seenIds.add(normalizedId);
    const scenario = findScenarioFile(normalizedId, projectRoot);
    selectedScenarios.push(scenario);
  }

  return selectedScenarios;
}

/**
 * Resolve e valida a seleção de cenários com base nas opções informadas.
 */
export function resolveScenarioSelection(options: {
  target?: string;
  tag?: string;
  ids?: string;
  projectRoot?: string;
}): {
  scope: ExecutionScope;
  tag?: string;
  ids?: string;
  scenarios: ScenarioInfo[];
} {
  const projectRoot = options.projectRoot || path.resolve(process.cwd());

  // Rejeição de combinações incompatíveis
  const activeSelectors: string[] = [];
  if (options.target) activeSelectors.push('alvo positional');
  if (options.tag) activeSelectors.push('--tag');
  if (options.ids) activeSelectors.push('--ids');

  if (activeSelectors.length > 1) {
    throw new ScenarioSelectionError(
      "[ERRO] Combinacao incompativel: informe apenas o alvo (ID ou 'all'), a opcao --ids OU a opcao --tag.",
      'INCOMPATIBLE_OPTIONS'
    );
  }

  // 1. Seleção por múltiplos IDs
  if (options.ids) {
    const scenarios = selectScenariosByIds(options.ids, projectRoot);
    return {
      scope: 'ids',
      ids: options.ids.trim(),
      scenarios,
    };
  }

  // 2. Seleção por tag
  if (options.tag) {
    const scenarios = selectScenariosByTag(options.tag, projectRoot);
    return {
      scope: 'tag',
      tag: options.tag.trim().toLowerCase(),
      scenarios,
    };
  }

  // 3. Seleção por alvo positional (all ou ID individual)
  if (options.target) {
    const raw = options.target.trim();
    if (raw.toLowerCase() === 'all') {
      const allScenarios = getAllScenarios(projectRoot);
      const scenarios = allScenarios.filter((s) => !isTransactionalScenario(s.id));
      const excludedTransactional = allScenarios.filter((s) => isTransactionalScenario(s.id));
      for (const sc of excludedTransactional) {
        console.log(
          `[INFO] Cenario ${sc.id} excluido da selecao convencional (all): cenario transacional requer autorizacao explicita (--allow-test-payment).`
        );
      }
      if (scenarios.length === 0) {
        throw new ScenarioSelectionError(
          '[ERRO] Selecao vazia: nenhum cenario encontrado em tests/.',
          'EMPTY_SELECTION'
        );
      }
      return {
        scope: 'all',
        scenarios,
      };
    }

    const allScenarios = getAllScenarios(projectRoot);
    const maxDiscovered = allScenarios.length > 0 ? Math.max(...allScenarios.map((s) => parseInt(s.id, 10))) : 14;
    const id = validateScenarioTarget(raw, Math.max(maxDiscovered, 14));
    const scenario = findScenarioFile(id, projectRoot);
    return {
      scope: 'single',
      scenarios: [scenario],
    };
  }

  // 4. Alvo ausente
  throw new ScenarioSelectionError(
    "[ERRO] Nenhum alvo informado. Informe um ID de 01 a 14, 'all', a opcao --ids <lista> ou a opcao --tag <nome>.",
    'TARGET_MISSING'
  );
}

/**
 * Determina se um cenário é elegível à reutilização de sessão autenticada (cenários pós-login).
 * Utiliza a tag existente 'requires-otp' como metadado explícito dos cenários pós-login,
 * excluindo o Cenário 12 cujo objetivo funcional é validar o próprio fluxo completo de login.
 * Não utiliza regras automáticas baseadas exclusivamente na numeração do ID.
 */
export function isScenarioEligibleForSessionReuse(
  scenario: ScenarioInfo,
  projectRoot?: string
): boolean {
  if (scenario.id === '12') {
    return false;
  }
  let targetPath = scenario.filePath;
  if (!targetPath || !fs.existsSync(targetPath)) {
    try {
      const root = projectRoot || path.resolve(process.cwd());
      const found = findScenarioFile(scenario.id, root);
      targetPath = found.filePath;
    } catch {
      return false;
    }
  }
  if (targetPath && fs.existsSync(targetPath)) {
    try {
      const content = fs.readFileSync(targetPath, 'utf-8');
      const tags = extractTagsFromYaml(content);
      return tags.includes('requires-otp');
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Interpreta argumentos da linha de comando para o runner.
 */
export function parseCliArgs(args: string[]): {
  target?: string;
  tag?: string;
  ids?: string;
  clearState: boolean;
  reuseSession: boolean;
  resume: boolean;
  allowTestPayment: boolean;
} {
  let clearState = false;
  let reuseSession = false;
  let resume = false;
  let allowTestPayment = false;
  let tag: string | undefined;
  let ids: string | undefined;
  const positionalArgs: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i].trim();

    if (arg === '--clear-state' || arg === '-ClearState') {
      clearState = true;
      continue;
    }

    if (arg === '--reuse-session' || arg === '-reuse-session' || arg === '-ReuseSession') {
      reuseSession = true;
      continue;
    }

    if (arg === '--resume' || arg === '-resume' || arg === '-Resume') {
      resume = true;
      continue;
    }

    if (
      arg === '--allow-test-payment' ||
      arg === '-allow-test-payment' ||
      arg === '-AllowTestPayment'
    ) {
      allowTestPayment = true;
      continue;
    }

    // Opções de ids no formato --ids <valor>, -ids <valor>, -Ids <valor>
    if (arg === '--ids' || arg === '-ids' || arg === '-Ids') {
      if (ids !== undefined) {
        throw new ScenarioSelectionError(
          '[ERRO] Multiplas opcoes --ids nao sao suportadas nesta etapa. Informe apenas uma opcao --ids.',
          'MULTIPLE_IDS_NOT_SUPPORTED'
        );
      }
      const nextArg = args[i + 1];
      if (!nextArg || !nextArg.trim() || nextArg.startsWith('-')) {
        throw new ScenarioSelectionError(
          '[ERRO] Nenhum ID informado para a opcao --ids.',
          'EMPTY_IDS'
        );
      }
      ids = nextArg.trim();
      i++; // consome o valor
      continue;
    }

    // Opções de ids no formato --ids=<valor>, -ids=<valor>, -Ids=<valor>
    const inlineIdsMatch = arg.match(/^(?:--ids|-ids|-Ids)=(.*)$/);
    if (inlineIdsMatch) {
      if (ids !== undefined) {
        throw new ScenarioSelectionError(
          '[ERRO] Multiplas opcoes --ids nao sao suportadas nesta etapa. Informe apenas uma opcao --ids.',
          'MULTIPLE_IDS_NOT_SUPPORTED'
        );
      }
      const val = inlineIdsMatch[1].trim();
      if (!val) {
        throw new ScenarioSelectionError(
          '[ERRO] Nenhum ID informado para a opcao --ids.',
          'EMPTY_IDS'
        );
      }
      ids = val;
      continue;
    }

    // Opções de tag no formato --tag <valor>, -tag <valor>, -Tag <valor>, -t <valor>
    if (arg === '--tag' || arg === '-tag' || arg === '-Tag' || arg === '-t') {
      if (tag !== undefined) {
        throw new ScenarioSelectionError(
          '[ERRO] Multiplas tags nao sao suportadas nesta etapa. Informe apenas uma tag.',
          'MULTIPLE_TAGS_NOT_SUPPORTED'
        );
      }
      const nextArg = args[i + 1];
      if (!nextArg || !nextArg.trim() || nextArg.startsWith('-')) {
        throw new ScenarioSelectionError(
          '[ERRO] Nenhuma tag informada para a opcao --tag.',
          'EMPTY_TAG'
        );
      }
      tag = nextArg.trim();
      i++; // consome o valor
      continue;
    }

    // Opções de tag no formato --tag=<valor>, -tag=<valor>, -Tag=<valor>, -t=<valor>
    const inlineTagMatch = arg.match(/^(?:--tag|-tag|-Tag|-t)=(.*)$/);
    if (inlineTagMatch) {
      if (tag !== undefined) {
        throw new ScenarioSelectionError(
          '[ERRO] Multiplas tags nao sao suportadas nesta etapa. Informe apenas uma tag.',
          'MULTIPLE_TAGS_NOT_SUPPORTED'
        );
      }
      const val = inlineTagMatch[1].trim();
      if (!val) {
        throw new ScenarioSelectionError(
          '[ERRO] Nenhuma tag informada para a opcao --tag.',
          'EMPTY_TAG'
        );
      }
      tag = val;
      continue;
    }

    // Flags não reconhecidas
    if (arg.startsWith('-')) {
      throw new ScenarioSelectionError(
        `[ERRO] Opcao desconhecida: '${arg}'.`,
        'UNKNOWN_OPTION'
      );
    }

    // Argumento posicional
    positionalArgs.push(arg);
  }

  if (positionalArgs.length > 1) {
    throw new ScenarioSelectionError(
      '[ERRO] Argumentos posicionais excessivos. Informe apenas um alvo ou utilize --tag ou --ids.',
      'TOO_MANY_TARGETS'
    );
  }

  if (reuseSession && clearState) {
    throw new ScenarioSelectionError(
      '[ERRO] Combinacao incompativel: a opcao --reuse-session nao pode ser utilizada juntamente com --clear-state.',
      'INCOMPATIBLE_OPTIONS'
    );
  }

  if (resume && !reuseSession) {
    throw new ScenarioSelectionError(
      '[ERRO] A opcao --resume requer explicitamente a opcao --reuse-session.',
      'INCOMPATIBLE_OPTIONS'
    );
  }

  if (resume && clearState) {
    throw new ScenarioSelectionError(
      '[ERRO] Combinacao incompativel: a opcao --resume nao pode ser utilizada juntamente com --clear-state.',
      'INCOMPATIBLE_OPTIONS'
    );
  }

  if (
    resume &&
    (ids !== undefined || tag !== undefined || positionalArgs[0]?.toLowerCase() === 'all')
  ) {
    throw new ScenarioSelectionError(
      "[ERRO] A opcao --resume e compativel apenas com a execucao de um cenario individual elegivel (incompativel com --ids, --tag e 'all').",
      'INCOMPATIBLE_OPTIONS'
    );
  }

  if (allowTestPayment && clearState) {
    throw new ScenarioSelectionError(
      '[ERRO] Combinacao incompativel: a opcao --allow-test-payment nao pode ser utilizada juntamente com --clear-state.',
      'INCOMPATIBLE_OPTIONS'
    );
  }

  if (allowTestPayment && resume) {
    throw new ScenarioSelectionError(
      '[ERRO] Combinacao incompativel: a opcao --allow-test-payment nao pode ser utilizada juntamente com --resume.',
      'INCOMPATIBLE_OPTIONS'
    );
  }

  if (
    allowTestPayment &&
    (ids !== undefined || tag !== undefined || positionalArgs[0]?.toLowerCase() === 'all')
  ) {
    throw new ScenarioSelectionError(
      "[ERRO] A opcao --allow-test-payment e compativel exclusivamente com a execucao individual de cenario transacional (33, 35, 36 ou 53) (incompativel com --ids, --tag e 'all').",
      'INCOMPATIBLE_OPTIONS'
    );
  }

  if (allowTestPayment && !reuseSession) {
    throw new ScenarioSelectionError(
      '[ERRO] A opcao --allow-test-payment requer explicitamente a opcao --reuse-session.',
      'INCOMPATIBLE_OPTIONS'
    );
  }

  const target = positionalArgs[0];

  if (allowTestPayment) {
    const normalizedTarget = target ? target.replace(/^0*(\d+).*$/, '$1').padStart(2, '0') : undefined;
    if (!normalizedTarget || !isTransactionalScenario(normalizedTarget)) {
      throw new ScenarioSelectionError(
        '[ERRO] A opcao --allow-test-payment e restrita exclusivamente aos cenarios transacionais 33, 35, 36 e 53.',
        'INCOMPATIBLE_OPTIONS'
      );
    }
  }

  if (target) {
    const normalizedTarget = target.replace(/^0*(\d+).*$/, '$1').padStart(2, '0');
    if (isTransactionalScenario(normalizedTarget) && !allowTestPayment) {
      throw new ScenarioSelectionError(
        `[ERRO] O cenario ${normalizedTarget} (pagamento transacional) requer explicitamente a autorizacao transacional --allow-test-payment e a opcao --reuse-session para ser executado.`,
        'ALLOW_TEST_PAYMENT_REQUIRED'
      );
    }
  }

  return { target, tag, ids, clearState, reuseSession, resume, allowTestPayment };
}
