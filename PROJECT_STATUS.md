# Status do Projeto — Maestro Mobile Automation POC (`com.brapp.work`)

**Data de Atualização:** 11 de dezembro de 2026<br>
**Ambiente:** Windows 11 Pro (Build 26100)<br>
**Repositório Local:** `.` (raiz do repositório `maestro-poc`)<br>
**Branch de Trabalho:** `feat/node-runner`<br>
**Commit HEAD:** `24c81c9` (com alterações locais pendentes de commit)<br>
**Status Geral:** Marcos 01 a 05.1 implementados e tecnicamente aprovados. Marco 06 (LLM as a Judge) não iniciado.

---

## 1. Resumo Executivo e Estado Atual

O projeto consolidou a transição da orquestração de testes e da camada de inteligência de QA para uma arquitetura nativa em **Node.js** com suporte a **TypeScript/ESM**. A suíte combina automação mobile determinística com **Maestro**, resolução de OTP via cliente HTTP sanitizado, relatórios estruturados (JSON e JUnit XML), análise de causa-raiz e infraestrutura de avaliação contínua de IA (**AI Evals**).

### A. Resultados da Regressão Técnica Consolidada (11/12/2026)

Validação técnica dos componentes TypeScript/JavaScript executada com o test runner nativo do Node.js:

* **Total de Testes:** **149 aprovados** em **19 suítes**.
* **Falhas, Cancelamentos e Testes Ignorados:** **0**.
* **Duração Observada Reportada:** aproximadamente **1,33 segundo**.
* **Exit Code:** **0**.
* **Distribuição dos Testes por Componente:**
  * **OTP Client (`runner/otp-client.test.mjs`):** 35 testes.
  * **Node Runner (`runner/runner.test.mts`):** 47 testes.
  * **Reporter (`runner/reporter.test.mts`):** 19 testes.
  * **QA Intelligent Analyzer (`qa-intelligence/analyzer.test.mts`):** 23 testes.
  * **AI Investigation Agent (`qa-intelligence/agent.test.mts`):** 11 testes.
  * **AI Evals (`qa-intelligence/evals/evals.test.mts`):** 14 testes.
* **Preservação de Componentes:** Todos os 135 testes dos componentes implementados nos marcos anteriores permaneceram íntegros e aprovados na regressão.

### B. Estado da Infraestrutura de AI Evals (Golden Dataset v2.0.0)

Execução autônoma do runner de avaliação (`qa-intelligence/evals/runner.mts`):

* **Casos Sintéticos no Dataset:** **17 casos** (4 positivos, 5 negativos estruturais e 8 negativos semânticos).
* **Conformidade da Infraestrutura de Avaliação:** **17/17 (100%)**.
* **Divergências e Erros Internos:** **0**.
* **Validação Estrutural das Respostas:**
  * **Respostas Aceitas Estruturalmente:** **12**.
  * **Respostas Rejeitadas por Guardrails Determinísticos:** **5**.
* **Avaliação Semântica e Decisão de Qualidade:**
  * **Referências Semânticas Sintéticas Propostas:** **12** (propostas para calibração, não constituindo Ground Truth humano validado).
  * **Avaliações Semânticas Realizadas:** **0** (ausência de avaliador humano ou LLM Judge nesta etapa).
  * **Avaliações Semânticas Pendentes:** **12**.
  * **Avaliações Bloqueadas por Rejeição Determinística:** **5**.
  * **Aprovações Finais de Qualidade:** **0** (não há aprovação de qualidade sem avaliação semântica completa).
  * **Rejeições Finais:** **5** (rejeições estruturais por Hard Gates).
  * **Decisões Finais Não Avaliadas:** **12**.
* **Versões Ativas:** Golden Dataset `2.0.0`, AI Evals Runner `2.0.0`, Rubricas Semânticas (`rubrics.mts`) `2.0.0`, Contrato de Investigação `1.0.0`.
* **Nota Metodológica:** Não confundir a conformidade da infraestrutura de avaliação com qualidade cognitiva comprovada da IA. A detecção de desvios semânticos e a aferição de acurácia cognitiva dependem da introdução de um avaliador (humano ou LLM as a Judge).

