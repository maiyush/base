# Configuração de ambiente

**LowCodeJS** · variáveis que o app precisa para rodar, local e em produção

> Exemplo e documentação usam placeholder; segredo real fica fora do Git.
> Variável nova entra aqui **e** em `.env.example` no mesmo commit. Quem valida é o leitor de
> ENV: `backend/start/env.ts` (schema Zod com `safeParse` no import: lista tudo o que falta ou está
> inválido de uma vez e para o boot) e `frontend/src/env.ts` (`_standards/backend.md` §6, `backend-fastify.md` §7). Este arquivo
> explica.

O `.env` só tem **infra**. Branding, locale, paginação, logos, storage (local ou S3), SMTP, IA e
repositório de apps vivem no documento Setting do MongoDB, preenchidos pelo Setup Wizard e
editados em `/settings` pelo MASTER. Nada disso é lido de variável de ambiente.

## 1. Variáveis

Mesma ordem de blocos do `.env.example` (`backend.md` §6). O `.env.example` da raiz e o de
`backend/` são idênticos. Coluna App: `api` (backend), `web` (frontend), `compose` (só
interpolação do Docker Compose), `teste` (só suíte).

### 1.1 Backend (`backend/start/env.ts`)

| Bloco | Variável | App | Obrigatória | Segredo | O que é | Exemplo |
|---|---|---|---|---|---|---|
| Node | `NODE_ENV` | api | não (default `production`) | não | `development`, `test` ou `production`; sem a variável o processo é produção; dev declara `development` (`.env`, `pnpm dev`, `pnpm seed`), teste declara `test` (`backend/.env.test`); em `test` o leitor carrega `.env.test`. No `.env` do compose oficial, `production` ou sem a linha: o `env_file` vence o `ENV` da imagem, e o `development` copiado do `.env.example` poria a API de produção em modo de desenvolvimento | `development` |
| Node | `PORT` | api | não (default `3000`) | não | porta HTTP dentro do container; não altere | `3000` |
| App | `TRUSTED_PROXIES` | api | não (default `0`) | não | lista de IPs e CIDRs dos proxies que podem informar o IP do cliente. Contagem de saltos (`1`, `2`) derruba o boot (GHSA-3m5p-2c4r-xxw2). `TRUST_PROXY`, o nome antigo, ainda é lido neste ciclo, com aviso no log | `10.0.0.0/8,172.16.0.0/12` |
| App | `APP_TIMEZONE` | api | não (default `America/Sao_Paulo`) | não | fuso que define "dia" no export e no import de CSV | `America/Sao_Paulo` |
| App | `TEMPLATES_DIR` | api | não (default `templates/` na raiz do repositório, ou ao lado do processo na imagem) | não | pasta dos templates de tema (`templates/<id>/template.json` + `theme.css`); aponte para um volume para instalar template de terceiros sem rebuild; a imagem (`Dockerfile-production`) e o `docker-compose.oficial.yml` já a definem como `/app/templates`, onde o build copia os templates do repositório | vazio (imagem: `/app/templates`) |
| App | `GENERATE_TEST_DATA_MAX_BYTES` | api | não (default 1 GiB) | não | teto do gerador de dados de teste | vazio |
| App | `GIT_COMMIT`, `BUILD_TIME` | api | não | não | build no ar, respondido em `GET /version`; preenchidos como build arg pela imagem | vazio em dev |
| Session | `COOKIE_DOMAIN` | api | não | não | domínio dos cookies de sessão; em produção, o domínio comum de app e API | `localhost` |
| Session | `JWT_PRIVATE_KEY` | api | sim | **sim** | chave RSA privada em base64, assina o JWT RS256; gerada por `./backend/scripts/credential-generator.sh` | `GENERATE_YOUR_OWN_PRIVATE_KEY` |
| Session | `JWT_PUBLIC_KEY` | api | sim | não | chave RSA pública em base64, confere o JWT | `GENERATE_YOUR_OWN_PUBLIC_KEY` |
| Session | `COOKIE_SECRET` | api | sim, com no mínimo 32 caracteres | **sim** | assina o cookie. Trocar derruba as sessões abertas (não cifra mais nada: deixou de ser fallback de `PASSWORDS_ENCRYPTION_KEY`) | `GENERATE_YOUR_OWN_COOKIE_SECRET` |
| CORS | `CORS_ORIGINS` | api | não (default vazio) | não | origens extras de CORS e CSRF, separadas por `;`; aceita `*.dominio.com` (só `https`; `http://*.dominio` declara texto claro) e o curinga recusa porta explícita: origem com porta, como a do dev `http://app.localhost:5173`, vai por extenso. Pede reinício. `ALLOWED_ORIGINS`, o nome antigo, ainda é lido neste ciclo, com aviso no log | vazio |
| Banco de dados | `DB_USERNAME`, `DB_PASSWORD` | compose | sim no compose | **sim** (`DB_PASSWORD`) | usuário root do container Mongo; o compose monta `DATABASE_URL` com eles. O `docker-compose.oficial.yml` recusa subir sem `DB_PASSWORD` | `lowcodejs` |
| Banco de dados | `DB_DATABASE` | api | não (default `lowcodejs`) | não | database do sistema no Mongo | `lowcodejs` |
| Banco de dados | `DB_DATA_DATABASE` | api | não (default `lowcodejs_data`) | não | database das tabelas de dados quando o driver é Mongo | `lowcodejs_data` |
| Banco de dados | `DATABASE_URL` | api | sim | **sim** | conexão com o Mongo, standalone ou replica set (a API não usa transação no Mongo, `docs/DECISIONS.md` #69); `authSource=admin` porque o usuário nasce no banco `admin`. Fora da rede do compose (porta publicada, dev e teste) leva `directConnection=true`; o compose oficial sobrescreve com o host `mongo` e `replicaSet=rs0` | `mongodb://lowcodejs:lowcodejs@127.0.0.1:27117/lowcodejs?authSource=admin&directConnection=true` |
| Banco de dados | `DATA_POSTGRES_USER`, `DATA_POSTGRES_PASSWORD`, `DATA_POSTGRES_DB` | compose | só com o profile `data-postgres` | **sim** (senha) | credenciais do container Postgres | `lowcodejs`, `lowcodejs_data` |
| Banco de dados | `DATA_POSTGRES_URL` | api | não | **sim** | Postgres das tabelas de dados. Presente, o wizard oferece Mongo ou Postgres (escolha única e imutável); ausente, só Mongo | `postgres://lowcodejs:lowcodejs@postgres:5432/lowcodejs_data` |
| Armazenamento | `STORAGE_URL_SIGNING_KEY` | api | **sim**, com no mínimo 32 caracteres e diferente de `COOKIE_SECRET` | **sim** | HMAC das URLs assinadas de storage; toda leitura de `/storage/*` exige assinatura, exceto a identidade visual (logo e fundo do login). Sem fallback: o boot recusa ausente, curta, igual ao `COOKIE_SECRET` ou com o valor de exemplo (`GENERATE_YOUR_OWN_...`). Trocar invalida os links assinados em circulação | `GENERATE_YOUR_OWN_STORAGE_URL_SIGNING_KEY` |
| Armazenamento | `PASSWORDS_ENCRYPTION_KEY` | api | **sim**, com no mínimo 32 caracteres e diferente de `COOKIE_SECRET` | **sim** | AES dos segredos em repouso (Setting, cofre `passwords`, conexões de importação). Sem fallback: o boot recusa ausente, curta, igual ao `COOKIE_SECRET` ou com o valor de exemplo. Defina uma vez e mantenha: trocar sem a variável de transição abaixo torna ilegível o que já foi gravado. O que a chave de exemplo cifrou continua legível (a leitura sempre a tenta por último) | `GENERATE_YOUR_OWN_PASSWORDS_ENCRYPTION_KEY` |
| Armazenamento | `PASSWORDS_ENCRYPTION_KEY_PREVIOUS` | api | não; só na transição | **sim** | chave com que os segredos foram cifrados antes da atual (numa instalação sem `PASSWORDS_ENCRYPTION_KEY`, o `COOKIE_SECRET` de antes). Só de leitura; a migration 81 recifra tudo com a atual e, depois dela, a variável sai do `.env`. O `credential-generator.sh` a grava sozinho quando a instalação não tinha a chave dedicada | vazio |
| Semeadura | `DEMO_MODE` | api | não (default `false`) | não | `true` faz o seed criar as contas públicas de demonstração | `false` |
| Semeadura | `DEMO_PASSWORD` | api | sim, se `DEMO_MODE=true` | **sim** | senha das contas de demonstração e do `pnpm seed:test-users` (dev); vazia, o seed para | vazio |
| Endereço do site | `APP_SERVER_PORT` | compose | não (default `3000`) | não | porta da API exposta no host | `3000` |
| Endereço do site | `APP_CLIENT_PORT` | compose | não (default `5173`) | não | porta do app exposta no host | `5173` |
| Endereço do site | `APP_SERVER_URL` | api | sim | não | endereço público da API; entra sempre na allowlist de CORS e define o `sameSite` do cookie | `http://localhost:3000` |
| Endereço do site | `APP_CLIENT_URL` | api | sim | não | endereço público do app; entra sempre na allowlist e no CORS do bucket S3 | `http://localhost:5173` |
| Fila | `REDIS_URL` | api | **sim em produção, com senha** (default `redis://localhost:6379` fora dela) | **sim** | Redis do BullMQ e do rate limit, com a senha na URL (`redis://:<senha>@host:6379`); em produção a API recusa subir com URL sem senha; o compose oficial sobrescreve com `redis://:${REDIS_PASSWORD}@redis:6379` | `redis://:lowcodejs@localhost:6479` |
| Fila | `REDIS_PASSWORD` | compose | **sim** no compose oficial | **sim** | senha do Redis (`--requirepass`); o `docker-compose.oficial.yml` recusa subir sem ela e monta o `REDIS_URL` da API; o `backend/docker-compose.yml` usa `lowcodejs` por padrão (só dev e teste). Gere com `openssl rand -hex 32` (hex entra na URL sem escape) | `lowcodejs` |
| Fila | `REDIS_KEY_PREFIX` | api | não | não | namespace de toda chave e fila no Redis; vazio é `lowcodejs:<NODE_ENV>` (`backend.md` §5.7 item 15). A suíte e2e define um por worker (`lowcodejs:test:<run>_w<id>`), para workers em paralelo no mesmo Redis não dividirem cota (`docs/TEST-PLAN.md` §5) | vazio |
| Fila | `STORAGE_MIGRATION_CONCURRENCY` | api | não (default `5`, de 1 a 20) | não | concorrência do worker de migração de storage | `5` |
| Fila | `EMAIL_WORKER_CONCURRENCY` | api | não (default `5`, de 1 a 50) | não | concorrência do worker de e-mail | `5` |
| Assistente IA | `MCP_SERVER_URL` | api | não | não | servidor MCP do chat; o compose sobrescreve com `http://mcp:3000/mcp` | `http://localhost:3001/mcp` |
| Assistente IA | `MCP_PORT` | compose | não (default `3001`) | não | porta do container MCP exposta no host | `3001` |
| Docker Compose | `COMPOSE_PROFILES` | compose | não | não | liga serviços opcionais sem passar `--profile` (`ai`, `data-postgres`) | `ai` |
| Docker Compose | `IMAGE_TAG` | compose | não (default `latest`) | não | tag das imagens do Docker Hub no compose oficial; um SHA permite rollback | `latest` |
| Saída de rede | `OUTBOUND_ALLOWED_PORTS` | api | não (default `80,443`) | não | portas de destino aceitas na saída (`http-outbound`), separadas por vírgula; porta inválida derruba o boot. A URL de IA (`LLM_BASE_URL`) e a do MCP (`MCP_SERVER_URL`) gravadas em Configurações levam a própria porta, só para a mesma origem: Ollama em `http://ollama:11434` não precisa entrar aqui (o endereço privado ainda pede `LLM_ALLOW_PRIVATE_BASE_URL=true`). API de transcrição (ex.: `8000`) e Mongo de origem do import (`27017`) entram na lista; em dev, o storage S3 de teste (`9100`) | `80,443` |
| Saída de rede | `LLM_ALLOW_PRIVATE_BASE_URL` | api | não (default `false`) | não | libera LLM em endereço privado (Ollama local) | `false` |
| Saída de rede | `STORAGE_ALLOW_PRIVATE_ENDPOINT` | api | não (default `false`) | não | libera endpoint S3 privado; uso real é o MinIO de teste | `false` |
| Saída de rede | `IMPORT_ALLOW_PRIVATE_SOURCE` | api | não (default `false`) | não | libera Mongo de origem privado no `installation-import` | `false` |
| Saída de rede | `TRANSCRIPTION_ALLOW_PRIVATE_URL` | api | não (default `false`) | não | libera API de transcrição na rede interna | `false` |
| Saída de rede | `REPOSITORY_ALLOW_PRIVATE_ENDPOINT` | api | não (default `false`) | não | libera repositório de apps (catálogo e pacote) em endereço privado; uso real é o e2e do frontend, em que a própria API publica o catálogo | `false` |
| Wizard de instalação | `SETUP_BOOTSTRAP_SECRET` | api | sim em `production`; fora dela é sorteado e impresso no log | **sim** | segredo do header `X-Setup-Secret` que abre o wizard `/setup` antes de existir conta | `GENERATE_YOUR_OWN_SETUP_SECRET` |
| Teste | `IMPORT_TEST_SOURCE_URL`, `IMPORT_TEST_SOURCE_DB`, `IMPORT_TEST_SOURCE_ROOT_URL`, `IMPORT_TEST_SOURCE_USER`, `IMPORT_TEST_SOURCE_PASSWORD` | teste | só para `pnpm test:import` | **sim** (senha) | Mongo de origem da suíte de importação, lidos de `backend/.env.test.import` | ver `backend/.env.test.import.example` |
| Teste | `TEST_DATA_DRIVER` | teste | não | não | `postgres` roda a suíte e2e com as tabelas de dados no Postgres (`pnpm test:e2e:postgres` já define) | `postgres` |
| Teste | `TEST_MAX_WORKERS` | teste | não | não | quantos workers a suíte e2e do backend usa; vazio, o paralelismo da máquina (o CI fixa 4, os vCPUs do runner) | `4` |

### 1.2 Frontend (`frontend/src/env.ts`)

| Variável | App | Obrigatória | Segredo | O que é | Exemplo |
|---|---|---|---|---|---|
| `VITE_API_URL` | web | **sim, no build** (também no `pnpm dev`) | não | endereço público da API, gravado no bundle e lido uma vez por `src/env.ts` (`_standards/frontend.md` §3.3). Sem ela ou malformada, o `vite build` reprova e o módulo falha ao carregar; não há default. Build arg `VITE_API_URL` da imagem (`frontend/Dockerfile-production`); no CI, a variável `API_URL` do GitHub Environment | `http://localhost:3000` |
| `SERVER_API_URL` | web | não (cai no endereço público acima) | não | endereço da API visto pelo servidor de SSR, em runtime; nunca entra no bundle. Malformada é erro de configuração: a leitura lança e a requisição falha | `http://api:3000` |
| `CSP_ENFORCE` | web | não (default ligada) | não | Em produção a CSP que bloqueia (`script-src` com nonce, `object-src`, `base-uri`, `img-src`, `connect-src`) sai sempre; `false` a desliga e deixa só o cabeçalho de relatório, como saída de emergência até a rodada final de testes (TASKS 1.29) | vazio |
| `CSP_STORAGE_ORIGINS` | web | sim com storage S3/R2 | não | origens públicas dos buckets (a do `STORAGE_ENDPOINT` gravado no Setting; S3 sem endpoint é `https://s3.<região>.amazonaws.com`), separadas por vírgula; só elas e a API entram em `img-src` e `connect-src` da CSP imposta (régua #235). Sem ela, o upload pré-assinado e a imagem servida do bucket são bloqueados; storage local dispensa. Cada item vira a origem da URL; malformado, a leitura lança e a requisição falha. O `docker-compose.oficial.yml` a repassa do `.env` ao serviço `app` | vazio |
| `CSP_GOOGLE_DRIVE` | web | só com a integração do Google Drive | não | `true` libera na CSP imposta os hosts do Google que a integração carrega (`accounts.google.com`, `apis.google.com`, `www.gstatic.com` em `script-src`; `accounts.google.com` em `connect-src`; o Picker em `frame-src` do cabeçalho de relatório). Qualquer outro valor, ou vazio, mantém a lista estreita. Sem ela, com `CSP_ENFORCE` ligada, o menu do Google Drive não carrega os scripts do Google (`docs/DECISIONS.md` #72) | vazio |
| `SERVER_URL` | web | não, mas recomendada | não | endereço público do próprio app em runtime, para sitemap, robots e og:url; sem ela o app deduz pelos cabeçalhos da requisição; malformada, a leitura lança e a requisição falha | `http://localhost:5173` |
| `PORT`, `NITRO_HOST`, `NITRO_PORT` | web | não (a imagem fixa `PORT=3000`) | não | porta e host do servidor Nitro | `3000` |

Regras (detalhe em `backend.md` §6):

- Segredo e credencial **não têm default**: o app não sobe sem eles. A exceção é
  `SETUP_BOOTSTRAP_SECRET`, sorteado só fora de produção.
- Default inseguro é escrito no comentário do `.env.example`, com o motivo.
- `VITE_*` vai para o navegador: nunca segredo.

## 2. Exemplo

`.env.example` (versionado, só placeholder; trecho, o arquivo completo comenta cada bloco):

```dotenv
# NODE
NODE_ENV=development
PORT=3000

# APP
TRUSTED_PROXIES=0
APP_TIMEZONE=America/Sao_Paulo
# TEMPLATES_DIR=

# SESSION
COOKIE_DOMAIN=localhost
JWT_PRIVATE_KEY=GENERATE_YOUR_OWN_PRIVATE_KEY
JWT_PUBLIC_KEY=GENERATE_YOUR_OWN_PUBLIC_KEY
COOKIE_SECRET=GENERATE_YOUR_OWN_COOKIE_SECRET

# CORS
# CORS_ORIGINS=

# BANCO DE DADOS
DB_USERNAME=lowcodejs
DB_PASSWORD=lowcodejs
DB_DATABASE=lowcodejs
DB_DATA_DATABASE=lowcodejs_data
DATABASE_URL=mongodb://lowcodejs:lowcodejs@127.0.0.1:27117/lowcodejs?authSource=admin&directConnection=true
DATA_POSTGRES_USER=lowcodejs
DATA_POSTGRES_PASSWORD=lowcodejs
DATA_POSTGRES_DB=lowcodejs_data
DATA_POSTGRES_URL=

# ARMAZENAMENTO
STORAGE_URL_SIGNING_KEY=GENERATE_YOUR_OWN_STORAGE_URL_SIGNING_KEY
PASSWORDS_ENCRYPTION_KEY=GENERATE_YOUR_OWN_PASSWORDS_ENCRYPTION_KEY
# PASSWORDS_ENCRYPTION_KEY_PREVIOUS=

# SEMEADURA
DEMO_MODE=false
DEMO_PASSWORD=

# ENVIO DE E-MAIL (SMTP fica no Setting)

# ENDERECO DO SITE
APP_SERVER_PORT=3000
APP_CLIENT_PORT=5173
APP_SERVER_URL=http://localhost:3000
APP_CLIENT_URL=http://localhost:5173
VITE_API_URL=http://localhost:3000
# SERVER_URL=http://localhost:5173
# CSP_STORAGE_ORIGINS=https://<conta>.r2.cloudflarestorage.com
# Integracao com o Google Drive: libera na CSP os hosts do Google (docs/ENV.md).
# CSP_GOOGLE_DRIVE=true

# FILA
REDIS_PASSWORD=lowcodejs
REDIS_URL=redis://:lowcodejs@localhost:6479

# ASSISTENTE IA (Chat) - Opcional
MCP_SERVER_URL=http://localhost:3001/mcp
MCP_PORT=3001

# DOCKER COMPOSE
# IMAGE_TAG=latest

# SEGURANCA - SAIDA DE REDE
OUTBOUND_ALLOWED_PORTS=80,443
LLM_ALLOW_PRIVATE_BASE_URL=false
STORAGE_ALLOW_PRIVATE_ENDPOINT=false
IMPORT_ALLOW_PRIVATE_SOURCE=false
TRANSCRIPTION_ALLOW_PRIVATE_URL=false
REPOSITORY_ALLOW_PRIVATE_ENDPOINT=false

# SEGURANCA - WIZARD DE INSTALACAO
# SETUP_BOOTSTRAP_SECRET=
```

## 3. Segredo fora do Git

`.gitignore` do projeto:

```gitignore
**/.env
**/.env.test.local
**/.env.test.import
```

Versionados: os modelos `.env.example`, `backend/.env.example` e `backend/.env.test.import.example`,
e o `backend/.env.test`, só com valores de teste (endereço de container, senha do banco de teste),
como pede `_standards/backend.md` §6. As chaves da suíte (JWT, `COOKIE_SECRET`,
`STORAGE_URL_SIGNING_KEY`, `PASSWORDS_ENCRYPTION_KEY`) ficam no `backend/.env.test.local`, fora do
git e `0600`, gerado por `bash backend/scripts/credential-generator.sh`; o leitor carrega
`['.env.test.local', '.env.test']` e o primeiro valor definido vence (decisão #42).

## 4. Por ambiente

| Ambiente | De onde vêm os valores | Observação |
|---|---|---|
| Desenvolvimento | `.env` criado por `./backend/scripts/setup.sh` a partir de `.env.example` | hosts `127.0.0.1` nas portas de `backend/docker-compose.yml` (Mongo 27117, Redis 6479, Postgres 5532); no compose oficial, `DATABASE_URL`, `REDIS_URL` e `MCP_SERVER_URL` são sobrescritos com os hosts internos |
| Teste | `backend/.env.test` versionado + `backend/.env.test.local` com as chaves, gerado por `backend/scripts/credential-generator.sh` (o leitor carrega os dois do diretório de onde a API roda, `backend/` nos comandos `pnpm`); `backend/.env.test.import` para a suíte de importação; no CI, chaves novas no `.local` a cada execução, sem secret do repositório | bancos `lowcodejs_test` e `lowcodejs_test_data`, descartáveis |
| Homologação (`develop`) | painel do Coolify: ENV de runtime na API e no app, build arg `VITE_API_URL` no app; com o Coolify puxando a imagem publicada (`COOLIFY_DEPLOY_ENABLED`), a URL vem da variável `API_URL` do GitHub Environment, gravada no build pelo CI | credenciais separadas da produção; `TRUSTED_PROXIES` com a rede do Traefik (ex.: `10.0.0.0/8`), senão todo cliente aparece com o IP do proxy |
| Produção (`main`) | painel do Coolify, como na homologação | `NODE_ENV=production` vem da imagem; `SETUP_BOOTSTRAP_SECRET` e `TRUSTED_PROXIES` obrigatórios na prática |
| Self-host | `.env` ao lado do `docker-compose.oficial.yml`, na raiz do checkout do repositório | a API vem do Docker Hub; o app é construído na instalação pelo compose (`up -d --build`), com `VITE_API_URL` = `APP_SERVER_URL` do `.env`, porque a imagem publicada traz a URL do ambiente do CI; o compose deriva `SERVER_URL` de `APP_CLIENT_URL` e monta `DATABASE_URL` e `REDIS_URL` com os hosts internos |

### 4.1 Mongo standalone de produção para replica set de um nó

> **Não é mais necessário** (`docs/DECISIONS.md` #69): a API não abre transação no Mongo e roda em `mongod` standalone. Vale só para quem já converteu ou quer o replica set por outro motivo.

A API gravava a escrita encadeada em transação, que exige replica set
(_doc-lib/mongodb.md#crud/transactions; procedimento oficial em
https://www.mongodb.com/docs/manual/tutorial/convert-standalone-to-replica-set/). Os dados ficam
onde estão; muda só o modo do `mongod`.

1. Pare a API e o `migrate` e faça backup: `mongodump --uri "<DATABASE_URL atual>" --archive=antes-rs.gz --gzip`.
2. Compose oficial: atualize o `docker-compose.oficial.yml` e rode
   `docker compose -f docker-compose.oficial.yml up -d mongo`. O container volta sobre o mesmo
   volume com `--replSet rs0 --keyFile`, e o healthcheck roda `rs.initiate()` uma vez sozinho.
   Siga para o passo 6.
3. Mongo fora do compose: gere a chave interna (obrigatória com usuário e replica set):
   `openssl rand -base64 756 > /etc/mongo/keyfile && chmod 400 /etc/mongo/keyfile && chown mongodb:mongodb /etc/mongo/keyfile`.
4. Desligue o `mongod` (`db.adminCommand({ shutdown: 1 })`) e suba de novo com
   `--replSet rs0 --keyFile /etc/mongo/keyfile` (ou `replication.replSetName: rs0` e
   `security.keyFile` no `mongod.conf`).
5. Conecte com `mongosh` como root e rode, uma vez,
   `rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: '<host-que-a-api-resolve>:27017' }] })`.
   Confira com `rs.status()` e `db.hello().isWritablePrimary` (`true`).
6. Troque a URL: dentro da rede em que o membro resolve,
   `mongodb://<usuario>:<senha>@mongo:27017/lowcodejs?authSource=admin&replicaSet=rs0`; por porta
   publicada, onde o nome do membro não resolve,
   `mongodb://<usuario>:<senha>@<host>:<porta>/lowcodejs?authSource=admin&directConnection=true`
   (_doc-lib/mongodb.md#connect/connection-targets).
7. Suba a API e o `migrate` de novo e confira o `GET /health-check`.

### 4.2 Variáveis que mudam numa instalação existente

Para quem atualiza uma instalação anterior às entradas "QUEBRA:" de `docs/CHANGELOG.md`
([Não lançado]). A ordem em que cada ajuste entra está no roteiro de `docs/ARCHITECTURE.md` §9.2.
O `pnpm env:migrate` (`backend/scripts/env-migrate.mjs`) faz esta tabela sozinho: recebe as
variáveis antigas de um ambiente e devolve as novas em `CHAVE=valor`, com um relatório do que
mudou e do que pede revisão (`REVISAR:`). Chave que nenhum dos dois `env.ts` nem o compose oficial
lê sai do resultado (`removida:`). Com `--split <prefixo>` (`node backend/scripts/env-migrate.mjs antigo.env --split cliente-x`), a saída vira dois arquivos, `cliente-x.backend.env` (ENV da API) e `cliente-x.frontend.env` (ENV do app, com `VITE_API_URL` para marcar como Build Variable no Coolify), sem as chaves que só o compose oficial lê; sem a opção, sai um `.env` só, para o self-host. Onde: **self-host** é o `.env` ao lado do `docker-compose.oficial.yml`; **Coolify** é a ENV de
runtime do recurso (API ou app) ou o build arg do app; **CI** é a variável do GitHub Environment
(`producao`, `homologacao`). `<segredo>` marca o lugar do valor: gere um por instalação, nunca
copie de exemplo nem de outra instalação.

| Variável | O que mudou | Obrigatória | Onde | De onde vem o valor | Exemplo |
|---|---|---|---|---|---|
| `PASSWORDS_ENCRYPTION_KEY` | nova obrigatória; antes, ausente, a cifragem caía no `COOKIE_SECRET` | sim, ≥ 32 caracteres, ≠ `COOKIE_SECRET` | API (self-host e Coolify) | self-host: `./backend/scripts/credential-generator.sh .env`, que preserva a que já existe; Coolify: `openssl rand -hex 32` | `<segredo>` |
| `PASSWORDS_ENCRYPTION_KEY_PREVIOUS` | nova, só na transição | só se a instalação não tinha `PASSWORDS_ENCRYPTION_KEY` | API | o `COOKIE_SECRET` de antes da atualização; o gerador a grava sozinho. Sai depois que a migration 81 resume `0 ilegivel(is)` | `<COOKIE_SECRET antigo>` |
| `STORAGE_URL_SIGNING_KEY` | nova obrigatória; a assinatura não cai mais no `COOKIE_SECRET` | sim, ≥ 32 caracteres, ≠ `COOKIE_SECRET` | API | gerador ou `openssl rand -hex 32`. Os links assinados em circulação deixam de valer e o sistema gera outros | `<segredo>` |
| `COOKIE_SECRET`, `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY` | não cifram mais nada além da sessão | sim (já eram) | API | o gerador troca as três a cada execução: todo mundo precisa entrar de novo | `<segredo>` |
| `REDIS_PASSWORD` | nova; o compose oficial recusa subir sem ela | sim no self-host | `.env` (o compose monta o `REDIS_URL` da API) | `openssl rand -hex 32` (hex entra na URL sem escape) | `<segredo>` |
| `REDIS_URL` | em produção a API recusa URL sem senha | sim fora do compose | Coolify: API | `redis://:<senha>@<host>:6379`, com `requirepass` no Redis | `redis://:<segredo>@redis:6379` |
| `DATABASE_URL` | o Mongo passa a ser replica set `rs0` | sim fora do compose | Coolify: API (o compose oficial monta a dele) | §4.1, passo 6: `replicaSet=rs0` na rede do membro, `directConnection=true` por porta publicada | `mongodb://<usuario>:<segredo>@mongo:27017/lowcodejs?authSource=admin&replicaSet=rs0` |
| `NODE_ENV` | sem a variável a API sobe como produção (antes, desenvolvimento) | não | self-host: `.env` | `production`, ou apague a linha; o `development` do `.env.example` não serve para produção | `production` |
| `SETUP_BOOTSTRAP_SECRET` | consequência do item acima: em produção o boot para sem ela | sim em produção | API | `openssl rand -hex 32` | `<segredo>` |
| `TRUSTED_PROXIES` | nome novo de `TRUST_PROXY` (o antigo ainda é lido, com aviso); contagem de saltos (`1`) derruba o boot | na prática, sim atrás de proxy | API | IPs e CIDRs do proxy da frente | `10.0.0.0/8` |
| `CORS_ORIGINS` | nome novo de `ALLOWED_ORIGINS` (o antigo ainda é lido, com aviso); o curinga não casa mais origem com porta explícita | não | API | origem com porta escrita por extenso | `https://app.exemplo.com:8443` |
| `OUTBOUND_ALLOWED_PORTS` | nova; a saída de rede só alcança estas portas | não (default `80,443`) | API | acrescente a porta da API de transcrição ou do Mongo de origem do import, se não for 80/443 | `80,443,8000` |
| `VITE_API_URL` | nova obrigatória no build do app; substitui `VITE_API_BASE_URL` (build) e `API_BASE_URL` (runtime) | sim, no build | self-host: o compose usa o `APP_SERVER_URL`; Coolify: build arg do app; CI: variável `API_URL` | endereço público da API | `https://api.exemplo.com` |
| `CSP_STORAGE_ORIGINS` | nova; a CSP do app passa a bloquear origem de imagem e upload fora da lista | sim com storage S3/R2 | self-host: `.env` (o compose repassa ao `app`); Coolify: app | origem do `STORAGE_ENDPOINT` em Configurações; S3 sem endpoint é `https://s3.<região>.amazonaws.com` | `https://<conta>.r2.cloudflarestorage.com` |
| `CSP_GOOGLE_DRIVE` | nova; opt-in para a integração do Google Drive funcionar sob a CSP imposta | só com a integração do Google Drive | app | `true` no serviço web de quem usa o Drive | vazio |
| `CSP_ENFORCE` | a CSP passa a ser imposta por padrão | não | app | `false` só como saída de emergência, se uma tela parar | vazio |
| `SERVER_URL`, `SERVER_API_URL` | malformada derruba a requisição, em vez de ser ignorada | não | app | confira o formato antes de atualizar | `https://app.exemplo.com` |

Saem do `.env` e do painel: `API_BASE_URL` e `VITE_API_BASE_URL` (o app não as lê mais),
`SCHEDULER_ENABLED` (o agendador interno saiu) e, no próximo ciclo, `TRUST_PROXY` e
`ALLOWED_ORIGINS`. A configuração `STORAGE_REQUIRE_SIGNATURE` do Setting foi aposentada: todo
`/storage/*` exige assinatura, exceto logo e fundo da tela de login.

## 5. Primeira configuração

- [ ] Rodar `./backend/scripts/setup.sh`: cria o `.env` da raiz a partir de `.env.example` e chama
      `./backend/scripts/credential-generator.sh`, que gera as chaves JWT (`openssl genrsa`), `COOKIE_SECRET`,
      `STORAGE_URL_SIGNING_KEY` e `PASSWORDS_ENCRYPTION_KEY` (`openssl rand -hex 32`).
- [ ] Trocar `DB_PASSWORD`, `REDIS_PASSWORD` (`openssl rand -hex 32`) e as URLs públicas (`APP_SERVER_URL`, `APP_CLIENT_URL`,
      `VITE_API_URL`, `COOKIE_DOMAIN`) pelos valores reais fora do localhost.
- [ ] Se as tabelas de dados forem para o Postgres, preencher `DATA_POSTGRES_URL` **antes** do
      primeiro acesso ao wizard.
- [ ] Subir os serviços: em dev, `docker compose -f backend/docker-compose.yml up -d`; na
      instalação, `docker compose -f docker-compose.oficial.yml up -d` (com `--profile ai` e
      `--profile data-postgres` conforme o caso).
- [ ] Rodar o app: a API valida as variáveis no boot e para listando todas as que faltam.
- [ ] Concluir o Setup Wizard em `/setup` com o `X-Setup-Secret` (fixo ou o impresso no log).
- [ ] Reiniciar a API depois de mudar o `.env`.
