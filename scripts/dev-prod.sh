#!/usr/bin/env bash
# Dev server local (frontend + backend) conectado a la base de PRODUCCIÓN.
#
# Qué resuelve (todo lo que había que hacer a mano):
#   1. backend/.env: si no existe (worktree nuevo) se copia del checkout principal.
#   2. MySQL de producción no es alcanzable desde afuera -> túnel SSH por el droplet
#      (127.0.0.1:$TUNNEL_PORT -> $DB_HOST:3306). Se reutiliza si ya está abierto.
#   3. El backend arranca con MYSQL_HOST/MYSQL_PORT/PORT por variable de entorno
#      (dotenv no pisa lo ya definido), sin tocar el .env.
#   4. El frontend necesita VITE_API_KEY == API_SECRET del backend; si no, todo da 401
#      y /admin se queda en "Cargando panel admin...". Se escribe en
#      .env.development.local (gitignoreado), nunca en .env.production.
#
# ⚠️ Escribe en la base REAL. Además el backend registra crons a las 00:00
# (precios dinámicos / ruleta): no lo dejes corriendo pasada la medianoche
# (America/Santo_Domingo) o se ejecutarán junto con los de producción.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TUNNEL_PORT="${TUNNEL_PORT:-13306}"
BACKEND_PORT="${BACKEND_PORT:-3001}"
FRONTEND_PORT=4010

# ~/.local/dev-port-guard envuelve `npm` y reasigna puertos (3001 -> 5400); aquí
# necesitamos los puertos canónicos (el proxy de Vite apunta a $BACKEND_PORT),
# así que se usa el npm real saltándose ese directorio del PATH.
NPM="$(PATH="$(printf '%s' "$PATH" | tr ':' '\n' | grep -v 'dev-port-guard' | paste -sd: -)" command -v npm)"

# Primer worktree listado = checkout principal.
MAIN_ROOT="$(git -C "$ROOT" worktree list --porcelain | awk '/^worktree /{print $2; exit}')"

# Destino del túnel: no se versiona. Se define en .env.dev-prod.local (ver .env.dev-prod.example).
TUNNEL_ENV="$ROOT/.env.dev-prod.local"
[ -f "$TUNNEL_ENV" ] || TUNNEL_ENV="$MAIN_ROOT/.env.dev-prod.local"

env_value() { grep -E "^$1=" "$2" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }

if [ -f "$TUNNEL_ENV" ]; then
  SSH_HOST="${SSH_HOST:-$(env_value SSH_HOST "$TUNNEL_ENV" || true)}"
  DB_HOST="${DB_HOST:-$(env_value DB_HOST "$TUNNEL_ENV" || true)}"
fi
[ -n "${SSH_HOST:-}" ] && [ -n "${DB_HOST:-}" ] || { echo "✗ Define SSH_HOST y DB_HOST en .env.dev-prod.local (ver .env.dev-prod.example)"; exit 1; }

if [ ! -f "$ROOT/backend/.env" ]; then
  [ -f "$MAIN_ROOT/backend/.env" ] || { echo "✗ No hay backend/.env ni en $ROOT ni en $MAIN_ROOT"; exit 1; }
  cp "$MAIN_ROOT/backend/.env" "$ROOT/backend/.env" && chmod 600 "$ROOT/backend/.env"
  echo "✓ backend/.env copiado de $MAIN_ROOT"
fi

for dir in "$ROOT" "$ROOT/backend"; do
  [ -d "$dir/node_modules" ] || { echo "→ npm ci en $dir"; (cd "$dir" && "$NPM" ci --silent); }
done

API_SECRET="$(env_value API_SECRET "$ROOT/backend/.env")"
[ "${#API_SECRET}" -ge 10 ] || { echo "✗ API_SECRET vacío o muy corto en backend/.env"; exit 1; }
printf 'VITE_API_KEY=%s\n' "$API_SECRET" > "$ROOT/.env.development.local"
chmod 600 "$ROOT/.env.development.local"
echo "✓ .env.development.local con VITE_API_KEY (gitignoreado)"

TUNNEL_STARTED=0
if lsof -iTCP:"$TUNNEL_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "✓ túnel ya abierto en 127.0.0.1:$TUNNEL_PORT"
else
  ssh -f -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 \
    -L "127.0.0.1:$TUNNEL_PORT:$DB_HOST:3306" "$SSH_HOST"
  TUNNEL_STARTED=1
  echo "✓ túnel abierto 127.0.0.1:$TUNNEL_PORT -> $DB_HOST:3306 vía $SSH_HOST"
fi

if lsof -iTCP:"$BACKEND_PORT" -sTCP:LISTEN >/dev/null 2>&1 || lsof -iTCP:"$FRONTEND_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "✗ El puerto $BACKEND_PORT o $FRONTEND_PORT ya está ocupado (lsof -i :$BACKEND_PORT -i :$FRONTEND_PORT)"
  exit 1
fi

PIDS=()
cleanup() {
  trap - EXIT INT TERM
  [ "${#PIDS[@]}" -gt 0 ] && kill "${PIDS[@]}" 2>/dev/null || true
  if [ "$TUNNEL_STARTED" = 1 ]; then
    pkill -f "ssh -f -N .*127.0.0.1:$TUNNEL_PORT:" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

echo "→ backend :$BACKEND_PORT  ·  frontend :$FRONTEND_PORT  (⚠️ base de PRODUCCIÓN)"
(cd "$ROOT/backend" && MYSQL_HOST=127.0.0.1 MYSQL_PORT="$TUNNEL_PORT" PORT="$BACKEND_PORT" "$NPM" run dev) &
PIDS+=($!)

# Esperar a que el backend responda antes de levantar el frontend.
for _ in $(seq 1 40); do
  curl -sf -m 2 "http://localhost:$BACKEND_PORT/health" >/dev/null && break
  sleep 1
done
curl -sf -m 2 "http://localhost:$BACKEND_PORT/health" >/dev/null || { echo "✗ El backend no respondió en /health"; exit 1; }
echo "✓ backend OK"

(cd "$ROOT" && BACKEND_URL="http://localhost:$BACKEND_PORT" "$NPM" run dev:frontend) &
PIDS+=($!)

echo "✓ Abre http://localhost:$FRONTEND_PORT   (Ctrl+C para parar todo)"
wait
