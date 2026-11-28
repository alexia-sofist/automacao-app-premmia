# Diretrizes Permanentes de Automação — Maestro Mobile POC (`com.brapp.work`)

Este documento estabelece as instruções e convenções fundamentais para o desenvolvimento, manutenção e execução da automação de testes mobile com Maestro neste repositório.

---

## 1. Princípios de Execução e Produtividade

* **Objetividade e Eficiência:** Priorizar implementações diretas e cirúrgicas. Evitar investigações redundantes e conversas desnecessárias.
* **Consulta Prévia à Documentação:** Antes de investigar problemas de ambiente ou comportamento, consultar as soluções já documentadas no `README.md` e `PROJECT_STATUS.md` (ex.: encoding Windows/JVM, atributos de containers vs. labels textuais, incompatibilidade do seletor `clickable`).
* **Não Repetir Verificações Desnecessárias:** Uma vez atestado que o ADB, o dispositivo físico e o Maestro CLI estão operacionais, não repetir checagens de versões e status a cada interação.
* **Autonomia e Agilidade:** Não solicitar etapa de planejamento prévio para cenários simples ou ajustes diretos, a menos que haja ambiguidade arquitetural ou solicitação explícita do usuário.
* **Execução Integral (Sob Autorização Expressa):** Quando autorizada expressamente a execução de testes, executar os cenários sempre de forma completa (do início ao fim), avaliando o comportamento real na ponta.
* **Diagnóstico Baseado em Falhas Reais:** Investigar falhas somente após uma execução efetivamente malsucedida, com base em logs de execução e capturas reais da hierarquia (`maestro hierarchy`).
* **Não Insistir em Tentativas Inválidas:** Não repetir comandos ou abordagens que já falharam comprovadamente mais de uma vez. Propor alternativas técnicas fundamentadas.
* **Integridade das Asserções:** Nunca enfraquecer, flexibilizar ou remover asserções apenas para obter uma execução aprovada.

---

## 2. Padrões de Arquitetura (Page Object Model)

* **Reutilização Obrigatória:** Reaproveitar estritamente a arquitetura POM existente:
  * Seletores e identificadores centralizados em `pages/`.
  * Fluxos reutilizáveis (carregador de páginas, navegação) em `subflows/`.
  * Casos de testes funcionais isolados em `tests/<domínio>/`.
  * Scripts utilitários de geração de massa em `utils/`.
* **Proibição de Seletores Inventados:** Nunca presumir ou inventar seletores (`resource-id`, textos, classes) sem comprovação na árvore de acessibilidade (`maestro hierarchy`).
* **Preservação de Cenários Aprovados:** Cenários anteriormente validados e aprovados não devem ser alterados durante a criação de novos fluxos, garantindo a regressão zero.

---

## 3. Segurança e Gestão de Credenciais

* **Proteção Absoluta de Credenciais:** Nunca registrar CPFs reais, senhas, tokens ou dados pessoais em arquivos versionáveis (`YAML`, `JS`, `MD`), logs permanentes ou evidências.
* **Variáveis de Ambiente:** Credenciais e dados de usuários cadastrados devem ser consumidos exclusivamente via variáveis de ambiente (`TEST_CPF`, `TEST_PASSWORD`) carregadas localmente a partir de arquivo `.env` (ignorado pelo `.gitignore`).
* **Controle de Versionamento:** Não realizar `git add`, `git commit` ou `git push` sem autorização expressa do usuário.

---

## 4. Autonomia Controlada

* **Implementação Objetiva:** Execute as implementações solicitadas de forma objetiva, evitando investigações redundantes.
* **Restrição de Escopo:** Restrinja as edições aos arquivos e ao escopo autorizado.
* **Preservação Estrutural e Funcional:** Preserve a arquitetura, Page Objects, subflows e asserções funcionais existentes.
* **Sigilo do `.env`:** Não acesse nem exponha o conteúdo do `.env`.
* **Autorização para Execução de Testes:** Não execute testes sem autorização expressa.
* **Proteção do Ambiente e Arquivos:** Não instale dependências, exclua arquivos ou execute comandos destrutivos.
* **Controle de Versionamento:** Não execute commit, push ou merge sem autorização.
* **Segurança da Informação:** Não altere mecanismos de segurança nem envie dados corporativos para serviços externos não autorizados.
* **Foco no Escopo:** Não realize refatorações fora do escopo.
* **Recursos Nativos:** Priorize recursos nativos do Maestro.
* **Relatório de Conclusão Obrigatório:** Ao concluir cada implementação, apresente um relatório consolidado com:
  * Arquivos modificados
  * Alterações realizadas
  * Justificativas técnicas
  * Validações
  * Riscos
  * Pendências
  * `git diff --stat`
