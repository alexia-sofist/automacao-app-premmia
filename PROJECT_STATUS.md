# Status do Projeto — Maestro Mobile Automation POC (`com.brapp.work`)

**Data de Atualização:** 14 de dezembro de 2026<br>
**Ambiente de Execução:** Windows 11 Pro (Build 26100)<br>
**Repositório Local:** `.` (raiz do repositório `maestro-poc`)<br>
**Branch de Trabalho:** `feat/node-runner`<br>
**HEAD de referência antes dos commits de fechamento:** `2e454d8`<br>
**Status Geral:** Fechamento e consolidação da POC de automação mobile para apresentação ao líder técnico e posterior integração à `main`. Marcos 01 a 05.3 implementados; regressão técnica de 11/12 com 167 testes de suporte aprovados e validação funcional posterior em 14/12. Regressão mobile integral com Node Runner executada com sucesso no dispositivo físico em 14/12/2026 (12/12 cenários aprovados, 100% PASS). Marco 06 (LLM as a Judge) não iniciado (fora de escopo desta entrega).

---

## 1. Resumo Executivo e Estado Atual

A Prova de Conceito (POC) atingiu sua maturidade técnica e funcional, consolidando a migração definitiva da orquestração de testes para uma arquitetura nativa em **Node.js (TypeScript/ESM)**. A solução combina a execução autônoma de fluxos mobile com **Maestro**, gerenciamento do estado local (`ClearState`), consulta sanitizada de códigos OTP via cliente HTTP dedicado, relatórios estruturados padronizados (JSON e JUnit XML) e uma camada desacoplada de inteligência de QA pós-execução com framework de avaliação contínua (**AI Evals**).

### A. Resultados da Regressão Mobile Consolidada com Node Runner (14/12/2026)

Execução oficial da suíte funcional de 12 cenários em dispositivo físico Samsung Galaxy A15:

* **Sessão:** `2026-12-14_102409_313`
* **Comando Executado:**
  ```bash
  node --env-file=.env runner/run-tests.mts --tag authentication --clear-state
  ```
* **Ambiente:** Dispositivo físico Samsung Galaxy A15 (Android) conectado via USB, Windows 11 Pro.
* **Cenários Selecionados e Executados:** **12 cenários funcionais** (01 a 12).
* **Resultado Consolidado:** **12 PASS, 0 FAIL, 0 ERROR, 0 não executados** (**100% de aprovação**).
* **Duração Total da Regressão:** **1504559 ms** (**25m04s**).
* **Exit Code:** **0**.
* **Validação do Cenário 12:** Aprovado integralmente em suas duas etapas técnicas:
  * **Etapa A (`stage_a`):** Navegação e avanço até a tela de confirmação de código SMS.
  * **Consulta Intermediária (`otp_fetch`):** Recuperação do token OTP via `runner/otp-client.mjs` junto à API de homologação.
  * **Etapa B (`stage_b`):** Injeção do token, preenchimento, blur, submissão, sincronização e validação das asserções da Home autenticada.
* **Distinção Importante de Escopo:** O **Cenário 08** valida com sucesso a aceitação de credenciais e a chegada à tela de seleção do canal de confirmação 2FA, acionando o botão `Cancelar` e descartando o fluxo. O avanço até o envio de SMS, preenchimento de OTP e validação da Home pertence exclusivamente ao **Cenário 12**.
* **Consistência dos Relatórios Estruturados:**
  * `execution-summary.json` (Contrato v1.0.0) e `suite-summary.json` gerados com integridade de metadados e contagens.
  * `junit.xml` emitido com totais estritamente consistentes com os arquivos JSON (12 testes, 12 sucessos, 0 falhas, 0 erros, 0 ignorados).
  * **13 relatórios HTML** encontrados (11 arquivos `report-01.html` a `report-11.html` e 2 arquivos do cenário 12: `report-stage-a.html` e `report-stage-b.html`). A consolidação ocorre nos relatórios estruturados.
* **Validação pelo QA Intelligent Analyzer:**
  * Executado sobre o `execution-summary.json` real da sessão `2026-12-14_102409_313`.
  * Status da Análise: **APROVADA**.
  * Taxa de Aprovação: **100%**.
  * Exit Code: **0**.
  * Artefatos `analysis-summary.json` e `analysis-report.md` gerados com sucesso na pasta da sessão.

---

### B. Resultados da Regressão Técnica dos Componentes de Suporte (11/12/2026)

