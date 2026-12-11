/**
 * runner/otp-client.mjs
 * Cliente HTTP reutilizável para consulta do código OTP de autenticação.
 */

export class OtpClientError extends Error {
  /**
   * @param {string} message - Mensagem descritiva sanitizada (sem dados sensíveis).
   * @param {object} [options]
   * @param {string} [options.category='Erro de comunicação'] - Categoria do erro.
   * @param {number|null} [options.status=null] - Código de status HTTP, quando disponível.
   */
  constructor(message, { category = 'Erro de comunicação', status = null } = {}) {
    super(message);
    this.name = 'OtpClientError';
    this.category = category;
    this.status = status;
  }
}

/**
 * Consulta o código OTP de homologação via requisição HTTP GET.
 *
 * @param {object} [options={}]
 * @param {string} [options.baseUrl] - URL base da API (padrão: process.env.OTP_API_BASE_URL).
 * @param {string} [options.cpf] - CPF do usuário de teste (padrão: process.env.TEST_CPF).
 * @param {number} [options.timeoutMs=15000] - Timeout total em milissegundos (padrão: 15s).
 * @param {typeof fetch} [options.fetchFn=fetch] - Função fetch para execução (permite injeção de mock).
 * @returns {Promise<string>} Token OTP de 6 dígitos numéricos com zeros à esquerda preservados.
 */
