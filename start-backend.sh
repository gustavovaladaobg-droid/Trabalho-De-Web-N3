#!/usr/bin/env bash
# =========================================================================================
# Sobe a API REST em NestJS na porta 3000 (http://localhost:3000/api).
#   ./start-backend.sh          -> instala dependências (se faltar), compila, cria o banco e
#                                  aplica o script.sql somente se o esquema ainda não existir
#   ./start-backend.sh --reset  -> reaplica o script.sql (restaura a carga inicial) antes de subir
# Conexão PostgreSQL: backend/.env (criado a partir de backend/.env.example na primeira execução).
# =========================================================================================
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$RAIZ/backend"

if ! command -v node >/dev/null 2>&1; then
  echo "[backend] Node.js não encontrado. Instale o Node 20.19+ (recomendado: 22 LTS)."
  exit 1
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "[backend] Node $(node -v) detectado. O NestJS 11 exige Node 20 ou superior."
  exit 1
fi

cd "$BACKEND"

if [ ! -f .env ]; then
  cp .env.example .env
  echo "[backend] Arquivo backend/.env criado a partir do .env.example (ajuste PGUSER/PGPASSWORD se necessário)."
fi

# Mantém backend/database/script.sql igual ao script.sql da raiz /sistema
if [ -f "$RAIZ/script.sql" ] && ! cmp -s "$RAIZ/script.sql" database/script.sql; then
  cp "$RAIZ/script.sql" database/script.sql
  echo "[backend] database/script.sql sincronizado com /sistema/script.sql."
fi

if [ ! -d node_modules ]; then
  echo "[backend] Instalando dependências (npm install)..."
  npm install
fi

echo "[backend] Compilando TypeScript..."
npm run build --silent

if [ "${1:-}" = "--reset" ]; then
  echo "[backend] Restaurando a carga inicial do script.sql..."
  npm run seed --silent
else
  if ! npm run seed:if-needed --silent; then
    echo "[backend] Não foi possível conectar ao PostgreSQL. Confira se o serviço está ativo e as credenciais em backend/.env."
    exit 1
  fi
fi

echo "[backend] Iniciando API NestJS em http://localhost:3000/api ..."
exec node dist/main.js