Validação técnica dos módulos TypeScript e JavaScript executada com o test runner nativo do Node.js (`node --test`):

* **Total de Testes:** **167 aprovados** em **21 suítes**.
* **Falhas, Cancelamentos e Testes Ignorados:** **0**.
* **Exit Code:** **0**.
* **Distribuição dos Testes por Componente:**
  * **Node Runner (`runner/runner.test.mts`):** 65 testes.
  * **OTP Client (`runner/otp-client.test.mjs`):** 35 testes.
  * **QA Intelligent Analyzer (`qa-intelligence/analyzer.test.mts`):** 23 testes.
  * **Reporter (`runner/reporter.test.mts`):** 19 testes.
  * **AI Evals Framework (`qa-intelligence/evals/evals.test.mts`):** 14 testes.
  * **AI Investigation Agent (`qa-intelligence/agent.test.mts`):** 11 testes.
* **Integridade:** 100% dos testes unitários e de integração de suporte aprovados sem dependência de emuladores ou dispositivos externos.

---

### C. Estado da Infraestrutura de AI Evals (Golden Dataset v2.0.0)

Execução autônoma do runner de avaliação (`qa-intelligence/evals/runner.mts`):

* **Casos Sintéticos no Dataset:** **17 casos** (4 positivos com paráfrases, 5 negativos estruturais e 8 negativos semânticos com desvios intencionais).
* **Conformidade da Infraestrutura de Avaliação:** **17/17 (100%)**.
* **Divergências e Erros Internos da Infraestrutura:** **0**.
* **Validação Estrutural das Respostas (Hard Gates Determinísticos):**
  * **Respostas Aceitas Estruturalmente:** **12**.
  * **Respostas Rejeitadas por Guardrails:** **5**.
* **Avaliação Semântica e Decisão Final de Qualidade:**
  * **Referências Semânticas Sintéticas Propostas:** **12** (propostas exclusivamente para calibração futura, não constituindo Ground Truth humano validado).
  * **Avaliações Semânticas Realizadas:** **0** (ausência de avaliador humano ou LLM Judge nesta etapa).
  * **Avaliações Semânticas Pendentes:** **12**.
  * **Avaliações Bloqueadas por Rejeição Estrutural:** **5**.
  * **Aprovações Finais de Qualidade:** **0** (não há aprovação de qualidade sem julgamento semântico completo).
  * **Rejeições Finais:** **5** (rejeições estruturais determinísticas).
  * **Decisões Finais Não Avaliadas:** **12**.
* **Versões Ativas:** Golden Dataset `2.0.0`, AI Evals Runner `2.0.0`, Rubricas Semânticas (`rubrics.mts`) `2.0.0`, Contrato de Investigação `1.0.0`.
* **Nota Metodológica:** A conformidade de 100% da infraestrutura comprova o correto funcionamento dos avaliadores estruturais, contratos e filtros de rejeição; não deve ser confundida com validação cognitiva ou semântica comprovada de modelos de IA, cuja aferição depende da integração de um avaliador (Marco 06).

---

## 2. Tecnologias e Versões Efetivamente Verificadas

* **Runtime Node.js:** Node.js `v26.14.0` (suporte a TypeScript e módulos ECMAScript nativos).
* **Runtime de Automação Mobile:** Maestro CLI `2.12.1` (`C:\maestro\maestro\bin\maestro.bat`).
* **Ponte Android (ADB):** Versão `1.0.41` (Platform-tools 36.0.0).
* **Java Runtime:** Java 25.0.1 LTS.
* **Sistema Operacional:** Windows 11 Pro (Build 26100).
* **Dispositivo Físico:** Samsung Galaxy A15 (Android) conectado via USB.
* **Aplicativo Sob Teste:** Premmia (`com.brapp.work` — `br.com.petrobras.br.ma02.MainActivity`).
* **Orquestrador Legado:** Windows PowerShell 5.1+ (`run-tests.ps1`) mantido para referência operacional.
* **Versões dos Contratos de Dados:**
  * Reporter Contract (`execution-summary.json` / `suite-summary.json`): `1.0.0`.
  * Analyzer Contract (`analysis-summary.json`): `1.0.0`.
  * Investigation Contract (`investigation-context.json` / `investigation-report.json`): `1.0.0`.
  * Golden Dataset & AI Evals Runner: `2.0.0`.
  * Rubricas Semânticas: `2.0.0`.

---

## 3. Arquitetura do Repositório

