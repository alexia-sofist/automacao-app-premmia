/**
 * runner/scenario-selector.mts
 * Descoberta, validação e seleção de cenários individuais de teste.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { ScenarioInfo } from './types.mts';

export class ScenarioSelectionError extends Error {
  code: string;
  constructor(message: string, code: string = 'INVALID_SCENARIO') {
    super(message);
    this.name = 'ScenarioSelectionError';
    this.code = code;
  }
}

/**
 * Valida o identificador de cenário recebido pela CLI, aplicando as restrições da etapa.
 */
export function validateScenarioTarget(targetInput?: string): string {
  if (!targetInput || typeof targetInput !== 'string' || targetInput.trim() === '') {
    throw new ScenarioSelectionError(
      "[ERRO] Nenhum identificador de cenario informado. Informe um ID de 01 a 12 (ex: '02' ou '12').",
      'TARGET_MISSING'
    );
  }

  const raw = targetInput.trim();
  const lower = raw.toLowerCase();

  // 1. Rejeição explícita de solicitações de suite completa ('all' ou 'suite')
  if (lower === 'all' || lower === 'suite') {
    throw new ScenarioSelectionError(
      "[ERRO] Execucao de todos os cenarios ('all') nao e permitida nesta etapa.",
      'ALL_NOT_SUPPORTED'
    );
  }

  // 2. Rejeição explícita de solicitações por tags
  if (
    lower.startsWith('--tag') ||
    lower.startsWith('-tag') ||
    lower.startsWith('-t') ||
    lower.includes('tag') ||
    lower.includes(',')
  ) {
    throw new ScenarioSelectionError(
      '[ERRO] Execucao por tags nao e permitida nesta etapa.',
      'TAGS_NOT_SUPPORTED'
    );
  }

  // 3. Normalização de identificador numérico (ex: "2" -> "02", "12" -> "12", "012" -> "12")
  if (/^\d+$/.test(raw)) {
    const num = parseInt(raw, 10);
    if (num < 1 || num > 12) {
      throw new ScenarioSelectionError(
        `[ERRO] Cenario '${raw}' fora da faixa permitida. Nesta etapa sao aceitos apenas cenarios de 01 a 12.`,
        'OUT_OF_RANGE'
      );
    }
    return String(num).padStart(2, '0');
  }

  // 4. Identificador prefixado numericamente por nome de arquivo (ex: "12-validate-complete-login")
  const match = raw.match(/^0*(\d{1,2})([-_].*)?$/);
  if (match) {
    const num = parseInt(match[1], 10);
    if (num < 1 || num > 12) {
      throw new ScenarioSelectionError(
        `[ERRO] Cenario '${raw}' fora da faixa permitida. Nesta etapa sao aceitos apenas cenarios de 01 a 12.`,
        'OUT_OF_RANGE'
      );
    }
    return String(num).padStart(2, '0');
  }

  return raw;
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

  const allYamlFiles = findYamlFiles(testsDir);
  const pattern = new RegExp(`^${targetId}([-_].*)?\\.ya?ml$`, 'i');
  const matchedPath = allYamlFiles.find((filePath) => pattern.test(path.basename(filePath)));

  if (!matchedPath) {
    const available = allYamlFiles
      .map((filePath) => {
        const match = path.basename(filePath).match(/^(\d+)/);
        return match ? match[1] : null;
      })
      .filter((id): id is string => id !== null)
      .sort((a, b) => parseInt(a, 10) - parseInt(b, 10));

    const uniqueAvailable = Array.from(new Set(available)).join(', ');

    throw new ScenarioSelectionError(
      `[ERRO] Cenario '${targetId}' nao encontrado em tests/. Cenarios disponiveis: ${uniqueAvailable}.`,
      'SCENARIO_NOT_FOUND'
    );
  }

  const fileName = path.basename(matchedPath);
  const name = fileName.replace(/\.ya?ml$/i, '');

  return {
    id: targetId,
    name,
    fileName,
    filePath: matchedPath,
  };
}
