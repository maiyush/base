# LowCodeJS 

Plataforma low-code para montar aplicações com tabelas dinâmicas, formulários, dashboards e
automações. Monorepo com a API Fastify (`backend/`) e o app TanStack Start (`frontend/`).

lowcodejs org

Quem vai trabalhar no código começa por [`AGENTS.md`](AGENTS.md) e [`docs/`](docs/). Este
arquivo cobre só a instalação.

## Pré-requisitos

- Docker e Docker Compose.
- Para desenvolver: Node.js 24 e pnpm 12 (qualquer pnpm instalado troca sozinho para a versão de
  `devEngines.packageManager` do `package.json` da raiz).
- No Windows, Git Bash para rodar os scripts.

## Instalar num servidor (self-host)

A instalação usa as imagens publicadas no Docker Hub e o `docker-compose.oficial.yml` da raiz
(`docs/DECISIONS.md` #13).

```bash
./backend/scripts/setup.sh          # cria o .env a partir do .env.example e gera as chaves
# edite o .env: DB_PASSWORD, APP_SERVER_URL, APP_CLIENT_URL, COOKIE_DOMAIN
docker compose -f docker-compose.oficial.yml up -d --build   # o app é construído com a URL do APP_SERVER_URL
```

- As migrations e os seeders rodam no serviço `migrate`, uma vez por `up`, antes da API subir; numa
  base com dados isso passa de 30 s. Para rodar à mão: `docker compose -f docker-compose.oficial.yml
  run --rm migrate` (com `--force`, depois do nome do script, reexecuta todas).
- O primeiro acesso abre o **Setup Wizard** (`/setup`), que pede o segredo de bootstrap
  (`SETUP_BOOTSTRAP_SECRET` do `.env` ou o impresso no log da API). Branding, storage, SMTP e IA
  são configurados ali e ficam no documento `Setting`; não há variável de ambiente para eles.
- Storage de arquivos em produção é AWS S3 ou Cloudflare R2 (`docs/DECISIONS.md` #11). Sem
  configurar, os arquivos ficam no disco da API (`_storage/`).
- Tabelas de dados no PostgreSQL: preencha `DATA_POSTGRES_URL` **antes** do wizard e suba com
  `--profile data-postgres`. A escolha entre MongoDB e PostgreSQL é feita uma vez e não muda
  depois.
- Assistente de IA: suba com `--profile ai` e configure a chave em **Configurações** como MASTER.

Para gerar de novo só as chaves (JWT, `COOKIE_SECRET`, `STORAGE_URL_SIGNING_KEY`):
`./backend/scripts/credential-generator.sh`. A `PASSWORDS_ENCRYPTION_KEY` é preservada, porque
trocá-la deixa ilegível todo segredo já gravado.

Backup dos dois bancos e dos arquivos: `./backend/scripts/backup.sh`, rodado do diretório da
instalação (lê o `.env` dali). As opções e uma linha de cron prontas estão no cabeçalho do
script. Até a reorganização ele ficava em `./scripts/backup.sh`: quem já agendou troca o caminho.

## Desenvolver

```bash
./backend/scripts/setup.sh                          # .env da raiz, backend/.env e frontend/.env
docker compose -f backend/docker-compose.yml up -d  # Mongo, Redis, Postgres e o storage S3 de teste
pnpm install                                        # na raiz: um workspace e um lockfile
pnpm dev                                            # API em :3000, app em :5173, shared/ em watch
```

O repositório é um workspace pnpm (`backend`, `frontend` e `shared`). Comando de um app só:
`pnpm --filter ./backend <script>`. Os apps importam o `shared/` compilado em `shared/dist/`; o
`pnpm dev`, o `pnpm typecheck` e o `pnpm test:unit` da raiz o compilam antes, e quem roda um
script direto no app numa máquina nova compila uma vez com `pnpm --filter ./shared build`.

O `backend/docker-compose.yml` só tem a infraestrutura, em portas próprias do projeto (Mongo
27117, Redis 6479, Postgres 5532, storage S3 de teste 9100). Ajuste `DATABASE_URL`, `REDIS_URL` e
`DATA_POSTGRES_URL` do `backend/.env` para elas. Testes, variáveis e deploy estão em
[`docs/TEST-PLAN.md`](docs/TEST-PLAN.md), [`docs/ENV.md`](docs/ENV.md) e
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Deploy no Coolify

As duas imagens se constroem da **raiz** do repositório (`backend/Dockerfile-production` e
`frontend/Dockerfile-production`), porque precisam do `shared/` e do lockfile único. O caminho
decidido (`docs/DECISIONS.md` #17) é o Coolify puxar a imagem que o CI publica no Docker Hub;
construir a partir do repositório é o caminho enquanto o deploy pelo CI está desligado. No painel
do Coolify, para cada recurso:

| Campo | API | App |
|---|---|---|
| Tipo | Dockerfile (build do repositório) ou Docker Image (`marcosjhollyfer/lowcodejs-api`) | Dockerfile (build do repositório) ou Docker Image (`marcosjhollyfer/lowcodejs-app`) |
| *Base Directory* | `/` | `/` |
| *Dockerfile Location* | `/backend/Dockerfile-production` | `/frontend/Dockerfile-production` |
| *Watch Paths* | `backend/**`, `shared/**`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` | `frontend/**`, `shared/**`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` |
| *Post-deployment command* (o *Pre-deployment* fica vazio: ele roda no container antigo) | `sh scripts/migrate.sh` | nenhum |
| Build args | `GIT_COMMIT`, `BUILD_TIME` (opcionais, para `GET /version`) | `VITE_API_URL` (**obrigatório**: URL pública da API, o build reprova sem ela); `GIT_COMMIT` (opcional, carimba `/revision.txt`) |

*Base Directory*, *Dockerfile Location* e *Watch Paths* só existem no build do repositório; com a
imagem do Docker Hub vale o resto. No build do repositório o `frontend/Dockerfile-production`
compila o app dentro da imagem; o CI usa o mesmo Dockerfile com o `.output` do artifact do build
(`--build-context output=<pasta>`), sem recompilar. Com `/backend` na *Base Directory* o build falha no
`COPY shared/`: o Coolify usa a *Base Directory* como contexto e lê o Dockerfile relativo a ela. O
resto do painel (ENV, volume, cron) está em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §9.1.

## Problemas comuns

- **Permissão negada no script:** `chmod +x backend/scripts/*.sh`.
- **A API não conecta no MongoDB:** confira se o container está saudável
  (`docker compose -f backend/docker-compose.yml ps`) e as credenciais no `.env`.
- **Apagar tudo e recomeçar:** `docker compose -f backend/docker-compose.yml down -v` apaga os
  volumes de dados.