```text
maestro-poc/
├── .env.example                            # Modelo seguro de variáveis de ambiente
├── .gitignore                              # Proteção de credenciais, logs e artefatos
├── config.yaml                             # Configurações do workspace Maestro
├── GEMINI.md                               # Diretrizes permanentes de engenharia e governança
├── PROJECT_STATUS.md                       # Estado consolidado, histórico técnico e decisões
├── README.md                               # Documentação técnica e guia de operação
├── run-tests.ps1                           # Orquestrador legado PowerShell (referência histórica)
├── pages/                                  # Page Objects em JavaScript
│   ├── onboarding.js                       # Elementos da tela inicial e fechamento de carrossel pós-OTP
│   ├── authentication.js                   # Elementos de CPF, senha, seleção 2FA e SMS
│   └── home.js                             # Elementos mapeados da Home autenticada e popup promocional
├── subflows/                               # Fluxos reutilizáveis com tratamento de estado
│   ├── load-pages.yaml                     # Carregamento centralizado de seletores
│   ├── navigate-to-cpf.yaml                # Navegação e recuperação até a tela de CPF
│   ├── navigate-to-password.yaml           # Navegação até senha com precedência de ClearState
│   ├── navigate-to-sms-confirmation.yaml   # Navegação até confirmação SMS e modais
│   ├── authenticate-user.yaml              # Subflow de autenticação modular
│   └── complete-login-stage-b.yaml         # Injeção de OTP, sincronização e validação da Home
├── tests/                                  # Cenários funcionais de teste
│   └── authentication/
│       ├── 01-validate-cpf-screen.yaml
│       ├── 02-validate-cpf-mask.yaml
│       ├── 03-validate-continue-button.yaml
│       ├── 04-validate-invalid-cpf.yaml
│       ├── 05-validate-valid-cpf-continue-button.yaml
│       ├── 06-navigate-to-password-screen.yaml
│       ├── 07-validate-invalid-password.yaml
│       ├── 08-validate-successful-login.yaml       # Valida senha e seleção de 2FA (cancela e descarta)
│       ├── 09-validate-sms-confirmation-screen.yaml
│       ├── 10-validate-sms-confirmation-code-input.yaml
│       ├── 11-validate-invalid-sms-code.yaml
│       └── 12-validate-complete-login.yaml         # Valida login completo até a Home autenticada
├── utils/                                  # Utilitários auxiliares
│   ├── cpf-generator.js                    # Gerador de CPFs válidos e inválidos (Módulo 11)
│   └── otp-client.js                       # Cliente legado de OTP para subflows Maestro
├── runner/                                 # Orquestrador nativo Node.js / TypeScript (Primário)
│   ├── maestro-process.mts                 # Processo seguro e proteção contra injeção de shell
│   ├── otp-client.mjs                      # Cliente HTTP sanitizado para consulta de OTP
│   ├── otp-client.test.mjs                 # 35 testes unitários do cliente OTP
│   ├── preflight.mts                       # Validações pré-execução e verificação recursiva de subflows
│   ├── reporter.mts                        # Geração de relatórios JSON e JUnit XML estruturados
│   ├── reporter.test.mts                   # 19 testes unitários do Reporter
│   ├── run-tests.mts                       # Ponto de entrada CLI do Node Runner
│   ├── runner.mts                          # Orquestrador central de execução
│   ├── runner.test.mts                     # 65 testes unitários e de integração do Runner
│   ├── scenario-selector.mts               # Descoberta, validação e seleção estrita por ID ou tag
│   ├── types.mts                           # Definições de tipos, contratos e enums do Runner
│   └── validate-otp.mjs                    # Script utilitário para validação direta de OTP
├── qa-intelligence/                        # Camada de inteligência, análise e avaliação contínua (Desacoplada)
│   ├── agent.mts                           # AI Investigation Agent com Grounding e Guardrails
│   ├── agent.test.mts                      # 11 testes unitários do Investigation Agent
│   ├── analyze.mts                         # QA Intelligent Analyzer determinístico (TypeScript)
│   ├── analyze.ps1                         # QA Intelligent Analyzer legado (PowerShell)
│   ├── analyzer.test.mts                   # 23 testes unitários do Analyzer
│   ├── prompts/
│   │   └── gemini-analysis-prompt.md       # Template estruturado de análise de causa-raiz
│   └── evals/                              # Framework de AI Evals
│       ├── dataset.mts                     # Golden Dataset v2.0.0 com 17 casos sintéticos
│       ├── evaluator.mts                   # Avaliador estrutural e gestão de Hard Gates
│       ├── evals.test.mts                  # 14 testes unitários e de integração de AI Evals
│       ├── reporter.mts                    # Geração e persistência segura de relatórios de avaliação
│       ├── rubrics.mts                     # Definição das 7 rubricas semânticas fundamentais v2.0.0
│       ├── runner.mts                      # Ponto de entrada CLI do AI Evals Runner
│       └── types.mts                       # Tipos, contratos e constantes do framework de avaliação
└── artifacts/                              # Evidências e resultados de execução (não versionado)
    ├── hierarchy/                          # Capturas de hierarquia de tela
    └── results/                            # Sessões organizadas por timestamp (yyyy-MM-dd_HHmmss_fff)
        ├── <SESSION_ID>/
        │   ├── report-*.html               # Relatórios HTML por cenário ou etapa, conforme execução
        │   ├── execution-summary.json      # Contrato estruturado de execução
        │   ├── suite-summary.json          # Resumo consolidado de suíte / tags
        │   ├── junit.xml                   # Relatório padronizado JUnit XML
        │   ├── analysis-summary.json       # Relatório de análise determinística pós-execução
        │   └── analysis-report.md          # Resumo executivo em Markdown
        └── evals/                          # Diretório exclusivo para execuções do AI Evals Runner
```