---

## 2. Tecnologias e Versões Efetivamente Verificadas

* **Runtime Node.js:** Node.js `v26.14.0` (versão utilizada e verificada nas validações técnicas anteriores; não se declara compatibilidade com versões não testadas).
* **Runtime de Automação Mobile:** Maestro CLI `2.12.1` (`C:\maestro\maestro\bin\maestro.bat`).
* **Ponte Android (ADB):** Versão `1.0.41` (Platform-tools 36.0.0).
* **Java Runtime:** Java 25.0.1 LTS.
* **Sistema Operacional:** Windows 11 Pro (Build 26100).
* **Dispositivo Físico:** Samsung Galaxy A15 (Android) conectado via USB.
* **Aplicativo Sob Teste:** Premmia (`com.brapp.work` - `br.com.petrobras.br.ma02.MainActivity`).
* **Orquestrador Legado:** Windows PowerShell 5.1+ (`run-tests.ps1`) com comandos compatíveis com políticas corporativas restritivas.
* **Versões de Contratos de Dados:**
  * Reporter Contract (`execution-summary.json`): `1.0.0`.
  * Analyzer Contract (`analysis-summary.json`): `1.0.0`.
  * Investigation Contract (`investigation-context.json` / `investigation-report.json`): `1.0.0`.
  * Golden Dataset & AI Evals Runner: `2.0.0`.
  * Rubricas Semânticas: `2.0.0`.

---

## 3. Arquitetura do Repositório

