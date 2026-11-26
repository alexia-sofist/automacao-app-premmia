/**
 * Gerador Dinâmico de CPF (Válido e Inválido)
 *
 * Aplica o algoritmo oficial do Módulo 11 (Receita Federal do Brasil) para calcular
 * os dígitos verificadores legítimos a partir de uma base de 9 dígitos.
 * - Massa Válida: Concatena os DVs legítimos (DV1 e DV2).
 * - Massa Inválida: Concatena DVs intencionalmente corrompidos: (DV + 1) % 10.
 *
 * Reprodutibilidade e Rastreabilidade:
 * - A seed é capturada e normalizada uma única vez por execução.
 * - Preserva explicitamente a seed 0.
 * - Sementes ausentes ou inválidas utilizam o timestamp numérico atual.
 * - Uma mesma seed produz rigorosamente o mesmo CPF válido e inválido.
 * - Compatibilidade integral com as propriedades consumidas pelo Cenário 04.
 *
 * Segurança:
 * - CPFs matematicamente válidos NÃO são registrados em logs permanentes.
 */

function resolveSeed(seed) {
  if (typeof seed === 'number' && !isNaN(seed) && isFinite(seed)) {
    return Math.floor(seed);
  }
  if (typeof seed === 'string' && seed.trim() !== '' && !isNaN(Number(seed)) && isFinite(Number(seed))) {
    return Math.floor(Number(seed));
  }
  return Date.now();
}

function buildCpfData(raw) {
  var formatted = raw.substring(0, 3) + '.' +
                  raw.substring(3, 6) + '.' +
                  raw.substring(6, 9) + '-' +
                  raw.substring(9, 11);

  var regexPattern = '^' + raw.substring(0, 3) + '\\.' +
                           raw.substring(3, 6) + '\\.' +
                           raw.substring(6, 9) + '-' +
                           raw.substring(9, 11) + '$';

  return {
    raw: raw,
    formatted: formatted,
    regex: regexPattern
  };
}

function generateCpfs(seedInput) {
  var resolvedSeed = resolveSeed(seedInput);
  var current = Math.abs(resolvedSeed);
  var baseDigits = [];

  for (var i = 0; i < 9; i++) {
    current = (current * 9301 + 49297) % 233280;
    baseDigits.push(Math.floor((current / 233280) * 9) + 1);
  }

  // Previne caso excepcional de todos os 9 dígitos base idênticos
  var allSame = true;
  for (var j = 1; j < 9; j++) {
    if (baseDigits[j] !== baseDigits[0]) {
      allSame = false;
      break;
    }
  }
  if (allSame) {
    baseDigits[0] = (baseDigits[0] % 9) + 1;
  }

  // 1º Dígito Verificador (DV1) - Módulo 11
  var sum1 = 0;
  for (var k = 0; k < 9; k++) {
    sum1 += baseDigits[k] * (10 - k);
  }
  var rest1 = sum1 % 11;
  var validDv1 = rest1 < 2 ? 0 : 11 - rest1;

  // 2º Dígito Verificador (DV2) - Módulo 11
  var sum2 = 0;
  for (var m = 0; m < 9; m++) {
    sum2 += baseDigits[m] * (11 - m);
  }
  sum2 += validDv1 * 2;
  var rest2 = sum2 % 11;
  var validDv2 = rest2 < 2 ? 0 : 11 - rest2;

  // Corrupção determinística dos DVs para a massa inválida
  var invalidDv1 = (validDv1 + 1) % 10;
  var invalidDv2 = (validDv2 + 1) % 10;

  var validRaw = baseDigits.concat([validDv1, validDv2]).join('');
  var invalidRaw = baseDigits.concat([invalidDv1, invalidDv2]).join('');

  return {
    seed: resolvedSeed,
    valid: buildCpfData(validRaw),
    invalid: buildCpfData(invalidRaw)
  };
}

var initialSeed = (typeof output !== 'undefined' && output.testSeed !== undefined) ? output.testSeed : undefined;
var generated = generateCpfs(initialSeed);

if (typeof output === 'undefined') {
  output = {};
}

output.testData = {
  seed: generated.seed,
  // Propriedades para CPF Inválido (Cenário 04)
  invalidCpfRaw: generated.invalid.raw,
  invalidCpfFormatted: generated.invalid.formatted,
  invalidCpfRegex: generated.invalid.regex,
  // Propriedades para CPF Válido (Cenário 05)
  validCpfRaw: generated.valid.raw,
  validCpfFormatted: generated.valid.formatted,
  validCpfRegex: generated.valid.regex
};

if (typeof console !== 'undefined' && console.log) {
  console.log('[CPF Generator] Massas geradas com sucesso para Seed: ' + generated.seed);
}
