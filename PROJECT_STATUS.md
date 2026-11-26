# Status do Projeto — Maestro Mobile Automation POC (`com.brapp.work`)

**Data de Atualização:** 26 de novembro de 2026  
**Ambiente:** Windows 11 Pro  
**Repositório Local:** `C:\Users\alexia.silva_sofist\Projetos\maestro-poc`

---

## 1. Objetivo do Projeto

Desenvolver uma Prova de Conceito (POC) local, funcional, autônoma e profissional de automação de testes mobile para o aplicativo **Premmia** (`com.brapp.work`) no Android, utilizando **Maestro**, **YAML** e **JavaScript**, com arquitetura baseada no padrão **Page Object Model (POM)**.

---

## 2. Tecnologias e Versões

* **Sistema Operacional:** Windows 11 Pro (Build 26100)
* **Runtime de Automação:** Maestro CLI `2.12.1` (`C:\maestro\maestro\bin\maestro.bat`)
* **Ponte Android (ADB):** Versão `1.0.41` (Platform-tools 36.0.0)
* **Java Runtime:** Java 25.0.1 LTS
* **Dispositivo Físico:** Samsung Galaxy A15 (Modelo `SM-A155M`, ID: `RX8X505D1TF`, conectado via USB)
* **Aplicativo Sob Teste:** Premmia (`com.brapp.work` - `br.com.petrobras.br.ma02.MainActivity`)

---

## 3. Arquitetura Implementada

```text
maestro-poc/
├── .env.example                    # Template de credenciais de teste
├── .gitignore                      # Proteção de credenciais (.env), logs e artefatos
├── config.yaml                     # Configuração do workspace Maestro (testOutputDir e flows)
├── GEMINI.md                       # Diretrizes permanentes de automação e produtividade
├── PROJECT_STATUS.md               # Este documento de histórico técnico e transição
├── README.md                       # Guia de arquitetura e instruções de execução
├── run-tests.ps1                   # Script de orquestração autônoma e medição de tempo
├── pages/                          # Page Objects centralizando seletores
│   ├── onboarding.js               # Elementos da tela de onboarding/boas-vindas
│   └── authentication.js           # Elementos das telas de CPF, senha e canal de confirmação (2FA)
├── subflows/                       # Fluxos reutilizáveis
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
├── utils/                          # Utilitários de apoio
│   └── cpf-generator.js            # Algoritmo Módulo 11 para massas válidas e inválidas
├── exploration/                    # Experimentos e históricos exploratórios
└── artifacts/                      # Evidências e dados de suporte
    ├── hierarchy/                  # Snapshots JSON de hierarquias capturadas
    └── results/                    # Destino de relatórios e evidências do Maestro
```

---

## 4. Cenários Implementados e Resultados Finais

Todos os 8 cenários funcionais foram executados e aprovados com 100% de sucesso na execução autônoma da suíte completa (`powershell -NoProfile -File .\run-tests.ps1 all` em 26/11/2026):

