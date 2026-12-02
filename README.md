# Maestro Mobile Automation POC — Premmia (`com.brapp.work`)

Prova de Conceito (POC) de automação de testes mobile utilizando **Maestro**, **YAML** e **JavaScript**, aplicando o padrão **Page Object Model (POM)** com mecanismo robusto de **isolamento de estado** e **execução seletiva por tags**.

---

## 1. Tecnologias e Ambiente

* **Sistema Operacional:** Windows 11 Pro
* **Runtime de Automação:** Maestro CLI `2.12.1` (`C:\maestro\maestro\bin\maestro.bat`)
* **Ponte Android:** Android Debug Bridge (ADB) `1.0.41`
* **Dispositivo Físico:** Samsung Galaxy A15 (Android) conectado via USB
* **Aplicativo Sob Teste:** Premmia (`com.brapp.work`)
* **Orquestração Local:** PowerShell / CMD autônomo e independente de IA (`run-tests.ps1`)
* **Análise Inteligente e Sanitização:** QA Intelligent Analyzer v1.1.0 (`qa-intelligence/analyze.ps1`)
* **Template de Auditoria Cognitiva:** Prompt estruturado para Google Gemini (`qa-intelligence/prompts/gemini-analysis-prompt.md`)

---

## 2. Estrutura do Projeto

