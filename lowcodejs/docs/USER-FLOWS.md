# Fluxos do usuário

**LowCodeJS** · cada passo do primeiro acesso até concluir a tarefa

> Uma jornada por grupo de rota de `frontend/src/routes/` e por família de extensão de
> `frontend/src/extensions/`. Tela nova ou fluxo novo entra aqui no mesmo commit. O teste de ponta a
> ponta segue estes passos (`TEST-PLAN.md`). Endpoints conferidos em
> `frontend/src/integrations/tanstack-query/{queries,mutations}.ts` e `backend/openapi.json`
> (2026-10-14); parâmetro de rota no formato do OpenAPI (`{slug}`) no backend e do TanStack
> Router (`$slug`) no frontend.

## Quem é quem

| Ator                   | Como se define                                                                          | O que libera no frontend                                                                                                                                                                                                                                                               |
| ---------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visitante              | sem sessão                                                                              | login, cadastro, recuperação de senha, Setup (antes de concluído), tabela pública e formulário público                                                                                                                                                                                 |
| Usuário registrado     | grupo `REGISTERED`                                                                      | `/tables`, `/profile`, `/notifications`, `/pages/$slug`, módulos ativos em `/e/$package/$id`; ações em tabela conforme os bindings da tabela                                                                                                                                           |
| Privilegiado           | grupo `MASTER` ou `ADMINISTRATOR` (`requirePrivileged`)                                 | `/logs`, `/error-logs`, exportar CSV da lista de tabelas                                                                                                                                                                                                                               |
| Por capacidade de área | `AREA_CAPABILITY` em `frontend/src/lib/entity.ts`, vinda dos grupos (com `encompasses`) | `MANAGE_USERS` `/users`; `MANAGE_USER_GROUPS` `/groups`; `MANAGE_MENU` `/menus`; `MANAGE_SETTINGS` `/settings`; `MANAGE_TOOLS` `/tools` e `/extensions`; `MANAGE_WORKSPACE` `/workspaces`; `MANAGE_PLUGINS` configurar plugin; `MANAGE_CHAT` assistente IA; `USE_*` uma por ferramenta |
| Por ação na tabela     | bindings da tabela (`requireTableAction`)                                               | `CREATE_TABLE`, `UPDATE_TABLE`, `CREATE_FIELD`, `UPDATE_FIELD`, `CREATE_ROW`, `UPDATE_ROW`, `REMOVE_ROW`, `VIEW_ROW`                                                                                                                                                                   |
| MASTER                 | grupo `MASTER`                                                                          | passa em toda capacidade de área; único que exclui permanentemente nas listas e vê "Administração da instância"                                                                                                                                                                        |

Guarda de capacidade nega no `beforeLoad` e manda para `/tables` (`DEFAULT_ROUTE`), sem mostrar a
tela. Guarda de sessão: só 401 é sessão perdida (limpa o cache e volta ao login); 403 e
`WORKSPACE_NOT_FOUND` caem em "Algo deu errado" (`_private/layout.tsx`).

## Jornadas principais

