# Maestro Mobile Automation POC — Premmia (`com.brapp.work`)

Prova de Conceito (POC) de automação de testes mobile utilizando **Maestro**, **YAML** e **JavaScript**, aplicando o padrão **Page Object Model (POM)** com mecanismo robusto de **isolamento de estado**, **execução seletiva por tags** e **orquestração híbrida Maestro/PowerShell** para fluxos de autenticação completos com verificação em duas etapas (2FA / OTP via SMS).

---

## 1. Tecnologias e Ambiente

* **Sistema Operacional:** Windows 11 Pro
* **Runtime de Automação:** Maestro CLI `2.12.1` (`C:\maestro\maestro\bin\maestro.bat`)
* **Ponte Android:** Android Debug Bridge (ADB) `1.0.41`
* **Dispositivo Físico:** Samsung Galaxy A15 (Android) conectado via USB
* **Aplicativo Sob Teste:** Premmia (`com.brapp.work`)
* **Orquestração Local:** PowerShell / CMD autônomo e independente de IA (`run-tests.ps1`) com suporte a fluxos de duas etapas para consulta de OTP
* **Análise Inteligente e Sanitização:** QA Intelligent Analyzer v1.1.0 (`qa-intelligence/analyze.ps1`)
* **Template de Auditoria Cognitiva:** Prompt estruturado para Google Gemini (`qa-intelligence/prompts/gemini-analysis-prompt.md`)

---

## 2. Estrutura do Projeto

```text
maestro-poc/
├── .env.example                    # Modelo para configuração local de credenciais e endpoint de OTP
├── .gitignore                      # Proteção de credenciais, logs e artefatos
├── config.yaml                     # Configuração global do workspace Maestro
├── GEMINI.md                       # Diretrizes permanentes de engenharia e automação
├── PROJECT_STATUS.md               # Histórico técnico, decisões e estado consolidado
├── README.md                       # Documentação principal e guia de execução
├── run-tests.ps1                   # Script de orquestração autônoma, medição e suporte a OTP
├── pages/                          # Page Objects (JavaScript alimentando output global)
│   ├── onboarding.js               # Seletores da tela inicial / boas-vindas
│   ├── authentication.js           # Seletores de CPF, senha, seleção de 2FA e confirmação SMS
│   └── home.js                     # Seletores da tela Home do usuário autenticado
├── subflows/                       # Fluxos modulares reutilizáveis com isolamento de estado (YAML)
│   ├── load-pages.yaml             # Carregador centralizado dos Page Objects
│   ├── navigate-to-cpf.yaml        # Inicialização estratégica e recuperação determinística até CPF
│   ├── navigate-to-password.yaml   # Navegação até senha com precedência de ClearState
│   ├── navigate-to-sms-confirmation.yaml # Navegação até tela de código SMS com gestão de modais
│   ├── authenticate-user.yaml      # Jornada reutilizável de autenticação completa
│   └── complete-login-stage-b.yaml # Etapa técnica complementar de submissão do OTP e validação da Home
├── tests/                          # Casos de teste funcionais categorizados por tags
│   └── authentication/
│       ├── 01-validate-cpf-screen.yaml
│       ├── 02-validate-cpf-mask.yaml
│       ├── 03-validate-continue-button.yaml
│       ├── 04-validate-invalid-cpf.yaml
│       ├── 05-validate-valid-cpf-continue-button.yaml
│       ├── 06-navigate-to-password-screen.yaml
│       ├── 07-validate-invalid-password.yaml
│       ├── 08-validate-successful-login.yaml
│       ├── 09-validate-sms-confirmation-screen.yaml
│       ├── 10-validate-sms-confirmation-code-input.yaml
│       ├── 11-validate-invalid-sms-code.yaml
│       └── 12-validate-complete-login.yaml
├── utils/                          # Scripts utilitários de suporte aos testes
│   ├── cpf-generator.js            # Gerador dinâmico de CPF (Módulo 11)
│   └── otp-client.js               # Cliente de consulta à API de homologação de OTP (SMS)
├── qa-intelligence/                # Módulo de inteligência de QA pós-execução (independente de IA)
│   ├── analyze.ps1                 # Analisador determinístico e sanitizador de resultados (v1.1.0)
│   └── prompts/                    # Templates de interpretação para auditoria e observabilidade
│       └── gemini-analysis-prompt.md # Prompt estruturado (Fatos, Hipóteses, Limitações, Recomendações)
├── exploration/                    # Testes exploratórios e registros pontuais
└── artifacts/                      # Evidências e resultados de execução (ignorado no versionamento)
    ├── hierarchy/                  # Snapshots JSON de hierarquia de tela
    └── results/                    # Sessões de execução por timestamp (report.html e evidências)
        └── <SESSION_ID>/           # Pasta da sessão no runner (yyyy-MM-dd_HHmmss_fff)
            ├── report.html         # Relatório estruturado HTML-DETAILED nativo
            ├── analysis-summary.json # Resumo sanitizado para ingestão por IA (QA Intelligent Analyzer)
            ├── analysis-report.md  # Relatório executivo de métricas em Markdown
            └── <TIMESTAMP_MAESTRO>/# Subdiretório intermediário gerado nativamente pelo Maestro (yyyy-MM-dd_HHmmss)
                └── <cenario>/      # Subpasta por cenário com manifest.json, commands.json e logs/
```

