/**
 * runner/validate-otp.mjs
 * Ponto de entrada para validação real da integração HTTP via Node.js.
 * Execução pela responsável: node --env-file=.env runner/validate-otp.mjs
 */

import { getAuthenticationOtpCode, OtpClientError } from './otp-client.mjs';

async function main() {
  const startTime = performance.now();

  try {
    const token = await getAuthenticationOtpCode();
    const durationMs = Math.round(performance.now() - startTime);

    if (!token) {
      throw new OtpClientError('Token nao retornado.', {
        category: 'Resposta inválida',
        status: null,
      });
    }

    console.log('Resultado: Sucesso');
    console.log(`Duração: ${durationMs}ms`);
    console.log('Status HTTP: 200');
  } catch (err) {
    const durationMs = Math.round(performance.now() - startTime);
    const category = err instanceof OtpClientError && err.category ? err.category : 'Erro desconhecido';
    const status =
      err instanceof OtpClientError && err.status !== null && err.status !== undefined
        ? err.status
        : 'N/A';

    console.log('Resultado: Falha');
    console.log(`Duração: ${durationMs}ms`);
    console.log(`Categoria de erro: ${category}`);
    console.log(`Status HTTP: ${status}`);
    process.exitCode = 1;
  }
}

main();
