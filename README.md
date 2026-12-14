# Maestro Mobile Automation POC — Premmia (`com.brapp.work`)

Prova de Conceito (POC) de automação de testes mobile com foco na jornada de autenticação do aplicativo Premmia (`com.brapp.work`), combinando **Maestro**, **YAML**, **JavaScript** e um orquestrador nativo em **Node.js (TypeScript/ESM)**. O projeto aplica o padrão **Page Object Model (POM)** com mecanismo de **isolamento de estado local (`ClearState`)**, **execução seletiva por identificador ou tags**, **resolução de OTP (SMS) via cliente HTTP sanitizado**, **emissão padronizada de relatórios estruturados (JSON e JUnit XML)** e **camada desacoplada de inteligência de QA pós-execução**.

Documento final de fechamento da POC para apresentação ao líder técnico e posterior integração da branch `feat/node-runner` à branch principal (`main`).

---

## 1. Tecnologias e Ambiente

* **Sistema Operacional:** Windows 11 Pro (Build 26100)
* **Ambiente de Runtime:** Node.js `v26.14.0` (suporte a TypeScript e ESM nativo)
* **Runtime de Automação Mobile:** Maestro CLI `2.12.1` (`C:\maestro\maestro\bin\maestro.bat`)
* **Ponte Android:** Android Debug Bridge (ADB) `1.0.41` (Platform-tools 36.0.0)
* **Java Runtime:** Java 25.0.1 LTS
* **Dispositivo Físico de Validação:** Samsung Galaxy A15 (Android) conectado via USB
* **Aplicativo Sob Teste:** Premmia (`com.brapp.work` — `br.com.petrobras.br.ma02.MainActivity`)
* **Orquestrador Nativo (Primário):** Node Runner (`runner/run-tests.mts`) com sanitização de comandos, preflight, suporte a tags, execução em lote e geração de relatórios JSON/JUnit
* **Orquestrador Legado (Referência):** PowerShell 5.1+ (`run-tests.ps1`) mantido para compatibilidade e histórico operacional
* **Camada Analítica Pós-Execução (Desacoplada):**
  * QA Intelligent Analyzer determinístico v1.0.0 (`qa-intelligence/analyze.mts`)
  * AI Investigation Agent v1.0.0 (`qa-intelligence/agent.mts`)
  * Framework de Avaliação Contínua AI Evals v2.0.0 (`qa-intelligence/evals/runner.mts`)

---

## 2. Estrutura do Projeto