---

## 3. Mecanismo de Isolamento de Estado, Integração de OTP e Execução por Tags

A suíte implementa estratégias avançadas para garantir independência entre cenários, resiliência a falhas residuais e suporte a fluxos transacionais com fatores externos:

### A. Inicialização Configurável com ClearState
* **Modo Padrão (Reutilização de Processo):** Executa `launchApp: clearState: false, stopApp: false` para reaproveitar o processo do aplicativo, economizando tempo de inicialização quando o estado já é conhecido.
* **Modo Estrito (`-ClearState` / `CLEAR_STATE=true`):** Força `launchApp: clearState: true`, reinicializando os dados locais e garantindo uma sessão completamente limpa.
* **Precedência de ClearState:** Em subflows como `navigate-to-password.yaml` e `navigate-to-sms-confirmation.yaml`, a flag `CLEAR_STATE=true` prevalece estritamente sobre a visibilidade da tela destino, forçando a limpeza do app via `navigate-to-cpf.yaml` e reconstruindo deterministicamente a jornada.

### B. Cadeia Determinística de Recuperação de Estados Residuais
Caso o aplicativo seja deixado em uma tela intermediária por uma execução anterior ou falha, a cadeia de subflows avalia e recupera o estado de forma hierárquica e sem comandos redundantes:
1. **Modal de Cancelamento de 2FA Pré-Aberto:** Toca em `Confirmar` e aguarda a transição para Onboarding.
2. **Tela de Confirmação de Conta (2FA) / Seleção de Canal:** Toca em `Cancelar`, aguarda o modal "Deseja cancelar?", toca em `Confirmar` e aguarda a transição para Onboarding.
3. **Modal de Erro de Senha Inválida:** Toca em `Ok, entendi` para descartar o diálogo.
4. **Tela de Senha:** Executa comando `back` para retornar à tela de CPF.
5. **Tela de Onboarding / Boas-Vindas:** Toca em `Vamos começar?` para avançar à identificação por CPF.
6. **Confirmação Estrita e Limpeza Residual:** Aguarda a visibilidade de `input-cpf-signin-text-input` e executa limpeza preventiva de qualquer caractere residual (`eraseText`) com desfoque de campo.
7. **Tela de Confirmação SMS Aberta:** O subflow gerencia o descarte ou retorno controlado para emissão de novo código quando necessário.

### C. Integração Maestro e PowerShell para Consulta de OTP
Para cenários que requerem autenticação por código OTP via SMS (como o Cenário 12):
* O orquestrador `run-tests.ps1` coordena a execução em duas etapas quando necessário:
  1. O Maestro executa o fluxo até a tela de solicitação de código SMS.
  2. O PowerShell consulta o endpoint de homologação via API HTTPS sanitizada para recuperar o código OTP correspondente ao `TEST_CPF`.
  3. O código recuperado é injetado como variável controlada (`MAESTRO_OTP_CODE`) na etapa B (`complete-login-stage-b.yaml`), que preenche o input com perda de foco (blur), submete e valida a chegada à tela Home autenticada.
* Alternativamente, o subflow `authenticate-user.yaml` suporta a execução direta acionando `otp-client.js` via `runScript`.

### D. Classificação e Filtragem por Tags
Os cenários são categorizados por tags no cabeçalho YAML, permitindo execuções segmentadas e combinação de filtros:

| Tag | Cenários Mapeados | Propósito |
| :--- | :--- | :--- |
| `smoke` | 01, 08 | Validação rápida dos fluxos mais críticos de autenticação. |
| `positive` | 01, 02, 05, 06, 08, 09, 10, 12 | Cenários de sucesso e caminhos felizes. |
| `negative` | 03, 04, 07, 11 | Validações de erro, bloqueios, máscaras e códigos inválidos. |
| `cpf` | 01, 02, 03, 04, 05, 06 | Cenários centrados na tela de CPF e validações de input. |
| `password` | 06, 07, 08 | Cenários que interagem com a tela de senha e 2FA. |
| `otp` | 09, 10, 11, 12 | Cenários dedicados à confirmação por código OTP (SMS). |
| `e2e` | 12 | Fluxo de autenticação ponta a ponta até a Home autenticada. |
| `authentication` | 01 a 12 | Escopo global da jornada de autenticação. |

---

## 4. Cenários de Teste e Resultados Consolidados

### A. Tabela dos Cenários Funcionais da POC

| ID | Cenário | Arquivo | Tags | Escopo Principal |
| :---: | :--- | :--- | :--- | :--- |
| **01** | Validação da Tela de CPF | `tests/authentication/01-validate-cpf-screen.yaml` | `smoke`, `positive`, `cpf`, `authentication` | Validação da presença do campo de CPF (`input-cpf-signin-text-input`) e do botão Continuar. |
| **02** | Validação da Máscara do CPF | `tests/authentication/02-validate-cpf-mask.yaml` | `positive`, `cpf`, `authentication` | Preenchimento de massa fictícia, validação da máscara (`111.111.111-11`) e limpeza estrita. |
| **03** | Validação do Botão Continuar | `tests/authentication/03-validate-continue-button.yaml` | `negative`, `cpf`, `authentication` | Validação do botão desabilitado em 4 condições (vazio, 1 dígito, 10 dígitos e pós-limpeza). |
| **04** | Validação de CPF Inválido | `tests/authentication/04-validate-invalid-cpf.yaml` | `negative`, `cpf`, `authentication` | Consumo de CPF corrompido (JS), validação pré/pós-blur com mensagem de erro e botão desabilitado. |
| **05** | Validação de CPF Válido | `tests/authentication/05-validate-valid-cpf-continue-button.yaml` | `positive`, `cpf`, `authentication` | Consumo de CPF válido (JS), validação pré/pós-blur com botão habilitado e sem erro. |
| **06** | Navegação até a Tela de Senha | `tests/authentication/06-navigate-to-password-screen.yaml` | `positive`, `cpf`, `password`, `authentication` | Preenchimento de CPF cadastrado (`${TEST_CPF}`), avanço e validação dos elementos da tela de senha. |
| **07** | Validação de Senha Inválida | `tests/authentication/07-validate-invalid-password.yaml` | `negative`, `password`, `authentication` | Preenchimento de senha incorreta de 6 dígitos, validação do modal de erro e fechamento cirúrgico. |
| **08** | Validação de Senha Correta e Canal 2FA | `tests/authentication/08-validate-successful-login.yaml` | `smoke`, `positive`, `password`, `authentication` | Preenchimento de senha válida (`${TEST_PASSWORD}`), validação da tela de seleção de 2FA e cancelamento. |
| **09** | Validação da Tela de Confirmação SMS | `tests/authentication/09-validate-sms-confirmation-screen.yaml` | `positive`, `otp`, `authentication` | Navegação até a tela de confirmação SMS e validação de seus elementos visuais e de instrução. |
| **10** | Validação do Campo de Código SMS | `tests/authentication/10-validate-sms-confirmation-code-input.yaml` | `positive`, `otp`, `authentication` | Validação de digitação, máscara/comprimento e habilitação do botão Continuar. |
| **11** | Validação de Código SMS Inválido | `tests/authentication/11-validate-invalid-sms-code.yaml` | `negative`, `otp`, `authentication` | Inserção de código incorreto, submissão com perda de foco (blur) e validação da mensagem de erro. |
| **12** | Autenticação Completa via SMS até a Home | `tests/authentication/12-validate-complete-login.yaml` | `positive`, `otp`, `e2e`, `authentication` | Jornada completa: CPF, senha, seleção de SMS, obtenção de OTP, submissão e validação da Home autenticada. |

### B. Regressão Completa da Suíte com 12 Cenários (08/12/2026)

Em 08/12/2026 foi executada a regressão integral da suíte de autenticação expandida, cobrindo todos os 12 cenários funcionais:

* **Status Geral da Suíte:** 12/12 cenários funcionalmente aprovados (**100% PASS**).
* **Duração Total da Regressão:** **14m09s**.
* **Evidências Técnicas Geradas:** 12/12 cenários com evidências completas registradas (`manifest.json`, `commands.json`, logs de depuração do Maestro e device logcat).
* **Marco Funcional:** Validação bem-sucedida do login completo via SMS até a tela Home autenticada (Cenário 12), confirmando seletores por ID (`homeHeaderContainer`, `profileHeaderAvatarButton`).
* **Integração Híbrida Maestro/PowerShell:** Comunicação e repasse determinístico do token OTP obtido via API de homologação para injeção no fluxo de automação.
* **Preservação Arquitetural:** Suíte operando estritamente sob Page Object Model, tags de categorização e isolamento determinístico de estado com subflows modulares.

### C. Validação da Consolidação de Relatórios e Ressalvas Técnicas

Após a execução da regressão de 08/12/2026:
* **Validação Isolada da Consolidação de Relatórios:** A consolidação e geração dos relatórios estruturados (`report.html`, `analysis-summary.json`, `analysis-report.md`) foi validada de forma isolada sobre os artefatos reais produzidos durante a regressão de 14m09s.
* **Limitações Conhecidas do Relatório Consolidado:**
  * No relatório consolidado gerado pelo Maestro CLI / runner, o detalhamento individual de passos e a discriminação de duração por cenário individual podem apresentar limitações ou agregações decorrentes do modelo de execução multifluxo.
  * A duração acumulada de comandos inclui passos de subflows agregadores (`runFlow`), sendo naturalmente maior que o tempo de relógio decorrido.
* **Ausência de Nova Regressão Integral:** Após as correções e ajustes exclusivos voltados à consolidação de relatórios, **não foi realizada nova regressão integral de 12 cenários no dispositivo físico**, evitando execuções redundantes e preservando os artefatos validados da execução de 14m09s.

### D. Histórico Comparativo de Execuções Anteriores

| Marco do Projeto | Data | Cenários | Duração Total | Pass Rate | Escopo / Foco |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Antes do Isolamento** | 27/11/2026 | 8 | 6m16s | 8/8 (100%) | Suíte inicial linear sem recuperação de estado. |
| **Após Correções de Resiliência** | 28/11/2026 | 8 | 6m23s | 8/8 (100%) | 8 cenários com cadeia hierárquica de recuperação e ClearState. |
| **Validação QA Intelligent Analyzer** | 02/12/2026 | 2 (smoke) | 1m59s | 2/2 (100%) | Validação do analisador determinístico e template cognitivo. |
| **Regressão Integral da Evolução** | 08/12/2026 | 12 | 14m09s | 12/12 (100%) | Jornada completa: CPF, Senha, SMS/OTP e Home autenticada. |

---

## 5. Configuração Segura de Credenciais

Para proteger dados reais de usuários, credenciais sensíveis e URLs corporativas:

1. **Arquivo `.env`:** Crie uma cópia do arquivo `.env.example` nomeada como `.env`:
   ```bash
   cp .env.example .env
   ```
2. **Definição de Variáveis:** Preencha os valores autorizados de homologação:
   ```ini
   TEST_CPF=00000000000
   TEST_PASSWORD=SuaSenhaDeTeste
   OTP_API_BASE_URL=https://api-homologacao.exemplo.com/signin-otp
   ```
3. **Proteção Automática:** O arquivo `.env` está explicitamente ignorado no `.gitignore`.
4. **Isolamento de Artefatos:** Diretórios de artefatos (`artifacts/`) e arquivos temporários de execução não devem ser versionados.

---

## 6. Como Executar os Testes (Autônomo e Independente de IA)

O script `run-tests.ps1` é totalmente autônomo, não depende de ferramentas de IA para execução e orquestra chamadas com carregamento sob demanda de credenciais e resolução de OTP.

### A. Execução via Prompt de Comando (CMD)

```cmd
:: Executar cenário individual pelo identificador (ex.: Cenário 12)
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 12

:: Executar cenário individual com limpeza de estado (ClearState)
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 01 -ClearState

:: Executar suíte completa padrão (12 cenários)
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 all

:: Executar suíte completa com ClearState
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 all -ClearState

:: Executar por tag específica (ex.: otp, smoke, negative)
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 -Tag otp
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 -Tag smoke

:: Executar combinando múltiplas tags
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 -Tag "smoke,negative"
```

### B. Execução via PowerShell