---

## 4. Histórico dos Marcos de Engenharia

### Marco 01: Fundação, Segurança e Preparação da Infraestrutura
* Estabelecimento da estrutura modular do projeto com separação estrita de responsabilidades (`pages/`, `subflows/`, `tests/`, `utils/`).
* Mecanismos de segurança no versionamento (`.gitignore` protegendo `.env`, logs, screenshots e relatórios brutos).
* Configuração global do workspace Maestro (`config.yaml`) e definição das diretrizes de governança técnica em `GEMINI.md`.

### Marco 02: Node Runner, OTP Client e Reporter
* Desenvolvimento do orquestrador nativo em Node.js (`runner/run-tests.mts`), eliminando dependências exclusivas de shell script.
* Implementação do `runner/scenario-selector.mts` com resolução estrita de identificadores (01 a 12), paths diretos e suporte inicial de seleção.
* Criação de `runner/maestro-process.mts` com proteção contra injeção de comandos via `DANGEROUS_SHELL_PATTERN`.
* Implementação do `runner/otp-client.mjs` com suporte a timeouts configuráveis, validação de formato e sanitização de logs e exceções (com controles para reduzir exposição de credenciais e URLs internas).
* Desenvolvimento do `runner/reporter.mts` com emissão determinística dos contratos `execution-summary.json` (v1.0.0) e `junit.xml`.

### Marco 03: QA Intelligent Analyzer Determinístico
* Portabilidade e evolução do analisador determinístico para TypeScript nativo (`qa-intelligence/analyze.mts`).
* Validação estrita do contrato de entrada (`execution-summary.json`), categorização determinística de falhas em categorias controladas (`TIMEOUT`, `ASSERTION_FAILURE`, `ELEMENT_NOT_FOUND`, `APP_CRASH`, `INFRASTRUCTURE_ERROR`, `SYSTEM_ERROR`, `UNKNOWN_FAILURE`).
* Sanitização mandatória de caminhos de arquivos e parâmetros, gerando `analysis-summary.json` (v1.0.0) e `analysis-report.md`.

### Marco 04: AI Investigation Agent, Context Engineering, Grounding e Guardrails
* Desenvolvimento do agente de investigação (`qa-intelligence/agent.mts`) para análise orientada a dados.
* Context Engineering com Grounding estrito: estruturação de contexto sanitizado (`investigation-context.json`) contendo apenas evidências confirmadas da execução.
* Guardrails estruturais determinísticos para validação da resposta do modelo de IA (`investigation-report.json`), verificando seções obrigatórias (`fatosConfirmados`, `hipotesesProvaveis`, `limitacoesDiagnostico`, `recomendacoesAcao`) e marcadores formais de categorias controladas.

### Marco 04.1: Integração Sintética entre Reporter, Analyzer e Investigation Agent
* Validação de integração ponta a ponta utilizando dados 100% sintéticos (sem execução em dispositivo físico nem consumo de chamadas de rede a modelos externos).
* Demonstração do pipeline sequencial: `execution-summary.json` -> Analyzer -> `analysis-summary.json` -> preparação do contexto de investigação -> validação por guardrails estruturais.
* **Ressalva Técnica:** Comprovação da integridade dos contratos de dados, da preparação de contexto e dos guardrails estruturais determinísticos, sem constituir aferição de acurácia cognitiva da IA.