```text
maestro-poc/
├── .env.example                            # Modelo seguro de variáveis de ambiente
├── .gitignore                              # Proteção estrita de credenciais, artefatos e logs
├── config.yaml                             # Configurações do workspace Maestro
├── GEMINI.md                               # Diretrizes permanentes de engenharia e governança
├── PROJECT_STATUS.md                       # Estado consolidado, histórico técnico e decisões
├── README.md                               # Documentação técnica e instruções operacionais
├── run-tests.ps1                           # Orquestrador legado PowerShell (compatível com políticas locais)
├── pages/                                  # Page Objects em JavaScript
│   ├── onboarding.js                       # Elementos da tela inicial / onboarding
│   ├── authentication.js                   # Elementos de CPF, senha, seleção 2FA e SMS
│   └── home.js                             # Elementos mapeados da Home autenticada
├── subflows/                               # Fluxos reutilizáveis com tratamento de estado
│   ├── load-pages.yaml                     # Carregamento centralizado de seletores
│   ├── navigate-to-cpf.yaml                # Navegação e recuperação até a tela de CPF
│   ├── navigate-to-password.yaml           # Navegação até senha com precedência de ClearState
│   ├── navigate-to-sms-confirmation.yaml   # Navegação até confirmação SMS e modais
│   ├── authenticate-user.yaml              # Subflow de autenticação modular
│   └── complete-login-stage-b.yaml         # Preenchimento de OTP e avanço até a Home
├── tests/                                  # Cenários funcionais de teste
│   └── authentication/
│       ├── 01-validate-cpf-screen.yaml
│       ├── 02-validate-cpf-mask.yaml
│       ├── 03-validate-continue-button.yaml
│       ├── 04-validate-invalid-cpf.yaml
│       ├── 05-validate-valid-cpf-continue-button.yaml
│       ├── 06-navigate-to-password-screen.yaml
│       ├── 07-validate-invalid-password.yaml
│       ├── 08-validate-successful-login.yaml       # Valida senha e seleção de 2FA (cancela)
│       ├── 09-validate-sms-confirmation-screen.yaml
│       ├── 10-validate-sms-confirmation-code-input.yaml
│       ├── 11-validate-invalid-sms-code.yaml
│       └── 12-validate-complete-login.yaml         # Valida login completo até a Home
├── utils/                                  # Scripts utilitários auxiliares
│   ├── cpf-generator.js                    # Gerador de CPFs válidos e inválidos (Módulo 11)
│   └── otp-client.js                       # Cliente legado de OTP para subflows Maestro
├── runner/                                 # Orquestrador nativo Node.js / TypeScript
│   ├── maestro-process.mts                 # Spawn de processo seguro e sanitização contra injeção de shell
│   ├── otp-client.mjs                      # Cliente HTTP sanitizado para consulta de OTP
│   ├── otp-client.test.mjs                 # 35 testes unitários do cliente OTP
│   ├── preflight.mts                       # Validações pré-execução e verificação recursiva de subflows
│   ├── reporter.mts                        # Geração de relatórios JSON e JUnit XML estruturados
│   ├── reporter.test.mts                   # 19 testes unitários do Reporter
│   ├── run-tests.mts                       # Ponto de entrada CLI do Node Runner
│   ├── runner.mts                          # Orquestrador central de execução do cenário
│   ├── runner.test.mts                     # 47 testes unitários do Node Runner
│   ├── scenario-selector.mts               # Descoberta, validação e seleção estrita de cenários (01 a 12)
│   ├── types.mts                           # Definições de tipos, contratos e enums do Runner
│   └── validate-otp.mjs                    # Script utilitário para validação direta de OTP
├── qa-intelligence/                        # Camada de inteligência, análise e avaliação contínua
│   ├── agent.mts                           # AI Investigation Agent com Grounding e Guardrails
│   ├── agent.test.mts                      # 11 testes unitários do Investigation Agent
│   ├── analyze.mts                         # QA Intelligent Analyzer determinístico (TypeScript)
│   ├── analyze.ps1                         # QA Intelligent Analyzer legado (PowerShell)
│   ├── analyzer.test.mts                   # 23 testes unitários do Analyzer
│   ├── prompts/
│   │   └── gemini-analysis-prompt.md       # Template estruturado de análise de causa-raiz
│   └── evals/                              # Framework de AI Evals (Marco 05.1)
│       ├── dataset.mts                     # Golden Dataset v2.0.0 com 17 casos sintéticos
│       ├── evaluator.mts                   # Avaliador estrutural e gestão de Hard Gates
│       ├── evals.test.mts                  # 14 testes unitários e de integração de AI Evals
│       ├── reporter.mts                    # Geração e persistência segura de relatórios de avaliação
│       ├── rubrics.mts                     # Definição das 7 rubricas semânticas fundamentais v2.0.0
│       ├── runner.mts                      # Ponto de entrada CLI do AI Evals Runner
│       └── types.mts                       # Tipos, contratos e constantes do framework de avaliação
└── artifacts/                              # Evidências e resultados de execução (não versionado)
    ├── hierarchy/                          # Capturas de hierarquia de tela
    └── results/                            # Execuções organizadas por sessão
        ├── <SESSION_ID>/                   # Sessão de testes (ex: yyyy-MM-dd_HHmmss_fff)
        │   ├── report.html                 # Relatório detalhado nativo do Maestro
        │   ├── execution-summary.json      # Contrato estruturado de execução
        │   ├── junit.xml                   # Relatório padronizado JUnit XML
        │   └── analysis-summary.json       # Relatório de análise determinística pós-execução
        └── evals/                          # Diretório exclusivo para execuções do AI Evals Runner
            └── eval_<TIMESTAMP>/           # Pasta da rodada de avaliação (yyyy-MM-dd_HHmmss_fff)
                ├── eval-summary.json       # Relatório estruturado em JSON
                └── eval-report.md          # Relatório executivo em Markdown
```

---

## 4. Histórico dos Marcos de Engenharia

### Marco 01: Fundação, Segurança e Preparação da Infraestrutura
* Estabelecimento da estrutura base do projeto com separação de responsabilidades (Page Objects, Subflows, Tests e Utils).
* Mecanismos de segurança no versionamento (`.gitignore` protegendo `.env`, logs e artefatos).
* Configuração do workspace Maestro (`config.yaml`) e diretrizes de governança em `GEMINI.md`.