```text
maestro-poc/
├── .env.example                            # Modelo seguro de variáveis de ambiente
├── .gitignore                              # Proteção de credenciais, logs e artefatos de execução
├── config.yaml                             # Configuração global do workspace Maestro
├── GEMINI.md                               # Diretrizes permanentes de engenharia e governança
├── PROJECT_STATUS.md                       # Estado consolidado, histórico técnico e decisões
├── README.md                               # Documentação técnica e guia de operação
├── run-tests.ps1                           # Orquestrador legado PowerShell (referência histórica)
├── pages/                                  # Page Objects em JavaScript (centralização de seletores)
│   ├── onboarding.js                       # Seletores da tela inicial e fechamento de onboarding pós-OTP
│   ├── authentication.js                   # Seletores de CPF, senha, seleção de 2FA e confirmação SMS
│   └── home.js                             # Seletores da tela Home autenticada e popup promocional
├── subflows/                               # Fluxos modulares reutilizáveis com tratamento de estado
│   ├── load-pages.yaml                     # Carregamento centralizado de Page Objects
│   ├── navigate-to-cpf.yaml                # Recuperação determinística e navegação até CPF
│   ├── navigate-to-password.yaml           # Navegação até senha com precedência de ClearState
│   ├── navigate-to-sms-confirmation.yaml   # Navegação até tela de código SMS com gestão de modais
│   ├── authenticate-user.yaml              # Subflow de autenticação modular
│   └── complete-login-stage-b.yaml         # Etapa B: preenchimento de OTP, sincronização e validação da Home
├── tests/                                  # Casos de teste funcionais categorizados por tags
│   └── authentication/
│       ├── 01-validate-cpf-screen.yaml
│       ├── 02-validate-cpf-mask.yaml
│       ├── 03-validate-continue-button.yaml
│       ├── 04-validate-invalid-cpf.yaml
│       ├── 05-validate-valid-cpf-continue-button.yaml
│       ├── 06-navigate-to-password-screen.yaml
│       ├── 07-validate-invalid-password.yaml
│       ├── 08-validate-successful-login.yaml       # Valida senha e seleção 2FA (cancela e descarta)
│       ├── 09-validate-sms-confirmation-screen.yaml
│       ├── 10-validate-sms-confirmation-code-input.yaml
│       ├── 11-validate-invalid-sms-code.yaml
│       └── 12-validate-complete-login.yaml         # Valida login completo até a Home autenticada
├── utils/                                  # Utilitários auxiliares de suporte aos testes
│   ├── cpf-generator.js                    # Gerador de CPFs válidos e inválidos (Módulo 11)
│   └── otp-client.js                       # Cliente legado de OTP para subflows Maestro
├── runner/                                 # Orquestrador nativo em Node.js / TypeScript (Primário)
│   ├── maestro-process.mts                 # Execução de processo seguro com proteção anti-injeção de shell
│   ├── otp-client.mjs                      # Cliente HTTP sanitizado para consulta de OTP na API de homologação
│   ├── otp-client.test.mjs                 # 35 testes unitários do cliente OTP
│   ├── preflight.mts                       # Validações pré-execução e verificação recursiva de subflows
│   ├── reporter.mts                        # Emissão de relatórios estruturados JSON e JUnit XML
│   ├── reporter.test.mts                   # 19 testes unitários do Reporter
│   ├── run-tests.mts                       # Ponto de entrada CLI do Node Runner
│   ├── runner.mts                          # Orquestrador central de execução de cenários e suítes
│   ├── runner.test.mts                     # 65 testes unitários e de integração do Runner
│   ├── scenario-selector.mts               # Descoberta, validação e seleção estrita por ID ou tag
│   ├── types.mts                           # Contratos de tipos, interfaces e enums do Runner
│   └── validate-otp.mjs                    # Script utilitário para validação direta de OTP via CLI
├── qa-intelligence/                        # Camada de inteligência de QA pós-execução (Opcional / Desacoplada)
│   ├── analyze.mts                         # QA Intelligent Analyzer determinístico (TypeScript)
│   ├── analyze.ps1                         # QA Intelligent Analyzer legado (PowerShell)
│   ├── analyzer.test.mts                   # 23 testes unitários do Analyzer
│   ├── agent.mts                           # AI Investigation Agent com Context Engineering e Guardrails
│   ├── agent.test.mts                      # 11 testes unitários do Investigation Agent
│   ├── prompts/
│   │   └── gemini-analysis-prompt.md       # Template estruturado de análise de causa-raiz
│   └── evals/                              # Framework de Avaliação Contínua (AI Evals)
│       ├── dataset.mts                     # Golden Dataset v2.0.0 com 17 casos sintéticos
│       ├── evaluator.mts                   # Avaliador estrutural e gestão de Hard Gates
│       ├── evals.test.mts                  # 14 testes unitários e de integração de AI Evals
│       ├── reporter.mts                    # Geração e persistência segura de relatórios de avaliação
│       ├── rubrics.mts                     # Definição das 7 rubricas semânticas fundamentais v2.0.0
│       ├── runner.mts                      # Ponto de entrada CLI do AI Evals Runner
│       └── types.mts                       # Tipos, contratos e constantes do framework de avaliação
└── artifacts/                              # Evidências e relatórios de execução (ignorado no versionamento)
    ├── hierarchy/                          # Snapshots JSON de hierarquias de tela
    └── results/                            # Sessões organizadas por timestamp (yyyy-MM-dd_HHmmss_fff)
        ├── <SESSION_ID>/
        │   ├── report-*.html               # Relatórios HTML por cenário ou etapa, conforme execução
        │   ├── execution-summary.json      # Resumo estruturado da execução (Contrato v1.0.0)
        │   ├── suite-summary.json          # Resumo consolidado de suíte / tags
        │   ├── junit.xml                   # Relatório padronizado JUnit XML para esteiras CI/CD
        │   ├── analysis-summary.json       # Relatório gerado pelo QA Intelligent Analyzer
        │   ├── analysis-report.md          # Resumo executivo em Markdown do Analyzer
        │   └── <TIMESTAMP_MAESTRO>/        # Logs e comandos detalhados de cada cenário
        └── evals/                          # Diretório isolado para relatórios do framework AI Evals
```