### Marco 04.2: Experimento Manual com Modelo de IA Real
* Submissão exploratória manual de contexto estruturado para um modelo de IA externo e validação do retorno obtido.
* O arquivo de resposta submetido à validação foi rejeitado pelo validador com o erro `INVALID_MODEL_JSON`.
* **Ressalva Técnica e Causalidade:** A não conformidade decorreu da carga recebida para validação. Não é tecnicamente cabível atribuir a origem do problema ao modelo gerador, em virtude da ausência de captura do payload bruto original de transporte que permitisse comprovar essa relação causal.

### Marco 05: Infraestrutura Inicial de AI Evals
* Criação da estrutura preliminar de avaliação com o Golden Dataset inicial (15 casos sintéticos), definição preliminar de rubricas e primeiros testes de integração.

### Marco 05.1: Consolidação Metodológica, Independência do Avaliador e Persistência Segura
* **Separação Conceitual Rigorosa:** Distinção formal entre Validação Estrutural (feita por código determinístico), Avaliação Semântica (feita por avaliador humano ou LLM Judge) e Decisão Final de Qualidade.
* **Eliminação de Avaliações Simuladas:** Remoção de anotações que simulavam julgamento humano. As anotações semânticas em `qa-intelligence/evals/dataset.mts` passaram a ser formalmente catalogadas como referências sintéticas propostas para calibração futura.
* **Golden Dataset v2.0.0:** Expansão para 17 casos sintéticos (4 positivos com variantes de paráfrase, 5 negativos estruturais/guardrails e 8 negativos semânticos com falhas cognitivas intencionais como alucinação, extrapolação e contradição factual).
* **Hard Gates Eliminatórios:** Implementação de regras em `evaluator.mts` onde respostas estruturalmente inválidas (rejeitadas por guardrails determinísticos) são imediatamente bloqueadas de prosseguir para avaliação semântica e recebem decisão final `REJECTED`.
* **Tratamento de Erros Internos da Infraestrutura:** Classificação explícita de exceções inesperadas como `INTERNAL_ERROR` da infraestrutura, marcando a avaliação da resposta do caso como inconclusiva (`NOT_EVALUATED`), sem atribuir aprovação ou rejeição indevida ao candidato.
* **Persistência Segura e Sanitizada:** Implementação de `qa-intelligence/evals/reporter.mts` que grava relatórios estruturados em `artifacts/results/evals/eval_<TIMESTAMP>/eval-summary.json` e `eval-report.md`, aplicando sanitização estrita de caminhos do sistema operacional.

### Marcos 05.2 e 05.3: Consolidação da Suíte Integral e Estabilização (11 a 14/12/2026)
* **Evolução do `runner/scenario-selector.mts`:** Suporte à execução integral (`all`) e por tags (`--tag <nome>`), abrangendo todas as categorias funcionais do projeto (`smoke`, `positive`, `negative`, `cpf`, `password`, `otp`, `e2e`, `authentication`).
* **Relatório Consolidado de Suíte:** Emissão de `suite-summary.json` e geração consistente de `junit.xml` para execuções multifluxo no Node Runner.
* **Tratamento Condicional do Onboarding:** Atualização de `pages/onboarding.js` e `subflows/complete-login-stage-b.yaml` com o seletor `onboarding-close-icon-button` para fechar interações residuais pós-OTP preservando as asserções finais da Home.
* **Comprovação em Dispositivo Físico:** Execução bem-sucedida de todos os 12 cenários funcionais com 100% de aprovação (Sessão `2026-12-14_102409_313`).