```powershell
# Execução individual
.\run-tests.ps1 12

# Execução individual com ClearState
.\run-tests.ps1 01 -ClearState

# Suíte completa (12 cenários)
.\run-tests.ps1 all

# Filtragem por tag única
.\run-tests.ps1 -Tag otp

# Filtragem por múltiplas tags combinadas
.\run-tests.ps1 -Tag "smoke,negative"

# Filtragem por tag combinada com ClearState
.\run-tests.ps1 -Tag otp -ClearState
```

### C. Relatórios e Evidências Gerados

A cada execução (individual, por tags ou suíte completa), o runner integra nativamente os recursos do Maestro:
* **Identificador de Sessão Único:** Nomeado com precisão em milissegundos (`yyyy-MM-dd_HHmmss_fff`).
* **Relatório HTML-DETAILED Nativo:** Gravado em `artifacts/results/<SESSION_ID>/report.html`.
* **Evidências Granulares por Cenário:** Pasta estruturada sob `artifacts/results/<SESSION_ID>/<TIMESTAMP_MAESTRO>/<cenario>/` contendo:
  * `manifest.json`: Catálogo estruturado de artefatos indexados.
  * `commands.json`: Metadados e parâmetros de comandos executados.
  * `logs/maestro.log`: Log de depuração do motor Maestro.
  * `logs/device-logcat.txt`: Captura do logcat do Android durante o cenário.
* **Sumário no Terminal:** Exibição imediata do status, tempo decorrido, quantidade de cenários selecionados e caminhos dos relatórios gerados.

---

## 7. Limitações Técnicas e Riscos Conhecidos

1. **Escopo da POC Expandida:** A POC compreende 12 cenários funcionais cobrindo o fluxo de autenticação desde a tela inicial de onboarding até a Home autenticada via validação de código SMS. Cenários pós-login (navegação interna na Home, perfil, extrato, etc.) não fazem parte do escopo atual.
2. **Integração Híbrida para OTP:** A obtenção de código OTP no Cenário 12 depende da orquestração Maestro/PowerShell acessando o endpoint de homologação via HTTPS. Indisponibilidade de rede ou falha de conectividade na API de homologação inviabiliza a conclusão do Cenário 12.
3. **Limitações do Relatório Consolidado:** O detalhamento granular de passos e as durações individuais de cenários podem sofrer agregações ou restrições de exibição no relatório consolidado emitido após execuções multifluxo, em virtude de limitações do motor do Maestro CLI e do formato gerado.
4. **Ausência de Nova Regressão Integral pós-ajustes de Relatórios:** As correções específicas nos scripts de relatório e consolidação foram validadas exclusivamente com os artefatos reais da regressão de 08/12/2026. Não foi executada uma nova regressão integral completa após esses ajustes.
5. **Reutilização de Contexto de Autenticação:** A reutilização de sessão em execuções sem ClearState permanece como risco caso o token expire ou outro usuário seja utilizado. O parâmetro `-ClearState` deve ser priorizado quando o isolamento total for necessário.
6. **Particularidade de Perda de Foco (Blur):** Campos com validação por blur (CPF e código OTP) requerem toque explícito em elemento neutro (`cpfLabel`, `otpSubmitInfoText`) tanto para exibir mensagens de erro quanto para atualizar o estado de botões de avanço.
7. **Encoding Windows/JVM:** Expressões regulares com caracteres ASCII (ex.: `.*Vamos come.*`, `.*CPF inv.*lido\.`) contornam falhas na interpretação de UTF-8 pela JVM no Windows.
8. **Desacoplamento de IA:** O executor e os testes operam de forma 100% autônoma e determinística, sem qualquer dependência em tempo de execução de serviços ou APIs de IA.

---

## 8. Próximas Evoluções (Roadmap — Propostas Futuras Não Implementadas)

* **Cobertura de Funcionalidades Pós-Login:** Implementação de fluxos na Home autenticada (extrato de pontos, consulta de saldo, abastecimento, etc.).
* **Integração de IA via API nas Pipelines:** Conexão direta do analisador com a API do Google Gemini / Vertex AI para auditoria automática de execuções em esteiras de CI/CD.
* **Preflight Automatizado de Ambiente:** Rotina preventiva no runner para validação de ADB, dispositivo conectado, pacote instalado e variáveis do `.env` antes do disparo dos testes.
* **Relatórios JUnit XML:** Emissão padronizada de relatórios JUnit XML para publicação direta em dashboards de CI/CD.
* **Retenção e Limpeza Automática de Evidências:** Automação da rotação e limpeza de sessões antigas em `artifacts/results/`.
