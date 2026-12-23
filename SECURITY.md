# Política de seguridad

## Versiones soportadas

Solo se mantiene la rama `main` (último código publicado). No hay versiones con soporte extendido.

| Versión | Soportada |
|---------|-----------|
| `main`  | Sí |
| Anteriores | No |

## Reportar una vulnerabilidad

**No abras un issue público.** Repórtalo de forma privada desde la pestaña
*Security → Report a vulnerability* del repositorio (GitHub Security Advisories).

Incluye, si es posible: descripción y alcance, pasos para reproducir, versión/commit, y el impacto que estimas.
Se acusará recibo en un plazo razonable y se coordinará la divulgación una vez corregido el problema.

## Notas para quien despliega

- Cambia **todos** los secretos de ejemplo (`API_SECRET`, `JWT_SECRET`, `BETTER_AUTH_SECRET`, contraseñas de BD).
- `backend/db/seed-demo.sql` crea credenciales públicas (PIN `1234`, `demo@example.com`): úsalo solo para pruebas.
- `API_SECRET` / `VITE_API_KEY` es una clave de cliente compartida visible en el navegador; no sustituye la
  autenticación de usuarios.
- Sirve la aplicación detrás de HTTPS.
