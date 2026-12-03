# Status do Projeto — Maestro Mobile Automation POC (`com.brapp.work`)

**Data de Atualização:** 02 de dezembro de 2026<br>
**Ambiente:** Windows 11 Pro (Build 26100)<br>
**Repositório Local:** `.` (raiz do repositório `maestro-poc`)<br>
**Branch Atual:** `feat/qa-intelligent-analyzer`<br>
**Commit de Referência:** `3716a4c`

---

## 1. Objetivo e Escopo Consolidado

Desenvolver e consolidar uma Prova de Conceito (POC) local, funcional, autônoma e profissional de automação de testes mobile para o aplicativo **Premmia** (`com.brapp.work`) no Android, utilizando **Maestro**, **YAML** e **JavaScript**, com arquitetura baseada no padrão **Page Object Model (POM)**, enriquecida com **isolamento de estado**, **execução seletiva por tags** e consolidação da camada de inteligência e observabilidade de QA com o **QA Intelligent Analyzer v1.1.0**.

---

## 2. Tecnologias e Versões

* **Sistema Operacional:** Windows 11 Pro (Build 26100)
* **Runtime de Automação:** Maestro CLI `2.12.1` (`C:\maestro\maestro\bin\maestro.bat`)
* **Ponte Android (ADB):** Versão `1.0.41` (Platform-tools 36.0.0)
* **Java Runtime:** Java 25.0.1 LTS
* **Dispositivo Físico:** Samsung Galaxy A15 (Android) conectado via USB
* **Aplicativo Sob Teste:** Premmia (`com.brapp.work` - `br.com.petrobras.br.ma02.MainActivity`)
* **Orquestrador de Testes:** Script PowerShell / CMD autônomo (`run-tests.ps1`)
* **Análise Inteligente e Sanitização:** QA Intelligent Analyzer v1.1.0 (`qa-intelligence/analyze.ps1`) em PowerShell 5.1+
* **Template de Auditoria Cognitiva:** Google Gemini Analysis Template v1.1.0 (`qa-intelligence/prompts/gemini-analysis-prompt.md`)

---

## 3. Arquitetura do Repositório