### Marco 02: Node Runner, OTP Client e Reporter
* Desenvolvimento do orquestrador nativo em Node.js (`runner/run-tests.mts`), eliminando dependências exclusivas de shell script.
* Implementação do `runner/scenario-selector.mts` com validação estrita de identificadores (01 a 12), bloqueando execuções em lote (`all`) ou filtros por tag não suportados nesta etapa.
* Criação de `runner/maestro-process.mts` com proteção contra injeção de comandos via `DANGEROUS_SHELL_PATTERN`.
* Implementação do `runner/otp-client.mjs` com suporte a timeouts configuráveis, validação de formato e sanitização de logs e exceções (sem vazamento de credenciais ou URLs internas).
* Desenvolvimento do `runner/reporter.mts` com emissão determinística dos contratos `execution-summary.json` (v1.0.0) e `junit.xml`.

### Marco 03: QA Intelligent Analyzer Determinístico
* Portabilidade e evolução do analisador para TypeScript nativo (`qa-intelligence/analyze.mts`).
* Validação estrita do contrato de entrada (`execution-summary.json`), categorização determinística de falhas em categorias controladas (`TIMEOUT`, `ASSERTION_FAILURE`, `ELEMENT_NOT_FOUND`, `APP_CRASH`, `INFRASTRUCTURE_ERROR`, `SYSTEM_ERROR`, `UNKNOWN_FAILURE`).
* Sanitização mandatória de caminhos de arquivos e parâmetros, gerando `analysis-summary.json` (v1.0.0).

### Marco 04: AI Investigation Agent, Context Engineering, Grounding e Guardrails
* Desenvolvimento do agente de investigação (`qa-intelligence/agent.mts`) para análise orientada a dados.
* Context Engineering com Grounding estrito: estruturação de contexto sanitizado (`investigation-context.json`) contendo apenas evidências confirmadas.
* Guardrails estruturais determinísticos para validação da resposta do modelo de IA (`investigation-report.json`), verificando seções obrigatórias (`fatosConfirmados`, `hipotesesProvaveis`, `limitacoesDiagnostico`, `recomendacoesAcao`) e verificando a presença de marcadores ou termos controlados de categorias de falha.

### Marco 04.1: Integração Sintética entre Reporter, Analyzer e Investigation Agent
* Validação de integração ponta a ponta utilizando dados 100% sintéticos (sem execução no dispositivo físico nem consumo de chamadas de rede a modelos externos).
* Demonstração do pipeline sequencial: `execution-summary.json` -> `analyze()` -> `analysis-summary.json` -> `buildInvestigationContext()` -> validação por guardrails estruturais.
* **Ressalva Técnica:** A aprovação deste marco comprova a consistência dos contratos de dados, a preparação de contexto sintético e o funcionamento dos guardrails estruturais. Não constitui comprovação de qualidade cognitiva da IA, nem validação de eficácia na detecção de vazamentos semânticos complexos no mundo real.

### Marco 04.2: Experimento Manual com Modelo de IA Real
* Submissão exploratória manual de contexto estruturado para um modelo de IA externo e validação do retorno obtido.
* O arquivo de resposta submetido à validação foi rejeitado pelo validador com o erro `INVALID_MODEL_JSON`.
* **Ressalva Técnica e Causalidade:** A invalidez do JSON decorreu da não conformidade da carga recebida para validação. Não é tecnicamente cabível atribuir a origem do problema ao modelo gerador, uma vez que não houve captura do payload bruto original de transporte que permitisse comprovar essa relação causal.

### Marco 05: Infraestrutura Inicial de AI Evals
* Criação da estrutura preliminar de avaliação com o Golden Dataset inicial (15 casos sintéticos), definição inicial de rubricas e primeiros testes de integração.