```text
maestro-poc/
├── .env.example                    # Modelo para configuração local de credenciais
├── .gitignore                      # Proteção de credenciais, logs e artefatos
├── config.yaml                     # Configuração global do workspace Maestro
├── GEMINI.md                       # Diretrizes permanentes de engenharia e automação
├── PROJECT_STATUS.md               # Histórico técnico, decisões e estado consolidado
├── README.md                       # Documentação principal e guia de execução
├── run-tests.ps1                   # Script de orquestração autônoma e medição de tempo
├── pages/                          # Page Objects (JavaScript alimentando output global)
│   ├── onboarding.js               # Seletores da tela inicial
│   └── authentication.js           # Seletores de CPF, senha, 2FA e modais de erro/cancelamento
├── subflows/                       # Fluxos modulares reutilizáveis com isolamento de estado (YAML)
│   ├── load-pages.yaml             # Carregador centralizado dos Page Objects
│   ├── navigate-to-cpf.yaml        # Inicialização estratégica e recuperação determinística até CPF
│   └── navigate-to-password.yaml   # Navegação até senha com precedência de ClearState
├── tests/                          # Casos de teste funcionais categorizados por tags
│   └── authentication/
│       ├── 01-validate-cpf-screen.yaml
│       ├── 02-validate-cpf-mask.yaml
│       ├── 03-validate-continue-button.yaml
│       ├── 04-validate-invalid-cpf.yaml
│       ├── 05-validate-valid-cpf-continue-button.yaml
│       ├── 06-navigate-to-password-screen.yaml
│       ├── 07-validate-invalid-password.yaml
│       └── 08-validate-successful-login.yaml
├── utils/                          # Scripts utilitários de suporte aos testes
│   └── cpf-generator.js            # Gerador dinâmico de CPF (Módulo 11)
├── qa-intelligence/                # Módulo de inteligência de QA pós-execução (independente de IA)
│   ├── analyze.ps1                 # Analisador determinístico e sanitizador de resultados (v1.1.0)
│   └── prompts/                    # Templates de interpretação para auditoria e observabilidade
│       └── gemini-analysis-prompt.md # Prompt estruturado (Fatos, Hipóteses, Limitações, Recomendações)
├── exploration/                    # Testes exploratórios e registros pontuais
└── artifacts/                      # Evidências e resultados de execução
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

## 3. Mecanismo de Isolamento de Estado e Execução por Tags

A suíte implementa estratégias avançadas para garantir independência entre cenários e resiliência a falhas ou interrupções prévias:

### A. Inicialização Configurável com ClearState
* **Modo Padrão (Reutilização de Processo):** Executa `launchApp: clearState: false, stopApp: false` para reaproveitar o processo do aplicativo, economizando tempo de inicialização quando o estado já é conhecido.
* **Modo Estrito (`-ClearState` / `CLEAR_STATE=true`):** Força `launchApp: clearState: true`, reinicializando os dados locais e garantindo uma sessão completamente limpa.
* **Precedência de ClearState:** Em `navigate-to-password.yaml`, a flag `CLEAR_STATE=true` prevalece estritamente sobre a visibilidade da tela de senha, forçando a limpeza do app via `navigate-to-cpf.yaml` e reconstruindo os passos até a tela de senha.

### B. Cadeia Determinística de Recuperação de Estados Residuais
Caso o aplicativo seja deixado em uma tela intermediária por uma execução anterior ou falha, o subflow `navigate-to-cpf.yaml` avalia e recupera o estado de forma hierárquica e sem comandos redundantes:
1. **Modal de Cancelamento de 2FA Pré-Aberto:** Toca em `Confirmar` e aguarda a transição para Onboarding.
2. **Tela de Confirmação de Conta (2FA):** Toca em `Cancelar`, aguarda o modal "Deseja cancelar?", toca em `Confirmar` e aguarda a transição para Onboarding.
3. **Modal de Erro de Senha Inválida:** Toca em `Ok, entendi` para descartar o diálogo.
4. **Tela de Senha:** Executa um único comando `back` para retornar à tela de CPF.
5. **Tela de Onboarding / Boas-Vindas:** Toca em `Vamos começar?` para avançar à identificação por CPF.
6. **Confirmação Estrita e Limpeza Residual:** Aguarda a visibilidade de `input-cpf-signin-text-input` e executa limpeza preventiva de qualquer caractere residual (`eraseText`) com desfoque de campo.

### C. Classificação e Filtragem por Tags
Os cenários são categorizados por tags no cabeçalho YAML, permitindo execuções segmentadas e combinação de filtros:

| Tag | Cenários Mapeados | Propósito |
| :--- | :--- | :--- |
| `smoke` | 01, 08 | Validação rápida dos fluxos mais críticos de autenticação. |
| `positive` | 01, 02, 05, 06, 08 | Cenários de sucesso e caminhos felizes. |
| `negative` | 03, 04, 07 | Validações de erro, bloqueios e validações de máscara. |
| `cpf` | 01, 02, 03, 04, 05, 06 | Cenários centrados na tela de CPF e validações de input. |
| `password` | 06, 07, 08 | Cenários que interagem com a tela de senha e 2FA. |
| `authentication` | 01 a 08 | Escopo global de autenticação. |

---

## 4. Cenários de Teste e Resultados Consolidados

### A. Tabela dos Cenários Funcionais da POC

| ID | Cenário | Arquivo | Tags | Escopo Principal |
| :---: | :--- | :--- | :--- | :--- |
| **01** | Validação da Tela de CPF | `tests/authentication/01-validate-cpf-screen.yaml` | `smoke`, `positive`, `cpf`, `authentication` | Validação da presença do campo de CPF (`input-cpf-signin-text-input`) e do botão Continuar. |
| **02** | Validação da Máscara do CPF | `tests/authentication/02-validate-cpf-mask.yaml` | `positive`, `cpf`, `authentication` | Preenchimento de massa fictícia, validação da máscara (`111.111.111-11`) e limpeza estrita. |
| **03** | Validação do Botão Continuar | `tests/authentication/03-validate-continue-button.yaml` | `negative`, `cpf`, `authentication` | Validação do botão desabilitado em 4 condições (vazio, 1 dígito, 10 dígitos e vazio pós-limpeza). |
| **04** | Validação de CPF Inválido | `tests/authentication/04-validate-invalid-cpf.yaml` | `negative`, `cpf`, `authentication` | Consumo de CPF corrompido (JS), validação pré-blur e pós-blur com mensagem de erro e botão desabilitado. |
| **05** | Validação de CPF Válido | `tests/authentication/05-validate-valid-cpf-continue-button.yaml` | `positive`, `cpf`, `authentication` | Consumo de CPF válido (JS), validação pré-blur e pós-blur com botão habilitado e sem erro. |
| **06** | Navegação até a Tela de Senha | `tests/authentication/06-navigate-to-password-screen.yaml` | `positive`, `cpf`, `password`, `authentication` | Preenchimento de CPF cadastrado (`${TEST_CPF}`), avanço e validação dos elementos da tela de senha. |
| **07** | Validação de Senha Inválida | `tests/authentication/07-validate-invalid-password.yaml` | `negative`, `password`, `authentication` | Preenchimento de senha incorreta de 6 dígitos, validação do modal de erro, fechamento e permanência na tela. |
| **08** | Validação de Senha Correta e Canal 2FA | `tests/authentication/08-validate-successful-login.yaml` | `smoke`, `positive`, `password`, `authentication` | Preenchimento de senha válida (`${TEST_PASSWORD}`), validação da tela de seleção de 2FA e acionamento de Cancelar (recuperação gerida pelo subflow). |

### B. Resultados das Validações de Isolamento e Resiliência (28/11/2026)

| Teste | Condição Inicial / Cenário | Resultado Original | Resultado Pós-Correção | Tempo Final |
| :--- | :--- | :---: | :---: | :---: |
| **V01** | CPF residual pré-existente (Cenário 02) | — | **PASS** | 1m07s |
| **V02** | Aplicativo totalmente fechado (Cenário 01) | — | **PASS** | 48s |
| **V03** | Inicialização com ClearState (Cenário 01) | — | **PASS** | 47s |
| **V04** | Recuperação da tela de senha (Cenário 02) | — | **PASS** | 1m10s |
| **V05** | Recuperação do modal de senha inválida | FAIL (53s) | **PASS** | 1m12s |
| **V06** | Recuperação da seleção do canal 2FA | FAIL (1m02s) | **PASS** | 1m21s |
| **V07** | Modal de cancelamento de 2FA pré-aberto | — | **PASS** | 1m05s |
| **V08** | Prioridade do ClearState sobre tela de senha (Cenário 08) | Inconsistência (50s)* | **PASS** | 1m38s |

*\* Na validação original com 50s, a tela de senha foi indevidamente reaproveitada e o ClearState foi ignorado. Após o ajuste de prioridade, a limpeza foi comprovadamente executada.*

### C. Execuções Seletivas por Tag (28/11/2026)
* **Tag `smoke` (Cenários 01 e 08):** 2/2 cenários **PASS** em 2m20s no executor (2m09s no motor Maestro).
* **Tags combinadas `smoke,negative`:** Aprovação informada pela responsável, sem duração registrada.

### D. Regressão Final da Suíte Completa (28/11/2026)
* **Status da Suíte:** 8/8 cenários aprovados (**100% PASS**)
* **Tempo Total do Script Orquestrador:** 6m23s
* **Tempo do Motor Maestro CLI:** 6m13s
* **Comando Executado:** `powershell -NoProfile -File .\run-tests.ps1 all`

### E. Comparativo Histórico da Suíte Completa
* **Antes do Isolamento (27/11/2026):** 6m16s
* **Após Isolamento Inicial (27/11/2026):** 6m12s
* **Após Correções Finais de Resiliência (28/11/2026):** 6m23s

> **Análise Técnica de Desempenho:** Os tempos da suíte completa permanecem consistentes e dentro da mesma faixa (~6m10s a 6m25s). Os resultados comprovam que a introdução do mecanismo de isolamento de estado **não tem como propósito ganho de velocidade em execuções sequenciais**, mas sim a entrega de **confiabilidade nas condições testadas, independência entre testes, flexibilidade de orquestração e capacidade de execução seletiva por tags**.

### F. Validações Práticas de Relatórios e Evidências (Entrega 2 — 29/11/2026)
* **Cenário 01 (Validação da Tela de CPF):**
  * **Resultado:** PASS (1/1 cenário aprovado).
  * **Duração:** 56,362s no motor Maestro CLI e 1m09s no script executor.
* **Tag `smoke` (Cenários 01 e 08):**
  * **Primeira Execução:** PASS (2/2 cenários aprovados) em 2m19s.
  * **Segunda Execução:** PASS (2/2 cenários aprovados) em 2m11s.
* **Recursos e Funcionalidades Validados na Prática:**
  * Emissão e integridade visual do relatório estruturado `HTML-DETAILED` nativo na raiz da sessão (`report.html`).
  * Organização das evidências por cenário sob o subdiretório intermediário gerado pelo Maestro (`<TIMESTAMP_MAESTRO>/<cenario>/`).
  * Contabilização recursiva precisa de cenários baseada na presença de `manifest.json` dentro da sessão.
  * Mensagens do terminal em padrão ASCII sem falhas de encoding no Windows CMD e PowerShell.
  * Proteção de artefatos e relatórios garantida via `.gitignore`, sem versionamento de dados sensíveis de execução.
* **Pendência Registrada:**
  * Validação prática do exit code e geração de relatório em cenário com falha provocada (comportamento de erro).

### G. Validações do QA Intelligent Analyzer v1.1.0 (Entrega 3 — 02/12/2026)

O módulo pós-execução `QA Intelligent Analyzer v1.1.0` foi validado em duas frentes estruturadas (real e sintética), seguido de uma demonstração manual de auditoria com modelo de linguagem (LLM):

1. **Validação Real (Sessão Real da Tag `smoke`):**
   * **Cenários Avaliados:** 01 (`01-validate-cpf-screen`) e 08 (`08-validate-successful-login`).
   * **Resultado Consolidado:** **2/2 cenários aprovados (100% de aprovação)**, status `APROVADA`.
   * **Evidências Registradas:** 2 cenários com evidências técnicas comprovadas via busca recursiva de `manifest.json`.
   * **Duração Oficial do Maestro:** **119053 ms** (~1m 59.05s).
   * **Comportamento Observado:** Extração determinística e íntegra de indicadores, sem dependência de dispositivo conectado ou runtime do Maestro no momento da análise.

2. **Validação Sintética (Tolerância a Falhas e Dados Ausentes):**
   * **Cenários Avaliados:** 3 cenários simulados em dados controlados.
   * **Resultado Consolidado:** **2 aprovados, 1 reprovado (66,67% de aprovação)**, status `COM FALHAS`.
   * **Identificação Técnica de Falhas:** Mapeamento determinístico da ação reprovada para a categoria técnica **`ASSERTION_FAILURE`**.
   * **Tratamento Resiliente de Dados Ausentes:** Métrica de duração ausente tratada graciosamente como `[Indisponível]` / `null`, sem interrupção do script e assegurando integridade na geração dos relatórios.

3. **Demonstração Manual de Interpretação por IA (Google Gemini):**
   * A demonstração de IA utilizou indicadores sintéticos fornecidos manualmente no prompt (conforme template `gemini-analysis-prompt.md`), sem integração direta com o JSON:
     * **Fatos:** Identificação dos 3 cenários avaliados (2 aprovados, 1 reprovado, taxa de 66,67%), 3 cenários com registros de manifesto técnico, mapeamento da falha associada a comando de asserção e registro de duração oficial ausente tratada como `null`.
     * **Hipóteses:** Formulação de hipótese técnica restrita à divergência de valor/visibilidade de elemento na asserção ou timeout de renderização; não se declaram causas externas (como backend, rede ou API) descartadas apenas pela ausência de evidências nos dados estruturados do cliente.
     * **Limitações:** Registro de duração oficial ausente no arquivo sintético; exclusão deliberada de parâmetros livres, valores digitados, mensagens de erro e seletores por conformidade com a política de segurança; amostra pontual de sessão única que não permite inferir instabilidade sistemática (*flakiness*).
     * **Recomendações (Exemplos Hipotéticos para Futuras Falhas Reais):** Apresentadas como diretrizes metodológicas aplicáveis a investigações de falhas reais futuras (ex.: reprodução isolada do cenário inspecionando a hierarquia de tela via `maestro hierarchy` no ponto da asserção, preservando a integridade das regras sem enfraquecer validações).

4. **Ressalva de Escopo de Execução:**
   * A suíte consolidada (8/8 cenários) **não foi executada integralmente** nesta etapa de validação do analisador. O analisador foi validado exclusivamente com a sessão real do smoke (2/2) e uma sessão sintética de teste com dados controlados.

---

## 5. Configuração Segura de Credenciais

Para proteger dados reais de usuários e credenciais sensíveis:

1. **Arquivo `.env`:** Crie uma cópia do arquivo `.env.example` nomeada como `.env`:
   ```bash
   cp .env.example .env
   ```
2. **Definição de Variáveis:** Preencha os valores de teste autorizados:
   ```ini
   TEST_CPF=00000000000
   TEST_PASSWORD=SuaSenhaDeTeste
   ```
3. **Proteção Automática:** O arquivo `.env` está explicitamente ignorado no `.gitignore`.
4. **Revisão de Artefatos Sensíveis:** Diretórios sob `artifacts/results/` e `artifacts/hierarchy/` podem registrar hierarquias e screenshots. Nunca versione arquivos contendo dados pessoais ou senhas reais.

---

## 6. Como Executar os Testes (Autônomo e Independente de IA)

O script `run-tests.ps1` é totalmente autônomo, não depende de ferramentas de IA para execução e orquestra chamadas com carregamento sob demanda de credenciais.

### A. Execução via Prompt de Comando (CMD)

```cmd
:: Executar cenário individual pelo identificador (ex.: Cenário 06)
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 06