### Marco 05.5: Estabilização Funcional e Reutilização de Sessão (16/12/2026)
* **Reutilização de Sessão Autenticada no Runner:** Implementado gerenciamento controlado de sessão pós-login (Cenários 13 a 29) em `runner/runner.mts` e `runner/types.mts`. Quando autenticado e comprovado pelo Runner (`provenByRunner = true`), a Home é restabelecida uma única vez via `subflows/establish-authenticated-home.yaml` e o cenário funcional é executado diretamente, eliminando Etapa A, consulta OTP e Etapa B redundantes.
* **Isolamento e Falha Segura:** Sessões não comprovadas pelo Runner ou com identidade divergente são bloqueadas com falha controlada de pré-condição (`precondition_check: FAILED`), sem iniciar autenticação indevidamente. O estado é invalidado para `UNKNOWN` em caso de perda ou falha. Com `--clear-state`, o comportamento de limpeza completa e autenticação independente é estritamente preservado.
* **Cenário 08:** Corrigida condição de corrida na transição para a tela de senha em `subflows/navigate-to-password.yaml`, assegurando que o botão `Continuar` esteja visível e habilitado antes do toque.
* **Etapa B Compartilhada:** Tratamento robusto de onboarding e popups em `subflows/complete-login-stage-b.yaml` com `optional: true` e sincronização via `notVisible`, eliminando timeouts e preservando as asserções finais estritas da Home.
* **Cenário 24 (Limite Máximo):** Mapeamento e validação do modal informativo de restrição ao PIX para R$ 6.000,00 (`pages/payment.js` e `tests/payment/24-validate-amount-at-maximum-limit.yaml`), com confirmação e redirecionamento seguro ao Checkout.
* **Cenário 26 (Retorno da Tela de Valor):** Substituição de variável legada indefinida pela validação dinâmica com `utils/station-comparator.js`.
* **Validação Técnica Agrupada:** 85/85 testes unitários do Runner aprovados, 41/41 arquivos YAML validados sintaticamente (`check-syntax` OK) e conformidade no `git diff --check`.

---

## 5. Histórico e Métricas de Execução Mobile

### A. Tabela Comparativa de Execuções Mobile

| Rodada / Marco | Data | Orquestrador | Cenários | Duração Total | Pass Rate | Destaques Técnicos |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Suíte Inicial Linear** | 27/11/2026 | PowerShell | 8 | 6m16s | 8/8 (100%) | Primeira versão funcional sem cadeia de recuperação de estado. |
| **Isolamento de Estado & Tags** | 28/11/2026 | PowerShell | 8 | 6m23s | 8/8 (100%) | Implementação de ClearState, recuperação hierárquica e execução por tags. |
| **Relatórios e Evidências** | 29/11/2026 | PowerShell | 2 (smoke) | 2m11s | 2/2 (100%) | Formato `HTML-DETAILED`, isolamento por sessão e contagem via `manifest.json`. |
| **QA Analyzer v1.1.0** | 02/12/2026 | PowerShell | 2 (smoke) + sint. | 1m59s | 100% real / 66% sint. | Analisador determinístico em PowerShell e template cognitivo de auditoria. |
| **Regressão PowerShell** | 08/12/2026 | PowerShell | 12 | 14m09s | 12/12 (100%) | Suíte completa com 12 cenários funcionais; autenticação SMS até a Home via PowerShell. |
| **Regressão Intermediária** | 11/12/2026 | Node Runner | 12 | 24m26s | 11/12 (91,7%) | Primeira regressão integral com Node Runner; falha no cenário 12 durante a sincronização da Home (exit code 1). |
| **Regressão Consolidada** | 14/12/2026 | Node Runner | 12 | 25m04s | 12/12 (100%) | Validação oficial de fechamento da POC: sessão `2026-12-14_102409_313` (1504559 ms). |

---

### B. Análise de Desempenho e Metodologia de Comparação

Observa-se no histórico que as durações acumuladas de execução para a suíte completa de 12 cenários variaram entre:
* **14m09s** (08/12/2026 — Orquestrador PowerShell)
* **24m26s** (11/12/2026 — Node Runner)
* **25m04s** (14/12/2026 — Node Runner, sessão `2026-12-14_102409_313`)

**Ressalva Metodológica Mandatória:**
Essas medições foram realizadas em execuções operacionais de validação em dispositivo físico conectado via USB, **sem controle de variáveis externas**. Os seguintes fatores introduzem variabilidade relevante:
1. **Latência de Rede e API de OTP:** O tempo de resposta para emissão e consulta do código OTP na API de homologação varia conforme a infraestrutura de rede externa.
2. **Ciclos Técnicos e Reinicialização de App (`--clear-state`):** A limpeza forçada de dados locais em cada cenário exige reinicializações completas do pacote `com.brapp.work` pelo sistema operacional Android.
3. **Comportamento do Dispositivo Físico:** Gerenciamento térmico, concorrência de processos em background e tempos de animação de tela do Samsung Galaxy A15.
4. **Tratamento de Sincronizações Adicionais:** A inclusão de verificações defensivas de sincronização da Home e modais de onboarding/popup introduz esperas condicionais que variam de acordo com a velocidade de renderização da interface.