### Marco 05.1: Consolidação Metodológica, Independência do Avaliador e Persistência Segura
* **Separação Conceitual Rigorosa:** Distinção formal entre Validação Estrutural (feita por código determinístico), Avaliação Semântica (feita por avaliador humano ou LLM Judge) e Decisão Final de Qualidade.
* **Eliminação de Avaliações Simuladas:** Remoção de anotações que simulavam julgamento humano. As anotações semânticas em `qa-intelligence/evals/dataset.mts` passaram a ser formalmente catalogadas como referências sintéticas propostas para calibração futura.
* **Golden Dataset v2.0.0:** Expansão para 17 casos sintéticos (4 positivos com variantes de paráfrase, 5 negativos estruturais/guardrails e 8 negativos semânticos com falhas cognitivas intencionais como alucinação, extrapolação e contradição factual).
* **Hard Gates Eliminatórios:** Implementação de regras em `evaluator.mts` onde respostas estruturalmente inválidas (rejeitadas por guardrails determinísticos) são imediatamente bloqueadas de prosseguir para avaliação semântica e recebem decisão final `REJECTED`.
* **Tratamento de Erros Internos da Infraestrutura:** Classificação explícita de exceções inesperadas como `INTERNAL_ERROR` da infraestrutura, marcando a avaliação da resposta do caso como inconclusiva (`NOT_EVALUATED`), sem atribuir aprovação ou rejeição indevida ao candidato.
* **Persistência Segura e Sanitizada:** Implementação de `qa-intelligence/evals/reporter.mts` que grava relatórios estruturados em `artifacts/results/evals/eval_<TIMESTAMP>/eval-summary.json` e `eval-report.md`, aplicando sanitização estrita de caminhos do sistema operacional para relatórios legíveis e portáveis.

---

## 5. Histórico de Execuções e Validações Mobile

A automação de testes mobile preserva a distinção entre execuções realizadas com o orquestrador PowerShell legado e as validações isoladas conduzidas com o Node Runner.

### A. Tabela Histórica de Execuções Mobile Anteriores

| Marco / Entrega | Data | Cenários | Duração Total | Pass Rate | Destaques Técnicos |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Suíte Inicial Linear** | 27/11/2026 | 8 | 6m16s | 8/8 (100%) | Primeira versão funcional sem cadeia de recuperação de estado. |
| **Isolamento de Estado & Tags** | 28/11/2026 | 8 | 6m23s | 8/8 (100%) | Implementação de ClearState, recuperação hierárquica e execução por tags. |
| **Relatórios e Evidências** | 29/11/2026 | 2 (smoke) | 2m11s | 2/2 (100%) | Formato `HTML-DETAILED`, isolamento por sessão e contagem via `manifest.json`. |
| **QA Intelligent Analyzer v1.1.0** | 02/12/2026 | 2 (smoke) + sintética | 1m59s | 100% real / 66% sint. | Analisador determinístico em PowerShell e template cognitivo de auditoria. |
| **Regressão Completa da Evolução** | 08/12/2026 | 12 | 14m09s | 12/12 (100%) | Suíte completa com 12 cenários funcionais; autenticação SMS até a Home via PowerShell. |

### B. Detalhamento da Regressão Completa de 12 Cenários (08/12/2026)

* **Orquestrador Utilizado:** Script PowerShell anterior (`run-tests.ps1`).
* **Cenários Executados:** 12 cenários (`01-validate-cpf-screen.yaml` a `12-validate-complete-login.yaml`).
* **Resultado Consolidado:** 12/12 cenários aprovados (100% PASS).
* **Duração Total da Suíte:** 14 minutos e 09 segundos.
* **Marco Funcional:** Validação de login completo via SMS até a tela Home autenticada através dos seletores técnicos comprovados por ID (`homeHeaderContainer`, `profileHeaderAvatarButton`).
* **Distinção Importante de Escopo:**
  * **Cenário 08:** Preenche credenciais válidas e valida a aterrissagem na tela de confirmação de conta / seleção de canal 2FA, acionando o botão `Cancelar` e descartando o fluxo.
  * **Cenário 12:** Realiza a jornada completa, aguarda a tela de confirmação SMS, obtém o token OTP via API e submete o código, aterrissando na Home autenticada.

### C. Validações Isoladas Posteriores com o Node Runner (10/12/2026)