| Fluxo                                                                       | Quem                                                    | Tela inicial                               | Resultado                                                           |
| --------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------- |
| [Instalar pelo Setup Wizard](#instalar-pelo-setup-wizard)                   | visitante com o segredo de instalação                   | `/setup/admin`                             | instância configurada, login aberto                                 |
| [Entrar e sair](#entrar-e-sair)                                             | usuário com conta                                       | `/`                                        | menu inicial aberto; sessão encerrada ao sair                       |
| [Cadastrar conta](#cadastrar-conta)                                         | visitante                                               | `/sign-up`                                 | conta criada, tela de sucesso                                       |
| [Recuperar senha](#recuperar-senha)                                         | visitante                                               | `/forgot-password`                         | senha nova gravada, login aberto                                    |
| [Criar e configurar tabela](#criar-e-configurar-tabela)                     | `CREATE_TABLE` / `UPDATE_TABLE`                         | `/tables/new`                              | tabela criada e configurada                                         |
| [Gerenciar campos](#gerenciar-campos)                                       | `CREATE_FIELD` / `UPDATE_FIELD`                         | `/tables/$slug`                            | campo criado, editado ou na lixeira                                 |
| [Trabalhar com registros](#trabalhar-com-registros)                         | `CREATE_ROW` / `UPDATE_ROW` / `REMOVE_ROW` / `VIEW_ROW` | `/tables/$slug`                            | registro criado, editado, compartilhado ou excluído                 |
| [Tabela pública e formulário público](#tabela-pública-e-formulário-público) | visitante                                               | `/tables/$slug`                            | lista lida ou formulário enviado sem login                          |
| [Gerenciar usuários](#gerenciar-usuários)                                   | `MANAGE_USERS`                                          | `/users`                                   | usuário criado, editado ou excluído                                 |
| [Gerenciar grupos](#gerenciar-grupos)                                       | `MANAGE_USER_GROUPS`                                    | `/groups`                                  | grupo com capacidades e englobados                                  |
| [Gerenciar metadados do usuário](#gerenciar-metadados-do-usuário)           | MASTER                                                  | `/user-metadata-groups`                    | grupo de campos que estende a conta, preenchido em usuário e perfil |
| [Gerenciar menus e páginas](#gerenciar-menus-e-páginas)                     | `MANAGE_MENU`                                           | `/menus`                                   | item novo na sidebar, página publicada                              |
| [Configurar o sistema](#configurar-o-sistema)                               | `MANAGE_SETTINGS`                                       | `/settings`                                | Setting atualizado                                                  |
| [Gerenciar ambientes](#gerenciar-ambientes)                                 | `MANAGE_WORKSPACE`                                      | `/workspaces`                              | ambiente criado, com membros, trocado ou arquivado                  |
| [Editar o perfil](#editar-o-perfil)                                         | qualquer usuário logado                                 | `/profile`                                 | dados e senha atualizados                                           |
| [Ler notificações](#ler-notificações)                                       | qualquer usuário logado                                 | sino do cabeçalho                          | notificações lidas ou removidas                                     |
| [Consultar histórico](#consultar-histórico)                                 | privilegiado                                            | `/logs`, `/error-logs`                     | ação ou erro localizado; erro resolvido                             |
| [Extensões, ferramentas e módulos](#extensões-ferramentas-e-módulos)        | `MANAGE_TOOLS` / `USE_*` / módulo ativo                 | `/extensions`, `/tools`, `/e/$package/$id` | extensão ligada, ferramenta executada                               |

---

## Instalar pelo Setup Wizard

**Entrada:** qualquer URL numa instalação nova; o `beforeLoad` de `_authentication` e `_private`
redireciona para `/setup/{currentStep}` (padrão `admin`).
**Pré-condição:** `GET /setup/status` com `completed: false`; segredo de bootstrap impresso no log
da API (`[Setup] Segredo de bootstrap desta execucao:`).
**Rotas:** `setup/layout.tsx` e uma rota por etapa de `SETUP_STEPS`
(`admin`, `name`, `database`, `storage`, `logos`, `upload`, `paging`, `email`).

| #   | Usuário faz                                                               | Sistema responde                                                                    | Tela                 | Endpoint                                                                                                                   |
| --- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 1   | abre a instância                                                          | redireciona e mostra o cartão "Segredo de instalação"                               | `/setup/admin`       | `GET /setup/status`                                                                                                        |
| 2   | cola o segredo e clica "Continuar"                                        | guarda em `sessionStorage` e libera o stepper (não valida no servidor aqui)         | `/setup/admin`       |                                                                                                                            |
| 3   | cria o administrador (nome, e-mail, senha, confirmação)                   | toast "Administrador criado com sucesso", vai para a etapa 2                        | `/setup/admin`       | `POST /setup/step/admin`                                                                                                   |
| 4   | define nome do sistema, idioma e nome do ambiente padrão                  | prévia do endereço `/w/` com o slug; toast "Etapa concluída"                        | `/setup/name`        | `PUT /setup/step/name`                                                                                                     |
| 5   | escolhe o banco das tabelas de dados (MongoDB ou PostgreSQL)              | alerta "Esta escolha é definitiva"; PostgreSQL desabilitado sem `DATA_POSTGRES_URL` | `/setup/database`    | `PUT /setup/step/database`                                                                                                 |
| 6   | deixa o armazenamento local ou liga S3 (endpoint, região, bucket, chaves) | grava o driver                                                                      | `/setup/storage`     | `PUT /setup/step/storage`                                                                                                  |
| 7   | envia logo pequeno e grande, ou pula                                      | upload em partes, prévia                                                            | `/setup/logos`       | `POST /files`, `PUT /storage/uploads/{uploadId}/parts/{partNumber}`, `POST /files/{_id}/complete`, `PUT /setup/step/logos` |
| 8   | define tamanho máximo, quantidade e extensões aceitas                     | grava limites de upload                                                             | `/setup/upload`      | `PUT /setup/step/upload`                                                                                                   |
| 9   | escolhe itens por página (10 a 50)                                        | grava `PAGINATION_PER_PAGE`                                                         | `/setup/paging`      | `PUT /setup/step/paging`                                                                                                   |
| 10  | preenche SMTP e "Salvar e concluir", ou "Pular"                           | toast "Setup concluído", abre o login                                               | `/setup/email` → `/` | `PUT /setup/step/email`                                                                                                    |

**Caminhos alternativos**

| Situação                                                         | Resposta                                                                                                                   |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Segredo errado                                                   | a etapa admin responde 403 `SETUP_SECRET_REQUIRED`; o gate não reaparece na mesma aba (o segredo fica em `sessionStorage`) |
| Etapa pedida depois da atual (`/setup/paging` com etapa `admin`) | redireciona para `/setup/admin?blocked=paging` e abre o dialog "Etapa não disponível"                                      |
| Etapa fora de ordem no servidor                                  | `SETUP_WRONG_STEP`                                                                                                         |
| Campos do admin inválidos                                        | mensagem no campo: `Informe o nome`, `Digite um email válido`, regra de senha, `As senhas não conferem`                    |
| S3 ligado com campo vazio                                        | toast "Preencha todos os campos obrigatórios do S3"                                                                        |
| Banco já escolhido ou indisponível                               | `DATA_DRIVER_ALREADY_CHOSEN`, `DATA_DRIVER_UNAVAILABLE`, `DATA_DRIVER_UNREACHABLE`                                         |
| Arquivo de logo com tipo recusado                                | toast "Tipo de arquivo não aceito"                                                                                         |
| Muitas tentativas                                                | 429 `TOO_MANY_REQUESTS` (rate limit das etapas)                                                                            |
| Setup já concluído e abre `/setup/*`                             | redireciona para `/` (`SETUP_ALREADY_COMPLETED` no servidor)                                                               |

---

## Entrar e sair

**Entrada:** `/` (rota `_authentication/_sign-in`).
**Pré-condição:** setup concluído; conta ativa e membro de pelo menos um ambiente.

| #   | Usuário faz                                                                        | Sistema responde                                                                        | Tela                 | Endpoint                                                                                       |
| --- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------- |
| 1   | informa e-mail e senha e clica "Entrar"                                            | botão com spinner, um envio só                                                          | `/`                  | `POST /authentication/sign-in`                                                                 |
| 2   |                                                                                    | carrega conta, ambientes, perfil e menus; grava o cookie `activeWorkspaceSlug`          |                      | `GET /authentication/accounts`, `GET /workspaces`, `GET /profile`, `GET /menu`, `GET /setting` |
| 3   |                                                                                    | toast "Login realizado com sucesso!" e abre o menu inicial (ou `/tables`) com `replace` | rota do menu inicial |                                                                                                |
| 4   | troca de conta pelo menu do perfil ("Adicionar outra conta" abre `/?addAccount=1`) | recarga completa na rota inicial da outra conta; toast "Conta alternada com sucesso!"   | qualquer             | `POST /authentication/switch-account`                                                          |
| 5   | clica "Sair" (sidebar ou menu do perfil) e confirma                                | toast "Logout realizado com sucesso!", limpa cache e cookie, volta ao login             | `/`                  | `POST /authentication/sign-out`                                                                |

**Caminhos alternativos**

| Situação                                             | Resposta                                                                                                                    |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Campo vazio                                          | `Informe o email` / `Informe a senha` no campo, ao sair dele                                                                |
| Senha errada ou e-mail inexistente                   | 401 `INVALID_CREDENTIALS`, mesma mensagem nos dois (sem enumeração), campos preservados                                     |
| Conta inativa                                        | `USER_INACTIVE` com mensagem no formulário                                                                                  |
| Cinco falhas por minuto (IP e e-mail)                | 429 `TOO_MANY_REQUESTS`, bloqueio de 20 min                                                                                 |
| Access token vencido durante o uso                   | 401 `AUTHENTICATION_REQUIRED` → `POST /authentication/refresh-token` uma vez por aba → repete a chamada sem a tela perceber |
| Refresh também vencido                               | recarga para `/` com o login                                                                                                |
| Logado abrindo `/`, `/sign-up` ou `/forgot-password` | redireciona para o menu inicial (link externo só se `isSafeHref`)                                                           |
| Menu inicial sem URL navegável                       | cai em `/tables`                                                                                                            |

---

## Cadastrar conta

**Entrada:** link "Clique aqui" no login → `/sign-up`.
**Pré-condição:** não logado.

| #   | Usuário faz                                | Sistema responde                              | Tela               | Endpoint                       |
| --- | ------------------------------------------ | --------------------------------------------- | ------------------ | ------------------------------ |
| 1   | preenche nome, e-mail, senha e confirmação | valida no campo                               | `/sign-up`         |                                |
| 2   | clica "Criar conta"                        | cria a conta (sem `confirmPassword` no corpo) | `/sign-up`         | `POST /authentication/sign-up` |
| 3   |                                            | mostra "Conta criada com sucesso!"            | `/sign-up/success` |                                |
| 4   | clica "Começar"                            | abre o login                                  | `/`                |                                |

**Caminhos alternativos**

| Situação                | Resposta                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------- |
| Entrada inválida        | `Informe o nome`, `Informe o email`, regra de senha, `As senhas não conferem`      |
| E-mail já usado         | 409 `USER_ALREADY_EXISTS` → "Este email já está em uso" no campo                   |
| Muitas tentativas       | 429 `TOO_MANY_REQUESTS`                                                            |
| Conta nova sem ambiente | entra e vê lista vazia até alguém com `MANAGE_WORKSPACE` adicioná-la a um ambiente |

---

## Recuperar senha

**Entrada:** "Esqueceu senha?" no login → `/forgot-password`.

| #   | Usuário faz                                      | Sistema responde                                            | Tela                                    | Endpoint                                       |
| --- | ------------------------------------------------ | ----------------------------------------------------------- | --------------------------------------- | ---------------------------------------------- |
| 1   | informa o e-mail e clica "Enviar código"         | toast "Código enviado!", vai para a validação com `?email=` | `/forgot-password`                      | `POST /authentication/recovery/request-code`   |
| 2   | digita o código de 8 dígitos e clica "Verificar" | toast "Código validado!"                                    | `/forgot-password/validate-code`        | `POST /authentication/recovery/validate-code`  |
| 3   | define a senha nova e a confirmação              | toast "Senha redefinida!", abre o login                     | `/forgot-password/reset-password` → `/` | `PUT /authentication/recovery/update-password` |

**Caminhos alternativos**

| Situação                           | Resposta                                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------ |
| Código errado                      | mensagem "Código inválido"                                                                       |
| "Reenviar"                         | "Reenviando..." e toast "Código reenviado!"                                                      |
| `/validate-code` sem `?email`      | volta para `/forgot-password`                                                                    |
| `/reset-password` sem ter validado | `GET /profile` falha e volta para `/forgot-password`; no servidor, `RECOVERY_CODE_NOT_VALIDATED` |
| E-mail inexistente                 | o servidor responde como sucesso (sem enumeração)                                                |

---

## Criar e configurar tabela

**Quem:** `CREATE_TABLE` (privilegiado passa); configurar exige `UPDATE_TABLE` na tabela.
**Entrada:** "Nova Tabela" em `/tables` → `/tables/new`, com quatro caminhos.

| Caminho                        | Tela                    | Guarda                                                                                      | Endpoint                                                                                                                                                                                    |
| ------------------------------ | ----------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Em branco                      | `/tables/create`        | a tela mostra "Acesso negado" sem `CREATE_TABLE`                                            | `POST /tables`                                                                                                                                                                              |
| A partir de modelo             | `/tables/clone`         | a tela checa `CREATE_TABLE`; a API exige `USE_CLONE_TABLE` e a extensão `clone-table` ativa | `POST /tools/clone-table`                                                                                                                                                                   |
| A partir de arquivo (CSV/XLSX) | `/tables/import-file`   | `requireCreateTable`                                                                        | `POST /tables/imports/file`, `POST /tables/imports/{importId}/analyze`, `POST .../columns/{columnIndex}/preview`, `POST .../commit`, `GET /tables/imports/{importId}`, `GET .../errors/csv` |
| Schema YAML                    | `/tables/schema-import` | `requireCreateTable`                                                                        | `POST /tables/schema-import`                                                                                                                                                                |

| #   | Usuário faz                                                 | Sistema responde                                                                                                                                                                                                                  | Tela                               | Endpoint                                                                                                                                                                      |
| --- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | abre a lista                                                | lista com `order-created-at=desc` e `perPage` do Setting na URL                                                                                                                                                                   | `/tables`                          | `GET /tables/paginated`                                                                                                                                                       |
| 2   | cria em branco: nome, URL, logo opcional, layout            | toast "Tabela criada", abre a tabela                                                                                                                                                                                              | `/tables/create` → `/tables/$slug` | `POST /tables`                                                                                                                                                                |
| 3   | abre "Configuração" > "Editar tabela"                       | modo leitura, depois edição: nome, URL, descrição, layout, campos do layout, modelo de colaboração (Privada, Restrita, Aberta, Pública, Pesquisa, Personalizado), bindings, dono, convidados, ordenação, campo título, campo slug | `/tables/$slug/detail`             | `GET /tables/{slug}`, `PUT /tables/{slug}`                                                                                                                                    |
| 4   | escreve métodos (Ao Carregar, Antes de Salvar, Após Salvar) | toast "Métodos atualizados"                                                                                                                                                                                                       | `/tables/$slug/methods`            | `PUT /tables/{slug}`                                                                                                                                                          |
| 5   | gera acesso de IA ao quadro ("Conectar IA")                 | mostra o comando `claude mcp add`                                                                                                                                                                                                 | modal na tabela                    | `POST /tables/{slug}/ai-access`, `GET /tables/{slug}/ai-access`, `DELETE /tables/{slug}/ai-access/{_id}`                                                                      |
| 6   | envia para a lixeira, restaura, exclui ou esvazia           | toast por ação; exclusão permanente pede captcha na lista                                                                                                                                                                         | `/tables?trashed=true`             | `PATCH /tables/{slug}/trash`, `PATCH /tables/{slug}/restore`, `DELETE /tables/{slug}`, `PATCH /tables/bulk-trash`, `PATCH /tables/bulk-restore`, `DELETE /tables/empty-trash` |
| 7   | exporta a lista (privilegiado)                              | baixa `tabelas.csv`                                                                                                                                                                                                               | `/tables`                          | `GET /tables/exports/csv`                                                                                                                                                     |

**Caminhos alternativos**

| Situação                                              | Resposta                                                                |
| ----------------------------------------------------- | ----------------------------------------------------------------------- |
| Nome vazio, mais de 40 caracteres ou formato inválido | `Informe o nome`, `Informe no máximo 40 caracteres`, `Formato inválido` |
| Slug já usado                                         | 409 `TABLE_ALREADY_EXISTS` / `TABLE_SLUG_ALREADY_EXISTS` no campo       |
| Sem modelos configurados no clone                     | alerta "Nenhum modelo disponível para clonagem"                         |
| Extensão de clone desligada                           | 403 `EXTENSION_NOT_ACTIVE`                                              |
| Arquivo de importação recusado                        | toast "Arquivo recusado"                                                |
| Sair do wizard de arquivo com arquivo escolhido       | AlertDialog "Sair da importação?"                                       |
| Linhas com erro na importação                         | "N linhas não puderam ser importadas." e "Baixar relatório"             |
| YAML inválido                                         | caixa "Schema inválido" com caminho e mensagem                          |
| Métodos fora do formato                               | `O código deve estar no formato IIFE: (async () => { ... })();`         |
| Sem `UPDATE_TABLE` abrindo `/detail` ou `/methods`    | `requireTableAction` manda para `/tables`                               |
| Lista vazia                                           | `TableEmpty` com a ação de criar                                        |

---

## Gerenciar campos

**Quem:** `CREATE_FIELD` para criar, `UPDATE_FIELD` para editar e enviar à lixeira.
**Entrada:** "Configuração" > "Novo campo" na tabela.

| #   | Usuário faz                                             | Sistema responde             | Tela                           | Endpoint                                                                                                                                |
| --- | ------------------------------------------------------- | ---------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | escolhe o tipo e preenche nome e opções do tipo         | sugere o slug                | `/tables/$slug/field/create`   | `POST /tables/{slug}/fields/suggest-slug`, `POST /tables/{slug}/fields`                                                                 |
| 2   | edita um campo existente                                | reabre com os valores salvos | `/tables/$slug/field/$fieldId` | `GET /tables/{slug}/fields/{_id}`, `PUT /tables/{slug}/fields/{_id}`                                                                    |
| 3   | cria categoria ou opção de dropdown em linha            | a opção aparece no campo     | dentro do form                 | `POST .../fields/{_id}/category`, `DELETE .../category/{categoryId}`, `POST .../fields/{_id}/dropdown-option`                           |
| 4   | ordena, oculta ou ajusta largura das colunas            | grava na tabela              | `/tables/$slug`                | `PUT /tables/{slug}`                                                                                                                    |
| 5   | envia o campo para a lixeira, restaura ou exclui        | some e volta da grade        | `/tables/$slug`                | `PATCH .../fields/{_id}/trash`, `PATCH .../fields/{_id}/restore`, `DELETE /tables/{slug}/fields/{_id}`                                  |
| 6   | cria campo dentro de um grupo de campos (`FIELD_GROUP`) | campo aparece no grupo       | `/tables/$slug/field/create`   | `POST /tables/{slug}/groups/{groupSlug}/fields`, `PUT .../{fieldId}`, `POST .../{fieldId}/send-to-trash`, `PATCH .../{fieldId}/restore` |

**Caminhos alternativos**

| Situação                                | Resposta                                     |
| --------------------------------------- | -------------------------------------------- |
| Slug repetido ou na lixeira             | `FIELD_ALREADY_EXIST`, `FIELD_SLUG_IN_TRASH` |
| Troca de tipo incompatível com os dados | `FIELD_TYPE_CHANGE_INCOMPATIBLE`             |
| Campo nativo ou travado                 | `FIELD_LOCKED`                               |
| Tipo não permitido em grupo             | `FIELD_TYPE_NOT_ALLOWED_IN_GROUP`            |
| Sem `CREATE_FIELD` / `UPDATE_FIELD`     | `requireTableAction` manda para `/tables`    |

---

## Trabalhar com registros

**Quem:** ações da tabela pelos bindings e pelo perfil do convidado (Dono, Administrador, Editor,
Colaborador, Visualizador).
**Entrada:** botão "Registro" na tabela, clique numa linha ou link compartilhado.
**Visualizações:** Lista, Galeria, Card, Mosaico, Documento, Kanban, Fórum, Calendário e Gantt; o
passo a passo de cada uma está no "Roteiro de passos do e2e" (abaixo), seção 2.15.

| #   | Usuário faz                                                               | Sistema responde                                                             | Tela                               | Endpoint                                                                                                                                                                                |
| --- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | abre a tabela                                                             | lista paginada, filtros e ordenação na URL                                   | `/tables/$slug`                    | `GET /tables/{slug}`, `GET /tables/{slug}/rows/paginated`                                                                                                                               |
| 2   | clica "Registro"                                                          | cria um rascunho antecipado; badge "Rascunho"                                | `/tables/$slug/row`                | `PATCH /tables/{slug}/rows/auto-save`                                                                                                                                                   |
| 3   | preenche e sai de cada campo                                              | auto-save com debounce; indicador "Salvando..." e depois "Salvo agora mesmo" | `/tables/$slug/row`                | `PATCH /tables/{slug}/rows/auto-save?_id=`                                                                                                                                              |
| 4   | clica "Salvar"                                                            | conclui o registro e volta à lista sem F5                                    | `/tables/$slug`                    | `PUT /tables/{slug}/rows/{_id}`                                                                                                                                                         |
| 5   | abre um registro, clica "Editar", salva                                   | mostra os valores salvos                                                     | `/tables/$slug/row?_id=&mode=view` | `GET /tables/{slug}/rows/preview`, `GET /tables/{slug}/rows/{_id}`, `PUT /tables/{slug}/rows/{_id}`                                                                                     |
| 6   | envia arquivo num campo de arquivo                                        | progresso por parte, remove e reabre                                         | form                               | `POST /files`, `PUT /storage/uploads/{uploadId}/parts/{partNumber}`, `POST /files/{_id}/complete`, `DELETE /storage/{_id}`                                                              |
| 7   | vincula, desvincula e reordena relacionados                               | lista de vínculos atualiza                                                   | aba "Relacionamentos"              | `GET/POST /tables/{slug}/relationships/{id}/links`, `DELETE .../links/{linkId}`, `PATCH .../links/reorder`                                                                              |
| 8   | reage ou avalia                                                           | célula atualiza                                                              | lista e detalhe                    | `POST /tables/{slug}/rows/{_id}/reaction`, `POST .../evaluation`                                                                                                                        |
| 9   | compartilha o registro                                                    | toast "Link do registro copiado", link com o prefixo `/w/` do ambiente       | detalhe                            |                                                                                                                                                                                         |
| 10  | envia para a lixeira, restaura, exclui                                    | toast por ação; exclusão com captcha                                         | lista com `trashed=true`           | `PATCH .../rows/{_id}/trash`, `PATCH .../rows/{_id}/restore`, `DELETE /tables/{slug}/rows/{_id}`                                                                                        |
| 11  | seleciona vários e edita campo em massa, move de lista ou envia à lixeira | toast "N registros atualizados!"                                             | `/tables/$slug`                    | `PATCH .../rows/bulk-update`, `PATCH .../rows/bulk-move-list`, `PATCH .../rows/bulk-trash`, `PATCH .../rows/bulk-restore`, `DELETE .../rows/bulk-delete`, `DELETE .../rows/empty-trash` |
| 12  | exporta e importa CSV                                                     | download; importação com progresso e resultado                               | dropdown "CSV"                     | `GET .../rows/exports/csv`, `GET .../rows/imports/csv/template`, `POST .../rows/imports/csv`, `GET .../rows/imports/csv/{jobId}`                                                        |
| 13  | cria registros a partir de arquivos em lote                               | lote com status                                                              | dialog de lote                     | `POST .../rows/imports/files/archive`, `POST .../rows/imports/files/commit`, `GET .../rows/imports/files/{batchId}`                                                                     |
| 14  | arrasta para reordenar (Kanban e lista ordenável)                         | nova ordem gravada                                                           | visualização                       | `PATCH /tables/{slug}/rows/reorder`                                                                                                                                                     |
| 15  | escreve no fórum ou no comentário com menção                              | mensagem aparece; o mencionado recebe notificação                            | Fórum / Kanban                     | `POST/PUT/DELETE .../rows/{_id}/forum/messages[/{messageId}]`, `PUT .../mention-read`, `GET /tables/{slug}/forum/mentions/unread`                                                       |
| 16  | preenche um grupo de campos dentro do registro                            | itens do grupo listados                                                      | aba "Grupos"                       | `GET/POST /tables/{slug}/rows/{rowId}/groups/{groupSlug}`, `PATCH/DELETE .../{itemId}`, `GET .../paginated`                                                                             |

**Caminhos alternativos**

| Situação                               | Resposta                                                                                               |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Obrigatório vazio ao salvar            | mensagem "é obrigatório" no campo; indicador "Rascunho: campos obrigatórios faltando"                  |
| Valor único repetido                   | 422 `ROW_UNIQUE_VIOLATION` mapeado para o campo                                                        |
| Falha no auto-save                     | indicador "Falha ao salvar"                                                                            |
| Cancelar com rascunho                  | AlertDialog "Descartar este rascunho?" com "Manter rascunho" e "Descartar" (`DELETE .../rows/{_id}`)   |
| Colaborador editando registro alheio   | 403 `OWN_ROW_ONLY`                                                                                     |
| Rascunho aberto por outro usuário      | abre só leitura                                                                                        |
| Link amigável `/tables/$slug/$rowSlug` | `GET .../rows/by-slug/{rowSlug}` e `replace` para `row?_id=&mode=view`; erro → "Página não encontrada" |
| Registro inexistente                   | "Houve um problema ao carregar dados" ou 404 `ROW_NOT_FOUND`                                           |
| Clipboard negado                       | toast "Não foi possível copiar"                                                                        |
| Sem `REMOVE_ROW`                       | não vê "Excluir permanentemente" nem "Esvaziar lixeira"                                                |

---

## Gestão de documentos (layout Documentos)

**Quem:** usuário com `VIEW_ROW` na tabela; organizar pastas pede `UPDATE_FIELD`, mexer em itens
pede `UPDATE_ROW` e as permissões da pasta pedem `UPDATE_TABLE`.
**Entrada:** tabela no estilo `FILES` (modelo nativo "Documentos", ou qualquer tabela com campo de
arquivo e campo de categoria). As pastas são os nós do campo de categoria (decisões #61 e #62).

| #   | Usuário faz                                                                              | Sistema responde                                                                                                              | Tela                                     | Endpoint                                                                         |
| --- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------- |
| 1   | abre a tabela e o "Filtros"                                                              | barra "Navegação de Arquivos" com as abas Pastas e Filtros                                                                    | `/tables/$slug`                          | `GET /tables/{slug}/rows/paginated`                                              |
| 2   | clica numa pasta                                                                         | lista os itens dela e das subpastas; a pasta fica na URL                                                                      | `?pastas=<id>&pastas-subfolders=include` | idem                                                                             |
| 3   | "+ Nova Pasta", ou "Nova subpasta" no menu da pasta                                      | diálogo com o nome; a pasta nasce no fim                                                                                      |                                          | `POST /tables/{slug}/fields/{_id}/category`                                      |
| 4   | renomeia, recorta e cola, ou arrasta a pasta                                             | a árvore muda; os itens seguem nela                                                                                           |                                          | `PATCH /tables/{slug}/fields/{_id}/category/{categoryId}`                        |
| 5   | copia e cola a pasta                                                                     | cópia com subpastas e ids novos, sem os itens                                                                                 |                                          | `POST .../category/{categoryId}/copy`                                            |
| 6   | exclui a pasta                                                                           | confirmação; itens que ficam sem pasta vão para "Sem classificação"                                                           |                                          | `DELETE .../category/{categoryId}`                                               |
| 7   | arrasta itens para uma pasta (Shift move da pasta aberta), ou "Copiar para"/"Mover para" | o item ganha a pasta (ou troca)                                                                                               |                                          | `PATCH /tables/{slug}/rows/bulk-category`, `PATCH .../rows/bulk-update`          |
| 8   | botão direito no item                                                                    | pré-visualizar, baixar, obter link, compartilhar, histórico de versões, renomear, mover, copiar, favoritos, lixeira, detalhes |                                          |                                                                                  |
| 9   | "Histórico de versões"                                                                   | versões do arquivo (enviar nova, restaurar) e alterações do registro                                                          | diálogo                                  | `GET/POST .../rows/{_id}/files/{fieldId}/versions`, `GET .../rows/{_id}/history` |
| 10  | "Adicionar aos favoritos" e a pasta "Favoritos"                                          | estrela no item; a pasta lista só os favoritos de quem está logado                                                            | `?favorites=true`                        | `PUT .../rows/{_id}/favorite`, `GET .../rows/favorites`                          |
| 11  | solta arquivos do computador com uma pasta aberta                                        | envio em massa; os registros já entram na pasta                                                                               | modal do envio                           | `POST .../rows/imports/files/commit`                                             |
| 12  | "Gerenciar permissões" da pasta                                                          | quem vê e quem edita os itens; herdado pelas subpastas                                                                        | diálogo                                  | `PUT .../category/{categoryId}/permissions`                                      |

**Caminhos alternativos**

| Situação                                | Resposta                                                                                          |
| --------------------------------------- | ------------------------------------------------------------------------------------------------- |
| "Sem classificação"                     | filtro `?pastas=__none__`; não é pasta, não se apaga nem se renomeia                              |
| Mover pasta para dentro dela mesma      | 400 `CATEGORY_MOVE_INTO_ITSELF`                                                                   |
| Nome repetido no mesmo nível            | 409 `CATEGORY_ALREADY_EXISTS`                                                                     |
| Busca ou filtro ligado (aba "Filtros")  | lista os itens de todas as pastas; nenhuma pasta fica marcada; escolher uma pasta tira os filtros |
| Item só em pasta fechada para o usuário | some da lista; o detalhe responde 404; editar responde 403                                        |
| Nova versão com arquivo de outra conta  | 422 `FILE_VERSION_STORAGE_UNKNOWN`                                                                |

---

## Tabela pública e formulário público

**Quem:** visitante sem sessão.
**Entrada:** link de tabela com modelo Pública ou Pesquisa, com ou sem prefixo `/w/$workspace`.
**Regra:** `isPublicTableViewPath` (`frontend/src/lib/public-table-route.ts`) deixa o anônimo em
`/tables/$slug`, `/tables/$slug/row` e `/tables/$slug/$rowSlug`; o backend libera ou nega pelos
bindings. `new`, `create`, `clone`, `import-file` e `schema-import` ficam fora.

| #   | Usuário faz                                        | Sistema responde                                                     | Tela                               | Endpoint                                                           |
| --- | -------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------ |
| 1   | abre o link da tabela                              | cabeçalho com "Entrar", sem sidebar; lista se `VIEW_ROW` for público | `/tables/$slug`                    | `GET /tables/{slug}`, `GET /tables/{slug}/rows/paginated`          |
| 2   | abre um registro                                   | detalhe em leitura; head com `og:title` do registro                  | `/tables/$slug/row?_id=&mode=view` | `GET /tables/{slug}/rows/preview`, `GET /tables/{slug}/rows/{_id}` |
| 3   | no formulário público (Pesquisa), preenche e envia | cria sem auto-save                                                   | `/tables/$slug/row`                | `POST /tables/{slug}/rows`                                         |
| 4   | abre um link `/w/$workspace/...`                   | grava o cookie do ambiente e recarrega no destino                    | `/w/$workspace/$`                  |                                                                    |

**Caminhos alternativos**

| Situação                                                   | Resposta                                                      |
| ---------------------------------------------------------- | ------------------------------------------------------------- |
| Tabela privada                                             | "Acesso negado" com "Esta tabela é privada." e botão de login |
| Formulário de Pesquisa: listar                             | negado; só o envio é público                                  |
| Sub-rota de configuração (`/detail`, `/field`, `/methods`) | vai para o login                                              |
| Link `/w/$workspace` para caminho não público              | vai para o login                                              |
| Barra ou contrabarra inicial no splat (`//evil.example`)   | removida por `normalizeSplatPath`; fica no mesmo host         |

---

## Gerenciar usuários

**Quem:** `MANAGE_USERS`; excluir permanentemente só MASTER.
**Entrada:** sidebar "Usuários" → `/users`.

| #   | Usuário faz                                                                   | Sistema responde                                       | Tela                       | Endpoint                                                                                                        |
| --- | ----------------------------------------------------------------------------- | ------------------------------------------------------ | -------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 1   | abre a lista, filtra, ordena, pagina                                          | estado na URL (`search`, `order-*`, `page`, `perPage`) | `/users`                   | `GET /users/paginated`                                                                                          |
| 2   | clica "Novo Usuário", preenche nome, e-mail, senha, grupo e grupos adicionais | toast "Usuário criado", volta à lista com `replace`    | `/users/create`            | `GET /user-group`, `POST /users`                                                                                |
| 3   | abre um usuário, edita nome, status, senha                                    | toast "Usuário atualizado"                             | `/users/$userId?mode=edit` | `GET /users/{_id}`, `PATCH /users/{_id}`                                                                        |
| 4   | envia para a lixeira, restaura, exclui com captcha, esvazia                   | toast por ação                                         | `/users?trashed=true`      | `PATCH /users/{_id}/trash`, `PATCH /users/{_id}/restore`, `DELETE /users/{_id}`, `DELETE /users/empty-trash`    |
| 5   | seleciona vários: status, lixeira, restaurar, excluir                         | barra de seleção com contagem                          | `/users`                   | `PATCH /users/bulk-update`, `PATCH /users/bulk-trash`, `PATCH /users/bulk-restore`, `DELETE /users/bulk-delete` |
| 6   | exporta CSV                                                                   | download com o filtro atual                            | `/users`                   | `GET /users/exports/csv`                                                                                        |

**Caminhos alternativos**

| Situação                                     | Resposta                                                               |
| -------------------------------------------- | ---------------------------------------------------------------------- |
| Campos vazios                                | `Informe o nome`, `Informe o email`, regra de senha, grupo obrigatório |
| E-mail duplicado                             | 409 `USER_ALREADY_EXISTS` no campo                                     |
| Quem não é MASTER atribui grupo privilegiado | 403 `CANNOT_ASSIGN_PRIVILEGED_GROUP`                                   |
| Excluir a si mesmo                           | 409 `CANNOT_DELETE_SELF`                                               |
| Usuário inativo tenta entrar                 | `USER_INACTIVE`                                                        |
| Sem `MANAGE_USERS`                           | menu ausente; URL direta vai para `/tables`                            |
| Lista vazia                                  | `TableEmpty`                                                           |

---

## Gerenciar grupos

**Quem:** `MANAGE_USER_GROUPS`.
**Entrada:** sidebar "Grupos" → `/groups`.

| #   | Usuário faz                                                                      | Sistema responde         | Tela                   | Endpoint                                                                                                                                                                                           |
| --- | -------------------------------------------------------------------------------- | ------------------------ | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | clica "Novo Grupo": nome, descrição, capacidades (14 de área), grupos englobados | toast "Grupo criado"     | `/groups/create`       | `GET /permissions`, `GET /user-group`, `POST /user-group`                                                                                                                                          |
| 2   | abre e edita (slug só leitura)                                                   | toast "Grupo atualizado" | `/groups/$groupId`     | `GET /user-group/{_id}`, `PATCH /user-group/{_id}`                                                                                                                                                 |
| 3   | lixeira, restaurar, excluir, lote, esvaziar                                      | toast por ação           | `/groups?trashed=true` | `PATCH /user-group/{_id}/trash`, `.../restore`, `DELETE /user-group/{_id}`, `PATCH /user-group/bulk-trash`, `.../bulk-restore`, `DELETE /user-group/bulk-delete`, `DELETE /user-group/empty-trash` |
| 4   | exporta CSV                                                                      | download                 | `/groups`              | `GET /user-group/exports/csv`                                                                                                                                                                      |

**Caminhos alternativos**

| Situação                                                                                   | Resposta                                            |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| Nome duplicado                                                                             | 409 `GROUP_EXISTS`                                  |
| Concede capacidade que não tem                                                             | 403 `CANNOT_GRANT_UNHELD_PERMISSION`                |
| Grupo de sistema (MASTER, ADMINISTRATOR, MANAGER, REGISTERED) na lixeira ou como englobado | 403 `SYSTEM_GROUP_PROTECTED`; sem checkbox na lista |
| Sem `MANAGE_USER_GROUPS`                                                                   | vai para `/tables`                                  |

---

## Gerenciar metadados do usuário

**Quem:** MASTER (`requireMaster` no front, `RoleMiddleware` no back); qualquer conta autenticada lê a
definição. **Entrada:** sidebar "Metadados do usuário" → `/user-metadata-groups`. Decisão #64.

| #   | Usuário faz                                                                                                                                   | Sistema responde                                                                                  | Tela                                         | Endpoint                                                                                                 |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1   | abre a lista; sobe ou desce um grupo                                                                                                          | ordem dos grupos nos formulários                                                                  | `/user-metadata-groups`                      | `GET /user-metadata-groups`, `PATCH /user-metadata-groups/reorder`                                       |
| 2   | clica "Novo grupo": nome, descrição, ativo                                                                                                    | toast "Grupo criado" e abre o detalhe do grupo                                                    | `/user-metadata-groups/new`                  | `POST /user-metadata-groups`                                                                             |
| 3   | no detalhe, "Novo campo": tipo (texto curto, texto longo, data, dropdown, categoria), título, formato, obrigatório, regras, "edita no perfil" | toast "Campo criado"; o identificador nasce do título e não muda                                  | `/user-metadata-groups/$groupId`             | `GET /user-metadata-groups/{_id}`, `POST /user-metadata-groups/{_id}/fields`                             |
| 4   | edita, sobe, desce ou exclui um campo; edita ou exclui o grupo                                                                                | toast por ação; o valor já gravado nas contas fica, mas deixa de ser lido                         | `/user-metadata-groups/$groupId`, `.../edit` | `PATCH`/`DELETE /user-metadata-groups/{_id}/fields/{slug}`, `PATCH`/`DELETE /user-metadata-groups/{_id}` |
| 5   | cria ou edita um usuário                                                                                                                      | um bloco por grupo ativo; obrigatório e formato conferidos; CPF e telefone com dígito verificador | `/users/new`, `/users/$userId/edit`          | `POST /users`, `PATCH /users/{_id}`                                                                      |
| 6   | abre o detalhe do usuário ou o próprio perfil                                                                                                 | um cartão por grupo, com o rótulo da opção                                                        | `/users/$userId`, `/profile`                 | `GET /users/{_id}`, `GET /profile`                                                                       |
| 7   | o dono edita o perfil                                                                                                                         | só o campo marcado "edita no perfil" aceita valor; os outros aparecem travados                    | `/profile`                                   | `PUT /profile`                                                                                           |

**Caminhos alternativos**

| Situação                                                               | Resposta                                                                         |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Nome de grupo ou de campo repetido                                     | 409 `USER_METADATA_GROUP_ALREADY_EXISTS` ou `USER_METADATA_FIELD_ALREADY_EXISTS` |
| Tipo que aponta para outro agregado (relacionamento, arquivo, usuário) | 400 `INVALID_PARAMETERS`; o seletor não oferece                                  |
| Regra de valor único (`IS_UNIQUE`)                                     | 422 `INVALID_FIELD_VALIDATION`; o editor não oferece                             |
| Valor inválido no usuário ou no perfil                                 | 422 `VALIDATION_ERROR`, com o caminho `metadata.<grupo>.<campo>` no campo        |
| Não é MASTER                                                           | menu ausente; URL direta vai para `/tables`; API responde 403                    |

---

## Gerenciar menus e páginas

**Quem:** `MANAGE_MENU`; ler página: qualquer logado que a visibilidade do menu permita.
**Entrada:** sidebar "Menus" → `/menus`.

| #   | Usuário faz                                                                                                  | Sistema responde                                           | Tela                          | Endpoint                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | clica "Novo Menu" e escolhe o tipo (Tabela, Página, Formulário, Link Externo, Separador, Módulo de Extensão) | campos do tipo; pai, posição, página inicial, visibilidade | `/menus/create`               | `GET /menu`, `GET /tables/paginated`, `GET /extensions/active`, `POST /menu`                                                                                                                  |
| 2   |                                                                                                              | toast "Menu criado"; o item aparece na sidebar sem F5      | sidebar                       |                                                                                                                                                                                               |
| 3   | edita                                                                                                        | toast "Menu atualizado"                                    | `/menus/$menuId`              | `GET /menu/{_id}`, `PATCH /menu/{_id}`                                                                                                                                                        |
| 4   | ordena a sidebar arrastando                                                                                  | toast "Ordem salva"                                        | dialog "Ordenar menu lateral" | `PATCH /menu/reorder`                                                                                                                                                                         |
| 5   | define a página inicial                                                                                      | o login seguinte abre esse menu                            | `/menus`                      | `PATCH /menu/{_id}`                                                                                                                                                                           |
| 6   | lixeira, restaurar, excluir, lote, esvaziar, CSV                                                             | toast por ação                                             | `/menus?trashed=true`         | `PATCH /menu/{_id}/trash`, `.../restore`, `DELETE /menu/{_id}`, `PATCH /menu/bulk-trash`, `.../bulk-restore`, `DELETE /menu/bulk-delete`, `DELETE /menu/empty-trash`, `GET /menu/exports/csv` |
| 7   | abre um menu do tipo Página                                                                                  | conteúdo rico renderizado                                  | `/pages/$slug`                | `GET /pages/{slug}`                                                                                                                                                                           |

**Caminhos alternativos**

| Situação                            | Resposta                                   |
| ----------------------------------- | ------------------------------------------ |
| Sem nome, ou Tabela sem tabela      | mensagem no campo                          |
| URL `javascript:`                   | recusada no formulário                     |
| Nome repetido                       | 409 `MENU_ALREADY_EXISTS`                  |
| Separador com submenus              | tipo travado; `MENU_HAS_CHILDREN`          |
| Página sem permissão ou inexistente | "Página não encontrada" (`loadOrNotFound`) |
| Sem `MANAGE_MENU`                   | vai para `/tables`                         |

---

## Configurar o sistema

**Quem:** `MANAGE_SETTINGS` (MASTER passa).
**Entrada:** sidebar "Configurações" → `/settings`, modo leitura → "Editar".

| #   | Usuário faz                                                                                                          | Sistema responde                                                        | Tela                         | Endpoint                                                                                            |
| --- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------- |
| 1   | abre a tela                                                                                                          | cartões em leitura                                                      | `/settings`                  | `GET /setting`                                                                                      |
| 2   | edita nome, descrição, idioma, upload, paginação, logos, fundo do login, modelos de tabela, histórico de ações, SMTP | "Salvar" desabilitado durante upload; toast "Configurações atualizadas" | `/settings`                  | `PUT /setting`                                                                                      |
| 3   | liga S3 e testa                                                                                                      | resultado do teste                                                      | cartão "Armazenamento"       | `POST /setting/test-storage`, `POST /setting/test-connection`                                       |
| 4   | migra os arquivos para o novo driver e limpa o antigo                                                                | dialog de progresso; AlertDialog "Confirmar limpeza"                    | cartão de migração           | `POST /storage/migration/start`, `GET /storage/migration/status`, `POST /storage/migration/cleanup` |
| 5   | liga o assistente IA, escolhe provedor e modelo                                                                      | botão "Assistente" aparece nas tabelas                                  | cartão IA                    | `PUT /setting`                                                                                      |
| 6   | liga o repositório de apps e informa o endereço da API                                                               | módulo "Repositório" passa a listar apps                                | cartão "Repositório de Apps" | `PUT /setting`                                                                                      |
| 7   | testa o e-mail                                                                                                       | resultado do envio                                                      | cartão "Servidor de Email"   | `POST /setting/test-email`                                                                          |

**Caminhos alternativos**

| Situação                                | Resposta                                                  |
| --------------------------------------- | --------------------------------------------------------- |
| Segredo já salvo                        | placeholder "Configurada"; campo vazio mantém a chave     |
| Trocar endpoint S3 sem reenviar a chave | `SECRET_REQUIRED_ON_ENDPOINT_CHANGE`                      |
| URL do repositório inválida             | `Informe uma URL válida`                                  |
| Banco das tabelas de dados              | só leitura (MongoDB ou PostgreSQL), sem controle de troca |
| Sem `MANAGE_SETTINGS`                   | vai para `/tables`                                        |

---

## Gerenciar ambientes

**Quem:** `MANAGE_WORKSPACE`; trocar de ambiente: qualquer membro de mais de um.
**Entrada:** seletor de ambiente na sidebar; `/workspaces`; link `/w/$workspace/$`.

| #   | Usuário faz                                                                                    | Sistema responde                                                                       | Tela                       | Endpoint                                                                                                                                                                |
| --- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | clica "Novo ambiente": nome, identificador, descrição, começar vazio ou por cópia da estrutura | linha nova sem F5; aparece no seletor                                                  | `/workspaces`              | `GET /workspaces`, `POST /workspaces`                                                                                                                                   |
| 2   | gerencia membros: adiciona usuários com grupos, altera grupos, remove                          | toast "N membro(s) adicionado(s)", "Grupos atualizados", "Membro removido do ambiente" | sheet "Membros de"         | `GET /workspaces/{_id}/members`, `GET /workspaces/{_id}/groups`, `GET /users/lookup`, `POST /workspaces/{_id}/members`, `PUT/DELETE /workspaces/{_id}/members/{userId}` |
| 3   | edita, torna padrão, arquiva, restaura, exclui de vez                                          | badge "Padrão" muda sem F5                                                             | `/workspaces`              | `PUT /workspaces/{_id}`, `PATCH /workspaces/{_id}/default`, `DELETE /workspaces/{_id}`, `PATCH /workspaces/{_id}/restore`, `DELETE /workspaces/{_id}/permanent`         |
| 4   | exporta o ambiente ativo e importa num novo                                                    | download JSON; ambiente novo com tabelas e registros                                   | dialog "Importar ambiente" | `GET /workspaces/{_id}/export`, `POST /workspaces/import`                                                                                                               |
| 5   | troca de ambiente no seletor                                                                   | recarga completa em `/tables`; cookie `activeWorkspaceSlug`; cabeçalho `X-Workspace`   | qualquer                   |                                                                                                                                                                         |
| 6   | abre link `/w/$workspace/$`                                                                    | mesmo ambiente: navega no router; outro: grava o cookie e recarrega                    | `/w/$workspace/$`          | `GET /workspaces`                                                                                                                                                       |

**Caminhos alternativos**

| Situação                            | Resposta                                                            |
| ----------------------------------- | ------------------------------------------------------------------- |
| Nome vazio                          | `Informe o nome`                                                    |
| Identificador repetido ou arquivado | 409 `WORKSPACE_ALREADY_EXISTS`, `WORKSPACE_SLUG_TRASHED`            |
| Membro já existe                    | 409 `WORKSPACE_MEMBER_EXISTS`                                       |
| Arquivo de importação inválido      | toast "Arquivo inválido"                                            |
| Link para ambiente sem membership   | vai para `/tables` do ambiente atual, sem trocar o cookie           |
| Cookie de ambiente forjado          | 403 `NOT_A_WORKSPACE_MEMBER` ou `WORKSPACE_NOT_FOUND`, sem deslogar |
| Sem `MANAGE_WORKSPACE`              | vai para `/tables`                                                  |

---

## Editar o perfil

**Quem:** qualquer usuário logado.
**Entrada:** menu do perfil "Meu perfil" ou sidebar "Perfil" → `/profile`.

| #   | Usuário faz                                        | Sistema responde                                    | Tela       | Endpoint       |
| --- | -------------------------------------------------- | --------------------------------------------------- | ---------- | -------------- |
| 1   | abre o perfil                                      | "Dados Pessoais" e "Grupo" em leitura               | `/profile` | `GET /profile` |
| 2   | clica "Editar", muda nome e "Notificações visuais" | toast "Perfil atualizado"; nome novo no menu sem F5 | `/profile` | `PUT /profile` |
| 3   | liga "Alterar senha": atual, nova, confirmação     | a senha nova vale no próximo login                  | `/profile` | `PUT /profile` |

**Caminhos alternativos**

| Situação                          | Resposta                 |
| --------------------------------- | ------------------------ |
| Troca de e-mail sem "Senha atual" | mensagem no campo        |
| Senha atual errada                | mensagem no campo        |
| Confirmação diferente             | `As senhas não conferem` |

---

## Ler notificações

**Quem:** qualquer usuário logado.
**Entrada:** sino do cabeçalho; "Ver todas" → `/notifications`; tempo real pelo socket
`/notifications` (`frontend/src/hooks/use-notifications-socket.ts`).

| #   | Usuário faz                                            | Sistema responde                                                                            | Tela                       | Endpoint                                                           |
| --- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------ |
| 1   |                                                        | badge com a contagem (até "99+"); toast na chegada se "Notificações visuais" estiver ligado | cabeçalho                  | `GET /notifications/unread-count`                                  |
| 2   | abre o sino ou a página, alterna "Todas" e "Não lidas" | lista paginada                                                                              | popover / `/notifications` | `GET /notifications/paginated`                                     |
| 3   | marca uma ou todas como lidas                          | badge atualiza; toast "Notificações marcadas"                                               |                            | `PATCH /notifications/{_id}/read`, `PATCH /notifications/read-all` |
| 4   | remove uma                                             | some da lista                                                                               | `/notifications`           | `DELETE /notifications/{_id}`                                      |
| 5   | clica numa notificação                                 | abre o registro ou a mensagem                                                               | destino                    |                                                                    |

**Caminhos alternativos**

| Situação                   | Resposta                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------- |
| Sem notificações           | "Nenhuma notificação por aqui." (sino) e "Sem notificações por aqui." (página)     |
| Falha ao marcar ou remover | hoje a tela não dá retorno (sem `onError` em `notifications/-components/view.tsx`) |

---

## Consultar histórico

**Quem:** MASTER ou ADMINISTRATOR (`requirePrivileged`).
**Entrada:** sidebar "Histórico" > "Ações dos usuários" (`/logs`) ou "Erros do sistema"
(`/error-logs`).

| #   | Usuário faz                                                      | Sistema responde                         | Tela                      | Endpoint                                                 |
| --- | ---------------------------------------------------------------- | ---------------------------------------- | ------------------------- | -------------------------------------------------------- |
| 1   | filtra por ação, tipo de objeto e data                           | lista e cartões de contagem              | `/logs`                   | `GET /logs/paginated`, `GET /logs/stats`                 |
| 2   | abre um log e clica "Abrir destino"                              | detalhe e link para o recurso            | `/logs/$logId`            | `GET /logs/{_id}`                                        |
| 3   | exporta CSV                                                      | CSV da página atual, gerado no navegador | `/logs`                   |                                                          |
| 4   | alterna "Em aberto" e "Ver resolvidos", filtra por status e data | lista de erros                           | `/error-logs`             | `GET /error-logs/paginated`, `GET /error-logs/stats`     |
| 5   | abre um erro e clica "Marcar como resolvido" ou "Reabrir"        | toast; o item muda de aba sem F5         | `/error-logs/$errorLogId` | `GET /error-logs/{id}`, `PATCH /error-logs/{id}/resolve` |

**Caminhos alternativos**

| Situação         | Resposta                                          |
| ---------------- | ------------------------------------------------- |
| Sem resultados   | "Nenhum erro em aberto" / "Nenhum erro resolvido" |
| Log inexistente  | "Página não encontrada"                           |
| Não privilegiado | vai para `/tables`                                |

---

## Extensões, ferramentas e módulos

**Quem:** `/extensions` e `/tools` exigem `MANAGE_TOOLS`; cada ferramenta exige a sua `USE_*`;
configurar plugin exige `MANAGE_PLUGINS`; módulos em `/e/$package/$id` exigem só sessão e módulo
ativo (o backend aplica `permissions.view` do manifest).
**Pacotes:** `frontend/src/extensions/core` (módulos `repository`, `welcome`; plugins
`copy-record-link`, `print-table`; ferramentas `bpm-modeler`, `clone-table`,
`doc-transcription`, `generate-test-data`, `installation-import`, `tables-import-export`),
`frontend/src/extensions/apps` (módulos `dashboard`, `passwords`; plugin `register-ip`) e
`frontend/src/extensions/forms` (plugins `cascade-dropdown`, `conditional-fields`).

| #   | Usuário faz                                                                  | Sistema responde                                           | Tela                               | Endpoint                                                                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | lista, filtra, liga e desliga extensões                                      | toast de estado                                            | `/extensions`                      | `GET /extensions`, `PATCH /extensions/{_id}/toggle`                                                                                                                                                         |
| 2   | define o escopo de um plugin por tabela                                      | toast "Escopo atualizado"                                  | `/extensions`                      | `PATCH /extensions/{_id}/table-scope`, `PATCH /extensions/{_id}/bulk-table-settings`                                                                                                                        |
| 3   | configura campos condicionais e dropdown em cascata                          | as regras valem no formulário de registro                  | tabela                             | `GET/PUT /plugins/conditional-fields/tables/{slug}/config`, `GET .../runtime`, `GET/PUT /plugins/cascade-dropdown/tables/{slug}/fields/{fieldId}/config`, `GET .../parent-options`, `GET .../child-options` |
| 4   | usa plugin no menu "Ações" do registro (registrar IP, copiar link, imprimir) | ação executada uma vez                                     | registro                           | `POST /plugins/register-ip/{slug}/{rowId}`                                                                                                                                                                  |
| 5   | abre uma ferramenta                                                          | tela da ferramenta                                         | `/tools` → `/tools/$package/$id`   | `GET /extensions/active`                                                                                                                                                                                    |
| 6   | clona tabelas (`USE_CLONE_TABLE`)                                            | toast de sucesso                                           | `/tools/core/clone-table`          | `POST /tools/clone-table`                                                                                                                                                                                   |
| 7   | exporta e importa tabela (`USE_TABLE_IMPORT_EXPORT`)                         | download e importação com progresso                        | `/tools/core/tables-import-export` | `POST /tools/export-table` (com "Arquivos anexados": `POST /tools/export-table/archive`, zip), `POST /tools/import-table`                                                                                   |
| 8   | gera dados de teste (`USE_TEST_DATA_GENERATOR`)                              | estimativa e progresso                                     | `/tools/core/generate-test-data`   | `POST /tools/generate-test-data/estimate`, `POST /tools/generate-test-data`, `GET .../status/{jobId}`                                                                                                       |
| 9   | importa de outra instalação (`USE_INSTALLATION_IMPORT`)                      | conexão, tabelas, plano, simulação, aplicação              | `/tools/core/installation-import`  | `/tools/installation-import/connections`, `.../plans`, `.../plans/{id}/dry-run`, `.../plans/{id}/apply`, `.../jobs/{id}`                                                                                    |
| 10  | modela processo BPM/DMN (`USE_BPM_MODELER`)                                  | lista, edição, mapeamento, aplicar                         | `/tools/core/bpm-modeler`          | `GET/POST /tools/bpm-modeler`, `PUT/DELETE /tools/bpm-modeler/{_id}`, `POST .../analyze`, `.../suggest`, `.../apply`, `PATCH .../trash`, `.../restore`                                                      |
| 11  | transcreve documento                                                         | resultado da transcrição                                   | `/tools/core/doc-transcription`    | `GET/PATCH /tools/doc-transcription/config`, `POST /tools/doc-transcription/transcribe`                                                                                                                     |
| 12  | instala app do repositório                                                   | job de instalação                                          | `/e/core/repository`               | `GET /e/core/repository/apps`, `GET /e/core/repository/catalog`, `POST /e/core/repository/install`                                                                                                          |
| 13  | usa o cofre de senhas (`USE_PASSWORD_VAULT`)                                 | canais e entradas; a senha não vem na lista                | `/e/apps/passwords`                | `GET/POST /e/apps/passwords/channels`, `PUT/DELETE .../{channelId}`, `GET/POST .../entries`, `PUT/DELETE .../entries/{entryId}`                                                                             |
| 14  | abre o painel                                                                | `/dashboard` redireciona para o módulo `/e/apps/dashboard` | `/e/apps/dashboard`                | `GET /e/apps/dashboard/stats`                                                                                                                                                                               |

**Caminhos alternativos**

| Situação                                                   | Resposta                                       |
| ---------------------------------------------------------- | ---------------------------------------------- |
| Extensão desligada                                         | 403 `EXTENSION_NOT_ACTIVE` / `MODULE_INACTIVE` |
| Módulo inexistente ou desligado                            | "Página não encontrada"                        |
| Catálogo do repositório fora do ar                         | "Catálogo indisponível" com "Tentar de novo"   |
| Pacote do repositório com código                           | `REPOSITORY_PACKAGE_CARRIES_CODE`              |
| Importação de instalação para host privado                 | `OUTBOUND_TARGET_BLOCKED`                      |
| Arquivo de importação de tabela que não veio da plataforma | toast "Arquivo inválido"                       |
| Sem a capacidade da ferramenta                             | "Acesso negado" na tela ou 403 da API          |
| Painel sem permissão de ver o módulo                       | `/dashboard` vai para `/tables`                |

---

## Escolher o template da plataforma

Quem: MASTER (instalação, fora de qualquer ambiente). Onde: Configurações › Aparência › Template.

1. Abre o cartão Template e clica em Editar: a grade mostra cada template da pasta `templates/`, com miniatura, autor e versão.
2. Escolhe um; os ajustes que o manifesto permite aparecem (cor primária em hexadecimal, arredondamento, fonte). Uma prévia mostra o efeito dos ajustes.
3. Salva: a página recarrega o tema (`data-template` e o `theme.css` do template), o login incluso.

| Situação                                                 | O que acontece                                                             |
| -------------------------------------------------------- | -------------------------------------------------------------------------- |
| Quem só tem Configurações (sem MASTER) tenta trocar      | 403 `TEMPLATE_SETTINGS_MASTER_ONLY`; salvar outro cartão não esbarra nisso |
| Dentro de um ambiente                                    | o cartão não aparece; a API recusa com `TEMPLATE_INSTALLATION_ONLY`        |
| A pasta do template ativo sumiu do disco                 | vale o `default` até alguém escolher outro                                 |
| Ajuste que o template não permite, ou cor/raio inválidos | 422 no campo                                                               |

---

## Estados comuns a todas as telas

| Estado                | Componente     | Texto                                                     |
| --------------------- | -------------- | --------------------------------------------------------- |
| Carregando rota       | `RoutePending` | spinner e "Carregando..." (`defaultPendingMs: 0`)         |
| Erro de carga         | `RouteError`   | "Algo deu errado" e "Tentar Novamente" (refaz os loaders) |
| Não encontrado        | `NotFoundPage` | "Página não encontrada" e "Voltar ao início"              |
| Sem permissão na tela | `AccessDenied` | "Acesso negado" e "Voltar"                                |
| Lista vazia           | `TableEmpty`   | ícone, título, descrição e ação                           |

## Checklist de todo fluxo

- [ ] Entrada clara (de onde o usuário chega).
- [ ] Toda ação tem retorno: carregando, sucesso, erro.
- [ ] Dá para voltar ao passo anterior.
- [ ] Estados vazio e de erro desenhados.
- [ ] Sucesso visível (mensagem ou mudança na tela).
- [ ] Funciona no celular.

## Fontes

- Roteiro de passos e textos de tela: "Roteiro de passos do e2e" (2026-09-25), seção 2, neste arquivo.
- Inventário de rotas e guardas: mapa de cobertura em `TEST-PLAN.md` §9 (2026-09-25), seção 1.
- Os dois descrevem a branch `refactor/auditoria-solid`. Onde divergem do código atual, vale o
  código: `/workspaces` hoje usa `requireAreaCapability` e manda para `/tables`, e a exceção
  pública não casa mais `/tables/new` e as outras telas de criação.

## Roteiro de passos do e2e (Playwright)

Esta parte se sustenta sozinha. Ela e o roteiro para uma sessao de agente de IA,
separada desta, cujo produto e uma **suite de testes E2E automatizada com Playwright**
(`frontend-test/`) que exercita **toda rota, todo formulario, todo dialog, alert dialog e sheet,
e todo campo** do app, fluxo a fluxo, contra o app de pe — e o relatorio da primeira execucao
dela, com todo erro encontrado. Uma trava de cobertura (0.12) le o codigo do frontend,
monta o inventario do que existe na tela e **falha** listando o que a suite deixou sem
teste. Os fluxos da secao 2 dizem o que o usuario faz e o que tem de acontecer; o inventario
das 54 rotas sobrou como checklist no Apendice A.

Todo texto de tela, `data-testid`, rota e endpoint citado aqui foi lido do codigo em
2026-09-25 (branch `refactor/auditoria-solid`). Quando o texto da tela nao bater com o
daqui, **um dos dois mudou**: registre como achado de severidade `info` ("roteiro
desatualizado") e siga com o texto real — nao invente seletor.

Sumario:

- 0. Como executar esta sessao
- 1. Atores e dados
- 2. Fluxos E2E (por area, ids estaveis)
- 3. Casos transversais
- Apendice A — inventario de telas (checklist de cobertura)
- Apendice B — modelo do relatorio
- Apendice C — esqueleto de um spec completo

---

### 0. Como executar esta sessao

#### 0.1. O trabalho

1. **Objetivo**: uma suite Playwright em `frontend-test/tests/` que cubra **todos** os fluxos da
   secao 2, os casos da secao 3 e **todo elemento do inventario** (0.12): cada rota
   visitada; cada formulario enviado vazio (a mensagem de validacao aparece embaixo do
   campo), com valor invalido e com valor valido (persistiu: recarregue e confira); cada
   dialog, alert dialog e sheet aberto, confirmado e cancelado (Cancelar, Esc, clique fora
   — o alert dialog so fecha pelos botoes); cada campo preenchido. Mais o relatorio
   `relatorios/AAAA-MM-DD-teste-frontend.md` (Apendice B) com **todo** erro encontrado.
2. **Tudo o que o frontend faz, de fato: o `MAPA-TESTES-FRONTEND.md`.** Ele lista, com id
   estavel `F-<AREA>-<NNN>`, cada rota, formulario (campo a campo, com regra e mensagem),
   dialog, alert dialog, sheet, botao/acao, lista (colunas, filtros, ordenacao, lote),
   visualizacao, widget, socket e comportamento transversal. Todo `F-id` precisa ser citado
   por pelo menos um teste — no titulo (`test('ROW-07 F-ROW-022 ...')`) ou num comentario
   `// cobre: F-ROW-022` — e a trava (0.12) confere os ids, alem do inventario lido do codigo.
3. **Criterio de "terminei"**: a trava `tests/zz-coverage.spec.ts` (0.12) verde **por
   cobertura**. Os outros testes podem e devem falhar onde o app tem bug; a trava so pode
   falhar se faltar teste, e a sessao nao acaba enquanto faltar.
4. **Teste falhando e achado, nao problema a esconder.** Nada de `test.skip`, `test.fixme`
   ou asserção afrouxada para ficar verde. Excecao so para recurso externo ausente (S3,
   LLM, API de transcricao, catalogo remoto, e-mail): `test.skip(!process.env.X, 'sem X')`,
   listado no relatorio. Prefira `expect.soft` nas verificacoes que nao impedem os passos
   seguintes, para um teste relatar varios problemas.
5. **Nao corrija codigo de produto.** Nada em `frontend/src`, `frontend/src/extensions`,
   `backend/`. Se o spec so passa mudando o produto, e achado. Voce so escreve em `frontend-test/` e
   no relatorio em `relatorios/`.
6. **Commite a suite, nao o relatorio.** Commits atomicos em pt-BR, Conventional Commits
   (`test(frontend-test): fluxos de tabela`), autor do repositorio, **sem** rodape
   `Co-Authored-By` nem "Generated with". Nunca faca push.
7. **Leia o codigo antes de escrever o spec.** Cada fluxo aqui cita o arquivo da tela;
   abra-o para confirmar rotulo, `data-testid` e endpoint. A "causa provavel" do achado
   (arquivo:linha) sai dessa leitura.
8. Maquina com **6 GB de RAM**: o stack Docker + um Chromium headless ja pesa. Nada de
   `pnpm build` do frontend, de subir o frontend fora do Docker, de rodar a suite do
   backend em paralelo, nem de mais de 1 worker.

#### 0.2. Subir o stack

```bash
# na raiz do repositorio
cp -n .env.example .env        # se ainda nao existe; ./setup.sh gera as chaves
./setup.sh                     # so na primeira vez (gera JWT/COOKIE_SECRET)
docker compose up -d           # mongo, redis, api (:3000), app (:5173)
docker compose ps              # api e app "healthy" (a api roda migrations antes: ate 3 min)
curl -fsS http://localhost:3000/health-check
curl -fsS http://localhost:3000/setup/status   # diz se o wizard ja foi concluido
```

- Portas reais (de `docker-compose.yml`): app `${APP_CLIENT_PORT}` -> 5173, api
  `${APP_SERVER_PORT}` -> 3000, mongo `127.0.0.1:27017`, redis `127.0.0.1:6379`,
  postgres `127.0.0.1:5432` (so com o profile). Containers: `low-code-js-api`,
  `low-code-js-app`, `lowcodejs-mongo`, `lowcodejs-redis`, `lowcodejs-postgres`.
- O container `app` roda o **dev server** (Vite + Nitro) com o codigo montado: a primeira
  visita a cada rota compila sob demanda e pode levar varios segundos. Faca um
  "aquecimento" (visitar as rotas principais uma vez) no `global-setup` e use
  `navigationTimeout` folgado. Lentidao da primeira compilacao **nao** e achado.
- **Instalacao nova vai para o Setup Wizard** (`/setup`). O wizard pede o "Segredo de
  instalacao": e o `SETUP_BOOTSTRAP_SECRET` do `.env`; sem ele, a API sorteia um por boot e
  imprime no log:

  ```bash
  docker logs low-code-js-api 2>&1 | grep -o 'Segredo de bootstrap desta execucao: [0-9a-f]*' | tail -1 | awk '{print $NF}'
  ```

  Recomendado: fixe `SETUP_BOOTSTRAP_SECRET=e2e-setup-secret-123` no `.env` antes de subir.

- **Rodar o SETUP de novo exige base zerada** (`docker compose down -v` apaga mongo, redis e
  postgres). Isso e exclusao de dado: **pergunte ao usuario antes**. Se ele nao autorizar e
  `/setup/status` disser que o wizard ja foi concluido, marque os fluxos `SETUP-*` como
  "nao executados — instalacao ja configurada" no relatorio e use a conta MASTER que o
  usuario informar (variaveis `E2E_MASTER_EMAIL`/`E2E_MASTER_PASSWORD`).
- **Variante Postgres** (tabelas de dados no Postgres): antes do Setup, com base zerada,
  ponha `DATA_POSTGRES_URL=postgres://lowcodejs:lowcodejs@postgres:5432/lowcodejs_data` no
  `.env` e suba com `docker compose --profile data-postgres up -d`. So assim a etapa
  "Banco de dados" do wizard oferece Postgres. A escolha e gravada uma vez (`DATA_DRIVER`) e
  e **imutavel**. Rodada completa nos dois bancos = duas instalacoes: rode a suite inteira
  no Mongo, gere o relatorio, zere (com autorizacao), rode no Postgres e acrescente uma
  coluna "Mongo/Postgres" na tabela de achados.
- Perfil `ai` (`docker compose --profile ai up -d`) sobe o MCP; o chat so funciona com
  "Assistente IA" ligado em `/settings` e uma chave valida. Sem chave, os fluxos `CHAT-*`
  testam so o estado "indisponivel".

##### Utilidades de ambiente (use nos helpers, nunca no produto)

```bash
# Limpar o limitador de taxa (sign-in: 5 falhas/min por IP+e-mail, bloqueio de 20 min;
# sign-up, request-code, validate-code e magic-link tambem tem cota). Rode antes da suite
# e antes de cada fluxo que erra senha de proposito.
docker exec lowcodejs-redis sh -c "redis-cli --scan --pattern 'ratelimit:*' | xargs -r redis-cli del"

# Codigo de recuperacao de senha (o e-mail pode nao sair em dev; o codigo fica em texto
# na collection `validation-tokens` do banco de sistema). Ajuste usuario/senha/base ao .env.
docker exec lowcodejs-mongo mongosh -u lowcodejs -p lowcodejs --authenticationDatabase admin lowcodejs --quiet \
  --eval 'db.getCollection("validation-tokens").find({status:"REQUESTED"}).sort({_id:-1}).limit(1).next().code'
```

Chame esses comandos pelo `child_process.execSync` dentro de `frontend-test/support/env.ts`.

#### 0.3. O projeto `frontend-test/`

Projeto de testes **proprio, na raiz do repositorio**, fora do `frontend/` (nao mistura
dependencia com o app, nao entra no build, nao pega o `tsconfig` do frontend) e separado da suite
da API (Vitest por acao no `backend/`). **Ele ja existe**, com a
configuracao, o coletor de erros, o gravador de cobertura, o inventario e a trava prontos
(typecheck limpo; `pnpm exec playwright test --list` carrega):

```bash
cd frontend-test
pnpm install
pnpm exec playwright install chromium        # so o chromium; nada de firefox/webkit
pnpm typecheck
pnpm coverage                                # a trava sozinha: hoje falha listando TUDO o que falta testar
```

Estrutura (o que ja existe esta marcado; o resto a sessao escreve):

```
frontend-test/
├── package.json                  # existe: scripts test, test:desktop, test:mobile, coverage, typecheck
├── playwright.config.ts          # existe: setup-wizard, actors, desktop, mobile
├── tsconfig.json                 # existe
├── global-setup.ts               # existe: limpa rate-limit, zera results/*.jsonl, aquece rotas
├── support/
│   ├── env.ts                    # URLs, credenciais, execSync (redis/mongo/docker logs)
│   ├── fixtures.ts               # existe: test/expect estendidos: coletor de erros + gravador de cobertura + axe
│   ├── actors.ts                 # existe: atores, storageState por ator
│   ├── api.ts                    # existe: semeadura pela API (seedActors a escrever, secao 1)
│   ├── base-ui.ts                # helpers de Select/Combobox/Dialog/AlertDialog do Base UI
│   ├── inventory.ts              # existe: inventario do frontend (0.12)
│   └── summarize-errors.ts       # le errors.jsonl e gera o resumo para o relatorio
├── fixtures-files/               # csv, xlsx, png, pdf, zip de teste (gerados pelo proprio spec)
├── tests/
│   ├── 00-setup/setup.spec.ts    # SETUP-* (so em base zerada)
│   ├── auth.setup.ts             # existe: semeia os atores e faz login -> .auth/<ator>.json
│   ├── auth/*.spec.ts            # AUTH-*
│   ├── workspaces/*.spec.ts      # WS-*
│   ├── admin/*.spec.ts           # USR-*, GRP-*, MENU-*, PROF-*, SET-*, NOTIF-*, LOG-*, ERRLOG-*, DASH-*
│   ├── tables/*.spec.ts          # TBL-*, FLD-*
│   ├── rows/*.spec.ts            # ROW-*
│   ├── views/*.spec.ts           # VIEW-*
│   ├── editor/*.spec.ts          # RTE-*
│   ├── extensions/*.spec.ts      # EXT-*, TOOL-*, MOD-*, PLG-*
│   ├── misc/*.spec.ts            # CHAT-*, SEO-*, ERR-*, THEME-*
│   ├── cross/*.spec.ts           # X-* (secao 3)
│   ├── mobile/*.spec.ts          # MOB-* (viewport 375x812)
│   └── zz-coverage.spec.ts       # existe: a trava de cobertura (0.12), roda por ultimo
└── results/                      # errors.jsonl, a11y.jsonl, network.jsonl, ui-coverage.jsonl, report.json, html/
```

**Nome de teste = id do fluxo.** `test('ROW-07 upload de arquivo com progresso', ...)`.
O coletor tira o id do titulo (regex `^[A-Z]+(?:-[A-Z]+)*-\d+[a-z]?`) — e ele que liga
erro, fluxo e relatorio.

#### 0.4. `playwright.config.ts` (ja existe; documentado aqui)

```ts
import { defineConfig, devices } from "@playwright/test";

/**
 * E2E no navegador contra o app de pe. Roteiro: ../TESTE-FRONTEND.md.
 * Checklist: ../MAPA-TESTES-FRONTEND.md.
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:5173";

export default defineConfig({
  outputDir: "./results/artifacts",
  // 6 GB de RAM: um navegador, um teste por vez, na ordem do arquivo.
  fullyParallel: false,
  workers: 1,
  // Uma segunda chance. Teste que passa so no retry entra no relatorio como FLAKY.
  retries: 1,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  forbidOnly: true,
  globalSetup: "./global-setup.ts",
  reporter: [
    ["list"],
    ["json", { outputFile: process.env.E2E_REPORT ?? "results/report.json" }],
    ["html", { outputFolder: "results/html", open: "never" }],
  ],
  use: {
    baseURL,
    headless: true,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 15_000,
    navigationTimeout: 45_000, // o dev server compila a rota na primeira visita
    // O app usa `data-testid` (com hifen), nao o `data-testid` padrao.
    testIdAttribute: "data-testid",
  },
  projects: [
    // SETUP-* so roda quando E2E_RUN_SETUP=1 (base zerada, com autorizacao).
    {
      name: "setup-wizard",
      testDir: "./tests",
      testMatch: /00-setup\/.*\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "actors",
      testDir: "./tests",
      testMatch: /auth\.setup\.ts/,
      dependencies: process.env.E2E_RUN_SETUP ? ["setup-wizard"] : [],
    },
    {
      name: "desktop",
      testDir: "./tests",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
      },
      dependencies: ["actors"],
      testIgnore: [/00-setup\//, /auth\.setup\.ts/, /mobile\//],
    },
    {
      name: "mobile",
      testDir: "./tests",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true,
      },
      dependencies: ["actors"],
      testMatch: /mobile\/.*\.spec\.ts/,
    },
  ],
});
```

Com `testIdAttribute: 'data-testid'`, `page.getByTestId('sign-in-submit-btn')` funciona.

#### 0.5. `global-setup.ts`

```ts
import { execSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { chromium, type FullConfig } from "@playwright/test";

export default async function globalSetup(config: FullConfig): Promise<void> {
  mkdirSync("results", { recursive: true });
  for (const file of [
    "errors.jsonl",
    "a11y.jsonl",
    "network.jsonl",
    "ui-coverage.jsonl",
  ])
    rmSync(`results/${file}`, { force: true });
  mkdirSync(".auth", { recursive: true });

  // Cota do limitador de taxa zerada: senao AUTH-03 bloqueia o login dos outros atores.
  execSync(
    `docker exec lowcodejs-redis sh -c "redis-cli --scan --pattern 'ratelimit:*' | xargs -r redis-cli del"`,
    { stdio: "inherit" },
  );

  // Aquecimento do dev server: a primeira compilacao de cada rota nao pode
  // estourar o timeout do primeiro teste que a visita.
  const baseURL = config.projects[0]?.use.baseURL ?? "http://localhost:5173";
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const path of ["/", "/sign-up", "/forgot-password", "/setup"]) {
    await page.goto(`${baseURL}${path}`, { timeout: 180_000 }).catch(() => {});
  }
  await browser.close();
}
```

#### 0.6. Coletor de erros (fixture automatica) — `support/fixtures.ts`

Para **todo** teste, sem o spec pedir, a fixture escuta a pagina e grava em
`results/errors.jsonl` (uma linha JSON por evento):

| `kind`          | De onde vem                                                                  | O que grava                                                                                                                                          |
| --------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `console`       | `page.on('console')`, tipo `error` ou `warning`                              | texto, `location()` (url:linha). Aviso de hidratacao do React ("Hydration failed", "did not match", "server rendered HTML") vira `kind: 'hydration'` |
| `pageerror`     | `page.on('pageerror')`                                                       | `message` + `stack` da excecao nao tratada                                                                                                           |
| `requestfailed` | `page.on('requestfailed')`                                                   | metodo, url, `failure().errorText` (ignora `net::ERR_ABORTED` de navegacao cancelada e o que o spec mandou ignorar)                                  |
| `http`          | `page.on('response')`, status >= 400                                         | metodo, url, status, e do corpo JSON o `code`/`message` do envelope `{ message, status, code, errors? }`                                             |
| `toast-error`   | toast do Sonner com `data-type="error"`                                      | titulo e descricao do toast                                                                                                                          |
| `error-screen`  | tela de erro de rota / error boundary / 404 inesperado                       | texto visivel                                                                                                                                        |
| `dup-request`   | mesma requisicao GET identica disparada 2+ vezes em < 1 s na mesma navegacao | url, contagem                                                                                                                                        |

Os toasts somem em segundos e a navegacao recarrega o `window`, entao a deteccao de toast
e de tela de erro e feita por um `MutationObserver` injetado com `addInitScript`, que
reporta para o Node por `page.exposeFunction` (sobrevive a reload).

**Erro esperado nao e achado**: o fluxo negativo (senha errada, 422 de proposito, 403 de
URL sem permissao) declara o que espera com `errors.allow(...)`. O que casa entra no JSONL
com `expected: true` e fica fora do resumo.

```ts
import { appendFileSync, mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import {
  test as base,
  expect,
  type Page,
  type TestInfo,
} from "@playwright/test";

export type CollectedError = {
  flowId: string;
  test: string;
  retry: number;
  project: string;
  kind:
    | "console"
    | "hydration"
    | "pageerror"
    | "requestfailed"
    | "http"
    | "toast-error"
    | "error-screen"
    | "dup-request";
  url: string; // URL da pagina no momento
  detail: Record<string, unknown>;
  expected: boolean;
  at: string;
};

type AllowRule = {
  kind?: CollectedError["kind"];
  status?: number;
  url?: RegExp;
  code?: string;
  text?: RegExp;
};

type ErrorCollector = {
  /** Declara um erro esperado pelo fluxo (negativo). */
  allow(rule: AllowRule): void;
  /** Erros nao esperados ate agora (para `expect.soft(errors.unexpected()).toEqual([])`). */
  unexpected(): CollectedError[];
  all(): CollectedError[];
};

// Textos das telas de erro do app. CONFIRA em
// frontend/src/components/common/route-status/ antes de rodar (ver secao 0.9).
const ERROR_SCREEN_PATTERNS = [
  /Algo deu errado/i,
  /Houve um problema/i,
  /Acesso negado/i,
  /Página não encontrada/i,
];

const HYDRATION =
  /hydrat|did not match|server rendered HTML|Text content does not match/i;

function flowIdOf(title: string): string {
  return title.match(/^[A-Z]+(?:-[A-Z]+)*-\d+[a-z]?/)?.[0] ?? "SEM-ID";
}

const OBSERVER_SCRIPT = `
(() => {
  const seen = new WeakSet();
  const screenPatterns = ${JSON.stringify(ERROR_SCREEN_PATTERNS.map((r) => r.source))}
    .map((s) => new RegExp(s, 'i'));
  function scan() {
    document.querySelectorAll('[data-sonner-toast]').forEach((el) => {
      if (seen.has(el)) return;
      const type = el.getAttribute('data-type');
      if (!type) return;
      seen.add(el);
      window.__e2eReport?.({ kind: 'toast', type, text: el.textContent?.trim() ?? '', url: location.href });
    });
    const main = document.querySelector('main') ?? document.body;
    const text = main?.innerText ?? '';
    for (const re of screenPatterns) {
      if (re.test(text) && !window.__e2eScreenReported?.[re.source]) {
        window.__e2eScreenReported = { ...(window.__e2eScreenReported ?? {}), [re.source]: true };
        window.__e2eReport?.({ kind: 'screen', pattern: re.source, text: text.slice(0, 500), url: location.href });
      }
    }
  }
  const start = () => {
    new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-type'] });
    scan();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
`;

async function readEnvelope(
  res: import("@playwright/test").Response,
): Promise<Record<string, unknown>> {
  try {
    const ct = res.headers()["content-type"] ?? "";
    if (!ct.includes("application/json")) return {};
    const body = (await res.json()) as Record<string, unknown>;
    return { code: body.code, message: body.message, errors: body.errors };
  } catch {
    return {};
  }
}

export async function attachCollector(
  page: Page,
  testInfo: TestInfo,
): Promise<ErrorCollector> {
  const events: CollectedError[] = [];
  const allowed: AllowRule[] = [];
  const flowId = flowIdOf(testInfo.title);
  mkdirSync("results", { recursive: true });

  const matches = (e: CollectedError): boolean =>
    allowed.some(
      (r) =>
        (!r.kind || r.kind === e.kind) &&
        (r.status === undefined || r.status === e.detail.status) &&
        (!r.url || r.url.test(String(e.detail.url ?? e.url))) &&
        (!r.code || r.code === e.detail.code) &&
        (!r.text ||
          r.text.test(String(e.detail.text ?? e.detail.message ?? ""))),
    );

  const push = (
    kind: CollectedError["kind"],
    detail: Record<string, unknown>,
  ): void => {
    const e: CollectedError = {
      flowId,
      test: testInfo.titlePath.join(" > "),
      retry: testInfo.retry,
      project: testInfo.project.name,
      kind,
      url: page.url(),
      detail,
      expected: false,
      at: new Date().toISOString(),
    };
    e.expected = matches(e);
    events.push(e);
    appendFileSync("results/errors.jsonl", JSON.stringify(e) + "\n");
  };

  page.on("console", (msg) => {
    if (msg.type() !== "error" && msg.type() !== "warning") return;
    const text = msg.text();
    push(HYDRATION.test(text) ? "hydration" : "console", {
      type: msg.type(),
      text,
      location: msg.location(),
    });
  });

  page.on("pageerror", (err) =>
    push("pageerror", { message: err.message, stack: err.stack }),
  );

  page.on("requestfailed", (req) => {
    const errorText = req.failure()?.errorText ?? "";
    // Navegacao cancelada (troca de rota durante o fetch) nao e defeito.
    if (errorText.includes("ERR_ABORTED") && req.resourceType() === "document")
      return;
    push("requestfailed", {
      method: req.method(),
      url: req.url(),
      errorText,
      resourceType: req.resourceType(),
    });
  });

  // Requisicoes duplicadas: GET identico repetido em < 1 s.
  const recentGets = new Map<string, { at: number; count: number }>();
  page.on("request", (req) => {
    if (
      req.method() !== "GET" ||
      !["fetch", "xhr"].includes(req.resourceType())
    )
      return;
    const key = req.url();
    const now = Date.now();
    const prev = recentGets.get(key);
    if (prev && now - prev.at < 1000) {
      prev.count += 1;
      if (prev.count === 2)
        push("dup-request", { url: key, count: prev.count });
    } else {
      recentGets.set(key, { at: now, count: 1 });
    }
  });

  page.on("response", async (res) => {
    if (res.status() < 400) return;
    const req = res.request();
    push("http", {
      method: req.method(),
      url: res.url(),
      status: res.status(),
      ...(await readEnvelope(res)),
    });
  });

  await page.exposeFunction(
    "__e2eReport",
    (payload: Record<string, unknown>) => {
      if (payload.kind === "toast" && payload.type === "error") {
        push("toast-error", { text: payload.text, url: payload.url });
      }
      if (payload.kind === "screen") {
        push("error-screen", {
          pattern: payload.pattern,
          text: payload.text,
          url: payload.url,
        });
      }
    },
  );
  await page.addInitScript(OBSERVER_SCRIPT);

  // Gravador de cobertura (TESTE-FRONTEND.md 0.12): rota visitada, dialog/sheet aberto,
  // campo preenchido, formulario enviado -> results/ui-coverage.jsonl.
  const record = (kind: string, name: string): void => {
    appendFileSync(
      "results/ui-coverage.jsonl",
      JSON.stringify({ kind, name, flow: flowId }) + "\n",
    );
  };
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame())
      record("rota", new URL(frame.url()).pathname);
  });
  await page.exposeFunction("__e2eCoverage", record);
  await page.addInitScript(() => {
    const send = (kind: string, name: string | null | undefined): void => {
      const text = (name ?? "").replace(/\s+/g, " ").trim();
      // @ts-expect-error funcao exposta pelo Playwright
      if (text) window.__e2eCoverage(kind, text);
    };
    const SLOTS: Record<string, string> = {
      "dialog-title": "dialog",
      "sheet-title": "sheet",
      "alert-dialog-title": "alert-dialog",
    };
    new MutationObserver(() => {
      for (const [slot, kind] of Object.entries(SLOTS))
        document
          .querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`)
          .forEach((el) => {
            if (el.dataset.e2eSeen) return;
            el.dataset.e2eSeen = "1";
            send(kind, el.textContent);
          });
    }).observe(document, { childList: true, subtree: true });
    const labelOf = (el: Element): string | null => {
      const control = el as HTMLInputElement;
      const label =
        control.labels?.[0]?.textContent ??
        el
          .closest('[data-slot="field"]')
          ?.querySelector('[data-slot="field-label"], [data-slot="label"]')
          ?.textContent ??
        el.getAttribute("aria-label");
      return label ?? null;
    };
    for (const type of ["input", "change"])
      document.addEventListener(
        type,
        (e) => {
          if (e.target instanceof Element) send("campo", labelOf(e.target));
        },
        true,
      );
    document.addEventListener(
      "submit",
      (e) => {
        const form = e.target as HTMLFormElement;
        send("formulario", form.getAttribute("data-testid") ?? form.id);
      },
      true,
    );
  });

  return {
    allow: (rule) => {
      allowed.push(rule);
      for (const e of events) e.expected = e.expected || matches(e);
    },
    unexpected: () => events.filter((e) => !e.expected),
    all: () => events,
  };
}

// ---------- axe ----------
export async function scanA11y(
  page: Page,
  testInfo: TestInfo,
  screen: string,
): Promise<number> {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  for (const v of result.violations) {
    appendFileSync(
      "results/a11y.jsonl",
      JSON.stringify({
        flowId: flowIdOf(testInfo.title),
        screen,
        url: page.url(),
        id: v.id,
        impact: v.impact,
        help: v.help,
        helpUrl: v.helpUrl,
        nodes: v.nodes
          .slice(0, 5)
          .map((n) => ({ target: n.target, summary: n.failureSummary })),
      }) + "\n",
    );
  }
  // Nunca derruba o teste: vai para o relatorio.
  return result.violations.length;
}

// ---------- test estendido ----------
type Fixtures = {
  errors: ErrorCollector;
  a11y: (screen: string) => Promise<number>;
};

export const test = base.extend<Fixtures>({
  errors: [
    async ({ page }, use, testInfo) => {
      const collector = await attachCollector(page, testInfo);
      await use(collector);
      // Anexa os erros ao resultado do teste (aparece no HTML report e no JSON).
      await testInfo.attach("errors.json", {
        body: JSON.stringify(collector.all(), null, 2),
        contentType: "application/json",
      });
      // Politica: erro inesperado NAO derruba o teste aqui (o fluxo pode ter passado);
      // ele ja esta no errors.jsonl e vira achado no resumo. Para falhar o teste,
      // o spec usa expect.soft(errors.unexpected()).toEqual([]) no fim.
    },
    { auto: true },
  ],
  a11y: async ({ page }, use, testInfo) => {
    await use((screen) => scanA11y(page, testInfo, screen));
  },
});

export { expect };
```

`support/summarize-errors.ts` (rode com `pnpm exec tsx support/summarize-errors.ts` ou
`node --experimental-strip-types`): le `results/errors.jsonl`, descarta `expected: true`,
agrupa por (`kind`, `status`, `code`, url sem ids — troque ObjectIds por `:id` com
`/[0-9a-f]{24}/g`), conta ocorrencias e lista os `flowId` de cada grupo. Cada grupo vira
um candidato a achado; varios fluxos batendo no mesmo grupo sao **um** achado com varias
evidencias. Leia tambem `results/report.json`: teste com `status: 'passed'` e
`results.length > 1` (passou no retry) e **FLAKY**.

#### 0.7. Atores e sessao — `support/actors.ts` e `tests/auth.setup.ts`

- Login **pela tela uma vez por ator** e reuso do `storageState` (`.auth/<ator>.json`).
  O `storageState` guarda os cookies `httpOnly` da sessao (emitidos pela API em
  `localhost:3000`; cookie nao distingue porta, entao valem para o app em `:5173`) **e** o
  cookie `activeWorkspaceSlug` do ambiente ativo.
- Cada spec abre o contexto do ator com `test.use({ storageState: '.auth/master.json' })`
  ou, para dois atores no mesmo teste, `browser.newContext({ storageState })`.
- **Nao reuse** o `storageState` em fluxo que faz sign-out, troca de conta ou troca de
  ambiente: sign-out revoga a sessao no servidor e invalida o arquivo para os proximos.
  Nesses fluxos faca login novo dentro do teste.

```ts
import { test as setup, expect } from "@playwright/test";
import { ACTORS } from "../support/actors";
import { seedActors } from "../support/api";

setup("ATORES-00 semear contas de teste", async () => {
  await seedActors(); // cria (idempotente) os usuarios, grupo custom e membros de tabela
});

for (const actor of ACTORS) {
  setup(`ATORES-01 login ${actor.key}`, async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("sign-in-email-input").fill(actor.email);
    await page.getByTestId("sign-in-password-input").fill(actor.password);
    await page.getByTestId("sign-in-submit-btn").click();
    await expect(page).not.toHaveURL(/\/$|\/sign-in/, { timeout: 30_000 });
    await page.context().storageState({ path: `.auth/${actor.key}.json` });
  });
}
```

#### 0.8. Semeadura pela API — `support/api.ts`

Quando o fluxo sob teste **nao** e a criacao (ex.: testar o kanban precisa de uma tabela
com campos e registros), crie o dado pela API, nao pela tela. Regras:

- Use o `APIRequestContext` do Playwright com o `storageState` do ator (manda os cookies
  de sessao) e `baseURL = E2E_API_URL` (default `http://localhost:3000`).
- **Header `X-Workspace: <slug>`** em toda rota de dominio (tabelas, campos, registros,
  menus, grupos do ambiente, notificacoes...). O backend le o ambiente **desse header**;
  sem ele a request cai no plano da **instalacao**, que nao tem tabela nenhuma (sintoma:
  404 `TABLE_NOT_FOUND`, lista vazia). O app faz o mesmo: `request()`
  (`frontend/src/integrations/tanstack-query/http.ts`) le o cookie `activeWorkspaceSlug`
  (`frontend/src/lib/workspace-cookie.ts`, constantes `WORKSPACE_COOKIE` e
  `WORKSPACE_HEADER = 'X-Workspace'`) e monta o header; no SSR, le o mesmo cookie do
  `Cookie` de entrada. O cookie **nao** e `httpOnly` e e por navegador, nao por aba.
  Logo: **o slug da semeadura tem de ser o do cookie `activeWorkspaceSlug` do
  storageState do ator**, senao o dado nasce num ambiente e a tela olha outro.
- Escritas `multipart/form-data` exigem `Origin` em `CORS_ORIGINS`: mande
  `Origin: http://localhost:5173`.
- Corpo minimo das rotas (do `backend/openapi.json`): `POST /tables`
  `{name, style?}`; `POST /tables/{slug}/fields` `{name, type, ...config}` (tipos e config
  no validator `WorkspaceFieldCreateValidator` de `shared/src/validators/workspace/fields.validator.ts`); `POST /tables/{slug}/rows`
  `{...valores por slug de campo}`; `POST /users` `{name,email,password,group}`;
  `POST /user-group` `{name, permissions[], description}`; `POST /workspaces`
  `{name, slug}`; `POST /workspaces/{_id}/members` `{user, groups[]}`;
  `PUT /tables/{slug}` para estilo, `permissions`, `members` (`[{user, profile}]`).

```ts
import { readFileSync } from "node:fs";
import { request, type APIRequestContext } from "@playwright/test";

export const API_URL = process.env.E2E_API_URL ?? "http://localhost:3000";
export const APP_URL = process.env.E2E_BASE_URL ?? "http://localhost:5173";

export function workspaceFromState(statePath: string): string {
  const state = JSON.parse(readFileSync(statePath, "utf8")) as {
    cookies: Array<{ name: string; value: string }>;
  };
  const slug = state.cookies.find(
    (c) => c.name === "activeWorkspaceSlug",
  )?.value;
  if (!slug)
    throw new Error(`storageState ${statePath} sem activeWorkspaceSlug`);
  return decodeURIComponent(slug);
}

export async function apiAs(
  statePath: string,
  workspace?: string,
): Promise<APIRequestContext> {
  return request.newContext({
    baseURL: API_URL,
    storageState: statePath,
    extraHTTPHeaders: {
      Origin: APP_URL,
      ...(workspace ? { "X-Workspace": workspace } : {}),
    },
  });
}

/** Falha alto: semeadura quebrada nao pode virar "tela vazia" no teste. */
export async function ok<T>(
  res: import("@playwright/test").APIResponse,
): Promise<T> {
  if (!res.ok()) {
    throw new Error(`${res.url()} -> ${res.status()} ${await res.text()}`);
  }
  return (await res.json()) as T;
}

export async function createTable(
  api: APIRequestContext,
  name: string,
  style = "LIST",
) {
  return ok<{ _id: string; slug: string }>(
    await api.post("/tables", { data: { name, style } }),
  );
}

export async function createField(
  api: APIRequestContext,
  table: string,
  field: Record<string, unknown>,
) {
  return ok<{ _id: string; slug: string }>(
    await api.post(`/tables/${table}/fields`, { data: field }),
  );
}

export async function createRow(
  api: APIRequestContext,
  table: string,
  data: Record<string, unknown>,
) {
  return ok<{ _id: string }>(await api.post(`/tables/${table}/rows`, { data }));
}

/**
 * Cria (idempotente) as contas de teste, o grupo custom e as memberships:
 * login do MASTER por `POST /authentication/sign-in`, `GET /user-group` para achar os
 * grupos de sistema, `POST /users` para cada ator (409 USER_ALREADY_EXISTS e ok),
 * `POST /user-group` para o grupo custom, `POST /workspaces/{_id}/members` para cada ator
 * no ambiente padrao. Escreva conforme TESTE-FRONTEND.md secao 1 — ate la o setup falha
 * de proposito, para nenhum teste rodar com atores faltando.
 */
export async function seedActors(): Promise<void> {
  throw new Error(
    "seedActors ainda nao implementado: ver TESTE-FRONTEND.md secao 1",
  );
}
```

#### 0.9. Seletores

Ordem de preferencia:

1. `getByRole(role, { name })` com o texto PT-BR real (botoes, links, headings, dialogs:
   `getByRole('dialog', { name: 'Novo ambiente' })`, `getByRole('alertdialog', { name: ... })`).
2. `getByLabel('E-mail')` para campo de formulario (os forms usam `FieldLabel htmlFor`).
3. `getByTestId(...)` — o app usa **`data-testid`** (configurado como `testIdAttribute`).
   Ha ~700 no codigo; cada fluxo lista os uteis. Nao crie `data-testid` novo no produto.
4. CSS so em ultimo caso, e nunca classe Tailwind.

Especificidades do **Base UI** (`frontend/src/components/ui/`):

- **Select**: o gatilho e um `combobox`/botao; as opcoes so existem no DOM depois de
  aberto, num portal. Abra (`click`) e escolha com `getByRole('option', { name })`. O
  `Select` do app recebe `items` para desenhar o rotulo do valor selecionado: se o gatilho
  mostra o **valor cru** (`LIST`, um ObjectId) em vez do rotulo, e achado.
- **Combobox/Autocomplete** (seletores de usuario, tabela, grupo): digite no input, espere
  a lista, clique a opcao. Busca com debounce — espere a resposta (`waitForResponse`).
- **Dialog** e **uncontrolled com gatilho** (padrao do projeto): abre pelo botao que o
  dispara, fecha pelo "Cancelar", pelo `Esc` e pelo clique fora (no backdrop). Teste os
  tres em pelo menos um dialog de cada tela.
- **AlertDialog** (confirmacao destrutiva): **nao** fecha no `Esc` nem no clique fora, so
  pelos botoes. Esc/clique fora que fecha um AlertDialog e achado.
- **Sheet** (painel lateral) segue o Dialog.
- **Menu** de acoes (tres pontos de linha): `getByRole('menuitem', { name })`.
- Portais: dialogs, menus, popovers e toasts ficam fora do `main`; busque a partir de
  `page`, nao de um container.
- **Toast** (Sonner): `page.locator('[data-sonner-toast]')`; o tipo esta em `data-type`
  (`success` | `error` | `info` | `warning` | `loading`). Para verificar texto:
  `await expect(page.locator('[data-sonner-toast][data-type="success"]', { hasText: 'Login realizado com sucesso.' })).toBeVisible()`.

Armadilhas de seletor ja conhecidas (confira e, se persistirem, registre como achado
`baixa` de testabilidade/a11y):

- `data-testid="sign-up-link"` aparece **duas vezes** na tela de login
  (`frontend/src/routes/_authentication/-components/sign-in.tsx:217` no "Esqueceu senha?" e
  `:234` no "Clique aqui"). Use `getByRole('link', { name: 'Esqueceu senha?' })`.
- `profile-dropdown` (`components/common/layout/profile.tsx:213`) e `table-style-view`
  (`components/common/dynamic-table/table-selectors/table-style-view.tsx:97`) ficam num
  `Menu.Root` do Base UI, que nao renderiza elemento: use `profile-btn` e o botao
  "Exibição".
- `field-menu-type-select`, `field-menu-combobox`, `field-menu-position-select` estao
  duplicados no wrapper e no controle (`routes/_private/menus/-components/field-menu-*.tsx`):
  use `.locator('button, input').first()` dentro do wrapper ou `getByLabel`.
- Toolbar do editor rico: `rich-editor-bold-btn`/`rich-editor-italic-btn` **nao chegam ao
  DOM** e os botoes nao tem `aria-label` (so tooltip) — `rich-editor/toolbar-button.tsx:11-31`.
  Use atalho de teclado (Ctrl+B) ou a ordem dos botoes dentro de `rich-editor-toolbar`.
- No kanban, "Membros" e "Data de início" aparecem duas vezes no dialog do card
  (`kanban-row-dialog.tsx:1582`, `kanban-row-quick-actions.tsx:70`): escopo pelo container.
- A lista de registros esconde itens de menu indisponiveis com a classe CSS `hidden`
  (continuam no DOM): verifique com `toBeVisible()`, nunca com `toHaveCount`.
- Botoes vazios sem nome (gatilhos de `DialogTrigger`/`SheetTrigger` sem conteudo) em
  `import-csv-dialog.tsx:51` e `table-field-management-sheet.tsx:28`: nao conte botoes
  por role.
- Monaco (editor de codigo dos Metodos e do Importar Schema) carrega do CDN jsDelivr em
  tempo de execucao. Sem internet, o editor nao aparece: registre como achado de
  ambiente e marque os fluxos dependentes como bloqueados. Para digitar no Monaco:
  clique em `.monaco-editor`, `Ctrl+A`, `keyboard.type(...)` (ou `insertText`).

Comportamentos do app que afetam espera/tempo:

- **5xx e falha de rede sao repetidos 3 vezes pelo React Query no navegador** antes da tela
  de erro (`integrations/tanstack-query/query-context.ts:27-35`): ao forcar erro, espere
  ate ~10 s pela tela "Algo deu errado".
- **Trocar de ambiente, trocar de conta e refresh recusado fazem recarga completa**
  (`window.location.assign`). Use `page.waitForURL` + `waitForLoadState('load')`, nao
  espere so a navegacao do router.
- Timeout de requisicao do app: 15 s (5 min nas longas). Resposta que passa disso vira
  toast "O servidor demorou demais para responder. Tente novamente." — isso e achado.
- Auto-save do registro: salva no **blur** (debounce 300 ms, fallback de 30 s). Depois de
  digitar, tire o foco (`Tab`) e espere o indicador "Salvo agora mesmo".
- Editor rico: `onChange` com debounce de 300 ms. Espere 400 ms antes de clicar num botao
  de envio que le o conteudo (kanban "Enviar comentário").
- Senha forte exigida pelo validador do frontend (`lib/validator.ts:111-113` +
  `PASSWORD_REGEX` em `lib/constant.ts:595`): minimo 6, com maiuscula, minuscula, numero e
  especial. Toda senha semeada: `Senha@Forte123` ou parecida.

#### 0.10. Relatorio

Arquivo: `relatorios/AAAA-MM-DD-teste-frontend.md` (data do dia da execucao). Modelo
completo no **Apendice B**. Regras:

- **Um achado por defeito**, nao por ocorrencia: varios fluxos que batem no mesmo 404 de
  `/menus/exports/csv` sao um achado com a lista de fluxos.
- **Id do achado**: `FE-001`, `FE-002`... em ordem de severidade.
- Cada achado traz: fluxo/passo (id do fluxo + numero do passo), URL da tela, ator,
  esperado, obtido, evidencia (caminho do screenshot/trace em `frontend-test/results/artifacts/...`,
  trecho de console/rede do `errors.jsonl`), severidade, causa provavel (arquivo:linha lida
  no codigo — escreva "nao localizada" se nao achou; nunca chute), flaky (sim/nao) e,
  quando rodou nos dois bancos, em qual apareceu.
- **Severidade**:
  - `critica` — perda/corrupcao de dado, vazamento entre ambientes/usuarios, acesso sem
    permissao, fluxo principal impossivel (login, criar registro), tela branca.
  - `alta` — fluxo importante quebra ou da resultado errado; erro 5xx; excecao nao tratada
    que interrompe a acao; dado nao persiste.
  - `media` — funciona com contorno (precisa F5, mensagem errada, lista nao atualiza,
    toast de erro sem motivo, requisicao duplicada, aviso de hidratacao).
  - `baixa` — texto errado/ingles, a11y sem bloqueio, layout, testabilidade.
  - `info` — roteiro desatualizado, observacao, ambiente.
- **FLAKY**: teste que falhou e passou no retry. Vai para uma secao propria com o erro da
  primeira tentativa; nao conta como "passou".
- **Cobertura**: a tabela de rotas do Apendice A copiada com o status de cada uma
  (coberta/falhou/bloqueada/nao coberta) e a tabela de fluxos com passou/falhou/flaky/
  bloqueado/nao executado.
- **Bloqueado** (dependencia externa: sem chave OpenAI, sem S3, sem internet para o
  Monaco/CDN, sem SMTP): diga o que faltou; nao e achado do produto.

#### 0.11. Ordem de execucao sugerida

1. Stack de pe, `global-setup` verde, `curl /setup/status`.
2. `SETUP-*` (so em base zerada e autorizada) — cria o MASTER.
3. `auth.setup.ts` — semeia atores e grava os `storageState`.
4. `AUTH-*` → `WS-*` → admin (`USR`, `GRP`, `MENU`, `PROF`, `SET`, `NOTIF`, `LOG`,
   `ERRLOG`, `DASH`) → `TBL-*` → `FLD-*` → `ROW-*` → `VIEW-*` → `RTE-*` → extensoes →
   misc → `X-*` (transversais) → `MOB-*`.
5. `summarize-errors.ts` → relatorio.

Rode por pasta (`pnpm exec playwright test tests/auth`) para o uso de memoria nao crescer;
entre pastas, `docker stats --no-stream` para ver se a API nao esta no limite. Se a API
cair (OOM), registre como achado de ambiente, suba de novo e continue da pasta seguinte.

#### 0.12. Cobertura total: rotas, formularios, dialogs, sheets e campos

A suite nao escolhe o que testar: o **inventario** sai do codigo do frontend, o
**gravador** registra o que cada teste visitou, abriu, preencheu e enviou, e a **trava**
compara os dois. Tres arquivos.

**Regra por elemento** (o que cada teste precisa fazer para contar como coberto, e o que
verificar enquanto faz):

| Elemento     | Como aparece no DOM                                                            | O teste precisa                                                                                                                                     |
| ------------ | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rota         | URL visitada                                                                   | abrir pelo menu (nao so pela URL), com o ator que tem acesso e com um que nao tem (menu some, URL leva ao bloqueio)                                 |
| Formulario   | `<form>` com `data-testid` terminado em `-form`                                | enviar vazio (mensagem PT-BR embaixo de cada obrigatorio), com valor invalido (422 do servidor volta para o campo) e valido (recarregue: persistiu) |
| Dialog       | `[data-slot="dialog-title"]`                                                   | abrir, confirmar, e fechar por Cancelar, Esc e clique fora                                                                                          |
| Alert dialog | `[data-slot="alert-dialog-title"]` (`ConfirmDialog`)                           | abrir, cancelar, confirmar; conferir que Esc e clique fora **nao** fecham                                                                           |
| Sheet        | `[data-slot="sheet-title"]`                                                    | abrir, usar, fechar por Cancelar/Esc/X                                                                                                              |
| Campo        | `[data-slot="field-label"]`, `[data-slot="label"]` ou `aria-label` do controle | preencher (ou marcar/selecionar), e ver o valor persistido ou a validacao                                                                           |

**`support/inventory.ts`** — le o frontend e monta o que existe:

```ts
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const FRONT = join(import.meta.dirname, "..", "..", "frontend");
const ROUTES = join(FRONT, "src", "routes");

export type Item = {
  kind: string;
  name: string;
  pattern: RegExp;
  file: string;
  dynamic: boolean;
};

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules") continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name))
      out.push(full);
  }
  return out;
}

const escape = (t: string): string => t.replace(/[.*+?^$()|[\]\\]/g, "\\$&");

/** Texto de JSX em padrao: `{expr}` vira coringa, tags internas somem. */
function jsxTextToPattern(inner: string): {
  name: string;
  pattern: RegExp;
  dynamic: boolean;
} {
  const parts = inner.replace(/<[^>]+>/g, " ").split(/\{[^}]*\}/);
  const name = inner
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const literal = parts
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const dynamic = literal.length === 0;
  const pattern = new RegExp(
    "^\\s*" +
      parts.map((p) => escape(p.replace(/\s+/g, " ").trim())).join(".*") +
      "\\s*$",
    "i",
  );
  return { name, pattern, dynamic };
}

// Rotas: mesma convencao do roteador (pasta com `_` e layout sem segmento,
// `index` e a pasta, `$param` e um segmento, `$` sozinho e o resto do caminho).
function routes(): Item[] {
  const items: Item[] = [];
  for (const file of walk(ROUTES)) {
    const name = file.split(sep).pop() ?? "";
    if (
      /\.lazy\.tsx?$|^-|^layout\.tsx?$|^__root/.test(name) ||
      file.includes(`${sep}-`)
    )
      continue;
    const parts = relative(ROUTES, file).split(sep);
    const leaf = (parts.pop() ?? "").replace(/\.tsx?$/, "");
    const segs = parts.filter((p) => !p.startsWith("_"));
    if (leaf !== "index") segs.push(leaf);
    const path = "/" + segs.join("/").replace(/\[\.\]/g, ".");
    const regex =
      "^" +
      path
        .split("/")
        .map((s) =>
          s === "$" ? ".*" : s.startsWith("$") ? "[^/]+" : escape(s),
        )
        .join("/") +
      "/?$";
    items.push({
      kind: "rota",
      name: path,
      pattern: new RegExp(regex),
      file: relative(FRONT, file),
      dynamic: false,
    });
  }
  return items;
}

const TAGS: Record<string, string> = {
  DialogTitle: "dialog",
  SheetTitle: "sheet",
  ConfirmDialogTitle: "alert-dialog",
  AlertDialogTitle: "alert-dialog",
  FieldLabel: "campo",
  Label: "campo",
};

function fromSource(): Item[] {
  const items: Item[] = [];
  const files = [
    ...walk(join(FRONT, "src")),
    ...walk(join(FRONT, "extensions")),
  ].filter((f) => !f.includes(`${sep}components${sep}ui${sep}`));
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(
      /<(DialogTitle|SheetTitle|ConfirmDialogTitle|AlertDialogTitle|FieldLabel|Label)\b[^>]*>([\s\S]*?)<\/\1>/g,
    )) {
      const t = jsxTextToPattern(m[2] ?? "");
      if (!t.name) continue;
      items.push({
        kind: TAGS[m[1] ?? ""] ?? "campo",
        ...t,
        file: relative(FRONT, file),
      });
    }
    // O id de formulario do app termina em `-form` e nem sempre esta no `<form>`:
    // as telas de FormShell o passam ao casco (`data-testid="create-user-form"`).
    const formIds = [...src.matchAll(/data-testid="([a-z0-9-]+-form)"/g)].map(
      (m) => m[1] ?? "",
    );
    for (const id of formIds)
      items.push({
        kind: "formulario",
        name: id,
        pattern: new RegExp(`^${escape(id)}$`),
        file: relative(FRONT, file),
        dynamic: false,
      });
    // Formulario sem id: entra pelo arquivo, e so conta como coberto por titulo de teste.
    if (/\buseForm\s*[<(]/.test(src) && formIds.length === 0)
      items.push({
        kind: "formulario-sem-id",
        name: relative(FRONT, file),
        pattern: /$^/,
        file: relative(FRONT, file),
        dynamic: true,
      });
  }
  return items;
}

export function inventory(): Item[] {
  const seen = new Set<string>();
  return [...routes(), ...fromSource()].filter((i) => {
    const key = `${i.kind}|${i.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
```

Formulario **sem** `data-testid="...-form"` nao da para reconhecer no DOM: o inventario o
lista como `formulario-sem-id`, pelo arquivo. Cubra-o citando o arquivo no titulo do teste
(`test('WS-02 form routes/_private/workspaces/-components/create-dialog.tsx ...')`); a trava
confere esses pelo texto dos specs.

**Gravador** — ja integrado ao coletor de `support/fixtures.ts` (0.6), no fim de
`attachCollector`: registra em `results/ui-coverage.jsonl` a rota de cada navegacao, o
titulo de cada dialog/sheet/alert dialog que aparece (pelos `data-slot`), o rotulo de cada
campo que recebe `input`/`change` e o `data-testid` de cada formulario enviado. Todo teste
que usa o `test` de `support/fixtures.ts` alimenta a trava sem fazer nada a mais.

**`tests/zz-coverage.spec.ts`** — a trava, roda por ultimo no projeto `desktop`:

```ts
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { inventory, type Item } from "../support/inventory";

type Seen = { kind: string; name: string; flow: string };
const COVERAGE = "results/ui-coverage.jsonl";
const seen: Seen[] = (
  existsSync(COVERAGE) ? readFileSync(COVERAGE, "utf8") : ""
)
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l));

// Unica forma aceita de deixar algo de fora: aqui, com o motivo, e listado no relatorio.
const EXCECOES: Record<string, string> = {
  // 'sheet|Configurar integracao S3': 'sem bucket S3 no ambiente',
};

function uncovered(kind: string): string[] {
  const all = inventory().filter((i: Item) => i.kind === kind && !i.dynamic);
  const got = seen.filter(
    (s) => s.kind === kind || (kind === "alert-dialog" && s.kind === "dialog"),
  );
  return all
    .filter((i) => !EXCECOES[`${i.kind}|${i.name}`])
    .filter((i) => !got.some((s) => i.pattern.test(s.name)))
    .map((i) => `${i.name}  (${i.file})`);
}

for (const kind of [
  "rota",
  "formulario",
  "dialog",
  "alert-dialog",
  "sheet",
  "campo",
]) {
  test(`cobertura: todo(a) ${kind} do inventario foi exercitado`, () => {
    const faltando = uncovered(kind);
    expect.soft(faltando, faltando.join("\n")).toEqual([]);
  });
}

test("cobertura: todo formulario sem id foi citado num teste", () => {
  const walk = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
    );
  const specs = walk(import.meta.dirname)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");
  const semTeste = inventory()
    .filter((i) => i.kind === "formulario-sem-id")
    .map((i) => i.name)
    .filter((file) => !specs.includes(file.replace(/^src\//, "")));
  expect.soft(semTeste, semTeste.join("\n")).toEqual([]);
});

test("cobertura: todo item do MAPA-TESTES-FRONTEND.md e citado por um teste", () => {
  const mapa = readFileSync(
    join(import.meta.dirname, "..", "..", "MAPA-TESTES-FRONTEND.md"),
    "utf8",
  );
  const ids = [
    ...new Set(
      [...mapa.matchAll(/\bF-[A-Z]+(?:-[A-Z]+)*-\d{3}\b/g)].map((m) => m[0]),
    ),
  ];
  const walk = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
    );
  const specs = walk(import.meta.dirname)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");
  const semTeste = ids.filter((id) => !specs.includes(id));
  expect
    .soft(
      semTeste,
      `${semTeste.length} itens do mapa sem teste:\n${semTeste.join("\n")}`,
    )
    .toEqual([]);
});

test("cobertura: todo fluxo do roteiro tem teste", () => {
  const roteiro = readFileSync(
    join(import.meta.dirname, "..", "..", "TESTE-FRONTEND.md"),
    "utf8",
  );
  const ids = [
    ...roteiro.matchAll(/^#### ([A-Z]+(?:-[A-Z]+)*-\d+[a-z]?)/gm),
  ].map((m) => m[1]);
  const walk = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
    );
  const specs = walk(import.meta.dirname)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");
  expect(
    ids.filter((id) => !specs.includes(`'${id} `)),
    "fluxo sem teste com o id no titulo",
  ).toEqual([]);
});
```

Titulo **dinamico** (so expressao, como `{extension.name}`) nao entra na trava por texto: a
trava imprime a lista deles (`inventory().filter(i => i.dynamic)`) e o relatorio a inclui,
com o fluxo que abriu cada um. Rode a trava sozinha para ver o que falta a qualquer momento:

```bash
cd frontend-test && pnpm coverage
```

---

### 1. Atores e dados

#### 1.1. Atores

Todos com a senha `Senha@Forte123` (passa no `PASSWORD_REGEX`), exceto o MASTER, que
nasce no `SETUP-02`. Grupos de sistema tem slug em maiusculas (`MASTER`, `ADMINISTRATOR`,
`MANAGER`, `REGISTERED`) na collection `user-groups`; pela API, `GET /user-group` devolve
os `_id`.

| Chave (`.auth/<chave>.json`) | E-mail                                      | Grupo / papel                                                                                     | Para que serve                                                                                               |
| ---------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `master`                     | `master@e2e.local` (senha `Master@E2e2026`) | MASTER                                                                                            | tudo; unico que ve "Administração da instância", "Gerenciar ambientes", "Excluir permanentemente" nas listas |
| `admin`                      | `admin@e2e.local`                           | ADMINISTRATOR                                                                                     | ve "Histórico" (logs/erros, `privileged`); capacidades do grupo de sistema                                   |
| `manager`                    | `manager@e2e.local`                         | MANAGER                                                                                           | capacidades intermediarias; confira no `GET /user-group` o que o grupo tem                                   |
| `registered`                 | `registered@e2e.local`                      | REGISTERED                                                                                        | usuario comum: prova menu escondido e URL direta redirecionada                                               |
| `custom`                     | `custom@e2e.local`                          | REGISTERED + grupo custom **"E2E Operadores"** (`MANAGE_MENU`, `USE_CLONE_TABLE`, `CREATE_TABLE`) | prova capacidade por grupo custom e `encompasses`                                                            |
| `t-owner`                    | `t-owner@e2e.local`                         | REGISTERED, **dono** da tabela `e2e-membros`                                                      | perfis de tabela                                                                                             |
| `t-admin`                    | `t-admin@e2e.local`                         | REGISTERED, membro `Administrador` de `e2e-membros`                                               |                                                                                                              |
| `t-editor`                   | `t-editor@e2e.local`                        | REGISTERED, membro `Editor`                                                                       |                                                                                                              |
| `t-contrib`                  | `t-contrib@e2e.local`                       | REGISTERED, membro `Colaborador`                                                                  |                                                                                                              |
| `t-viewer`                   | `t-viewer@e2e.local`                        | REGISTERED, membro `Visualizador`                                                                 |                                                                                                              |
| `outsider`                   | `outsider@e2e.local`                        | REGISTERED, membro **so** do segundo ambiente `e2e-outro`                                         | isolamento entre ambientes                                                                                   |
| `anon`                       | —                                           | sem sessao (contexto novo, sem `storageState`)                                                    | tabela publica / privada, telas publicas                                                                     |

Notas:

- Todo ator (exceto `outsider`) precisa ser **membro do ambiente padrao** com o grupo
  certo: `POST /workspaces/{_id}/members {user, groups:[<id do grupo>]}` (o `_id` do ambiente
  vem de `GET /workspaces`). Sem isso o login cai em "Administração da instância" ou numa
  lista de ambientes vazia — e o teste mede a coisa errada.
- Perfis de tabela (`TABLE_PROFILE` em `frontend/src/lib/constant.ts`): `OWNER` "Dono",
  `ADMIN` "Administrador", `EDITOR` "Editor", `CONTRIBUTOR` "Colaborador", `VIEWER`
  "Visualizador". Semeie com `PUT /tables/e2e-membros {owner, members:[{user, profile}]}`.
- Para os fluxos de acao em lote de usuarios ha um seeder pronto:
  `docker exec low-code-js-api pnpm seed:test-users` (25 usuarios `*@demo.com`, senha
  de `DEMO_PASSWORD`, grupos e status variados; apaga e recria a cada execucao).

#### 1.2. Ambientes

- **Padrao**: o criado no Setup (etapa "Identidade", campo "Nome do ambiente padrão";
  slug mostrado como `Endereço: /w/<slug>`). Chame de `WS_A`.
- **Segundo**: `e2e-outro` ("E2E Outro"), criado pela API (`POST /workspaces`) ou pelo
  fluxo `WS-01`. Tem uma tabela propria `e2e-outro-privada` com 3 registros. So `master` e
  `outsider` sao membros.

#### 1.3. Tabelas de fixture (no ambiente padrao)

Crie pela API no `auth.setup.ts` (idempotente: `GET /tables/<slug>` antes; 404 → cria).
Slugs fixos para os specs acharem. Os requisitos de cada estilo estao em
`frontend/src/lib/table-style.ts:137-178` — **se o seletor "Exibição" nao oferecer o estilo
depois da semeadura, a semeadura esta errada, nao o produto** (confira os slugs).

| Slug               | Estilo   | Campos (slug: tipo)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Permissao (preset "Modelo de colaboração")  | Uso                                            |
| ------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- | ---------------------------------------------- |
| `e2e-alvo`         | LIST     | `nome`: TEXT_SHORT, `codigo`: TEXT_SHORT                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Restrita                                    | destino dos relacionamentos                    |
| `e2e-todos-campos` | LIST     | `texto`: TEXT_SHORT (ALPHA_NUMERIC, obrigatorio); `inteiro`: TEXT_SHORT (INTEGER); `email`: TEXT_SHORT (EMAIL); `cpf`: TEXT_SHORT (CPF); `longo`: TEXT_LONG (PLAIN_TEXT); `rico`: TEXT_LONG (RICH_TEXT); `situacao`: DROPDOWN (opcoes `Aberto`,`Fechado`,`Pendente`; o slug `status` colide com o campo nativo e a API recusa com 409); `tags`: DROPDOWN multiplo; `data`: DATE (`dd/MM/yyyy`); `arquivo`: FILE; `anexos`: FILE multiplo; `alvo`: RELATIONSHIP → `e2e-alvo.nome`; `categoria`: CATEGORY (2 niveis); `curtir`: REACTION; `nota`: EVALUATION; `responsavel`: USER; `grupos`: USER_GROUP; `aviso`: HTML_CONTENT; `itens`: FIELD_GROUP (`descricao` TEXT_SHORT, `quantidade` TEXT_SHORT INTEGER) | Restrita                                    | CRUD de registro, todos os tipos, filtros, CSV |
| `e2e-membros`      | LIST     | `titulo`: TEXT_SHORT                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Privada + membros do §1.1                   | perfis de tabela                               |
| `e2e-galeria`      | GALLERY  | `titulo` TEXT_SHORT, `descricao` TEXT_LONG, `capa` FILE                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Restrita                                    | VIEW-GALLERY                                   |
| `e2e-card`         | CARD     | idem galeria                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Restrita                                    | VIEW-CARD                                      |
| `e2e-mosaico`      | MOSAIC   | idem galeria                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Restrita                                    | VIEW-MOSAIC                                    |
| `e2e-documento`    | DOCUMENT | `titulo` TEXT_SHORT, `conteudo` TEXT_LONG (RICH_TEXT), `secao` CATEGORY (arvore `Introdução` > `Visão geral`; `Referência`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Restrita                                    | VIEW-DOCUMENT                                  |
| `e2e-kanban`       | KANBAN   | `titulo` TEXT_SHORT (ALPHA_NUMERIC no modelo `KANBAN_TEMPLATE`: `^[a-zA-Z0-9]+$`, sem espaco); `descricao` TEXT_LONG; `lista` DROPDOWN (`A fazer`,`Fazendo`,`Feito`); `membros` USER multiplo; `data-de-inicio` DATE; `data-de-vencimento` DATE; `porcentagem-concluida` TEXT_SHORT; `tarefas` FIELD_GROUP (`titulo` TEXT_SHORT, `realizado` DROPDOWN `sim`/`nao` — confira o tipo esperado em `frontend/src/lib/kanban-helpers.ts`); `comentarios` FIELD_GROUP (confira os campos em `frontend/src/routes/_private/tables/$slug/-components/kanban/kanban-row-comments.tsx`)                                                                                                                                | Aberta                                      | VIEW-KANBAN                                    |
| `e2e-gantt`        | GANTT    | igual ao kanban + `depende-de` RELATIONSHIP → a propria `e2e-gantt`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Aberta                                      | VIEW-GANTT                                     |
| `e2e-forum`        | FORUM    | `canal` TEXT_SHORT, `descricao` TEXT_LONG, `privacidade` DROPDOWN (`Público`,`Privado`), `membros` USER multiplo, `mensagens` FIELD_GROUP (`mensagem-id`, `texto`, `autor`, `data`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Aberta                                      | VIEW-FORUM                                     |
| `e2e-calendario`   | CALENDAR | `titulo` TEXT_SHORT, `descricao` TEXT_LONG, `data-inicio` DATE (com hora), `data-termino` DATE (com hora), `cor` DROPDOWN, `participantes` USER multiplo, `lembrete` FIELD_GROUP                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Restrita                                    | VIEW-CALENDAR                                  |
| `e2e-publica`      | LIST     | `titulo` TEXT_SHORT, `mensagem` TEXT_LONG                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | **Pública**                                 | anonimo na tabela publica                      |
| `e2e-pesquisa`     | LIST     | `nome` TEXT_SHORT (obrigatorio), `opiniao` TEXT_LONG                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | **Pesquisa** (CREATE_ROW publico, sem VIEW) | formulario anonimo                             |
| `e2e-privada`      | LIST     | `titulo` TEXT_SHORT                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | **Privada**                                 | anonimo e REGISTERED barrados                  |
| `e2e-lixeira`      | LIST     | `titulo` TEXT_SHORT                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Restrita                                    | trash/restore/empty-trash (dados descartaveis) |

- Toda tabela nova ja nasce com o campo `nome` (TEXT_SHORT, **obrigatorio**), alem dos listados:
  a semeadura preenche `nome` em todo registro, ou tira o `required` dele quando o fluxo precisa.
- O ator `custom` recebe REGISTERED pela membership do ambiente, nao por `encompasses`: grupo de
  sistema nao pode ser englobado (403 `SYSTEM_GROUP_PROTECTED`).
- Campos de grupo (FIELD_GROUP) criam um grupo com o mesmo slug; os campos filhos vao por
  `POST /tables/<slug>/groups/<groupSlug>/fields`.
- Registros: 30 em `e2e-todos-campos` (para paginacao com `perPage=10`), 6 em cada tabela
  de visualizacao (distribuidos pelas listas/datas), 3 em `e2e-publica`, 5 em
  `e2e-lixeira` (recriar antes de cada fluxo destrutivo).
- Arquivos de teste gerados pelo proprio spec em `frontend-test/fixtures-files/`: `pequeno.png`
  (1 KB), `doc.pdf` (10 KB), `grande.bin` (≥ 12 MB, para multipart em varias partes e para
  estourar o "Tamanho máximo" de 10 MB), `import.csv` (cabecalho = nomes dos campos,
  20 linhas, 2 invalidas), `planilha.xlsx` (2 abas, cabecalho na linha 2, uma coluna com
  valores repetidos para virar dropdown e uma para virar relacionamento), `schema.yaml`
  (ver `TBL-04`), `ambiente.json` (exportado no `WS-07`).
- Registre no relatorio a composicao exata semeada (slugs e contagens) — achado de
  "tela vazia" so vale se a semeadura foi conferida pela API.

---

### 2. Fluxos E2E

Formato de cada fluxo: **Ator** · **Tela/arquivo** · **Pre** (pre-condicoes) · **Passos** ·
**Verificar** · **Negativos** (variantes que viram testes proprios com sufixo `a`, `b`...) ·
**Coletar** (o que olhar alem do coletor automatico). Caminhos de arquivo relativos a
`frontend/`; `R/` = `src/routes/_private/`, `TC/` = `src/routes/_private/tables/$slug/-components/`,
`M` = `src/integrations/tanstack-query/mutations.ts`, `Q` = `.../queries.ts`.

Regras que valem para **todo** fluxo (nao repetidas em cada um):

- **Persistencia**: toda escrita e conferida duas vezes — na tela logo depois (sem F5) e
  depois de `page.reload()`. "Aparece so depois do F5" e achado `media`; "some depois do
  F5" e `alta`.
- **Lista atualiza sozinha**: depois de criar/editar/excluir, a lista de origem mostra a
  mudanca sem recarregar.
- **Rede**: confira com `page.waitForResponse` o metodo + caminho do endpoint citado e o
  status 2xx. Endpoint diferente do citado e achado `info` (roteiro) ou `alta` (404).
- **Submit duplo**: em todo formulario de criacao, `dblclick` no botao de enviar (ou dois
  `click` seguidos) cria **um** recurso. Conte as requisicoes `POST` com
  `page.on('request')`.
- **Obrigatorio vazio**: enviar vazio mostra a mensagem PT-BR embaixo do campo
  (`validator-messages.ts`: `Informe {{ field }}`, `Selecione {{ field }}`, `Digite um email
válido`, `Informe ao menos {{ min }} caracteres`, `Informe no máximo {{ max }} caracteres`,
  `Formato inválido`, senha: `A senha deve conter ao menos: 1 maiúscula, 1 minúscula, 1
número e 1 especial`, `A senha deve ter no mínimo {{ min }} caracteres`, confirmacao:
  `As senhas não conferem`). Nenhuma requisicao sai.
- **422 do servidor volta para o campo**: `applyHTTPErrorToForm` (`src/lib/form-errors.ts`)
  poe `errors[campo]` embaixo do campo; chave sem campo vira erro geral do form. Force um
  422 com um valor que o front aceita e o back recusa (ex.: slug duplicado, e-mail ja
  usado) e confira.
- **5xx vira toast com "Tentar de novo"** (`form-errors.ts:87-95`). Force com
  `page.route('**/rota', r => r.fulfill({ status: 500, json: { message:'x', status:500, code:'X' } }))`
  em pelo menos um form por area e confira o toast e que o form nao perdeu o que foi digitado.
- **Cancelar/Esc/clique fora** em cada Dialog/Sheet da tela fecham sem salvar; AlertDialog
  so fecha pelos botoes.
- **Sem permissao**: a entrada some do menu lateral **e** a URL digitada redireciona
  (`requireAreaCapability` em `src/lib/menu/require-area.ts:37-46` redireciona em silencio
  para `/tables`; `/workspaces` volta para `/`; logs usam `requirePrivileged`). A tela
  "Acesso negado" (`access-denied-page`) so existe dentro das telas de tabela.
- **Back do navegador**: "Novo X" a partir da lista e um `push` (Back volta a lista). Depois
  de salvar, o form volta para a lista com `replace` (`form-shell.tsx:39-47`) — Back **nao**
  pode reabrir o form ja salvo.

#### 2.1. Setup Wizard (`SETUP-*`)

So em base zerada (ver 0.2). Etapas e ordem em `SETUP_STEPS` (`src/lib/constant.ts:733-753`);
rotulos do stepper (`nav aria-label="Progresso do setup"`): Administrador, Identidade,
Banco de dados, Armazenamento, Logos, Uploads, Paginação, Email. Cada etapa manda
`X-Setup-Secret`; o sucesso navega para `/setup/<proxima>` ou `/` no fim.

##### SETUP-01 — Instalacao nova leva ao wizard e pede o segredo

- **Ator**: anon · **Tela**: `/` → `/setup/admin` (`src/routes/setup/layout.tsx`,
  `setup/-components/secret-gate.tsx`).
- **Passos**: 1. `goto('/')`. 2. Esperar redirecionamento. 3. Ver o cartao "Segredo de
  instalação" (texto cita a linha de log `[Setup] Segredo de bootstrap desta execucao:`). 4. Campo "Segredo" (`#setup-secret`, placeholder "Cole o segredo do log"); botao
  "Continuar" desabilitado vazio. 5. Colar o segredo errado `errado-123` → "Continuar". 6. Preencher a etapa admin e enviar.
- **Verificar**: URL `/setup/admin`; `goto('/sign-up')`, `/forgot-password` e `/tables`
  tambem vao para `/setup/admin` (guards `_authentication/layout.tsx:29-35` e
  `_private/layout.tsx:32-39`).
- **Negativos**: (a) segredo errado → a etapa admin responde 403. **Esperado do usuario**:
  poder corrigir o segredo. **Suspeita**: o segredo fica em `sessionStorage['lcjs:setup-secret']`
  e `clearSetupSecret` nunca e chamado (`src/lib/setup-secret.ts`) — sem volta para o
  gate a nao ser nova aba. Registre o que a tela oferece. (b) Em nova aba, segredo certo.
- **Coletar**: `http` 403 `code` da etapa; se o gate nao valida o segredo com o servidor
  (nao valida: so grava), o usuario so descobre o erro no fim do formulario admin.

##### SETUP-02 — Etapa Administrador

- **Tela**: `/setup/admin` (`setup/-components/admin.tsx`) · `POST /setup/step/admin`.
- **Passos**: titulo "Criar Administrador"; preencher "Nome" (`Nome do administrador`),
  "Email" (`email@exemplo.com`), "Senha", "Confirmar Senha" com `master@e2e.local` /
  `Master@E2e2026`; botoes de olho `aria-label="alternar visibilidade da senha"`; "Criar e
  continuar".
- **Verificar**: toast "Administrador criado com sucesso"; URL `/setup/name`; stepper marca
  a etapa 1 concluida.
- **Negativos**: (a) tudo vazio → `Informe o nome`, `Informe o email`, mensagem de senha;
  (b) e-mail invalido → `Digite um email válido`; (c) senha `abc123` → `A senha deve conter
ao menos: 1 maiúscula, 1 minúscula, 1 número e 1 especial`; (d) confirmacao diferente →
  `As senhas não conferem`; (e) duplo clique em "Criar e continuar" → um so POST.
- **Coletar**: 429 (rate-limit das etapas do setup) se repetir muito.

##### SETUP-03 — Etapa Identidade

- **Tela**: `/setup/name` (`name.tsx`) · `PUT /setup/step/name {SYSTEM_NAME, LOCALE, WORKSPACE_NAME}`.
- **Passos**: titulo "Identidade do Sistema"; "Nome do Sistema" = `LowCode E2E`; conferir
  que "Nome do ambiente padrão" acompanha o nome ate ser editado e que a previa mostra
  `Endereço: /w/lowcode-e2e`; editar para `Ambiente E2E` (previa `/w/ambiente-e2e`);
  "Idioma" (Select, placeholder "Selecione o idioma") = "Português (Brasil)"; "Salvar e
  continuar".
- **Verificar**: toast "Etapa concluída"; URL `/setup/database`; o `<title>` das paginas
  seguintes termina com `- LowCode E2E` (formato `${title} - ${systemName}`, `lib/seo.ts:35`).
- **Negativos**: (a) "Nome do Sistema" vazio → **esperado** mensagem no campo; **o codigo
  nao valida no cliente** (achado provavel `baixa`/`media` se o servidor aceitar vazio);
  registre o que acontece. (b) Select mostra o rotulo, nao `pt-br`.

##### SETUP-04 — Etapa Banco de dados

- **Tela**: `/setup/database` (`database.tsx`) · `PUT /setup/step/database {DATA_DRIVER}`.
- **Passos**: titulo "Banco de dados"; `radiogroup` "Banco das tabelas de dados" com
  `setup-data-driver-mongo` ("MongoDB", padrao) e `setup-data-driver-postgres` ("PostgreSQL");
  alerta "Esta escolha é definitiva"; escolher e "Salvar e continuar".
- **Verificar**: sem o profile `data-postgres`: PostgreSQL com `aria-disabled`, badge
  "Indisponível" e texto "O servidor não tem DATA_POSTGRES_URL configurada…"; clicar nele
  nao seleciona. Com o profile: selecionavel. Depois do setup, `/settings` mostra o banco
  escolhido em `settings-data-driver`, so leitura (`SET-05`).
- **Negativos**: navegacao por teclado no radiogroup (setas trocam a opcao, Tab sai).
- **Coletar**: em Postgres, qualquer 5xx nas etapas seguintes e nos fluxos de tabela vira
  achado com a coluna "Postgres".

##### SETUP-05 — Etapa Armazenamento

- **Tela**: `/setup/storage` (`storage.tsx`) · `PUT /setup/step/storage`.
- **Passos**: titulo "Armazenamento"; switch "Habilitar S3" (Ativo/Inativo, padrao local).
  Caminho feliz: deixar inativo e "Salvar e continuar". Variante: ativar → aparecem
  "Endpoint", "Região" (padrao `us-east-1`), "Bucket", "Access Key", "Secret Key" e os botoes
  "Mostrar/Ocultar access key", "Mostrar/Ocultar secret key".
- **Negativos**: (a) S3 ativo com campos vazios → toast de erro "Preencha todos os campos
  obrigatórios do S3" (e nao mensagem por campo — registre `baixa` se preferir por campo);
  (b) desligar de novo esconde os campos e salva local.

##### SETUP-06 — Etapa Logos (opcional)

- **Tela**: `/setup/logos` (`logos.tsx`) · uploads multipart `POST /files` → `PUT` partes →
  `POST /files/:id/complete`; depois `PUT /setup/step/logos {LOGO_SMALL_URL, LOGO_LARGE_URL}`.
- **Passos**: "Logo Pequeno" / "Logo Grande" (placeholders "Arraste ou selecione o logo
  pequeno/grande"); `setInputFiles` com `pequeno.png` em cada um; esperar a previa; salvar.
- **Verificar**: o logo aparece no login (`app-logo`) depois do setup.
- **Negativos**: (a) pular sem logo avanca; (b) arquivo `.txt` e recusado com toast "Tipo de
  arquivo não aceito".
- **Coletar**: `requestfailed` nos PUT de parte (CORS/Origin), 4xx em `/files`.

##### SETUP-07 — Etapa Uploads

- **Tela**: `/setup/upload` · `PUT /setup/step/upload`.
- **Passos**: titulo "Configurações de Upload"; "Tamanho máximo do arquivo" (padrao
  `10485760`, linha "Em bytes: …"), "Máximo de arquivos por upload" (10), "Extensões
  aceitas" (`jpg;jpeg;png;pdf`). Trocar extensoes para `jpg;jpeg;png;pdf;csv;xlsx;zip;bin`
  (os fluxos de arquivo precisam) e salvar.
- **Negativos**: tamanho vazio → o codigo manda `Number('') = 0` sem validar no cliente
  (suspeita, `setup/-components/upload.tsx`); registre o que o servidor faz.

##### SETUP-08 — Etapa Paginação

- **Tela**: `/setup/paging` · `PUT /setup/step/paging {PAGINATION_PER_PAGE}`.
- **Passos**: titulo "Paginação"; Select "Itens por página" 10/20/30/40/50 (padrao 20);
  escolher **10** (os fluxos de paginacao contam com isso); salvar.
- **Verificar**: depois do login, `/users` sem `perPage` redireciona para `perPage=10`
  (`lib/list-per-page.ts:21-36`).

##### SETUP-09 — Etapa Email e conclusao

- **Tela**: `/setup/email` · `PUT /setup/step/email`.
- **Passos**: titulo "Configuração de Email" (opcional); campos "Host SMTP", "Porta",
  "Usuário", "Senha", "Remetente (From)"; botoes "Pular" e "Salvar e concluir". Clicar "Pular".
- **Verificar**: toast "Setup concluído"; URL `/` com a tela de login (`sign-in-page`);
  `goto('/setup')` volta para `/` (setup concluido redireciona, `setup/layout.tsx:40-42`).
- **Negativos**: preencher e "Salvar e concluir" (em outra instalacao) chega ao mesmo fim.
- **Coletar**: se o segredo continua em `sessionStorage` depois do fim (nao e limpo — `baixa`).

##### SETUP-10 — Etapa fora de ordem

- **Passos**: em base zerada, com o admin ainda nao criado, `goto('/setup/paging')`.
- **Verificar**: redireciona para `/setup/admin?blocked=paging` e abre o dialog "Etapa não
  disponível" com "A etapa \"Paginação\" ainda não pode ser acessada. Complete as etapas
  anteriores primeiro." e botao "Entendi"; fechar limpa o `?blocked`.
- **Negativos**: Esc/clique fora fecham (e Dialog, nao AlertDialog — confira o componente
  `setup/-components/blocked-dialog.tsx`).

#### 2.2. Autenticacao e sessao (`AUTH-*`)

Telas em `src/routes/_authentication/-components/`. Titulo da aba `Login - <sistema>`.

##### AUTH-01 — Login com sucesso

- **Ator**: `registered` (contexto novo) · **Tela**: `/` (`sign-in.tsx`).
- **Passos**: ver "Entrar" e "Faça login para acessar a plataforma"; `sign-in-email-input`
  (label "E-mail", placeholder `exemplo@mail.com`), `sign-in-password-input` (label "Senha");
  `sign-in-password-toggle-btn` alterna `type=password/text`; `sign-in-submit-btn` "Entrar".
- **Verificar**: botao desabilitado com spinner enquanto pendente; requisicoes em ordem
  `POST /authentication/sign-in` → `GET /workspaces` → `GET /profile` → `GET` menus; toast
  "Login realizado com sucesso." / "Seja bem-vindo."; URL = rota do menu inicial ou
  `/tables` (`DEFAULT_ROUTE`); cookie `activeWorkspaceSlug` = ambiente padrao; sidebar
  (`app-sidebar`) visivel; `workspace-switcher` mostra o ambiente. `page.goBack()` **nao**
  volta para o login (navegacao com `replace`); e `goto('/')` logado redireciona para a rota
  inicial (`_authentication/layout.tsx:45-60`).
- **Negativos**: (a) campos vazios, blur → `Informe o email` / `Informe a senha` (modo
  `onTouched`); (b) e-mail com espacos e aparado; (c) Enter no campo senha envia.
- **Coletar**: a11y da tela (o botao de olho tem `aria-label` em ingles "toggle password
  visibility" — `sign-in.tsx:184`, achado `baixa`); `data-testid` duplicado `sign-up-link`.

##### AUTH-02 — Login com menu inicial externo

- **Pre**: `master` marca um menu "Link Externo" (`https://example.com`) como "Página
  inicial" (`MENU-01` + `MENU-04`).
- **Verificar**: login redireciona para o link (`window.location.assign`, so se `isSafeHref`).
  **Suspeita**: a rota `_authentication/layout.tsx:54-55` redireciona para o `href` externo
  **sem** `isSafeHref` (quando o usuario ja logado abre `/`). Teste com um menu
  `javascript:alert(1)`: o form de menu deve recusar; se aceitar e o `goto('/')` executar,
  e achado `critica`.
- **Depois**: desmarque a pagina inicial externa (senao todos os logins saem do app).

##### AUTH-03 — Senha errada e limitador de taxa

- **Ator**: anon · **Pre**: limpar `ratelimit:*` no Redis.
- **Passos**: login com `registered@e2e.local` + `Errada@123` (5 vezes).
- **Verificar**: `POST /authentication/sign-in` 401 `INVALID_CREDENTIALS` (sem tentativa de
  refresh — `http.ts:471-519`); mensagem no form (erro `root` ou no campo, vinda do
  `message` do servidor), **sem** toast de erro generico; campos preservados; na 6a
  tentativa 429 `TOO_MANY_REQUESTS` com mensagem legivel ao usuario.
- **Negativos**: e-mail inexistente responde igual a senha errada (sem enumeracao).
- **Coletar**: `errors.allow({ kind:'http', status:401 })` e `status:429`; o texto exibido
  para o 429 (se vier em ingles ou vazio, `baixa`). **Limpe o Redis no fim.**

##### AUTH-04 — Cadastro e pagina de sucesso

- **Tela**: `/sign-up` (`sign-up.tsx`), `/sign-up/success` (`sign-up-success.tsx`).
- **Passos**: link "Clique aqui" do login → `/sign-up`; titulo "Cadastro", "Crie sua conta
  para acessar a plataforma"; `sign-up-name-input` ("Nome", `Seu nome completo`),
  `sign-up-email-input`, `sign-up-password-input`, `sign-up-confirm-password-input`;
  `sign-up-submit-btn` "Criar conta".
- **Verificar**: `POST /authentication/sign-up` sem `confirmPassword` no corpo; URL
  `/sign-up/success`; "Conta criada com sucesso.", "Bem-vindo(a) à plataforma lowcodejs.";
  `sign-up-success-start-btn` "Começar" → `/`; login com a conta nova funciona e cai em
  que ambiente? (registre: conta nova sem membresia pode ver lista vazia — comportamento
  a descrever, nao necessariamente defeito).
- **Negativos**: (a) vazios → `Informe o nome`, `Informe o email`, senha; (b) senha fraca;
  (c) confirmacao diferente → `As senhas não conferem`; (d) e-mail ja usado → 409
  `USER_ALREADY_EXISTS` → campo e-mail mostra "Este email já está em uso"; (e) duplo clique
  → um POST; (f) link "Já possui uma conta?" "Faça login" (`sign-in-link`) volta ao login.

##### AUTH-05 — Recuperar senha: pedir codigo → validar → redefinir

- **Telas**: `/forgot-password` (`forgot-password.tsx`), `/forgot-password/validate-code?email=`
  (`validate-code.tsx`), `/forgot-password/reset-password` (`reset-password.tsx`).
- **Passos**: 1. "Esqueceu senha?" → titulo "Recuperar senha"; `forgot-password-email-input`;
  `forgot-password-send-btn` "Enviar código" → `POST /authentication/recovery/request-code`. 2. Toast "Código enviado." / "Verifique seu e-mail para obter o código."; URL com
  `?email=`. 3. Ler o codigo no Mongo (0.2). 4. "Verificar código", texto "Digite o código de
  6 dígitos enviado para <email mascarado>"; `forgot-password-otp-input` (8 posicoes);
  `forgot-password-verify-btn` habilita so com 8 digitos → `POST .../validate-code`; toast
  "Código validado.". 5. `/forgot-password/reset-password`: "Redefinir senha";
  `forgot-password-password-input`, `forgot-password-confirm-password-input`;
  `forgot-password-submit-btn` → `PUT /authentication/recovery/update-password`; toast
  "Senha redefinida." / "Faça login com sua nova senha."; URL `/`. 6. Login com a senha nova.
- **Verificar**: senha antiga nao entra mais; nova entra.
- **Negativos**: (a) **texto diz 6 digitos, o campo e o backend usam 8**
  (`validate-code.tsx:125` vs `RECOVERY_CODE_DIGITS = 8` em `:32` e no backend) — achado
  `media` ja esperado, confirme na tela; (b) codigo errado → "Código inválido"; (c) "Reenviar"
  → "Reenviando..." → toast "Código reenviado." e o codigo antigo deixa de valer?
  (registre); (d) `/forgot-password/validate-code` sem `?email` → volta a `/forgot-password`;
  (e) `/forgot-password/reset-password` direto, sem ter validado → volta a `/forgot-password`;
  (f) e-mail inexistente → mesma resposta de sucesso (o backend nao revela) — se a tela
  mostrar "E-mail não encontrado" (`forgot-password.tsx:49-54`), confronte com o backend e
  registre a divergencia; (g) titulo da aba "RecuperarSenha" sem espaco
  (`forgot-password/index.tsx:6`, `baixa`).

##### AUTH-06 — Sair (sidebar e menu do perfil)

- **Ator**: `registered` com login novo no teste (nao reusar storageState).
- **Passos**: (a) Sidebar: `sidebar-logout-btn` "Sair" → dialog `sidebar-logout-confirm-dialog`
  "Sair da conta?" / "Você será desconectado desta conta. As outras contas conectadas
  continuam ativas." → `sidebar-logout-cancel` fecha; de novo → `sidebar-logout-confirm`.
  (b) Menu do perfil: `profile-btn` → `logout-btn` "Sair da conta" → `profile-logout-confirm-dialog`
  → `profile-logout-confirm`.
- **Verificar**: `POST /authentication/sign-out`; toast "Logout realizado com sucesso." /
  "Volte sempre."; URL `/` com o login; **nenhuma** tela "Algo deu errado" nem piscada de
  erro entre o clique e o login; cookie `activeWorkspaceSlug` removido; `page.goBack()` nao
  mostra dado da sessao anterior (cache limpo); `goto('/tables')` volta ao login.
- **Negativos**: Esc/clique fora no dialog de sair — confira se e AlertDialog (nao fecha) ou
  Dialog; registre.
- **Coletar**: qualquer 401 **apos** o sign-out disparado por query viva (ex.: sino de
  notificacoes — `notification-bell.tsx:69` nao tem `enabled: isAuthenticated`) e achado
  `media`.

##### AUTH-07 — Sessao expirada renova sem a tela perceber

- **Ator**: `registered`.
- **Passos**: logar; apagar **so** o cookie de access token do contexto
  (`context.cookies()` → filtrar pelo nome que a API usa, ex. `accessToken`;
  `context.clearCookies({ name })`); clicar em outra rota do menu (ex.: "Perfil").
- **Verificar**: 1a chamada 401 `AUTHENTICATION_REQUIRED` → `POST /authentication/refresh-token`
  → replay da chamada original 2xx; a tela carrega normalmente, sem toast de erro; o refresh
  acontece **uma vez** mesmo com varias queries em paralelo (dedupe por aba).
- **Negativos**: (a) apagar tambem o refresh token → recarga completa para `/`
  (`window.location.assign('/')`), login visivel, sem "Algo deu errado"; (b) F5 com access
  vencido: o SSR renova (dedupe por requisicao) e a pagina vem com conteudo.
- **Coletar**: `errors.allow({ kind:'http', status:401, code:'AUTHENTICATION_REQUIRED' })`;
  mais de um `refresh-token` por navegacao e achado `media`.

##### AUTH-08 — Varias contas: adicionar, alternar, sair de uma e de todas

- **Tela**: menu do perfil (`components/common/layout/profile.tsx`).
- **Passos**: 1. logado como `registered`, `profile-btn` → "Adicionar outra conta" (link
  `/?addAccount=1`) → login como `manager`. 2. `profile-btn`: rotulo "Contas", itens
  `account-switch-<_id>` com nome/e-mail, check na ativa. 3. Clicar na outra conta. 4. "Sair da conta <nome>" (com 2 contas). 5. Adicionar de novo e "Sair de todas as contas"
  (`logout-all-btn`) → "Sair de todas as contas?" → "Sair de todas".
- **Verificar**: (3) `POST /authentication/switch-account {accountId}`; recarga completa
  para a rota inicial da conta nova; toast "Conta alternada com sucesso." / "Sessão ativa
  atualizada."; nenhum dado da conta anterior (nome no perfil, notificacoes, historico do
  chat). (4) toast "Conta removida com sucesso." / "Outra conta segue ativa." e a outra
  conta ativa apos recarga. (5) volta ao login, nenhuma conta ativa.
- **Negativos**: (a) sair pela **sidebar** com 2 contas: o codigo ignora `activeAccountId`
  (`sidebar.tsx:441-457`) e navega para `/` — confira se a conta restante fica ativa ou se o
  usuario cai no login com sessao valida (achado provavel `media`); (b) texto do dialog
  unico diz "As outras contas conectadas continuam ativas." mesmo com uma conta so
  (`logout-copy.ts:16-17`, `baixa`).

##### AUTH-09 — Anonimo em tabela publica (nao pode ir para o login)

- **Ator**: anon · **Pre**: `e2e-publica` (preset Pública).
- **Passos**: `goto('/tables/e2e-publica')`; depois `goto('/w/<WS_A>/tables/e2e-publica')`;
  abrir um registro (`/tables/e2e-publica/row?_id=<id>&mode=view`); se a tabela permite
  CREATE_ROW publico, "Registro" → preencher → "Salvar".
- **Verificar**: **nao** redireciona para `/` (excecao de tabela publica,
  `_private/layout.tsx:72-83`); cabecalho com `login-btn` "Entrar" e sem sidebar; lista com
  os 3 registros; detalhe abre; nenhuma requisicao 401 **nao tratada** vira tela de erro.
  Criar publico faz `POST /tables/e2e-publica/rows` (anonimo nao tem auto-save).
- **Negativos**: (a) **suspeita**: no form publico, o blur dispara auto-save
  (`row-auto-save-form.tsx:382-388,618`) mesmo anonimo → 401 e indicador "Falha ao salvar"
  (achado `media` se ocorrer); (b) plugins nao aparecem para anonimo; (c) `goto` de uma
  subrota de configuracao (`/tables/e2e-publica/detail`) → vai para o login.
- **Coletar**: 401 do `GET /authentication/accounts`/`/profile` sao esperados (allow); 401
  de rows/table nao sao.

##### AUTH-10 — Anonimo em tabela privada e em formulario de pesquisa

- **Passos**: (a) `goto('/tables/e2e-privada')`; (b) `goto('/tables/e2e-pesquisa')` e
  `/tables/e2e-pesquisa/row`.
- **Verificar**: (a) tela "Acesso negado" (`access-denied-page`) com "Esta tabela é privada"
  e botao de login — ou redirecionamento ao login; registre qual; **nenhum dado** da tabela
  na resposta HTML do SSR (`page.content()` nao contem os titulos dos registros). (b) o
  formulario de criacao abre para anonimo; listar registros e negado ("Apenas o dono pode
  visualizar tabelas de formulário"); enviar cria (confirme pela API como master).
- **Negativos**: (a) "Registro" desabilitado porque a query de rows falhou
  (`table-view.tsx:569-571`) — se o anonimo nao conseguir chegar ao form pela lista, anote
  (`media`); (b) outras subrotas `/tables/new`, `/tables/create` como anonimo: o regex
  publico e largo demais (`_private/layout.tsx:72-80`) — conferir que acabam no login sem
  tela de erro.

##### AUTH-11 — Link com ambiente para quem nao esta logado

- **Passos**: anon abre `/w/<WS_A>/tables/e2e-todos-campos/row?_id=<id>&mode=view`.
- **Verificar**: vai para o login; depois do login **deveria** voltar ao link (registre se
  volta ou se cai na rota inicial — perda de destino e achado `media`).

#### 2.3. Ambientes (`WS-*`)

Tela: `R/workspaces/-components/view.tsx`, `members-sheet.tsx`, `import-dialog.tsx`;
seletor `components/common/layout/workspace-switcher.tsx`; entrada `R/w/$workspace/$.tsx`;
troca `src/hooks/use-workspace-switch.tsx`. Acesso: `MANAGE_WORKSPACE` (sem ela, `/workspaces`
volta para `/`).

##### WS-01 — Criar ambiente vazio e por copia

- **Ator**: `master` · **Tela**: `/workspaces` (heading `<h1>` "Ambientes").
- **Passos**: "Novo ambiente" (`workspace-create-trigger`) → dialog "Novo ambiente"; "Nome" =
  `E2E Outro` (placeholder "Ex.: Matriz"); "Identificador" auto-preenche `e2e-outro`;
  "Descrição" ("Opcional"); "Começar com" (`workspace-template-select`) = "Ambiente vazio";
  `workspace-create-submit` "Criar". Repetir com "Cópia da estrutura de <WS_A>" (manda
  `cloneFrom`) e nome `E2E Copia`.
- **Verificar**: `POST /workspaces`; linha nova na lista sem F5; no seletor de ambientes
  (`workspace-switcher`) o novo aparece; a copia tem as **tabelas e campos** de `WS_A` mas
  **nenhum registro** (confira pela API com `X-Workspace: e2e-copia`).
- **Negativos**: (a) Nome vazio → `Informe o nome`; (b) identificador repetido → 409
  `WORKSPACE_ALREADY_EXISTS` no campo "Identificador"; (c) identificador de ambiente
  arquivado → `WORKSPACE_SLUG_TRASHED`; (d) duplo clique → um POST; (e) Esc/clique fora/
  "Cancelar" fecham.

##### WS-02 — Trocar de ambiente (recarga completa, nada vaza)

- **Ator**: `master`.
- **Passos**: `workspace-switcher` → menu "Ambientes" → clicar `E2E Outro`.
- **Verificar**: recarga completa para `/tables` (`window.location.assign`); cookie
  `activeWorkspaceSlug=e2e-outro`; toda requisicao de dominio seguinte tem
  `X-Workspace: e2e-outro`; lista de tabelas mostra so `e2e-outro-privada`; **nada** do
  ambiente anterior: notificacoes, historico do chat (suspeita: `use-chat-socket.ts:113`
  mantem as mensagens — `alta` se o historico de A aparecer em B), filtros, menus.
  Duas abas: trocar numa e recarregar a outra mostra o novo ambiente (cookie por
  navegador — comportamento documentado, nao defeito).
- **Negativos**: (a) "Administração da instância" (so MASTER) → subtitulo "contas e
  ambientes", menu de dominio vazio, `/tables` sem tabelas e sem erro 5xx; (b) usuario com
  um ambiente so: o seletor aparece sem opcoes quebradas; sem ambientes → seletor oculto.

##### WS-03 — Link profundo `/w/$workspace/$`

- **Passos**: com ambiente ativo `WS_A`: (a) `goto('/w/e2e-outro/tables/e2e-outro-privada')`;
  (b) `goto('/w/<WS_A>/tables/e2e-todos-campos?page=2')`; (c) como `registered`,
  `goto('/w/e2e-outro/tables')`; (d) `goto('/w/e2e-outro//evil.com')` e
  `goto('/w/e2e-outro/%5C%5Cevil.com')`.
- **Verificar**: (a) cookie passa a `e2e-outro`, `window.location.replace` para
  `/tables/e2e-outro-privada`, tabela carrega; (b) mesmo ambiente → navegacao do router,
  query `page=2` preservada; (c) nao membro → `/tables` do ambiente atual, sem trocar o
  cookie; (d) continua no mesmo host (barras iniciais e contrabarras removidas).
- **Coletar**: `http` 403 `NOT_A_WORKSPACE_MEMBER` so pode aparecer em (c) (allow).

##### WS-04 — Membros: adicionar, alterar grupos, remover

- **Tela**: botao de membros na linha (`aria-label="Membros de <nome>"`) → sheet "Membros de X".
- **Passos**: "Adicionar" → multi-select de usuarios (`outsider`, `admin`) + checkboxes
  "Grupos neste ambiente" (≥ 1) → `workspace-member-invite-submit` "Adicionar ao ambiente";
  busca "Buscar por nome ou e-mail"; ordenar "Nome"; "Alterar" grupos de um membro →
  "Salvar"; remover (`aria-label="Remover <nome>"`) → AlertDialog "Remover do ambiente" →
  "Remover".
- **Verificar**: um `POST /workspaces/:id/members` por usuario; toast "N membro(s)
  adicionado(s)"; `PUT .../members/:userId` → toast "Grupos atualizados"; `DELETE` → toast
  "Membro removido do ambiente"; o removido, ao logar, nao ve mais o ambiente no seletor.
- **Negativos**: (a) nenhum grupo marcado → botao desabilitado ou mensagem; (b) adicionar
  2 usuarios em que o 1o ja e membro (409 `WORKSPACE_MEMBER_EXISTS`): o laco para no
  primeiro erro sem tratar (`members-sheet.tsx:252-266`) — confira se o 2o foi adicionado e
  se houve toast (achado provavel `media`); (c) AlertDialog nao fecha com Esc.

##### WS-05 — Editar, tornar padrao, arquivar, restaurar

- **Passos**: "Editar <nome>" → dialog "Editar ambiente" (identificador desabilitado) →
  `workspace-update-submit` "Salvar"; "Tornar <nome> o ambiente padrão" → AlertDialog
  "Tornar o ambiente padrão" → "Tornar padrão"; "Arquivar <nome>" → "Arquivar ambiente" →
  "Arquivar"; "Ver arquivados" → "Restaurar".
- **Verificar**: `PUT /workspaces/:id`; `PATCH /:id/default` e badge "Padrão" muda sem F5;
  `DELETE /:id` → toast `Ambiente "X" arquivado` e some dos ativos e do seletor;
  `PATCH /:id/restore` volta. Proximo login cai no novo padrao.
- **Negativos**: (a) arquivar o **ambiente ativo** (nao padrao) e permitido
  (`view.tsx` so checa `!isDefault`) — confira o que acontece com a sessao (lista vazia?
  erro?) e registre; (b) empty states "Nenhum ambiente arquivado. Ambientes arquivados aparecem aqui.."; (c) cabecalho da tabela
  com 3 colunas e corpo com 4 celulas (`view.tsx`) — checar alinhamento (`baixa`).

##### WS-06 — Isolamento entre ambientes

- **Ator**: `registered` (so `WS_A`) e `outsider` (so `e2e-outro`).
- **Passos**: como `outsider`, `goto('/tables/e2e-todos-campos')`,
  `/tables/e2e-todos-campos/row?_id=<id de WS_A>`, e forcar o cookie
  `activeWorkspaceSlug=<WS_A>` (`context.addCookies`) e abrir `/tables`.
- **Verificar**: nenhum dado de `WS_A` aparece em nenhum dos casos (404/403 tratados em tela
  de acesso negado ou lista vazia); com o cookie forjado, a API responde 403
  `NOT_A_WORKSPACE_MEMBER` e a tela nao quebra ("Algo deu errado" aqui e `media`; dado
  exibido e `critica`).

##### WS-07 — Exportar e importar ambiente

- **Passos**: na linha do ambiente **ativo**, "Exportar <nome>" (habilitado so no ativo) →
  `GET /workspaces/:id/export?rows=true` → download (`page.waitForEvent('download')`),
  salvar em `fixtures-files/ambiente.json`. "Importar" (`workspace-import-trigger`) → dialog
  "Importar ambiente" → "Arquivo" (.json) → "Nome"; "Identificador" pre-preenchido
  `<slug>-copia` → `workspace-import-submit` "Importar".
- **Verificar**: `POST /workspaces/import`; ambiente novo com as tabelas **e** os registros.
- **Negativos**: (a) arquivo que nao e JSON do LowCodeJS → toast "Arquivo inválido";
  (b) JSON sem `slug` → identificador vira `-copia` (`import-dialog.tsx`, `baixa`).

#### 2.4. Usuarios (`USR-*`)

Tela: `R/users/-components/{table,table-users,user-actions-cell,form-create,detail}.tsx`.
Acesso `MANAGE_USERS`. Lista: heading "Usuários", "Gerencie os usuários do sistema";
`GET /users/paginated`.

##### USR-01 — Criar usuario

- **Ator**: `master`.
- **Passos**: menu "Usuários" (`sidebar-menu-usuários`) → "Novo Usuário" (`create-user-btn`)
  → `/users/create` (titulo "Criar novo usuário", `create-user-form`): "Nome" (`Digite o nome
completo`), "E-mail" (`exemplo@email.com`), "Senha" (`Digite a senha`), "Grupo" (combobox
  "Selecione um grupo…") = Registrado, "Grupos adicionais (opcional)" = E2E Operadores →
  "Criar".
- **Verificar**: `POST /users`; toast "Usuário criado"; volta para `/users` (com `replace`);
  usuario na lista sem F5; `page.goBack()` volta para onde estava **antes** do "Novo"
  (nao reabre o form); abrir o usuario mostra os dois grupos.
- **Negativos**: (a) vazios → mensagens por campo (`Informe o nome`, `Informe o email`,
  senha, `Selecione o grupo`/equivalente); (b) e-mail duplicado → 409 `USER_ALREADY_EXISTS`
  no campo; (c) grupo privilegiado atribuido por quem nao e master (`admin` dando MASTER) →
  403 `CANNOT_ASSIGN_PRIVILEGED_GROUP` com mensagem legivel; (d) duplo clique → um POST;
  (e) "Cancelar" volta a lista sem criar; (f) Back no meio do form volta a lista.

##### USR-02 — Visualizar e editar (reeditar mostra o salvo)

- **Passos**: clicar na linha → "Detalhes do usuário" (`user-detail-page`), cartoes
  "Informações Pessoais", "Acesso"; `user-edit-btn` "Editar" (URL `?mode=edit`); mudar Nome;
  switch "Alterar senha" (`user-change-password-switch`) → "Nova senha"; switch "Status do
  usuário" → Inativo; `user-update-submit-btn` "Salvar".
- **Verificar**: `PATCH /users/:id`; toast "Usuário atualizado"; volta ao modo leitura com
  os valores novos; clicar "Editar" de novo mostra **os valores salvos** (nome, status,
  grupos) e nao os antigos; F5 idem; usuario inativo nao consegue logar (mensagem clara).
- **Negativos**: (a) `user-update-cancel-btn` descarta; (b) dentro de um ambiente, os grupos
  aparecem so leitura em `user-account-groups-readonly` "Grupos da conta" — confira;
  (c) senha nova fraca → mensagem de senha.

##### USR-03 — Lixeira, restaurar, excluir permanentemente

- **Passos**: menu "Ações" da linha → "Enviar para lixeira" → `trash-user-dialog` "Enviar
  usuário para a lixeira" → "Enviar para lixeira"; `trash-toggle-btn` "Ver lixeira" (URL
  `trashed=true`); "Restaurar" → `restore-user-dialog`; de novo lixeira → "Excluir
  permanentemente" (so master) → `delete-user-dialog`/dialog de captcha: responder "Quanto é
  a + b?" em `#permanent-delete-captcha`; `permanent-delete-confirm` so habilita com a
  resposta certa. Master na lixeira: "Esvaziar lixeira" (`empty-trash-users-btn`) →
  "Esvaziar lixeira de usuários" → "Excluir permanentemente".
- **Verificar**: `PATCH /users/:id/trash` → toast "Usuário enviado para lixeira." e some da
  lista; `PATCH .../restore` → "Usuário restaurado."; `DELETE /users/:id` → "Usuário
  excluído permanentemente."; `DELETE /users/empty-trash` → "N usuários excluídos
  permanentemente.".
- **Negativos**: (a) AlertDialogs nao fecham com Esc/clique fora; (b) resposta errada no
  captcha mantem o botao desabilitado; "Gerar nova pergunta" troca a conta; (c) `admin` nao
  ve "Excluir permanentemente"; (d) excluir a si mesmo → 409 `CANNOT_DELETE_SELF` tratado;
  (e) depois de "Ver lixeira", o `perPage` vira 50 fixo (`trash-button.tsx:26-39`) — anotar
  se ignorar a configuracao (`baixa`).

##### USR-04 — Acoes em lote

- **Pre**: `pnpm seed:test-users` (25 usuarios `@demo.com`).
- **Passos**: marcar 3 linhas → barra "3 itens selecionados"; "Alterar status"
  (`bulk-user-status-btn`) → "Definir status" → "Desativar"; "Enviar para lixeira" em lote
  (`bulk-trash-users-dialog`); na lixeira, "Restaurar" (`bulk-restore-users-dialog`) e
  "Excluir permanentemente" (`bulk-delete-users-dialog`, com captcha); "Limpar seleção".
- **Verificar**: `PATCH /users/bulk-update` → "N usuários atualizados."; `bulk-trash`,
  `bulk-restore`, `DELETE /users/bulk-delete`; contagens batem; selecao some depois da acao.

##### USR-05 — Busca, filtro, ordenacao, paginacao na URL

- **Passos**: "Filtros" (`filter-trigger-btn`) → "Nome" → "Pesquisar" (`filter-submit-btn`);
  ordenar pelo cabecalho "E-mail" (`column-header-email` → `sort-desc-btn` "Decrescente");
  `pagination-next-btn`; `pagination-per-page-select` = 20; F5; Back.
- **Verificar**: URL tem `search=`, `order-email=desc`, `page=2`, `perPage=20`; F5 mantem
  tudo; Back desfaz um passo por vez; "Limpar" (`filter-clear-btn`) apaga os campos do
  painel e **mantem** a ordenacao, `page/perPage/trashed` (`filter-fields.tsx`, `handleClear`).
- **Negativos**: badge de filtros conta a busca por nome **duas vezes**
  (`filter-fields.tsx:327-337`) — conferir numero (`baixa`); per-page select nao acompanha
  mudanca de URL por Back (`pagination.tsx:48` usa `defaultValue`) — conferir (`media`).
- **Exportar**: `export-users-csv-btn` → `GET /users/exports/csv` → download `.csv` com
  cabecalho e as linhas do filtro.

##### USR-06 — Sem permissao

- **Ator**: `registered`.
- **Verificar**: `sidebar-menu-usuários` ausente; `goto('/users')`, `/users/create`,
  `/users/<id>` → redireciona para `/tables` sem flash de conteudo e sem 403 visivel.

#### 2.5. Grupos (`GRP-*`)

Tela: `R/groups/-components/*`. Acesso `MANAGE_USER_GROUPS`. Heading "Grupos", "Gerencie os
grupos de permissão".

##### GRP-01 — Criar grupo custom com capacidades e englobados

- **Passos**: "Novo Grupo" (`create-group-btn`) → "Criar novo grupo": "Nome" (`Digite o nome
do grupo`) = `E2E Leitores`, "Descrição (opcional)", "Permissões" (multi-select, `GET
/permissions`, placeholder "Selecione as permissões...") = "Gerenciar menu", "Visualizar
  tabela"; "Grupos englobados" = `E2E Operadores` (grupo custom; grupo de sistema como Registrado e
  recusado com 403 `SYSTEM_GROUP_PROTECTED`) → `create-group-submit-btn` "Criar".
- **Verificar**: `POST /user-group`; toast "Grupo criado"; volta a lista; detalhe "Detalhes
  do grupo" mostra "Slug (identificador)", nome, descricao, "Permissões atribuídas".
  Atribua o grupo a `registered` (USR-02) e, logando como ele, "Menus" aparece na sidebar e
  `/menus` abre (capacidade via grupo custom).
- **Negativos**: (a) "Permissões" vazia → mensagem; (b) nome duplicado → 409 `GROUP_EXISTS`
  no campo; (c) `admin` concedendo capacidade que nao tem → 403
  `CANNOT_GRANT_UNHELD_PERMISSION` legivel; (d) a lista das 14 capacidades usa os rotulos de
  `PERMISSION_LABEL_MAPPER` (Gerenciar usuários ... Modelar processos BPM) — conferir todos.
- **Coletar**: a visao do grupo **nao mostra** "Grupos englobados" (`group-view.tsx`) —
  reeditar e conferir que o valor salvo volta no campo (se vier vazio, `alta`: salvar de
  novo apagaria).

##### GRP-02 — Editar, lixeira, restaurar, excluir, lote

- **Passos**: editar (slug so leitura `group-slug-input`) → "Grupo atualizado"; menu da
  linha → lixeira ("Enviar grupo para a lixeira") → "Grupo enviado para lixeira."; "Ver
  lixeira" → "Restaurar grupo da lixeira" → "Grupo restaurado."; excluir permanentemente
  (master, captcha) → "Grupo excluído permanentemente."; lote com 2 grupos ("Enviar grupos
  para a lixeira", "Restaurar grupos da lixeira"); exportar `export-groups-csv-btn`.
- **Verificar**: endpoints `PATCH /user-group/:id`, `/trash`, `/restore`, `DELETE`, `bulk-*`,
  `GET /user-group/exports/csv`.
- **Negativos**: grupos de sistema (MASTER/ADMINISTRATOR/MANAGER/REGISTERED) sem checkbox e
  sem "Enviar para lixeira" — mas "selecionar todas" os inclui (`group-actions-cell.tsx:22-31`):
  selecionar todas + lixeira em lote → deve recusar com `SYSTEM_GROUP_PROTECTED` legivel
  (se enviar o grupo de sistema para a lixeira, `critica`). Rotulo do MASTER diverge:
  "Master (Super Administrador)" na lista e "Dono" no detalhe (`constant.ts:587` vs `:794`).

#### 2.6. Menus e paginas (`MENU-*`)

Tela: `R/menus/-components/*`, `R/pages/$slug.tsx`. Acesso `MANAGE_MENU`. Heading "Gestão
de Menus", "Gerencie os itens de menu e navegação".

##### MENU-01 — Criar menu de cada tipo

- **Passos**: "Novo Menu" (`create-menu-btn`) → `/menus/create`. Para cada tipo em
  "Tipo" (`field-menu-type-select`: Tabela, Página, Formulário, Link Externo, Separador,
  Módulo de Extensão): "Nome" (`Digite o nome do menu`); "Ícone" (upload, "Arraste ou
  selecione uma imagem", ate 4 MB); "Menu Pai" (`field-menu-combobox`, "Nenhum (raiz)");
  "Inserir após" (`field-menu-position-select`, "Primeiro item"/"Depois de X"); "Página
  inicial" (switch "Carregar este menu ao acessar o sistema"); "Visibilidade"
  (`permission-binding-select`: "Todos (Público)", "Ninguém", grupo). Especificos: Tabela/
  Formulario → "Tabela" ("Selecione uma tabela…"); Pagina → editor "Conteúdo da Página";
  Link externo → "URL" (`https://exemplo.com`); Separador → caixa `separator-info` "Menu
  Separador"; Modulo → "Módulo" (`extension-module-select`, vazio: "Nenhum módulo ativo.
  Ative um em /extensions.").
- **Verificar**: `POST /menu`; toast "Menu criado"; o item aparece **na sidebar sem F5**
  (menus dinamicos antes dos grupos "Sistema"/"Conta"), na posicao escolhida, dentro do pai;
  clicar leva a: Tabela → `/tables/<slug>`; Pagina → `/pages/<slug>` (`custom-page` com
  `<h1>` = nome e o HTML); Formulario → form de criacao da tabela (`/tables/<slug>/row`, `create-row-page`: o
  `/row/create` gravado no menu redireciona para la); Externo → nova aba/URL
  (so esquemas seguros); Modulo → `/e/<pkg>/<id>`.
- **Negativos**: (a) sem Nome → mensagem; (b) Tabela sem tabela → mensagem; (c) URL
  `javascript:alert(1)` → recusada no form (se aceitar, e se a sidebar/abertura executar,
  `critica`); (d) Visibilidade "Ninguém" some da sidebar de todos menos MASTER? — registrar;
  (e) Back depois do "Novo" volta a lista; (f) duplo clique → um POST.

##### MENU-02 — Editar e reeditar mostra o salvo

- **Passos**: abrir menu Pagina → `menu-edit-btn` → mudar nome, conteudo (negrito, link),
  pai e posicao → "Salvar" → "Menu atualizado" → "Editar" de novo.
- **Verificar**: `PATCH /menu/:id`; todos os campos voltam com o valor salvo (inclusive o
  conteudo rico e a visibilidade); sidebar reflete sem F5.
- **Negativos**: separador com filhos: tipo travado e texto "Este separador possui submenus
  ativos e por isso o tipo não pode ser alterado."

##### MENU-03 — Ordenar menu lateral

- **Passos**: "Ordenar" (`reorder-menus-btn`) → dialog "Ordenar menu lateral" ("Arraste os
  itens para reordenar o menu lateral"); escopo "Raiz"/"Todos"; arrastar o 1o item para o
  fim (mouse; e teclado com Espaco + setas se houver); "Salvar ordem".
- **Verificar**: `PATCH /menu/reorder`; toast "Ordem salva"; sidebar na ordem nova sem F5 e
  apos F5; "Restaurar" do dialog volta a ordem anterior sem salvar; "Cancelar"/Esc descartam.

##### MENU-04 — Pagina inicial

- **Passos**: menu da linha → "Definir como página inicial"; logout/login.
- **Verificar**: `PATCH /menu/:id {isInitial:true}`; toast "Página inicial atualizada"; a
  linha passa a mostrar "Página inicial atual"; login cai nessa rota; separador nao oferece
  a opcao.

##### MENU-05 — Lixeira, restaurar, excluir, lote, exportar

- **Passos**: linha → "Enviar para lixeira" (`trash-menu-dialog`, `trash-menu-confirm-btn`
  "Confirmar"); "Ver lixeira"; "Restaurar" (`restore-menu-confirm-btn`); excluir
  permanentemente (master, captcha) → "Menu excluído permanentemente."; lote ("Enviar menus
  para a lixeira", "Restaurar menus da lixeira"); `empty-trash-menus-btn`; exportar
  `export-menus-csv-btn`.
- **Verificar**: `PATCH /menu/:id/trash|restore`, `DELETE /menu/:id`, `bulk-*`; item some/
  volta da sidebar sem F5.
- **Negativos**: (a) **exportar CSV chama `/menus/exports/csv`**
  (`R/menus/-components/table.tsx:73`) mas a API so tem `/menu/exports/csv` — espere 404 e
  toast "Erro ao exportar CSV" (achado `alta`, ja confirmado na leitura); (b) excluir
  permanentemente pelo **detalhe** (`menu-detail-actions.tsx:128`) nao tem captcha nem
  checagem de master — tente como `custom` (tem MANAGE_MENU) e registre (`alta` se excluir);
  (c) lixeira da linha volta a lista com `page=1&perPage=50`, perdendo filtro.

##### MENU-06 — Menu por visibilidade e por papel

- **Passos**: criar menu Tabela com Visibilidade = grupo "E2E Leitores"; logar como
  `registered` (sem o grupo) e como membro do grupo.
- **Verificar**: aparece so para quem tem o grupo; `goto('/pages/<slug>')` de pagina com
  visibilidade restrita, como quem nao pode, e negado.

#### 2.7. Perfil (`PROF-*`)

Tela: `R/profile/-components/{detail,profile-view}.tsx`. `PUT /profile`.

##### PROF-01 — Editar dados e notificacoes visuais

- **Ator**: `registered` · **Passos**: "Perfil" (`sidebar-menu-perfil`) ou `profile-btn` →
  "Meu perfil" (`profile-link`); titulo "Perfil do usuário"; cartoes "Dados Pessoais",
  "Grupo"; `profile-edit-btn` "Editar"; mudar Nome; switch "Notificações visuais"
  (`profile-notifications-enabled-switch`) → off; `profile-update-submit-btn`.
- **Verificar**: toast "Perfil atualizado"; nome novo no menu do perfil sem F5; com
  notificacoes visuais off, uma notificacao nova (`NOTIF-02`) nao gera toast.
- **Negativos**: (a) mudar o e-mail exige "Senha atual"; sem ela → mensagem; (b) "Voltar"
  vai para `/`; (c) usuario sem grupo: `profile-view.tsx:59` le `data.group.name` sem
  guarda — se houver como criar essa situacao (pela API), a tela nao pode quebrar.

##### PROF-02 — Alterar senha

- **Passos**: switch "Alterar senha" (`profile-change-password-switch`) → "Senha atual",
  "Nova senha", "Confirmar nova senha" → salvar; logout; login com a nova.
- **Negativos**: (a) senha atual errada → mensagem no campo (422/401 mapeado); (b)
  confirmacao diferente → `As senhas não conferem`/`As senhas não são iguais`; (c) senha
  com espaco no fim: o front **apara** (`detail.tsx:162-169`) — login com a senha com espaco
  falha? registrar (`media`).

#### 2.8. Configuracoes (`SET-*`)

Tela: `R/settings/-components/*`. Acesso `MANAGE_SETTINGS`. Titulo "Configurações do
Sistema", `settings-view`, `settings-edit-btn` "Editar", `settings-update-submit-btn`
"Salvar" (desabilitado durante upload), `settings-update-cancel-btn`. `PUT /setting` →
toast "Configurações atualizadas". Em **cada** SET-*: salvar, F5, "Editar" de novo e
conferir o valor salvo.

##### SET-01 — Nome, descricao, idioma

- **Passos**: "Nome do sistema" = `LowCode E2E 2`; `settings-system-description-input`;
  "Idioma padrão" (`settings-locale-select`).
- **Verificar**: `<title>` e meta `og:title` do SSR mudam (`view-source` via
  `request.get('/')`); o root carrega `/setting/public` com `staleTime: Infinity`
  (`__root.tsx:72`): o nome novo so aparece apos F5? (registre; `baixa`).

##### SET-02 — Armazenamento S3 e migracao

- **Passos**: switch "Habilitar S3" (`settings-storage-driver-switch`); Endpoint, Região,
  Bucket, Access Key, Secret Key; salvar com dados invalidos.
- **Verificar**: sem um S3 real, o fluxo feliz fica **bloqueado** (registre). Com dados
  invalidos: mensagem clara (nao 500 cru). Cartao de migracao (`storage-migration-card.tsx`):
  "N arquivo(s) ainda no driver …", "Migrar agora" → `POST /storage/migration/start` →
  "Migração iniciada"; dialog "Migração de arquivos em andamento" com "Fechar"; "Limpar
  driver antigo" → AlertDialog "Confirmar limpeza" → "Confirmar" → `POST
/storage/migration/cleanup` → "Limpeza iniciada". Voltar para local depois.
- **Negativos**: segredos salvos mostram placeholder "Configurada. Deixe em branco para
  manter"; salvar com o campo em branco **nao** apaga a chave (confira pela API que o S3
  continua configurado).

##### SET-03 — Assistente IA

- **Passos**: switches "Habilitar Assistente IA", "Salvar histórico do chat"; "Provedor de
  IA" (`settings-llm-provider-select`: OpenAI, Google Gemini, Anthropic Claude, OpenRouter,
  Ollama (local)); "Chave da API" (some com Ollama; aparece a URL base do Ollama); "URL do
  Servidor MCP", "URL da API (MCP)", "Token MCP (opcional)"; "Modelo" (select ou texto livre
  para OpenRouter/Ollama).
- **Verificar**: trocar o provedor atualiza os campos; salvar e reabrir mostra o provedor/
  modelo salvos; com IA ligada, o botao "Assistente" (`chat-trigger-btn`) aparece em `/tables`
  — **suspeita**: so depois de F5 (`__root.tsx:72` + sem invalidacao) — registre.
- **Negativos**: a chave OpenAI e lida de `LLM_API_KEY` e o campo `OPENAI_API_KEY` do form nao
  e usado (`detail.tsx:269`) — salve uma chave, reabra, confira se persiste.

##### SET-04 — Repositorio de apps

- **Passos**: "Habilitar Repositório de Apps"; `settings-repository-url-input` =
  `https://api.net.lowcodejs.org` (endereco da **API**); salvar; abrir "Repositório"
  (`/e/core/repository`, `MOD-02`).
- **Negativos**: URL invalida (`nao-e-url`) → `Informe uma URL válida`.

##### SET-05 — Banco das tabelas de dados (so leitura)

- **Verificar**: `settings-data-driver` mostra "MongoDB" ou "PostgreSQL" conforme o
  `SETUP-04`; nao ha controle para trocar; `PUT /setting` com `DATA_DRIVER` diferente pela
  API e recusado (teste de API rapido, registre se aceitar — `critica`).

##### SET-06 — Upload, paginacao, logos, fundo do login, modelos, historico, e-mail

- **Passos**: `settings-max-file-size-input` = 5 MB, `settings-max-files-input` = 2,
  `settings-accepted-types-input`; `settings-pagination-select` = 20; os 4 uploads de logo e
  "Imagem de Fundo do Login"; "Modelo de Tabelas" → "Tabelas" = `e2e-alvo` (alimenta
  `/tables/clone`); "Histórico de ações" (`settings-audit-action-<ACTION>`); "Servidor de
  Email" (SMTP Host/Port/Username/From/Password).
- **Verificar**: o limite novo vale no upload (arquivo de 6 MB recusado com "Arquivo grande
  demais"; 3 arquivos → "Máximo de 2 arquivos por envio"); paginacao nova vale em listas sem
  `perPage`; logo aparece no login/sidebar; fundo aparece no login; `/tables/clone` oferece
  `e2e-alvo`. **Restaure os valores** no fim (10 MB, 10 arquivos, extensoes, 10 por pagina).
- **Negativos**: a visao (modo leitura) nao mostra "Imagem de Fundo do Login" (`baixa`).

##### SET-07 — Sem permissao

- `registered` e `admin` (se o grupo nao tiver `MANAGE_SETTINGS`): sem "Configurações" no
  menu; `goto('/settings')` → `/tables`.

#### 2.9. Notificacoes (`NOTIF-*`)

Sino `components/common/layout/notification-bell.tsx` (`notification-bell`,
`aria-label="Notificações"`); pagina `R/notifications/-components/view.tsx`; socket
`/notifications` (`src/hooks/use-notifications-socket.ts`).

##### NOTIF-01 — Pagina e sino

- **Passos**: gerar notificacoes para `registered` (mencao no forum `VIEW-FORUM-04` ou no
  comentario do kanban); abrir o sino → popover "Notificações", "Marcar todas", item "Marcar
  como lida", "Ver todas" → `/notifications`; abas "Todas"/"Não lidas"; "Marcar todas como
  lidas"; "Remover" num item; paginacao "Página X de Y", "Anterior"/"Próxima".
- **Verificar**: badge com contagem (ate "99+"); `PATCH /notifications/:id/read` e badge
  decrementa sem F5; `PATCH /notifications/read-all` → toast "Notificações marcadas" e
  badge zera; `DELETE /notifications/:id` (sem confirmacao — anote se deveria ter);
  vazios "Nenhuma notificação por aqui." (sino) e "Sem notificações por aqui." (pagina).
- **Negativos**: falha em marcar/remover nao tem `onError` (`view.tsx`) — force 500 com
  `page.route` e confira que o usuario recebe algum retorno (`media` se silencioso).

##### NOTIF-02 — Tempo real

- **Passos**: dois contextos: `registered` com `/tables` aberto; `master` menciona
  `registered` num comentario.
- **Verificar**: sem F5, o badge incrementa e aparece toast da notificacao (evento
  `notification:created`); nao ha toast em `/notifications` nem com "Notificações visuais"
  off; clicar na notificacao leva ao registro/mensagem.

#### 2.10. Historico de acoes e de erros (`LOG-*`, `ERRLOG-*`)

Acesso `privileged` (MASTER/ADMINISTRATOR); menu "Histórico" > "Ações dos usuários"
(`/logs`), "Erros do sistema" (`/error-logs`).

##### LOG-01 — Lista, filtros, detalhe, CSV

- **Tela**: `R/logs/-components/*` (`history-page`, "Histórico de ações", badge
  `history-count-badge` "X de Total").
- **Passos**: filtros "Ação" (`actions`), "Tipo de objeto" (`objects`), "Data"
  (`date-range-initial`/`-final`) → "Pesquisar"; abrir uma linha → "Detalhes do log"
  (`log-detail-page`), "Abrir destino" (`log-detail-open-target`); CSV `history-csv-btn` →
  `history-csv-export`.
- **Verificar**: `GET /logs/paginated` com `date-from`/`date-to`; as acoes feitas pelos
  fluxos anteriores (criar tabela, editar usuario) aparecem; cartoes "Total", "Hoje
  (página)", "Edições (página)", "Adições (página)"; CSV e **so da pagina atual** e gerado
  no cliente (`historico-acoes_<stamp>.csv`, toast "CSV exportado") — anotar se o usuario
  espera tudo; "Abrir destino" abre o recurso certo.
- **Negativos**: "Hoje (página)" usa data UTC (`logs/-components/table.tsx:141`) — rode
  com `timezoneId: 'America/Sao_Paulo'` e relogio simulado apos 21h (`page.clock`) para
  provar (`baixa`); `registered` → `goto('/logs')` redireciona.

##### ERRLOG-01 — Lista, filtros, resolver/reabrir, CSV

- **Tela**: `R/error-logs/-components/*` (`error-logs-page`, "Histórico de erros").
- **Pre**: gerar pelo menos um erro de servidor (ex.: a chamada 404 do CSV de menus nao
  vira error log; force um 500 pela API com um corpo invalido conhecido, ou use o que os
  fluxos anteriores produziram).
- **Passos**: toggle `error-logs-resolved-toggle` ("Ver resolvidos"/"Em aberto", URL
  `resolved=true`); filtros "Status" (400–503) e "Data"; abrir → "Detalhes do erro";
  `error-log-detail-resolve` "Marcar como resolvido" → toast; "Reabrir" → toast; CSV
  `error-logs-csv-*`.
- **Verificar**: `PATCH /error-logs/:id/resolve`; o item muda de aba sem F5; cartoes
  "Total", "Hoje (página)", "Servidor (página)", "Cliente (página)"; vazios "Nenhum erro em
  aberto"/"Nenhum erro resolvido".
- **Negativos**: "Limpar" nos filtros **apaga `resolved=true`** e volta para "Em aberto"
  (`filter-fields.tsx:248-256`) — confirmar (`media`).

#### 2.11. Dashboard (`DASH-*`)

##### DASH-01 — Painel

- **Tela**: `/dashboard` (`R/dashboard/index.tsx`) nao tem mais tela propria (FE-034): o
  `beforeLoad` leva ao modulo `/e/apps/dashboard`, aba "Dashboard".
- **Verificar**: master e admin chegam ao modulo; `registered` e `manager` nao enxergam o
  modulo (`permissions.view` do manifest) e vao para a rota inicial `/tables` (RT-02).
- **Comparar** com o modulo `apps/dashboard` (`MOD-04`), que usa `GET /e/apps/dashboard/stats`.

#### 2.12. Tabelas: lista, criacao, importacao (`TBL-*`)

Lista: `R/tables/index.tsx` + `R/tables/-components/{table,table-tables,table-columns,table-actions-cell,empty-trash-dialog,new-choice,form-create,form-clone,schema-import}.tsx`
e `file-import/*`. Heading "Tabelas", "Gerencie as tabelas dinâmicas da plataforma";
`GET /tables/paginated`. Sem `order-*`, o `beforeLoad` acrescenta `order-created-at=desc`
com `replace`.

##### TBL-01 — Criar tabela em branco

- **Ator**: `master` (e depois `custom`, que tem `CREATE_TABLE`).
- **Passos**: "Nova Tabela" (`create-table-btn`) → `/tables/new` (`new-table-page`) → cartao
  "Criar nova Tabela" (`new-table-create-card`) → `/tables/create` ("Nova tabela",
  `create-table-form`): "Logo" (opcional, ate 4 MB), "Nome *" (`Digite o nome da tabela`) =
  `E2E Nova`, "URL" (`ex: minha-tabela`; ajuda "Use letras minúsculas e hífens. Ex:
  minha-tabela"), "Layout de visualização" (Lista/Galeria/Documento) → `create-table-submit-btn`
  "Criar".
- **Verificar**: `POST /tables`; toast "Tabela criada" / "A tabela foi criada com sucesso";
  URL `/tables/e2e-nova`; pagina da tabela com o nome no `<h1>`; "Exibição" desabilitado (0
  campos); "Registro" desabilitado (sem campo nao nativo); na lista `/tables` aparece sem F5.
- **Negativos**: (a) Nome vazio → `Informe o nome`; (b) 41 caracteres → `Informe no máximo
40 caracteres`; (c) `Tabela@#` → `Formato inválido`; (d) slug existente → 409
  `TABLE_ALREADY_EXISTS` no campo URL/Nome; (e) Layout "Documento" sem CATEGORY/TEXT_LONG e
  aceito no create mas a regra de estilo exige os dois (`table-fields-create.tsx:91-95` vs
  `table-style.ts:156`) — criar e abrir: a tela nao pode quebrar (`media` se ficar vazia sem
  explicacao); (f) duplo clique → uma tabela; (g) `registered` sem `CREATE_TABLE`: sem
  "Nova Tabela"; `goto('/tables/create')` → `/tables` ou "Acesso negado".

##### TBL-02 — Criar a partir de modelo (clone)

- **Pre**: `SET-06` configurou "Modelo de Tabelas" = `e2e-alvo`.
- **Passos**: `/tables/new` → "Usar um Modelo" (`new-table-use-model-card`) → `/tables/clone`
  ("Criar nova tabela utilizando modelo", `clone-table-form`): "Nome", "Modelo *"
  (`clone-model-select`, "Selecione o modelo…") → `clone-table-submit-btn` "Criar".
- **Verificar**: `POST /tools/clone-table {baseTableId, name}`; toast "Tabela clonada"; a
  nova tem os campos do modelo e nenhum registro.
- **Negativos**: (a) sem modelos configurados → alerta "Nenhum modelo disponível para
  clonagem. Configure os modelos nas configurações do sistema."; (b) **permissao
  divergente**: a tela checa `CREATE_TABLE` (`form-clone.tsx:81`) e a API exige
  `USE_CLONE_TABLE` + extensao ativa — como um usuario com CREATE_TABLE e **sem**
  USE_CLONE_TABLE, o envio da 403 (achado `media` se confirmado); (c) extensao clone-table
  desativada (`EXT-01`) → 403/`EXTENSION_NOT_ACTIVE` com mensagem legivel.

##### TBL-03 — Criar a partir de arquivo (CSV/XLSX), wizard completo

- **Tela**: `/tables/import-file` ("Criar a partir de um arquivo"); stepper "Enviar
  arquivo", "Nome da tabela", "Campos e tipos", "Revisão", "Importação" (`stepper-step-<i>`);
  rodape `file-import-previous-btn` "Voltar", `file-import-next-btn` "Continuar"/"Importar".
- **Passos**: 1. "Envie a planilha": `setInputFiles` em `file-import-dropzone` (ou
  "Escolher arquivo" `file-import-choose-file-btn`) com `planilha.xlsx`; ver
  `file-import-selected-file`; "Continuar" → `POST /tables/imports/file` + `POST
/tables/imports/:id/analyze`. 2. "Nome da tabela *" (`Ex: Clientes`) = `E2E Importada`;
  "Aba da planilha" (`file-import-sheet-field`, so com >1 aba) = aba 2; "Linha do cabeçalho"
  (`file-import-header-field`, "Linha N · …") = 2; conferir "Prévia". 3. Colunas
  (`file-import-column-item-<i>`): mudar tipo de uma para "Seleção" (DROPDOWN) → "Aceita vários
  valores" (`file-import-multiple-switch`), "Separador dentro da célula" = "Ponto e vírgula
  (;)", "Agrupar ignorando maiúsculas" (`file-import-normalize-switch`) → confira `POST
.../columns/:idx/preview`; "Mesclar" (`file-import-merge-btn`) → sheet "Mesclar valores ·
  <col>"; outra coluna → Relacionamento → aba "Usar uma existente"
  (`file-import-relation-link-tab`) → "Tabela de destino" = `e2e-alvo` → "Campo que casa com o
  valor da célula" = `nome` → "Valor sem registro correspondente" = "Criar o registro que
  faltar"; ignorar uma coluna (`file-import-column-toggle-<i>`, aria "Ignorar este campo").
  4. "Revisão": "Modo de exibição *" = Lista; lista "Também serão criadas". 5. "Importar" →
  `POST /tables/imports/:id/commit` → progresso "N / M linhas" → "Importação concluída" →
  `file-import-open-table-link` "Abrir a tabela".
- **Verificar**: tabela criada com os tipos escolhidos, opcoes do dropdown mescladas, links
  para `e2e-alvo` (registros faltantes criados em `e2e-alvo`; relacionamento N:1, o mesmo alvo
  em varias linhas), data lida pelo formato escolhido (`01/03/2026` em DD/MM/AAAA = 1 de marco),
  data invalida fica vazia e **nao** conta como erro; linhas com erro (ex.: Inteiro invalido)
  reportadas em "N linhas não puderam ser importadas." + "Baixar relatório" (`GET .../errors/csv`).
- **Negativos**: (a) arquivo `.pdf` → toast "Arquivo recusado"; (b) "Voltar" no passo 0 com
  arquivo → AlertDialog "Sair da importação?" / "O arquivo escolhido será descartado." com
  "Continuar aqui"/"Sair" (`file-import-leave-dialog`); (c) Relacionamento sem destino →
  toast "Relacionamento incompleto" / `Escolha o destino do campo "X".`; (d) todas as colunas
  ignoradas → "Selecione ao menos um campo para importar"; (e) **troca de coluna com painel
  de relacionamento aberto**: o destino escolhido numa coluna "vaza" para a outra
  (`file-import-column-relation.tsx:59`, painel sem `key`) — escolha destino na coluna A,
  abra a coluna B de relacionamento e confira (`media`); (f) trocar de aba nao atualiza as
  linhas candidatas a cabecalho (`file-import-step-name.tsx:173-179`, suspeita); (g) se o
  socket perder o evento final, o titulo fica "Importando" para sempre
  (`file-import-step-progress.tsx`) — bloqueie o websocket com `page.routeWebSocket` e
  confira se o polling fecha o estado (`media`); (h) `pageerror` de promessa rejeitada em
  `file-import.tsx:176-208,238` quando a analise falha (force 500 no `analyze`).

##### TBL-04 — Importar schema YAML

- **Tela**: `/tables/schema-import` (`schema-import.tsx`, sem test-ids). H1 "Importar
  Schema"; botoes "Voltar", "Carregar .yaml", "Ver exemplo", "Limpar", "Ver referência"/
  "Ocultar referência", "Importar Schema" ("Importando…").
- **Passos**: "Ver exemplo" preenche o Monaco; trocar os nomes por `E2E Schema A`/`B`;
  "Importar Schema". Depois, "Carregar .yaml" com `schema.yaml` proprio:
  ```yaml
  tables:
    - name: E2E Schema Clientes
      style: LIST
      visibility: RESTRICTED
      fields:
        - { name: Nome, type: TEXT_SHORT, required: true }
        - {
            name: Situacao,
            type: DROPDOWN,
            options:
              [
                { label: Ativo, color: "#16a34a" },
                { label: Inativo, color: "#dc2626" },
              ],
          }
    - name: E2E Schema Pedidos
      fields:
        - { name: Numero, type: TEXT_SHORT }
        - {
            name: Cliente,
            type: RELATIONSHIP,
            relationship: { table: e2e-schema-clientes, field: nome },
          }
  ```
- **Verificar**: `POST /tables/schema-import {yaml}`; toast "Schema importado" / "N tabelas
  criadas (K com erro)"; cartoes "Criadas (N)" com "Abrir tabela"; o relacionamento
  funciona (criar pedido ligado a cliente).
- **Negativos**: (a) YAML invalido (`tables: [`) → caixa "Schema inválido. Corrija os campos
  abaixo" com caminho e mensagem; (b) so erros (nenhuma criada) → **sem toast**, so os
  cartoes de erro (`schema-import.tsx:110`, `baixa`); (c) Monaco sem CDN → bloqueado.

##### TBL-05 — Lista: busca, filtros, ordenacao, compartilhar, CSV

- **Passos**: "Filtros" (Nome = TEXT_SHORT; "Criado por" = USER multiplo) → "Pesquisar";
  ordenar por "Tabela", "Criado em"; `pagination-*`; copiar slug (botao sr-only "Copiar
  link" → toast "Link da tabela copiado"); menu "Ações" → "Compartilhar"; CSV `tables-csv` →
  "Exportar" (so privilegiado) → `GET /tables/exports/csv` → `tabelas.csv`.
- **Verificar**: URL `name=`, `owner=`, `order-*`; F5 preserva; area de transferencia
  (`context.grantPermissions(['clipboard-read','clipboard-write'])` + `navigator.clipboard.readText()`)
  contem a URL da tabela **com `/w/<ambiente>`** quando houver ambiente ativo.

##### TBL-06 — Lixeira de tabelas, lote, esvaziar

- **Passos**: menu "Ações" → "Excluir" → "Enviar tabela para a lixeira" (`trash-table-dialog`,
  `trash-table-confirm-btn`) → toast "Tabela enviada para lixeira."; "Ver lixeira" →
  "Restaurar" (`restore-table-dialog`) → "Tabela restaurada."; excluir permanentemente
  (`delete-table-dialog`, captcha) → "Tabela excluída permanentemente."; lote: 2 tabelas →
  "Enviar para lixeira" → `PATCH /tables/bulk-trash` → "2 tabelas enviadas para lixeira.";
  na lixeira "Restaurar" (`bulk-restore`) e "Excluir permanentemente"
  (`bulk-delete-tables-dialog`, um `DELETE /tables/:slug` por tabela, 3 em paralelo);
  "Esvaziar lixeira" (`empty-trash-tables-dialog`) → `DELETE /tables/empty-trash` → "Lixeira
  esvaziada!" / "N tabelas excluídas permanentemente".
- **Verificar**: tabela na lixeira some do menu lateral (se tinha menu) e `goto` direto
  mostra estado de lixeira/404 tratado; restaurar com slug ja ocupado → toast de aviso
  "…não foram restauradas".
- **Negativos**: force 500 no `bulk-trash`: **sem `onError`** (`table-tables.tsx:115-160`) —
  usuario sem retorno (`media`); bulk delete com uma falha: toast conta so os sucessos
  (`M:3102-3131`); excluir pelo **detalhe** (`/tables/:slug/detail`) nao pede captcha
  (`table-detail-actions.tsx:131-177`, inconsistencia `baixa`).

##### TBL-07 — Configurar a tabela (detalhe/edicao)

- **Tela**: `/tables/:slug/detail` (guarda `UPDATE_TABLE`; `TC/detail*.tsx`). Menu
  "Configuração" (`table-config-btn`) → "Geral" → "Editar tabela".
- **Passos**: modo leitura `table-detail-view` → `table-edit-btn` → `table-update-form`:
  "Nome *", "URL", "Descrição" (`Digite uma descrição para a tabela`), "Logo", "Layout de
  visualização" (so os estilos permitidos), "Campos do Layout" (CARD/MOSAIC/GALLERY:
  "Descrição", "Capa (imagem)"; DOCUMENT: "Descrição", "Categoria"; CALENDAR: "Descrição",
  "Data de início", "Data de término", "Cor", "Participantes", "Lembrete"), "Permissões da
  tabela" ("Modelo de colaboração": Privada/Restrita/Aberta/Pública/Pesquisa/Personalizado +
  10 bindings "Visualizar tabela"…"Visualizar registro" com "Todos (Público)"/"Ninguém"/
  grupo), "Dono", "Convidados" (perfis Administrador/Editor/Colaborador/Visualizador),
  "Ordenação padrão", "Campo usado para título do registro", "Campo para slug da URL de
  registro" → `table-update-submit-btn` "Salvar".
- **Verificar**: `PUT /tables/:slug`; toast "Tabela atualizada"; mudar a URL leva para
  `/tables/<novo-slug>` e o slug antigo da 404 tratado; preset "Restrita" preenche
  VIEW_TABLE+VIEW_ROW para o grupo Registrado; editar um binding muda o preset para
  "Personalizado"; reabrir mostra tudo salvo; "Ordenação padrão" vale na lista; "Campo para
  slug" gera links `/tables/<slug>/<rowSlug>`.
- **Negativos**: (a) **remover o logo nao remove** (`detail.tsx:200` manda o logo antigo) —
  `media`; (b) preset com o grupo Registrado inexistente gera binding GROUP sem grupo
  (`detail-fields.tsx:167-192`) — dificil de reproduzir; anotar como risco; (c) sem
  `UPDATE_TABLE` (`t-viewer`): sem "Editar tabela"; `goto('/tables/e2e-membros/detail')` →
  "Acesso negado"/redirect.

##### TBL-08 — Permissoes efetivas por perfil de tabela

- **Atores**: `t-owner`, `t-admin`, `t-editor`, `t-contrib`, `t-viewer`, `registered` (nao
  membro) na `e2e-membros` (Privada).
- **Passos**: para cada ator, abrir `/tables/e2e-membros` e tentar: ver registros, criar
  ("Registro"), editar registro alheio e proprio, lixeira, excluir permanentemente, criar
  campo ("Configuração" > "Novo campo"), editar tabela.
- **Verificar**: monte a matriz **observada** (ator × acao: visivel? executa? erro?) e
  compare com a documentacao dos perfis (`TABLE_PROFILE`; backend
  `authz-baseline.json`). Regra minima: nenhum botao visivel que resulte em 403, e nenhum
  403 sem mensagem ("Acesso negado"/toast). `registered` nao membro: "Acesso negado" /
  "Esta tabela é privada". Contribuidor editando registro alheio → 403 `OWN_ROW_ONLY`
  tratado.
- **Coletar**: a matriz inteira vai no relatorio (anexo), com os desvios como achados.

##### TBL-09 — Metodos (scripts)

- **Tela**: `/tables/:slug/methods` ("Métodos da tabela"; `TC/methods*.tsx`); abas "Ao
  Carregar", "Antes de Salvar", "Após Salvar".
- **Passos**: em "Antes de Salvar" digitar no Monaco
  `(async () => { /* e2e */ })();`; `code-editor-info-btn` → "Tutorial - <rotulo>";
  `methods-submit-btn` "Salvar Métodos".
- **Verificar**: `PUT /tables/:slug` com `methods`; toast (info) "Métodos atualizados";
  reabrir mostra o codigo; um `beforeSave` que altera um campo (ver o tutorial) tem efeito
  ao salvar registro.
- **Negativos**: (a) codigo fora do formato → `O código deve estar no formato IIFE: (async ()
=> { ... })();`; (b) erro numa aba **inativa** nao aparece e o salvar parece nao fazer nada
  (`methods-form.tsx`, `media`).

##### TBL-10 — Informacoes da API, embed, compartilhar, Conectar IA

- **Passos**: "Configuração" → "Informações da API" (`api-endpoints-btn`) → modal "API
  Endpoints - <slug>"; "Gerar código embed" → toast "Código embed copiado" (ler a area de
  transferencia); "Compartilhar" no cabecalho da tabela → "Link da tabela copiado"; em
  `e2e-kanban` → "Conectar IA" (`ai-access-btn`) → `ai-access-modal` "Conectar IA a este
  quadro": "Nome da credencial", "Validade" (30 dias/90 dias/1 ano) → "Gerar acesso" →
  comando `claude mcp add …` com "Copiar comando" ("Comando copiado"); lista "Credenciais
  deste quadro" ("Nunca usada", "Revogar" → "Revogada").
- **Verificar**: `POST /tables/:slug/ai-access`, `DELETE .../ai-access/:id`; o iframe do
  embed aponta para rota **privada** (`table-configuration.tsx:438`) — abrir o HTML do embed
  num contexto anonimo mostra login (registre como limitacao `media`).
- **Negativos**: (a) fechar e reabrir o modal **mostra de novo o segredo** gerado
  (`ai-access-modal.tsx:95`, `alta`: segredo de uso unico reexibido); (b) "Revogar" sem
  confirmacao (`baixa`).

#### 2.13. Campos (`FLD-*`)

Criar: `/tables/:slug/field/create?field-type=&group=` (guarda `CREATE_FIELD`;
`TC/field-form-create.tsx`, `field-fields-create.tsx`), titulo "Novo campo". Editar:
`/tables/:slug/field/:fieldId` ("Detalhes do campo"). Gerenciar: sheet "Gerenciar campos"
(`TC/field-management/*`). Menu "Configuração" → "Campos" → "Novo campo" / "Gerenciar
campos" > "Gerenciar" / "Editar <campo>"; na lista, o cabecalho `aria-label="Novo campo"`.

##### FLD-01 — Criar um campo de cada tipo

- **Ator**: `master` · **Tabela**: `E2E Nova` (TBL-01).
- **Passos** (um teste por tipo, `FLD-01a`...`FLD-01m`): "Novo campo" → "Título exibido *";
  "Rótulos por contexto" (acordeao: "Na listagem", "Nos filtros", "No formulário", "Nos
  detalhes"); "Slug" (auto a partir do titulo); "Dica do campo"; "Tipo *"
  (`table-field-type-select`) e a config do tipo:
  - Texto curto: "Formato *" (`table-field-format-select`: Alfanumérico, Inteiro, Decimal,
    URL, E-mail, Senha, Telefone, CNPJ, CPF), "Valor padrão", "Validações"
    (`table-field-validations-field`: Não vazio, É e-mail, É numérico, …, Valor único).
  - Texto longo: "Formato *" (Área de texto / Editor rico), "Valor padrão" (editor rico no
    formato rico).
  - Dropdown: "Opções" (`table-field-dropdown-options`, "Escreva e adicione" + `-add-btn`),
    "Valor padrão", "Permitir usuário inserir novas tags", "Permitir múltiplos",
    "Limite de chips exibidos" (`table-field-visible-chips-limit`).
  - Arquivo: "Permitir múltiplos".
  - Data: "Formato da data *" (12 formatos, ex. "DD/MM/AAAA hh:mm:ss"), "Valor padrão".
  - Relacionamento: "Tabela de relacionamento *" (`table-field-relationship-*`), "Ordem *",
    "Permitir adicionar novos registros", "Um registro de A pode ter vários de B?" e o
    inverso, "Gerenciar a relação pela tabela …", "Gerenciar registros internamente" (N:N),
    "Máximo de vínculos por registro" ("Ilimitado"), "Comportamento ao excluir" (apenas
    desvincular / remover os dependentes / bloquear se houver vínculo), "Rótulo",
    "Personalizar exibição das opções"; plugin "Dropdown em cascata" (`PLG-03`).
  - Grupo de campos (titulo "Novo grupo de campos").
  - Categoria: "Estrutura da categoria" (arvore), "Valor padrão".
  - Reação, Avaliação (sem "Obrigatoriedade").
  - Usuário / Grupos de usuários: "Valor padrão", "Usar usuário logado quando vazio" /
    "Usar grupos do usuário logado quando vazio".
  - Conteúdo HTML: "Conteúdo HTML".
    Comuns: "Obrigatoriedade", "Visibilidade por grupo" ("Lista", "Formulário", "Detalhes",
    padrao Público) → `create-field-submit-btn` "Criar".
- **Verificar**: `POST /tables/:slug/fields`; toast "Campo criado"; a coluna aparece na
  lista **sem F5**; o campo aparece no form de registro com o tipo certo (`ROW-01`); largura
  inicial (`widthInForm` 50, `widthInList` 10); "Exibição" passa a oferecer os estilos que o
  conjunto de campos habilita.
- **Negativos**: (a) sem tipo → `Informe o tipo` (o `fieldTypeChoiceRule` reporta o vazio com a regra
  `required`, e a mensagem de `required` do `validator-messages.ts` vence o texto da regra); sem formato → `Informe o formato`;
  Dropdown sem opcoes → `Informe as opções`; Categoria vazia → `Informe a categoria`;
  Relacionamento sem tabela → `Informe a tabela`; (b) slug `Com Espaco` → `Formato inválido`
  (regra `^[a-z0-9]+(-[a-z0-9]+)*$`, 2–80); (c) slug duplicado → 409 `FIELD_ALREADY_EXIST`
  no campo Slug; (d) auto-relacionamento mostra a nota "Auto-relacionamento: …"; (e) duplo
  clique → um campo.

##### FLD-02 — Editar campo e reeditar

- **Passos**: "Editar <campo>" → `field-edit-btn` → mudar titulo, rotulos por contexto,
  opcoes do dropdown, obrigatoriedade → `field-update-submit-btn`.
- **Verificar**: `PUT /tables/:slug/fields/:id`; toast "Campo atualizado"; "Tipo"
  desabilitado; cabecalho e form refletem sem F5; reeditar mostra o salvo.
- **Negativos**: (a) campo nativo (Criado em, Criador…): so "Rótulos por contexto" editavel;
  (b) campo travado por predefinicao (kanban/forum): texto "Este campo faz parte de uma
  predefinição…"; (c) **relacionamento existente deixa trocar a tabela de destino**
  (`field-fields-update.tsx:568-583`) — trocar e ver o que acontece com os vinculos
  existentes (`alta` se orfanizar dados silenciosamente).

##### FLD-03 — Gerenciar campos: ordem, visibilidade, largura

- **Passos**: sheet "Gerenciar campos"; abas "Lista", "Filtros", "Formulários",
  "Detalhes", "Lixeira (N)"; secoes "Visíveis"/"Ocultos"; arrastar (`Arrastar campo`) o 3o
  campo para o topo → "Salvar ordem"; olho ("Ocultar campo"/"Mostrar campo") num campo;
  largura (px na lista, % no form/detalhe) = 200.
- **Verificar**: `PUT /tables/:slug` → toast "Ordem atualizada com sucesso"; **a ordem das
  colunas muda na lista imediatamente** (sem fechar a sheet nem F5); ocultar → toast "Campo
  oculto em <ctx>" e a coluna some; largura → toast "Largura atualizada para 200px" (salva
  apos 500 ms) e a coluna muda de largura; F5 mantem tudo.
- **Negativos**: (a) largura sem limite superior (`field-management.tsx:195-211`) — 99999
  quebra o layout? (`baixa`); (b) `widthInList` 10 e usado como **pixels** na lista
  (`use-field-columns.tsx:157`) — colunas de 10 px? confira visualmente (`media`); (c) a
  ordem do form (`fieldOrderForm`) vale no form de registro.

##### FLD-04 — Lixeira de campo

- **Passos**: no detalhe do campo, switch "Enviar para lixeira" → toast "Campo enviado para
  lixeira"; sheet → "Lixeira (1)" → restaurar ("Restaurar o campo X?") → "Campo restaurado";
  excluir permanentemente ("Excluir o campo X permanentemente?", captcha).
- **Verificar**: `PATCH .../trash|restore`, `DELETE /tables/:slug/fields/:id`; a coluna some/
  volta sem F5; os valores dos registros voltam com o campo restaurado.
- **Negativos**: (a) `t-editor`/usuario com `UPDATE_FIELD` e **sem** `REMOVE_FIELD` ve o
  excluir permanente (`field-management.tsx:320-356`) e leva 403 — `media`; (b) os dialogs
  fecham antes da mutacao terminar e o sucesso nao tem toast (mesmo arquivo); (c) campo
  nativo nao pode ir para a lixeira (`NATIVE_FIELD_CANNOT_BE_TRASHED`).

##### FLD-05 — Grupo de campos (FIELD_GROUP)

- **Passos**: "Configuração" → "Grupo de campos" → "Novo grupo" (→
  `field/create?field-type=FIELD_GROUP`) = `Itens E2E`; depois "Gerenciar Itens E2E" →
  "Novo campo" (dois campos filhos, um com "Exibir na listagem geral da lista") →
  "Gerenciar" (sheet "Gerenciar campos - Itens E2E") → "Editar …".
- **Verificar**: endpoints `POST /tables/:slug/groups/:groupSlug/fields`, `PUT …/:fieldId`,
  `…/send-to-trash`, `…/restore`; no detalhe do registro, aba "Grupos" com a sub-tabela
  (`group-rows-table`), "Adicionar item" (`group-row-form-dialog`, `group-row-submit-btn`) e
  remover ("Remover este item?", `group-row-delete-btn`); campo marcado aparece na lista
  geral.
- **Negativos**: texto de ajuda cita um menu "Gerenciar grupo de campos" que nao existe
  (`field-form-create.tsx:366`, `baixa`).

#### 2.14. Registros (`ROW-*`)

Rotas: `/tables/:slug` (lista), `/tables/:slug/row` (criar; com `?_id=&mode=view|edit` e o
detalhe/edicao), `/tables/:slug/:rowSlug` (link amigavel → `GET .../rows/by-slug/:rowSlug` →
`replace` para `row?_id=..&mode=view`). Arquivos: `R/tables/$slug/row/index.tsx`,
`TC/row-detail.tsx`, `TC/row-detail-view.tsx`, `TC/row-auto-save-form.tsx`, `src/components/common/dynamic-field/*`,
`TC/table-cells/*`, `TC/relationship-management/*`, `TC/row-bulk-actions-bar.tsx`,
`TC/bulk-edit-field-dialog.tsx`, `TC/import-csv-dialog.tsx`, `TC/file-batch/*`,
`TC/empty-trash-dialog.tsx`. Endpoints: criar `POST /tables/:slug/rows` (M:1910), auto-save
`PATCH /tables/:slug/rows/auto-save[?_id=]` (M:1880-1897), salvar `PUT /tables/:slug/rows/:id`
(M:1954), descartar `DELETE /tables/:slug/rows/:id` (M:1933), lista `GET
/tables/:slug/rows/paginated`.

##### ROW-01 — Criar registro com todos os tipos (rascunho → salvar)

- **Ator**: `master` · **Tabela**: `e2e-todos-campos`.
- **Passos**: botao "Registro" (sem test-id; `getByRole('button', { name: 'Registro' })`) →
  `/tables/e2e-todos-campos/row` ("Novo registro", `create-row-page`, form
  `auto-save-row-form`, campos em `create-row-fields`). Preencher: `table-row-text-input`
  (texto, placeholder `Digite <rótulo>`), inteiro, e-mail, CPF (`table-row-masked-input`),
  `table-row-textarea`, `table-row-rich-text`, `table-row-dropdown` (status e tags,
  incluindo `Criar "<x>"` se permitido), `table-row-date-input` (placeholder do formato,
  ex. `DD/MM/YYYY`), arquivo (ROW-05), `table-row-relationship` (ROW-06),
  `table-row-category`, `table-row-user-select`, `table-row-user-group`. Tab para sair de
  cada campo. "Salvar".
- **Verificar**: ao abrir a tela, **um** `PATCH .../rows/auto-save` sem `_id` (rascunho
  antecipado, `row-auto-save-form.tsx:411-419`); a cada blur, `PATCH .../auto-save?_id=<id>`
  com debounce; indicador (`auto-save-status.tsx`) "Salvando…" → "Salvo agora mesmo";
  badge "Rascunho"; "Salvar" → `PUT /tables/:slug/rows/:id`; volta a lista com a linha
  nova **sem F5**; abrir mostra cada valor no formato certo (data no formato do campo,
  dropdown como chip, usuario pelo nome, HTML renderizado); REACTION/EVALUATION/FIELD_GROUP
  nao aparecem no form.
- **Negativos**: (a) "Salvar" com `texto` (obrigatorio) vazio → `<rótulo> é obrigatório` e
  indicador "Rascunho: campos obrigatórios faltando"; (b) e-mail invalido, CPF invalido
  (validacoes do campo) → mensagem no campo; (c) validacao so do servidor ("Valor único")
  → 422 mapeado de volta ao campo; (d) duplo clique em "Salvar" → um `PUT`; (e) editar dois
  campos em sequencia rapida e sair da tela logo depois → **os dois** gravados (flush no
  unmount); (f) em modo edicao, o indicador inicial diz "Novo registro"
  (`auto-save-status.tsx:38-40`, `baixa`); (g) upload em andamento: o indicador pode dizer
  "Salvo" sem ter salvo (`row-auto-save-form.tsx:338` + `use-auto-save.ts:74-79`) — `media`.
- **Coletar**: requisicoes de auto-save duplicadas por blur (mais de uma por campo) = `dup-request`.

##### ROW-02 — Rascunho: descartar e manter

- **Passos**: abrir "Registro"; preencher so um campo nao obrigatorio; "Cancelar" (ou a seta
  de voltar do cabecalho).
- **Verificar**: AlertDialog "Descartar este rascunho?" / "O registro foi salvo como rascunho
  e ainda não foi concluído. Descartar apaga o que já foi preenchido."; "Manter rascunho" →
  volta a lista e o rascunho aparece com badge "Rascunho"; repetir e "Descartar" → `DELETE
/tables/:slug/rows/:id` e a linha nao existe (API).
- **Negativos**: (a) usuario sem `REMOVE_ROW` descartando: a mutacao falha e o dialog fica
  preso (`row-auto-save-form.tsx:562-568`, `media`); (b) Back do navegador nao abre o dialog
  (documentado) — o rascunho fica; registre como comportamento; (c) rascunho aberto por
  outro usuario abre em modo leitura (so o criador edita, `row-detail.tsx:90-104`).

##### ROW-03 — Detalhe, edicao, reeditar

- **Passos**: clicar numa linha → `row?_id=..&mode=view` (`row-detail-page`, titulo = campo
  titulo ou "Detalhes do registro"); abas "Relacionamentos", "Grupos"; `row-edit-btn`
  "Editar" (titulo "Editar registro") → mudar 3 campos → Tab → "Salvar"; "Editar" de novo.
- **Verificar**: `GET /rows/preview?_id=` (loader), `GET /tables/:slug`, `GET /rows/:id`;
  edicao mostra os valores salvos; lista reflete sem F5; `mode=edit` direto na URL abre a
  edicao; "Voltar" volta para a lista **com a pagina/filtro de antes**.
- **Negativos**: (a) limpar um campo de texto que tem valor padrao e salvar grava **vazio**,
  nao o padrao; (b) id inexistente → "Houve um erro ao buscar dados do registro" ou 404
  tratado; (c) `t-viewer` nao ve "Editar".

##### ROW-04 — Compartilhar link do registro

- **Passos**: `context.grantPermissions(['clipboard-read','clipboard-write'])`; no detalhe,
  `row-share-btn` (sr-only "Compartilhar"); ler a area de transferencia; abrir o link num
  contexto de **outro** usuario (`registered`) com **outro** ambiente ativo.
- **Verificar**: toast (info) "Link do registro copiado"; URL contem `/w/<WS_A>/tables/...`
  (`lib/share.ts:12-17`); com "Campo para slug da URL" configurado, formato
  `/w/<ws>/tables/<slug>/<rowSlug>`, senao `.../row?_id=<id>&mode=view`; o link troca o
  ambiente e abre o registro certo; o `<head>` do link (preview) tem `og:title` do registro
  (`R/w/$workspace/$.tsx` loader).
- **Negativos**: (a) **plugin "Copiar link"** (`plugin-copy-record-link`, menu "Ações") gera
  URL **sem** `/w/<ws>` (`extensions/core/plugins/copy-record-link/index.tsx:22-31`) — abrir
  o link com outro ambiente ativo da `TABLE_NOT_FOUND` (achado `alta`, ja confirmado na
  leitura); (b) clipboard negado → "Não foi possível copiar" / "O navegador recusou o acesso
  à área de transferência.".

##### ROW-05 — Upload de arquivo (multipart, progresso, remover, reabrir)

- **Campo**: `arquivo` e `anexos` (`table-row-file-upload`, `file-upload-with-storage`).
- **Passos**: `setInputFiles` com `grande.bin` (12 MB, precisa estar nas extensoes aceitas e
  com limite ≥ 12 MB — ajuste em `SET-06` e restaure) e `pequeno.png`; observar progresso;
  remover um (X sem rotulo) antes de salvar; salvar; reabrir em edicao.
- **Verificar**: `POST /files` (metadados) → varios `PUT /storage/uploads/:uploadId/parts/:n`
  (ate 4 em paralelo) → `POST /files/:id/complete`; "Salvar" desabilitado durante o envio;
  remover arquivo **novo** chama `DELETE /storage/:id`; remover arquivo **ja salvo** so tira
  do form (confira que o arquivo continua no storage — anote o comportamento); reabrir
  mostra "Carregando arquivos…" e depois os arquivos com nome; download (`GET
/files/:id/download`) baixa o conteudo certo.
- **Negativos**: (a) arquivo repetido → "Arquivo com esse nome já foi adicionado"; (b) acima
  do maximo de arquivos → "Máximo de N arquivos por envio"; (c) extensao nao aceita → "Tipo
  de arquivo não aceito"; (d) acima do tamanho → "Arquivo grande demais" (cada um com
  `"<nome>" foi rejeitado`); (e) **retomada**: comecar o upload de `grande.bin`, `page.reload()`
  no meio, anexar de novo o mesmo arquivo → `GET /files/:id/parts` e so as partes que
  faltam sobem (chave `lcjs:upload:<nome>|<tamanho>|<lastModified>` no localStorage);
  (f) falha de parte (`page.route` 500 no PUT de parte 2 vezes) → retry com backoff e
  sucesso; 4 falhas → toast "Erro ao fazer upload"; (g) textos de leitor de tela em ingles
  "Ready to upload", "Uploading: N% complete", "Upload complete" (`file-upload.tsx:1012-1018`,
  `baixa`); (h) seletor de arquivo alcancavel por Tab ("escolha o arquivo",
  `aria-label="Anexar arquivo"`).

##### ROW-06 — Relacionamentos: vincular, desvincular, reordenar, criar relacionado

- **Tabela**: `e2e-todos-campos.alvo` → `e2e-alvo`.
- **Passos**: detalhe do registro → aba "Relacionamentos" → "Vincular existente" (sheet,
  busca "Buscar…" com debounce 300 ms, "Vincular" por linha) → vincular 3; arrastar
  ("Reordenar") o 3o para o topo; "Remover vínculo" → AlertDialog "Desvincular este
  registro?" / "O registro continua existindo; some apenas o vínculo com este." →
  "Desvincular"; "Criar novo" → sheet "Adicionar item"/"Novo registro em e2e-alvo" →
  "Criar"/"Salvar" → toast "Registro criado". No form (modo "manage"/N:N), o repeater
  inline (`relationship-rows-inline`): "Item N", "Anterior"/"Próxima".
- **Verificar**: `POST /tables/:slug/relationships/:relId/links {side, recordId, otherId}`;
  `PATCH .../links/reorder {items:[{linkId,order}]}`; `DELETE .../links/:linkId`; **a lista
  de vinculos atualiza sem F5** apos cada acao; F5 confirma; o lado inverso (em
  `e2e-alvo`) mostra o vinculo se "espelho" estiver ligado; `onDelete` configurado vale
  (excluir o alvo com "remover os dependentes" apaga; com "bloquear" recusa com mensagem).
- **Negativos**: (a) **suspeita forte**: nenhum handler invalida a query de links
  (`relationship-rows-data-table.tsx:141-156`, `relationship-rows-inline.tsx:207-218,261-265`,
  `relationship-select-existing-sheet.tsx:136-146`) — vinculado nao aparece, desvinculado
  continua, "Vincular" continua oferecido (`alta`); (b) o dialog de desvincular fecha antes
  da resposta e todos os botoes de desvincular desabilitam juntos (`:433-436`); (c) sheet de
  item presa aberta em erro (`relationship-item-sheet.tsx:236-245`) — force 500 no link;
  (d) lado de cardinalidade 1: combobox simples, sem repetidor (o aviso "Este lado aceita
  apenas um item" saiu no FE-177); o escolhido aparece como placeholder do combobox; (e) desvincular o ultimo vinculo de campo obrigatorio → toast "Campo obrigatório"
  / "Vincule outro registro antes de desvincular este." (inline, sem confirmacao); (f)
  anonimo sem registro salvo → "Salve o registro para adicionar <rótulo>."; (g) vinculos
  alem da 1a pagina mostram "-" em todas as colunas (`:105-125`, suspeita).

##### ROW-07 — Reacao e avaliacao atualizam a celula

- **Passos**: na lista (`reaction-cell`) clicar polegar para cima; na avaliacao
  (`evaluation-cell`) clicar `aria-label="Avaliar com nota 4"`; como outro usuario, nota 2.
- **Verificar**: `POST .../rows/:id/reaction {field, type}` e `.../evaluation {field, value}`;
  **a contagem/media muda na celula sem F5** (depois da resposta — nao e otimista); media
  "3.0" com as duas notas; F5 mantem.
- **Negativos**: (a) duplo clique rapido manda **2** requisicoes (botoes nao desabilitam
  durante o pendente) — `media`; (b) hover da avaliacao nao mostra previa
  (`table-row-evaluation-cell.tsx:161-175`, `baixa`); (c) botoes de reacao sem `aria-label`
  (`baixa`, a11y).

##### ROW-08 — Lixeira (UPDATE_ROW) × exclusao definitiva (REMOVE_ROW)

- **Tabela**: `e2e-lixeira`.
- **Passos**: menu "Ações" da linha → "Enviar para lixeira" → AlertDialog "Enviar para
  lixeira" / "Ao confirmar essa ação, o registro será enviado para a lixeira." → "Confirmar";
  `trash-toggle-btn` "Ver lixeira" (URL `trashed=true`, `perPage=50`); "Restaurar" →
  "Restaurar da lixeira"; na lixeira, "Excluir permanentemente" →
  `delete-row-singular-dialog` (lista) / `delete-row-dialog` (detalhe) com captcha; no
  detalhe de um registro na lixeira: aviso "Este registro está na lixeira".
- **Verificar**: `PATCH /rows/:id/trash` → toast "Registro enviado para lixeira."; `PATCH
.../restore` → "Registro restaurado."; `DELETE /rows/:id` → "Registro excluído
  permanentemente."; listas atualizam sem F5.
- **Permissoes**: usuario com `UPDATE_ROW` e sem `REMOVE_ROW` ve lixeira/restaurar e **nao**
  ve excluir definitivo nem "Esvaziar lixeira"; com `REMOVE_ROW` e sem `UPDATE_ROW`: sem
  barra de lote e sem "Ver lixeira", mas `goto('?trashed=true')` mostra "Esvaziar lixeira"
  funcionando (`table-view.tsx:490-493`, inconsistencia `media`).
- **Negativos**: force 500 no trash/restore/delete: **sem `onError`** (`table-list-view.tsx`,
  `row-detail-view.tsx`, `row-bulk-actions-bar.tsx`) — usuario sem retorno (`media`).

##### ROW-09 — Acoes em lote, edicao em massa, esvaziar lixeira

- **Passos**: selecionar 3 ("Selecionar registro {id}") → "3 registros selecionados";
  "Editar campo" (`bulk-edit-field-btn`) → "Editar campo em massa" → `bulk-edit-field-select`
  ("Selecione o campo") = status → valor "Fechado" → `bulk-edit-submit-btn` "Aplicar";
  repetir com valor vazio → segunda confirmacao `Limpar em 3 registros`; "Enviar para
  lixeira" → "Enviar registros para a lixeira"; "Ver lixeira" → "Restaurar" → "Restaurar
  registros da lixeira"; "Excluir permanentemente" (`bulk-delete-rows-dialog`); "Esvaziar
  lixeira" (`empty-trash-rows-dialog`).
- **Verificar**: `PATCH /rows/bulk-update {ids,data}` → "3 registros atualizados.";
  `bulk-trash` → "3 registros enviados para lixeira."; `bulk-restore` → "3 registros
  restaurados."; `DELETE /rows/bulk-delete` → "N registros excluídos permanentemente.";
  `DELETE /rows/empty-trash` → "Lixeira esvaziada." / "N registros excluídos
  permanentemente".
- **Negativos**: (a) **edicao em massa nao atualiza a lista** (`bulk-edit-field-dialog.tsx:237-255`
  sem invalidacao) — valores antigos ate F5 (`media`); (b) so TEXT_SHORT, DATE, DROPDOWN,
  CATEGORY, USER, USER_GROUP sao editaveis em massa; (c) falha parcial → "N registros não
  puderam ser atualizados".

##### ROW-10 — Exportar e importar CSV com progresso

- **Passos**: `table-rows-csv-btn` "CSV" → `table-rows-csv-export` "Exportar" com filtro
  ativo; `table-rows-csv-import` "Importar" → dialog "Importar CSV": "Baixar Template"
  (`GET .../rows/imports/csv/template`), "Arquivo CSV" (`#csv-file-input`) = `import.csv` →
  "Importar" ("Importando…").
- **Verificar**: export: `GET /tables/:slug/rows/exports/csv?<filtros sem page/perPage>`,
  download com nome do `Content-Disposition` (ou `tabela-<slug>.csv`), linhas = filtro;
  import: `POST .../rows/imports/csv` (multipart) → `jobId` → progresso "x / y linhas" + %
  (socket `/csv-import`) → toast "Importação concluída." / "N linhas importadas, N
  ignoradas."; linhas novas na lista sem F5.
- **Negativos**: (a) a mensagem inline "Importação concluída." nunca aparece, so o toast
  (`import-csv-dialog.tsx:74-78,194`, `baixa`); (b) durante o upload o rodape fica sem botao
  (`:208-229`); (c) erro do servidor substituido por "Erro ao iniciar importação. Tente
  novamente." (`:113-116`); (d) falha no template = promessa rejeitada sem toast (`:120`,
  `pageerror`); (e) usuario so com `CREATE_ROW` (sem VIEW_ROW) nao ve "Importar" porque o
  dropdown CSV exige VIEW_ROW (`table-view.tsx:496-516`); (f) o gatilho do dialog e um botao
  vazio sem nome (a11y).

##### ROW-11 — Criar registros a partir de arquivos (lote)

- **Passos**: "Arquivos" (`file-batch-trigger`; input `file-batch-input`) com 3 PNG → dialog
  "Criar registros a partir de arquivos": "Campo do título", "Campo do anexo", titulos
  (`aria-label="Título do registro"`), remover um (`Remover <nome> do lote`) → "Criar 2
  registros"; depois com um `.zip`.
- **Verificar**: "Enviando arquivos…" → "x de y arquivos" → "Todos os registros foram
  criados." → "Concluir"; `POST .../rows/imports/files/commit` (e `/archive` para zip);
  registros com o anexo certo; toast "Registros criados".
- **Negativos**: soltar arquivos demais → "Arquivos demais"; grandes → "Arquivos grandes
  demais"; nenhum aproveitavel → "Nenhum arquivo aproveitável".

##### ROW-12 — Paginacao, filtros e ordenacao na URL

- **Tabela**: `e2e-todos-campos` (30 registros, `perPage=10`).
- **Passos**: `pagination-next-btn` (URL `page=2`), `pagination-last-btn`,
  `pagination-per-page-select` = 20; "Filtros" → `filter-status` = Aberto, `filter-data`
  (datas `data-initial`/`data-final`), `filter-responsavel` → "Pesquisar"; ordenar pela
  coluna (`column-header-texto` → "Decrescente"); F5; Back; copiar a URL e abrir em outro
  contexto logado.
- **Verificar**: URL tem `page`, `perPage`, `status=`, `data-initial=yyyy-MM-dd`,
  `order-texto=desc`; `page=1` e removido da URL; F5 e o link reproduzem **o mesmo**
  resultado; **exatamente uma** `GET .../rows/paginated` por abertura/mudanca (conte as
  requisicoes; duas iguais = `dup-request`, `media`); "Registro" desabilitado enquanto
  carrega.
- **Negativos**: (a) `?search=termo` e removido desta rota (`$slug/index.tsx:41-49`,
  `list-search.ts:96,164`) — a busca do cabecalho nao filtra linhas (`media` se houver
  campo de busca visivel); (b) filtro numerico colado `?inteiro=5` e descartado
  (`list-search.ts:164-167`); (c) campo com slug `page`/`search`/`trashed` nunca filtra;
  (d) ordenar nao volta para a pagina 1 (comportamento a registrar).

##### ROW-13 — Plugins no menu de acoes do registro

- **Pre**: extensoes ativas (`EXT-01`).
- **Passos**: menu "Ações" da linha → "Registrar IP" (`plugin-register-ip`) com **duplo
  clique**; "Copiar link" (`plugin-copy-record-link`); na barra da tabela, "Imprimir <tabela>"
  (`plugin-print-table`, stub `window.print`).
- **Verificar**: **um** `POST /plugins/register-ip/:slug/:rowId` (guarda `isPending` +
  `disabled`); toast "IP registrado" / "IP x gravado no registro."; o valor do IP aparece
  na celula — **suspeita**: so depois de F5 (sem invalidacao, `mutations.ts:3898`,
  `media`).
- **Negativos**: (a) usuario so leitura na **lista** nao ve a coluna de acoes, logo nem os
  plugins (`table-list-view.tsx:348,381`); (b) plugin fora do escopo de tabela configurado
  (`EXT-02`) nao aparece; (c) anonimo nao ve plugins.

##### ROW-14 — Link amigavel e link por id

- **Passos**: configurar "Campo para slug da URL de registro" = `texto` (TBL-07); abrir
  `/tables/e2e-todos-campos/<slug-do-registro>`; e um slug inexistente.
- **Verificar**: `GET .../rows/by-slug/:rowSlug` → `replace` para `row?_id=..&mode=view`;
  Back nao volta para o link amigavel em loop; inexistente → 404 tratado ("Página não
  encontrada" ou erro de registro), sem "Algo deu errado".

#### 2.15. As 9 visualizacoes (`VIEW-<ESTILO>-*`)

Todas em `TC/table-views/table-<x>-view.tsx`, carregadas com `React.lazy` em
`TC/table-view.tsx:97-176`. O estilo exibido vem de `table.style` (seletor "Exibição" →
`PUT /tables/:slug`; falha → toast "Erro ao atualizar estilo da tabela"). KANBAN, DOCUMENT,
FORUM, CALENDAR e GANTT pedem `page=1&perPage=100` e escondem a paginacao. Para **cada**
estilo, o teste base `VIEW-<ESTILO>-01` faz: abrir a tabela de fixture → container
`table-<x>-view` visivel → `a11y('<estilo>')` → nenhum erro coletado → trocar o estilo pelo
seletor "Exibição" para outro e voltar (URL nao muda, dados continuam) → F5.

##### VIEW-LIST-01 — Lista: render, abrir, teclado, largura

- **Tabela**: `e2e-todos-campos`.
- **Passos**: `table-list-view`; clicar numa linha → `/row?_id=`; foco na tabela e setas/
  Enter/Espaco/Home/End/Esc (`src/hooks/use-table-keyboard-navigation.ts:50-101`); arrastar
  `resize-handle` de uma coluna (+80 px), duplo clique volta; "Colunas" (`column-toggle-btn`)
  → esconder uma (`column-toggle-<id>`); clicar no titulo da coluna (quem pode editar campo)
  vai para a edicao do campo; `aria-label="Novo campo"` no cabecalho.
- **Verificar**: largura persiste no F5 (localStorage `dt:list-view:<slug>`); coluna nova
  (campo criado) ou reexibida ganha largura coerente; vazio "Nenhum registro encontrado";
  rascunhos com badge "Rascunho".
- **Negativos**: sem permissao de linha, a linha tem `aria-label="Abrir registro"`;
  virtualizacao com 100+ linhas: rolar e abrir a ultima.

##### VIEW-GALLERY-01 — Galeria

- **Tabela**: `e2e-galeria`. **Passos**: cartoes com capa (FILE), titulo, descricao; "Ver
  detalhes" abre o registro (o cartao em si nao e clicavel); cartao tracejado "Registro"
  cria. **Verificar**: "sem imagem"/"Sem título" nos registros sem capa/titulo.
- **Negativos**: tabela sem registros → **tela em branco, sem estado vazio**
  (grid/card/mosaic, `baixa`).

##### VIEW-CARD-01 / VIEW-MOSAIC-01 — Card e Mosaico

- **Tabelas**: `e2e-card`, `e2e-mosaico`. **Passos**: o `<article tabIndex=0>` abre o registro
  no clique e com Enter/Espaco; checkbox de selecao (com `UPDATE_ROW`); menu "Ações"
  ("Visualizar", "Editar"). **Verificar**: nao ha botao de criar dentro da visao — o
  "Registro" do cabecalho cria; campos vem do "Campos do Layout" (TBL-07) com fallback no
  1o campo de cada tipo; trocar a capa no layout reflete sem F5.

##### VIEW-DOCUMENT-01 — Documento: arvore, secoes, painel

- **Tabela**: `e2e-documento` (`TC/document/*`).
- **Passos**: "Adicionar seção na raiz" → dialog "Nova seção" ("Criar seção na raiz.",
  "Nome da seção", `document-add-btn` "Criar"); na arvore: "Expandir"/"Recolher",
  "Adicionar sub-item", menu "Ações da seção" → "Renomear" / "Criar subseção" / "Criar
  artigo" / "Excluir"; duplo clique renomeia (Enter salva, Esc cancela); arrastar item
  ("Arrastar item") e por teclado; separador `role="separator"` `aria-label="Redimensionar
painel lateral"` com ArrowRight/ArrowLeft (±16 px), Home (180), End (600) e
  `aria-valuenow`; "Recolher painel"/"Expandir painel"; "Todas"; "Adicionar registro nesta
  seção" (→ `/row?category=`); "Editar registro"; "Imprimir / salvar em PDF"; `nav
aria-label="Sumário"`.
- **Verificar**: `POST /tables/:slug/fields/:fid/category` → "Seção criada"; `DELETE
.../category/:cid` → AlertDialog "Excluir seção" → "Seção excluída"; renomear/reordenar =
  `PUT` do campo; "{n} de {total}", "Filtro:", "Nenhum registro encontrado para este
  filtro."; registro criado pela secao ja vem com a categoria.
- **Negativos**: (a) renomear/reordenar manda `showInList/showInForm/showInDetail` e omite
  `permissions` (`document-sidebar.tsx`) — depois de renomear, confira pela API que as
  permissoes/visibilidade do campo CATEGORY nao mudaram (`alta` se mudarem); (b) tabela
  DOCUMENT sem CATEGORY (criada por TBL-01e) nao pode quebrar (`table-document-view.tsx:244`).

##### VIEW-KANBAN-01 — Kanban: render sem efeitos colaterais

- **Tabela**: `e2e-kanban` (`TC/kanban/*`, `lib/kanban-helpers.ts`).
- **Passos**: abrir como `t-viewer`/`registered` (sem CREATE_FIELD) e como `master`.
- **Verificar**: colunas = opcoes de `lista` + "Sem lista" (nao arrastavel); cartoes com
  titulo, "Início:", "Venc.:", "Progresso {n}%", "Rascunho".
- **Negativos**: **abrir o quadro como quem pode criar campo cria o campo "Data de início"
  no servidor** (`table-kanban-view.tsx:447-492`, toast "Campo Data de início criado") —
  **visualizar nao pode alterar a tabela** (`alta`); como leitor, nenhuma requisicao de
  escrita pode sair ao abrir (conte `POST|PUT|PATCH|DELETE`).

##### VIEW-KANBAN-02 — Criar card e lista

- **Passos**: "Adicionar card" numa coluna → dialog "Novo card" ("Adicionar em {lista}"):
  titulo, "Nova tarefa" + "Adicionar" (Enter adiciona), "Campos adicionais" →
  `kanban-create-card-btn` "Criar card"; "Adicionar outra lista" → dialog "Adicionar lista"
  ("Crie uma nova coluna no kanban.", "Nome" `Ex: Revisão`, "Cor") → `kanban-add-list-btn`
  "Adicionar".
- **Verificar**: `POST rows` → toast "Card criado" e cartao na coluna certa sem F5; `PUT
/tables/:slug/fields/:fieldId` → "Lista adicionada" e coluna nova.
- **Negativos**: sem campo DROPDOWN, "Adicionar outra lista" desabilitado; nome vazio.

##### VIEW-KANBAN-03 — Arrastar card entre listas e reordenar

- **Passos**: arrastar card de "A fazer" para "Fazendo" com mouse (`page.mouse` com passos
  intermediarios — o `PointerSensor` exige 10 px); reordenar dentro da coluna; teclado:
  foco no botao `aria-label="Arrastar card"`, Espaco, setas, Espaco; arrastar coluna
  (`aria-label="Arrastar lista"`).
- **Verificar**: mover = `PUT rows/:id {lista:[id]}`; ordem = `PATCH
/tables/:slug/rows/reorder {field, items:[{_id,order}]}`; 1o arraste cria/trava o campo
  "Ordem Kanban" (`ordem-kanban`) — registre como efeito colateral; F5 mantem coluna e
  ordem; coluna movida = `PUT field`.
- **Negativos**: (a) Enter/Espaco em "Abrir …", nos botoes de data ou em "Editar membros"
  **inicia arraste** em vez de clicar (`kanban-card.tsx:286`, sem activator — `media`, a11y);
  (b) sem `sortableKeyboardCoordinates` o arraste por teclado pode nao funcionar — registre;
  (c) erro 500 no reorder → toast "Erro ao reordenar cards" e o cartao volta.

##### VIEW-KANBAN-04 — Dialog do card: descricao, tarefas, comentarios, mencoes, membros, datas

- **Passos**: abrir (`aria-label="Abrir {title}"` ou `?rowId=` na URL); dialog nao modal:
  titulo (botao), "Descrição" (Enter/Espaco edita), "Tarefas" (checkbox sim/nao, duplo clique
  edita, Enter/blur salva, Esc descarta, `aria-label="Excluir tarefa"`, "Nova tarefa" +
  "Adicionar"), "Comentários" ("Escreva um comentário" → digitar `Olá @regi` → escolher na
  lista de mencao → esperar 400 ms → `kanban-comment-submit-btn` "Enviar comentário";
  "Editar"/"Excluir" comentario), "Anexos"; lateral "Adicionar ao card": "Membros", "Data de
  início", "Data do vencimento", "Lista"; acoes `kanban-view-btn` "Visualizar",
  `kanban-edit-btn` "Editar", "Cancelar inscrição", `kanban-duplicate-btn` "Duplicar",
  `kanban-delete-btn` "Excluir" → AlertDialog "Enviar o card para a lixeira?" / "O card sai
  do quadro. Dá para restaurá-lo pela lixeira da tabela." → "Excluir"; item de grupo
  "Remover este item?" (`group-row-delete-btn`, `DELETE .../groups/:group/:itemId`); "Fechar".
- **Verificar**: cada mudanca = `PUT rows/:id` (salva ao clicar fora do campo) → toast
  "Registro atualizado"; progresso recalcula ao marcar tarefa; comentario aparece com a
  mencao (`span.mention[data-id]`, `data-testid="mention"`) e gera notificacao para o
  mencionado (`NOTIF-02`); "Card duplicado", "Card excluído" (`PATCH rows/:id/trash`); card
  some do quadro e aparece na lixeira da tabela.
- **Negativos**: (a) clicar "Enviar comentário" < 300 ms depois de digitar manda o texto
  antigo (`kanban-row-comments.tsx:221-232`, `media`) — teste o caso rapido de proposito;
  (b) "Excluir" comentario sem confirmacao (`baixa`); (c) "Membros" e "Data de início"
  duplicados; "Data do vencimento" vs "Data de vencimento" (`baixa`); (d) marcar tarefa com o
  card ainda carregando → toast "Tarefas ainda carregando".

##### VIEW-KANBAN-05 — Configurar lista e transferir cards

- **Passos**: titulo da coluna (`title="Configurar lista"`) → "Nome", "Cor da lista",
  "Ordenar por" ("Ordem manual"/campo), "Direção" ("Ascendente (A-Z, 0-9)"/"Descendente
  (Z-A, 9-0)") → "Salvar" (Enter salva) → "Lista atualizada"; menu `aria-label="Ações da
lista {label}"` → "Transferir cards" (desabilitado em coluna vazia) → dialog "Transferir
  cards" → destino.
- **Verificar**: `PATCH /tables/:slug/rows/bulk-move-list {from,to}` → "Cards transferidos";
  todos os cartoes mudam sem F5; "Não há outra lista para onde transferir." com uma lista so.

##### VIEW-FORUM-01 — Canais

- **Tabela**: `e2e-forum` (`TC/forum/*`). Cada registro e um canal.
- **Passos**: sidebar "Canais"; "Adicionar canal" (so dono/owner/admin) → dialog "Novo
  canal" (`forum-create-channel-dialog`): "Nome do canal", "Descrição (opcional)", "Público"/
  "Privado", "Selecione membros" → "Criar"; "Editar canal" (`forum-edit-channel-dialog`) →
  "Salvar"; "Excluir canal" → "Excluir {nome}?" (`forum-delete-channel-dialog`) → "Excluir
  canal"; "Ocultar sidebar"/"Mostrar sidebar".
- **Verificar**: toasts "Canal criado", "Canal atualizado"; canal privado com cadeado e so
  visivel a membros; excluir = `DELETE rows/:id` (definitivo).
- **Negativos**: (a) excluir canal com erro: sem try/catch/toast e o toast fala "editar"
  (`table-forum-view.tsx:1041-1060`); (b) editar canal de outro → "Apenas o criador pode
  editar este canal"; (c) **botoes "Editar canal"/"Excluir canal" aninhados dentro do
  `<button>` do canal** (`forum-sidebar.tsx` ~114/147/158) — HTML invalido; procure aviso de
  hidratacao no console (`media`); (d) `registered` sem perfil de dono nao ve "Adicionar canal".

##### VIEW-FORUM-02 — Mensagens, respostas, reacoes, anexos

- **Passos**: selecionar canal; abas "Mensagens"/"Documentos"; compositor (editor rico):
  digitar e `forum-send-btn` "Enviar" (Enter **nao** envia); "Responder" → "Respondendo a …"
  → "Cancelar"/enviar; anexar 2 arquivos (max 5, "Remover anexo"; "Enviar" desabilitado no
  upload); "Editar mensagem" → "Salvar"; reagir 👍 e ❤️; "Excluir mensagem" → "Excluir esta
  mensagem?" (`forum-delete-message-dialog`) → "Excluir mensagem"; alternar
  "Compositor embaixo"/"Compositor ao lado" (persistido em `forum-composer-layout`).
- **Verificar**: `POST /tables/:slug/rows/:id/forum/messages {text,mentions,attachments,replyTo}`;
  `PUT …/messages/:mid`; `DELETE …/messages/:mid`; a mensagem aparece sem F5; anexos na aba
  "Documentos"; **reacao so muda depois da resposta** do servidor e a contagem bate.
- **Negativos**: (a) mensagem vazia → "Escreva uma mensagem ou adicione um anexo"; (b) nao
  membro de canal privado → "Apenas membros deste canal podem enviar mensagens"; (c) **reacao
  regrava o array inteiro** (`PUT rows/:id`, `table-forum-view.tsx:1121-1134,1259-1289`):
  dois contextos — A reage enquanto B envia mensagem entre dois pollings (5 s) — a mensagem
  de B pode sumir (`critica` se perder dado); (d) erro ao excluir → "Erro ao excluir mensagem".

##### VIEW-FORUM-03 — Foco

- **Verificar**: abrir a tela: o compositor recebe foco (autofocus) — **o roteiro anterior
  exigia que NAO jogasse o foco no campo ao abrir**; registre o comportamento atual e se ele
  atrapalha o leitor de tela (anuncio da pagina pulado); trocar de canal, responder, editar e
  enviar devolvem o foco ao compositor (mas nao a 1a selecao automatica, `:297-305`).

##### VIEW-FORUM-04 — Mencoes e isolamento de mencao

- **Passos**: `master` escreve `@registered` num canal de `e2e-forum`; `registered` abre o
  sino → notificacao → leva a `?channelId=&messageId=`; o botao "Mencionado • {data}" pula
  para a mensagem; criar uma **segunda** tabela forum (clone de `e2e-forum`) e mencionar la.
- **Verificar**: `PUT …/:mid/mention-read` ao ler; badge de mencao do canal (ate "99+") zera;
  **ler a mencao numa tabela nao marca a da outra**. O badge do `registered` vem de
  `GET /tables/:slug/forum/mentions/unread` (contagem no servidor): a listagem esconde o grupo
  `mensagens` no contexto `list` de quem nao e privilegiado (FE-135).

##### VIEW-CALENDAR-01 — Calendario: modos e navegacao

- **Tabela**: `e2e-calendario` (`TC/calendar/*`, `lib/calendar-helpers.ts`).
- **Passos**: modos "Agenda", "Mês", "Semana" (padrao semana; agenda no mobile; semana
  comeca na segunda); "Hoje" (`calendar-today-btn`), "Período anterior"/"Próximo período"
  (`calendar-prev-btn`/`calendar-next-btn`); titulo → popover "Selecionar mês e ano"/
  "Selecionar semana" → "Aplicar".
- **Verificar**: eventos no dia/hora certos no fuso `America/Sao_Paulo`; o intervalo "Até"
  **inclui** o dia final (evento que termina no ultimo dia aparece); "+N mais" no mes com >3
  eventos.
- **Negativos**: (a) "+N mais" nao e clicavel — eventos alem do 3o inacessiveis no modo mes
  (`calendar-month-view.tsx:~119-122`, `media`); (b) nao ha arrastar evento nem clicar no
  dia para criar (documentado — se o usuario/roteiro espera, registre como `info`);
  (c) sem os campos obrigatorios: "Campos obrigatórios do template Calendário não
  encontrados…".

##### VIEW-CALENDAR-02 — Criar, editar, excluir agendamento

- **Passos**: "Novo agendamento" → dialog: "Título" (`Ex: Reunião com equipe`), "Cor",
  "Descrição", "Início"/"Término" (`datetime-local`), "Lembretes" + "Adicionar", "Campos
  adicionais" → `calendar-event-submit-btn` "Criar"; clicar no evento → mudar horario →
  "Salvar"; "Abrir registro"; "Excluir" → "Excluir {título}?" → `calendar-delete-btn`
  "Excluir agendamento".
- **Verificar**: toasts "Agendamento criado com sucesso", "…atualizado…", "…excluído…"; o
  evento muda de posicao sem F5 (mover datas = editar no dialog); excluir e `DELETE`
  definitivo.
- **Negativos**: termino antes do inicio → mensagem; excluir sem estado pendente
  (`table-calendar-view.tsx:365`) — duplo clique em excluir.

##### VIEW-GANTT-01 — Gantt: barras, mover datas, criar

- **Tabela**: `e2e-gantt` (`TC/gantt/*`).
- **Passos**: zoom "Dia"/"Semana"/"Mês"; "Hoje", periodo anterior/proximo; "Filtros" ("Status:",
  "Membro:", "Limpar"); barra (`gantt-bar`, `role=button`, Enter/Espaco abre o
  `KanbanRowDialog`); arrastar a barra inteira +3 dias; arrastar a borda direita +2 dias;
  arrastar verticalmente para outro grupo; arrastar numa linha vazia existente cria "Nova
  tarefa".
- **Verificar**: cada movimento = `PUT rows/:id` e datas novas no dialog/F5; "Tarefa criada"
  (`POST rows`); setas de dependencia (`depende-de`); tooltip "Em atraso".
- **Negativos**: (a) **com a timeline rolada horizontalmente**, criar tarefa grava datas
  erradas (`gantt-hooks.ts:236` soma `scrollLeft` duas vezes, `alta`); (b) erro no `PUT` nao
  desfaz a barra (sem rollback, `table-gantt-view.tsx:364-374`); (c) nao da para criar em
  tabela/grupo vazio (`:610`); (d) mover datas so com mouse — sem alternativa por teclado
  (a11y, `media`); (e) sem `data-de-inicio`/`data-de-vencimento` todas as barras "Sem datas".

#### 2.16. Editor rico (`RTE-*`)

Componente `src/components/common/rich-editor/*` (Tiptap). Usado em: campo TEXT_LONG
"Editor rico" (`table-row-rich-text`), pagina de menu, compositor do forum, comentarios do
kanban, valor padrao de campo.

##### RTE-01 — Ctrl+B negrita e nao fecha a sidebar

- **Passos**: em `ROW-01`, clicar no `rich-editor` (`[contenteditable]`), digitar `teste`,
  selecionar (Shift+Home), `Control+b`; fora do editor (foco no body) `Control+b`.
- **Verificar**: dentro: texto em `<strong>` e a sidebar **continua** aberta
  (`lib/sidebar-shortcut.ts:11-20` ignora alvo contenteditable/input/textarea/select); fora:
  a sidebar alterna (`sidebar-trigger-btn`). Repetir em input comum (`table-row-text-input`):
  Ctrl+B nao mexe na sidebar.

##### RTE-02 — Barra de ferramentas e bolhas

- **Passos**: usar cada botao pelo tooltip (hover → texto): "Desfazer", "Refazer", "Negrito",
  "Itálico", "Sublinhado", "Tachado", "Cor do texto", "Destaque", alinhamentos, "Lista com
  marcadores", "Lista numerada", "Imagem", "Tabela" (seletor `aria-label="Tabela {r} x {c}"`),
  "Citação", "Linha divisória", "Link"; titulo ("Parágrafo", "Título 1..3"); bolha de texto,
  de link ("Abrir", "Editar", "Remover link"), de tabela ("Coluna antes"... "Remover tabela"),
  de imagem ("Propriedades", "Remover"); colar/soltar imagem → "Enviando imagem…" →
  "Imagem inserida".
- **Verificar**: salvar o registro e reabrir: formatacao preservada.
- **Negativos**: botoes **sem nome acessivel** (`toolbar-button.tsx:11-31`) — axe acusa
  `button-name` (`baixa`/`media`); abas "Write", "Markdown", "HTML", "Preview" e rodape
  "Markdown is supported" em ingles (`editor.tsx:44-49`, `baixa`).

##### RTE-03 — Link: validacao

- **Passos**: selecionar texto → "Link" → `rich-editor-link-edit`: URL (`type="url"`,
  `https://...`), "Texto (opcional)", "Abrir em nova aba" → "Aplicar"; tentar `javascript:alert(1)`,
  `ftp://x`, `exemplo.com` (sem esquema), `mailto:a@b.com`, `tel:+5511999999999`.
- **Verificar**: http/https/mailto/tel aceitos; esquema inseguro → toast "Use um endereço
  http, https, mailto ou tel"; sem esquema → validacao nativa do navegador (sem toast);
  "Aplicar" desabilitado vazio; o link salvo tem `rel`/`target` coerentes.
- **Negativos**: o popover nao fecha depois de "Aplicar" (`toolbar.tsx:352-390`, `baixa`).

##### RTE-04 — Ida e volta Markdown/HTML/Preview

- **Passos**: no modo Write, formatar (negrito, lista, link, tabela); aba "Markdown" →
  editar o markdown; "Preview"; "Write"; "HTML" (placeholder `<p>HTML aqui…</p>`); salvar e
  reabrir.
- **Verificar**: o conteudo e armazenado como markdown; cada troca de aba preserva as
  edicoes feitas na aba anterior.
- **Negativos**: Write → Preview → Markdown mostra texto **velho**, e Markdown → Preview →
  Write **perde** as edicoes (`editor.tsx:620-676`, `alta`: perda de edicao).

##### RTE-05 — Mencoes

- **Passos**: digitar `@` → lista (`mention-list`, `GET /users/lookup` 10 por pagina),
  setas, Enter; "Carregar mais" (`mention-list-load-more`); termo sem resultado →
  `mention-list-empty` "Nenhum usuário encontrado. Tente outro nome.".
- **Verificar**: `span.mention[data-id]` (`data-testid="mention"`) com o id certo; persiste
  apos salvar.

#### 2.17. Extensoes, modulos, ferramentas, plugins (`EXT-*`, `MOD-*`, `TOOL-*`, `PLG-*`)

Registro de extensoes no frontend: `src/lib/extensions-registry.ts:16` (`import.meta.glob`
de `extensions/*/{plugins,modules,tools}/*/index.tsx`). Slots de plugin
(`components/common/extension-slot/extension-slot.tsx`): `table.actions`,
`table.row.actions`, `table.row.create`, `table.fields.manage`,
`table.field.relationship.config`, `table.filters`. Cada plugin tem ErrorBoundary proprio
com fallback `null`: **plugin que quebra simplesmente some** — por isso procure `pageerror`/
`console` quando um plugin esperado nao aparece.

##### EXT-01 — Oficina de extensoes: listar, filtrar, ligar/desligar

- **Ator**: `master` (e um usuario com `MANAGE_TOOLS` sem ser master). **Tela**:
  `/extensions` (`R/extensions/-components/view.tsx`, `extensions-page`, "Extensões").
- **Passos**: badge `extensions-count-badge` "{filtrado} de {total}"; busca
  `extensions-search-input` ("Buscar por nome, descrição ou pacote…", limpar
  `aria-label="Limpar busca"`); "Tipo:" `extensions-type-plugin|module|tool`; "Status:"
  `extensions-status-all|enabled|disabled`; modo `extensions-view-mode` →
  `extensions-view-table` "Lista" / `extensions-view-gallery` "Galeria"; desligar e religar
  uma (`extension-toggle-<_id>` no cartao, `extension-table-toggle-<_id>` na lista).
- **Verificar**: `GET /extensions`; `PATCH /extensions/:id/toggle` → toast "Extensão
  ativada"/"Extensão desativada"; o efeito aparece **sem F5** onde a extensao atua (plugin
  some do menu de acoes do registro; modulo some de `/e/...`; ferramenta some de `/tools`).
- **Negativos**: (a) vazios "Nenhuma extensão registrada"/"Nenhum resultado"; (b) extensao
  "Indisponível: o manifest não foi encontrado no boot atual" tem o switch desabilitado —
  se estiver **ativa e indisponivel**, nao da para desligar (`extension-card.tsx:123`,
  `media`); (c) `registered` → `goto('/extensions')` redireciona.

##### EXT-02 — Escopo de plugin por tabela e configuracao

- **Passos**: plugin → "Configurar" (`extension-configure-<_id>`, so com `MANAGE_PLUGINS`) →
  sheet "Escopo de {nome}" ("Defina em quais tabelas este plugin deve aparecer."): "Modo"
  "Todas as tabelas"/"Tabelas específicas", "Tabelas" (`#table-scope-tables`) →
  `extension-scope-save-btn` "Salvar"; `core:row-access` abre "Configurar Controle de Acesso
  a Linhas" (`row-access-save-btn`).
- **Verificar**: `PATCH /extensions/:id/table-scope` → "Escopo atualizado" / "O plugin foi
  reconfigurado."; cartao mostra "N tabela(s) selecionada(s)"; o plugin aparece so nas
  tabelas escolhidas (confira em `e2e-todos-campos` e `e2e-alvo`).
- **Negativos**: modo especifico sem tabela → "Salvar" desabilitado.

##### MOD-01 — Modulos em `/e/$package/$id`

- **Passos**: `goto('/e/core/welcome')` (`module-welcome`, "Bem-vindo ao {SYSTEM_NAME}",
  atalhos "Tabelas", "Ferramentas", "Extensões", link "Menus > Criar"); desligar o modulo e
  reabrir; `goto('/e/core/nao-existe')`; `goto('/e/pacote-x/y')`.
- **Verificar**: "Carregando módulo…" e depois o modulo; desligado/inexistente →
  `route-not-found-page` "Página não encontrada" + "Voltar ao início"; titulo da aba "Página não
  encontrada" (com o modulo ativo, o nome dele).
- **Negativos**: modulos nao tem guarda de capacidade no frontend — `registered` abre
  `/e/core/welcome`? registre o que ve (e se a API recusa).

##### MOD-02 — Repositorio de apps

- **Pre**: `SET-04` com a URL do catalogo (precisa de internet; sem ela → bloqueado).
- **Passos**: menu "Repositório" → `/e/core/repository` (`module-repository`, "Repositório de
  Apps"); busca "Buscar app"; chip "Todas"; "Instalar" num app → dialog "Instalando o app.
  Não feche esta janela." → "Concluir".
- **Verificar**: `GET /e/core/repository/apps`; `POST /e/core/repository/install` (jobId,
  socket `/table-import`); toast "{nome} instalado."; tabelas do app aparecem em `/tables`.
- **Negativos**: catalogo fora → "Catálogo indisponível" + "Tentar de novo"; "Nenhum app
  encontrado"; tooltip diz "Requer a capacidade Gerenciar Ferramentas" mas a guarda real e
  `USE_TABLE_IMPORT_EXPORT` (`repository/app-card.tsx:71`, `baixa`).

##### MOD-03 — Cofre de senhas ("senhas")

- **Ator**: usuario com `USE_PASSWORD_VAULT`. **Tela**: `/e/apps/passwords` (`module-passwords`,
  "Senhas").
- **Passos**: "Canais" → "Novo" → dialog "Novo canal" (Nome, Descrição, "Canal privado",
  Membros) → "Criar canal"; "Nova senha" → Título, "Usuário / login", URL, Senha ("Gerar
  senha forte", "Revelar"/"Ocultar"), Anotações → "Criar senha"; "Copiar senha",
  "Copiar usuário"; editar; "Excluir senha" e "Excluir canal" (AlertDialog "Excluir").
- **Verificar**: endpoints `/e/apps/passwords/channels[...]/entries[...]`; senha **nao** vem em
  texto no HTML/SSR nem na lista ate "Revelar"; canal privado invisivel para nao membro
  (segundo contexto); clipboard tem o valor certo.
- **Negativos**: URL `javascript:alert(1)` recusada; toast "Senha copiado" (concordancia,
  `entry-list.tsx:42`, `baixa`); sem a capacidade → acesso negado.

##### MOD-04 — Dashboard de apps

- `goto('/e/apps/dashboard')` (`module-dashboard`): mesmos cartoes do `/dashboard`, mas com
  `GET /e/apps/dashboard/stats` — confira que os numeros batem com a API (contagem real).

##### TOOL-01 — Lista de ferramentas

- **Tela**: `/tools` (`tools-page`, "Ferramentas"): cartao fixo "Importar Schema"
  (`tool-card-schema-import` → `/tables/schema-import`) + `tool-card-<extensionId>` das
  ativas ("Sem descrição" como fallback, rodape `pkg/id`).
- **Negativos**: ferramenta **desligada** continua abrindo em `/tools/<pkg>/<id>` (resolve
  pela lista completa, `R/tools/-components/entry.tsx:13`) e so falha nas chamadas
  (`EXTENSION_NOT_ACTIVE`) — `media` (modulo desligado da 404, ferramenta nao).

##### TOOL-02 — Clonar tabela (ferramenta)

- **Tela**: `/tools/core/clone-table` (`tool-clone-table`, "Clonar Tabela", "Clonar Modelos
  de Tabela"); gate `USE_CLONE_TABLE` + `CREATE_TABLE`, senao "Acesso negado".
- **Passos**: "Modelos base" (2 tabelas); "Transportar dados" (marcar uma); "Prefixo dos
  clones *" (`#clone-table-prefix`, auto "Clone de "); `tools-clone-btn` "Clonar Modelo"
  ("Clonando…").
- **Verificar**: `POST /tools/clone-table {baseTableIds, copyDataTableIds, name}`; toast
  "Tabelas clonadas" / "2 tabelas foram clonadas com sucesso"; so a marcada leva registros;
  com 1 modelo navega para `/tables/<slug>`.
- **Negativos**: prefixo vazio → "Informe o prefixo dos clones"; 41 chars → "O prefixo deve
  ter no máximo 40 caracteres"; `@@` → "Use apenas letras, números, espaço, hífen e
  sublinhado"; previa mostra "prefixo Nome do modelo" (com o espaco que o backend grava);
  repetir o prefixo com 1 modelo cria a copia com sufixo " 2" (a tela manda `baseTableIds`; o
  409 "Nome já existe" e so do `baseTableId` sozinho); extensao desligada → "Ferramenta inativa".

##### TOOL-03 — Importar/Exportar tabela

- **Tela**: `/tools/core/tables-import-export` (`tool-tables-import-export`).
- **Passos**: Exportar (`export-table-section`): tabelas `e2e-todos-campos` (tem relacao com
  `e2e-alvo` fora da selecao) → aviso "Relationships outside the selection" (em ingles,
  `baixa`) → "Exportar mesmo assim"; "Conteúdo" "Estrutura"+"Dados" →
  `export-table-submit-btn` → download JSON; Importar (`import-table-section`, `#import-file`)
  o JSON → resumo ("Arquivo válido", "Exportado por:", "Tabelas:", "Campos:"...) → conflito de
  slug ("Conflitos de slug: nada foi importado", renomear "Nome da tabela") →
  `import-table-submit-btn` → dialog "Importando tabela(s)" com fases "Criando estrutura das
  tabelas", "Importando registros", "Religando relacionamentos", "Finalizando" → "Importação
  concluída" → "Fechar"; CSV (`import-csv-section`): "Baixar Template CSV",
  `#import-csv-file-input`, `import-csv-submit-btn` → "Importação concluída. X linhas
  importadas, Y ignoradas." → "Nova importação".
- **Verificar**: `POST /tools/export-table`, `POST /tools/import-table` (socket
  `/table-import`), tabela importada com registros e relacionamentos religados.
- **Negativos**: JSON qualquer → "Arquivo inválido. O arquivo deve ter sido exportado pela
  plataforma LowCodeJS."; texto nao-JSON → "Erro ao ler o arquivo. Verifique se é um JSON
  válido."; progresso inicial pode se perder (`import-section.tsx:409-412`).

##### TOOL-04 — Gerar dados de teste com progresso

- **Tela**: `/tools/core/generate-test-data` (`tool-generate-test-data`).
- **Passos**: "Tabela alvo" = `e2e-todos-campos`; "Quantidade" (`#gen-quantity`) = 200;
  `estimate-test-data-btn` "Estimar" → caixa `generate-test-data-estimate` ("Estimativa",
  "Tamanho por linha", "Inseridos de verdade", "Simulados"); `generate-test-data-btn`
  "Confirmar e gerar".
- **Verificar**: `POST /tools/generate-test-data/estimate`, `POST /tools/generate-test-data`,
  polling `GET .../status/:jobId` a cada 700 ms; rotulos "Iniciando…", "Gerando
  registros…", "Concluído", "{n}%", "X processados", "Y no total"; toast "Geração
  concluída" / "200 registros gerados."; a tabela tem +200 (API). **Rode numa copia** para
  nao estragar a paginacao das outras specs.
- **Negativos**: "Gerando…" nunca aparece (estimativa limpa desmonta o botao,
  `generate-test-data/index.tsx:207`, `baixa`); quantidade 10^13 aceita sem checagem
  (`:309`) — nao execute, so confira a validacao; falha → "Falha na geração".

##### TOOL-05 — Importar de outra instalacao

- **Tela**: `/tools/core/installation-import` (sem test-ids). Passos "Conexão" / "Tabelas" /
  "Mapeamento". Precisa de um Mongo de origem acessivel (`IMPORT_ALLOW_PRIVATE_SOURCE`); sem
  ele, teste so os negativos e marque o resto como bloqueado.
- **Passos**: "Nova conexão de origem": Nome (`#import-name`), "String de conexão"
  (`#import-url`), "Banco do sistema" → "Testar e salvar"; "Conexões salvas"; tabelas ("Tabela
  na origem / Campos / Registros / Destino", "Criar tabela nova") → "Montar mapeamento";
  "Salvar mapeamento" → "Mapeamento salvo."; "Simular" → "Simulação concluída: nada foi
  gravado"; "Importar" → "Importação iniciada. Job {id}.".
- **Negativos**: string invalida → mensagem clara (nao 500 cru); host privado bloqueado com
  mensagem; "O plano tem pendências".

##### TOOL-06 — BPM Modeler (inclui DMN com `&`)

- **Tela**: `/tools/core/bpm-modeler?view=list|edit|mapping&process=` (gate `USE_BPM_MODELER`).
- **Passos**: `bpm-list` → "Novo Processo" (`bpm-new-btn`) → `bpm-form`: "Título" = `Compras
E2E`; desenhar no `bpmn-canvas` uma tarefa de usuario e uma **regra de negocio** chamada
  `Aprovação & Compra` → "Salvar" → toast "Processo criado" / "Agora mapeie o diagrama em
  tabelas e métodos."; `bpm-go-mapping` → `bpm-mapping` (linhas `bpm-row-<bpmnId>`): na regra
  de negocio, "Decisão" → dialog "Decisão · Aprovação & Compra" com `dmn-canvas` → **o
  editor DMN aparece preenchido (nao em branco)** → "Usar esta decisão"; na tarefa de
  usuario "Formulário" → `form-canvas` → "Usar este formulário"; `bpm-mapping-save`
  "Salvar" → toast "Mapeamento aplicado" ("Tabelas criadas: …"); "Sugerir por IA"
  (`bpm-mapping-suggest`, so com IA); lista: `bpm-actions-<_id>` → "Enviar para lixeira",
  "Restaurar", "Excluir permanentemente".
- **Verificar**: endpoints `/tools/bpm-modeler` (`POST`, `PUT /:id`, `POST /:id/apply`,
  `PATCH /:id/trash|restore`, `DELETE`); tabelas criadas pelo mapeamento existem;
  `emptyDmn()` escapa `& < > " '` (`-empty-diagram.ts:16-38`).
- **Negativos**: XML DMN invalido → editor em branco e "Usar esta decisão" nao faz nada, so
  `console.error` (`-dmn-canvas.tsx:36/47`, `media` — o coletor pega o console);
  "Decisão" sem `disabled` durante o apply (`-mapping-row.tsx:288`) — duplo clique.
- **Coletar**: canvas bpmn-js pesa: capture `performance.memory` se o Chromium passar de
  1,5 GB (anote).

##### TOOL-07 — Transcricao de documentos

- **Tela**: `/tools/core/doc-transcription` (`tool-doc-transcription`), abas "Transcrever"/
  "Configurações". Sem gate de capacidade no frontend (as outras tem — `baixa`/`media`,
  confira se a API recusa um `registered`).
- **Passos**: "Configurações" → "Conexão com a API" ("URL da API", "API Key", "Modelo
  OpenAI" = "Padrão do servidor") → "Salvar" ("Configuração salva"); "Tipos de documento" →
  "Novo tipo" (Nome, "Campos de resposta", "Adicionar campo") → "Tipo de documento salvo";
  remover tipo ("Tipo de documento removido", **sem confirmacao**); "Transcrever" → "Tipo de
  documento", "Arquivo" (`doc.pdf`) → "Transcrever". No form de registro (slot
  `table.row.create`): "Transcrever documento" → "Campos preenchidos".
- **Verificar**: `GET|PATCH /tools/doc-transcription/config`, `POST .../transcribe`. Sem chave
  valida → "Configuração incompleta" (fluxo feliz bloqueado).
- **Negativos**: dois contextos editando tipos ao mesmo tempo sobrescrevem um ao outro
  (array inteiro no `PATCH`, `-config-tab.tsx:519`) — `media`.

##### PLG-01 — Registrar IP (duplo clique registra uma vez) — ver `ROW-13`.

##### PLG-02 — Campos condicionais

- **Passos**: "Configuração" → slot `table.fields.manage` → "Configurar condicionais"
  (`plugin-conditional-fields-config`, so com `UPDATE_TABLE`) → sheet "Campos condicionais":
  "Adicionar regra", "Nome da regra", "Campo controlador" = `situacao`, "Quando o valor for" =
  `Fechado`, "Campos afetados" = `longo` "Ocultar" → "Salvar"; controles
  `conditional-rule-toggle|move-up|move-down|remove|label-<i>`.
- **Verificar**: `PUT /plugins/conditional-fields/tables/:slug/config {rules}` → "Configuração
  salva"; no form de registro, escolher `Fechado` esconde `longo` na hora; outra opcao mostra;
  duas regras contraditorias → "Conflito nas regras"/"Existem conflitos nas regras".
- **Negativos**: **"Salvar" do registro manda o valor do campo escondido**
  (`row-auto-save-form.tsx:497-500`; o auto-save tira) — preencher `longo`, escolher
  `Fechado`, salvar, conferir pela API se `longo` foi gravado (`media`); sem regras, o
  `GET .../runtime` 404 e tratado como "sem regras" (allow).

##### PLG-03 — Dropdown em cascata

- **Pre**: dois relacionamentos em cascata (ex.: Estado → Cidade; crie `e2e-estados` e
  `e2e-cidades` com `estado` RELATIONSHIP).
- **Passos**: editar o campo relacionamento `cidade` → secao "Dropdown em cascata" → "Ativo" →
  "Configurar" → dialog "Configurar atualização de <campo>" → "Filtros da fonte de dados" →
  "Adicionar filtro" → "Salvar configuração".
- **Verificar**: `PUT /plugins/cascade-dropdown/tables/:slug/fields/:fieldId/config` →
  "Configuração salva"; no form, escolher o estado limita as cidades
  (`GET .../parent-options`, `.../child-options`; `table-row-relationship-cascade`); trocar o
  estado limpa a cidade.
- **Negativos**: config incompleta → "Configuração incompleta".

##### PLG-04 — Imprimir tabela

- `plugin-print-table` (sr-only "Imprimir <tabela>") chama `window.print()`: faca
  `page.evaluate(() => { window.print = () => { window.__printed = true } })` antes e confira.

#### 2.18. Assistente IA (`CHAT-*`)

Botao "Assistente" (`chat-trigger-btn`) em `/tables` e dentro de uma tabela; so com
`aiAssistantEnabled` (de `/setting/public`) **e** `MANAGE_CHAT`. Desktop: painel
`chat-sidebar` (estado em localStorage `chat-sidebar-open`); mobile: Sheet "Assistente IA".
Socket padrao `/socket.io` com `auth.workspace` (`src/hooks/use-chat-socket.ts`).

##### CHAT-01 — Disponibilidade

- **Verificar**: IA desligada → sem botao; ligada e usuario sem `MANAGE_CHAT` → sem botao;
  ligada + capacidade → botao. **Suspeita**: liga/desliga so reflete apos F5 (`__root.tsx:72`,
  `baixa`). Painel fechado nao deveria conectar o socket (`chat-sidebar.tsx:142` monta com
  largura 0 — conte conexoes websocket com `page.on('websocket')`, `baixa`).

##### CHAT-02 — Conversa (com chave valida; senao bloqueado)

- **Passos**: abrir; "Conectando..." → boas-vindas ("Ola! Sou o assistente do LowCodeJS…" —
  falta acento, `chat-panel.tsx:95`); `chat-input` ("Digite sua mensagem…") = "Liste as
  tabelas deste ambiente" → `chat-send-btn` (`aria-label="Enviar mensagem"`); "Pensando…",
  "Usando ferramenta: …"; resposta em `chat-message`; "Enviar arquivo" (png) → `POST
/chat/upload`; "Limpar histórico"; "Fechar chat".
- **Verificar**: a resposta cita so tabelas do ambiente ativo; historico persiste ao
  reabrir (se "Salvar histórico do chat" ligado); **trocar de ambiente zera o historico**
  (`use-chat-socket.ts:113` — `alta` se vazar).
- **Negativos**: sem chave → erro `AI_NOT_CONFIGURED` com "Tentar novamente"; no estado de
  erro o input continua habilitado e a mensagem fica sem resposta (`chat-panel.tsx:54`,
  `media`); sessao expirada durante o chat → "Renovando a sessão...".

#### 2.19. SEO, 404, erros, tema (`SEO-*`, `ERR-*`, `THEME-*`)

##### SEO-01 — `/robots.txt` e `/sitemap.xml`

- **Passos**: `request.get('/robots.txt')`, `request.get('/sitemap.xml')`.
- **Verificar**: 200, `Content-Type: text/plain` e `application/xml`; robots com `User-agent:
*`, `Allow: /`, `Disallow:` das areas privadas (`/dashboard/ /e/ /error-logs/ /extensions/
/groups/ /logs/ /menus/ /notifications/ /pages/ /profile/ /settings/ /setup /tables/ /tools/
/users/ /w/ /workspaces/`) e `Sitemap: <SERVER_URL>/sitemap.xml` (URL publica, nao
  `http://api:3000`); sitemap com `<url>` para `/` e `/sign-up`.
- **Negativos**: `Disallow: /settings/` nao cobre `/settings` (sem barra) — `baixa`
  (o `meta robots noindex` das rotas privadas cobre parte); confirme o `noindex, nofollow`
  no HTML de uma rota privada.

##### SEO-02 — Head do SSR

- **Passos**: `request.get('/')` (HTML cru, sem JS).
- **Verificar**: `<title>Login - <sistema></title>`, `og:*`, `twitter:*`, `canonical`,
  JSON-LD com `<` escapado; o HTML **ja traz o formulario de login** (SSR com conteudo).

##### ERR-01 — 404

- **Passos**: `goto('/nao-existe')`, `goto('/tables/slug-inexistente')`,
  `goto('/users/000000000000000000000000')`, `goto('/tables/e2e-todos-campos/row?_id=000000000000000000000000')`.
- **Verificar**: `route-not-found-page` "Página não encontrada" / "O recurso que você procura
  não existe ou foi removido." / "Voltar ao início" → `/`; detalhes inexistentes viram 404
  (`lib/not-found.ts` `orNotFound()`), **nao** "Algo deu errado"; status HTTP do documento
  (`response.status()`) — 200 num 404 e `baixa` (SEO).

##### ERR-02 — Tela de erro e "Tentar Novamente"

- **Passos**: `page.route('**/tables/paginated**', r => r.fulfill({ status: 500, json:{...} }))`,
  abrir `/tables`; esperar as 3 retentativas; depois `page.unroute` e clicar `retry-btn`
  "Tentar Novamente".
- **Verificar**: `route-error-page` "Algo deu errado" + "Esta tela não conseguiu carregar.
  Tentar de novo costuma bastar."; o botao recarrega e a lista aparece **sem F5**; mesmo
  teste com erro 4xx (409; o 403 vira "Acesso negado", sem a mensagem tecnica) mostra a
  mensagem do servidor. Repetir com `abort()` (rede) → texto
  "Não foi possível conectar ao servidor. Tente novamente." em algum lugar visivel.
- **Coletar**: `errors.allow` para o 500 forcado; qualquer outro erro e achado.

##### THEME-01 — Alternar tema sem piscar e persistido

- **Passos**: botao `aria-label="Alternar tema"` (cabecalho, `theme-toggle.tsx`; existe logado
  e anonimo); clicar; F5; `emulateMedia({ colorScheme: 'dark' })` num contexto novo sem
  preferencia.
- **Verificar**: `<html>` ganha/perde a classe `dark`; `localStorage['theme-preference']`;
  apos F5 a classe **ja esta** no HTML antes da hidratacao (`public/theme.js` bloqueante no
  `<head>`) — capture `page.evaluate(() => document.documentElement.className)` no
  `domcontentloaded` e compare com o final (sem flash); sem preferencia, segue o sistema;
  toasts (Sonner) seguem o tema.
- **Negativos**: contraste em dark com axe (`color-contrast`) nas telas principais.

#### 2.20. Mobile (`MOB-*`, projeto `mobile`, 375×812)

Rode no projeto `mobile` (touch + UA de Android). Para cada item: sem rolagem horizontal
(`document.documentElement.scrollWidth <= 375`), alvos de toque ≥ 24 px pelo criterio da WCAG 2.5.8
(excecoes: link dentro de frase, input nativo escondido, alvo menor com espacamento; o `::after`
que amplia o toque conta), nenhum erro coletado.

- **MOB-01** Login, cadastro, recuperar senha (AUTH-01/04/05 resumidos).
- **MOB-02** Sidebar: `sidebar-trigger-btn` abre como sheet; navegar para "Tabelas" fecha.
- **MOB-03** Lista de tabelas e de registros: `data-table` vira cartoes `table-card-<i>`;
  filtros abrem num Sheet com os mesmos `filter-*`.
- **MOB-04** Criar e editar registro (ROW-01 com 4 tipos) e upload por `setInputFiles`.
- **MOB-05** Kanban (arrastar por toque com `page.touchscreen` / ou registrar que so funciona
  com mouse), calendario (padrao "Agenda"), documento ("Índice" em sheet), forum.
- **MOB-06** Chat em Sheet "Assistente IA" (se habilitado).
- **MOB-07** Dialogs e AlertDialogs cabem na tela e o teclado virtual nao esconde o botao
  de enviar (use `page.setViewportSize` 375×500 para simular).

---

### 3. Casos transversais (`X-*`)

Rodam depois dos fluxos, em `tests/cross/`. Varios reaproveitam o `errors.jsonl` inteiro em
vez de navegar de novo.

##### X-01 — Regras globais de coleta (sobre todo o `errors.jsonl`)

- Nenhum `pageerror` em nenhum fluxo (cada um e achado, `alta` se interrompe a acao).
- Nenhum `console.error` nao esperado. `console.warning` de React (keys, `act`, props
  desconhecidas) vira achado `baixa` agrupado por mensagem.
- Nenhum `http` 5xx **em nenhum fluxo** (nem nos negativos): 5xx e sempre achado `alta`,
  com o `code` do envelope.
- 4xx so quando o fluxo declarou (`errors.allow`). 401 fora do fluxo de sessao, 403 fora de
  fluxo de permissao e 404 de endpoint (rota inexistente, como `/menus/exports/csv`) sao achados.
- `toast-error` nao esperado = achado (o usuario viu um erro).
- `error-screen` ("Algo deu errado", "Houve um problema", "Página não encontrada",
  "Acesso negado") fora de fluxo que o espera = achado.
- `requestfailed` de recurso do proprio app (JS/CSS/imagem/fetch) = achado; de CDN externo
  (Monaco/jsDelivr, fontes) = ambiente.

##### X-02 — SSR: primeira carga tem conteudo e nao ha aviso de hidratacao

- **Passos**: para `/` (anon), `/tables`, `/tables/e2e-todos-campos`, `/users`, `/settings`,
  `/tables/e2e-publica` (anon): `request.get(url, { headers: { cookie } })` com os cookies do
  ator e ler o HTML; depois `page.goto(url)` e esperar `networkidle`.
- **Verificar**: as rotas de `_private` sao `ssr: 'data-only'` (`routes/_private/layout.tsx`):
  o servidor roda loaders e `beforeLoad` e semeia o cache, mas **nao** renderiza a tela.
  Entao, para `/tables`, `/users`, `/settings` e o detalhe de tabela, o HTML cru **nao** traz
  o `<h1>` nem a lista — confira so que ele responde 200, traz o `<title>` certo e o estado
  desidratado do cache (os dados ja vem no HTML, e a primeira pintura no cliente nao refaz a
  requisicao, ver X-03). Para `/` (login, anon) e `/setup/*`, que renderizam no servidor, o HTML
  cru contem o `<h1>`/titulo da tela, e nao so um esqueleto; nenhum `kind: 'hydration'` no
  coletor; nenhuma diferenca de texto entre o HTML do SSR e o DOM final do mesmo trecho
  (compare o `innerText` do `<h1>`). F5 com `activeWorkspaceSlug` no cookie traz os dados do
  ambiente certo (sem o cookie o SSR busca no plano da instalacao e a lista viria vazia).
- **Coletar**: HTML de forum (botao dentro de botao), datas formatadas no servidor vs
  navegador (fuso), e tema (classe `dark`) sao fontes provaveis de mismatch.

##### X-03 — Rede: sem requisicao duplicada ao abrir tela

- **Passos**: para cada tela principal (lista de tabelas, uma tabela em cada estilo,
  detalhe de registro, usuarios, menus, configuracoes, perfil), abrir com contexto limpo e
  registrar todas as `fetch/xhr` ate `networkidle`.
- **Verificar**: nenhuma URL GET identica repetida (o coletor ja marca `dup-request` em
  < 1 s; aqui olhe a navegacao inteira); em especial **`GET /tables/:slug/rows/paginated`
  exatamente uma vez** por abertura e por mudanca de filtro/pagina; `GET
/authentication/accounts` e `/profile` nao repetem apos o SSR ja ter semeado o cache;
  navegacao cliente entre telas nao refaz queries dentro do `staleTime` de 60 s.
- **Registrar**: tabela "tela × requisicoes (qtd)" no relatorio.

##### X-04 — Desempenho (smoke)

- **Passos**: abrir `/tables/e2e-todos-campos` (LIST) com `page.on('response')` filtrando
  `resourceType() === 'script'`.
- **Verificar**: os chunks das outras 8 visualizacoes (`table-kanban-view`,
  `table-forum-view`, `table-calendar-view`, `table-gantt-view`, `table-document-view`,
  `table-grid-view`, `table-card-view`, `table-mosaic-view`) **nao** sao baixados; bpmn-js,
  Monaco e Tiptap nao carregam em telas que nao os usam. No dev server os nomes de modulo
  aparecem na URL (`/src/routes/.../table-kanban-view.tsx`), o que facilita o filtro.
- **Medir** (so registrar, sem limite rigido): tempo ate `table-list-view` visivel em
  navegacao cliente; numero de requisicoes; peso transferido. Qualquer tela > 5 s com o
  dev server ja aquecido vai como `media`.

##### X-05 — Acessibilidade

- **axe** (`a11y(tela)`) em: login, cadastro, recuperar senha, `/tables`, cada uma das 9
  visualizacoes, form de registro, detalhe de registro, `/users`, `/users/create`,
  `/groups/create`, `/menus/create`, `/settings`, `/profile`, `/workspaces`, `/extensions`,
  `/tools`, dialogs abertos (Novo ambiente, Importar CSV, card do kanban, captcha de exclusao).
  Tags `wcag2a/aa`, `wcag21a/aa`. Violacoes vao para `a11y.jsonl` e para o relatorio
  agrupadas por regra (`button-name`, `color-contrast`, `label`, `aria-*`...), com o numero
  de telas afetadas. **Nao falham o teste.**
- **Somente teclado** nos fluxos principais (AUTH-01, TBL-01, ROW-01 com 5 tipos, ROW-08,
  USR-01, MENU-01): executar sem `click`, so `Tab`/`Shift+Tab`/`Enter`/`Espaço`/setas/`Esc`.
  Verificar foco visivel (`:focus-visible` com outline — `page.evaluate` no
  `document.activeElement`), ordem de foco logica, foco preso dentro de dialog aberto e
  devolvido ao gatilho ao fechar, nenhum item so alcancavel por mouse (anote kanban e gantt).
- **Nomes acessiveis**: botoes so de icone precisam de `aria-label` em PT-BR. Ja conhecidos
  em ingles/sem nome: "toggle password visibility" (auth), toolbar do editor rico, reacao,
  remover arquivo (X), status do upload ("Ready to upload"...), abas do editor
  ("Write/Markdown/HTML/Preview").

##### X-06 — Modo escuro

- Repetir em `colorScheme: 'dark'` (tema via `theme-preference=dark`) os screenshots de: login,
  `/tables`, uma tabela LIST, kanban, forum, form de registro, dialogs, toasts. Rodar axe
  `color-contrast` nessas telas. Texto invisivel ou ilegivel = `media`.

##### X-07 — Mobile

- Projeto `mobile` (secao 2.20). Em toda tela visitada: sem rolagem horizontal, nada cortado
  fora da viewport, menus e dialogs utilizaveis.

##### X-08 — Isolamento de cache entre usuarios e ambientes

- **Passos**: no mesmo contexto, `registered` loga, abre `/tables`, sai; `master` loga no
  mesmo navegador.
- **Verificar**: nada do usuario anterior em nenhuma tela (o sign-in faz `queryClient.clear()`),
  nem no localStorage relevante (`chat-sidebar-open` pode ficar; historico do chat e estado de
  upload **nao**; `dt:list-view:*` e aceitavel). Mesmo teste trocando de ambiente.

##### X-09 — Textos e idioma

- Varredura de texto visivel em ingles nas telas percorridas (lista de palavras: "Loading",
  "Error", "Submit", "Cancel", "Upload", "Ready", "Preview", "Write", "toggle", "Relationships")
  — cada ocorrencia vira achado `baixa` agrupado por arquivo.
- Datas no formato do campo/idioma (`pt-br`): `dd/MM/yyyy`; "há Nh"/"há Nd" nas notificacoes.

##### X-10 — Fluxos criticos a 320 px, com movimento reduzido e axe que barra

- Os fluxos do `TEST-PLAN.md` §2 (login, cadastro, recuperar senha, criar tabela, novo registro,
  ambientes) com viewport de 320 px e `reducedMotion: 'reduce'`: sem rolagem horizontal, a regra
  de movimento reduzido de `styles.css` em vigor e o fluxo completo (login, criar tabela).
- O axe dessas telas, aqui e nas specs dos proprios fluxos, usa a fixture `axe`: violacao `serious`
  ou `critical` falha o teste (`frontend.md` §11.2); o resto segue para o `a11y.jsonl`.

---

### Apendice A — Inventario de telas (checklist de cobertura)

Formato: `- [ ] rota — acesso — fluxos`. Marque `[x]` quando pelo menos um fluxo listado
passou por ela, e anote no relatorio o status (coberta/falhou/bloqueada/nao coberta). Arquivo
de cada rota: `frontend/src/routes/<id do router>` (ex.: `_private/tables/$slug/index.tsx`).

**Publicas e layouts**

- [ ] `/` (layout `/_authentication`) — publico; logado e redirecionado — AUTH-01, AUTH-04, AUTH-05, AUTH-08
- [ ] `/` (layout `/_private`) — autenticado; excecao para tabela publica — AUTH-07, AUTH-09, AUTH-10, WS-02, X-02, X-08
- [ ] `/` (`/_authentication/_sign-in/`, titulo "Login") — publico — AUTH-01, AUTH-02, AUTH-03, SEO-02
- [ ] `/sign-up/` ("Cadastro") — publico — AUTH-04, MOB-01
- [ ] `/sign-up/success/` ("Conta criada") — publico — AUTH-04
- [ ] `/forgot-password/` ("RecuperarSenha") — publico — AUTH-05
- [ ] `/forgot-password/validate-code/` ("Validar Código") — publico, exige `?email=` — AUTH-05
- [ ] `/forgot-password/reset-password/` ("Redefinir Senha") — publico, exige codigo validado — AUTH-05
- [ ] `/robots.txt`, `/sitemap.xml` (fora das 54) — publico — SEO-01

**Setup**

- [ ] `/setup` (layout; "Segredo de instalação", "Etapa não disponível") — so antes de concluir — SETUP-01, SETUP-10
- [ ] `/setup/admin/` ("Setup - Administrador") — SETUP-02
- [ ] `/setup/name/` ("Setup - Identidade") — SETUP-03
- [ ] `/setup/database/` ("Setup - Banco de dados") — SETUP-04
- [ ] `/setup/storage/` ("Setup - Armazenamento") — SETUP-05
- [ ] `/setup/logos/` ("Setup - Logos") — SETUP-06
- [ ] `/setup/upload/` ("Setup - Upload") — SETUP-07
- [ ] `/setup/paging/` ("Setup - Paginação") — SETUP-08
- [ ] `/setup/email/` ("Setup - Email") — SETUP-09

**Area autenticada**

- [ ] `/dashboard/` (redireciona ao modulo `apps/dashboard`; sem o modulo visivel, `/tables`) — DASH-01, RT-02
- [ ] `/tables/` — autenticado — TBL-05, TBL-06, CHAT-01, X-03
- [ ] `/tables/new/` — `CREATE_TABLE` — TBL-01, TBL-02, TBL-03, TBL-04
- [ ] `/tables/create/` — `CREATE_TABLE` — TBL-01
- [ ] `/tables/clone/` — `CREATE_TABLE` (API: `USE_CLONE_TABLE`) — TBL-02
- [ ] `/tables/import-file/` ("Criar a partir de um arquivo") — `CREATE_TABLE` — TBL-03
- [ ] `/tables/schema-import/` ("Importar Schema") — `CREATE_TABLE` — TBL-04, TOOL-01
- [ ] `/tables/$slug/` ("Tabela") — bindings da tabela; publico se a tabela for — ROW-_, VIEW-_, AUTH-09, TBL-10, X-03, X-04
- [ ] `/tables/$slug/row/` — `CREATE_ROW`/`VIEW_ROW`/`UPDATE_ROW` — ROW-01 a ROW-06, ROW-08, AUTH-09, AUTH-10
- [ ] `/tables/$slug/$rowSlug/` — `VIEW_ROW` — ROW-14
- [ ] `/tables/$slug/detail/` — `UPDATE_TABLE` — TBL-07, TBL-08
- [ ] `/tables/$slug/field/create/` — `CREATE_FIELD` — FLD-01, FLD-05
- [ ] `/tables/$slug/field/$fieldId/` — `UPDATE_FIELD` — FLD-02, FLD-04, PLG-03
- [ ] `/tables/$slug/methods` — `UPDATE_TABLE` — TBL-09
- [ ] `/users/` ("Usuários") — `MANAGE_USERS` — USR-03, USR-04, USR-05, USR-06
- [ ] `/users/create/` — `MANAGE_USERS` — USR-01
- [ ] `/users/$userId/` — `MANAGE_USERS` — USR-02
- [ ] `/groups/` ("Grupos") — `MANAGE_USER_GROUPS` — GRP-02
- [ ] `/groups/create/` — `MANAGE_USER_GROUPS` — GRP-01
- [ ] `/groups/$groupId/` — `MANAGE_USER_GROUPS` — GRP-01, GRP-02
- [ ] `/menus/` ("Menus") — `MANAGE_MENU` — MENU-03, MENU-04, MENU-05
- [ ] `/menus/create/` — `MANAGE_MENU` — MENU-01
- [ ] `/menus/$menuId/` — `MANAGE_MENU` — MENU-02, MENU-05
- [ ] `/pages/$slug` — visibilidade do menu — MENU-01, MENU-06
- [ ] `/profile/` ("Perfil") — autenticado — PROF-01, PROF-02
- [ ] `/settings/` ("Configurações") — `MANAGE_SETTINGS` — SET-01 a SET-07
- [ ] `/notifications/` ("Notificações") — autenticado — NOTIF-01, NOTIF-02
- [ ] `/logs/` ("Histórico de ações") — MASTER/ADMINISTRATOR — LOG-01
- [ ] `/logs/$logId/` ("Detalhes do log") — MASTER/ADMINISTRATOR — LOG-01
- [ ] `/error-logs/` ("Histórico de erros") — MASTER/ADMINISTRATOR — ERRLOG-01
- [ ] `/error-logs/$errorLogId/` ("Detalhes do erro") — MASTER/ADMINISTRATOR — ERRLOG-01
- [ ] `/extensions/` ("Extensões") — `MANAGE_TOOLS` — EXT-01, EXT-02
- [ ] `/e/$package/$id/` (titulo: nome do modulo) — autenticado + modulo ativo — MOD-01 a MOD-04
- [ ] `/tools/` ("Ferramentas") — `MANAGE_TOOLS` — TOOL-01
- [ ] `/tools/$package/$id/` ("Ferramenta") — `MANAGE_TOOLS` + `USE_*` da ferramenta — TOOL-02 a TOOL-07
- [ ] `/workspaces/` ("Workspaces") — `MANAGE_WORKSPACE` (MASTER para criar/importar) — WS-01, WS-04, WS-05, WS-07
- [ ] `/w/$workspace/$` — membro do ambiente — WS-03, WS-06, ROW-04, AUTH-11

**Nao cobertas**: nenhuma rota fica sem fluxo. Coberturas **parciais** esperadas (registre
como bloqueadas se o ambiente nao permitir): `SET-02` (S3 real), `CHAT-02` e "Sugerir por
IA" (chave de LLM), `MOD-02` (catalogo remoto/internet), `TOOL-05` (Mongo de origem),
`TOOL-07` (API de transcricao), `TBL-04`/`TBL-09` (Monaco via CDN), `SETUP-*` (base zerada
autorizada).

---

### Apendice B — Modelo do relatorio

Salve em `relatorios/AAAA-MM-DD-teste-frontend.md`:

```markdown
# Teste E2E do frontend — AAAA-MM-DD

## Execucao

- Commit: `<git rev-parse --short HEAD>` (branch `<branch>`)
- Banco das tabelas de dados: Mongo | Postgres | ambos
- Stack: docker compose (servicos/perfis), app em <url>, API em <url>
- Playwright <versao>, Chromium <versao>, 1 worker, retries 1
- Duracao total: <min>; fluxos: <n> passou, <n> falhou, <n> flaky, <n> bloqueado, <n> nao executado
- Bloqueios de ambiente: <sem internet para Monaco | sem chave LLM | sem S3 | ...>

## Resumo dos achados

| Id     | Severidade | Titulo curto | Fluxos      | Tela              | Flaky | Banco |
| ------ | ---------- | ------------ | ----------- | ----------------- | ----- | ----- |
| FE-001 | critica    | ...          | ROW-06, ... | /tables/:slug/row | nao   | ambos |

Totais por severidade: critica <n> · alta <n> · media <n> · baixa <n> · info <n>

## Achados

### FE-001 — <titulo curto, no imperativo do defeito: "Vinculo novo nao aparece sem F5">

- **Severidade**: alta
- **Fluxo/passo**: ROW-06, passo 2 ("Vincular existente" → "Vincular")
- **Tela**: `/tables/e2e-todos-campos/row?_id=<id>&mode=view`
- **Ator**: master · **Ambiente**: `<slug>` · **Banco**: Mongo
- **Esperado**: o registro vinculado aparece na aba "Relacionamentos" logo apos o clique.
- **Obtido**: a lista continua sem o item; aparece apos F5.
- **Evidencia**:
  - Screenshot: `frontend-test/results/artifacts/<teste>/test-failed-1.png`
  - Trace: `frontend-test/results/artifacts/<teste>/trace.zip` (`pnpm exec playwright show-trace <arquivo>`)
  - Rede: `POST /tables/e2e-todos-campos/relationships/<id>/links` 201; nenhum `GET .../links` depois
  - Console: (trecho do errors.jsonl, se houver)
- **Causa provavel**: `frontend/src/routes/_private/tables/$slug/-components/relationship-management/relationship-select-existing-sheet.tsx:136-146` invalida so `rows.all(slug)`; a query de links fica em `['relationships','links',...]`.
- **Flaky**: nao
- **Reproducao manual**: 1. ... 2. ... 3. ...

(repita por achado, em ordem de severidade)

## Flaky

| Teste | Erro na 1a tentativa | Passou no retry | Suspeita |
| ----- | -------------------- | --------------- | -------- |

## Acessibilidade (axe)

| Regra | Impacto | Telas afetadas | Exemplo de alvo |
| ----- | ------- | -------------- | --------------- |

Pass so teclado: <fluxo> — ok/falhou (<motivo>)

## Rede

| Tela | Requisicoes | Duplicadas | 4xx/5xx |
| ---- | ----------- | ---------- | ------- |

## Cobertura de rotas (Apendice A)

| Rota     | Status  | Fluxos         | Observacao |
| -------- | ------- | -------------- | ---------- |
| /tables/ | coberta | TBL-05, TBL-06 |            |

## Cobertura de fluxos

| Fluxo   | Resultado | Achados | Observacao |
| ------- | --------- | ------- | ---------- |
| AUTH-01 | passou    | —       |            |

## Matriz de permissoes observada (TBL-08)

| Ator | Ver | Criar | Editar proprio | Editar alheio | Lixeira | Excluir | Criar campo | Editar tabela |
| ---- | --- | ----- | -------------- | ------------- | ------- | ------- | ----------- | ------------- |

## Semeadura usada

(tabelas, contagens, atores, ambientes — conferidos pela API antes dos fluxos)

## O que nao foi testado e por que
```

---

### Apendice C — Esqueleto de um spec completo

`frontend-test/tests/tables/create-table.spec.ts`: login pela tela (AUTH-01) + criar tabela (TBL-01),
com o coletor, verificacao de rede, persistencia, negativos e axe. Use como molde.

```ts
import { test, expect } from "../../support/fixtures";
import { apiAs, workspaceFromState } from "../../support/api";

const MASTER = {
  email: process.env.E2E_MASTER_EMAIL ?? "master@e2e.local",
  password: process.env.E2E_MASTER_PASSWORD ?? "Master@E2e2026",
};

// Contexto limpo: este spec testa o proprio login, nao reusa storageState.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Login e criacao de tabela", () => {
  test("AUTH-01 login com sucesso leva a rota inicial", async ({
    page,
    errors,
    a11y,
  }) => {
    // 401 de /authentication/accounts e /profile ao abrir o login sem sessao sao esperados.
    errors.allow({
      kind: "http",
      status: 401,
      url: /\/authentication\/accounts|\/profile/,
    });

    await page.goto("/");
    await expect(page.getByTestId("sign-in-page")).toBeVisible();
    await expect(page).toHaveTitle(/^Login - /);
    await a11y("login");

    // Negativo: vazio + blur mostra as mensagens PT-BR sem requisitar nada.
    const posts: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST") posts.push(r.url());
    });
    await page.getByTestId("sign-in-email-input").focus();
    await page.getByTestId("sign-in-password-input").focus();
    await page.getByTestId("sign-in-email-input").focus();
    await expect.soft(page.getByText("Informe o email")).toBeVisible();
    expect
      .soft(posts.filter((u) => u.includes("/authentication/sign-in")))
      .toHaveLength(0);

    // Caminho feliz.
    await page.getByTestId("sign-in-email-input").fill(MASTER.email);
    await page.getByTestId("sign-in-password-input").fill(MASTER.password);
    const signIn = page.waitForResponse(
      (r) =>
        r.url().endsWith("/authentication/sign-in") &&
        r.request().method() === "POST",
    );
    await page.getByTestId("sign-in-submit-btn").click();
    expect((await signIn).status()).toBeLessThan(300);

    await expect(
      page.locator('[data-sonner-toast][data-type="success"]', {
        hasText: "Login realizado com sucesso.",
      }),
    ).toBeVisible();
    await expect(page.getByTestId("app-sidebar")).toBeVisible();
    await expect(page).not.toHaveURL(/\/$/);

    // O ambiente ativo foi eleito e gravado no cookie.
    const cookies = await page.context().cookies();
    expect
      .soft(cookies.find((c) => c.name === "activeWorkspaceSlug")?.value)
      .toBeTruthy();

    // Back nao volta ao formulario de login (navegacao com replace).
    await page.goBack();
    await expect.soft(page.getByTestId("sign-in-page")).toHaveCount(0);

    expect.soft(errors.unexpected()).toEqual([]);
  });

  test("TBL-01 criar tabela em branco", async ({ page, errors, a11y }) => {
    const name = `E2E Nova ${Date.now().toString().slice(-6)}`;
    const slug = name.toLowerCase().replace(/\s+/g, "-");

    // Login (poderia ser storageState; aqui fica explicito).
    await page.goto("/");
    await page.getByTestId("sign-in-email-input").fill(MASTER.email);
    await page.getByTestId("sign-in-password-input").fill(MASTER.password);
    await page.getByTestId("sign-in-submit-btn").click();
    await expect(page.getByTestId("app-sidebar")).toBeVisible();

    // Lista -> escolha -> form (cada passo e um push: Back volta).
    await page.getByTestId("sidebar-menu-tabelas").click();
    await expect(page.getByRole("heading", { name: "Tabelas" })).toBeVisible();
    await page.getByTestId("create-table-btn").click();
    await expect(page).toHaveURL(/\/tables\/new/);
    await page.getByTestId("new-table-create-card").click();
    await expect(page).toHaveURL(/\/tables\/create/);
    await expect(page.getByTestId("create-table-form")).toBeVisible();
    await a11y("tables-create");

    // Negativo 1: nome vazio.
    await page.getByTestId("create-table-submit-btn").click();
    await expect.soft(page.getByText("Informe o nome")).toBeVisible();

    // Negativo 2: 41 caracteres.
    const nameInput = page.getByLabel(/^Nome/);
    await nameInput.fill("x".repeat(41));
    await page.getByTestId("create-table-submit-btn").click();
    await expect
      .soft(page.getByText("Informe no máximo 40 caracteres"))
      .toBeVisible();

    // Caminho feliz + duplo clique nao duplica.
    await nameInput.fill(name);
    const creates: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && new URL(r.url()).pathname === "/tables")
        creates.push(r.url());
    });
    const created = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/tables" &&
        r.request().method() === "POST",
    );
    await page.getByTestId("create-table-submit-btn").dblclick();
    const res = await created;
    expect(res.status()).toBe(201);
    await page.waitForTimeout(500);
    expect
      .soft(creates, "duplo clique criou mais de uma tabela")
      .toHaveLength(1);

    await expect(
      page.locator('[data-sonner-toast][data-type="success"]', {
        hasText: "Tabela criada",
      }),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/tables/${slug}`));
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

    // Persistencia: F5 mantem; lista mostra sem F5 ao voltar.
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await page.getByRole("button", { name: "Voltar para tabelas" }).click();
    await expect(page.getByText(name)).toBeVisible();

    // Conferencia pela API, no mesmo ambiente do cookie.
    const state = await page.context().storageState();
    const ws = decodeURIComponent(
      state.cookies.find((c) => c.name === "activeWorkspaceSlug")!.value,
    );
    await page.context().storageState({ path: ".auth/_tmp.json" });
    const api = await apiAs(".auth/_tmp.json", ws);
    const got = await api.get(`/tables/${slug}`);
    expect.soft(got.status()).toBe(200);
    await api.dispose();

    expect.soft(errors.unexpected()).toEqual([]);
  });
});
```

Notas do molde:

- `expect.soft` nas verificacoes que nao impedem o resto; `expect` duro so onde seguir sem
  aquilo nao faz sentido (a tabela precisa existir para o F5).
- Todo teste termina com `expect.soft(errors.unexpected()).toEqual([])`: se o fluxo passou
  mas houve erro de console/rede/toast, o teste fica vermelho **e** o erro ja esta no JSONL.
- Nome unico por execucao (`Date.now()`) para o retry nao bater em 409.
- Nao use `waitForTimeout` para esperar dado; use `expect(...).toBeVisible()` ou
  `waitForResponse`. A unica espera fixa aceitavel e a do debounce (300 ms) e a janela de
  contagem de requisicoes duplicadas.