Por essas razões técnicas, **não há atribuição comprovada de causalidade entre a tecnologia do orquestrador (PowerShell vs. Node Runner) e as diferenças de duração observadas**.

---

### C. Correção Funcional em Sincronização da Home

* **Identificação:** Durante execuções com o Node Runner, identificou-se que em determinados fluxos pós-submissão de OTP o aplicativo exibia um carrossel de onboarding com botão de fechamento (`onboarding-close-icon-button`).
* **Implementação:**
  * Inclusão do seletor em `pages/onboarding.js`.
  * Inclusão de `runFlow` condicional em `subflows/complete-login-stage-b.yaml` que aciona o botão de fechamento se estiver visível, aguarda seu desaparecimento e mantém o tratamento do popup promocional (`homePopupCloseButton`) e as asserções finais da Home (`homeHeaderContainer`, `authenticatedIndicator`).
* **Ressalva de Validação:** O tratamento condicional foi implementado para a presença e a ausência do carrossel. A chegada à Home foi validada na execução individual de 14/12/2026 (sessão `2026-12-14_100702_599`, 313872 ms no total, exit code 0) e na regressão integral posterior. O acionamento efetivo do fechamento e a validação separada de ambos os caminhos condicionais não foram confirmados.

---

## 6. Comandos de Execução

### A. Validação Técnica Consolidada (Node.js Test Runner)

Executa a suíte técnica completa de 167 testes dos componentes de suporte:

```bash
node --test runner/otp-client.test.mjs runner/runner.test.mts runner/reporter.test.mts qa-intelligence/analyzer.test.mts qa-intelligence/agent.test.mts qa-intelligence/evals/evals.test.mts
```

### B. Framework de AI Evals CLI (Componente Opcional)

Executa a avaliação autônoma do Golden Dataset v2.0.0 contra a infraestrutura de avaliação:

```bash
node qa-intelligence/evals/runner.mts
```

Relatórios gerados em:
* `artifacts/results/evals/eval_<TIMESTAMP>/eval-summary.json`
* `artifacts/results/evals/eval_<TIMESTAMP>/eval-report.md`

### C. QA Intelligent Analyzer CLI (Determinístico)

Analisa os resultados estruturados de uma sessão e gera o resumo categorizado:

```bash
node qa-intelligence/analyze.mts "artifacts/results/<SESSION_ID>/execution-summary.json"
```

### D. Node Runner para Testes Mobile (Primário)

Ponto de entrada nativo em Node.js com carregamento seguro de variáveis de ambiente:

```bash
# Executar cenário individual pelo identificador (01 a 12)
node --env-file=.env runner/run-tests.mts 12

# Executar cenário individual com limpeza forçada de estado (ClearState)
node --env-file=.env runner/run-tests.mts 01 --clear-state

# Executar todos os cenários com limpeza de estado
node --env-file=.env runner/run-tests.mts all --clear-state

# Executar suíte completa pela tag 'authentication' (Modo Oficial da Regressão)
node --env-file=.env runner/run-tests.mts --tag authentication --clear-state

# Executar por tags específicas
node --env-file=.env runner/run-tests.mts --tag smoke
node --env-file=.env runner/run-tests.mts --tag positive
node --env-file=.env runner/run-tests.mts --tag negative
node --env-file=.env runner/run-tests.mts --tag otp
```

### E. Orquestrador Legado PowerShell (`run-tests.ps1`)

Alternativa legada preservada para referência operacional (compatível com PowerShell 5.1+):

```powershell
# Execução individual de cenário
.\run-tests.ps1 12

# Execução individual com ClearState
.\run-tests.ps1 01 -ClearState

# Execução da suíte completa (12 cenários)
.\run-tests.ps1 all -ClearState

# Execução filtrada por tag
.\run-tests.ps1 -Tag otp
.\run-tests.ps1 -Tag smoke
```

---

## 7. Decisões Técnicas, Independência e Limitações Conhecidas

### A. Independência da Automação em Relação à IA
* A execução dos testes mobile com Maestro é autônoma e independente de IA. O Analyzer utiliza regras determinísticas sobre os resultados estruturados; o comportamento do aplicativo e dos serviços externos pode variar.
* O Node Runner executa os comandos do Maestro via processo seguro e consulta o serviço de SMS/OTP através de requisições HTTPS sanitizadas, sem qualquer intervenção ou dependência de Large Language Models (LLMs) em tempo de execução.
* A utilização de IA é restrita com exclusividade à camada analítica de pós-execução (investigação de causa-raiz), submetida a guardrails estritos e ao framework de avaliação contínua.

