#!/usr/bin/env bash

# Initial setup script of the LowCodeJS project
# Compatible with: Linux, macOS and Windows (Git Bash)

set -e

# Always runs at the repository root, wherever it is called from
# (backend/scripts/setup.sh): the installation's .env and the official compose live there.
cd "$(dirname "$0")/../.."

# `--frontend-url` was retired: the API URL goes into the app image build
# (VITE_API_URL), and the official compose builds it with the .env's APP_SERVER_URL.
if [ "$1" = "--frontend-url" ]; then
    echo "--frontend-url foi aposentado: rode"
    echo "  docker compose -f docker-compose.oficial.yml up -d --build app"
    echo "para reconstruir o app com o APP_SERVER_URL do .env."
    exit 1
fi

echo "Configurando projeto LowCodeJS..."
echo ""

if [ ! -f "docker-compose.oficial.yml" ]; then
    echo "Raiz do repositorio sem docker-compose.oficial.yml"
    exit 1
fi

echo "1. Verificando .env.example na raiz..."

if [ ! -f "./.env.example" ]; then
  echo "Arquivo ./.env.example não encontrado"
  exit 1
fi

if [ ! -f "./backend/scripts/credential-generator.sh" ]; then
  echo "Arquivo ./backend/scripts/credential-generator.sh não encontrado"
  exit 1
fi

# --------------------------------------------------
# Create .env
# --------------------------------------------------
echo ""
echo "2. Criando .env e gerando credenciais..."

# Re-running the setup overwrote the `.env` with the example: database passwords and
# production configuration lost. It only recreates it with --force.
if [ -f "./.env" ] && [ "$1" != "--force" ]; then
  echo "Ja existe um ./.env. Rode com --force para recria-lo do exemplo."
  exit 1
fi

# The .env files with secrets belong to the owner only (0600): with the common umask, `cp` and the
# redirections below left them readable by any local account, with the
# key that signs sessions and the vault one inside.
cp ./.env.example ./.env
chmod 600 ./.env
echo "Arquivo ./.env criado na raiz"

# `backend/.env.test` is versioned; the generator below creates
# `backend/.env.test.local` (outside git) with the suite keys.

chmod +x ./backend/scripts/credential-generator.sh
echo "Gerando credenciais JWT..."
./backend/scripts/credential-generator.sh

# --------------------------------------------------
# Safe interpolation (no source)
# --------------------------------------------------
echo ""
echo "3. Interpolando variáveis de ambiente..."

if ! command -v envsubst >/dev/null 2>&1; then
  echo "envsubst não encontrado. Instale gettext."
  exit 1
fi

# Exports ONLY the variable names (without executing values)
export $(grep -E '^[A-Z0-9_]+=' ./.env | cut -d= -f1)

(umask 077 && envsubst < ./.env > ./.env.tmp)
mv ./.env.tmp ./.env
chmod 600 ./.env
echo "Variáveis interpoladas com sucesso"

# --------------------------------------------------
# Backend / frontend split
# --------------------------------------------------
echo ""
echo "4. Separando variáveis de ambiente..."

mkdir -p ./backend ./frontend

# Filter variables (compatible with grep without matches)
(umask 077 && grep -v "^VITE_" ./.env > ./backend/.env 2>/dev/null) || true
chmod 600 ./backend/.env
echo "Arquivo ./backend/.env criado (sem VITE_*)"

grep "^VITE_" ./.env > ./frontend/.env 2>/dev/null || true
echo "Arquivo ./frontend/.env criado (apenas VITE_*)"

if [ -f "./.env.test" ]; then
    cp ./.env.test ./backend/.env.test
    chmod 600 ./backend/.env.test
    echo "Arquivo ./backend/.env.test criado"
fi

echo ""
echo "Configuração concluída com sucesso!"
echo ""
echo "Próximos passos (desenvolvimento local):"
echo "   1. Execute: docker compose -f backend/docker-compose.yml up -d"
echo "      (so a infra: Mongo, Redis, Postgres e o storage S3 de teste)"
echo "   2. Na raiz: pnpm install && pnpm dev"
echo ""
echo "Próximos passos (VPS/produção com docker-compose.oficial.yml):"
echo "   1. Configure APP_SERVER_URL no .env (ex: http://SEU_IP:3000)"
echo "   2. Execute: docker compose -f docker-compose.oficial.yml up -d --build"
echo "      (o app e construido com a URL da API do APP_SERVER_URL)"
echo ""
echo "Opcional — Postgres para as tabelas de dados (o sistema fica no Mongo):"
echo "   Preencha DATA_POSTGRES_URL no .env (ver .env.example) e suba com"
echo "   --profile data-postgres. A etapa \"Banco de dados\" do wizard passa a"
echo "   oferecer Postgres; a escolha e feita uma vez e nao muda depois."
echo ""
echo "Acessos (local):"
echo "   Frontend: http://localhost:5173"
echo "   Backend:  http://localhost:3000"
echo "   Docs:     http://localhost:3000/documentation"
echo ""
