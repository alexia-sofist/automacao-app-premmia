# Status do Projeto — Maestro Mobile Automation POC (`com.brapp.work`)

**Data de Atualização:** 08 de dezembro de 2026<br>
**Ambiente:** Windows 11 Pro (Build 26100)<br>
**Repositório Local:** `.` (raiz do repositório `maestro-poc`)<br>
**Branch de Trabalho:** Evolução da POC de Autenticação Mobile<br>
**Status Geral:** 12/12 cenários funcionais aprovados (100% PASS)

---

## 1. Objetivo e Escopo Consolidado

Desenvolver e consolidar uma Prova de Conceito (POC) local, funcional, autônoma e profissional de automação de testes mobile para o aplicativo **Premmia** (`com.brapp.work`) no Android, utilizando **Maestro**, **YAML** e **JavaScript**, com arquitetura baseada no padrão **Page Object Model (POM)**, enriquecida com **isolamento de estado**, **execução seletiva por tags**, **orquestração híbrida Maestro/PowerShell para resolução de OTP via SMS** e consolidação da camada de inteligência e observabilidade de QA com o **QA Intelligent Analyzer v1.1.0**.

O escopo funcional cobre a jornada completa de autenticação, desde a identificação inicial por CPF, validação de senha, seleção de canal 2FA, recebimento e preenchimento de código OTP via SMS, até a validação da tela Home autenticada.

---

## 2. Tecnologias e Versões

* **Sistema Operacional:** Windows 11 Pro (Build 26100)
* **Runtime de Automação:** Maestro CLI `2.12.1` (`C:\maestro\maestro\bin\maestro.bat`)
* **Ponte Android (ADB):** Versão `1.0.41` (Platform-tools 36.0.0)
* **Java Runtime:** Java 25.0.1 LTS
* **Dispositivo Físico:** Samsung Galaxy A15 (Android) conectado via USB
* **Aplicativo Sob Teste:** Premmia (`com.brapp.work` - `br.com.petrobras.br.ma02.MainActivity`)
* **Orquestrador de Testes:** Script PowerShell / CMD autônomo (`run-tests.ps1`) com suporte à resolução de OTP em duas etapas
* **Análise Inteligente e Sanitização:** QA Intelligent Analyzer v1.1.0 (`qa-intelligence/analyze.ps1`) em PowerShell 5.1+
* **Template de Auditoria Cognitiva:** Google Gemini Analysis Template v1.1.0 (`qa-intelligence/prompts/gemini-analysis-prompt.md`)

---

## 3. Arquitetura do Repositório

```text
maestro-poc/
├── .env.example                    # Template de credenciais e endpoint de OTP
├── .gitignore                      # Proteção de credenciais (.env), logs e artefatos
├── config.yaml                     # Configuração do workspace Maestro (testOutputDir e flows)
├── GEMINI.md                       # Diretrizes permanentes de engenharia e automação
├── PROJECT_STATUS.md               # Este documento de histórico técnico consolidado
├── README.md                       # Guia de arquitetura e instruções de execução
├── run-tests.ps1                   # Script de orquestração autônoma, medição e suporte a OTP
├── pages/                          # Page Objects centralizando seletores
│   ├── onboarding.js               # Elementos da tela de onboarding/boas-vindas
│   ├── authentication.js           # Elementos de CPF, senha, seleção 2FA e confirmação SMS
│   └── home.js                     # Elementos da tela Home autenticada (seletores comprovados por ID)
├── subflows/                       # Fluxos reutilizáveis com isolamento de estado
│   ├── load-pages.yaml             # Carregador centralizado dos Page Objects
│   ├── navigate-to-cpf.yaml        # Inicialização do app e cadeia hierárquica de recuperação até CPF
│   ├── navigate-to-password.yaml   # Navegação até senha com precedência de ClearState
│   ├── navigate-to-sms-confirmation.yaml # Navegação até confirmação SMS com gestão de modais
│   ├── authenticate-user.yaml      # Subflow modular de autenticação completa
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
├── utils/                          # Utilitários de apoio
│   ├── cpf-generator.js            # Algoritmo Módulo 11 para massas válidas e inválidas
│   └── otp-client.js               # Cliente HTTPS sanitizado para consulta de OTP na API de homologação
├── qa-intelligence/                # Módulo pós-execução de inteligência de QA e sanitização (independente de IA)
│   ├── analyze.ps1                 # Analisador determinístico e sanitizador de resultados (v1.1.0)
│   └── prompts/                    # Templates de interpretação para auditoria e observabilidade
│       └── gemini-analysis-prompt.md # Template estruturado (Fatos, Hipóteses, Limitações, Recomendações)
├── exploration/                    # Experimentos e históricos exploratórios (ignorado no Git)
└── artifacts/                      # Evidências e dados de suporte (ignorado no Git)
    ├── hierarchy/                  # Snapshots JSON de hierarquias capturadas
    └── results/                    # Sessões de execução por timestamp (report.html e evidências)
        └── <SESSION_ID>/           # Pasta da sessão no runner (yyyy-MM-dd_HHmmss_fff)
            ├── report.html         # Relatório estruturado HTML-DETAILED nativo
            ├── analysis-summary.json # Resumo sanitizado para ingestão por IA (QA Intelligent Analyzer)
            ├── analysis-report.md  # Relatório executivo de métricas em Markdown
            └── <TIMESTAMP_MAESTRO>/# Subdiretório intermediário gerado pelo Maestro (yyyy-MM-dd_HHmmss)
                └── <cenario>/      # Subpasta por cenário com manifest.json, commands.json e logs/
```