### B. Limitações Técnicas Mandatórias Documentadas
1. **Dois Ciclos Técnicos no Cenário 12:** O fluxo de autenticação E2E requer duas invocações técnicas do motor Maestro (Etapa A até a tela SMS e Etapa B com o token OTP obtido via API). Embora o Node Runner consolide essas etapas em um único resultado lógico de cenário, trata-se de uma decisão da arquitetura atual para viabilizar a consulta intermediária fora do Maestro, sem afirmar que seja a única solução possível.
2. **Ambiente de Validação Exclusivo:** Embora a arquitetura do Node Runner preveja suporte multiplataforma (Linux, macOS, Windows), **a validação real com dispositivo físico nesta POC foi realizada exclusivamente em ambiente Windows 11**.
3. **Cliente OTP com Timeout sem Política de Retry:** O cliente HTTP `runner/otp-client.mjs` possui timeout configurável, porém **não implementa política de retentativas automáticas (retry)** nesta POC. Instabilidades na consulta intermediária (`otp_fetch`) podem impedir o início da Etapa B e reprovar o cenário 12.
4. **Comparações de Desempenho Não Controladas:** Conforme detalhado na seção 5.B, variações temporais entre execuções não possuem causalidade atribuída comprovadamente à arquitetura do orquestrador.
5. **Estado da Camada de AI Evals:** A infraestrutura de avaliação possui 17/17 casos sintéticos conformantes (Golden Dataset v2.0.0), mas **não há avaliação semântica real concluída**, permanecendo as 12 avaliações de casos estruturalmente aceitos como pendentes pela ausência de um modelo avaliador (LLM Judge) ou julgador humano integrado.
6. **Fronteira Funcional do Escopo:** A POC encerra sua cobertura na validação da tela Home autenticada. Funcionalidades pós-login (extrato, saldo, abastecimento, etc.), fluxos de logout e desautenticação deliberada estão fora do escopo desta entrega.
7. **LLM as a Judge Não Iniciado:** O Marco 06 permanece adiado e fora do escopo de entrega da POC; a próxima evolução funcional será priorizada após a integração à main.

---

## 8. Próximos Passos (Roadmap Pós-POC)

* **Fechamento e versionamento:** Concluir a revisão de segurança, organizar commits, apresentar a POC ao líder técnico e integrar à `main` via Pull Request aprovado.
* **Fluxos de Logout e Expansão Pós-Home:** Implementação de subflows determinísticos de desautenticação e ampliação da cobertura para jornadas transacionais da Home.
* **Cliente OTP:** Avaliar retry limitado apenas para falhas transitórias e operações cuja repetição seja segura, conforme contrato da API.
* **Validação em Ambientes Linux e CI/CD:** Testes de execução do Node Runner em containers Linux para esteiras de integração contínua.
* **Marco 06 (LLM as a Judge):** Integração de modelo avaliador para análise semântica automatizada das investigações de causa-raiz geradas, utilizando as 7 rubricas semânticas fundamentais (`qa-intelligence/evals/rubrics.mts`). Evolução adiada, após a ampliação da cobertura funcional.

---

## 9. Governança e Revisão Pré-Versionamento

* **Branch Atual:** `feat/node-runner`
* **HEAD de referência antes dos commits de fechamento:** `2e454d8`
* **Status da Revisão de Segurança:** Conforme diretriz de encerramento da POC, a revisão pré-versionamento de segurança (verificação manual detalhada de credenciais, dados pessoais, endpoints corporativos e conformidade de regras do `.gitignore`) **está registrada como pendente de realização manual pela responsável pelo projeto em etapa posterior**, antes da publicação e integração definitiva da branch à `main`.

**Verificações prévias (14/12/2026):** `git diff --check` sem erros de whitespace reportados (avisos de LF/CRLF); `.env` e `artifacts/results/` ignorados; nenhum artefato rastreado nos caminhos consultados; `.env.example` conferido com valores vazios. A busca por palavras-chave listou arquivos candidatos, sem verificar valores ou histórico. A revisão manual do código, do histórico a integrar e da autorização do repositório permanece pendente. Não incluir arquivos locais não rastreados automaticamente.