```text
maestro-poc/
├── .env.example                    # Template de credenciais de teste
├── .gitignore                      # Proteção de credenciais (.env), logs e artefatos
├── config.yaml                     # Configuração do workspace Maestro (testOutputDir e flows)
├── GEMINI.md                       # Diretrizes permanentes de automação e produtividade
├── PROJECT_STATUS.md               # Este documento de histórico técnico consolidado
├── README.md                       # Guia de arquitetura e instruções de execução
├── run-tests.ps1                   # Script de orquestração autônoma e medição de tempo
├── pages/                          # Page Objects centralizando seletores
│   ├── onboarding.js               # Elementos da tela de onboarding/boas-vindas
│   └── authentication.js           # Elementos de CPF, senha, 2FA e modais de erro/cancelamento
├── subflows/                       # Fluxos reutilizáveis com isolamento de estado
│   ├── load-pages.yaml             # Carregador centralizado dos Page Objects
│   ├── navigate-to-cpf.yaml        # Inicialização do app e cadeia hierárquica de recuperação até CPF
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
├── utils/                          # Utilitários de apoio
│   └── cpf-generator.js            # Algoritmo Módulo 11 para massas válidas e inválidas
├── qa-intelligence/                # Módulo pós-execução de inteligência de QA e sanitização (independente de IA)
│   ├── analyze.ps1                 # Analisador determinístico e sanitizador de resultados (v1.1.0)
│   └── prompts/                    # Templates de interpretação para auditoria e observabilidade
│       └── gemini-analysis-prompt.md # Template estruturado (Fatos, Hipóteses, Limitações, Recomendações)
├── exploration/                    # Experimentos e históricos exploratórios
└── artifacts/                      # Evidências e dados de suporte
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

## 4. Melhorias Implementadas no Mecanismo de Tags e Isolamento de Estado

1. **Flexibilidade de Execução:** Suporte nativo e orquestrado a:
   * Execução de cenários individuais por identificador numérico (`01` a `08`).
   * Execução da suíte completa (`all`).
   * Execução filtrada por tag única (ex.: `-Tag smoke`).
   * Execução filtrada por combinação de múltiplas tags separadas por vírgula (ex.: `-Tag "smoke,negative"`).
2. **Inicialização Estratégica com ClearState:**
   * Execução padrão com reaproveitamento de processo (`clearState: false, stopApp: false`), otimizando transições.
   * Suporte a parâmetro explícito `-ClearState` (`CLEAR_STATE=true`), que aciona `launchApp: clearState: true` para limpeza absoluta de cache e dados locais.
3. **Cadeia Hierárquica de Recuperação de Estados Residuais:**
   * **Modal de cancelamento de 2FA ("Deseja cancelar?"):** Detectado e confirmado com toque em `Confirmar`, transitando para onboarding.
   * **Tela de confirmação de conta (2FA):** Aciona `Cancelar`, aguarda condicionalmente o modal e confirma a saída.
   * **Modal de erro de senha incorreta:** Fechado cirurgicamente com `tapOn: Ok, entendi`.
   * **Tela de senha:** Retorna à tela de CPF via comando `back` único (sem redundâncias de navegação).
   * **Tela de onboarding:** Reposicionada para execução após as confirmações de cancelamento, garantindo avanço via `Vamos começar?`.
4. **Precedência do ClearState sobre Reutilização da Tela de Senha:**
   * Em `navigate-to-password.yaml`, a flag `CLEAR_STATE=true` tem prioridade sobre a presença prévia do campo de senha, forçando a limpeza do app em `navigate-to-cpf.yaml` e reconstruindo os passos até a tela de senha.
5. **Limpeza Preventiva de Inputs:**
   * Remoção automática de caracteres residuais em campos de texto (`cpfInput` e `passwordInput`) antes de qualquer ação ou validação.
6. **Automação 100% Autônoma e Independente de IA:**
   * A suíte e o runner `run-tests.ps1` operam localmente de forma determinística, sem depender de ferramentas de IA ou intervenções manuais.
7. **Relatórios Estruturados e Gestão de Evidências (Entrega 2 — Validada na Prática em 29/11/2026):**
   * Emissão nativa de relatórios `HTML-DETAILED` do Maestro via `--format=HTML-DETAILED` e `--output` (comprovada na prática com geração e abertura de `report.html`).
   * Isolamento por sessão nomeada em milissegundos (`yyyy-MM-dd_HHmmss_fff`) unificando relatório e evidências em `artifacts/results/<SESSION_ID>/`.
   * Preservação da granularidade por cenário (`manifest.json`, `commands.json`, `logs/maestro.log`, `logs/device-logcat.txt`) sob o subdiretório intermediário de timestamp gerado pelo Maestro (`<TIMESTAMP_MAESTRO>/<cenario>/`).
   * Contabilização corrigida por busca recursiva da presença de `manifest.json` em `$SessionDir`, diferenciando no console os cenários selecionados para execução de diretórios que contêm o manifesto, sem inferir isoladamente a aprovação do cenário.
   * Mensagens no terminal atualizadas para caracteres ASCII, eliminando falhas de encoding.
   * Proteção e isolamento dos artefatos no Git verificados (diretório `artifacts/results/` devidamente ignorado).
   * Preservação estrita do exit code original do motor Maestro, capturado imediatamente após a execução (`$exitCode = $LASTEXITCODE`) e repassado ao final do script (validação prática do exit code e relatório em caso de falha provocada permanece pendente).
8. **QA Intelligent Analyzer v1.1.0 e Arquitetura Independente do Maestro (Entrega 3 — 02/12/2026):**
   * **Arquitetura 100% Autônoma e Desacoplada:** O analisador opera diretamente sobre os artefatos de saída (`report.html`, `manifest.json`, `commands.json`), não dependendo do motor do Maestro nem de dispositivo físico.
   * **Comandos de Execução Flexíveis:** Suporte a execução automática na sessão mais recente com `report.html` (`.\qa-intelligence\analyze.ps1` ou `powershell -NoProfile -File .\qa-intelligence\analyze.ps1`) e por sessão específica (`.\qa-intelligence\analyze.ps1 -SessionId "<SESSION_ID>"` ou `powershell -NoProfile -File .\qa-intelligence\analyze.ps1 -SessionId "<SESSION_ID>"`).
   * **Geração de Artefatos Padronizados:** Criação de `analysis-summary.json` (estruturado e sanitizado para IA) e `analysis-report.md` (relatório executivo em Markdown com resumos, tabelas e categorização de falhas) na pasta da sessão.
   * **Demonstração com LLM via Prompt Manual:** Avaliação cognitiva demonstrada através do fornecimento manual de indicadores sintéticos no prompt `gemini-analysis-prompt.md`, sem integração direta com o arquivo JSON.
   * **Extração Determinística e Classificação Técnica de Falhas:** Mapeamento em categorias padronizadas (`ASSERTION_FAILURE`, `ELEMENT_INTERACTION_OR_TIMEOUT`, `INPUT_ACTION_FAILURE`, `SCROLL_OR_NAVIGATION_FAILURE`, `APP_LIFECYCLE_FAILURE`, `SUBFLOW_FAILURE`, `TECHNICAL_EXECUTION_FAILURE`), rejeitando inferências infundadas de causa-raiz.
   * **Diferenciação Estrita de Métricas de Duração:**
     - *Duração Oficial:* Extraída diretamente do cabeçalho do `report.html` gerado pelo Maestro.
     - *Soma de Etapas Não Sobrepostas:* Calculada a partir de passos raiz (`depth == 0`), eliminando a sobreposição de tempo dos subflows.
     - *Duração Acumulada de Comandos:* Somatório aritmético de todos os passos em `commands.json` incluindo comandos agregadores (`runFlow`), sendo naturalmente inflada.
     - *Ressalva Conceitual:* As durações individuais calculadas pelas etapas não sobrepostas não equivalem necessariamente aos tempos oficiais dos cenários informados pelo Maestro.
9. **Particularidade Funcional de Validação por Perda de Foco (Blur) no Premmia (Entrega 4):**
   * No aplicativo Premmia, os campos com validação por perda de foco requerem uma interação fora do input (`tapOn` em elemento neutro, como `cpfLabel` ou `otpSubmitInfoText`) em ambos os momentos: tanto para apresentar as mensagens de erro e desabilitar o avanço quanto para atualizar o estado de sucesso (remover a mensagem de erro e habilitar o botão `Continuar`). Essa regra deve ser obrigatoriamente considerada na automação dos fluxos de validação de formulários.

---

## 5. Histórico de Validações e Resultados (28/11/2026, 29/11/2026 e 02/12/2026)

### A. Validações de Isolamento de Estado e Resiliência

| ID | Teste de Isolamento / Resiliência | Resultado Original | Resultado Pós-Correção | Duração |
| :---: | :--- | :---: | :---: | :---: |
| **V01** | Presença de CPF residual no campo (Cenário 02) | — | **PASS** | 1m07s |
| **V02** | Inicialização com aplicativo fechado (Cenário 01) | — | **PASS** | 48s |
| **V03** | Inicialização forçada com ClearState (Cenário 01) | — | **PASS** | 47s |
| **V04** | Recuperação partindo da tela de senha (Cenário 02) | — | **PASS** | 1m10s |
| **V05** | Recuperação partindo do modal de senha inválida aberto | FAIL (53s)* | **PASS** | 1m12s |
| **V06** | Recuperação partindo da tela de seleção de canal (2FA) | FAIL (1m02s)** | **PASS** | 1m21s |
| **V07** | Recuperação partindo do modal de cancelamento de 2FA aberto | — | **PASS** | 1m05s |
| **V08** | Precedência do ClearState partindo da tela de senha (Cenário 08) | Inconsistência (50s)*** | **PASS** | 1m38s |

*\* **Causa da falha inicial em V05:** O título da tela de senha estava visível na hierarquia sob o modal; a condição da tela de senha foi avaliada primeiro e o `back` fechou o modal, pulando o tratamento e falhando na espera do CPF. Corrigido invertendo a precedência para tratar o modal primeiro com `tapOn` sem `back` redundante.*<br>
*\*\* **Causa da falha inicial em V06:** Ao pressionar Cancelar no 2FA, o app abriu o modal "Deseja cancelar?", não tratado pelo subflow, e o tratamento de onboarding havia sido avaliado antes do cancelamento. Corrigido com esperas condicionais entre cancelamento, modal "Confirmar" e reposicionamento do onboarding.*<br>
*\*\*\* **Causa da inconsistência inicial em V08:** O subflow `navigate-to-password.yaml` ignorava `navigate-to-cpf.yaml` quando o campo de senha já estava visível, descumprindo a solicitação de ClearState. Corrigido atribuindo precedência estrita à flag `CLEAR_STATE=true`.*

### B. Execuções Seletivas por Tags (28/11/2026)

| Tag | Cenários Abrangidos | Resultado | Duração Executor | Duração Maestro |
| :--- | :---: | :---: | :---: | :---: |
| `smoke` | 01, 08 | **2/2 (100% PASS)** | 2m20s | 2m09s |
| `smoke,negative` | 01, 03, 04, 07, 08 | **Aprovação informada pela responsável** | *(sem duração registrada)* | — |

### C. Regressão Final da Suíte Completa (28/11/2026)

* **Comando:** `powershell -NoProfile -File .\run-tests.ps1 all`
* **Status Final:** 8/8 cenários aprovados (**100% PASS**)
* **Duração no Script Executor:** 6m23s
* **Duração no Motor Maestro CLI:** 6m13s

### D. Comparativo Histórico da Suíte Completa

| Marco do Projeto | Data | Duração Total (Script) | Duração Maestro | Pass Rate |
| :--- | :---: | :---: | :---: | :---: |
| **Antes do Isolamento** | 27/11/2026 | 6m16s | — | 8/8 (100%) |
| **Após Isolamento Inicial** | 27/11/2026 | 6m12s | — | 8/8 (100%) |
| **Após Correções Finais de Resiliência** | 28/11/2026 | 6m23s | 6m13s | 8/8 (100%) |

> **Conclusão Técnica sobre Desempenho:**<br>
> A duração total da suíte completa manteve-se essencialmente estável na faixa de **6m12s a 6m23s**. Portanto, **não se deve atribuir ganho consistente de velocidade de execução** à introdução do mecanismo de isolamento de estado. O valor comprovado e determinante das alterações reside em:
> 1. **Confiabilidade:** Mitigação de falhas decorrentes de estados residuais ou interrupções de testes anteriores nas condições testadas.
> 2. **Flexibilidade:** Capacidade de executar qualquer cenário isoladamente ou grupos de cenários via tags sem necessidade de preparar o app previamente.
> 3. **Execução Seletiva:** Viabilidade técnica de rodar subconjuntos rápidos (ex.: tag `smoke` em ~2m) para feedback ágil em pipelines.

### E. Validações da Entrega 2 — Relatórios e Evidências (29/11/2026)

| Teste | Execução / Cenário | Resultado | Duração Maestro | Duração Executor | Evidências / Relatório |
| :---: | :--- | :---: | :---: | :---: | :--- |
| **V09** | Cenário 01 — Validação da Tela de CPF | **PASS (1/1)** | 56,362s | 1m09s | `report.html` gerado e aberto com sucesso; artefatos sob `<TIMESTAMP_MAESTRO>/01-validate-cpf-screen/`; contagem recursiva corrigida para 1/1. |
| **V10** | Tag `smoke` — 1ª Execução (Cenários 01 e 08) | **PASS (2/2)** | — | 2m19s | `report.html` gerado na raiz da sessão; evidências completas e contagem recursiva validada (2/2); mensagens em ASCII sem erros de encoding. |
| **V11** | Tag `smoke` — 2ª Execução (Cenários 01 e 08) | **PASS (2/2)** | — | 2m11s | Reprodutibilidade confirmada com relatório e evidências consolidados em nova sessão; proteção de artefatos no Git comprovada. |

> **Nota de Validação:** A geração nativa de relatórios `HTML-DETAILED`, a organização de evidências por sessão e a contagem recursiva baseada em `manifest.json` foram integralmente validadas na prática. Permanece pendente apenas a validação prática do comportamento de relatório e preservação de exit code diferente de zero em caso de falha funcional provocada.

### F. Validações da Entrega 3 — QA Intelligent Analyzer v1.1.0 (02/12/2026)

| Teste | Execução / Cenário | Resultado | Duração Oficial | Indicadores e Evidências |
| :---: | :--- | :---: | :---: | :--- |
| **V12** | Sessão Real `smoke` (Cenários 01 e 08) | **APROVADA (2/2)** | 119053 ms (~1m 59.05s) | 100% de aprovação; 2 manifestos técnicos detectados; extração determinística sem erros; geração validada de `analysis-summary.json` e `analysis-report.md`. |
| **V13** | Sessão Sintética Controlada (3 cenários simulados) | **COM FALHAS (2/3)** | [Indisponível] | 66,67% de aprovação (2 PASS, 1 FAIL); detecção determinística de `ASSERTION_FAILURE`; tratamento resiliente de duração oficial ausente (`null`) sem interrupção do script. |

#### 1. Demonstração Manual de Interpretação por IA (Google Gemini)
Realizada a partir de indicadores sintéticos fornecidos manualmente no prompt `gemini-analysis-prompt.md`, sem integração direta com o JSON:
* **Fatos:**
  - 3 cenários avaliados no total, com 2 aprovações e 1 reprovação (taxa calculada de 66,67%).
  - 3 cenários com manifestos técnicos (`manifest.json`) identificados. A presença de manifestos comprova estritamente a geração de artefatos pelo executor, não equivalendo a aprovação funcional.
  - A falha técnica foi mapeada no cenário reprovado sob a ação de asserção, classificada como `ASSERTION_FAILURE`.
  - A duração oficial da sessão não constava nos metadados sintéticos e foi adequadamente reportada como `null` / `[Indisponível]`.
* **Hipóteses:**
  - A ocorrência de `ASSERTION_FAILURE` aponta para divergência técnica entre o estado real do elemento na interface e a condição esperada no teste (ex.: visibilidade, texto ou timeout de validação).
  - Não se declaram causas externas (como backend, rede ou latência de API) descartadas apenas pela ausência de evidências nos dados do cliente mobile, visto que os artefatos locais não registram o tráfego de infraestrutura.
  - Variações pontuais de tempo não configuram instabilidade sistemática (*flakiness*), exigindo histórico estatístico multissessão para qualquer inferência nesse sentido.
* **Limitações:**
  - A duração oficial informada pelo executor encontra-se ausente (`null`), delimitando a precisão da análise temporal global.
  - A política de segurança corporativa omitiu deliberadamente parâmetros de entrada, valores de teste, textos brutos da tela e seletores, impedindo diagnósticos detalhados de conteúdo visual.
  - A avaliação baseou-se em uma execução isolada e sintética, não devendo ser extrapolada como tendência do sistema.
* **Recomendações (Exemplos Hipotéticos para Futuras Falhas Reais):**
  - Apresentadas como diretrizes metodológicas aplicáveis a investigações de falhas reais futuras:
  - **Prioridade Alta:** Reproduzir localmente o cenário reprovado e inspecionar a hierarquia de tela (`maestro hierarchy`) exatamente no ponto da asserção com falha.
  - **Prioridade Média:** Preservar a integridade das asserções, nunca enfraquecendo regras ou removendo verificações para forçar aprovação.
  - **Prioridade Baixa:** Refinar o pipeline de execução para assegurar a persistência dos metadados de duração oficial em todas as execuções sintéticas.

#### 2. Ressalva de Escopo de Execução
* A suíte consolidada completa (8/8 cenários) **não foi executada integralmente** nesta etapa de consolidação do analisador. As validações foram estritamente conduzidas sobre os artefatos da sessão real do smoke (2/2) e sobre uma sessão sintética de dados controlados.

---

## 6. Limitações Conhecidas e Gestão de Riscos

1. **Escopo Limitado a Oito Cenários:** A POC compreende estritamente os oito cenários funcionais da esteira de identificação por CPF e autenticação por senha.
2. **Fronteira Funcional do Cenário 08:** O cenário 08 valida com sucesso o redirecionamento pós-senha correta até a tela de seleção do canal do código de confirmação (SMS/E-mail) e aciona `Cancelar` ao final, mas **não confirma o cancelamento no modal subsequente**. A recuperação completa do estado a partir do modal ou canal é responsabilidade exclusiva do subflow (`navigate-to-cpf.yaml`). O cenário não contempla envio de OTP, preenchimento de token ou autenticação até a tela Home.
3. **Reutilização do Contexto de Autenticação:** A reutilização da tela de senha em execuções sem ClearState permanece como um risco conhecido. Se houver troca de credenciais entre execuções ou expiração de sessão no backend, a flag `-ClearState` deve ser obrigatoriamente utilizada.
4. **Generalização de Estados Residuais:** Os subflows recuperam com sucesso os estados residuais comprovados na POC (onboarding, senha, modal de senha incorreta, canal 2FA e modal de cancelamento de 2FA). Não há garantia de independência diante de outros estados imprevistos do aplicativo (ex.: telas de termos de uso, permissões do SO, diálogos nativos ou falhas de rede).
5. **Desacoplamento de IA e Operação Autônoma:** A IA ainda não possui integração automatizada (sem chamadas via API de dentro do runner ou do analisador) e não é requisito para executar testes ou gerar os relatórios. O uso de LLMs é estritamente manual, opcional e voltado à observabilidade analítica.
6. **Validações Pendentes e Restrição de Compartilhamento com IA:** A sanitização completa não foi comprovada, permanecendo pendentes testes automatizados específicos de sanitização e cobertura de casos extremos. Vigora restrição estrita de segurança quanto ao compartilhamento de dados reais de execução com ferramentas de IA externas; dados reais com credenciais ou dados pessoais nunca devem ser compartilhados com modelos externos. A suíte consolidada (8/8 cenários) não foi executada integralmente para o analisador.
7. **Divergência entre Métricas de Duração:** As durações individuais calculadas pelas etapas não sobrepostas não equivalem necessariamente aos tempos oficiais dos cenários informados pelo motor do Maestro.

---

## 7. Próximas Evoluções (Roadmap — Propostas Futuras Não Implementadas)

1. **Próxima Prioridade:** Ampliação da cobertura funcional e avaliação de testes integrados Mobile, GraphQL e banco de dados, mediante alinhamento e acessos autorizados.
2. **Integração Automatizada de IA via API (Proposta Futura):** Conexão direta entre o analisador e a API do Google Gemini / Vertex AI para análise e auditoria autônoma de falhas diretamente nas esteiras de CI/CD (atualmente a análise opera via template manual).
3. **Preflight Automatizado:** Desenvolvimento de rotina prévia de validação de ambiente (verificação de conexão USB via ADB, autorização de depuração, binário do Maestro, pacote instalado e validação de formato do `.env`).
4. **Relatórios JUnit XML (Proposta Futura):** Emissão padronizada de relatórios de execução em formato JUnit XML para integração direta com dashboards de qualidade e esteiras de CI/CD (ainda não implementada; formato HTML-DETAILED já implementado no código).
5. **Organização e Rotação de Evidências:** Automação de retenção e rotação de sessões antigas de evidências em `artifacts/results/` por execução.