Após a implementação do Node Runner, foram realizadas validações isoladas direcionadas exclusivamente ao Cenário 12:

* **Execução Aprovada em 10/12/2026:** Execução individual do Cenário 12 via Node Runner (`runner/run-tests.mts 12`) aprovada com duração total observada de **217482 ms** (~3m37s). O fluxo obteve o código OTP via `otp-client.mjs`, submeteu os dígitos e validou a chegada à Home autenticada.
* **Limitações Observadas de Estado Inicial:** A execução do Cenário 12 depende de o aplicativo estar em estado de desautenticação. Quando o aplicativo já se encontra previamente autenticado ou em telas intermediárias com sessões expiradas, o fluxo de entrada direta pode divergir da sequência esperada.
* **Ocorrência de Falhas Posteriores por Modais Promocionais:** Em execuções subsequentes de teste, foram observadas falhas decorrentes da exibição de modais promocionais dinâmicos e sazonais na tela Home logo após a conclusão do login, bloqueando a visibilidade imediata dos seletores de cabeçalho.
* **Decisão de Escopo da POC:** Foi deliberadamente decidido não expandir a automação para tratar modais promocionais dinâmicos da Home no escopo desta POC, mantendo o foco nas regras de autenticação e no contrato da suíte funcional.
* **Ressalva Metodológica:** A regressão histórica de 12 cenários de 08/12/2026 pertence ao histórico do orquestrador PowerShell. Ela **não deve ser apresentada como validação integral da versão atual do Node Runner**, uma vez que a suíte completa de 12 fluxos ainda não foi reexecutada no dispositivo sob o novo executor.

---

## 6. Comandos de Execução

### A. Validação Técnica Consolidada (Node.js Test Runner)

Executa a suíte técnica completa de 149 testes (OTP Client, Runner, Reporter, Analyzer, Agent e AI Evals):

```bash
node --test runner/otp-client.test.mjs runner/runner.test.mts runner/reporter.test.mts qa-intelligence/analyzer.test.mts qa-intelligence/agent.test.mts qa-intelligence/evals/evals.test.mts
```

### B. Framework de AI Evals CLI

Executa a avaliação local autônoma do Golden Dataset v2.0.0 contra a infraestrutura de avaliação:

```bash
node qa-intelligence/evals/runner.mts
```

Os relatórios estruturados e consolidados são persistidos em:
* `artifacts/results/evals/eval_<TIMESTAMP>/eval-summary.json`
* `artifacts/results/evals/eval_<TIMESTAMP>/eval-report.md`

### C. QA Intelligent Analyzer CLI (Determinístico)

Analisa os resultados estruturados de uma sessão e gera o resumo categorizado:

```bash
node qa-intelligence/analyze.mts "artifacts/results/<SESSION_ID>/execution-summary.json"
```

### D. Node Runner para Testes Mobile (Cenários Individuais)

Ponto de entrada nativo em Node.js com carregamento seguro de variáveis de ambiente:

```bash
# Executar cenário individual pelo identificador (01 a 12)
node --env-file=.env runner/run-tests.mts 02
node --env-file=.env runner/run-tests.mts 12

# Executar cenário individual com limpeza forçada de estado (ClearState)
node --env-file=.env runner/run-tests.mts 01 --clear-state
```

*Nota Operacional:* O seletor de cenários (`runner/scenario-selector.mts`) aceita exclusivamente IDs numéricos de `01` a `12` ou caminhos diretos de arquivo. Chamadas como `all`, `suite` ou `--tag` são intencionalmente rejeitadas nesta fase de desenvolvimento.

### E. Orquestrador Legado PowerShell (`run-tests.ps1`)

Alternativa legada preservada para referência operacional, executada em conformidade com as políticas corporativas (sem o uso de `ExecutionPolicy Bypass`):

```powershell
# Execução individual de cenário
.\run-tests.ps1 12

# Execução individual com ClearState
.\run-tests.ps1 01 -ClearState

# Execução da suíte completa (12 cenários)
.\run-tests.ps1 all

# Execução filtrada por tag
.\run-tests.ps1 -Tag otp
.\run-tests.ps1 -Tag smoke
.\run-tests.ps1 -Tag "smoke,negative"
```

