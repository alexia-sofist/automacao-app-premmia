# Maestro Mobile Automation POC — Premmia (`com.brapp.work`)

Prova de Conceito (POC) de automação de testes mobile utilizando **Maestro**, **YAML** e **JavaScript**, aplicando o padrão **Page Object Model (POM)** para garantir escalabilidade, manutenibilidade e separação de responsabilidades.

---

## 1. Tecnologias e Ambiente

* **Sistema Operacional:** Windows 11 Pro
* **Runtime de Automação:** Maestro CLI `2.12.1` (`C:\maestro\maestro\bin\maestro.bat`)
* **Ponte Android:** Android Debug Bridge (ADB) `1.0.41`
* **Dispositivo Físico:** Samsung Galaxy A15 (Android) conectado via USB
* **Aplicativo Sob Teste:** Premmia (`com.brapp.work`)

---

## 2. Estrutura do Projeto

```text
maestro-poc/
├── .env.example                    # Modelo para configuração local de credenciais
├── .gitignore                      # Proteção de credenciais, logs e artefatos
├── config.yaml                     # Configuração global do workspace Maestro
├── GEMINI.md                       # Diretrizes permanentes de engenharia e automação
├── PROJECT_STATUS.md               # Histórico técnico, decisões e estado do projeto
├── README.md                       # Documentação principal e guia de execução
├── run-tests.ps1                   # Script de execução autônoma (PowerShell / CMD)
├── pages/                          # Page Objects (JavaScript alimentando output global)
│   ├── onboarding.js               # Seletores da tela inicial
│   └── authentication.js           # Seletores das telas de CPF e senha
├── subflows/                       # Fluxos modulares reutilizáveis (YAML)
│   ├── load-pages.yaml             # Carregador centralizado dos Page Objects
│   ├── navigate-to-cpf.yaml        # Inicialização do app e transição até a tela de CPF
│   └── navigate-to-password.yaml   # Navegação com CPF autenticado até a tela de senha
├── tests/                          # Casos de teste funcionais por domínio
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
├── exploration/                    # Testes exploratórios e registros pontuais
└── artifacts/                      # Evidências e resultados de execução
    ├── hierarchy/                  # Snapshots JSON de hierarquia de tela
    └── results/                    # Destino de relatórios e evidências do Maestro
```

---

## 3. Cenários de Teste Implementados e Resultados Finais

Todos os 8 cenários da POC foram implementados com o padrão POM e aprovados com 100% de sucesso na execução autônoma da suíte completa (`run-tests.ps1 all` em 26/11/2026):

| ID | Cenário | Arquivo | Escopo Principal | Tempo | Resultado |
| :---: | :--- | :--- | :--- | :---: | :---: |
| **01** | Validação da Tela de CPF | `tests/authentication/01-validate-cpf-screen.yaml` | Validação da presença do campo de entrada de CPF (`input-cpf-signin-text-input`) e do botão Continuar. | 27s | **PASS** |
| **02** | Validação da Máscara do CPF | `tests/authentication/02-validate-cpf-mask.yaml` | Digitação de massa numérica fictícia, validação da aplicação exata da máscara (`111.111.111-11`) e limpeza estrita com confirmação de campo vazio. | 37s | **PASS** |
| **03** | Validação do Botão Continuar | `tests/authentication/03-validate-continue-button.yaml` | Validação do botão Continuar desabilitado em 4 condições: campo vazio, 1 dígito, 10 dígitos (com máscara intermediária `111.111.111-1`) e novamente vazio pós-limpeza. | 47s | **PASS** |
| **04** | Validação de CPF Inválido | `tests/authentication/04-validate-invalid-cpf.yaml` | Consumo de CPF matematicamente corrompido gerado dinamicamente via JS (`cpf-generator.js`), validação pré-blur (botão desabilitado, sem erro) e pós-blur com toque no rótulo 'CPF' (mensagem de erro exibida, botão desabilitado). | 40s | **PASS** |
| **05** | Validação de CPF Válido | `tests/authentication/05-validate-valid-cpf-continue-button.yaml` | Consumo de CPF matematicamente legítimo gerado dinamicamente via JS, validação pré-blur e pós-blur (botão Continuar habilitado, ausência de mensagem de erro). | 42s | **PASS** |
| **06** | Navegação até a Tela de Senha | `tests/authentication/06-navigate-to-password-screen.yaml` | Injeção de CPF cadastrado via variável `${TEST_CPF}`, avanço no botão Continuar e validação da tela de senha (título 'Agora, digite sua senha' e campo `signin-password-text-input`). | 40s | **PASS** |
| **07** | Validação de Senha Inválida | `tests/authentication/07-validate-invalid-password.yaml` | Navegação até a tela de senha, validação do botão Continuar desabilitado, preenchimento de senha incorreta de 6 dígitos, submissão, validação do modal "Não foi possível efetuar o login" e botão "Ok, entendi", fechamento do modal e permanência na tela de senha. | 1m06s | **PASS** |
| **08** | Validação de Senha Correta e Canal 2FA | `tests/authentication/08-validate-successful-login.yaml` | Preenchimento com a senha correta `${TEST_PASSWORD}`, validação da habilitação e acionamento do botão Continuar, validação do redirecionamento para a tela de seleção do canal de recebimento do código de confirmação (opções SMS e E-mail) e cancelamento seguro da etapa para idempotência. | 1m03s | **PASS** |