export async function getAuthenticationOtpCode(options = {}) {
  const baseUrl = 'baseUrl' in options ? options.baseUrl : process.env.OTP_API_BASE_URL;
  const cpf = 'cpf' in options ? options.cpf : process.env.TEST_CPF;
  const timeoutMs = options.timeoutMs ?? 15000;
  const fetchFn = options.fetchFn ?? fetch;

  // 1. Validação de OTP_API_BASE_URL
  if (!baseUrl || typeof baseUrl !== 'string' || baseUrl.trim() === '') {
    throw new OtpClientError('OTP_API_BASE_URL nao configurada.', {
      category: 'Configuração inválida',
      status: null,
    });
  }

  const rawUrl = baseUrl.trim();
  if (!rawUrl.toLowerCase().startsWith('https://')) {
    throw new OtpClientError('OTP_API_BASE_URL deve utilizar o protocolo HTTPS.', {
      category: 'Configuração inválida',
      status: null,
    });
  }

  if (rawUrl.includes('?') || rawUrl.includes('#')) {
    throw new OtpClientError('OTP_API_BASE_URL nao deve conter query string ou fragmento.', {
      category: 'Configuração inválida',
      status: null,
    });
  }

  const cleanUrl = rawUrl.replace(/\/+$/, '');

  if (/\d{11}/.test(cleanUrl)) {
    throw new OtpClientError('OTP_API_BASE_URL nao deve conter CPF embutido na URL.', {
      category: 'Configuração inválida',
      status: null,
    });
  }

  if (!cleanUrl.toLowerCase().endsWith('/signin-otp')) {
    throw new OtpClientError("OTP_API_BASE_URL deve terminar com o segmento '/signin-otp'.", {
      category: 'Configuração inválida',
      status: null,
    });
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(cleanUrl);
    if (!parsedUrl.hostname || !parsedUrl.pathname.endsWith('/signin-otp')) {
      throw new Error();
    }
  } catch {
    throw new OtpClientError('OTP_API_BASE_URL possui formato de URL invalido.', {
      category: 'Configuração inválida',
      status: null,
    });
  }

  // 2. Validação de TEST_CPF
  if (!cpf || typeof cpf !== 'string' || cpf.trim() === '') {
    throw new OtpClientError('TEST_CPF nao configurado.', {
      category: 'Configuração inválida',
      status: null,
    });
  }

  const cleanCpf = cpf.replace(/\D/g, '').trim();
  if (cleanCpf.length !== 11) {
    throw new OtpClientError('TEST_CPF deve conter exatamente 11 digitos numericos.', {
      category: 'Configuração inválida',
      status: null,
    });
  }

  const requestUrl = `${cleanUrl}/${cleanCpf}`;

  // 3. Execução da requisição com timeout abrangendo requisição e leitura da resposta
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('TIMEOUT_EXCEEDED'));
  }, timeoutMs);

  const abortPromise = new Promise((_, reject) => {
    controller.signal.addEventListener('abort', () => {
      reject(new Error('TIMEOUT_EXCEEDED'));
    });
  });

  let response;
  try {
    response = await Promise.race([
      fetchFn(requestUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        redirect: 'error',
        signal: controller.signal,
      }),
      abortPromise,
    ]);
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof OtpClientError) {
      throw err;
    }

    const isTimeout =
      timedOut ||
      controller.signal.aborted ||
      err.name === 'TimeoutError' ||
      err.name === 'AbortError' ||
      err.message?.includes('TIMEOUT_EXCEEDED');

    if (isTimeout) {
      throw new OtpClientError('Erro ao consultar a API de homologacao (Timeout).', {
        category: 'Timeout',
        status: null,
      });
    }

    if (err.message?.toLowerCase().includes('redirect')) {
      throw new OtpClientError('Erro ao consultar a API de homologacao (Redirecionamento rejeitado).', {
        category: 'Falha de conexão',
        status: null,
      });
    }

    throw new OtpClientError('Erro ao consultar a API de homologacao (Falha de comunicacao com a API de homologacao).', {
      category: 'Falha de conexão',
      status: null,
    });
  }

  // 4. Verificação de status HTTP e parsing do JSON
  let data;
  try {
    if (response.status !== 200) {
      throw new OtpClientError(`Erro ao consultar a API de homologacao (HTTP ${response.status}).`, {
        category: 'Status HTTP inválido',
        status: response.status,
      });
    }

    try {
      data = await Promise.race([response.json(), abortPromise]);
    } catch (jsonErr) {
      if (jsonErr instanceof OtpClientError) {
        throw jsonErr;
      }
      if (
        timedOut ||
        controller.signal.aborted ||
        jsonErr.name === 'TimeoutError' ||
        jsonErr.name === 'AbortError' ||
        jsonErr.message?.includes('TIMEOUT_EXCEEDED')
      ) {
        throw new OtpClientError('Erro ao consultar a API de homologacao (Timeout).', {
          category: 'Timeout',
          status: null,
        });
      }
      throw new OtpClientError('Resposta da API de homologacao contem JSON invalido.', {
        category: 'JSON inválido',
        status: response.status,
      });
    }

    if (timedOut || controller.signal.aborted) {
      throw new OtpClientError('Erro ao consultar a API de homologacao (Timeout).', {
        category: 'Timeout',
        status: null,
      });
    }
  } finally {
    clearTimeout(timer);
  }

  // 5. Validação da estrutura da resposta e do token
  if (!data || typeof data !== 'object') {
    throw new OtpClientError('Resposta nula recebida da API de homologacao.', {
      category: 'Resposta inválida',
      status: response.status,
    });
  }

  if (!('token' in data) || data.token === null || data.token === undefined || data.token === '') {
    throw new OtpClientError("Propriedade 'token' ausente na resposta da API de homologacao.", {
      category: 'Resposta inválida',
      status: response.status,
    });
  }

  if (typeof data.token !== 'string') {
    throw new OtpClientError('Formato do token recebido e invalido (esperado exatamente 6 digitos numericos).', {
      category: 'Resposta inválida',
      status: response.status,
    });
  }

  const trimmedToken = data.token.trim();
  if (!/^[0-9]{6}$/.test(trimmedToken)) {
    throw new OtpClientError('Formato do token recebido e invalido (esperado exatamente 6 digitos numericos).', {
      category: 'Resposta inválida',
      status: response.status,
    });
  }

  return trimmedToken;
}