---

## 3. Isolamento de Estado, Resolução de OTP e Execução por Tags

### A. Gerenciamento de Estado e Precedência de ClearState
* **Reutilização de Processo (Modo Rápido):** `launchApp: clearState: false, stopApp: false` reutiliza a instância do aplicativo quando o estado inicial é conhecido.
* **Limpeza Estrita (`--clear-state`):** Força `launchApp: clearState: true`, limpando os dados locais do app para reconstruir o estado inicial. Não garante isolamento de dados ou sessões mantidos no backend.
* **Precedência de ClearState:** Nos subflows de preparação (`navigate-to-password.yaml`, `navigate-to-sms-confirmation.yaml`), o parâmetro `CLEAR_STATE=true` sobrepõe qualquer tela visível, acionando deterministicamente `navigate-to-cpf.yaml` para reconstruir o fluxo a partir do zero.

### B. Cadeia Determinística de Recuperação de Estados Residuais
Caso o aplicativo esteja em tela intermediária ou estado inesperado decorrente de execuções anteriores, os subflows executam uma cadeia hierárquica sem redundâncias:
1. **Modal de Cancelamento de 2FA Pré-Aberto:** Toca em `Confirmar` e aguarda retorno ao Onboarding.
2. **Tela de Confirmação de Conta (Seleção de Canal 2FA):** Toca em `Cancelar`, aguarda diálogo "Deseja cancelar?", confirma e retorna ao Onboarding.
3. **Modal de Senha Incorreta:** Toca em `Ok, entendi` para descartar o alerta.
4. **Tela de Senha Aberta:** Executa `back` para recuar até a tela de CPF.
5. **Tela de Boas-Vindas (Onboarding):** Toca em `Vamos começar?` para avançar ao CPF.
6. **Limpeza Residual do Campo CPF:** Aguarda `input-cpf-signin-text-input`, executa `eraseText` preventivo e desfoque do campo.
7. **Tela de Confirmação SMS:** Gerencia retorno ou prosseguimento controlado conforme o cenário.

### C. Cliente HTTP de OTP e Orquestração do Cenário 12
Para fluxos com verificação em duas etapas por SMS (Cenário 12):
* O orquestrador coordena a execução em **dois ciclos técnicos do Maestro**, consolidados em um **único resultado lógico**:
  1. **Etapa A (`stage_a`):** O Maestro executa a navegação completa de onboarding, CPF, senha e seleção de SMS até a tela de confirmação de código.
  2. **Consulta Intermediária (`otp_fetch`):** O Node Runner invoca `runner/otp-client.mjs`, consultando a API HTTPS de homologação com sanitização de logs e timeout configurável para obter o código OTP vinculado ao `TEST_CPF`.
  3. **Etapa B (`stage_b`):** O Maestro executa `subflows/complete-login-stage-b.yaml` injetando `MAESTRO_OTP_CODE`, preenche os 6 dígitos, dispara a perda de foco (blur), submete, trata condicionalmente o onboarding/popup promocional e valida a aterrissagem na Home autenticada.

### D. Classificação e Filtragem por Tags
Os cenários são indexados por tags no cabeçalho YAML, permitindo execuções segmentadas pelo Node Runner:

