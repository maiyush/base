# Changelog

Mudanças do LowCodeJS que quem usa percebe. Formato
[Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/), versões em
[SemVer](https://semver.org/lang/pt-BR/). Regras em `_standards/documentation.md` §7.

<!--
Como escrever:
- Release mais novo primeiro. [Não lançado] no topo acumula o que já está na branch principal.
- Grupos, nesta ordem, só os que têm item: Adicionado, Alterado, Descontinuado, Removido,
  Corrigido, Segurança.
- Escreva o efeito para quem usa: "Corrigida tarefa duplicada ao clicar duas vezes em Salvar",
  não "fix bugs".
- Quebra de compatibilidade: item começa com **QUEBRA:** e o major sobe.
- Nada de segredo, URL interna ou nome de cliente.

Checklist de release:
- [ ] Versão e data no título.
- [ ] Itens agrupados por tipo.
- [ ] Impacto para quem usa explicado.
- [ ] Quebras marcadas.
- [ ] Tag `vX.Y.Z` criada no commit do release.
-->

O repositório ainda não tem tag de versão: tudo o que entrou está em `[Não lançado]`. O primeiro
release fecha esta seção com número e data.

## [Não lançado]

### Adicionado

- Integração com o Google Drive: cada instalação cadastra em `/settings` o ID do cliente OAuth, a chave de API e o ID do app do Google. Nas listas, o menu ao lado de "Registro" seleciona arquivos do Drive (vários de uma vez) e cria um registro por arquivo, com título, formato, autor, data, link e capa já preenchidos pelo mapeamento da lista, ou cria um Google Docs, Sheets ou Slides e o vincula. "Nova tabela" ganha "Importar do Google Drive" (selecionar, mapear, revisar) e um modelo "Google Drive" já mapeado. O sistema só vê o que a pessoa escolhe e não guarda o acesso ao Google. Com a CSP imposta, o serviço web precisa de `CSP_GOOGLE_DRIVE=true` (opcional, desligada por padrão) para os scripts do Google carregarem.

- `env:migrate --split <prefixo>` gera dois arquivos, a ENV da API e a do app, para colar cada um no seu recurso do Coolify.
- 10 temas novos em Configurações › Aparência (Minimalista moderno, Violeta, Café, Argila, Monocromo, Esmeralda, Brisa do oceano, Natureza, Noite cósmica e Luxo elegante), adaptados dos presets do tweakcn, todos com modo escuro e contraste AA. As miniaturas do seletor mostram o Dashboard do app com o tema aplicado, no claro e no escuro.
- Templates de tema: a pasta `templates/` (ou `TEMPLATES_DIR`) traz os temas da área administrativa; o catálogo é lido no boot e servido por `GET /templates` (MASTER ou Configurações), e o CSS, as fontes e a miniatura são públicas para o login também ser tematizado. O template ativo e os ajustes (cor primária, raio, fonte) ficam no Setting da instalação; se a pasta do ativo sumir, vale o `default`. O MASTER escolhe o template e ajusta cor primária, arredondamento e fonte em Configurações › Aparência.
- Grupos de metadados do usuário: o MASTER cria grupos de campos (texto, data, lista e categoria) que estendem a conta; o valor de cada campo é validado e gravado na conta (`metadata`), editável pelo próprio dono nos campos marcados e exportado no CSV de usuários.
- Lista de usuários: o campo de metadado marcado "Coluna na lista de usuários" aparece como coluna, com o valor formatado (rótulo da opção, data na máscara); a coluna entra no seletor de colunas como as demais.
- Toda lista que se reordena arrastando ganha também botões de mover (para cima/baixo ou para
  esquerda/direita): colunas da tabela, opções do campo lista, gerenciar campos, itens de
  relacionamento, listas e cards do kanban, categorias, menus e índice do documento. Quem não
  consegue arrastar (toque difícil, mouse sem precisão) reordena com um clique; a ordem é gravada
  do mesmo jeito que no arraste.

- A conta tem idioma (português, espanhol ou inglês), que a API devolve com a conta e aceita no
  `PUT /profile` (campo `locale`). A importação de arquivo, a de CSV, o lote de arquivos e a
  importação de instalação respondem no idioma de quem as iniciou. A tela de perfil ainda não tem
  o seletor.
- Permissões "Baixar CSV" e "Enviar CSV" na tabela, configuráveis por grupo como "Criar registro". Baixar exige também "Ver registros" e enviar (envio, andamento e modelo) exige também "Criar registro". Nas tabelas que já existem, as duas copiam a configuração de "Ver registros" e "Criar registro", então ninguém perde o CSV na atualização.
- Filtro "Vazio": cada filtro de campo (texto, opção, categoria, usuário, grupo, relacionamento e data) ganha a opção "Vazio", que lista só os registros sem valor naquele campo.
- Layout e modelo "Documentos" para gestão de arquivos, no estilo do Google Drive: os itens ficam
  em pastas (as categorias de um campo, com subpastas), e a barra lateral vira "Navegação de
  Arquivos", com as abas Pastas e Filtros. Dá para criar, renomear, recortar e colar, copiar e
  colar, arrastar e excluir pastas; excluir uma pasta não apaga os itens, e o item que fica sem
  pasta aparece em "Sem classificação", que não pode ser apagada. Um item pode estar em várias
  pastas: arraste-o (ou a seleção) para outra pasta, ou use "Copiar para" e "Mover para". O menu do
  item (botão direito ou "...") tem pré-visualizar, baixar, obter link, compartilhar, renomear e
  lixeira. Arquivos soltos do computador com uma pasta aberta já entram nela. A navegação de pastas já
  abre expandida na primeira visita; se você fechar, a tabela lembra.
- Documentos: favoritos por pessoa, com a pasta "Favoritos"; "Histórico de versões" do item, com as
  versões do arquivo (enviar uma nova e restaurar uma anterior, sem apagar nada) e as alterações do
  registro; e "Gerenciar permissões" da pasta, que define quem vê e quem edita os itens dela (as
  subpastas herdam). Um item em várias pastas aparece para quem vê qualquer uma delas.
- API das pastas (opções de um campo de categoria): `PATCH /tables/{slug}/fields/{_id}/category/{categoryId}`
  renomeia e move a opção (`label`, `parentId`, `index`; 400 `CATEGORY_MOVE_INTO_ITSELF`) e
  `POST .../category/{categoryId}/copy` cola uma cópia com ids novos ("(cópia)" no idioma da conta
  quando o nome já existe), as duas com `UPDATE_FIELD`. `PATCH /tables/{slug}/rows/bulk-category`
  põe (`addIds`) e tira (`removeIds`) vários registros de pastas sem mexer nas outras, cada um pela
  edição comum (`UPDATE_ROW`; falha por registro em `errors`). Na listagem, o filtro de categoria
  aceita `?<campo>=__none__` (registros sem categoria) e `?<campo>-subfolders=include` (a opção
  junto com as subopções). O commit do envio em massa de arquivos
  (`POST /tables/{slug}/rows/imports/files/commit`) aceita `categoryFieldId` e `categoryIds`: todo
  registro do lote nasce nessa pasta (422 `ROW_FILE_BATCH_CATEGORY_FIELD_INVALID` quando o campo não
  é de categoria da tabela).
- API de favoritos por pessoa: `PUT /tables/{slug}/rows/{_id}/favorite` (`favorite: true|false`,
  com `VIEW_ROW` e o registro lido pela guarda de leitura), `GET /tables/{slug}/rows/favorites` (os
  ids marcados) e `?favorites=true` na listagem paginada. Marcar favorito não entra no histórico.
- `GET /tables/{slug}/rows/{_id}/history`: as mudanças do registro na auditoria (até 100, da mais
  nova à mais antiga), inclusive as operações em lote que o citam; quem não vê o registro recebe 404.
- Versões do arquivo de um campo FILE: `GET /tables/{slug}/rows/{_id}/files/{fieldId}/versions`
  (arquivo atual e versões, com quem enviou), `POST .../versions` (`storage`: um upload da própria
  conta; 422 `FILE_VERSION_STORAGE_UNKNOWN` para o de outra) e
  `POST .../versions/{versionId}/restore` (404 `FILE_VERSION_NOT_FOUND`). As duas escritas passam
  pela edição comum do registro, entram no histórico como edição e não apagam nada do armazenamento.
- Permissão por pasta: `PUT /tables/{slug}/fields/{_id}/category/{categoryId}/permissions`
  (`VIEW_ROW`/`UPDATE_ROW`, binding da tabela; `UPDATE_TABLE`). Numa tabela do estilo `FILES`, a
  listagem, a leitura (404) e a escrita (403, inclusive levar item para pasta fechada) respeitam a
  pasta; o `PUT` do campo inteiro preserva a permissão gravada.
- A ferramenta Importar / Exportar Tabela exporta também os arquivos anexados: marque "Arquivos anexados"
  (junto de "Dados") e o download vem em `.zip`, com o `pacote.json`, a pasta `arquivos/` e um
  `arquivos.json` que diz de qual tabela, registro e campo saiu cada arquivo. O limite é de 2.000
  arquivos e 512 MB por exportação; arquivo que não está mais no armazenamento fica de fora e é
  contado no aviso. Para importar de novo, use o `pacote.json` de dentro do zip (os anexos ainda não
  voltam).
- Base de idiomas no app: além do português, que segue sem prefixo e continua o padrão de todo
  endereço que já existia, `/es/...` e `/en/...` abrem a mesma tela em espanhol e inglês. Por
  enquanto só a página "não encontrada" está traduzida; o resto vem por área.
- Cada página declara o idioma em que está (`lang`, `og:locale`) e aponta as versões nos três
  idiomas para os buscadores (`hreflang`, com o português como padrão); a API recebe o idioma da
  tela em toda chamada.
- A API responde as mensagens de erro no idioma pedido pelo `Accept-Language` (português,
  espanhol ou inglês; sem o cabeçalho, ou com outro idioma, segue em português): as recusas de
  negócio e as mensagens de validação de cada campo. O `code` de cada erro não muda.
- Os erros de validação dos formulários saem no idioma da tela (`/es/...`, `/en/...`), com os
  mesmos textos que a API responde naquele idioma; antes ficavam sempre em português.
- Sair de um formulário de criação ou edição com alterações não salvas pede confirmação
  ("Sair sem salvar?"); recarregar ou fechar a aba mostra o aviso do navegador.
- Os gráficos do painel ganham "Ver como tabela", com os números exatos sem depender de passar
  o mouse, e são lidos pelo título e pela descrição no leitor de tela.
- Link "Pular para o conteúdo", que aparece no primeiro Tab do painel e das telas de
  login: quem navega pelo teclado ou leitor de tela vai direto ao conteúdo, sem passar pelo menu.
- O app lê o endereço da API em runtime pela variável `API_BASE_URL` do container: a mesma
  imagem publicada serve a qualquer ambiente, sem rebuild. Quem já gera a imagem com
  `VITE_API_BASE_URL` ou usa o `docker-compose.oficial.yml` não precisa mudar nada; a imagem
  publicada no Docker Hub, que não tem a URL no build, passa a respeitar a do compose também no
  navegador.
- Comando `storages:prune` (`node commands/storages-prune.command.js`, com `--dry-run`)
  para o cron do servidor: limpa o upload que ficou pela metade há mais de 24 h e aborta o envio
  em partes no bucket, que seguia cobrado.

### Alterado

- Avisos de exclusão mais curtos ("será excluído de vez. Não dá para desfazer."), e o assistente se apresenta dizendo o que faz.
- Entrada, cadastro e instalação: os campos aparecem juntos, os botões não "flutuam" no hover e a confirmação de cadastro mostra só o ícone de sucesso.
- Telas de detalhe (perfil, usuário, grupo, menu) e cards de métrica: o ícone da seção aparece sem o quadrado colorido em volta.
- Lista vazia não mostra mais a paginação ("Página 1" e as setas) embaixo da mensagem.
- Em tela de toque, campos de texto, de busca e seletores têm 44 px de altura, mais fáceis de acertar com o dedo; com mouse nada muda.
- Lista de tabelas: tabela sem logo mostra a inicial do nome no lugar do ícone de imagem quebrada.
- Cabeçalho: o campo da lista agora diz "Filtrar esta lista", para não se confundir com a busca geral ("Buscar…", Ctrl K) ao lado.
- Kanban: no celular, o card aberto e o novo card ocupam a tela inteira (antes a janela tinha três quartos da largura e espremia os campos).
- Tela de entrada: o link para cadastro diz "Criar conta" (era "Clique aqui") e o de recuperação diz "Esqueceu a senha?".
- Tela de entrada sem enfeites: o painel da marca mostra só o logo, a proposta e os recursos, sem a janela de app falsa, os brilhos e a textura de fundo.
- Senha digitada com espaço no começo ou no fim, no cadastro, na redefinição e no perfil, passa a ser aparada também na tela, como a API já fazia.
- Quem não pode ver um registro (canal privado do fórum, regra de acesso por linha, pasta) e tenta editá-lo, apagá-lo, arquivá-lo, reagir, avaliar ou mexer nos itens recebe "não encontrado", igual a um registro que não existe.
- O Mongo deixa de exigir replica set: a API não abre mais transação no Mongo, então roda em `mongod` standalone e o `PUT /tables/{slug}/rows/{_id}` (card do Kanban, auto-save) volta a gravar em vez de responder 500. Custo: uma escrita encadeada que falha no meio (excluir ambiente, criar campo, criar usuário, importar tabela) não é mais desfeita no Mongo. O Postgres segue com transação. Quem já converteu para replica set não precisa mudar nada; a `QUEBRA:` do replica set (`rs0`) acima não vale mais.
- O schema de validação passa a ser Zod em tudo (`shared/`, API, `start/env.ts`, formulários e OpenAPI), no lugar do VineJS. Os campos, os códigos e o envelope de erro 422 por campo são os mesmos; o texto de uma mensagem de validação pode mudar de palavra onde a regra não tinha frase própria. O `openapi.json` muda só na forma (campo anulável vira `anyOf` com `null`, `default` aparece, ordem das chaves).
- Os scripts das tabelas (`beforeSave`/`afterSave`) agora rodam num processo separado da API: um script que estoura a memória ou derruba o interpretador deixa de derrubar a API, e o erro chega ao script como erro de execução. O container passa a ter um processo Node a mais (o `bin/vm-child`), que sobe no primeiro script e sai com a API; `validateSyntax` do runner passou a assíncrono.
- Esvaziar a lixeira (e apagar definitivamente) uma linha com anexo deixa de largar o arquivo no storage: o arquivo é marcado como órfão e o `storages:prune` apaga o objeto quando nenhuma outra linha ou tabela o cita (clone de linha ou de tabela mantém o arquivo). O comando agora também conta os órfãos no resumo.
- **QUEBRA (para quem instala):** as imagens da API e do app não trazem mais o `curl`; o healthcheck passa a usar o `wget` do BusyBox (`wget -q -O /dev/null <url>/health-check`, mesmo efeito: sai com erro em 4xx e 5xx). Quem configurou o healthcheck no painel do Coolify com `curl` troca para `wget`. A imagem da API define `TEMPLATES_DIR=/app/templates` (o `docker-compose.oficial.yml` também), onde o build copia os templates de tema, e as bases `node:24-alpine` ficam fixadas por digest.
- Login: no modo escuro, a caixa da logo no painel lateral deixa de ser branca e fica translúcida, para a logo clara ter contraste.
- Gantt: o botão de filtro rápido do Gantt agora se chama "Status e membros", para não confundir com os Filtros da tabela.
- API: excluir de vez um usuário, grupo ou menu que não está na lixeira responde 409 (conflito de estado), como já acontecia com tabela, campo e registro.
- Usuários: dentro de um ambiente, o formulário diz que o grupo escolhido é o que vale naquele ambiente (a conta fica como Registrado só na instalação), e a edição mostra separados os grupos do ambiente e o da instalação.
- **QUEBRA:** as rotas de CSV da tabela pedem a permissão nova além da antiga: baixar
  (`GET /tables/{slug}/rows/exports/csv` e o CSV de item de grupo) exige `EXPORT_ROW_CSV` e
  `VIEW_ROW`; enviar (`POST /tables/{slug}/rows/imports/csv`, o andamento e o modelo
  `GET .../imports/csv/template`) exige `IMPORT_ROW_CSV` e `CREATE_ROW`. O modelo pedia só
  `VIEW_TABLE`. Sem a permissão a resposta é `403 INSUFFICIENT_PERMISSIONS`. A migration 90 copia
  a configuração de "Ver registros" e "Criar registro" para as duas, na tabela e nos grupos; quem
  só baixava o modelo sem poder criar registro deixa de baixá-lo.
- **QUEBRA:** a importação de tabelas (Importar / Exportar Tabela e a importação de ambiente)
  passa a conferir o pacote inteiro contra o formato que a exportação desta versão grava. Pacote
  com campo faltando ou de tipo errado (por exemplo, exportado por uma versão antiga ou editado à
  mão) é recusado com 422 `INVALID_IMPORT_STRUCTURE`, e a resposta diz, em `errors`, cada valor
  recusado (`tables.0.structure.fields.0.showInFilter`, por exemplo). Antes, o mesmo erro de
  estrutura respondia 400 e o resto entrava sem conferência. O que fazer com um pacote antigo:
  atualize a instalação de origem, exporte as tabelas de novo e importe o pacote novo; se o pacote
  foi editado à mão, corrija os valores que a resposta aponta.

- O formulário de registro confere o valor pelas mesmas regras da API (formato, teto de texto,
  data): o texto acima do teto (1.000 caracteres no curto) aparece no campo antes de salvar, em
  vez de voltar como erro do servidor.
- As mensagens por campo ao gravar um registro (obrigatório, formato, opção inexistente, regras
  configuradas como "valor único") e as falhas dos jobs de lote de arquivos, de importação de
  planilha e de CSV saem no idioma da conta (pt-BR, es ou en); antes eram sempre em português.
- As notificações do sininho (atribuição a card ou evento, menção em card e no fórum, resposta)
  são gravadas no idioma da conta de cada destinatário. As já gravadas ficam como estão.
- **QUEBRA:** toda resposta 2xx sem corpo é `204 No Content` (`_standards/backend.md` §4.5; revoga
  a decisão #33). Quem compara o status (`200`/`201`) ou lê o corpo `null` dessas rotas passa a
  aceitar `204` e corpo vazio; o app web já trata 2xx vazio. Nenhuma outra rota muda de status:

  | Rota | Antes | Depois |
  |---|---|---|
  | `POST /authentication/sign-in`, `POST /authentication/refresh-token` | 200, sem corpo | 204 |
  | `POST /authentication/sign-up` | 201, sem corpo | 204 |
  | `POST /authentication/recovery/request-code`, `PUT /authentication/recovery/update-password` | 200, `null` | 204 |
  | `DELETE /tables/:slug` | 200, sem corpo | 204 |
  | `DELETE /tables/:slug/fields/:_id`, `DELETE /tables/:slug/rows/:_id`, `DELETE /tables/:slug/rows/:rowId/groups/:groupSlug/:itemId` | 200, `null` | 204 |
  | `DELETE /users/:_id`, `PATCH /users/:_id/archive`, `PATCH /users/:_id/unarchive` | 200, `null` | 204 |
  | `DELETE /user-group/:_id`, `PATCH /user-group/:_id/archive`, `PATCH /user-group/:_id/unarchive` | 200, `null` | 204 |
  | `DELETE /menu/:_id`, `PATCH /menu/:_id/archive`, `PATCH /menu/:_id/unarchive`, `PATCH /menu/reorder` | 200, `null` | 204 |
  | `DELETE /workspaces/:_id`, `PATCH /workspaces/:_id/archive`, `DELETE /workspaces/:_id/members/:userId` | 200, `null` | 204 |
- **QUEBRA:** campo omitível de edição não aceita mais `null` (`_standards/backend.md` §4.4; revoga
  a decisão #35). O `Update` deriva do `Create` com `mapFields(fields(), f => f.optional().use(notNull()))`;
  antes o `.optional()` do VineJS aceitava `null` e o descartava, e `''` (que o
  `convertEmptyStringsToNull` torna `null`) também. Campo que limpa com `null` (descrição, ícone,
  url, `parent` do menu…) não muda.

  | Corpo | Antes | Depois |
  |---|---|---|
  | `PATCH /users/:_id`, `PATCH /user-group/:_id`, `PATCH /menu/:_id`, `PUT /workspaces/:_id` com `name: null` ou `name: ''` (idem nos demais campos omitíveis) | 200, campo ignorado | 422 `VALIDATION_ERROR` |
  | `PUT /tables/:slug` com `null` em `slug`, `style`, `fieldOrder*`, `layoutFields`, `groups`, `permissions`, `members` ou `owner` | 200, campo ignorado | 422 |
  | `PUT /profile` com `notificationsEnabled: null` ou `locale: null` | 200, campo ignorado | 422 |
  | `PUT /tables/:slug/relationships/:id`, `PUT /e/apps/passwords/channels/:channelId` (e `/entries/:entryId`), `PATCH /tools/installation-import/plans/:id` com `null` em campo omitível | 200, campo ignorado | 422 |
  | `PATCH /user-group/:_id` com `permissions: []` | 400 `INVALID_PARAMETERS` | 422 `VALIDATION_ERROR` (a mesma regra do create) |
- **QUEBRA:** o módulo cofre de senhas passa de `senhas` para `passwords`: as rotas saem de
  `/e/apps/senhas/**` para `/e/apps/passwords/**`, o id da extensão vira `passwords` e os códigos
  de erro `SENHAS_*` viram `PASSWORDS_*`. A migration 84 renomeia o documento do catálogo
  (mantendo o `_id`, de que dependem as decisões por ambiente) e os menus que apontam para o
  módulo; o segredo cifrado não muda. Quem chama a API do cofre por fora troca o caminho e o
  código de erro.
- **QUEBRA:** `GET /e/core/repository/apps` devolve cada app com chaves em inglês (`name`,
  `description`, `category`, `version`, `author`, `tables`, `fileUrl` no lugar de `nome`,
  `descricao`, `categoria`, `versao`, `autor`, `tabelas`, `arquivoUrl`), e o `renamed` de
  `POST /e/core/repository/install` traz `from`/`to` no lugar de `de`/`para`. O catálogo que a
  central publica (`/catalog`) não muda: central e clientes atualizam em ritmos diferentes.
- **QUEBRA:** os 53 apps de `backend/scripts/repository-apps/` têm id (e nome de arquivo) em
  inglês: `reserva-de-salas` vira `room-booking`, `contas-a-pagar` vira `accounts-payable` e
  assim por diante. O operador da central passa o id novo no `--only` do
  `seed-repository-apps.mjs`, e o pacote publicado sobe como `<id-novo>.json`; o nome que a
  tela mostra não muda (`docs/ARCHITECTURE.md` §9.2).
- **QUEBRA:** os níveis de visibilidade padrão do controle de acesso a linhas passam de
  `INTERNO`, `RESTRITO` e `SIGILOSO` para `INTERNAL`, `RESTRICTED` e `CONFIDENTIAL` (`PUBLIC` não
  muda). A migration 88 troca os três nas settings de cada tabela, nas opções do campo de
  visibilidade (o rótulo só quando ainda é o gerado) e nas rows, nos dois bancos; valor
  escolhido pelo operador fica como está. Quem grava a visibilidade pela API troca o valor
  (`docs/ARCHITECTURE.md` §9.2).
- **QUEBRA:** o texto rico gravado antes do editor novo (Markdown, ou HTML ainda mais antigo) passa
  para o mesmo formato que o editor grava hoje, o documento JSON do Tiptap. A migration 89
  converte as rows (também dentro de grupos de campos), o conteúdo do campo estático, a descrição
  da tabela e a página de menu, nos dois bancos, com a mesma lista de extensões do editor: o que a
  tela mostrava continua igual. Quem lê esses campos pela API e esperava Markdown passa a receber
  o JSON (`{"type":"doc",...}`), como já recebia de todo texto salvo pelo editor novo
  (`docs/ARCHITECTURE.md` §9.2).
- **QUEBRA:** `GET /e/apps/dashboard/stats` devolve `usersByStatus[].status` como `ACTIVE` e
  `INACTIVE` (o `USER_STATUS`) no lugar de `Ativos` e `Inativos`, e o `description` da atividade
  recente sai no idioma de quem pede. Quem lê a resposta por fora troca a comparação; o app web já
  traduz o rótulo pela chave.
- **QUEBRA:** as rotas de lixeira usam o vocabulário único do ciclo de vida (`archive`,
  `unarchive`, `bulk-archive`, `bulk-unarchive`, `purge`) e não há alias para o caminho antigo.
  Integração e script que chamam a API trocam a rota; o app web já chama a nova. Método e guarda
  de cada rota não mudam, exceto em ambiente, onde arquivar deixa de ser `DELETE`:

  | Antes | Depois |
  |---|---|
  | `PATCH /users/:_id/trash` | `PATCH /users/:_id/archive` |
  | `PATCH /users/:_id/restore` | `PATCH /users/:_id/unarchive` |
  | `PATCH /users/bulk-trash` | `PATCH /users/bulk-archive` |
  | `PATCH /users/bulk-restore` | `PATCH /users/bulk-unarchive` |
  | `DELETE /users/empty-trash` | `DELETE /users/purge` |
  | `PATCH /user-group/:_id/trash` | `PATCH /user-group/:_id/archive` |
  | `PATCH /user-group/:_id/restore` | `PATCH /user-group/:_id/unarchive` |
  | `PATCH /user-group/bulk-trash` | `PATCH /user-group/bulk-archive` |
  | `PATCH /user-group/bulk-restore` | `PATCH /user-group/bulk-unarchive` |
  | `DELETE /user-group/empty-trash` | `DELETE /user-group/purge` |
  | `PATCH /menu/:_id/trash` | `PATCH /menu/:_id/archive` |
  | `PATCH /menu/:_id/restore` | `PATCH /menu/:_id/unarchive` |
  | `PATCH /menu/bulk-trash` | `PATCH /menu/bulk-archive` |
  | `PATCH /menu/bulk-restore` | `PATCH /menu/bulk-unarchive` |
  | `DELETE /menu/empty-trash` | `DELETE /menu/purge` |
  | `DELETE /workspaces/:_id` (arquivar) | `PATCH /workspaces/:_id/archive` |
  | `PATCH /workspaces/:_id/restore` | `PATCH /workspaces/:_id/unarchive` |
  | `DELETE /workspaces/:_id/permanent` | `DELETE /workspaces/:_id` (apagar de vez) |
  | `PATCH /tables/:slug/trash` | `PATCH /tables/:slug/archive` |
  | `PATCH /tables/:slug/restore` | `PATCH /tables/:slug/unarchive` |
  | `PATCH /tables/bulk-trash` | `PATCH /tables/bulk-archive` |
  | `PATCH /tables/bulk-restore` | `PATCH /tables/bulk-unarchive` |
  | `DELETE /tables/empty-trash` | `DELETE /tables/purge` |
  | `PATCH /tables/:slug/fields/:_id/trash` | `PATCH /tables/:slug/fields/:_id/archive` |
  | `PATCH /tables/:slug/fields/:_id/restore` | `PATCH /tables/:slug/fields/:_id/unarchive` |
  | `POST /tables/:slug/groups/:groupSlug/fields/:fieldId/send-to-trash` | `POST /tables/:slug/groups/:groupSlug/fields/:fieldId/archive` |
  | `PATCH /tables/:slug/groups/:groupSlug/fields/:fieldId/restore` | `PATCH /tables/:slug/groups/:groupSlug/fields/:fieldId/unarchive` |
  | `PATCH /tables/:slug/rows/:_id/trash` | `PATCH /tables/:slug/rows/:_id/archive` |
  | `PATCH /tables/:slug/rows/:_id/restore` | `PATCH /tables/:slug/rows/:_id/unarchive` |
  | `PATCH /tables/:slug/rows/bulk-trash` | `PATCH /tables/:slug/rows/bulk-archive` |
  | `PATCH /tables/:slug/rows/bulk-restore` | `PATCH /tables/:slug/rows/bulk-unarchive` |
  | `DELETE /tables/:slug/rows/empty-trash` | `DELETE /tables/:slug/rows/purge` |

  Os 409 do ciclo de vida seguem `<RECURSO>_ALREADY_ARCHIVED`/`<RECURSO>_NOT_ARCHIVED`:

  | Antes | Depois |
  |---|---|
  | `ALREADY_TRASHED` (usuário) | `USER_ALREADY_ARCHIVED` |
  | `WORKSPACE_NOT_TRASHED` | `WORKSPACE_NOT_ARCHIVED` |
  | `ALREADY_TRASHED` (tabela) | `TABLE_ALREADY_ARCHIVED` |
  | `NOT_TRASHED` (tabela), `TABLE_NOT_TRASHED` | `TABLE_NOT_ARCHIVED` |
  | `ALREADY_TRASHED` (campo e campo de grupo) | `FIELD_ALREADY_ARCHIVED` |
  | `NOT_TRASHED` (campo e campo de grupo), `FIELD_NOT_TRASHED` | `FIELD_NOT_ARCHIVED` |
  | `ALREADY_TRASHED` (registro) | `ROW_ALREADY_ARCHIVED` |
  | `NOT_TRASHED` (registro), `ROW_NOT_TRASHED` | `ROW_NOT_ARCHIVED` |

  O `POST /tables/:slug/rows/imports/files/archive` (enviar o .zip do lote de arquivos) não é
  ciclo de vida e não muda. O histórico (`logs`) segue gravando `TRASH`, `RESTORE` e `ARCHIVE`
  como antes.

- **QUEBRA:** o `code` de todo 500 das rotas de `features/` passa a derivar do caminho da ação,
  `<MÓDULO>_<RECURSO>_<AÇÃO>_ERROR`, com o módulo por público (`administrator`, `workspace`,
  `account`, `authentication`, `public`, `setup`); a tag de log do use-case vira
  `[<módulo>/<recurso> > <ação>]`. Integração ou alerta que compara o `code` de 500 (ou filtra o
  log pela tag antiga) troca pelo novo. `SERVER_ERROR` do handler global continua valendo em
  todas. Ação com dois códigos de 500 ficou com um só (`PUT /setup/step/email`). Por rota (— = antes só `SERVER_ERROR`):

  | Rota | Antes | Depois |
  |---|---|---|
  | `DELETE /files/{_id}` | `FILE_DELETE_ERROR` | `WORKSPACE_FILE_DELETE_ERROR` |
  | `DELETE /menu/bulk-delete` | `BULK_DELETE_MENUS_ERROR` | `ADMINISTRATOR_MENU_BULK_DELETE_ERROR` |
  | `DELETE /menu/purge` | `EMPTY_TRASH_MENUS_ERROR` | `ADMINISTRATOR_MENU_PURGE_ERROR` |
  | `DELETE /menu/{_id}` | `DELETE_MENU_ERROR` | `ADMINISTRATOR_MENU_DELETE_ERROR` |
  | `DELETE /notifications/{_id}` | `DELETE_NOTIFICATION_ERROR` | `ACCOUNT_NOTIFICATION_DELETE_ERROR` |
  | `DELETE /storage/{_id}` | `STORAGE_DELETE_ERROR` | `ADMINISTRATOR_STORAGE_DELETE_ERROR` |
  | `DELETE /tables/purge` | `EMPTY_TRASH_TABLES_ERROR` | `WORKSPACE_TABLE_PURGE_ERROR` |
  | `DELETE /tables/{slug}` | `DELETE_TABLE_ERROR` | `WORKSPACE_TABLE_DELETE_ERROR` |
  | `DELETE /tables/{slug}/ai-access/{_id}` | — | `WORKSPACE_AI_ACCESS_REVOKE_ERROR` |
  | `DELETE /tables/{slug}/fields/{_id}` | `DELETE_FIELD_ERROR` | `WORKSPACE_FIELD_DELETE_ERROR` |
  | `DELETE /tables/{slug}/fields/{_id}/category/{categoryId}` | `DELETE_CATEGORY_OPTION_ERROR` | `WORKSPACE_FIELD_DELETE_CATEGORY_ERROR` |
  | `DELETE /tables/{slug}/relationships/{id}` | `DELETE_RELATIONSHIP_ERROR` | `WORKSPACE_RELATIONSHIP_DELETE_ERROR` |
  | `DELETE /tables/{slug}/relationships/{id}/links/{linkId}` | `UNLINK_RELATIONSHIP_ERROR` | `WORKSPACE_RELATIONSHIP_UNLINK_ERROR` |
  | `DELETE /tables/{slug}/rows/bulk-delete` | `BULK_DELETE_ROWS_ERROR` | `WORKSPACE_ROW_BULK_DELETE_ERROR` |
  | `DELETE /tables/{slug}/rows/purge` | `EMPTY_TRASH_ROWS_ERROR` | `WORKSPACE_ROW_PURGE_ERROR` |
  | `DELETE /tables/{slug}/rows/{_id}` | `DELETE_ROW_ERROR` | `WORKSPACE_ROW_DELETE_ERROR` |
  | `DELETE /tables/{slug}/rows/{_id}/forum/messages/{messageId}` | `FORUM_MESSAGE_DELETE_ERROR` | `WORKSPACE_ROW_FORUM_MESSAGE_DELETE_ERROR` |
  | `DELETE /tables/{slug}/rows/{rowId}/groups/{groupSlug}/{itemId}` | `DELETE_GROUP_ROW_ERROR` | `WORKSPACE_ROW_GROUP_DELETE_ERROR` |
  | `DELETE /user-group/bulk-delete` | `BULK_DELETE_GROUPS_ERROR` | `ADMINISTRATOR_USER_GROUP_BULK_DELETE_ERROR` |
  | `DELETE /user-group/purge` | `EMPTY_TRASH_GROUPS_ERROR` | `ADMINISTRATOR_USER_GROUP_PURGE_ERROR` |
  | `DELETE /user-group/{_id}` | `DELETE_GROUP_ERROR` | `ADMINISTRATOR_USER_GROUP_DELETE_ERROR` |
  | `DELETE /users/bulk-delete` | `BULK_DELETE_USERS_ERROR` | `ADMINISTRATOR_USER_BULK_DELETE_ERROR` |
  | `DELETE /users/purge` | `EMPTY_TRASH_USERS_ERROR` | `ADMINISTRATOR_USER_PURGE_ERROR` |
  | `DELETE /users/{_id}` | `DELETE_USER_ERROR` | `ADMINISTRATOR_USER_DELETE_ERROR` |
  | `DELETE /workspaces/{_id}` | `WORKSPACE_PERMANENT_DELETE_ERROR` | `ADMINISTRATOR_WORKSPACE_DELETE_ERROR` |
  | `DELETE /workspaces/{_id}/members/{userId}` | `WORKSPACE_MEMBER_REMOVE_ERROR` | `ADMINISTRATOR_WORKSPACE_MEMBER_REMOVE_ERROR` |
  | `GET /authentication/accounts` | `AUTHENTICATION_ACCOUNTS_ERROR` | `AUTHENTICATION_SESSION_ACCOUNTS_ERROR` |
  | `GET /error-logs/paginated` | `LIST_ERROR_LOGS_ERROR` | `ADMINISTRATOR_ERROR_LOG_PAGINATE_ERROR` |
  | `GET /error-logs/stats` | `ERROR_LOG_STATS_ERROR` | `ADMINISTRATOR_ERROR_LOG_STATS_ERROR` |
  | `GET /error-logs/{id}` | `GET_ERROR_LOG_BY_ID_ERROR` | `ADMINISTRATOR_ERROR_LOG_SHOW_ERROR` |
  | `GET /extensions` | `LIST_EXTENSIONS_ERROR` | `ADMINISTRATOR_EXTENSION_LIST_ERROR` |
  | `GET /extensions/active` | `LIST_ACTIVE_EXTENSIONS_ERROR` | `ADMINISTRATOR_EXTENSION_ACTIVE_ERROR` |
  | `GET /files/changes` | `FILE_CHANGES_ERROR` | `WORKSPACE_FILE_CHANGES_ERROR` |
  | `GET /files/{_id}/download` | `FILE_DOWNLOAD_ERROR` | `WORKSPACE_FILE_DOWNLOAD_ERROR` |
  | `GET /files/{_id}/parts` | `FILE_UPLOAD_PARTS_ERROR` | `WORKSPACE_FILE_PARTS_ERROR` |
  | `GET /logs/paginated` | `LIST_LOG_PAGINATED_ERROR` | `ADMINISTRATOR_AUDIT_LOG_PAGINATE_ERROR` |
  | `GET /logs/stats` | `LOG_STATS_ERROR` | `ADMINISTRATOR_AUDIT_LOG_STATS_ERROR` |
  | `GET /logs/{_id}` | `GET_LOGGER_BY_ID_ERROR` | `ADMINISTRATOR_AUDIT_LOG_SHOW_ERROR` |
  | `GET /menu` | `LIST_MENU_ERROR` | `ADMINISTRATOR_MENU_LIST_ERROR` |
  | `GET /menu/exports/csv` | `EXPORT_MENU_CSV_ERROR` | `ADMINISTRATOR_MENU_EXPORT_CSV_ERROR` |
  | `GET /menu/paginated` | `LIST_MENU_PAGINATED_ERROR` | `ADMINISTRATOR_MENU_PAGINATE_ERROR` |
  | `GET /menu/{_id}` | `GET_MENU_BY_ID_ERROR` | `ADMINISTRATOR_MENU_SHOW_ERROR` |
  | `GET /notifications/paginated` | `LIST_NOTIFICATIONS_ERROR` | `ACCOUNT_NOTIFICATION_PAGINATE_ERROR` |
  | `GET /notifications/unread-count` | `UNREAD_COUNT_ERROR` | `ACCOUNT_NOTIFICATION_UNREAD_COUNT_ERROR` |
  | `GET /pages/{slug}` | `GET_MENU_ERROR` | `WORKSPACE_PAGE_SHOW_ERROR` |
  | `GET /permissions` | `LIST_PERMISSION_ERROR` | `ADMINISTRATOR_PERMISSION_LIST_ERROR` |
  | `GET /profile` | `GET_USER_PROFILE_ERROR` | `ACCOUNT_PROFILE_SHOW_ERROR` |
  | `GET /setting` | `SETTINGS_READ_ERROR` | `ADMINISTRATOR_SETTING_SHOW_ERROR` |
  | `GET /setting/public` | `SETTINGS_READ_ERROR` | `PUBLIC_SETTING_SHOW_ERROR` |
  | `GET /setup/status` | `SETUP_STATUS_ERROR` | `SETUP_STEP_STATUS_ERROR` |
  | `GET /storage/migration/status` | `STORAGE_MIGRATION_STATUS_ERROR` | `ADMINISTRATOR_STORAGE_MIGRATION_STATUS_ERROR` |
  | `GET /tables/exports/csv` | `EXPORT_TABLE_CSV_ERROR` | `WORKSPACE_TABLE_EXPORT_CSV_ERROR` |
  | `GET /tables/imports/{importId}` | `FILE_IMPORT_STATUS_ERROR` | `WORKSPACE_TABLE_IMPORT_STATUS_ERROR` |
  | `GET /tables/imports/{importId}/errors/csv` | `FILE_IMPORT_ERRORS_CSV_ERROR` | `WORKSPACE_TABLE_IMPORT_ERRORS_CSV_ERROR` |
  | `GET /tables/paginated` | `TABLE_LIST_PAGINATED_ERROR` | `WORKSPACE_TABLE_PAGINATE_ERROR` |
  | `GET /tables/{slug}` | `GET_TABLE_BY_SLUG_ERROR` | `WORKSPACE_TABLE_SHOW_ERROR` |
  | `GET /tables/{slug}/ai-access` | — | `WORKSPACE_AI_ACCESS_LIST_ERROR` |
  | `GET /tables/{slug}/fields/{_id}` | `GET_FIELD_BY_ID_ERROR` | `WORKSPACE_FIELD_SHOW_ERROR` |
  | `GET /tables/{slug}/forum/mentions/unread` | `FORUM_MENTIONS_UNREAD_ERROR` | `WORKSPACE_ROW_FORUM_MENTIONS_ERROR` |
  | `GET /tables/{slug}/groups/{groupSlug}/fields` | `LIST_GROUP_FIELDS_ERROR` | `WORKSPACE_FIELD_GROUP_LIST_ERROR` |
  | `GET /tables/{slug}/groups/{groupSlug}/fields/{fieldId}` | `GET_GROUP_FIELD_ERROR` | `WORKSPACE_FIELD_GROUP_SHOW_ERROR` |
  | `GET /tables/{slug}/relationships/{id}/links` | `LIST_RELATIONSHIP_LINKS_ERROR` | `WORKSPACE_RELATIONSHIP_LIST_BY_SIDE_ERROR` |
  | `GET /tables/{slug}/rows/by-slug/{rowSlug}` | `GET_ROW_BY_SLUG_ERROR` | `WORKSPACE_ROW_SHOW_BY_SLUG_ERROR` |
  | `GET /tables/{slug}/rows/exports/csv` | `EXPORT_TABLE_ROW_CSV_ERROR` | `WORKSPACE_ROW_EXPORT_CSV_ERROR` |
  | `GET /tables/{slug}/rows/imports/csv/template` | `IMPORT_CSV_TEMPLATE_ERROR` | `WORKSPACE_ROW_IMPORT_CSV_TEMPLATE_ERROR` |
  | `GET /tables/{slug}/rows/imports/csv/{jobId}` | `IMPORT_CSV_STATUS_ERROR` | `WORKSPACE_ROW_IMPORT_CSV_STATUS_ERROR` |
  | `GET /tables/{slug}/rows/imports/files/{batchId}` | `ROW_FILE_BATCH_STATUS_ERROR` | `WORKSPACE_FILE_BATCH_STATUS_ERROR` |
  | `GET /tables/{slug}/rows/paginated` | `LIST_ROW_TABLE_PAGINATED_ERROR` | `WORKSPACE_ROW_PAGINATE_ERROR` |
  | `GET /tables/{slug}/rows/preview` | `GET_ROW_PREVIEW_ERROR` | `WORKSPACE_ROW_PREVIEW_ERROR` |
  | `GET /tables/{slug}/rows/{_id}` | `GET_ROW_TABLE_BY_ID_ERROR` | `WORKSPACE_ROW_SHOW_ERROR` |
  | `GET /tables/{slug}/rows/{rowId}/groups/{groupSlug}` | `LIST_GROUP_ROWS_ERROR` | `WORKSPACE_ROW_GROUP_LIST_ERROR` |
  | `GET /tables/{slug}/rows/{rowId}/groups/{groupSlug}/exports/csv` | `EXPORT_GROUP_ROW_CSV_ERROR` | `WORKSPACE_ROW_GROUP_EXPORT_CSV_ERROR` |
  | `GET /tables/{slug}/rows/{rowId}/groups/{groupSlug}/paginated` | `LIST_GROUP_ROWS_PAGINATED_ERROR` | `WORKSPACE_ROW_GROUP_PAGINATE_ERROR` |
  | `GET /tables/{slug}/rows/{rowId}/groups/{groupSlug}/{itemId}` | `GET_GROUP_ROW_ERROR` | `WORKSPACE_ROW_GROUP_SHOW_ERROR` |
  | `GET /user-group` | `LIST_USER_GROUP_ERROR` | `ADMINISTRATOR_USER_GROUP_LIST_ERROR` |
  | `GET /user-group/exports/csv` | `EXPORT_USER_GROUP_CSV_ERROR` | `ADMINISTRATOR_USER_GROUP_EXPORT_CSV_ERROR` |
  | `GET /user-group/paginated` | `LIST_USER_GROUP_PAGINATED_ERROR` | `ADMINISTRATOR_USER_GROUP_PAGINATE_ERROR` |
  | `GET /user-group/{_id}` | `GET_USER_GROUP_BY_ID_ERROR` | `ADMINISTRATOR_USER_GROUP_SHOW_ERROR` |
  | `GET /users/exports/csv` | `EXPORT_USER_CSV_ERROR` | `ADMINISTRATOR_USER_EXPORT_CSV_ERROR` |
  | `GET /users/lookup` | `USER_LOOKUP_ERROR` | `ADMINISTRATOR_USER_LOOKUP_ERROR` |
  | `GET /users/lookup/{_id}` | `USER_LOOKUP_SHOW_ERROR` | `ADMINISTRATOR_USER_LOOKUP_SHOW_ERROR` |
  | `GET /users/paginated` | `LIST_USER_PAGINATED_ERROR` | `ADMINISTRATOR_USER_PAGINATE_ERROR` |
  | `GET /users/{_id}` | `GET_USER_BY_ID_ERROR` | `ADMINISTRATOR_USER_SHOW_ERROR` |
  | `GET /workspaces` | `WORKSPACE_LIST_ERROR` | `ADMINISTRATOR_WORKSPACE_LIST_ERROR` |
  | `GET /workspaces/{_id}/export` | `WORKSPACE_EXPORT_ERROR` | `ADMINISTRATOR_WORKSPACE_EXPORT_ERROR` |
  | `GET /workspaces/{_id}/groups` | `WORKSPACE_GROUP_LIST_ERROR` | `ADMINISTRATOR_WORKSPACE_GROUP_LIST_ERROR` |
  | `GET /workspaces/{_id}/members` | `WORKSPACE_MEMBER_LIST_ERROR` | `ADMINISTRATOR_WORKSPACE_MEMBER_LIST_ERROR` |
  | `PATCH /error-logs/{id}/resolve` | `RESOLVE_ERROR_LOG_ERROR` | `ADMINISTRATOR_ERROR_LOG_RESOLVE_ERROR` |
  | `PATCH /extensions/{_id}/bulk-table-settings` | `BULK_CONFIGURE_TABLE_SETTINGS_ERROR` | `ADMINISTRATOR_EXTENSION_BULK_CONFIGURE_TABLE_SETTINGS_ERROR` |
  | `PATCH /extensions/{_id}/table-scope` | `CONFIGURE_TABLE_SCOPE_ERROR` | `ADMINISTRATOR_EXTENSION_CONFIGURE_TABLE_SCOPE_ERROR` |
  | `PATCH /extensions/{_id}/toggle` | `TOGGLE_EXTENSION_ERROR` | `ADMINISTRATOR_EXTENSION_TOGGLE_ERROR` |
  | `PATCH /menu/bulk-archive` | `BULK_TRASH_MENUS_ERROR` | `ADMINISTRATOR_MENU_BULK_ARCHIVE_ERROR` |
  | `PATCH /menu/bulk-unarchive` | `BULK_RESTORE_MENUS_ERROR` | `ADMINISTRATOR_MENU_BULK_UNARCHIVE_ERROR` |
  | `PATCH /menu/reorder` | `REORDER_MENU_ERROR` | `ADMINISTRATOR_MENU_REORDER_ERROR` |
  | `PATCH /menu/{_id}` | `UPDATE_MENU_ERROR` | `ADMINISTRATOR_MENU_UPDATE_ERROR` |
  | `PATCH /menu/{_id}/archive` | `SEND_TO_TRASH_MENU_ERROR` | `ADMINISTRATOR_MENU_ARCHIVE_ERROR` |
  | `PATCH /menu/{_id}/unarchive` | `REMOVE_FROM_TRASH_MENU_ERROR` | `ADMINISTRATOR_MENU_UNARCHIVE_ERROR` |
  | `PATCH /notifications/read-all` | `MARK_ALL_AS_READ_ERROR` | `ACCOUNT_NOTIFICATION_MARK_ALL_AS_READ_ERROR` |
  | `PATCH /notifications/{_id}/read` | `MARK_AS_READ_ERROR` | `ACCOUNT_NOTIFICATION_MARK_AS_READ_ERROR` |
  | `PATCH /tables/bulk-archive` | `BULK_TRASH_TABLES_ERROR` | `WORKSPACE_TABLE_BULK_ARCHIVE_ERROR` |
  | `PATCH /tables/bulk-unarchive` | `BULK_RESTORE_TABLES_ERROR` | `WORKSPACE_TABLE_BULK_UNARCHIVE_ERROR` |
  | `PATCH /tables/{slug}/archive` | `SEND_TABLE_TO_TRASH_ERROR` | `WORKSPACE_TABLE_ARCHIVE_ERROR` |
  | `PATCH /tables/{slug}/relationships/{id}/links/reorder` | `REORDER_RELATIONSHIP_LINKS_ERROR` | `WORKSPACE_RELATIONSHIP_REORDER_ERROR` |
  | `PATCH /tables/{slug}/rows/auto-save` | `AUTO_SAVE_ROW_ERROR` | `WORKSPACE_ROW_AUTO_SAVE_ERROR` |
  | `PATCH /tables/{slug}/rows/bulk-archive` | `BULK_TRASH_ROWS_ERROR` | `WORKSPACE_ROW_BULK_ARCHIVE_ERROR` |
  | `PATCH /tables/{slug}/rows/bulk-move-list` | `BULK_MOVE_LIST_ERROR` | `WORKSPACE_ROW_BULK_MOVE_LIST_ERROR` |
  | `PATCH /tables/{slug}/rows/bulk-unarchive` | `BULK_RESTORE_ROWS_ERROR` | `WORKSPACE_ROW_BULK_UNARCHIVE_ERROR` |
  | `PATCH /tables/{slug}/rows/bulk-update` | `BULK_UPDATE_ROWS_ERROR`, `UPDATE_ROW_TABLE_ERROR` | `UPDATE_ROW_TABLE_ERROR`, `WORKSPACE_ROW_BULK_UPDATE_ERROR` |
  | `PATCH /tables/{slug}/rows/reorder` | `REORDER_ROWS_ERROR` | `WORKSPACE_ROW_REORDER_ERROR` |
  | `PATCH /tables/{slug}/rows/{_id}/archive` | `SEND_ROW_TABLE_TO_TRASH_ERROR` | `WORKSPACE_ROW_ARCHIVE_ERROR` |
  | `PATCH /tables/{slug}/rows/{_id}/unarchive` | `REMOVE_ROW_FROM_TRASH_ERROR` | `WORKSPACE_ROW_UNARCHIVE_ERROR` |
  | `PATCH /tables/{slug}/rows/{rowId}/groups/{groupSlug}/auto-save` | `AUTO_SAVE_GROUP_ROW_ERROR` | `WORKSPACE_ROW_GROUP_AUTO_SAVE_ERROR` |
  | `PATCH /tables/{slug}/rows/{rowId}/groups/{groupSlug}/{itemId}` | `UPDATE_GROUP_ROW_ERROR` | `WORKSPACE_ROW_GROUP_UPDATE_ERROR` |
  | `PATCH /tables/{slug}/unarchive` | `REMOVE_TABLE_FROM_TRASH_ERROR` | `WORKSPACE_TABLE_UNARCHIVE_ERROR` |
  | `PATCH /user-group/bulk-archive` | `BULK_TRASH_GROUPS_ERROR` | `ADMINISTRATOR_USER_GROUP_BULK_ARCHIVE_ERROR` |
  | `PATCH /user-group/bulk-unarchive` | `BULK_RESTORE_GROUPS_ERROR` | `ADMINISTRATOR_USER_GROUP_BULK_UNARCHIVE_ERROR` |
  | `PATCH /user-group/{_id}` | `UPDATE_USER_GROUP_ERROR` | `ADMINISTRATOR_USER_GROUP_UPDATE_ERROR` |
  | `PATCH /users/bulk-archive` | `BULK_TRASH_USERS_ERROR` | `ADMINISTRATOR_USER_BULK_ARCHIVE_ERROR` |
  | `PATCH /users/bulk-unarchive` | `BULK_RESTORE_USERS_ERROR` | `ADMINISTRATOR_USER_BULK_UNARCHIVE_ERROR` |
  | `PATCH /users/bulk-update` | `BULK_UPDATE_USERS_ERROR` | `ADMINISTRATOR_USER_BULK_UPDATE_ERROR` |
  | `PATCH /users/{_id}` | `UPDATE_USER_ERROR` | `ADMINISTRATOR_USER_UPDATE_ERROR` |
  | `PATCH /users/{_id}/archive` | `SEND_USER_TO_TRASH_ERROR` | `ADMINISTRATOR_USER_ARCHIVE_ERROR` |
  | `PATCH /users/{_id}/unarchive` | `REMOVE_USER_FROM_TRASH_ERROR` | `ADMINISTRATOR_USER_UNARCHIVE_ERROR` |
  | `PATCH /workspaces/{_id}/archive` | `WORKSPACE_DELETE_ERROR` | `ADMINISTRATOR_WORKSPACE_ARCHIVE_ERROR` |
  | `PATCH /workspaces/{_id}/default` | `WORKSPACE_SET_DEFAULT_ERROR` | `ADMINISTRATOR_WORKSPACE_SET_DEFAULT_ERROR` |
  | `PATCH /workspaces/{_id}/unarchive` | `WORKSPACE_RESTORE_ERROR` | `ADMINISTRATOR_WORKSPACE_UNARCHIVE_ERROR` |
  | `POST /authentication/recovery/request-code` | `REQUEST_CODE_ERROR` | `AUTHENTICATION_SESSION_REQUEST_CODE_ERROR` |
  | `POST /authentication/recovery/validate-code` | `VALIDATE_CODE_ERROR` | `AUTHENTICATION_SESSION_VALIDATE_CODE_ERROR` |
  | `POST /authentication/refresh-token` | `REFRESH_TOKEN_ERROR` | `AUTHENTICATION_SESSION_REFRESH_TOKEN_ERROR` |
  | `POST /authentication/sign-in` | `SIGN_IN_ERROR` | `AUTHENTICATION_SESSION_SIGN_IN_ERROR` |
  | `POST /authentication/sign-out` | `SIGN_OUT_ERROR` | `AUTHENTICATION_SESSION_SIGN_OUT_ERROR` |
  | `POST /authentication/sign-up` | `SIGN_UP_ERROR` | `AUTHENTICATION_SESSION_SIGN_UP_ERROR` |
  | `POST /authentication/switch-account` | `SWITCH_ACCOUNT_ERROR` | `AUTHENTICATION_SESSION_SWITCH_ACCOUNT_ERROR` |
  | `POST /chat/upload` | `CHAT_FILE_UPLOAD_ERROR` | `WORKSPACE_CHAT_FILE_UPLOAD_ERROR` |
  | `POST /files` | `FILE_UPLOAD_INIT_ERROR` | `WORKSPACE_FILE_CREATE_ERROR` |
  | `POST /files/{_id}/complete` | `FILE_COMPLETE_ERROR` | `WORKSPACE_FILE_COMPLETE_ERROR` |
  | `POST /menu` | `CREATE_MENU_ERROR` | `ADMINISTRATOR_MENU_CREATE_ERROR` |
  | `POST /setting/test-connection` | `SETTING_TEST_CONNECTION_ERROR` | `ADMINISTRATOR_SETTING_TEST_CONNECTION_ERROR` |
  | `POST /setting/test-email` | `TEST_EMAIL_ERROR` | `ADMINISTRATOR_SETTING_TEST_EMAIL_ERROR` |
  | `POST /setting/test-storage` | `TEST_STORAGE_ERROR` | `ADMINISTRATOR_SETTING_TEST_STORAGE_ERROR` |
  | `POST /setup/step/admin` | `SETUP_ADMIN_ERROR` | `SETUP_STEP_SUBMIT_ADMIN_ERROR` |
  | `POST /storage/migration/cleanup` | `STORAGE_MIGRATION_CLEANUP_ERROR` | `ADMINISTRATOR_STORAGE_MIGRATION_CLEANUP_ERROR` |
  | `POST /storage/migration/start` | `STORAGE_MIGRATION_START_ERROR` | `ADMINISTRATOR_STORAGE_MIGRATION_START_ERROR` |
  | `POST /tables` | `CREATE_TABLE_ERROR` | `WORKSPACE_TABLE_CREATE_ERROR` |
  | `POST /tables/imports/file` | `FILE_IMPORT_UPLOAD_ERROR` | `WORKSPACE_TABLE_IMPORT_UPLOAD_ERROR` |
  | `POST /tables/imports/{importId}/analyze` | `FILE_IMPORT_ANALYZE_ERROR` | `WORKSPACE_TABLE_IMPORT_ANALYZE_ERROR` |
  | `POST /tables/imports/{importId}/columns/{columnIndex}/preview` | `FILE_IMPORT_PREVIEW_COLUMN_ERROR` | `WORKSPACE_TABLE_IMPORT_PREVIEW_COLUMN_ERROR` |
  | `POST /tables/imports/{importId}/commit` | `FILE_IMPORT_COMMIT_ERROR` | `WORKSPACE_TABLE_IMPORT_COMMIT_ERROR` |
  | `POST /tables/schema-import` | `SCHEMA_IMPORT_ERROR` | `WORKSPACE_TABLE_SCHEMA_IMPORT_ERROR` |
  | `POST /tables/{slug}/ai-access` | — | `WORKSPACE_AI_ACCESS_CREATE_ERROR` |
  | `POST /tables/{slug}/fields` | `CREATE_FIELD_ERROR` | `WORKSPACE_FIELD_CREATE_ERROR` |
  | `POST /tables/{slug}/fields/suggest-slug` | `SUGGEST_FIELD_SLUG_ERROR` | `WORKSPACE_FIELD_SUGGEST_SLUG_ERROR` |
  | `POST /tables/{slug}/fields/{_id}/category` | `ADD_CATEGORY_OPTION_ERROR` | `WORKSPACE_FIELD_ADD_CATEGORY_ERROR` |
  | `POST /tables/{slug}/fields/{_id}/dropdown-option` | `ADD_DROPDOWN_OPTION_ERROR` | `WORKSPACE_FIELD_ADD_DROPDOWN_OPTION_ERROR` |
  | `POST /tables/{slug}/groups/{groupSlug}/fields` | `CREATE_GROUP_FIELD_ERROR` | `WORKSPACE_FIELD_GROUP_CREATE_ERROR` |
  | `POST /tables/{slug}/relationships` | `CREATE_RELATIONSHIP_ERROR` | `WORKSPACE_RELATIONSHIP_CREATE_ERROR` |
  | `POST /tables/{slug}/relationships/{id}/links` | `LINK_RELATIONSHIP_ERROR` | `WORKSPACE_RELATIONSHIP_LINK_ERROR` |
  | `POST /tables/{slug}/rows` | `CREATE_ROW_ERROR` | `WORKSPACE_ROW_CREATE_ERROR` |
  | `POST /tables/{slug}/rows/imports/csv` | `IMPORT_CSV_ERROR` | `WORKSPACE_ROW_IMPORT_CSV_ERROR` |
  | `POST /tables/{slug}/rows/imports/files/archive` | `ROW_FILE_BATCH_ARCHIVE_ERROR` | `WORKSPACE_FILE_BATCH_UPLOAD_ERROR` |
  | `POST /tables/{slug}/rows/imports/files/commit` | `ROW_FILE_BATCH_COMMIT_ERROR` | `WORKSPACE_FILE_BATCH_COMMIT_ERROR` |
  | `POST /tables/{slug}/rows/{_id}/evaluation` | `EVALUATION_ROW_TABLE_ERROR` | `WORKSPACE_ROW_EVALUATION_ERROR` |
  | `POST /tables/{slug}/rows/{_id}/forum/messages` | `FORUM_MESSAGE_CREATE_ERROR` | `WORKSPACE_ROW_FORUM_MESSAGE_CREATE_ERROR` |
  | `POST /tables/{slug}/rows/{_id}/reaction` | `REACTION_ROW_TABLE_ERROR` | `WORKSPACE_ROW_REACTION_ERROR` |
  | `POST /tables/{slug}/rows/{rowId}/groups/{groupSlug}` | `CREATE_GROUP_ROW_ERROR` | `WORKSPACE_ROW_GROUP_CREATE_ERROR` |
  | `POST /user-group` | `CREATE_USER_GROUP_ERROR` | `ADMINISTRATOR_USER_GROUP_CREATE_ERROR` |
  | `POST /users` | `CREATE_USER_ERROR` | `ADMINISTRATOR_USER_CREATE_ERROR` |
  | `POST /workspaces` | `WORKSPACE_CREATE_ERROR` | `ADMINISTRATOR_WORKSPACE_CREATE_ERROR` |
  | `POST /workspaces/import` | `WORKSPACE_IMPORT_ERROR` | `ADMINISTRATOR_WORKSPACE_IMPORT_ERROR` |
  | `POST /workspaces/{_id}/members` | `WORKSPACE_MEMBER_INVITE_ERROR` | `ADMINISTRATOR_WORKSPACE_MEMBER_INVITE_ERROR` |
  | `PUT /authentication/recovery/update-password` | `UPDATE_PASSWORD_ERROR` | `AUTHENTICATION_SESSION_RESET_PASSWORD_ERROR` |
  | `PUT /profile` | `UPDATE_USER_PROFILE_ERROR` | `ACCOUNT_PROFILE_UPDATE_ERROR` |
  | `PUT /setting` | `SETTINGS_UPDATE_ERROR` | `ADMINISTRATOR_SETTING_UPDATE_ERROR` |
  | `PUT /setup/step/database` | `SETUP_DATABASE_ERROR` | `SETUP_STEP_SUBMIT_DATABASE_ERROR` |
  | `PUT /setup/step/email` | `SETUP_COMPLETE_FAILED`, `SETUP_EMAIL_ERROR` | `SETUP_STEP_SUBMIT_EMAIL_ERROR` |
  | `PUT /setup/step/logos` | `SETUP_LOGOS_ERROR` | `SETUP_STEP_SUBMIT_LOGOS_ERROR` |
  | `PUT /setup/step/name` | `SETUP_NAME_ERROR` | `SETUP_STEP_SUBMIT_NAME_ERROR` |
  | `PUT /setup/step/paging` | `SETUP_PAGING_ERROR` | `SETUP_STEP_SUBMIT_PAGING_ERROR` |
  | `PUT /setup/step/storage` | `SETUP_STORAGE_ERROR` | `SETUP_STEP_SUBMIT_STORAGE_ERROR` |
  | `PUT /setup/step/upload` | `SETUP_UPLOAD_ERROR` | `SETUP_STEP_SUBMIT_UPLOAD_ERROR` |
  | `PUT /storage/uploads/{uploadId}/parts/{partNumber}` | `FILE_RECEIVE_PART_ERROR` | `WORKSPACE_FILE_RECEIVE_PART_ERROR` |
  | `PUT /tables/{slug}` | `UPDATE_TABLE_ERROR` | `WORKSPACE_TABLE_UPDATE_ERROR` |
  | `PUT /tables/{slug}/fields/{_id}` | `UPDATE_FIELD_TABLE_ERROR` | `WORKSPACE_FIELD_UPDATE_ERROR` |
  | `PUT /tables/{slug}/groups/{groupSlug}/fields/{fieldId}` | `UPDATE_GROUP_FIELD_ERROR` | `WORKSPACE_FIELD_GROUP_UPDATE_ERROR` |
  | `PUT /tables/{slug}/relationships/{id}` | `UPDATE_RELATIONSHIP_ERROR` | `WORKSPACE_RELATIONSHIP_UPDATE_ERROR` |
  | `PUT /tables/{slug}/rows/{_id}/forum/messages/{messageId}` | `FORUM_MESSAGE_UPDATE_ERROR` | `WORKSPACE_ROW_FORUM_MESSAGE_UPDATE_ERROR` |
  | `PUT /tables/{slug}/rows/{_id}/forum/messages/{messageId}/mention-read` | `FORUM_MENTION_READ_ERROR` | `WORKSPACE_ROW_FORUM_MESSAGE_MENTION_READ_ERROR` |
  | `PUT /workspaces/{_id}` | `WORKSPACE_UPDATE_ERROR` | `ADMINISTRATOR_WORKSPACE_UPDATE_ERROR` |
  | `PUT /workspaces/{_id}/members/{userId}` | `WORKSPACE_MEMBER_UPDATE_ERROR` | `ADMINISTRATOR_WORKSPACE_MEMBER_UPDATE_GROUPS_ERROR` |

- **QUEBRA:** o MongoDB passa a rodar como replica set de um nó (`rs0`), e a API recusa gravar
  em Mongo standalone: a operação que grava em mais de um lugar (excluir ambiente, criar campo,
  criar usuário, importar tabela…) agora roda numa transação, e transação exige replica set. Antes
  de atualizar uma instalação existente: (1) pare a API e faça backup (`mongodump`); (2) com o
  `docker-compose.oficial.yml` novo, `docker compose -f docker-compose.oficial.yml up -d mongo`
  recria o container com `--replSet rs0` e `--keyFile`, sobre o mesmo volume de dados, e o
  healthcheck roda `rs.initiate()` uma vez sozinho; (3) espere o `mongo` ficar `healthy`; (4) se
  você sobrescreve `DATABASE_URL`, acrescente `&replicaSet=rs0` (dentro da rede do compose,
  host `mongo:27017`) ou `&directConnection=true` (fora dela, por porta publicada); (5) suba o
  resto (`docker compose -f docker-compose.oficial.yml up -d`). Mongo fora do compose: siga o
  passo a passo de `docs/ENV.md` §4.
- **QUEBRA:** `SERVER_API_URL` ou `SERVER_URL` malformada no servidor do app web agora derruba a
  requisição com erro de configuração no log, em vez de ser ignorada em silêncio. Confira as duas
  variáveis antes de atualizar.
- O modelador de processos (BPMN, DMN e formulário) avisa quando não consegue abrir o diagrama ou
  salvar uma alteração, e o campo de arquivo avisa quando não consegue carregar os arquivos já
  salvos. Antes a falha só aparecia no console do navegador.

- Arrastar para reordenar (colunas da tabela, opções do campo lista, campos, itens de
  relacionamento, quadro kanban, categorias, menus e índice do documento) passa a usar a versão
  nova da biblioteca de arraste. Pelo teclado, a seta leva o item direto para a posição vizinha,
  e o leitor de tela anuncia a posição nova. A ordem gravada e o que cada tela faz ao soltar não
  mudam.
- O campo de data digitado (data única ou intervalo) usa a mesma máscara dos campos de CPF e
  telefone: colar, apagar no meio e o `Backspace` em cima da barra passam a manter o cursor no
  lugar. O formato e o intervalo aceitos não mudam.
- **QUEBRA:** CPF, CNPJ e telefone passam a ser gravados só com os dígitos (`52998224725`, e não
  `529.982.247-25`). A tela, a célula da tabela e a exportação em CSV continuam mostrando a
  máscara; o formulário e a API aceitam o valor com ou sem máscara e gravam sem ela; o filtro e a
  busca acham o registro pelo número digitado com ou sem pontuação. Vale para o campo de formato
  CPF, CNPJ ou telefone e para o campo com a regra "É CPF", "É CNPJ" ou "É telefone". Quem lê o
  dado direto (integração pela API, consulta no banco, relatório externo) passa a receber só
  dígitos. Passo do operador: rode as migrations no deploy; a 83 reescreve os valores já gravados,
  no Mongo e no Postgres, e o resumo dela diz quantos registros mudaram. Integração que compara ou
  monta o valor mascarado precisa ser ajustada para os dígitos. Voltar para a versão anterior
  depois da 83 deixa os registros em dígitos, e a versão anterior recusa editá-los até a máscara
  ser digitada de novo.
- Imagem do app menor (de ~940 MB para ~800 MB): o `node_modules` de produção deixa de levar as
  ferramentas de build (`nitro`, plugin do TanStack Start, Rolldown, esbuild, Lightning CSS), e a
  imagem publicada pelo CI empacota o `.output` do build do CI em vez de recompilar o app. O
  self-host (`docker-compose.oficial.yml`) e o Coolify que constrói do repositório seguem com o
  mesmo comando: sem o artifact, o Dockerfile compila o app como antes.
- **QUEBRA (para quem instala):** `PASSWORDS_ENCRYPTION_KEY` passou a ser obrigatória (no mínimo 32
  caracteres, diferente de `COOKIE_SECRET`) e o `COOKIE_SECRET` deixou de cifrar segredo: sem a
  chave, a API não sobe. Passo do operador: rode `backend/scripts/credential-generator.sh` no
  `.env` (ele gera a chave e, se a instalação não a tinha, grava o `COOKIE_SECRET` antigo em
  `PASSWORDS_ENCRYPTION_KEY_PREVIOUS`), ou defina as duas à mão (`openssl rand -hex 32` para a
  nova; a anterior é o `COOKIE_SECRET` de antes). Suba e rode as migrations: a 81 recifra cofre,
  segredos do Setting, credencial da transcrição e conexões de importação com a chave nova. Com o
  resumo da 81 sem "ilegível", remova `PASSWORDS_ENCRYPTION_KEY_PREVIOUS` do `.env`.
- **QUEBRA:** a URL da API do app passa a ser obrigatória no build, com o nome `VITE_API_URL`
  (antes `VITE_API_BASE_URL`, opcional, ou `API_BASE_URL` lida em runtime). O build reprova sem
  ela, e o app não lê mais `API_BASE_URL` nem `VITE_API_BASE_URL` do container: cada instalação tem
  a própria imagem do app. Para atualizar:
  - Coolify que constrói do repositório: no recurso do app, troque o build arg
    `VITE_API_BASE_URL` por `VITE_API_URL` (a URL pública da API) e apague a ENV `API_BASE_URL`.
  - Imagem publicada pelo CI: defina a variável `API_URL` em cada GitHub Environment
    (`producao`, `homologacao`); o job da imagem do app passa a rodar nesse environment e falha
    sem ela.
  - Self-host com o `docker-compose.oficial.yml`: a imagem do Docker Hub traz a URL do ambiente do
    CI. Construa a do app com a sua URL,
    `docker build -f frontend/Dockerfile-production --build-arg VITE_API_URL=<APP_SERVER_URL> -t marcosjhollyfer/lowcodejs-app:<IMAGE_TAG> .`
    (a tag em uso, `latest` por padrão), na raiz do repositório, e suba sem `docker compose pull`
    do app, que traria de volta a do Docker Hub. O `setup.sh --frontend-url` foi aposentado.
  - Self-host pelo compose oficial: o serviço `app` passa a ser construído na instalação com
    `VITE_API_URL` = `APP_SERVER_URL` do `.env`; suba com
    `docker compose -f docker-compose.oficial.yml up -d --build` (e de novo com `--build` quando o
    `APP_SERVER_URL` mudar). O volume `lowcodejs-app-public` saiu (ele só existia para a troca de
    URL por `sed`); pode ser apagado com `docker volume rm lowcodejs_lowcodejs-app-public`.
  - Desenvolvimento: `frontend/.env` com `VITE_API_URL=http://localhost:3000`; sem ela o
    `pnpm dev` não abre mais com o endereço padrão.
- A imagem da API passa a rodar como o usuário `node` (uid 1000) da imagem oficial do Node, não
  mais como `nodejs` (uid 1001). O volume de `_storage/` de uma instalação antiga é passado para o
  novo usuário sozinho, na subida do container; não há passo manual.
- O tema escolhido (claro ou escuro) passa a ser guardado num cookie, e a página já abre no tema
  certo, sem piscar. Quem já tinha escolhido mantém a escolha: ela é levada para o cookie na
  primeira visita. Sem escolha, o app continua seguindo o tema do sistema, e abrir uma tela não
  grava mais nada.
- Botões e alternadores pequenos ficam mais fáceis de acertar no toque: a área clicável tem pelo
  menos 44×44 px, sem mudar o tamanho do desenho.
- **QUEBRA (para app mais novo que a API):** a reconexão do socket de notificações e de progresso
  de job só renova a sessão pelo `code` que a API manda na recusa do handshake; o app deixa de
  comparar a frase em português. Uma API antiga, que recusava o handshake sem `code`, não tem mais
  a sessão renovada pelo socket: a tela volta a receber eventos depois de recarregar. Atualize a
  API junto com o app.
- **QUEBRA (para cliente da API que compara o texto exato):** as mensagens das ferramentas de
  quadro do acesso de agente (MCP) passam a ter acento ("Informe o título", "O quadro não tem
  campo de título", "Informe o comentário", "Informe a posição do item", "Informe se o item está
  concluído"). Compare o `code`, nunca a `message`.
- **QUEBRA (para cliente da API que compara o texto exato):** as mensagens de validação da API
  passam a escrever os rótulos com acento: "o título", "as notificações", "o valor padrão", "o
  código", "o vínculo" e "o lado excluído". Na criação de ambiente, o campo do molde passa a se
  chamar "o ambiente de origem" (antes a API dizia "a tabela de origem" e a tela, "o molde do
  ambiente"); a tela e a API mostram agora o mesmo texto.
- A mensagem de cada campo recusado (`errors` da resposta de erro) passa a vir no idioma de quem
  pediu, como a `message`; antes ficava sempre em português. Em pt-BR nada muda.
- **QUEBRA (para quem usa a API logado com o navegador em outro idioma):** com sessão, as mensagens
  passam a sair no idioma da conta, e não mais no `Accept-Language` do navegador. Toda conta que
  já existe fica em português (migration 82). Rode o `migrate` antes de subir a API, como sempre;
  quem quer outro idioma troca no `PUT /profile` com `locale` (`es` ou `en`). O acesso aberto antes
  da atualização segue no idioma do navegador até renovar a sessão, em no máximo 15 minutos.
- **QUEBRA (para cliente da API que tratava o 404):** a lixeira responde 409 quando o item existe
  mas está do outro lado, em vez do 404 de item inexistente. Enviar à lixeira o que já está nela
  responde `<RECURSO>_ALREADY_ARCHIVED`; restaurar ou excluir de vez o que não está na lixeira
  responde `<RECURSO>_NOT_ARCHIVED`. Vale para menus (`MENU_*`), grupos de usuários
  (`USER_GROUP_*`), o arquivar e restaurar de ambientes (`WORKSPACE_*`) e o restaurar e excluir de
  vez de usuários (`USER_NOT_ARCHIVED`). O 404 fica só para o que não existe. A revogação
  repetida da credencial de agente segue com o 404 único, de propósito.
- No detalhe do card do Kanban, Membros, Data de início e Data de vencimento agora se editam clicando
  no próprio valor, como a descrição e os campos adicionais: o editor abre no lugar e o clique fora
  grava. Os botões da barra rápida continuam funcionando.
- O quadro Kanban rola com fluidez mesmo com centenas de cards: o navegador deixa de pintar e
  calcular o layout dos cards fora da tela. Numa coluna de 224 cards a rolagem passou de ~55 para
  mais de 190 quadros por segundo.
- O assistente de IA pede confirmação antes de gravar: toda criação, alteração ou exclusão que ele
  propõe aparece no chat como um cartão com o que vai mudar, com Aprovar e Recusar, e só é aplicada
  depois de aprovada. Sem resposta em 2 minutos, nada é gravado. Consultas seguem diretas. Agentes
  conectados por credencial ao quadro Kanban (`/mcp`) continuam lendo, mas não gravam mais: a
  escrita responde que precisa de confirmação no app.
- **QUEBRA:** as migrations deixam de rodar no boot da API. Antes de subir uma versão nova, rode
  `docker compose -f docker-compose.oficial.yml up -d` (o serviço `migrate` roda sozinho antes da
  API) ou, no Coolify, configure o *Post-deployment command* `sh scripts/migrate.sh` (o *Pre-deployment* roda
  na versão que está saindo e atrasaria cada migration nova em um deploy). A API passa a
  subir em segundos e roda como usuário sem privilégio.
- Editar usuário, grupo e menu ganhou endereço próprio (`/…/<id>/edit`) e criar passou para
  `/…/new`; os endereços antigos (`/…/create` e `?mode=edit`) continuam abrindo a tela certa.
- O log da API sai todo pelo logger da aplicação, em JSON de uma linha, com o erro no campo `err`;
  avisos e mensagens de worker, storage, extensão e desligamento deixam de sair como texto solto no
  console do container.
- Quando o salvar esbarra num conflito com outra alteração, o aviso traz "Tentar de novo",
  sem perder o que foi digitado.
- Buscadores: cada página passa a ter o próprio endereço canônico (antes todas apontavam para a
  raiz); cadastro, recuperação de senha, instalação e "Página não encontrada" saem do
  índice (`noindex`) e da `sitemap.xml`, e o login em `/` continua indexado como página inicial; o registro compartilhado leva a trilha tabela → registro
  para o resultado da busca.
- O token de acesso da sessão vale 15 minutos (era 24 horas); a sessão continua de 7 dias pelo
  token de renovação, e o app renova sozinho (requisição e sockets de notificação, chat e
  progresso). Quem copia o cookie de acesso para um script precisa renovar pelo
  `POST /authentication/refresh-token`.
- **QUEBRA (só para cliente fora do navegador que usa o cookie de sessão):** escrita (`POST`,
  `PUT`, `PATCH`, `DELETE`) com o cookie de sessão e sem `Origin` recebe 403 `FORBIDDEN`, a menos
  que venha com `Sec-Fetch-Site: same-origin` ou `same-site`. O navegador manda esses cabeçalhos
  sozinho, então o app não muda; MCP e integração por token de IA, que não usam cookie, também
  não. Script que faz login e reaproveita o cookie passa a mandar o `Origin` do app.
- O card de atividade recente do dashboard mostra há quanto tempo foi no formato curto do sino de
  notificações ("há 3h", "há 2d"), e não mais "há cerca de 3 horas".
- O editor de texto rico grava o documento do Tiptap (JSON) em vez de Markdown. Conteúdo antigo
  continua aparecendo e é regravado no formato novo na primeira edição. A busca em texto rico
  casa só o texto, não a marcação. Bloco de código ganha realce de sintaxe na leitura e no chat.
- `POST /files` com tamanho declarado acima do teto responde 422 `FILE_TOO_LARGE` (era 413), sem
  registro nem URL de envio.
- O cadastro não diz mais se um e-mail já tem conta: a tela confirma o cadastro do mesmo jeito,
  e quem já tinha conta recebe um e-mail avisando da tentativa, com o caminho para entrar ou
  recuperar a senha.

- **QUEBRA:** os scripts de instalação mudaram de lugar: `./setup.sh` e `./credential-generator.sh`
  agora são `./backend/scripts/setup.sh` e `./backend/scripts/credential-generator.sh`, e o guia
  de instalação passou do `install.md` para o `README.md`. O `docker-compose.yml` de
  desenvolvimento da raiz saiu: em dev a infraestrutura sobe por `backend/docker-compose.yml`, em
  portas próprias (Mongo 27117, Redis 6479, Postgres 5532), e a API e o app rodam com `pnpm dev`.
  A instalação por `docker-compose.oficial.yml` não muda.
- **QUEBRA:** o script de backup passou de `./scripts/backup.sh` para
  `./backend/scripts/backup.sh`. Quem agendou o backup no cron troca o caminho na linha do
  agendamento; o script continua lendo o `.env` do diretório em que roda.

- Backend reorganizado pelo padrão Maiyu (frente B): cada service, hook e store na pasta com o
  próprio nome, um validator por ação, recusa de escrita tipada com tradução única para a
  resposta HTTP, `process.env` lido só pelo leitor de ENV e `pnpm check` compondo lint, tipos,
  OpenAPI, `pattern:check` e baseline de autorização. O comportamento da API não muda.
- Specs do backend ao lado do que cobrem (frente S): uma spec por ação, unitárias em
  `*.unit.spec.ts` com config própria, dublês por factory tipada sem cast e piso de cobertura no
  `pnpm test:coverage`.
- Frontend reorganizado pelo padrão Maiyu (frente F): formulários de usuários, grupos, menus e
  tabelas pelo mesmo `useResourceForm`, kit de tabela, menu de ações da linha e upload em
  `components/common/`, editor rico como componente composto e validators com os mesmos nomes do
  backend.
- Código do backend e do frontend formatado pelo Prettier sem ponto-e-vírgula.
- Régua do padrão Maiyu sincronizada: `_standards/` no lugar de `_padroes/`, skills e plugins da
  casa versionados em `.claude/`.
- Dependências na última versão publicada, com Fastify 5.12.7, Vitest 5 e TypeScript 6.0.3.
- Storage S3-compatível de produção é só AWS S3 ou Cloudflare R2; MinIO fica para
  desenvolvimento e CI (`DECISIONS.md` #11).
- Códigos de erro unificados: e-mail já em uso responde `USER_ALREADY_EXISTS` também na edição de
  usuário, e a recusa de campo em 422 do perfil e do grupo que engloba grupo de sistema responde
  `VALIDATION_ERROR`, como a validação dos outros formulários.
- Erro de requisição barrado pelo próprio servidor (corpo JSON vazio, tipo de conteúdo sem suporte,
  corpo grande demais) responde com código estável (`INVALID_PARAMETERS`, `UNSUPPORTED_MEDIA_TYPE`,
  `PAYLOAD_TOO_LARGE`) e mensagem em português, e não mais com o código interno `FST_ERR_*`.

### Descontinuado

- As variáveis de ambiente `ALLOWED_ORIGINS` e `TRUST_PROXY` passam a se chamar `CORS_ORIGINS` e
  `TRUSTED_PROXIES`. Os nomes antigos continuam valendo nesta versão, com um aviso no log da API
  pedindo a troca, e deixam de ser lidos na próxima.

### Removido

- Agendador de tarefas interno (`@Cron`, `@Interval`, `@Timeout`), que não tinha nenhum uso. A
  variável `SCHEDULER_ENABLED` e a dependência `cron` saem junto; instalação que a definia pode
  apagá-la do `.env`.
- **QUEBRA:** os `Dockerfile-coolify` da API e do app. O Coolify que constrói a partir do
  repositório passa a usar os `Dockerfile-production` com *Base Directory* `/` e *Dockerfile
  Location* `/backend/Dockerfile-production` ou `/frontend/Dockerfile-production` (passo a passo no
  `README.md`, "Deploy no Coolify"); com a *Base Directory* antiga (`/backend`, `/frontend`) o
  build falha. Quem puxa a imagem do Docker Hub não muda nada.

### Corrigido

- No kanban, o nome longo de uma lista é cortado com reticências e aparece inteiro ao passar o
  mouse; o contador de cards e o botão de ações ficam à direita, sem cobrir o nome.
- No kanban, um card com título comprido sem espaços não empurra mais os cards da coluna para
  fora da borda, e as setas de mover o card não ficam por cima do título.
- Quadro kanban: o card salvo no diálogo aparece atualizado na hora em todas as listas da tabela, e o quadro aberto busca de novo a cada 10 s (com a aba visível, pausando durante o arraste), então o que outro usuário ou outra aba altera aparece sem F5.
- Temas: o rótulo dos grupos do menu lateral, o texto discreto e o item ativo do menu passam no contraste mínimo em todos os temas.
- Links para áreas protegidas abertos sem sessão levam ao login, mesmo com muitos visitantes ao mesmo tempo, em vez de mostrar "Algo deu errado".
- Campos condicionais: abrir "Configurar condicionais" fecha o menu de configuração, que ficava por cima do painel.
- Editor de texto: o menu de título fecha ao escolher o estilo do bloco.
- Transcrição de documentos: escolher "Padrão do servidor" volta mesmo ao modelo padrão depois de um modelo ter sido escolhido.
- Repositório de apps: os registros de exemplo com CNPJ e CPF passam na validação, e a instalação desses apps deixa de falhar.
- Kanban: adicionar, renomear e mover listas só aparece para quem pode editar campos da tabela, em vez de terminar em erro de permissão.
- Avisos de sucesso, erro, alerta e informação: o texto passa no contraste mínimo no modo claro.
- Editor de texto: clicar numa cor da paleta aplica essa cor, e não a vizinha.
- Histórico de erros: marcar um erro como resolvido tira ele da lista "Em aberto" na hora.
- Listas: arrastar uma coluna para outra posição volta a funcionar quando o título da coluna é curto.
- Formulários: clicar duas vezes em "Criar" cria um registro só (grupos, menus, usuários e campos).
- Formulários com editor de texto: salvar logo depois de digitar envia o texto digitado.
- Editor de texto: o contador de caracteres e os botões ativos da barra (negrito, listas, título, link) acompanham a digitação.
- Menus: um módulo de extensão ligado no ambiente pode virar item de menu, e o erro "Selecione um módulo" aparece no envio.
- Registros: descartar um rascunho não mostra mais "Erro ao salvar o registro".
- Listas: o botão de opções da coluna não perde o clique para os botões de mover coluna.
- Seletores com "Carregar mais": cada página é pedida uma vez só.
- Registro: o item de um campo de grupo volta a se salvar sozinho quando os campos obrigatórios são preenchidos.
- Kanban: "Editar" num comentário do card deixa o cursor no editor, pronto para digitar.
- Listas de registros: arrastar a borda do cabeçalho volta a mudar a largura da coluna com o mouse.
- Usuários, grupos, menus, extensões, ambientes, configurações e ferramentas: ao abrir a tela, aparece o esqueleto da tabela no lugar de um "Carregando…" genérico.
- Celular: "Esqueceu a senha?" e o título dos cartões de registro ficaram mais fáceis de tocar.
- Sino: clicar numa notificação que não leva a lugar nenhum marca como lida e mantém a lista aberta.
- Kanban: o card volta a ser arrastado com o mouse de qualquer ponto, não só pela alça.
- Leitor de tela: "Voltar ao início", os botões "Editar" das telas de detalhe, "Novo grupo" dos metadados e o "Abrir" de link no editor são anunciados como link, e não como botão.
- Leitor de tela e controle por voz: o botão do perfil, o sino, o seletor de ambiente e os membros do card do kanban têm no nome o mesmo texto que aparece na tela, e o editor de mensagens do fórum ganhou nome. Em tela de toque, o campo de várias escolhas também tem 44 px.
- Visão Fórum: a tela volta a abrir (quebrava com "Algo deu errado" logo ao entrar).
- Criar a partir de um arquivo: no celular, os cinco passos cabem na tela.
- Ambientes: a descrição longa quebra em linhas e o botão "Entrar" volta a aparecer na tela, sem rolar a tabela.
- Listas no celular: o seletor "Ordenar por" mostra a opção inteira (antes cortava em "Criado em (d…").
- Visão Documentos: a área ocupa a altura que sobra da tela em vez de uma conta fixa, e o cabeçalho em duas linhas no celular não corta mais o fim do conteúdo.
- Detalhe da tabela: a página rola pelo teclado (Tab até a área e setas), mesmo sem nenhum botão no conteúdo.
- Calendário, visão de semana: os eventos usam a cor escolhida misturada ao fundo, com texto legível em qualquer cor (antes, texto branco sobre cor clara sumia).
- O verde dos selos de status ("Ativo", "Sucesso") ficou um pouco mais escuro no tema claro e passa no contraste mínimo de leitura em todos os temas.
- Kanban: as datas de início e vencimento do card aparecem inteiras, uma por linha quando o card é estreito (antes o ano era cortado).
- Lista, menu, seletor e popover abertos de dentro de uma janela (diálogo ou painel lateral) ficam sempre por cima dela, e a dica (tooltip) fica acima de tudo.
- Na importação entre instalações, quando o limite de falhas é atingido, o relatório diz que a importação parou por isso, em vez de "Erro inesperado".
- Se a importação de tabelas falha no meio, as tabelas que ela já tinha criado são apagadas, e o aviso de que nada foi concluído volta a ser verdade.
- No modelador de processos (BPM), se aplicar o mapeamento falha no meio, a tabela criada por ele é apagada e o código dos métodos das tabelas existentes volta ao que era.
- No passo do segredo de instalação, clicar duas vezes em Continuar não confere o segredo duas vezes; o botão mostra que está conferindo.
- No detalhe do card do kanban, campos que você não está editando passam a mostrar o valor atualizado quando o registro muda em outra aba, sem apagar o que está sendo digitado.
- Ao editar um canal de Senhas, os membros já salvos aparecem logo na primeira exibição do seletor.
- Na importação de tabelas, a tabela sem nome aparece como "não informado" no idioma escolhido.
- As mensagens de validação de menu, campo, URL, código IIFE e número positivo aparecem em espanhol e inglês (antes ficavam em português).
- Ordenação de cartões do kanban, de eventos do calendário e de membros da área de trabalho, a leitura de datas por extenso no seletor e a média das avaliações seguem o idioma escolhido.
- Os nomes dos filtros das listas de tabelas, usuários, menus, grupos, logs, logs de erro e processos BPM aparecem no idioma escolhido.
- Depois de mandar um registro para a lixeira, o foco do teclado volta para o botão de ações da linha vizinha também em espanhol e inglês (antes só em português).
- Convidar a mesma pessoa duas vezes ao mesmo tempo responde "já é membro" em vez de erro interno.
- Criar duas vezes ao mesmo tempo um grupo de metadados de usuário com o mesmo nome não cria
  mais um grupo repetido; instalação que já tem repetido recebe a lista na migration 94, sem
  nada apagado.
- Criar um workspace que falha no meio (banco de dados ou cópia da estrutura) não deixa mais o
  ambiente pela metade nem o identificador preso: o que foi criado é desfeito.
- Importar uma tabela de um `.zip` que falha no meio descarta os anexos já gravados.
- Campo enviado para a lixeira guarda a data do servidor, não a que a tela mandou.

- Google Drive: criar uma planilha ou apresentação pela lista avisa "Planilha criada…" ou "Apresentação criada…", não mais "Documento criado…".
- Google Drive: se a capa de um arquivo não puder ser gravada no armazenamento, o arquivo entra na lista sem capa, em vez de a inserção inteira falhar.
- Google Drive: ao inserir arquivos pelo menu da lista aparece "Inserindo N arquivo(s) do Google Drive…" até o resultado; antes a tela ficava parada.
- Envio de arquivos volta a funcionar em instalações que vieram de uma versão anterior: a API não conseguia gravar na pasta de arquivos por causa do dono antigo do volume.
- Google Drive: autorizar o acesso na janela do Google não termina mais em "O acesso ao Google Drive não foi autorizado"; o cabeçalho de isolamento da página impedia a janela de devolver a autorização.
- Google Drive: salvar o mapeamento de campos e importar para uma lista nova com algum metadado desmarcado não falha mais com "Requisição inválida".
- Mover um card do kanban para outra coluna não derruba mais a tela (erro `removeChild`).
- Listagem de tabela: na primeira visita só aparecem as colunas que cabem na largura da tela, sem nomes de coluna sobrepostos (caso comum após importar uma planilha com muitos campos); as demais ficam em "Colunas".
- O menu CSV da tabela volta para quem está num grupo de sistema (Registrado, Gerente, Administrador) com "Baixar CSV" ou "Enviar CSV" liberados para o grupo: a capacidade que faltava no grupo é concedida no deploy.
- Documentos: buscar ou filtrar passa a listar os arquivos de todas as pastas, não só os da pasta aberta; ao escolher uma pasta, os filtros saem.
- A edição de um menu do tipo página volta a exigir o conteúdo, e a de link externo, o endereço.
- A busca de usuários aceita de novo 20 itens por página.
- A importação de esquema aceita as marcações "true"/"false" escritas como texto no YAML.
- Reações simultâneas do mesmo usuário no Postgres não deixam voto duplicado.
- Dois cadastros simultâneos do mesmo menu ou do mesmo grupo de usuário não criam mais dois itens com o mesmo endereço: o segundo recebe 409 (índice único de slug; a migration 91 relata slug repetido e só cria o índice com a base limpa).
- Duas reações ou avaliações simultâneas do mesmo usuário na mesma linha deixam no máximo um voto dele e nenhum registro órfão; a requisição que perde a corrida recebe 409.
- Duas criações simultâneas da mesma tabela ou do mesmo ambiente respondem 409 para a segunda, em vez de erro 500.
- O envio de arquivos soltos aceita o cabeçalho opcional `Idempotency-Key` e repete a mesma resposta (mesmo lote, mesmo job) em vez de criar outro; duas migrações de storage iniciadas ao mesmo tempo enfileiram um job só.
- A imagem da API passa a levar os templates de tema: sem eles, a área administrativa ficava sem o tema `default` e o log repetia `[Templates] Folder /app/templates not found`.
- Erro do assistente de IA aparece no registro de erros do ambiente, com a causa, para o administrador; antes a pessoa via "Erro inesperado" e não ficava rastro.
- Detalhe do usuário dentro de um ambiente mostra os grupos daquele ambiente, que são os que dão acesso ali; antes mostrava o grupo da conta na instalação, e o usuário de um grupo só leitor parecia ter permissão de criar registro.
- Campo criado pela API, pelo MCP ou pelo assistente sem as permissões de visibilidade volta a aparecer na lista, no filtro, no formulário e no detalhe; o campo novo nasce visível para todos.
- Kanban: Esc num campo em edição no card (membros, datas, lista, título, descrição) cancela a alteração e mantém o card aberto; antes gravava e fechava o card.
- Importar schema: quando nenhuma tabela é criada (todas já existem), a tela mostra o erro de cada uma em vez de um resultado vazio de sucesso.
- Detalhe do registro: um relacionamento sem os vinculados carregados mostra o total ("1 registro(s) vinculado(s)") em vez de "e mais 1" sozinho.
- Modelador BPM: salvar um diagrama com XML inválido avisa na hora, em vez de só falhar depois ao analisar.
- Plugin Registrar IP: só grava o IP nas tabelas em que o plugin foi habilitado.
- Itens de grupo: editar um item já publicado não o devolve mais a rascunho.
- Novo registro: Cancelar ou Voltar com um rascunho já salvo sempre pergunta se você quer descartar ou manter o rascunho.
- Filtros: a opção "Vazio" saiu das listas do sistema (Logs, usuários, menus, grupos), onde só zerava a lista, e o leitor de tela diz de qual campo é cada "Vazio".
- Quem já está logado e abre a tela de redefinir senha vai para o Perfil, onde troca a senha.
- Editar tabela: apertar Enter na busca de Convidados não salva mais o formulário no meio da escolha.
- Textos: "Adicionar seção" no layout Documento, "Revisão" e "cartão" no Kanban.
- Kanban: o @ no comentário do card só sugere quem consegue ver a tabela e o card.
- Importar tabelas aceita o .zip de "Exportar com arquivos" e traz de volta os anexos dos registros, em arquivos novos.
- Kanban: editar um comentário do card volta a gravar, agora com os botões Salvar e Cancelar; Esc cancela a edição sem fechar o card.
- O formulário de registro volta a aceitar espaço, pontuação e acento no texto curto de formato
  alfanumérico (o padrão de campo novo, dos modelos e da importação): desde que passou a conferir
  pelas regras da API, recusava "Ana Maria". Só letras e números continua sendo a regra
  configurável "alfanumérico" do campo.
- **QUEBRA:** editar um campo para o slug de um campo que está na lixeira responde
  `409 FIELD_SLUG_IN_TRASH` (antes passava e terminava em erro 500), como já faz a criação;
  restaure ou exclua de vez o campo da lixeira. `PUT /tables/{slug}/fields/{_id}` ganha esse
  código; no grupo de campos a resposta segue o `409` de slug em uso do grupo.
- Relacionamento 1:N criado pelo campo: no Postgres, a tabela do outro lado mostra de novo as
  linhas vinculadas na listagem (saía vazia); nos dois bancos, "esconder já vinculados" não
  esconde mais a linha que ainda não tem vínculo. O relacionamento criado antes desta versão é
  reparado pela migration 85 no `migrate` da atualização.
- Extensões de plugin voltam a aparecer no lugar da tela que o manifesto declara: a migration 05
  tinha zerado os `slots` de toda extensão, e a migration 86 os devolve a partir do manifesto
  gravado no `migrate` da atualização.
- O link amigável do registro abre para as linhas antigas das tabelas com campo de slug: a
  migration 72 não preenchia o slug delas, e a migration 87 preenche (Mongo e Postgres) no
  `migrate` da atualização.
- Exportar e importar tabelas relacionadas mantém o vínculo entre as linhas (1:N e N:N): a
  cópia importada aponta para a cópia da tabela relacionada. Arquivo exportado antes desta
  versão continua importando sem os vínculos; exporte de novo.
- A API responde em espanhol e inglês também o que ainda saía em português: o texto de `errors`
  por campo, as mensagens de sucesso (testar conexão, excluir arquivo, sair, gerar dados de
  teste), as recusas e avisos dos sockets (notificações, jobs e assistente de IA) e as regras de
  validação próprias do backend. Os e-mails (recuperação e troca de senha, cadastro, conta criada
  ou alterada, menção no fórum e no Kanban) saem no idioma da conta (`users.locale`), e o
  cadastro grava o idioma da tela em que a conta nasceu. Frases em português sem acento
  corrigidas ("Vínculo não encontrado", "já foi escolhido nesta instalação", "não é do tipo
  DATE"). As recusas do socket perdem o ponto final ("Sessão expirada"); o cliente compara o
  `code`.
- No Gantt, a linha de hoje não passa mais por cima do cabeçalho de datas ao rolar; os
  cabeçalhos grudados (tabela, Gantt, agenda, documento, configurações) ficam acima do conteúdo
  dos cartões, e o link "pular para o conteúdo" fica acima de tudo.
- Uma tabela criada no ambiente padrão e outra com o mesmo nome criada fora dele não compartilham
  mais os mesmos registros: o nome (slug) já em uso no outro lado agora é recusado.
- Enviar ou restaurar uma versão de arquivo em Documentos aparece no histórico do item como edição.
- A instalação (`setup.sh`) não para mais com erro quando o projeto não tem `.env.test`.
- Corrigida a tela de editar tabela, que ficava espremida à esquerda: agora ocupa a largura toda,
  como a de detalhes.
- Editar, mandar para a lixeira ou restaurar um registro (tabela, campo, usuário, grupo, menu,
  relacionamento, membro, ambiente) que outra pessoa apagou no mesmo instante responde
  "não encontrado" (404), como quando ele já não existia, em vez de erro interno (500).
- Com "reduzir movimento" ligado no sistema, popups, menus e telas de login e setup deixam de
  deslizar e crescer, mas mantêm o fade que mostra o que abriu ou fechou.
- Logos, miniaturas e anexos reservam o espaço antes de carregar (a tela não pula), e as
  imagens fora da área visível só baixam quando chegam perto dela.
- Leitores de tela leem a mensagem de erro junto do campo inválido também no login, no setup,
  nos diálogos de workspace, de quadro, de fórum e de documento, nas configurações e nas
  ferramentas de extensão.
- Leitores de tela deixam de anunciar os ícones decorativos de botões e menus; os poucos ícones
  que carregam sentido sozinhos (carregando, notificação lida, coluna incompleta na importação)
  continuam com nome.
- O atalho de teclado exibido nas telas (como ⌘K da busca) e os demais textos de apoio sobre fundo
  cinza ficaram um pouco mais escuros e passam a ter o contraste mínimo de leitura (4,5:1).
- Com a barra lateral recolhida, o botão de troca de ambiente agora é anunciado pelo leitor de tela
  ("Trocar ambiente: <nome>") em vez de um botão sem nome.
- O primeiro clique em "Salvar" não se perde mais quando o campo em foco mostra um erro ao perder
  o foco: o formulário é enviado (e aponta o campo inválido) sem precisar clicar de novo.
- O código embed da tabela volta a funcionar: a página da tabela pode ser incorporada em outro
  site (e a prévia do diálogo "Código embed" aparece). As demais telas continuam sem poder ser
  enquadradas.
- Item de menu do tipo Tabela volta a aparecer na barra lateral de quem não é MASTER e tem acesso
  à tabela.
- Operação que grava em mais de um lugar e falha no meio desfaz o que já tinha gravado: criar
  conta não deixa mais o e-mail preso numa conta sem acesso, renomear tabela não deixa os
  registros inacessíveis, criar ou excluir campo não deixa campo órfão, clonar ou importar tabela
  não deixa tabela pela metade, entre outros. Vale para Mongo sem replica set.
- Notificações e progresso de importação, migração e lote de arquivos não param mais quando o
  token de acesso vence com a aba aberta: o socket renova a sessão e reconecta sozinho, e, se a
  sessão acabou, leva ao login como as outras telas.
- O gráfico mensal do dashboard agrupa pelo mês no fuso da instância: registro criado na noite do
  último dia do mês não cai mais no mês seguinte.
- Postar ou editar mensagem no fórum e editar um registro (responsável de card ou evento,
  menção em comentário) não respondem mais erro quando só a notificação falha: a escrita já
  feita vale, e a falha da notificação fica no log do servidor.
- Errar a senha atual ao trocar a senha no perfil mostra o erro no campo; antes a tela ia para o
  login como se a sessão tivesse acabado.
- Clicar duas vezes em Salvar num cartão das configurações grava uma vez só.
- No fórum, o canal recém-criado abre na hora; antes a tela continuava no canal anterior.
- No card do kanban, o texto digitado num campo logo antes de clicar fora é salvo; antes os
  últimos caracteres se perdiam.
- Editar um registro mostra as opções já escolhidas nos campos de seleção; antes o campo abria
  vazio e salvar apagava o valor.
- Desvincular um registro espera a resposta com o diálogo aberto, e só o botão do vínculo em
  curso fica bloqueado.
- O segredo de instalação sai da aba do navegador quando o setup termina; antes ficava guardado
  até a aba fechar.
- Notificação de evento ou registro abre o registro certo: o link com `?rowId=` levava a uma
  tabela inexistente.
- Entrar, cadastro e redefinição de senha levam o foco ao primeiro campo inválido quando o envio é
  recusado.
- Deploy do frontend parava no `pnpm install --frozen-lockfile`: o lock e os Dockerfiles passam a
  usar o mesmo pnpm 12.11.2 do `packageManager`.
- Datas exibidas no frontend (células, fórum, comentários, anexos, cofre de senhas, importação,
  nome do CSV) saem no fuso de exibição configurado, e não no fuso do navegador.
- Erro ao remover arquivo e ao criar agendamento mostra a mensagem certa do código de erro, como
  nas outras telas.
- Exportação de campo mostra o nome do grupo de sistema em português.
- Job que já estava na fila durante o deploy continua válido depois da troca de `userId` para
  `actorUserId`.
- Migration que cifra os segredos do Setting passa a rodar no boot, sem passo manual.
- Boot do backend sem o aviso de opção deprecada do Fastify (`FSTDEP022`).
- Link do registro relacionado na grade leva o prefixo do ambiente (`/w/<ambiente>`) e abre o
  registro certo mesmo fora do ambiente ativo.
- Fórum abre com o armazenamento do navegador bloqueado (aba privada, política do navegador).
- Sessão que vence no meio do uso leva ao login e volta para a mesma tela depois de entrar, em vez
  de mostrar um aviso de erro.
- Concluir ou cancelar o envio de arquivo duas vezes (rede que perdeu a resposta) não dá mais 404: a
  segunda conclusão devolve o mesmo arquivo e o segundo cancelamento responde 204.
- Remover arquivo cujo binário não pôde ser apagado no armazenamento passa a responder erro e manter o
  registro, em vez de responder sucesso e deixar o binário órfão. O e-mail de menção em card do
  kanban sai pela fila de e-mail, com nova tentativa quando o SMTP falha.

[Não lançado]: https://github.com/lowcodejsorg/lowcodejs/commits/develop

### Segurança

- A transcrição de documentos tem cota de 10 pedidos por minuto por usuário.

- **QUEBRA:** o índice único de slug de menu e de grupo de usuário (migration 91) só é criado se não houver slug repetido entre os itens vivos de um ambiente; com repetido, a migration lista os itens, não apaga nada e fica pendente até alguém renomear ou apagar o item a mais (`ARCHITECTURE.md` §9.2).
- A suíte de testes e o `seed:test-users` recusam rodar contra um banco que não está na máquina, pelo host do `DATABASE_URL`, mesmo com `NODE_ENV=development`.
- **QUEBRA:** link com `tel:` deixa de valer em conteúdo rico, no menu e nos botões de ação (só `http`, `https` e `mailto`, `_standards/frontend.md` §8). Link `tel:` já gravado não abre mais; quem precisa do telefone usa o campo de telefone da tabela.
- A API recusa, ao gravar, texto rico (campo de formato "texto rico") com link fora de `http`, `https` e `mailto` (422 no campo): antes só o editor conferia, então quem escrevia pela API gravava `data:` ou `javascript:`.
- Sair da conta e trocar de conta ativa passam a encerrar os sockets abertos da conta que saiu (o aviso de notificações, o chat e as importações); antes eles seguiam recebendo eventos até a reconexão. O app reconecta sozinho com a sessão nova.
- Não dá mais para criar ou renomear um campo com nome reservado (`constructor`, `prototype`, `__proto__`, `_id`, nome com `$` no começo ou com ponto): a API responde 422 apontando o nome. Campo que já existia com esse nome continua como está.
- **QUEBRA:** trocar o próprio e-mail em Perfil (`PUT /profile`) não muda mais o e-mail de acesso na hora: o endereço novo fica pendente, a conta recebe no endereço novo um link de confirmação (vale 10 minutos, uma vez) e o endereço antigo recebe um aviso. Só depois de abrir o link (`/profile?confirm-email=<código>`, que chama `POST /profile/confirm-email`) o e-mail vira o de acesso e as sessões abertas caem (a pessoa entra de novo com o e-mail novo). Quem consome a API e esperava ver o e-mail novo na resposta do `PUT /profile` passa a ver o antigo. Sem migration: a conta guardada antes lê "sem pendência". A edição do e-mail de outra conta pela administração continua valendo na hora e descarta um pedido pendente (`docs/ARCHITECTURE.md` §9.2: sem passo extra).
- **QUEBRA:** toda chave do Redis e toda fila do BullMQ passam a levar o projeto e o ambiente (`lowcodejs:<NODE_ENV>:`; fila em `lowcodejs:<NODE_ENV>:bull`), para duas instalações ou dois ambientes no mesmo Redis não se lerem nem se sobrescreverem. A versão nova não enxerga as chaves antigas: sessões, contadores de limite e o job que esperava na fila somem uma vez (`docs/ARCHITECTURE.md` §9.2, passo 5).
- O job de e-mail na fila não guarda mais endereço, nome nem código em claro: destinatários e dados do modelo vão num envelope cifrado com a chave da instalação, e o worker confere de novo se a conta ainda existe antes de enviar (menção de fórum e de Kanban para conta que foi para a lixeira não envia). O mesmo e-mail pedido duas vezes no mesmo minuto vira um job só.
- **QUEBRA:** o token de sessão passa a levar `iss` (`lowcodejs-api`) e `aud` (`lowcodejs-app`), e a verificação exige os dois e o `exp`. Toda sessão aberta antes desta versão cai uma vez e a pessoa entra de novo (`docs/ARCHITECTURE.md` §9.2, passo 2). Um token assinado com a mesma chave para outro serviço deixa de valer.
- Toda resposta de uma requisição com sessão (cookie de acesso, de renovação ou `Authorization`) sai com `Cache-Control: private, no-store`, para cache compartilhado nunca guardar o que depende de quem pediu; a rota que declara o próprio `Cache-Control` (download de CSV, cofre) mantém o dela.
- Cofre de senhas: a lista de senhas não traz mais as senhas; cada uma é lida só quando você clica em Revelar, Copiar ou Editar.
- Menção com @ em comentário do Kanban só notifica quem consegue abrir a tabela e o card; membro do ambiente sem acesso não recebe o título nem o texto do comentário.
- Visitante sem login de tabela pública deixa de receber o e-mail de quem criou ou editou o registro e dos usuários do campo Usuário; vê só o nome.
- Excluir registro permanentemente e esvaziar a lixeira de registros passam a ser só do MASTER também na API; quem tem "Remover registro" manda para a lixeira, e a tela deixa de mostrar os botões de exclusão definitiva a quem não é MASTER.
- Convidado da tabela como Editor, Colaborador ou Leitor só faz o que o grupo da conta também permite: um usuário Registrado convidado como Editor não edita nem remove registros.
- **QUEBRA:** exportar tabela (JSON e zip com anexos) não leva mais o valor de campo de senha, para ninguém, nem para o dono da tabela. Antes, quem só podia ler a tabela recebia o hash da senha no pacote, e o export do dono falhava. Ao importar o pacote, os campos de senha chegam vazios e precisam ser preenchidos de novo.
- A API e o serviço `migrate` do `docker-compose.oficial.yml` passam a rodar sempre com `NODE_ENV=production`. Antes, o `NODE_ENV=development` do `.env` gerado a partir do `.env.example` sobrepunha o da imagem e a instalação podia subir em modo de desenvolvimento.

- **QUEBRA:** em produção o app passa a impor a política de conteúdo (`Content-Security-Policy`):
  só roda script do próprio app com o nonce da requisição, sem `<object>` e sem `<base>` de outra
  origem. Antes ela era só relatório, salvo com `CSP_ENFORCE=true`. O que o operador faz: nada;
  se alguma tela parar de funcionar, `CSP_ENFORCE=false` no serviço web volta ao modo relatório
  enquanto o problema é corrigido.
- **QUEBRA:** em produção o navegador só carrega imagem e só faz upload e chamada de rede para o
  próprio app, a API e as origens de `CSP_STORAGE_ORIGINS`. Bucket S3/R2 cuja origem não está
  configurada é bloqueado: o upload falha e as imagens do bucket não aparecem, assim como
  imagem de outro site colada num texto. O que o operador faz: com storage S3/R2, defina
  `CSP_STORAGE_ORIGINS` no serviço web com a origem do `STORAGE_ENDPOINT` das Configurações
  (`docs/ENV.md`); storage local não precisa.
- **QUEBRA:** tabela com regras de acesso por linha gravadas e a extensão de controle de acesso
  desvinculada dela (escopo "nenhuma tabela") passa a esconder as linhas de quem não é
  administrador, como acontece com a extensão desligada; antes elas ficavam abertas. O que o
  operador faz: na tela da extensão, vincule de novo a tabela ou apague as regras dela, conforme
  a intenção. O log da API avisa cada tabela nessa situação (`[row-access-guard] ... escopo é
  'none', acesso negado`).
- **QUEBRA (para cliente da API que lia o total de linhas):** o envio de planilha para importação
  para de ler no teto de 50 mil linhas, em vez de varrer o arquivo inteiro só para contar.
  `totalRows` da resposta de `POST /tables/imports/file` passa a valer "linhas até o teto", e o
  campo novo `truncated` diz que o arquivo tinha mais. O que o operador faz: nada na instalação;
  integração que usava `totalRows` como total do arquivo passa a olhar `truncated`.
- **QUEBRA:** editar um campo (da tabela ou de um grupo) com uma regra de validação que não se
  aplica ao tipo dele (CPF numa data, por exemplo) passa a ser recusado com 422
  `INVALID_FIELD_VALIDATION`, como a criação já fazia; antes a regra era gravada e ignorada. O que
  o operador faz: campo que já guarda uma regra assim só volta a ser editável depois de tirar a
  regra na mesma edição.
- **QUEBRA:** `--force` nas migrations não reexecuta mais as quatro concessões de permissão
  (gerenciar ambiente, capacidades por ferramenta, cofre de senhas e modelador BPM) depois de
  aplicadas: antes, rodar com `--force` devolvia aos grupos a permissão que o administrador tinha
  tirado. O que o operador faz: quem usava o `--force` para reconceder permissão passa a dar a
  permissão ao grupo pela tela de grupos.
- **QUEBRA:** a importação da instalação inteira (`USE_INSTALLATION_IMPORT`) fica só com os grupos
  MASTER e ADMINISTRATOR. A migration 79 tira a capacidade dos outros grupos que a tinham
  recebido automaticamente junto com "gerenciar ferramentas"; as outras capacidades por
  ferramenta ficam. O que o operador faz: rodar as migrations antes de subir a versão e, se um
  grupo precisar mesmo importar instalação, dar a capacidade de novo pela tela de grupos.
- **QUEBRA (para quem roda `pnpm scope:check` na instalação):** a verificação passa a reprovar
  todo documento sem ambiente nas coleções de ambiente, e não só os anteriores à conversão;
  ficam de fora só auditoria, log de erro e arquivos de marca, que a instalação grava sem
  ambiente de propósito. O que o operador faz: se o check reprovar, carimbar os documentos
  listados com o ambiente certo antes de seguir.
- **QUEBRA:** a conexão de origem da importação de instalação, que guarda a credencial do outro
  banco, passa a pertencer ao ambiente em que foi cadastrada; antes qualquer ambiente a
  alcançava. A migration 80 leva as conexões existentes para o ambiente padrão. O que o operador
  faz: rodar as migrations antes de subir a versão; quem importava a partir de outro ambiente
  cadastra a conexão de novo nele.
- **QUEBRA:** o catálogo de apps (`GET /e/core/repository/catalog`, rota sem login) deixa de ser
  publicado por padrão em toda instalação; responde 404 `REPOSITORY_CATALOG_NOT_PUBLISHED` até o
  MASTER ligar a configuração nova `REPOSITORY_CATALOG_PUBLISHED`, só ele pode. O que o operador
  faz: na instalação central que serve o catálogo, o MASTER, no ambiente padrão, envia
  `PUT /setting` com `{"REPOSITORY_CATALOG_PUBLISHED": true}`; as demais instalações não fazem
  nada.
- O wizard de instalação confere no servidor, ao carregar, o segredo guardado na aba: segredo
  velho ou errado volta a pedir o segredo em vez de mostrar as etapas.
- **QUEBRA:** o ícone de um item de menu só aceita imagem enviada para o storage desta instalação
  (`<APP_SERVER_URL>/storage/...`); endereço de outro host, que fazia o navegador de cada usuário
  buscar o host escolhido por quem edita o menu, é recusado com `400`. Ícone externo já gravado
  continua aparecendo, mas abrir o item para editar o descarta. O que fazer: suba de novo a
  imagem do ícone pelo formulário do menu; cliente da API manda só endereço do storage ou `null`.
- Leitura sem sessão de tabela pública (tabela, registros, relações e prévia) passa a ter cota por
  IP: 120 por minuto, depois `429` com `retry-after`. Quem está logado não entra na cota.
- **QUEBRA:** a saída de rede do servidor (catálogo de apps, storage S3, transcrição, importação
  entre instalações, IA, MCP) só alcança as portas de `OUTBOUND_ALLOWED_PORTS`, `80,443` por
  padrão. A URL de IA e a do MCP gravadas em Configurações levam a própria porta: Ollama em
  `:11434` segue funcionando sem mudar nada. O que fazer: quem usa API de transcrição ou Mongo de
  origem do import em outra porta acrescenta a porta na variável (ex.:
  `OUTBOUND_ALLOWED_PORTS=80,443,8000,27017`) e reinicia a API.
- **QUEBRA:** todo arquivo em `/storage/*` passa a exigir URL assinada, sem chave de desligar: a
  configuração `STORAGE_REQUIRE_SIGNATURE` foi aposentada. Só logo e fundo da tela de login seguem
  públicos. Link sem assinatura colado em texto rico, e-mail ou registro antigo passa a responder
  403. O que fazer: gere o link de novo pelo sistema; não há como reabrir o storage inteiro.
- **QUEBRA:** `STORAGE_URL_SIGNING_KEY` passa a ser obrigatória, com no mínimo 32 caracteres e
  diferente de `COOKIE_SECRET`; a assinatura não cai mais no `COOKIE_SECRET`, e URL assinada com
  ele deixa de valer. O que fazer: rode `./backend/scripts/credential-generator.sh` (ou ponha
  `STORAGE_URL_SIGNING_KEY=$(openssl rand -hex 32)` no `.env`) antes de subir; links assinados em
  circulação expiram e são gerados de novo pelo sistema.
- **QUEBRA:** o Redis passa a exigir senha. O `docker-compose.oficial.yml` recusa subir sem
  `REDIS_PASSWORD` e entrega à API `REDIS_URL=redis://:<senha>@redis:6379`; em produção a API
  recusa subir com `REDIS_URL` sem senha. O que fazer: ponha `REDIS_PASSWORD=$(openssl rand -hex
  32)` no `.env` e suba de novo o compose (o Redis reinicia com `--requirepass`); quem aponta
  `REDIS_URL` para Redis próprio configura `requirepass` nele e põe a senha na URL. Em dev, o
  `backend/docker-compose.yml` usa a senha `lowcodejs`: recrie o container do Redis e ajuste o
  `REDIS_URL` do `.env` para `redis://:lowcodejs@localhost:6479`.
- **QUEBRA:** sem `NODE_ENV`, a API passa a subir como produção (antes, `development`): exige
  `SETUP_BOOTSTRAP_SECRET`, marca o cookie `secure` com prefixo `__Host-` e liga o HSTS. A
  imagem oficial já traz `NODE_ENV=production`. O que fazer: quem roda fora da imagem e quer o
  modo de desenvolvimento declara `NODE_ENV=development` no `.env` (o `.env.example` já traz);
  `pnpm dev` e `pnpm seed` já declaram.
- **QUEBRA:** o curinga de `CORS_ORIGINS` (`*.dominio` ou `http://*.dominio`) deixa de casar
  origem com porta explícita: `https://app.dominio:8443` não entra mais por `*.dominio`. A porta
  padrão do esquema (`:443`, `:80`) continua valendo. O que fazer: liste a origem com porta por
  extenso em `CORS_ORIGINS` (em dev, `http://app.localhost:5173`).
- Menção em comentário do Kanban só manda e-mail para quem é membro do ambiente; conta de fora
  não recebe o título do card nem aparece como notificada.
- Picos de gravação com script `beforeSave` esperam a vez em vez de derrubar a API: no máximo oito
  scripts rodam ao mesmo tempo.
- As páginas do app passam a sair com `Cache-Control: private, no-store`: nenhum cache
  compartilhado guarda a tela de quem está logado, e o navegador não a deixa para a próxima
  pessoa na mesma máquina.
- As páginas do app passam a recusar script injetado: só roda o script do próprio app, marcado a
  cada carregamento (CSP com nonce). A política de imagens e conexões segue só em observação.
- Tabela privada aberta por quem não tem acesso nenhum a ela (link compartilhado, URL digitada)
  mostra "Página não encontrada", a mesma tela de uma tabela que não existe, em vez de "Acesso
  negado": a resposta não confirma mais que a tabela existe. Quem enxerga a tabela e só não pode
  a ação continua vendo "Acesso negado". O mesmo vale para o ambiente de outra pessoa na
  administração de ambientes.
- O código embed da tabela escapa o nome dela: nome com aspas não injeta mais atributo no
  `<iframe>` colado em outro site.
- O chat do assistente não carrega mais imagem de outro site na resposta: ela aparece como link,
  aberto só com clique. Imagem do próprio sistema continua aparecendo.
- Link compartilhado de ambiente (`/w/<ambiente>/...`) com TAB ou quebra de linha codificados
  no caminho não redireciona mais para outro site depois do login.
- A instalação pelo `setup.sh` (ou pelo `credential-generator.sh`) gera uma chave própria de
  criptografia do cofre e das credenciais em vez de manter o valor de exemplo do `.env.example`;
  instalação que já usa o valor de exemplo é avisada e mantém a chave.
- O import de instalação não cria mais tabela com o mesmo identificador de uma tabela que está na
  lixeira: a nova recebe um sufixo (`clientes-2`), e os registros da tabela da lixeira seguem
  só dela.
- A conexão de origem do import de instalação recusa opções que fariam o servidor usar
  credenciais da própria máquina ou ler arquivos dela (autenticação OIDC, AWS ou Kerberos, proxy,
  arquivos de certificado); usuário e senha com as opções comuns seguem aceitos.
- A URL das conexões de origem do import de instalação, que leva usuário e senha de outro
  banco, passa a ficar cifrada no banco; as conexões já salvas são cifradas na atualização.
- A importação de tabela recusa, com 400 `INVALID_TABLE_SLUG`, pacote cujo identificador de
  tabela foge da regra de criação de tabela (sublinhado, maiúscula, nome reservado). Pacote antigo
  nessa situação importa dando um novo nome à tabela na tela de importação.
- A importação só de dados numa tabela existente, feita por quem só pode criar registros nela,
  passa pelas mesmas regras do formulário: campos que a pessoa não vê no formulário e registros
  que o controle de acesso não deixaria criar ficam de fora. Nenhum arquivo importado define
  mais autor, situação ou datas de controle do registro.
- Quem só pode ver uma tabela, sem poder editá-la, recebe a cópia clonada sem os scripts de
  servidor (antes de salvar, depois de salvar, ao carregar); quem edita a original segue
  clonando com os scripts.
- Clonar uma tabela com os dados copia só os registros e os campos que quem clona consegue ver:
  canais privados de fórum alheios, registros escondidos pelo controle de acesso e valores de
  campos ocultos ficam de fora. Administrador da instalação segue copiando tudo.
- A exportação de tabela de fórum deixa de levar os canais privados (e as mensagens deles) de
  que quem exporta não é criador nem membro; administrador da instalação segue exportando tudo.
- Em tabela pública com controle de acesso por período, o visitante sem login deixa de ver na
  listagem os registros fora do período configurado, que o detalhe já escondia.
- Quem participa de uma tabela como colaborador só grava o IP de origem (plugin "Registrar IP")
  nos registros que ele criou, como já acontecia na edição; nos de outra pessoa recebe 403.
- As opções do dropdown em cascata mostram a senha de um campo de senha da tabela de origem
  como `••••••••`, como as outras leituras de registro, e não mais o hash gravado.
- Vincular registros pela rota de vínculos só altera um registro de outra pessoa para quem pode
  editá-lo (`UPDATE_ROW`); o próprio registro segue vinculável por quem só cria.
- Renomear uma tabela mantém os relacionamentos dela funcionando pelas rotas de relacionamento
  (antes ficavam presos ao nome antigo); uma migração corrige as tabelas já renomeadas.
- Dentro de um ambiente, um campo de usuário só aceita como valor novo quem é membro dele
  (422 `VALIDATION_ERROR`); quem já estava gravado continua.
- Um campo de arquivo só aceita como valor novo um arquivo que a própria pessoa enviou ou um
  que já está no mesmo campo de outro registro da tabela que ela vê (422 `VALIDATION_ERROR`);
  o "Duplicar" do kanban continua copiando os anexos de outras pessoas.
- Um registro relacionado de uma tabela que a pessoa não pode ver chega só com a referência e o
  rótulo que o relacionamento exibe, sem os outros campos daquele registro; quem vê a tabela
  relacionada continua vendo tudo como antes.
- O administrador de um ambiente não manda mais para a lixeira nem exclui uma conta que também
  participa de outro ambiente ou administra a instalação (403
  `ACCOUNT_REMOVAL_INSTALLATION_ONLY`; em lote, ela fica de fora); para tirá-la do ambiente,
  remova o membro.
- Só o MASTER troca o endereço da API usado pelo servidor MCP do assistente (403
  `MCP_API_URL_MASTER_ONLY` para os demais); o valor já gravado continua valendo.
- O `credential-generator.sh` troca a chave de cifra de exemplo do `.env.example` por uma chave nova
  (o que já foi cifrado continua legível), a API avisa no boot enquanto ela for a de exemplo, e a
  chave de exemplo das URLs assinadas de storage é ignorada em favor do `COOKIE_SECRET`.
- Excluir em definitivo um lote de linhas só desfaz vínculos e filhos das linhas que de fato são
  excluídas (as que estão na lixeira e, para quem só mexe nas próprias, as dele).
- Quem gerencia usuários não cria nem edita conta pondo nela um grupo com permissão que ele
  mesmo não tem (403 `CANNOT_GRANT_UNHELD_PERMISSION`), como já valia no convite de ambiente;
  manter os grupos que a conta já tem e dar o grupo Registered seguem livres.
- Sair de todas as contas invalida também as sessões guardadas das outras contas do navegador, e
  uma sessão já encerrada ou renovada não volta a valer pela troca de conta.
- O administrador de um ambiente não altera mais a senha, o e-mail ou o status de uma conta que
  também participa de outro ambiente ou administra a instalação, nem edita quem tem mais
  permissões que ele no ambiente; as contas que só existem no ambiente seguem como antes.
- O código de recuperação de senha, a confirmação de troca de senha e os e-mails de cadastro
  saem pelo servidor de e-mail da instalação ou, se ela não tiver um, pelo do ambiente padrão,
  nunca pelo ambiente que a requisição indicar.
- Arquivo cujo conteúdo não corresponde à extensão (um `.png` com bytes de SVG, por exemplo) é
  recusado ao concluir o envio, com 422 `FILE_CONTENT_MISMATCH`, e apagado do armazenamento.
- A URL de envio de arquivo prende o tamanho de cada parte e, no S3, o tipo declarado: o
  armazenamento recusa com 403 o envio de outro tipo ou de outro tamanho.
- Envio de arquivo para a API (planilha, CSV, `.zip`, anexo do chat, transcrição) aceita um
  arquivo por requisição e poucos campos; o excesso responde 413, e a planilha e o `.zip` param
  de ser lidos assim que passam do limite da tela.
- Um campo de senha (ou subcampo de grupo) que já guarda senhas não pode mais mudar de tipo ou de
  formato: a mudança tirava a máscara e mostrava o valor cifrado nas listagens. Apague as senhas
  antes ou crie outro campo.
- O export de tabela não leva mais o valor cifrado dos campos de senha para quem não é dono da
  tabela nem administrador; o dono continua exportando para backup e migração.
- Clonar uma tabela com dados não copia mais as senhas guardadas quando quem clona não é dono da
  tabela de origem nem administrador; os campos de senha da cópia ficam vazios.
- O modelador BPM só grava ou remove código automático de uma tabela quando quem aplica é o dono
  dela ou administrador, a mesma regra da edição de scripts da tabela.
- Arquivo enviado para a lixeira deixa de receber link de acesso nas respostas, e objetos gravados
  por usuários com a forma de um anexo não geram mais link assinado para arquivos de outros
  ambientes.
- Na transcrição de documentos, definir o endereço da API pela primeira vez, com a chave já salva,
  pede a chave de novo, como já acontecia ao trocar o endereço.
- O `setup.sh` e o gerador de credenciais deixam os arquivos `.env` com segredo legíveis só pelo
  dono (modo 600). Em instalação já feita, rode `chmod 600` neles.
- Os backups do `backend/scripts/backup.sh` passam a ser gravados legíveis só pelo dono; para liberar a
  leitura ao grupo, use `BACKUP_UMASK=027`.
- O `scripts/seed-repository-apps.mjs` lê a senha do MASTER da variável `LOWCODEJS_PASSWORD`; a
  opção `--password` continua aceita, com aviso, e passa a ser obsoleta.
- No dropdown em cascata, a configuração não aceita mais um filtro novo sobre um campo da tabela
  fonte que quem salva não pode ver; filtros já gravados continuam valendo.
- O e-mail que avisa o dono de um endereço já cadastrado sobre uma tentativa de cadastro não
  repete mais o nome digitado por quem tentou.