---

## 4. Evolução Técnica da Automação

1. **Expansão da Cobertura para 12 Cenários Funcionais:**
   * Inclusão dos cenários 09, 10, 11 e 12, estendendo a esteira de testes desde a identificação inicial até a conclusão do login via OTP e aterrissagem na Home.
2. **Integração Híbrida Maestro e PowerShell para Resolução de OTP:**
   * Desenvolvimento de orquestração no `run-tests.ps1` que suporta a execução de fluxos com dependência de fatores externos (API de homologação para recuperação de token SMS).
   * Consulta à API executada via HTTPS através de rotinas sanitizadas, repassando o código para o Maestro como variável de ambiente controlada (`MAESTRO_OTP_CODE`) sem expor credenciais em asserções ou logs públicos.
3. **Preservação e Extensão do Padrão Page Object Model:**
   * Criação de `pages/home.js` com seletores técnicos comprovados via inspeção de hierarquia real pós-login (`homeHeaderContainer`, `profileHeaderAvatarButton`, `authenticatedIndicator`).
   * Atualização de `pages/authentication.js` com mapeamento completo dos elementos da tela de confirmação SMS.
   * Centralização do carregamento em `subflows/load-pages.yaml`.
4. **Resiliência e Precedência de ClearState Estendidas:**
   * Subflows `navigate-to-sms-confirmation.yaml` e `authenticate-user.yaml` integram a mesma lógica determinística de recuperação hierárquica contra modais residuais (modal de cancelamento de 2FA, tela de seleção de canal, modal de erro de senha, onboarding e campos pré-preenchidos).
5. **Particularidade de Validação por Perda de Foco (Blur):**
   * Tanto na tela de CPF quanto na de código SMS, asserções de validação e ativação de botões (`Continuar`) dependem de evento de blur disparado por toque em elemento neutro (`cpfLabel`, `otpSubmitInfoText`).
6. **Consolidação de Relatórios:**
   * Preservação do formato nativo `HTML-DETAILED` do Maestro e integração com o pós-processador determinístico `analyze.ps1`.

---

## 5. Histórico Consolidado de Execuções e Validações

### A. Tabela Geral de Marcos do Projeto

| Marco / Entrega | Data | Cenários | Duração Total | Pass Rate | Destaques Técnicos |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Suíte Inicial Linear** | 27/11/2026 | 8 | 6m16s | 8/8 (100%) | Primeira versão funcional sem cadeia de recuperação de estado. |
| **Isolamento de Estado & Tags** | 28/11/2026 | 8 | 6m23s | 8/8 (100%) | Implementação do ClearState, recuperação hierárquica e execução por tags. |
| **Relatórios e Evidências** | 29/11/2026 | 2 (smoke) | 2m11s | 2/2 (100%) | Formato `HTML-DETAILED`, isolamento por sessão e contagem recursiva via `manifest.json`. |
| **QA Intelligent Analyzer v1.1.0** | 02/12/2026 | 2 (smoke) + sintética | 1m59s | 100% real / 66% sint. | Analisador determinístico desacoplado do Maestro e template de auditoria cognitiva. |
| **Regressão Completa da Evolução** | 08/12/2026 | 12 | 14m09s | 12/12 (100%) | Suíte completa com 12 cenários funcionais; autenticação completa SMS até a Home. |