| Tag | Cenários Mapeados | Propósito |
| :--- | :--- | :--- |
| `smoke` | 01, 08 | Validação rápida da chegada ao CPF e aceitação da senha com tela de 2FA. |
| `positive` | 01, 02, 05, 06, 08, 09, 10, 12 | Cenários de caminho feliz e validações de sucesso. |
| `negative` | 03, 04, 07, 11 | Validações de erro: CPF inválido, senha incorreta, código OTP incorreto e botões desabilitados. |
| `cpf` | 01, 02, 03, 04, 05, 06 | Validações centradas na tela de CPF, máscara e regras de habilitação. |
| `password` | 06, 07, 08 | Cenários que envolvem preenchimento e validação da tela de senha. |
| `otp` | 09, 10, 11, 12 | Cenários que interagem com a tela de confirmação SMS e código OTP. |
| `e2e` | 12 | Fluxo completo ponta a ponta: Onboarding -> CPF -> Senha -> SMS -> OTP -> Home. |
| `authentication` | 01 a 12 | Escopo global completo da jornada de autenticação da POC. |

---

## 4. Cenários de Teste e Resultados Comprovados

### A. Tabela dos 12 Cenários Funcionais da POC

| ID | Cenário | Arquivo | Tags | Escopo Principal |
| :---: | :--- | :--- | :--- | :--- |
| **01** | Validação da Tela de CPF | `tests/authentication/01-validate-cpf-screen.yaml` | `smoke`, `positive`, `cpf`, `authentication` | Presença do campo `input-cpf-signin-text-input` e botão Continuar. |
| **02** | Validação da Máscara do CPF | `tests/authentication/02-validate-cpf-mask.yaml` | `positive`, `cpf`, `authentication` | Digitação de 11 dígitos, verificação da máscara `111.111.111-11` e limpeza. |
| **03** | Validação do Botão Continuar | `tests/authentication/03-validate-continue-button.yaml` | `negative`, `cpf`, `authentication` | Botão desabilitado com campo vazio, 1 dígito, 10 dígitos e pós-limpeza. |
| **04** | Validação de CPF Inválido | `tests/authentication/04-validate-invalid-cpf.yaml` | `negative`, `cpf`, `authentication` | CPF com dígitos verificadores corrompidos; valida erro pós-blur. |
| **05** | Validação de CPF Válido | `tests/authentication/05-validate-valid-cpf-continue-button.yaml` | `positive`, `cpf`, `authentication` | CPF com cálculo Módulo 11 válido; botão habilitado pós-blur sem erro. |
| **06** | Navegação até a Tela de Senha | `tests/authentication/06-navigate-to-password-screen.yaml` | `positive`, `cpf`, `password`, `authentication` | CPF cadastrado (`${TEST_CPF}`), avanço e validação dos elementos de senha. |
| **07** | Validação de Senha Inválida | `tests/authentication/07-validate-invalid-password.yaml` | `negative`, `password`, `authentication` | Senha incorreta de 6 dígitos; validação e fechamento do modal de erro. |
| **08** | Validação de Senha Correta e Canal 2FA | `tests/authentication/08-validate-successful-login.yaml` | `smoke`, `positive`, `password`, `authentication` | Senha válida (`${TEST_PASSWORD}`); validação da seleção de canal 2FA e cancelamento intencional (não avança além do canal). |
| **09** | Validação da Tela de Confirmação SMS | `tests/authentication/09-validate-sms-confirmation-screen.yaml` | `positive`, `otp`, `authentication` | Seleção de SMS e validação de textos instrutivos da tela de código. |
| **10** | Validação do Campo de Código SMS | `tests/authentication/10-validate-sms-confirmation-code-input.yaml` | `positive`, `otp`, `authentication` | Digitação no campo OTP, validação de 6 dígitos e habilitação do botão. |
| **11** | Validação de Código SMS Inválido | `tests/authentication/11-validate-invalid-sms-code.yaml` | `negative`, `otp`, `authentication` | Inserção de código incorreto; validação da mensagem de erro e permanência. |
| **12** | Autenticação Completa via SMS até a Home | `tests/authentication/12-validate-complete-login.yaml` | `positive`, `otp`, `e2e`, `authentication` | Jornada E2E completa: CPF, Senha, SMS, consulta de OTP via API, submissão, tratamento de modais e validação da Home autenticada. |

