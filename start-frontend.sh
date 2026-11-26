#!/usr/bin/env bash
# =========================================================================================
# Sobe o frontend Angular (ng serve) na porta 4200 (http://localhost:4200).
# A API NestJS precisa estar rodando em http://localhost:3000/api (./start-backend.sh).
# =========================================================================================
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND="$RAIZ/tabela-de-vida"

if ! command -v node >/dev/null 2>&1; then
  echo "[frontend] Node.js não encontrado. Instale o Node 20.19+ (recomendado: 22 LTS)."
  exit 1
fi
NODE_VERSAO="$(node -p 'process.versions.node')"
NODE_OK="$(node -p '
  const [ma, mi] = process.versions.node.split(".").map(Number);
  (ma === 20 && mi >= 19) || (ma === 22 && mi >= 12) || ma >= 24
')"
if [ "$NODE_OK" != "true" ]; then
  echo "[frontend] Node $NODE_VERSAO detectado. O Angular 21 exige Node ^20.19, ^22.12 ou 24+."
  exit 1
fi

cd "$FRONTEND"

if [ ! -d node_modules ]; then
  echo "[frontend] Instalando dependências (npm install)..."
  npm install
fi

if command -v curl >/dev/null 2>&1; then
  if ! curl -s -o /dev/null --max-time 3 http://localhost:3000/api/health; then
    echo "[frontend] Aviso: a API em http://localhost:3000/api não respondeu. Rode ./start-backend.sh em outro terminal."
  fi
fi

echo "[frontend] Iniciando Angular em http://localhost:4200 ..."
exec npx ng serve --port 4200
