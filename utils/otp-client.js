/**
 * Cliente de Integração com a API de Homologação para OTP (SMS)
 *
 * Contrato:
 * - OTP_API_BASE_URL: Prefixo HTTPS terminado estritamente em /signin-otp (sem CPF, query ou fragmento).
 * - TEST_CPF: CPF de 11 dígitos da mesma conta sob teste no mobile.
 * - Endpoint: {OTP_API_BASE_URL}/{cleanCpf}
 * - Resposta esperada: HTTP 200, JSON contendo { "token": "XXXXXX" } (6 dígitos numéricos).
 *
 * Segurança:
 * - NUNCA registrar em console.log ou expor URL, CPF, corpo da resposta ou token.
 * - Mensagens de erro sanitizadas para evitar vazamento de credenciais ou infraestrutura interna.
 * - A atribuição em output.otpCode é volátil no fluxo, mas artefatos brutos do Maestro
 *   podem conter valores em commands.json / logs se avaliados.
 */

(function () {
  var baseUrl = (typeof OTP_API_BASE_URL !== 'undefined') ? String(OTP_API_BASE_URL).trim() :
                ((typeof env !== 'undefined' && env.OTP_API_BASE_URL) ? String(env.OTP_API_BASE_URL).trim() : '');

  var rawCpf = (typeof TEST_CPF !== 'undefined') ? String(TEST_CPF).trim() :
               ((typeof env !== 'undefined' && env.TEST_CPF) ? String(env.TEST_CPF).trim() : '');

  if (!baseUrl) {
    throw new Error('[OTP Client] OTP_API_BASE_URL nao configurada.');
  }

  if (!baseUrl.toLowerCase().startsWith('https://')) {
    throw new Error('[OTP Client] OTP_API_BASE_URL deve utilizar protocolo HTTPS.');
  }

  if (baseUrl.indexOf('?') !== -1 || baseUrl.indexOf('#') !== -1) {
    throw new Error('[OTP Client] OTP_API_BASE_URL nao deve conter query string ou fragmento.');
  }

  var normalizedBase = baseUrl.replace(/\/+$/, '');
  if (!normalizedBase.toLowerCase().endsWith('/signin-otp')) {
    throw new Error('[OTP Client] OTP_API_BASE_URL deve terminar com /signin-otp.');
  }

  if (!rawCpf) {
    throw new Error('[OTP Client] TEST_CPF nao configurado.');
  }

  var cleanCpf = rawCpf.replace(/\D/g, '');
  if (cleanCpf.length !== 11) {
    throw new Error('[OTP Client] TEST_CPF deve conter exatamente 11 digitos numericos.');
  }

  var requestUrl = normalizedBase + '/' + cleanCpf;

  var response;
  try {
    response = http.get(requestUrl);
  } catch (netErr) {
    var rawErr = '';
    try {
      rawErr = (netErr && (netErr.stack || netErr.message || '' + netErr)) ? String(netErr.stack || netErr.message || netErr).toLowerCase() : '';
    } catch (e) {
      rawErr = '';
    }

    var category = 'ERRO_NAO_CLASSIFICADO';

    if (rawErr.indexOf('is not defined') !== -1 || rawErr.indexOf('is not a function') !== -1 || (netErr instanceof ReferenceError) || (netErr instanceof TypeError)) {
      category = 'INCOMPATIBILIDADE_DE_RUNTIME';
    } else if (rawErr.indexOf('timeout') !== -1 || rawErr.indexOf('timed out') !== -1) {
      category = 'TIMEOUT';
    } else if (rawErr.indexOf('unknownhost') !== -1 || rawErr.indexOf('dns') !== -1 || rawErr.indexOf('name or service not known') !== -1 || rawErr.indexOf('unresolved') !== -1) {
      category = 'DNS';
    } else if (rawErr.indexOf('ssl') !== -1 || rawErr.indexOf('tls') !== -1 || rawErr.indexOf('cert') !== -1 || rawErr.indexOf('handshake') !== -1 || rawErr.indexOf('pkix') !== -1) {
      category = 'TLS';
    } else if (rawErr.indexOf('proxy') !== -1) {
      category = 'PROXY';
    } else if (rawErr.indexOf('refused') !== -1 || rawErr.indexOf('connectexception') !== -1 || rawErr.indexOf('connection reset') !== -1) {
      category = 'CONEXAO_RECUSADA';
    }

    throw new Error('[OTP Client] Falha de conexao com a API de homologacao (' + category + ').');
  }

  if (!response) {
    throw new Error('[OTP Client] Resposta nula recebida da API.');
  }

  if (response.status !== 200) {
    var status = (typeof response.status !== 'undefined') ? response.status : 'desconhecido';
    throw new Error('[OTP Client] Resposta inesperada da API (HTTP ' + status + ').');
  }

  if (!response.body) {
    throw new Error('[OTP Client] Resposta da API com corpo vazio.');
  }

  var data;
  try {
    if (typeof json === 'function') {
      data = json(response.body);
    } else {
      data = JSON.parse(response.body);
    }
  } catch (parseErr) {
    throw new Error('[OTP Client] Resposta da API nao contem JSON valido.');
  }

  if (!data || typeof data !== 'object' || data.token === undefined || data.token === null) {
    throw new Error('[OTP Client] Propriedade "token" ausente na resposta da API.');
  }

  var token = String(data.token).trim();

  if (!/^\d{6}$/.test(token)) {
    throw new Error('[OTP Client] Formato do token recebido e invalido (esperado exatamente 6 digitos).');
  }

  if (typeof output === 'undefined') {
    output = {};
  }

  output.otpCode = token;

  if (typeof console !== 'undefined' && console.log) {
    console.log('[OTP Client] Codigo de confirmacao obtido com sucesso da API de homologacao.');
  }
})();