:: Executar cenário individual com limpeza de estado (ClearState)
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 01 -ClearState

:: Executar suíte completa padrão
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 all

:: Executar suíte completa com ClearState
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 all -ClearState

:: Executar por tag específica
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 -Tag smoke
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 -Tag negative

:: Executar combinando múltiplas tags
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 -Tag "smoke,negative"
```

### B. Execução via PowerShell

```powershell
# Execução individual
.\run-tests.ps1 06

# Execução individual com ClearState
.\run-tests.ps1 01 -ClearState

# Suíte completa
.\run-tests.ps1 all

# Filtragem por tag única
.\run-tests.ps1 -Tag smoke

# Filtragem por múltiplas tags combinadas
.\run-tests.ps1 -Tag "smoke,negative"

# Filtragem por tag combinada com ClearState
.\run-tests.ps1 -Tag smoke -ClearState
```

### C. Relatórios e Evidências Gerados

A cada execução (individual, por tags ou suíte completa), o runner integra nativamente os recursos do Maestro:
* **Identificador de Sessão Único:** Nomeado com precisão em milissegundos (`yyyy-MM-dd_HHmmss_fff`).
* **Relatório HTML-DETAILED Nativo:** Gravado em `artifacts/results/<SESSION_ID>/report.html`.
* **Evidências Granulares por Cenário:** Pasta estruturada pelo Maestro sob `artifacts/results/<SESSION_ID>/<TIMESTAMP_MAESTRO>/<cenario>/` contendo:
  * `manifest.json`: Catálogo estruturado de artefatos indexados.
  * `commands.json`: Metadados e parâmetros de comandos executados.
  * `logs/maestro.log`: Log de depuração do motor Maestro.
  * `logs/device-logcat.txt`: Captura do logcat do Android durante o cenário.
* **Sumário no Terminal:** Exibição imediata do status, tempo decorrido, quantidade de cenários selecionados, quantidade de cenários com evidências comprovadas via busca recursiva de `manifest.json` e caminhos do relatório e das evidências.

### D. Execução do QA Intelligent Analyzer v1.1.0

O `QA Intelligent Analyzer` é uma ferramenta pós-execução desenvolvida em PowerShell que opera de forma 100% autônoma e desacoplada do runtime do Maestro, não exigindo execução de testes no dispositivo físico nem dependendo de serviços de IA.

#### 1. Arquitetura e Funcionamento Independente
* **Entrada de Dados:** Lê diretamente os artefatos estruturados gerados na pasta de sessão (`report.html`, `manifest.json` e `commands.json`).
* **Sanitização Estrita:** Aplica allowlists de comandos permitidos, mascara parâmetros livres, remove caminhos absolutos locais, IDs de usuário e credenciais.
* **Saída Padronizada:** Grava simultaneamente um resumo estruturado para máquinas (`analysis-summary.json`) e um relatório legível em Markdown (`analysis-report.md`) dentro da própria pasta da sessão.

#### 2. Comandos de Execução

```powershell
# Execução Automática (avalia a sessão real mais recente com report.html)
.\qa-intelligence\analyze.ps1