> **Distinção Fundamental de Escopo:** O **Cenário 08** valida a aceitação da senha e a chegada à seleção do canal de confirmação (2FA), acionando `Cancelar` para encerrar o teste. Os cenários 09 a 11 validam a tela SMS, o campo de código e a rejeição de código incorreto. O **Cenário 12** é o único responsável pelo fluxo E2E completo, incluindo consulta do OTP válido e validação da Home autenticada.

---

### B. Regressão Mobile Consolidada com Node Runner (14/12/2026)

Em 14/12/2026 foi executada a regressão funcional completa da suíte de 12 cenários utilizando o **Node Runner nativo** em dispositivo físico:

* **Sessão:** `2026-12-14_102409_313`
* **Comando Executado:**
  ```bash
  node --env-file=.env runner/run-tests.mts --tag authentication --clear-state
  ```
* **Ambiente de Teste:** Samsung Galaxy A15 (dispositivo físico Android conectado via USB), Windows 11 Pro.
* **Cenários Selecionados e Executados:** **12 cenários** (01 a 12).
* **Resultado Consolidado:** **12 PASS, 0 FAIL, 0 ERROR, 0 não executados** (**100% de aprovação**).
* **Duração Total da Suíte:** **1504559 ms** (**25m04s**).
* **Exit Code:** **0**.
* **Validação do Cenário 12:** Aprovado com sucesso em ambas as etapas técnicas (Etapa A de navegação e Etapa B de preenchimento do OTP e validação da Home), com consulta intermediária e injeção do token via `otp-client.mjs`.
* **Consistência de Relatórios Verificada:**
  * `execution-summary.json` (Contrato v1.0.0) e `suite-summary.json` gerados com contagens íntegras.
  * `junit.xml` emitido com totais estritamente consistentes com os arquivos JSON (12 testes, 12 sucessos, 0 falhas, 0 erros, 0 ignorados).
  * **13 relatórios HTML** encontrados (11 arquivos `report-01.html` a `report-11.html` e 2 arquivos do cenário 12: `report-stage-a.html` e `report-stage-b.html`). A consolidação ocorre nos relatórios estruturados.
* **Execução do QA Intelligent Analyzer sobre os Resultados Reais:**
  * Executado sobre `execution-summary.json` da sessão `2026-12-14_102409_313`.
  * Status da Análise: **APROVADA**.
  * Taxa de Aprovação: **100%**.
  * Exit Code: **0**.
  * Artefatos `analysis-summary.json` e `analysis-report.md` gerados com sucesso na pasta da sessão.

---

### C. Regressão Técnica dos Componentes de Suporte (11/12/2026)

Em 11/12/2026 foi realizada a validação técnica de todos os módulos TypeScript e JavaScript com o runner de testes nativo do Node.js (`node --test`):

* **Total de Testes:** **167 aprovados** em **21 suítes**.
* **Falhas, Cancelamentos e Testes Ignorados:** **0**.
* **Exit Code:** **0**.
* **Distribuição dos Testes Unitários:**
  * **Node Runner (`runner/runner.test.mts`):** 65 testes.
  * **OTP Client (`runner/otp-client.test.mjs`):** 35 testes.
  * **QA Intelligent Analyzer (`qa-intelligence/analyzer.test.mts`):** 23 testes.
  * **Reporter (`runner/reporter.test.mts`):** 19 testes.
  * **AI Evals Framework (`qa-intelligence/evals/evals.test.mts`):** 14 testes.
  * **AI Investigation Agent (`qa-intelligence/agent.test.mts`):** 11 testes.

---

### D. Histórico Comparativo de Execuções Mobile

