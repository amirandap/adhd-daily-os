# Contribuir a ChichiRutinas

Gracias por tu interés. Puedes escribir issues y PRs en español o en inglés.

## Preparar el entorno

1. Node.js 24+ (recomendado 26, ver `.nvmrc`) y MariaDB/MySQL, o Docker.
2. `npm install` (instala frontend y backend).
3. Base de datos: `mysql -u root -p < backend/db/schema.sql` y, opcional, `backend/db/seed-demo.sql` (solo DEMO).
   Con Docker: `cp .env.docker.example .env.docker && docker compose -f docker/docker-compose.yml --env-file .env.docker up --build`.
4. `cp .env.example .env && cp backend/.env.example backend/.env` y ajusta los valores. **Nunca** apuntes un entorno
   de desarrollo a datos reales de una familia.
5. Backend: `cd backend && npm run dev`. Frontend: `npm run dev` (puerto 4010).

## Antes de abrir un PR

```bash
npm run lint
npm run type-check
npm test && npm run test:backend
npm run build
# o todo junto:
npm run validate:all
```

El pre-commit (Husky) ejecuta lint y `tsc`; no lo saltes con `--no-verify`.

## Reglas del proyecto

- **Ningún archivo supera 800 líneas.** Si una vista o router crece, extrae módulos (ver `docs/MODULE_MAP.md`).
- Todo dato de niños se filtra por `child_id` / `organization_id`. Las consultas SQL usan parámetros (`?`), nunca
  concatenación de entradas del usuario.
- Cambios de esquema: agrega una migración incremental en `backend/migrations/` **y** refleja el cambio en
  `backend/db/schema.sql` (ver `backend/migrations/README.md`).
- Nuevas variables de entorno: documéntalas con un comentario en `.env.example` / `backend/.env.example`.
- Sin secretos, datos personales ni dominios/IP privados en el código, tests, docs o datos de ejemplo.
- Añade o actualiza pruebas para el comportamiento que cambies.

## Checklist de PR

- [ ] Descripción clara del problema y la solución; enlaza el issue si existe.
- [ ] `npm run validate:all` y las pruebas pasan.
- [ ] Ningún archivo supera 800 líneas.
- [ ] Migración + `schema.sql` actualizados si cambia la base de datos.
- [ ] Variables de entorno nuevas documentadas.
- [ ] Sin secretos ni datos personales.

## Vulnerabilidades

No abras issues públicos para fallos de seguridad: sigue [SECURITY.md](./SECURITY.md).
