/**
 * runner/otp-client.test.mjs
 * Testes unitários para o cliente HTTP de consulta ao OTP.
 * Execução: node --test runner/otp-client.test.mjs
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getAuthenticationOtpCode, OtpClientError } from './otp-client.mjs';

const VALID_BASE_URL = 'https://api.example.com/signin-otp';
const VALID_CPF = '12345678901';

const neverCalledFetch = async () => {
  throw new Error('fetch não deveria ser executado');
};

describe('Resposta válida com preservação de zero à esquerda', () => {
  it('deve retornar o token preservando zero à esquerda (ex: 012345)', async () => {
    const mockFetch = async () => ({
      status: 200,
      json: async () => ({ token: '012345' }),
    });

    const token = await getAuthenticationOtpCode({
      baseUrl: VALID_BASE_URL,
      cpf: VALID_CPF,
      fetchFn: mockFetch,
    });

    assert.strictEqual(typeof token, 'string');
    assert.strictEqual(token, '012345');
    assert.strictEqual(token.length, 6);
  });

  it('deve retornar o token preservando múltiplos zeros à esquerda (ex: 000123)', async () => {
    const mockFetch = async () => ({
      status: 200,
      json: async () => ({ token: '000123' }),
    });

    const token = await getAuthenticationOtpCode({
      baseUrl: VALID_BASE_URL,
      cpf: VALID_CPF,
      fetchFn: mockFetch,
    });

    assert.strictEqual(token, '000123');
  });

  it('deve retornar token de 6 dígitos sem zeros à esquerda (ex: 987654)', async () => {
    const mockFetch = async () => ({
      status: 200,
      json: async () => ({ token: '987654' }),
    });

    const token = await getAuthenticationOtpCode({
      baseUrl: VALID_BASE_URL,
      cpf: VALID_CPF,
      fetchFn: mockFetch,
    });

    assert.strictEqual(token, '987654');
  });

  it('deve remover espaços em branco ao redor do token válido', async () => {
    const mockFetch = async () => ({
      status: 200,
      json: async () => ({ token: '  012345  ' }),
    });

    const token = await getAuthenticationOtpCode({
      baseUrl: VALID_BASE_URL,
      cpf: VALID_CPF,
      fetchFn: mockFetch,
    });

    assert.strictEqual(token, '012345');
  });

  it('deve realizar uma única requisição GET com parâmetros e headers corretos', async () => {
    let callCount = 0;
    let capturedUrl = null;
    let capturedOptions = null;

    const mockFetch = async (url, options) => {
      callCount += 1;
      capturedUrl = url;
      capturedOptions = options;
      return {
        status: 200,
        json: async () => ({ token: '654321' }),
      };
    };

    const token = await getAuthenticationOtpCode({
      baseUrl: VALID_BASE_URL,
      cpf: VALID_CPF,
      fetchFn: mockFetch,
    });

    assert.strictEqual(token, '654321');
    assert.strictEqual(callCount, 1);
    assert.strictEqual(capturedUrl, `${VALID_BASE_URL}/${VALID_CPF}`);
    assert.strictEqual(capturedOptions.method, 'GET');
    assert.strictEqual(capturedOptions.redirect, 'error');
    assert.strictEqual(capturedOptions.headers.Accept, 'application/json');
    assert.ok(capturedOptions.signal, 'AbortSignal deve estar presente na requisição');
  });
});

describe('Configuração inválida', () => {
  it('deve rejeitar quando OTP_API_BASE_URL não está configurada', async () => {
    for (const emptyVal of [undefined, null, '', '   ']) {
      await assert.rejects(
        () =>
          getAuthenticationOtpCode({
            baseUrl: emptyVal,
            cpf: VALID_CPF,
            fetchFn: neverCalledFetch,
          }),
        (err) => {
          assert.ok(err instanceof OtpClientError);
          assert.strictEqual(err.category, 'Configuração inválida');
          assert.strictEqual(err.message, 'OTP_API_BASE_URL nao configurada.');
          return true;
        }
      );
    }
  });

  it('deve rejeitar quando OTP_API_BASE_URL não utiliza HTTPS', async () => {
    await assert.rejects(
      () =>
        getAuthenticationOtpCode({
          baseUrl: 'http://api.example.com/signin-otp',
          cpf: VALID_CPF,
          fetchFn: neverCalledFetch,
        }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'Configuração inválida');
        assert.strictEqual(err.message, 'OTP_API_BASE_URL deve utilizar o protocolo HTTPS.');
        return true;
      }
    );
  });

  it('deve rejeitar quando OTP_API_BASE_URL contém query string', async () => {
    await assert.rejects(
      () =>
        getAuthenticationOtpCode({
          baseUrl: 'https://api.example.com/signin-otp?param=1',
          cpf: VALID_CPF,
          fetchFn: neverCalledFetch,
        }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'Configuração inválida');
        assert.strictEqual(err.message, 'OTP_API_BASE_URL nao deve conter query string ou fragmento.');
        return true;
      }
    );
  });

  it('deve rejeitar quando OTP_API_BASE_URL contém fragmento', async () => {
    await assert.rejects(
      () =>
        getAuthenticationOtpCode({
          baseUrl: 'https://api.example.com/signin-otp#fragment',
          cpf: VALID_CPF,
          fetchFn: neverCalledFetch,
        }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'Configuração inválida');
        assert.strictEqual(err.message, 'OTP_API_BASE_URL nao deve conter query string ou fragmento.');
        return true;
      }
    );
  });

  it("deve rejeitar quando OTP_API_BASE_URL não termina com '/signin-otp'", async () => {
    await assert.rejects(
      () =>
        getAuthenticationOtpCode({
          baseUrl: 'https://api.example.com/v1/auth',
          cpf: VALID_CPF,
          fetchFn: neverCalledFetch,
        }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'Configuração inválida');
        assert.strictEqual(err.message, "OTP_API_BASE_URL deve terminar com o segmento '/signin-otp'.");
        return true;
      }
    );
  });

  it('deve aceitar trailing slash em OTP_API_BASE_URL', async () => {
    const mockFetch = async (url) => {
      assert.strictEqual(url, `${VALID_BASE_URL}/${VALID_CPF}`);
      return {
        status: 200,
        json: async () => ({ token: '112233' }),
      };
    };

    const token = await getAuthenticationOtpCode({
      baseUrl: 'https://api.example.com/signin-otp/',
      cpf: VALID_CPF,
      fetchFn: mockFetch,
    });
    assert.strictEqual(token, '112233');
  });

  it('deve rejeitar quando OTP_API_BASE_URL contém CPF de 11 dígitos embutido', async () => {
    const urlsWithCpf = [
      'https://api.example.com/signin-otp/12345678901',
      'https://api.example.com/12345678901/signin-otp',
    ];

    for (const baseUrlWithCpf of urlsWithCpf) {
      await assert.rejects(
        () =>
          getAuthenticationOtpCode({
            baseUrl: baseUrlWithCpf,
            cpf: VALID_CPF,
            fetchFn: neverCalledFetch,
          }),
        (err) => {
          assert.ok(err instanceof OtpClientError);
          assert.strictEqual(err.category, 'Configuração inválida');
          assert.strictEqual(err.message, 'OTP_API_BASE_URL nao deve conter CPF embutido na URL.');
          return true;
        }
      );
    }
  });

  it('deve rejeitar quando OTP_API_BASE_URL possui formato de URL inválido', async () => {
    const invalidUrls = ['https:///signin-otp', 'https://[invalid-url/signin-otp'];
    for (const invalidUrl of invalidUrls) {
      await assert.rejects(
        () =>
          getAuthenticationOtpCode({
            baseUrl: invalidUrl,
            cpf: VALID_CPF,
            fetchFn: neverCalledFetch,
          }),
        (err) => {
          assert.ok(err instanceof OtpClientError);
          assert.strictEqual(err.category, 'Configuração inválida');
          assert.strictEqual(err.message, 'OTP_API_BASE_URL possui formato de URL invalido.');
          return true;
        }
      );
    }
  });

  it('deve rejeitar quando TEST_CPF não está configurado', async () => {
    for (const emptyCpf of [undefined, null, '', '   ']) {
      await assert.rejects(
        () =>
          getAuthenticationOtpCode({
            baseUrl: VALID_BASE_URL,
            cpf: emptyCpf,
            fetchFn: neverCalledFetch,
          }),
        (err) => {
          assert.ok(err instanceof OtpClientError);
          assert.strictEqual(err.category, 'Configuração inválida');
          assert.strictEqual(err.message, 'TEST_CPF nao configurado.');
          return true;
        }
      );
    }
  });

  it('deve rejeitar quando TEST_CPF não contém exatamente 11 dígitos numéricos', async () => {
    const invalidCpfs = ['123', '1234567890', '123456789012', 'abcdefghijk', '123.456.78-9'];
    for (const invalidCpf of invalidCpfs) {
      await assert.rejects(
        () =>
          getAuthenticationOtpCode({
            baseUrl: VALID_BASE_URL,
            cpf: invalidCpf,
            fetchFn: neverCalledFetch,
          }),
        (err) => {
          assert.ok(err instanceof OtpClientError);
          assert.strictEqual(err.category, 'Configuração inválida');
          assert.strictEqual(err.message, 'TEST_CPF deve conter exatamente 11 digitos numericos.');
          return true;
        }
      );
    }
  });

  it('deve aceitar TEST_CPF formatado com pontuação e normalizar para 11 dígitos', async () => {
    let requestedUrl = null;
    const mockFetch = async (url) => {
      requestedUrl = url;
      return {
        status: 200,
        json: async () => ({ token: '778899' }),
      };
    };

    const token = await getAuthenticationOtpCode({
      baseUrl: VALID_BASE_URL,
      cpf: ' 123.456.789-01 ',
      fetchFn: mockFetch,
    });

    assert.strictEqual(token, '778899');
    assert.strictEqual(requestedUrl, `${VALID_BASE_URL}/12345678901`);
  });
});

describe('Token ausente ou inválido', () => {
  it('deve rejeitar resposta nula ou que não seja objeto', async () => {
    for (const rawResponse of [null, undefined, 'string-response', 12345, true]) {
      const mockFetch = async () => ({
        status: 200,
        json: async () => rawResponse,
      });

      await assert.rejects(
        () => getAuthenticationOtpCode({ baseUrl: VALID_BASE_URL, cpf: VALID_CPF, fetchFn: mockFetch }),
        (err) => {
          assert.ok(err instanceof OtpClientError);
          assert.strictEqual(err.category, 'Resposta inválida');
          assert.strictEqual(err.status, 200);
          assert.strictEqual(err.message, 'Resposta nula recebida da API de homologacao.');
          return true;
        }
      );
    }
  });

  it("deve rejeitar quando a propriedade 'token' está ausente na resposta", async () => {
    const mockFetch = async () => ({
      status: 200,
      json: async () => ({ otherProp: 'value' }),
    });

    await assert.rejects(
      () => getAuthenticationOtpCode({ baseUrl: VALID_BASE_URL, cpf: VALID_CPF, fetchFn: mockFetch }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'Resposta inválida');
        assert.strictEqual(err.status, 200);
        assert.strictEqual(err.message, "Propriedade 'token' ausente na resposta da API de homologacao.");
        return true;
      }
    );
  });

  it("deve rejeitar quando a propriedade 'token' é nula, indefinida ou vazia", async () => {
    for (const emptyToken of [null, undefined, '', '   ']) {
      const mockFetch = async () => ({
        status: 200,
        json: async () => ({ token: emptyToken }),
      });

      await assert.rejects(
        () => getAuthenticationOtpCode({ baseUrl: VALID_BASE_URL, cpf: VALID_CPF, fetchFn: mockFetch }),
        (err) => {
          assert.ok(err instanceof OtpClientError);
          assert.strictEqual(err.category, 'Resposta inválida');
          assert.strictEqual(err.status, 200);
          assert.ok(
            err.message === "Propriedade 'token' ausente na resposta da API de homologacao." ||
            err.message === 'Formato do token recebido e invalido (esperado exatamente 6 digitos numericos).'
          );
          return true;
        }
      );
    }
  });

  it('deve rejeitar quando a propriedade token não for string (ex: número)', async () => {
    const mockFetch = async () => ({
      status: 200,
      json: async () => ({ token: 123456 }),
    });

    await assert.rejects(
      () => getAuthenticationOtpCode({ baseUrl: VALID_BASE_URL, cpf: VALID_CPF, fetchFn: mockFetch }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'Resposta inválida');
        assert.strictEqual(err.status, 200);
        assert.strictEqual(err.message, 'Formato do token recebido e invalido (esperado exatamente 6 digitos numericos).');
        return true;
      }
    );
  });

  it('deve rejeitar quando token tem tamanho diferente de 6 dígitos ou caracteres não numéricos', async () => {
    const invalidTokens = ['1', '12345', '1234567', 'abcdef', '12345a', '12-345'];
    for (const token of invalidTokens) {
      const mockFetch = async () => ({
        status: 200,
        json: async () => ({ token }),
      });

      await assert.rejects(
        () => getAuthenticationOtpCode({ baseUrl: VALID_BASE_URL, cpf: VALID_CPF, fetchFn: mockFetch }),
        (err) => {
          assert.ok(err instanceof OtpClientError);
          assert.strictEqual(err.category, 'Resposta inválida');
          assert.strictEqual(err.status, 200);
          assert.strictEqual(err.message, 'Formato do token recebido e invalido (esperado exatamente 6 digitos numericos).');
          return true;
        }
      );
    }
  });
});

describe('JSON inválido', () => {
  it('deve rejeitar com categoria JSON inválido quando o corpo não for JSON válido', async () => {
    const mockFetch = async () => ({
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON at position 0');
      },
    });

    await assert.rejects(
      () => getAuthenticationOtpCode({ baseUrl: VALID_BASE_URL, cpf: VALID_CPF, fetchFn: mockFetch }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'JSON inválido');
        assert.strictEqual(err.status, 200);
        assert.strictEqual(err.message, 'Resposta da API de homologacao contem JSON invalido.');
        return true;
      }
    );
  });
});

describe('Status HTTP diferente de 200', () => {
  it('deve rejeitar respostas com status HTTP 400', async () => {
    const mockFetch = async () => ({
      status: 400,
      json: async () => ({ error: 'Bad Request' }),
    });

    await assert.rejects(
      () => getAuthenticationOtpCode({ baseUrl: VALID_BASE_URL, cpf: VALID_CPF, fetchFn: mockFetch }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'Status HTTP inválido');
        assert.strictEqual(err.status, 400);
        assert.strictEqual(err.message, 'Erro ao consultar a API de homologacao (HTTP 400).');
        return true;
      }
    );
  });

  it('deve rejeitar respostas com status HTTP 404', async () => {
    const mockFetch = async () => ({
      status: 404,
      json: async () => ({ error: 'Not Found' }),
    });

    await assert.rejects(
      () => getAuthenticationOtpCode({ baseUrl: VALID_BASE_URL, cpf: VALID_CPF, fetchFn: mockFetch }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'Status HTTP inválido');
        assert.strictEqual(err.status, 404);
        assert.strictEqual(err.message, 'Erro ao consultar a API de homologacao (HTTP 404).');
        return true;
      }
    );
  });

  it('deve rejeitar respostas com status HTTP 500', async () => {
    const mockFetch = async () => ({
      status: 500,
      json: async () => ({ error: 'Internal Server Error' }),
    });

    await assert.rejects(
      () => getAuthenticationOtpCode({ baseUrl: VALID_BASE_URL, cpf: VALID_CPF, fetchFn: mockFetch }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'Status HTTP inválido');
        assert.strictEqual(err.status, 500);
        assert.strictEqual(err.message, 'Erro ao consultar a API de homologacao (HTTP 500).');
        return true;
      }
    );
  });

  it('deve rejeitar respostas com status HTTP 503', async () => {
    const mockFetch = async () => ({
      status: 503,
      json: async () => ({ error: 'Service Unavailable' }),
    });

    await assert.rejects(
      () => getAuthenticationOtpCode({ baseUrl: VALID_BASE_URL, cpf: VALID_CPF, fetchFn: mockFetch }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'Status HTTP inválido');
        assert.strictEqual(err.status, 503);
        assert.strictEqual(err.message, 'Erro ao consultar a API de homologacao (HTTP 503).');
        return true;
      }
    );
  });
});

describe('Timeout e falha de conexão', () => {
  it('deve rejeitar por timeout quando a requisição exceder o tempo limite', async () => {
    const mockFetch = (_url, { signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => {
          const timeoutErr = new Error('The operation was aborted due to timeout');
          timeoutErr.name = 'TimeoutError';
          reject(timeoutErr);
        });
      });

    await assert.rejects(
      () =>
        getAuthenticationOtpCode({
          baseUrl: VALID_BASE_URL,
          cpf: VALID_CPF,
          timeoutMs: 30,
          fetchFn: mockFetch,
        }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'Timeout');
        assert.strictEqual(err.status, null);
        assert.strictEqual(err.message, 'Erro ao consultar a API de homologacao (Timeout).');
        return true;
      }
    );
  });

  it('deve rejeitar por timeout quando a leitura do corpo (json) exceder o tempo limite', async () => {
    const mockFetch = async () => ({
      status: 200,
      json: () =>
        new Promise((resolve) => {
          setTimeout(() => resolve({ token: '123456' }), 200);
        }),
    });

    await assert.rejects(
      () =>
        getAuthenticationOtpCode({
          baseUrl: VALID_BASE_URL,
          cpf: VALID_CPF,
          timeoutMs: 30,
          fetchFn: mockFetch,
        }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'Timeout');
        assert.strictEqual(err.status, null);
        assert.strictEqual(err.message, 'Erro ao consultar a API de homologacao (Timeout).');
        return true;
      }
    );
  });

  it('deve rejeitar por falha de conexão quando fetch lançar erro de rede', async () => {
    const mockFetch = async () => {
      throw new TypeError('fetch failed');
    };

    await assert.rejects(
      () => getAuthenticationOtpCode({ baseUrl: VALID_BASE_URL, cpf: VALID_CPF, fetchFn: mockFetch }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'Falha de conexão');
        assert.strictEqual(err.status, null);
        assert.strictEqual(err.message, 'Erro ao consultar a API de homologacao (Falha de comunicacao com a API de homologacao).');
        return true;
      }
    );
  });

  it('deve rejeitar quando ocorrer redirecionamento HTTP', async () => {
    const mockFetch = async () => {
      throw new TypeError('Failed to fetch: redirect mode is set to error');
    };

    await assert.rejects(
      () => getAuthenticationOtpCode({ baseUrl: VALID_BASE_URL, cpf: VALID_CPF, fetchFn: mockFetch }),
      (err) => {
        assert.ok(err instanceof OtpClientError);
        assert.strictEqual(err.category, 'Falha de conexão');
        assert.strictEqual(err.status, null);
        assert.strictEqual(err.message, 'Erro ao consultar a API de homologacao (Redirecionamento rejeitado).');
        return true;
      }
    );
  });
});

describe('Ausência de exposição de dados sensíveis nas mensagens de erro', () => {
  const SENSITIVE_CPF = '98765432109';
  const SENSITIVE_URL = 'https://auth-secret.internal.company.com/signin-otp';
  const SENSITIVE_TOKEN = '084219';
  const SENSITIVE_SECRET = 'api-key-secret-token-super-confidential';

  function assertNoSensitiveData(err) {
    const message = err.message || '';
    const stack = err.stack || '';
    const serialized = JSON.stringify(err);

    assert.doesNotMatch(message, new RegExp(SENSITIVE_CPF), 'Mensagem de erro não deve conter o CPF');
    assert.doesNotMatch(message, new RegExp('auth-secret\\.internal\\.company\\.com'), 'Mensagem de erro não deve conter a URL do host');
    assert.doesNotMatch(message, new RegExp(SENSITIVE_TOKEN), 'Mensagem de erro não deve conter o token OTP');
    assert.doesNotMatch(message, new RegExp(SENSITIVE_SECRET), 'Mensagem de erro não deve conter segredos');

    assert.doesNotMatch(stack, new RegExp(SENSITIVE_CPF), 'Stack trace não deve conter o CPF');
    assert.doesNotMatch(stack, new RegExp(SENSITIVE_SECRET), 'Stack trace não deve conter segredos');

    assert.ok(!serialized.includes(SENSITIVE_CPF), 'Propriedades serializadas do erro não devem conter o CPF');
    assert.ok(!serialized.includes(SENSITIVE_SECRET), 'Propriedades serializadas do erro não devem conter segredos');
  }

  it('não deve expor dados sensíveis em erro HTTP 500 com corpo simulado confidencial', async () => {
    const mockFetch = async () => ({
      status: 500,
      json: async () => ({
        secret: SENSITIVE_SECRET,
        cpf: SENSITIVE_CPF,
        token: SENSITIVE_TOKEN,
      }),
    });

    try {
      await getAuthenticationOtpCode({
        baseUrl: SENSITIVE_URL,
        cpf: SENSITIVE_CPF,
        fetchFn: mockFetch,
      });
      assert.fail('Deveria ter lançado erro');
    } catch (err) {
      assertNoSensitiveData(err);
    }
  });

  it('não deve expor dados sensíveis em falha de conexão de rede', async () => {
    const mockFetch = async () => {
      const netErr = new TypeError(`fetch failed to connect to ${SENSITIVE_URL}/${SENSITIVE_CPF}`);
      throw netErr;
    };

    try {
      await getAuthenticationOtpCode({
        baseUrl: SENSITIVE_URL,
        cpf: SENSITIVE_CPF,
        fetchFn: mockFetch,
      });
      assert.fail('Deveria ter lançado erro');
    } catch (err) {
      assertNoSensitiveData(err);
    }
  });

  it('não deve expor dados sensíveis em erro de timeout', async () => {
    const mockFetch = (_url, { signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => {
          const timeoutErr = new Error(`Timeout request for ${SENSITIVE_CPF}`);
          timeoutErr.name = 'TimeoutError';
          reject(timeoutErr);
        });
      });

    try {
      await getAuthenticationOtpCode({
        baseUrl: SENSITIVE_URL,
        cpf: SENSITIVE_CPF,
        timeoutMs: 20,
        fetchFn: mockFetch,
      });
      assert.fail('Deveria ter lançado erro');
    } catch (err) {
      assertNoSensitiveData(err);
    }
  });

  it('não deve expor dados sensíveis em erro de JSON inválido', async () => {
    const mockFetch = async () => ({
      status: 200,
      json: async () => {
        throw new SyntaxError(`Malformed response containing ${SENSITIVE_SECRET}`);
      },
    });

    try {
      await getAuthenticationOtpCode({
        baseUrl: SENSITIVE_URL,
        cpf: SENSITIVE_CPF,
        fetchFn: mockFetch,
      });
      assert.fail('Deveria ter lançado erro');
    } catch (err) {
      assertNoSensitiveData(err);
    }
  });

  it('não deve expor dados sensíveis em erro de token ausente ou inválido', async () => {
    const mockFetch = async () => ({
      status: 200,
      json: async () => ({
        token: 'invalid_abc',
        secret: SENSITIVE_SECRET,
        cpf: SENSITIVE_CPF,
      }),
    });

    try {
      await getAuthenticationOtpCode({
        baseUrl: SENSITIVE_URL,
        cpf: SENSITIVE_CPF,
        fetchFn: mockFetch,
      });
      assert.fail('Deveria ter lançado erro');
    } catch (err) {
      assertNoSensitiveData(err);
    }
  });
});