# Execução Automática via Prompt de Comando (CMD)
powershell -NoProfile -File .\qa-intelligence\analyze.ps1

# Execução por Sessão Específica
.\qa-intelligence\analyze.ps1 -SessionId "2026-11-29_183342_886"

# Execução por Sessão Específica via Prompt de Comando (CMD)
powershell -NoProfile -File .\qa-intelligence\analyze.ps1 -SessionId "2026-11-29_183342_886"
```

#### 3. Artefatos Gerados

* **`analysis-summary.json`:** JSON estruturado e sanitizado, ideal para ingestão automatizada ou auditoria via LLM, contendo status consolidado, taxa de aprovação, contagem de manifestos, métricas temporais e detalhes de falhas técnicas.
* **`analysis-report.md`:** Relatório executivo formatado com Resumo Executivo, Tempos de Execução por Cenário, Ranking das Etapas com Maior Duração (Top 5) com diferenciação entre comandos unitários e agregadores, Análise Técnica de Falhas e Metadados de Segurança.

#### 4. Extração Determinística de Indicadores e Semântica das Durações

O analisador estabelece distinções cruciais entre as métricas de tempo extraídas:
* **Duração Oficial do Maestro (`official_execution_total_ms`):** Tempo total oficial reportado no cabeçalho do `report.html` pelo motor do Maestro.
* **Soma de Etapas Não Sobrepostas (`sum_of_scenarios_ms`):** Tempo calculado a partir de comandos executados no nível raiz do cenário (`depth == 0`), eliminando a sobreposição temporal de subflows.
* **Duração Acumulada de Comandos (`accumulated_commands_ms`):** Somatório aritmético de todos os comandos registrados em `commands.json`. Como inclui comandos agregadores (ex.: `runFlow`) juntamente com seus passos internos, essa métrica é naturalmente inflada e tem finalidade exclusiva de auditoria granular.
* **Distinção Fundamental de Métricas:** As durações individuais calculadas pelas etapas não sobrepostas não equivalem necessariamente aos tempos oficiais dos cenários informados pelo Maestro.

#### 5. Classificação Técnica de Falhas
O analisador categoriza as falhas de forma determinística com base na ação executada, sem suposições subjetivas de causa-raiz:
* `ASSERTION_FAILURE`: Falha em asserções (`assertVisible`, `assertNotVisible`, `assertTrue`).
* `ELEMENT_INTERACTION_OR_TIMEOUT`: Falha em toques ou cliques (`tapOnElement`, `pressKey`).
* `INPUT_ACTION_FAILURE`: Falha em inserção ou limpeza de texto (`inputText`, `eraseText`).
* `SCROLL_OR_NAVIGATION_FAILURE`: Falha em rolagem ou gestos (`scroll`, `swipe`).
* `APP_LIFECYCLE_FAILURE`: Falha em ciclo de vida (`launchApp`, `stopApp`, `clearState`).
* `SUBFLOW_FAILURE`: Falha na invocação de fluxo modular (`runFlow`).
* `TECHNICAL_EXECUTION_FAILURE`: Outras falhas de execução técnica.

---

## 7. Limitações Técnicas e Riscos Conhecidos

1. **Escopo dos Cenários:** A POC compreende estritamente oito cenários funcionais focados no fluxo de autenticação e identificação inicial.
2. **Fronteira do Cenário 08:** O cenário 08 valida o redirecionamento bem-sucedido até a tela de seleção do canal de confirmação (SMS/E-mail) e aciona `Cancelar` ao final, mas **não confirma o cancelamento no modal subsequente**. A recuperação completa do estado e o retorno à tela inicial são de responsabilidade do subflow (`navigate-to-cpf.yaml`). O cenário não contempla envio de OTP, confirmação de código ou autenticação completa até a tela Home.
3. **Reutilização de Contexto de Autenticação:** A reutilização da tela de senha em execuções sem ClearState permanece como um risco conhecido; caso haja alteração de usuário entre testes ou expiração de token de sessão, o modo `-ClearState` deve ser priorizado.
4. **Generalização de Estados:** Os subflows cobrem os estados residuais identificados durante a POC (onboarding, senha, modal de senha incorreta, canal 2FA e modal de cancelamento de 2FA). Não há comprovação empírica de independência em todos os estados possíveis do aplicativo (ex.: telas de termos de uso, biometric prompts do SO ou erros de conectividade).
5. **Encoding Windows/JVM:** Expressões regulares com caracteres ASCII (ex.: `.*Vamos come.*`, `.*CPF inv.*lido\.`) contornam falhas na interpretação de UTF-8 pela JVM no Windows.
6. **Atributo `enabled: false`:** No React Native, o estado desabilitado reside no container pai; asserções estruturadas combinam `text` com `enabled: false`.
7. **Desacoplamento de IA e Operação Autônoma:** A IA ainda não possui integração automatizada (sem chamadas via API de dentro do runner ou do analisador) e não é requisito para executar testes ou gerar os relatórios. O uso de LLMs é estritamente manual, opcional e voltado à observabilidade analítica.
8. **Validações Pendentes e Restrição de Compartilhamento com IA:** A sanitização completa não foi comprovada, permanecendo pendentes testes automatizados específicos de sanitização e validação de casos extremos (ex.: entradas malformadas ou corrupção de artefatos). Vigora restrição estrita de segurança quanto ao compartilhamento de dados reais de execução com ferramentas de IA externas; dados reais de teste com credenciais ou dados sensíveis nunca devem ser submetidos a modelos externos. A suíte consolidada (8/8 cenários) não foi executada integralmente para o analisador.
9. **Divergência entre Métricas de Duração:** As durações individuais calculadas pelas etapas não sobrepostas não equivalem necessariamente aos tempos oficiais dos cenários informados pelo motor do Maestro.

---

## 8. Próximas Evoluções (Roadmap — Propostas Futuras Não Implementadas)

* **Próxima Prioridade:** Ampliação da cobertura funcional e avaliação de testes integrados Mobile, GraphQL e banco de dados, mediante alinhamento e acessos autorizados.
* **Integração Automatizada de IA via API (Proposta Futura):** Conexão direta entre o analisador e a API do Google Gemini / Vertex AI para análise e auditoria autônoma de falhas diretamente nas esteiras de CI/CD (atualmente a análise opera via template manual).
* **Preflight Automatizado (Proposta Futura):** Desenvolvimento de rotina prévia de validação de ambiente (verificação de conexão USB via ADB, autorização de depuração, binário do Maestro, aplicativo instalado e validação de formato do `.env`).
* **Relatórios JUnit XML (Proposta Futura):** Emissão padronizada de relatórios em formato JUnit XML para integração direta com dashboards de esteiras contínuas (ainda não implementada; formato HTML-DETAILED já implementado no código).
* **Organização e Rotação de Evidências:** Automação de retenção e rotação de sessões antigas de evidências em `artifacts/results/` por execução.