### Métricas Finais Consolidadas (Execução de 26/11/2026)
* **Status da Suíte:** 8/8 cenários aprovados
* **Taxa de Aprovação (Pass Rate):** 100%
* **Tempo de Execução (Maestro Engine):** 6m02s
* **Tempo Total de Execução (Script autônomo):** 6m13s
* **Comando Executado:** `powershell -NoProfile -File .\run-tests.ps1 all`

> **Nota de Escopo:** O Cenário 08 valida a autenticação com senha legítima e o consequente redirecionamento do aplicativo para a tela de seleção de canal para o código de confirmação de conta (2FA), sem caracterizar um login completo na Home. A integração com OTP (recebimento e validação de token SMS/E-mail) está expressamente fora do escopo desta POC.

---

## 4. Configuração Segura de Credenciais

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
4. **Revisão de Artefatos Sensíveis:** Diretórios sob `artifacts/results/` e `artifacts/hierarchy/` podem registrar hierarquias e screenshots. Nunca compartilhe nem versione arquivos contendo dados pessoais ou senhas reais.

---

## 5. Como Executar os Testes (Autônomo)

O script `run-tests.ps1` orquestra a execução, carrega credenciais do `.env` apenas quando requeridas e exibe o tempo total e o resultado.

### A. Execução via Prompt de Comando (CMD)

```cmd
:: Executar um cenário individual pelo identificador (ex.: Cenário 06)
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 06

:: Executar outro cenário individual (ex.: Cenários 01 a 05)
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 01
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 02
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 03
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 04
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 05

:: Executar a suíte completa
powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 all
```

### B. Execução via PowerShell

```powershell
# Cenário individual
.\run-tests.ps1 06

# Suíte completa
.\run-tests.ps1 all
```

---

## 6. Limitações Técnicas e Soluções Adotadas

| Problema / Particularidade | Causa Técnica | Solução Implementada |
| :--- | :--- | :--- |
| **Encoding Windows/JVM** | Falha na interpretação de caracteres acentuados (`ç`, `ã`, `ê`) pelo runtime do Maestro no Windows. | Uso de expressões regulares com caracteres ASCII (ex.: `.*Vamos come.*`, `.*CPF inv.*lido\.`). |
| **Atributo `enabled: false`** | O atributo de desabilitação do botão no React Native reside no container pai, não no nó de texto filho. | Asserções estruturadas combinando `text` com `enabled: false` diretamente sobre o elemento interativo. |
| **Incompatibilidade de `clickable`** | O seletor `clickable: true/false` gera inconsistências na árvore de acessibilidade Android do Maestro. | Utilização de `assertVisible` / `assertNotVisible` com `enabled: false`. |
| **Header em Subflows** | Maestro 2.12.1 exige cabeçalho de inicialização antes do separador `---` em arquivos chamados por `runFlow`. | Declaração obrigatória de `appId: com.brapp.work` no topo de todos os subflows. |
| **Desfoque de Campo (Blur)** | O aplicativo valida regras de CPF após perda de foco do input. | Toque cirúrgico em elemento estático neutro (rótulo `CPF`) para disparar eventos de blur sem colaterais. |
