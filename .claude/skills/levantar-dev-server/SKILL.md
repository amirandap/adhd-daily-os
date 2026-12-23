---
name: levantar-dev-server
description: "Levanta el dev server local de ChichiRutinas (frontend :4010 + backend :3001 conectado a la base de PRODUCCIÓN por túnel SSH). Úsalo cuando el usuario diga 'levanta el dev server', 'arranca el servidor local', 'corre la app', 'dev server', 'localhost:4010' o cuando necesites ver un cambio en el navegador. No uses `npm run dev`."
---

# Levantar el dev server de ChichiRutinas

Un solo comando, desde la raíz del repo o del worktree:

```bash
npm run dev:prod        # = bash scripts/dev-prod.sh
```

o, desde el preview del app: `preview_start {name: "dev"}` (corre el mismo script).

## Qué hace (no lo repitas a mano)
1. Copia `backend/.env` del checkout principal si falta (worktree nuevo) y corre `npm ci` si faltan `node_modules`.
2. Escribe `VITE_API_KEY` (= `API_SECRET` del backend) en `.env.development.local` (gitignoreado). Sin eso, todo da 401 y `/admin` se queda en "Cargando panel admin...".
3. Abre (o reutiliza) un túnel SSH a MySQL de producción: `127.0.0.1:13306 → $DB_HOST:3306` vía `$SSH_HOST` (definidos en `.env.dev-prod.local`).
4. Levanta el backend (`:3001`, con `MYSQL_HOST/PORT` apuntando al túnel), espera `/health` y luego el frontend (`:4010`, proxy `/api` → backend).

## Verificar
```bash
curl -s localhost:3001/health          # {"status":"OK",...}
curl -s -o /dev/null -w "%{http_code}\n" localhost:4010/   # 200
```
Para ver vistas protegidas hay que estar logueado como padre en el navegador del preview (no se escriben credenciales por el usuario). El timeline embebido: `http://localhost:4010/timeline?embed=1`.

## Reglas y trampas
- ⚠️ **Es la base de producción real**: lo que se haga en la UI escribe datos reales de la familia. Los crons de las 00:00 America/Santo_Domingo (precios dinámicos, ruleta) correrían también en local: **parar antes de medianoche**.
- **No usar `npm run dev` / `npm run dev:frontend` a secas**: el `dev-port-guard` envuelve `npm`, mueve el backend a `:5400` y el proxy de Vite no lo encuentra. El script ya usa el `npm` real.
- Si `:3001` o `:4010` están ocupados, el script se detiene y lo dice (probablemente otro worktree tiene su dev server arriba): pararlo antes con `lsof -iTCP:3001,4010 -sTCP:LISTEN`.
- Un service worker viejo que muestre "Sin conexión" ya no debería ocurrir (el SW solo se registra en producción); si pasa, desregistrarlo en DevTools.
- Parar todo: Ctrl+C en la terminal del script (cierra también el túnel que abrió). Con el preview: `preview_stop`.