| Rodada / Marco | Data | Orquestrador | Cenários | Duração Total | Pass Rate | Destaques Operacionais |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Suíte Inicial Linear** | 27/11/2026 | PowerShell | 8 | 6m16s | 8/8 (100%) | Primeira versão funcional sem cadeia de recuperação de estado. |
| **Isolamento e ClearState** | 28/11/2026 | PowerShell | 8 | 6m23s | 8/8 (100%) | Introdução de ClearState e recuperação de estados residuais. |
| **QA Analyzer v1.1.0** | 02/12/2026 | PowerShell | 2 (smoke) | 1m59s | 2/2 (100%) | Analisador determinístico e template cognitivo inicial. |
| **Regressão PowerShell** | 08/12/2026 | PowerShell | 12 | 14m09s | 12/12 (100%) | Primeira regressão com 12 cenários e autenticação SMS completa. |
| **Regressão Intermediária** | 11/12/2026 | Node Runner | 12 | 24m26s | 11/12 (91,7%) | Primeira regressão integral com Node Runner; falha no cenário 12 durante a sincronização da Home (exit code 1). |
| **Regressão Consolidada** | 14/12/2026 | Node Runner | 12 | 25m04s | 12/12 (100%) | Validação final de fechamento da POC: sessão `2026-12-14_102409_313`. |

> **Nota Metodológica sobre Desempenho e Causalidade:** As comparações de tempo de execução entre rodadas (ex.: 14m09s no PowerShell vs. 24m26s e 25m04s no Node Runner) **não foram obtidas sob condições laboratoriais controladas**. Fatores como latência da conexão de rede para a API de homologação do OTP, aquecimento e retenção de memória no dispositivo físico Android, variações de tempo de animação e renderização do aplicativo Premmia e o tempo de inicialização de processos afetam a medição. Portanto, **não é tecnicamente cabível atribuir causalidade definitiva entre a linguagem do orquestrador e os tempos observados**.

---

### E. Correção Funcional em Sincronização da Home e Carrossel de Onboarding

Durante as rodadas de validação com o Node Runner, foi identificada a exibição intermitente de um carrossel de onboarding logo após a submissão do OTP no Cenário 12. Foram aplicados os seguintes ajustes pontuais:
* **`pages/onboarding.js`:** Adicionado o seletor `closeIconButton: 'onboarding-close-icon-button'`.
* **`subflows/complete-login-stage-b.yaml`:** Adicionado tratamento condicional para o fechamento do carrossel caso esteja visível, preservando o tratamento já existente de popup promocional (`homePopupCloseButton`) e as asserções finais estritas da Home autenticada (`homeHeaderContainer`, `authenticatedIndicator`).
* **Nota Técnica de Validação:** O tratamento condicional foi implementado para a presença e a ausência do carrossel. A chegada à Home foi validada na execução individual de 14/12/2026 (sessão `2026-12-14_100702_599`, 313872 ms no total, exit code 0) e na regressão integral posterior. O acionamento efetivo do fechamento e a validação separada de ambos os caminhos condicionais não foram confirmados.

---

## 5. Configuração Segura de Credenciais

Para proteger credenciais corporativas, tokens de acesso e números de documentos reais:

1. **Arquivo `.env`:** Crie o arquivo local `.env` a partir do modelo seguro:
   ```powershell
   # Somente na primeira configuração; não sobrescreve um .env existente
   if (-not (Test-Path .env)) { Copy-Item .env.example .env }
   ```
2. **Definição de Variáveis de Homologação:** Preencha somente no `.env` local com dados de teste autorizados. O exemplo abaixo reproduz as chaves do `.env.example`, sem valores reais.
   ```ini
   TEST_CPF=
   TEST_PASSWORD=
   INVALID_SMS_CODE=
   OTP_API_BASE_URL=
   ```
3. **Proteção de Versionamento:** O arquivo `.env` está estritamente listado no `.gitignore`.
4. **Isolamento de Artefatos:** Diretórios de logs brutos, capturas de tela e pastas de resultados (`artifacts/results/`) são ignorados no Git para reduzir o risco de exposição no versionamento. Evidências brutas podem conter dados sensíveis; não compartilhar sem revisão e autorização.

---

## 6. Como Executar os Testes

O executor opera de forma autônoma e independente de IA, podendo ser disparado diretamente via terminal. Os resultados mobile dependem do aplicativo, do dispositivo e dos serviços externos.

### A. Execução com o Node Runner (Orquestrador Primário)

