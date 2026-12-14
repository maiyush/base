#!/bin/bash

# Generates the keys in the files given as arguments (path from the repository
# root), wherever it is called from. Without arguments: the root `.env`
# and `backend/.env.test.local`. `backend/.env.test` is versioned with test
# values only; the keys the suite uses live in the `.local` one, outside git,
# which `start/env.ts` loads before it.
cd "$(dirname "$0")/../.."

# Function to generate and insert credentials into a .env file
generate_credentials_for_file() {
    local ENV_FILE="$1"
    
    # A missing file is skipped, not a failure: a production installation has no
    # `.env.test`, and the status of the last call is the whole script's. With
    # `return 1` the script ended in error after writing the `.env`.
    if [ ! -f "$ENV_FILE" ]; then
        echo "Arquivo $ENV_FILE não encontrado, pulando..."
        return 0
    fi
    
    echo "Gerando credenciais para $ENV_FILE..."

    # The file keeps the key that signs sessions, the vault one and the signed
    # URL one: only the owner reads it. With the common umask (022) setup.sh's `cp`
    # left it 0644, readable by any local account.
    chmod 600 "$ENV_FILE"
    
    # The private key in its own temporary directory, readable only by the owner and
    # deleted on exit even if the script fails midway. Before, it went to
    # `temp_private.pem` in the current directory, with the default umask.
    local TMP_DIR
    TMP_DIR=$(umask 077 && mktemp -d)
    trap 'rm -rf "$TMP_DIR"' RETURN
    local temp_private="$TMP_DIR/private.pem"
    local temp_public="$TMP_DIR/public.pem"

    (umask 077 && openssl genrsa -out "$temp_private" 2048 2>/dev/null)
    openssl rsa -in "$temp_private" -pubout -out "$temp_public" 2>/dev/null
    
    # Base64 encoding with support for macOS and Linux/Git Bash
    if [[ "$OSTYPE" == "darwin"* ]]; then
        JWT_PRIVATE_KEY=$(base64 < "$temp_private" | tr -d '\n')
        JWT_PUBLIC_KEY=$(base64 < "$temp_public" | tr -d '\n')
    else
        # Linux and Git Bash on Windows
        JWT_PRIVATE_KEY=$(base64 -w 0 "$temp_private" 2>/dev/null || base64 "$temp_private" | tr -d '\n')
        JWT_PUBLIC_KEY=$(base64 -w 0 "$temp_public" 2>/dev/null || base64 "$temp_public" | tr -d '\n')
    fi
    
    COOKIE_SECRET=$(openssl rand -hex 32)
    STORAGE_URL_SIGNING_KEY=$(openssl rand -hex 32)
    # The vault key (`passwords`) is preserved: regenerating it left every secret
    # already written unreadable. JWT and COOKIE_SECRET may change -- the effect is only
    # dropping the sessions.
    # The .env.example example value (`GENERATE_YOUR_OWN_...`) is public:
    # kept, every installation made by the setup encrypted with the same known
    # key. It is swapped; what was already encrypted with it stays readable,
    # because the read always tries the example value last
    # (`app/services/secret-crypto/secret-crypto.base.ts`).
    PASSWORDS_ENCRYPTION_KEY=$(grep -E '^PASSWORDS_ENCRYPTION_KEY=.' "$ENV_FILE" | tail -1 | cut -d= -f2-)
    # Without the dedicated key, the installation encrypted with COOKIE_SECRET, which this
    # script swaps right below. The old value goes to the transition
    # variable: the read tries it and migration 81 re-encrypts everything with the new
    # key. After it, PASSWORDS_ENCRYPTION_KEY_PREVIOUS leaves the file.
    local OLD_COOKIE_SECRET
    OLD_COOKIE_SECRET=$(grep -E '^COOKIE_SECRET=.' "$ENV_FILE" | tail -1 | cut -d= -f2-)
    if [ -z "$PASSWORDS_ENCRYPTION_KEY" ] && [ -n "$OLD_COOKIE_SECRET" ] \
        && [[ "$OLD_COOKIE_SECRET" != GENERATE_YOUR_OWN* ]] \
        && ! grep -qE '^PASSWORDS_ENCRYPTION_KEY_PREVIOUS=.' "$ENV_FILE"; then
        echo "PASSWORDS_ENCRYPTION_KEY_PREVIOUS=$OLD_COOKIE_SECRET" >> "$ENV_FILE"
    fi
    if [ -z "$PASSWORDS_ENCRYPTION_KEY" ] || [[ "$PASSWORDS_ENCRYPTION_KEY" == GENERATE_YOUR_OWN* ]]; then
        PASSWORDS_ENCRYPTION_KEY=$(openssl rand -hex 32)
    fi
    
    # Removes the old keys if they exist (compatible with macOS and Linux/Git Bash)
    if [[ "$OSTYPE" == "darwin"* ]]; then
        sed -i '' '/^JWT_PRIVATE_KEY=/d' "$ENV_FILE"
        sed -i '' '/^JWT_PUBLIC_KEY=/d' "$ENV_FILE"
        sed -i '' '/^COOKIE_SECRET=/d' "$ENV_FILE"
        sed -i '' '/^STORAGE_URL_SIGNING_KEY=/d' "$ENV_FILE"
        sed -i '' '/^PASSWORDS_ENCRYPTION_KEY=/d' "$ENV_FILE"
    else
        sed -i '/^JWT_PRIVATE_KEY=/d' "$ENV_FILE"
        sed -i '/^JWT_PUBLIC_KEY=/d' "$ENV_FILE"
        sed -i '/^COOKIE_SECRET=/d' "$ENV_FILE"
        sed -i '/^STORAGE_URL_SIGNING_KEY=/d' "$ENV_FILE"
        sed -i '/^PASSWORDS_ENCRYPTION_KEY=/d' "$ENV_FILE"
    fi
    
    # Adiciona as novas chaves
    echo "JWT_PRIVATE_KEY=$JWT_PRIVATE_KEY" >> "$ENV_FILE"
    echo "JWT_PUBLIC_KEY=$JWT_PUBLIC_KEY" >> "$ENV_FILE"
    echo "COOKIE_SECRET=$COOKIE_SECRET" >> "$ENV_FILE"
    echo "STORAGE_URL_SIGNING_KEY=$STORAGE_URL_SIGNING_KEY" >> "$ENV_FILE"
    echo "PASSWORDS_ENCRYPTION_KEY=$PASSWORDS_ENCRYPTION_KEY" >> "$ENV_FILE"
    
    
    echo "Chaves geradas e adicionadas ao arquivo $ENV_FILE com sucesso!"
}

if [ "$#" -gt 0 ]; then
    for target in "$@"; do
        generate_credentials_for_file "$target"
    done
    exit 0
fi

# Generates credentials for .env
generate_credentials_for_file ".env"

# Suite keys: only where there is `backend/.env.test` (a repository checkout).
if [ -f "backend/.env.test" ]; then
    (umask 077 && touch "backend/.env.test.local")
    generate_credentials_for_file "backend/.env.test.local"
fi