### B. Detalhamento da Regressão Completa da Evolução (08/12/2026)

* **Data de Execução:** 08 de dezembro de 2026
* **Cenários Executados:** 12 cenários funcionais (`01-validate-cpf-screen.yaml` a `12-validate-complete-login.yaml`).
* **Resultado Consolidado:** **12/12 cenários aprovados (100% PASS)**.
* **Duração Total da Suíte:** **14m09s**.
* **Evidências Técnicas:** 12 cenários com evidências completas e comprovadas (`manifest.json`, `commands.json`, logs do Maestro e Android logcat).
* **Marco Funcional Alcançado:** Login completo via SMS até a tela Home autenticada validado com sucesso através dos seletores técnicos `home-header-container` e `profile-header-avatar-button`.
* **Mecanismos Preservados:** Arquitetura modular Page Objects, tags de categorização (`smoke`, `positive`, `negative`, `cpf`, `password`, `otp`, `e2e`, `authentication`), isolamento e recuperação determinística de estado.

### C. Validação Isolada da Consolidação de Relatórios (08/12/2026)

* **Validação sobre Artefatos Reais:** Os ajustes e correções no processo de consolidação de relatórios foram validados de forma isolada, processando diretamente os artefatos reais gerados durante a execução da regressão de 14m09s.
* **Limitações Conhecidas do Relatório Consolidado:**
  * O detalhamento de passos e a discriminação de duração individual por cenário podem sofrer restrições ou agregações no relatório consolidado do Maestro CLI / runner devido ao modelo de execução multifluxo.
  * A duração acumulada de comandos engloba etapas internas de comandos agregadores (`runFlow`), sendo naturalmente maior que a duração cronometrada total.
* **Ausência de Nova Regressão Integral pós-ajustes de Relatórios:** Como as alterações foram estritamente restritas à camada de consolidação de relatórios e geração de resumos, **não foi realizada nova regressão integral de 12 cenários no dispositivo físico**, assegurando eficiência e preservando a integridade dos artefatos validados da regressão de 14m09s.

---

## 6. Limitações Conhecidas e Gestão de Riscos

1. **Fronteira Funcional do Escopo:** A POC compreende os 12 cenários funcionais da jornada de autenticação. Funcionalidades internas da Home (extrato, saldo, pagamentos, vouchers) requerem novas POCs ou expansões específicas.
2. **Dependência Externa para Resolução de OTP:** O Cenário 12 depende da disponibilidade e conectividade de rede com o endpoint HTTPS da API de homologação para obtenção do token OTP.
3. **Limitações do Relatório Consolidado:** O detalhamento granular de passos e tempos individuais de cenários no relatório consolidado emitido após execuções multifluxo pode apresentar restrições inerentes ao formato e motor do Maestro CLI.
4. **Ausência de Nova Regressão Integral:** A validação das correções de consolidação de relatórios ocorreu exclusivamente sobre os artefatos reais já coletados, sem nova execução integral no dispositivo.
5. **Reutilização do Contexto de Autenticação:** A reutilização de sessão sem ClearState pode falhar caso haja expiração de tokens ou troca de usuário. Recomenda-se `-ClearState` em execuções estritas.
6. **Desacoplamento Estrito de IA:** A automação e sua execução são 100% autônomas e determinísticas; o uso de modelos de linguagem (LLMs) é restrito a análises cognitivas e observabilidade pós-execução via prompt manual estruturado.

---

## 7. Próximas Evoluções (Roadmap — Propostas Futuras Não Implementadas)

1. **Cobertura de Funcionalidades Pós-Login:** Automação de fluxos internos na Home autenticada (extrato, abastecimento, etc.).
2. **Integração de IA via API nas Pipelines:** Conexão direta entre o analisador e a API do Google Gemini / Vertex AI para auditoria automatizada em CI/CD.
3. **Preflight Automatizado de Ambiente:** Validação prévia de ADB, dispositivo conectado, pacote instalado e variáveis do `.env` antes do início dos testes.
4. **Relatórios JUnit XML:** Emissão padronizada de relatórios JUnit XML para publicação direta em dashboards de CI/CD.
5. **Retenção e Limpeza Automática de Evidências:** Automação da rotação e limpeza de sessões antigas em `artifacts/results/`.