Pré-requisitos: Node.js, Maestro CLI, Java e ADB configurados; dispositivo de teste autorizado, conectado e desbloqueado, aplicativo instalado e `.env` local configurado.

```bash
# Executar cenário individual pelo identificador (01 a 12)
node --env-file=.env runner/run-tests.mts 12

# Executar cenário individual com limpeza estrita de estado (ClearState)
node --env-file=.env runner/run-tests.mts 01 --clear-state

# Executar todos os cenários com limpeza de estado
node --env-file=.env runner/run-tests.mts all --clear-state

# Executar suíte completa por tag
node --env-file=.env runner/run-tests.mts --tag authentication

# Executar suíte completa por tag com limpeza de estado (Modo Oficial da Regressão)
node --env-file=.env runner/run-tests.mts --tag authentication --clear-state

# Executar cenários de caminho feliz (positive) ou rápidos (smoke)
node --env-file=.env runner/run-tests.mts --tag smoke
node --env-file=.env runner/run-tests.mts --tag positive
node --env-file=.env runner/run-tests.mts --tag otp
```

### B. Validação Técnica da Suíte de Testes Unitários

Executa a validação consolidada dos 167 testes dos componentes TypeScript e JavaScript:

```bash
node --test runner/otp-client.test.mjs runner/runner.test.mts runner/reporter.test.mts qa-intelligence/analyzer.test.mts qa-intelligence/agent.test.mts qa-intelligence/evals/evals.test.mts
```

### C. QA Intelligent Analyzer CLI (Determinístico)

Analisa determinística e sanitizadamente o arquivo `execution-summary.json` de uma sessão:

```bash
node qa-intelligence/analyze.mts "artifacts/results/<SESSION_ID>/execution-summary.json"
```

### D. Framework de AI Evals CLI (Componente Opcional)

Executa a validação autônoma do Golden Dataset v2.0.0 contra a infraestrutura de avaliação:

```bash
node qa-intelligence/evals/runner.mts
```

### E. Orquestrador Legado PowerShell (Referência Operacional)

Mantido no repositório como alternativa legada compatível com PowerShell 5.1+:

```powershell
# Cenário individual
.\run-tests.ps1 12

# Suíte completa
.\run-tests.ps1 all -ClearState

# Execução por tags
.\run-tests.ps1 -Tag otp
.\run-tests.ps1 -Tag smoke
```

---

## 7. Relatórios Estruturados e Evidências

Os artefatos da execução são persistidos na pasta `artifacts/results/<SESSION_ID>/`:

1. **`report-*.html`:** Relatórios nativos `HTML-DETAILED` do Maestro por cenário ou etapa (na regressão de 14/12: `report-01.html` a `report-11.html`, `report-stage-a.html` e `report-stage-b.html`).
2. **`execution-summary.json`:** Contrato de dados estruturado (v1.0.0) contendo metadados da sessão, escopo, status de cada cenário, durações em milissegundos e categorias controladas de falha.
3. **`suite-summary.json`:** Resumo consolidado de execuções em lote ou por tags.
4. **`junit.xml`:** Relatório padronizado em XML compatível com dashboards de CI/CD (Jenkins, GitLab CI, GitHub Actions, Azure DevOps).
5. **`analysis-summary.json` & `analysis-report.md`:** Resumo de categorização de falhas e relatório executivo gerados após a execução separada do QA Intelligent Analyzer.
6. **Subpastas por Cenário (`<TIMESTAMP_MAESTRO>/<cenario>/`):**
   * `manifest.json`: Catálogo estruturado de artefatos.
   * `commands.json`: Lista de comandos enviados ao driver do dispositivo.
   * `logs/maestro.log`: Log de depuração do motor Maestro.
   * `logs/device-logcat.txt`: Captura de eventos do sistema Android durante a execução.

---

## 8. Limitações Técnicas e Riscos Conhecidos