| ID | Cenário | Arquivo | Escopo Principal | Tempo | Status |
| :---: | :--- | :--- | :--- | :---: | :---: |
| **01** | Validação da Tela de CPF | `tests/authentication/01-validate-cpf-screen.yaml` | Valida a presença do campo de CPF (`input-cpf-signin-text-input`) e do botão Continuar. | 27s | **PASS** |
| **02** | Validação da Máscara do CPF | `tests/authentication/02-validate-cpf-mask.yaml` | Preenche massa numérica fictícia, valida máscara exata (`111.111.111-11`) e limpeza estrita com confirmação de campo vazio. | 37s | **PASS** |
| **03** | Validação do Botão Continuar | `tests/authentication/03-validate-continue-button.yaml` | Valida botão desabilitado em 4 condições (vazio, 1 dígito, 10 dígitos com máscara parcial `111.111.111-1`, e novamente vazio pós-limpeza). | 47s | **PASS** |
| **04** | Validação de CPF Inválido | `tests/authentication/04-validate-invalid-cpf.yaml` | Consome massa corrompida gerada dinamicamente via JS, valida pré-blur (sem erro, botão desabilitado) e pós-blur ao tocar no rótulo 'CPF' (mensagem de erro exibida, botão desabilitado). | 40s | **PASS** |
| **05** | Validação de CPF Válido | `tests/authentication/05-validate-valid-cpf-continue-button.yaml` | Consome massa válida gerada dinamicamente via JS, valida pré-blur e pós-blur (botão Continuar habilitado, ausência de mensagem de erro). | 42s | **PASS** |
| **06** | Navegação até a Tela de Senha | `tests/authentication/06-navigate-to-password-screen.yaml` | Preenche CPF cadastrado via variável `${TEST_CPF}` (.env), avança no botão Continuar e valida transição para a tela de senha (título 'Agora, digite sua senha' e campo `signin-password-text-input`). | 40s | **PASS** |
| **07** | Validação de Senha Inválida | `tests/authentication/07-validate-invalid-password.yaml` | Valida botão Continuar desabilitado, preenche senha incorreta de 6 dígitos, submete, valida modal "Não foi possível efetuar o login" e botão "Ok, entendi", fecha o modal e confirma permanência na tela. | 1m06s | **PASS** |
| **08** | Validação de Senha Correta e Canal 2FA | `tests/authentication/08-validate-successful-login.yaml` | Preenche a senha correta `${TEST_PASSWORD}` (.env), valida habilitação e acionamento de Continuar, valida o redirecionamento para a tela de seleção do canal do código de confirmação (SMS / E-mail) e efetua cancelamento seguro da etapa para idempotência. | 1m03s | **PASS** |

### Métricas Finais da Suíte (Execução de 26/11/2026)
* **Status Final:** 8/8 cenários aprovados
* **Pass Rate:** 100%
* **Tempo Maestro CLI:** 6m02s
* **Tempo Total de Execução:** 6m13s
* **Ambiente de Execução:** Prompt de Comando (CMD) via `run-tests.ps1 all`

> **Nota de Escopo:** O Cenário 08 valida a autenticação por senha correta e a consequente apresentação da tela de escolha do canal para recebimento do código de confirmação de conta (2FA), sem caracterizá-lo como um login completo na Home. A integração com OTP (recebimento e inserção do código SMS/E-mail) está expressamente fora do escopo desta POC.

---

## 5. Limitações Técnicas e Soluções Consolidadas

1. **Encoding Windows/JVM:** Expressões regulares com caracteres puramente ASCII (ex.: `.*Vamos come.*`, `.*CPF inv.*lido\.`) contornam falhas na interpretação de UTF-8 pela JVM no Windows.
2. **Atributo `enabled: false` em React Native:** O estado desabilitado reside no container pai do botão. A asserção combina `text: ${output.authentication.continueButton}` com `enabled: false`.
3. **Incompatibilidade de `clickable`:** O seletor `clickable: true/false` gera falsos negativos na árvore de acessibilidade Android do Maestro; adotou-se a asserção sobre o container com `enabled: false`.
4. **Header em Subflows:** Maestro 2.12.1 exige cabeçalho de inicialização (`appId: com.brapp.work`) antes de `---` em arquivos invocados via `runFlow`.
5. **Caminhos Relativos:** Em comandos `runScript` e `runFlow`, os caminhos são resolvidos a partir do arquivo que os declara (ex.: `../pages/` em subflows, e `../../subflows/` em testes).
6. **Desfoque de Campo (Blur):** A perda de foco necessária para validação de erros de CPF é acionada por toque cirúrgico no rótulo estático `CPF`.

---

## 6. Autonomia e Execução Simplificada

O script `run-tests.ps1` permite executar qualquer cenário ou a suíte inteira de forma independente:

* **Via Prompt de Comando (CMD):**
  ```cmd
  powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 06
  powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 all
  ```

* **Via PowerShell:**
  ```powershell
  .\run-tests.ps1 06
  .\run-tests.ps1 all
  ```

---

## 7. Conclusão do Escopo Funcional da POC

O escopo funcional da Prova de Conceito (POC) de automação mobile com Maestro para o aplicativo Premmia foi **concluído com 100% de sucesso**. A suíte conta com 8 cenários automatizados em arquitetura POM profissional, execução autônoma via script PowerShell/CMD (`run-tests.ps1`), proteção absoluta de credenciais sensíveis e total independência de intervenção manual ou de ferramentas de IA.
