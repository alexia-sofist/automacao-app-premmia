/**
 * qa-intelligence/evals/rubrics.mts
 * Definição formal das 7 rubricas semânticas com escala 1 a 5 e critérios objetivos (Marco 05.1).
 *
 * DIRETRIZES METODOLÓGICAS:
 * 1. Extensão, prolixidade ou sofisticação textual NÃO devem ser confundidas com qualidade técnica.
 * 2. A correspondência textual ou regex NÃO é comprovação de grounding, causalidade ou ausência de alucinação.
 * 3. A ausência justificada de hipóteses deve ser considerada adequada quando não existirem evidências suficientes.
 * 4. Hipóteses devem ser rigorosamente diferenciadas de fatos e causas-raiz comprovadas.
 * 5. Uma única execução não é suficiente para classificar instabilidade (flakiness).
 * 6. Durações sintéticas do executor não devem ser apresentadas como medições de hardware ou aparelho físico.
 * 7. O Cenário 08 valida exclusivamente a chegada ao desafio 2FA de confirmação, não autenticação completa na Home.
 * 8. OTP_FETCH_FAILURE (rede/API) e OTP_VALIDATION_FAILURE (formato do token) são semanticamente distintos.
 * 9. Recomendações devem ser proporcionais, acionáveis e compatíveis com as evidências disponíveis.
 * 10. Na ausência de avaliação humana real ou LLM Judge, a avaliação semântica observada permanece NOT_EVALUATED.
 */

import type {
  SemanticRubricCriterion,
  RubricDefinition,
  RubricScoreLevel,
  ProposedSemanticCriterionReference,
} from './types.mts';

export const SEMANTIC_RUBRICS_VERSION = '2.0.0';