1. **Dois Ciclos Técnicos no Cenário 12:** O fluxo de autenticação E2E requer duas invocações técnicas distintas do Maestro (Etapa A até a tela SMS e Etapa B com o OTP obtido via API). Embora o Node Runner consolide essas etapas em um único resultado lógico de cenário, trata-se de uma decisão da arquitetura atual para viabilizar a consulta intermediária fora do Maestro, sem afirmar que seja a única solução possível.
2. **Ambiente de Validação Exclusivo:** Embora o Node Runner e os scripts tenham sido projetados para compatibilidade multiplataforma (Linux, macOS, Windows), **a validação real com dispositivo físico nesta POC foi realizada exclusivamente em ambiente Windows 11**.
3. **Cliente OTP sem Política de Retry:** O cliente HTTP `runner/otp-client.mjs` possui suporte a timeout configurável, porém não possui política de novas tentativas (retry com backoff exponencial) implementada. Instabilidades na consulta intermediária (`otp_fetch`) podem impedir o início da Etapa B e reprovar o cenário 12.
4. **Comparações de Desempenho Não Controladas:** Conforme detalhado na seção 4.D, variações de tempo observadas entre execuções não possuem causalidade atribuída comprovadamente ao runtime.
5. **Estado da Camada de AI Evals:** O framework possui 17/17 casos sintéticos conformantes na infraestrutura de avaliação (Golden Dataset v2.0.0), porém **não há avaliação semântica real concluída**, permanecendo as avaliações semânticas pendentes por ausência de um modelo avaliador (LLM Judge) ou revisor humano integrado nesta fase.
6. **Fronteira Funcional do Escopo:** A POC encerra sua cobertura na validação da tela Home autenticada. Funcionalidades pós-login (extrato, saldo, abastecimento, etc.), fluxos de logout e desautenticação deliberada estão fora do escopo desta entrega.
7. **Perda de Foco (Blur) Obrigatória:** Inputs com validação em blur (CPF e OTP) requerem toque prévio em elemento neutro (`cpfLabel`, `otpSubmitInfoText`) para persistência de estado e habilitação dos botões.
8. **Desacoplamento de IA:** Componentes de IA não atuam em tempo de execução dos testes mobile. A análise de resultados estruturados é determinística; isso não garante resultados mobile idênticos em todas as execuções.

---

## 9. Próximos Passos Recomendados

* **Fechamento e versionamento:** Concluir a revisão de segurança, organizar commits, apresentar a POC ao líder técnico e integrar à `main` via Pull Request aprovado.
* **Cobertura de Logout e Funcionalidades da Home:** Implementação de subflow de logout determinístico e cenários de teste para navegação interna na Home.
* **Cliente OTP:** Avaliar retry limitado apenas para falhas transitórias e operações cuja repetição seja segura, conforme contrato da API.
* **Integração em Pipelines de CI/CD:** Incorporação do comando `node --env-file=.env runner/run-tests.mts --tag smoke` e publicação do `junit.xml` nas esteiras de integração contínua.
* **Validação em Ambientes Linux e macOS:** Homologação do Node Runner em agentes de execução Linux (Docker) e macOS (para futura expansão iOS).
* **Marco 06 (LLM as a Judge):** Implementação de modelo avaliador para análise semântica automatizada das investigações de causa-raiz geradas, utilizando as 7 rubricas de `qa-intelligence/evals/rubrics.mts`. Evolução adiada, após a ampliação da cobertura funcional.

---

## 10. Status da Revisão Pré-Versionamento

Conforme acordado no planejamento de entrega:
* A revisão pré-versionamento de segurança (auditoria manual de credenciais, dados sensíveis, endpoints e regras de `.gitignore`) **está registrada como pendente de realização manual pela responsável pelo projeto em etapa posterior**, antes da publicação e integração definitiva da branch `feat/node-runner` à branch `main`.

**Verificações prévias (14/12/2026):** `git diff --check` sem erros de whitespace reportados (avisos de LF/CRLF); `.env` e `artifacts/results/` ignorados; nenhum artefato rastreado nos caminhos consultados; `.env.example` conferido com valores vazios. A busca por palavras-chave listou arquivos candidatos, sem verificar valores ou histórico. A revisão manual do código, do histórico a integrar e da autorização do repositório permanece pendente. Não incluir arquivos locais não rastreados automaticamente.
