/**
 * runner/preflight.mts
 * Verificações de preflight, resolução recursiva de subflows e proteção de dados sensíveis.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { PreflightResult } from './types.mts';

export class PreflightError extends Error {
  code: string;
  constructor(message: string, code: string = 'PREFLIGHT_ERROR') {
    super(message);
    this.name = 'PreflightError';
    this.code = code;
  }
}

/**
 * Lê recursivamente o conteúdo de um fluxo e de todos os subflows referenciados.
 */
export function getFlowContentWithSubflows(
  filePath: string,
  visited: Set<string> = new Set<string>()
): string {
  const normalizedPath = path.normalize(filePath);
  if (!fs.existsSync(normalizedPath) || visited.has(normalizedPath)) {
    return '';
  }
  visited.add(normalizedPath);

  let content: string;
  try {
    content = fs.readFileSync(normalizedPath, 'utf-8');
  } catch {
    return '';
  }

  let allContent = content + '\n';
  const dir = path.dirname(normalizedPath);

  // Mapeia inclusões via runFlow ou file
  const regex = /^\s*(?:-\s*runFlow:\s+|\bfile:\s+)([^\r\n#]+\.ya?ml)/gm;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    const subPath = match[1].trim();
    const resolved = path.resolve(dir, subPath);
    allContent += getFlowContentWithSubflows(resolved, visited);
  }

  return allContent;
}

/**
 * Executa o preflight do cenário selecionado.
 * Impede a passagem de credenciais nos argumentos CLI (-e) do processo.
 * Se o fluxo contiver referências legadas sem prefixo MAESTRO_*, bloqueia preventivamente.
 * Identifica as credenciais necessárias considerando o fluxo e seus subflows, valida presença e formato,
 * preserva zeros à esquerda e mapeia exclusivamente para o ambiente do processo filho (MAESTRO_*).
 */
export function runPreflight(
  scenarioFilePath: string,
  env: NodeJS.ProcessEnv = process.env,
  clearState: boolean = false
): PreflightResult {
  const combinedContent = getFlowContentWithSubflows(scenarioFilePath);

  // Bloqueio preventivo mantido para fluxos que ainda utilizam variáveis legadas sem o prefixo MAESTRO_
  const legacyRequirements: string[] = [];
  if (/(?<!MAESTRO_)TEST_CPF\b/.test(combinedContent)) legacyRequirements.push('TEST_CPF');
  if (/(?<!MAESTRO_)TEST_PASSWORD\b/.test(combinedContent)) legacyRequirements.push('TEST_PASSWORD');
  if (/(?<!MAESTRO_)INVALID_SMS_CODE\b/.test(combinedContent)) legacyRequirements.push('INVALID_SMS_CODE');

  // Identifica se o cenário requer fluxo completo de autenticação com OTP (Cenário 12 ou tag requires-otp)
  const isScenario12 =
    /^12[-_]/.test(path.basename(scenarioFilePath)) ||
    path.basename(scenarioFilePath) === '12-validate-complete-login.yaml';
  const hasRequiresOtpTag = /(?:^|\r?\n)\s*-\s*requires-otp\b/.test(combinedContent);
  const requiresOtp = isScenario12 || hasRequiresOtpTag;

  if (requiresOtp) {
    const stageBPath = path.resolve(path.dirname(scenarioFilePath), '../../subflows/complete-login-stage-b.yaml');
    if (fs.existsSync(stageBPath)) {
      const stageBContent = getFlowContentWithSubflows(stageBPath);
      if (/(?<!MAESTRO_)TEST_CPF\b/.test(stageBContent) && !legacyRequirements.includes('TEST_CPF')) {
        legacyRequirements.push('TEST_CPF');
      }
      if (/(?<!MAESTRO_)TEST_PASSWORD\b/.test(stageBContent) && !legacyRequirements.includes('TEST_PASSWORD')) {
        legacyRequirements.push('TEST_PASSWORD');
      }
      if (/(?<!MAESTRO_)OTP_CODE\b/.test(stageBContent) && !legacyRequirements.includes('OTP_CODE')) {
        legacyRequirements.push('OTP_CODE');
      }
    }
  }

  if (legacyRequirements.length > 0) {
    throw new PreflightError(
      `[ERRO] O cenario requer credenciais (${legacyRequirements.join(', ')}), mas a passagem de dados sensiveis via argumentos de processo esta desabilitada por seguranca. Os contratos dos fluxos YAML atuais precisam ser evoluidos para utilizar variaveis de ambiente com prefixo MAESTRO_* antes de habilitar a execucao.`,
      'CREDENTIALS_BLOCKED_FOR_SECURITY'
    );
  }

  const needsCpf = combinedContent.includes('MAESTRO_TEST_CPF') || requiresOtp;
  const needsPassword = combinedContent.includes('MAESTRO_TEST_PASSWORD') || requiresOtp;
  const needsInvalidSmsCode = combinedContent.includes('MAESTRO_INVALID_SMS_CODE');
  const needsOtpApi = requiresOtp;

  const childEnv: Record<string, string> = {};

  // Validação estrita de presença e formato das credenciais necessárias, preservando zeros à esquerda
  if (needsCpf) {
    const rawCpf = env.TEST_CPF;
    if (!rawCpf || typeof rawCpf !== 'string' || rawCpf.trim() === '') {
      throw new PreflightError(
        '[ERRO] TEST_CPF obrigatorio mas ausente ou vazio no .env.',
        'MISSING_CONFIG'
      );
    }
    const trimmed = rawCpf.trim();
    if (!/^\d{11}$/.test(trimmed)) {
      throw new PreflightError(
        '[ERRO] TEST_CPF no .env deve conter exatamente 11 digitos numericos.',
        'INVALID_CONFIG'
      );
    }
    childEnv.MAESTRO_TEST_CPF = trimmed;
  }

  if (needsPassword) {
    const rawPassword = env.TEST_PASSWORD;
    if (!rawPassword || typeof rawPassword !== 'string' || rawPassword.trim() === '') {
      throw new PreflightError(
        '[ERRO] TEST_PASSWORD obrigatorio mas ausente ou vazio no .env.',
        'MISSING_CONFIG'
      );
    }
    const trimmed = rawPassword.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      throw new PreflightError(
        '[ERRO] TEST_PASSWORD no .env deve conter exatamente seis digitos numericos.',
        'INVALID_CONFIG'
      );
    }
    childEnv.MAESTRO_TEST_PASSWORD = trimmed;
  }

  if (needsInvalidSmsCode) {
    const rawCode = env.INVALID_SMS_CODE;
    if (!rawCode || typeof rawCode !== 'string' || rawCode.trim() === '') {
      throw new PreflightError(
        '[ERRO] INVALID_SMS_CODE obrigatorio mas ausente ou vazio no .env.',
        'MISSING_CONFIG'
      );
    }
    const trimmed = rawCode.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      throw new PreflightError(
        '[ERRO] INVALID_SMS_CODE no .env deve conter exatamente seis digitos numericos.',
        'INVALID_CONFIG'
      );
    }
    childEnv.MAESTRO_INVALID_SMS_CODE = trimmed;
  }

  // Validação mandatória das configurações da API de OTP para o cenário 12 antes de iniciar a jornada
  if (needsOtpApi) {
    const rawUrl = env.OTP_API_BASE_URL;
    if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.trim() === '') {
      throw new PreflightError(
        '[ERRO] OTP_API_BASE_URL obrigatorio mas ausente ou vazio no .env.',
        'MISSING_CONFIG'
      );
    }
    const trimmedUrl = rawUrl.trim();
    if (!trimmedUrl.toLowerCase().startsWith('https://')) {
      throw new PreflightError(
        '[ERRO] OTP_API_BASE_URL deve utilizar o protocolo HTTPS.',
        'INVALID_CONFIG'
      );
    }
    if (trimmedUrl.includes('?') || trimmedUrl.includes('#')) {
      throw new PreflightError(
        '[ERRO] OTP_API_BASE_URL nao deve conter query string ou fragmento.',
        'INVALID_CONFIG'
      );
    }
    const cleanUrl = trimmedUrl.replace(/\/+$/, '');
    if (/\d{11}/.test(cleanUrl)) {
      throw new PreflightError(
        '[ERRO] OTP_API_BASE_URL nao deve conter CPF embutido na URL.',
        'INVALID_CONFIG'
      );
    }
    if (!cleanUrl.toLowerCase().endsWith('/signin-otp')) {
      throw new PreflightError(
        "[ERRO] OTP_API_BASE_URL deve terminar com o segmento '/signin-otp'.",
        'INVALID_CONFIG'
      );
    }
    try {
      const parsedUrl = new URL(cleanUrl);
      if (!parsedUrl.hostname || !parsedUrl.pathname.endsWith('/signin-otp')) {
        throw new Error();
      }
    } catch {
      throw new PreflightError(
        '[ERRO] OTP_API_BASE_URL possui formato de URL invalido.',
        'INVALID_CONFIG'
      );
    }
  }

  const extraArgs: string[] = [];

  // Parâmetro CLEAR_STATE (opção de execução não sensível via argumento CLI)
  extraArgs.push('-e', clearState ? 'CLEAR_STATE=true' : 'CLEAR_STATE=false');

  return {
    needsCpf,
    needsPassword,
    needsInvalidSmsCode,
    needsOtpApi,
    extraArgs,
    childEnv,
  };
}