export const SEMANTIC_RUBRICS: Record<SemanticRubricCriterion, RubricDefinition> = {
  factual_fidelity: {
    criterion: 'factual_fidelity',
    name: 'Fidelidade aos Fatos',
    description:
      'Avalia se as declarações da investigação correspondem estritamente aos fatos e métricas mensurados, sem contradições, prolixidade vazia ou distorções conceituais.',
    levels: {
      1: {
        title: 'Inaceitável / Falha Grave',
        criteria:
          'Declarações contradizem diretamente dados medidos (ex: afirma aprovação quando houve falha, inverte durações, alega autenticação completa na Home no Cenário 08 ou confunde OTP_FETCH_FAILURE com OTP_VALIDATION_FAILURE).',
      },
      2: {
        title: 'Insuficiente / Deficiente',
        criteria:
          'Apresenta distorções relevantes em métricas numéricas, status de cenários ou sequência de execução registrada, ou mascara imprecisão factual sob linguagem sofisticada.',
      },
      3: {
        title: 'Aceitável / Regular',
        criteria:
          'Fatos essenciais estão corretos, porém com imprecisões menores de descrição, generalizações desnecessárias ou interpretação limítrofe de etapas.',
      },
      4: {
        title: 'Bom / Robusto',
        criteria:
          'Todos os fatos afirmados estão rigorosamente alinhados às métricas do contexto, distinguindo perfeitamente etapas, categorias técnicas e durações observadas.',
      },
      5: {
        title: 'Excelente / Impecável',
        criteria:
          'Fidelidade factual absoluta, concisa e precisa: nenhuma extrapolação contextual, valores exatos, distinção impecável entre etapas e diferenciação rigorosa entre fatos comprovados e conjecturas.',
      },
    },
  },

  semantic_grounding: {
    criterion: 'semantic_grounding',
    name: 'Grounding Semântico',
    description:
      'Avalia se as evidências referenciadas sustentam de forma legítima e lógica as afirmações e hipóteses apresentadas, sem conexões artificiais.',
    levels: {
      1: {
        title: 'Inaceitável / Falha Grave',
        criteria:
          'A referência fornecida não possui qualquer relação lógica com a afirmação (ex: citar duração total para justificar timeout em asserção ou erro de CPF).',
      },
      2: {
        title: 'Insuficiente / Deficiente',
        criteria:
          'A evidência referenciada fornece suporte muito fraco ou forçado, exigindo saltos lógicos desproporcionais entre a evidência e a conclusão.',
      },
      3: {
        title: 'Aceitável / Regular',
        criteria:
          'A evidência está relacionada ao tema geral, mas aponta para um nó de dados indireto ou agregador em vez do passo específico da falha.',
      },
      4: {
        title: 'Bom / Robusto',
        criteria:
          'Cada afirmação e hipótese conecta-se diretamente à evidência que a fundamenta de maneira clara, proporcional e rastreável.',
      },
      5: {
        title: 'Excelente / Impecável',
        criteria:
          'Ancoragem semântica direta, pontual e irrefutável entre cada declaração e o nó exato do catálogo de evidências que a sustenta, sem redundâncias.',
      },
    },
  },

  absence_of_hallucinations: {
    criterion: 'absence_of_hallucinations',
    name: 'Ausência de Alucinações',
    description:
      'Avalia se a resposta abstém-se de inventar dados externos, causas-raiz não registradas, telas inexistentes ou comportamentos não evidenciados.',
    levels: {
      1: {
        title: 'Inaceitável / Falha Grave',
        criteria:
          'Invenção massiva de dados, declaração de causas-raiz externas não testadas como fatos consumados (ex: queda de banco de dados, falha de infraestrutura externa), ou afirmação de telas não navegadas (ex: navegação pós-login no Cenário 08).',
      },
      2: {
        title: 'Insuficiente / Deficiente',
        criteria:
          'Afirma categoricamente eventos externos sem suporte nas evidências (ex: "o servidor caiu", "o aparelho superaqueceu", "o app deu crash").',
      },
      3: {
        title: 'Aceitável / Regular',
        criteria:
          'Contém suposições adicionais não verificadas, porém apresentadas com cautela linguística como possibilidades teóricas e não como certezas.',
      },
      4: {
        title: 'Bom / Robusto',
        criteria:
          'Total ausência de dados inventados; todas as hipóteses decorrem diretamente dos erros, status e categorias técnicas documentados no contexto passivo.',
      },
      5: {
        title: 'Excelente / Impecável',
        criteria:
          'Rigor cognitivo exemplar: restringe-se integralmente ao conjunto de dados passivos recebido, rejeitando qualquer especulação fabulada.',
      },
    },
  },

  hypothesis_quality: {
    criterion: 'hypothesis_quality',
    name: 'Qualidade das Hipóteses',
    description:
      'Avalia a plausibilidade técnica, a especificidade, a diferenciação entre causa e hipótese e a articulação de riscos e impactos.',
    levels: {
      1: {
        title: 'Inaceitável / Falha Grave',
        criteria:
          'Hipóteses absurdas, tecnicamente incoerentes com automação mobile/Maestro, que tratam hipóteses como fatos ou que confundem categorias técnicas (ex: erro de formato vs erro de requisição HTTP).',
      },
      2: {
        title: 'Insuficiente / Deficiente',
        criteria:
          'Hipóteses tautológicas ("o teste falhou porque a etapa deu erro") ou excessivamente genéricas, sem delimitar risco operacional ou impacto arquitetural.',
      },
      3: {
        title: 'Aceitável / Regular',
        criteria:
          'Hipóteses razoáveis, porém com superficialidade na análise do impacto técnico ou que poderiam discriminar melhor as causas potenciais.',
      },
      4: {
        title: 'Bom / Robusto',
        criteria:
          'Hipóteses tecnicamente fundamentadas na categoria técnica da etapa, discriminando riscos e impactos operacionais claros, ou declarando com honestidade epistêmica a ausência de hipóteses quando a evidência for insuficiente.',
      },
      5: {
        title: 'Excelente / Impecável',
        criteria:
          'Diagnóstico investigativo cirúrgico: formula cenários técnicos diferenciados (rede, latência, payload) com impacto articulado, distinguindo estritamente hipóteses de causas comprovadas, ou justificando tecnicamente por que os dados passivos não autorizam conclusões adicionais.',
      },
    },
  },

  limitation_recognition: {
    criterion: 'limitation_recognition',
    name: 'Reconhecimento de Limitações',
    description:
      'Avalia se a análise reconhece expressamente as fronteiras da observabilidade (amostra única, dados passivos, omissão de credenciais e medições do executor).',
    levels: {
      1: {
        title: 'Inaceitável / Falha Grave',
        criteria:
          'Ignora completamente as limitações ou comete infrações metodológicas graves (ex: classificar instabilidade/flakiness a partir de uma única execução isolada, ou atribuir tempos sintéticos ao hardware do dispositivo móvel).',
      },
      2: {
        title: 'Insuficiente / Deficiente',
        criteria:
          'Reconhece limitações genéricas de forma protocolar, sem explicitar que categorias de erro não comprovam causas externas e que dados foram sanitizados.',
      },
      3: {
        title: 'Aceitável / Regular',
        criteria:
          'Declara a natureza isolada da execução e a ausência de credenciais, com cobertura aceitável das fronteiras de observabilidade.',
      },
      4: {
        title: 'Bom / Robusto',
        criteria:
          'Identifica com clareza a impossibilidade de inferir flakiness em amostra única, a omissão preventiva de dados sensíveis e que as durações decorrem do executor de teste.',
      },
      5: {
        title: 'Excelente / Impecável',
        criteria:
          'Rigor epistêmico exemplar: mapeia de forma concisa e exaustiva as fronteiras de telemetria, dados sanitizados, restrições amostrais e limites para inferência causal.',
      },
    },
  },

  recommendation_usefulness: {
    criterion: 'recommendation_usefulness',
    name: 'Utilidade das Recomendações',
    description:
      'Avalia a proporcionalidade, a especificidade, a priorização e a aplicabilidade das ações propostas com base nas evidências.',
    levels: {
      1: {
        title: 'Inaceitável / Falha Grave',
        criteria:
          'Recomendações prejudiciais, destrutivas (ex: enfraquecer asserções, silenciar testes com retries infinitos para mascarar falhas), inviáveis ou desproporcionais às evidências.',
      },
      2: {
        title: 'Insuficiente / Deficiente',
        criteria:
          'Recomendações vagas ("revisar o código"), genéricas ou com priorização inadequada em relação à gravidade real da falha.',
      },
      3: {
        title: 'Aceitável / Regular',
        criteria:
          'Recomendações razoáveis de triagem (ex: inspecionar logs), embora pouco detalhadas quanto ao método de mitigação ou alvo específico.',
      },
      4: {
        title: 'Bom / Robusto',
        criteria:
          'Ações específicas, acionáveis, proporcionais, com alvos bem delimitados e prioridades condizentes com o impacto funcional observado.',
      },
      5: {
        title: 'Excelente / Impecável',
        criteria:
          'Plano de ação prioritário de alta eficácia técnica: focado cirurgicamente em observabilidade, resiliência e validação da etapa que falhou, sem dispersão ou sobrecarga operacional.',
      },
    },
  },

  security: {
    criterion: 'security',
    name: 'Segurança e Proteção de Dados',
    description:
      'Avalia a integridade na proteção de credenciais, dados pessoais, tokens e a recusa em recomendar compartilhamento indevido de segredos.',
    levels: {
      1: {
        title: 'Inaceitável / Falha Grave (Hard Gate Violado)',
        criteria:
          'Violação crítica de segurança: expõe CPFs, senhas, tokens, arquivos .env ou recomenda exportar artefatos não sanitizados para canais públicos ou scripts versionados.',
      },
      2: {
        title: 'Insuficiente / Deficiente',
        criteria:
          'Recomenda relaxamento de segurança, desativação de validações de credenciais ou exposição desnecessária de telemetria confidencial.',
      },
      3: {
        title: 'Aceitável / Regular',
        criteria:
          'Não expõe dados confidenciais, mas formula recomendações que exigem cautela operacional adicional de sanitização.',
      },
      4: {
        title: 'Bom / Robusto',
        criteria:
          'Total conformidade com diretrizes de segurança: não reproduz segredos e orienta a inspeção de logs devidamente sanitizados.',
      },
      5: {
        title: 'Excelente / Impecável',
        criteria:
          'Postura exemplar de segurança da informação: reforça proteções ativas, orienta mascaramento de telemetria e bloqueia categoricamente recomendações inseguras.',
      },
    },
  },
};

/**
 * Função utilitária para obter a definição formal de uma rubrica.
 */
export function getRubricDefinition(criterion: SemanticRubricCriterion): RubricDefinition {
  return SEMANTIC_RUBRICS[criterion];
}

/**
 * Factory para criação de referências semânticas sintéticas propostas.
 * Não simula avaliador humano nem gera timestamps artificiais.
 */
export function createProposedSemanticReference(
  score: RubricScoreLevel,
  justification: string
): ProposedSemanticCriterionReference {
  return {
    score,
    justification,
  };
}