---

## 7. Decisões Técnicas, Independência e Limitações

### A. Independência da Execução em Relação à IA
* A automação e a execução dos testes mobile com Maestro são **100% autônomas, determinísticas e independentes de IA**.
* O Node Runner executa os comandos Maestro via processo seguro e consulta o serviço de SMS/OTP através de requisições HTTPS sanitizadas, sem qualquer intervenção ou dependência de Large Language Models (LLMs) em tempo de execução.
* A utilização de IA é restrita à camada analítica de pós-execução (investigação de causa-raiz), submetida a guardrails estritos e ao framework de avaliação contínua.

### B. Decisões Técnicas Consolidadas
1. **Runner Baseado em TypeScript/ESM:** Migração para Node.js mantendo alinhamento de ecossistema com o restante da camada de observabilidade, com tipagem forte e validação estrita de contratos.
2. **Sanitização Ativa contra Injeção:** Bloqueio mandatório de caracteres de risco em parâmetros do shell no `runner/maestro-process.mts`.
3. **Isolamento de Erros no AI Evals:** Distinção explícita entre falhas de regra da resposta (rejeição) e falhas da própria infraestrutura (inconclusivo), evitando conclusões falsas sobre a qualidade de modelos.
4. **Resoluções de OTP Sanitizadas:** O cliente `otp-client.mjs` trata erros de rede e formato sem registrar o CPF completo ou URLs confidenciais em logs de saída pública.

### C. Limitações Conhecidas
1. **Fronteira Funcional do Escopo:** A POC encerra seu escopo na chegada à tela Home autenticada. Funcionalidades internas da Home (extrato de pontos, consulta de saldo, resgate de vouchers, abastecimento) não estão contempladas.
2. **Dependência de Conectividade Externa para OTP:** A conclusão bem-sucedida do Cenário 12 depende da estabilidade e disponibilidade da API de homologação para recuperação do código SMS.
3. **Interferência de Modais Dinâmicos pós-Home:** Conforme observado em execuções no dispositivo, modais promocionais da Home podem impactar asserções que esperam seletores específicos desobstruídos.
4. **Execução em Lote no Node Runner Ainda Inexistente:** O Node Runner está projetado e validado exclusivamente para execução isolada de cenários individuais (01 a 12).
5. **Avaliação Semântica Pendente:** Os 12 casos estruturalmente aceitos no Golden Dataset v2.0.0 possuem referências sintéticas propostas, mas permanecem como avaliações semânticas pendentes por não haver avaliador implementado no framework até o Marco 05.1.

---

## 8. Próximo Marco e Possibilidades Futuras

### Marco 06: LLM as a Judge (Próximo Passo)
O objetivo exclusivo definido para o Marco 06 é a implementação da avaliação semântica automatizada através de um modelo juiz (**LLM as a Judge**):
* Conexão com modelo de linguagem para atuar como avaliador independente das investigações técnicas geradas.
* Consumo das 7 rubricas semânticas fundamentais definidas em `qa-intelligence/evals/rubrics.mts`.
* Calibração das pontuações atribuídas contra as referências sintéticas propostas no Golden Dataset v2.0.0.
* Transformação das 12 avaliações atualmente pendentes em decisões de qualidade fundamentadas (`APPROVED` ou `REJECTED`).

### Possibilidades Futuras (Sem Compromisso de Implementação Nesta POC)
As seguintes frentes são possibilidades técnicas para evolução posterior do projeto, permanecendo sem compromisso ou prazo de entrega:
* Suporte a execução em lote (`all`) e seleção por tags no Node Runner.
* Integração de relatórios JUnit XML em pipelines automatizadas de CI/CD.
* Rotinas automáticas de retenção, rotação e expurgo de artefatos de execução antigos em `artifacts/results/`.
* Expansão da cobertura de testes para fluxos internos da Home pós-autenticação.
