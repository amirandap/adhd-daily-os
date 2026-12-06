# 🔒 Security Implementation Guide

## ✅ Implemented Security Measures

### 1. **API Key Authentication**
- All API endpoints require `X-API-Key` header
- Key stored in `.env` files (not in git)
- Health check endpoint exempted for monitoring

**Usage:**
```bash
curl -H "X-API-Key: your-key-here" http://localhost:3001/api/tasks
```

### 2. **CORS Configuration**
- Only allows requests from configured origins:
  - `http://localhost:4010` (development)
  - `http://192.0.2.126:4010` (local network)
  - `https://app.example.com` (production)

**Configure in backend/.env:**
```env
ALLOWED_ORIGINS=http://localhost:4010,https://app.example.com
```

### 3. **Input Validation (Zod)**
- All request bodies validated with strict schemas
- Type-safe validation prevents injection attacks
- Returns detailed validation errors

**Protected endpoints:**
- `/api/progress/complete`
- `/api/progress/uncomplete`
- `/api/rewards/:id/redeem`
- All create/update operations

### 4. **Rate Limiting**
- **General limit**: 100 requests per 15 minutes (production)
- **Strict limit**: 20 requests per 15 minutes for sensitive endpoints
  - Progress updates
  - Reward redemptions

### 5. **Security Headers (Helmet)**
- Content Security Policy (CSP)
- HTTP Strict Transport Security (HSTS)
- X-Frame-Options
- X-Content-Type-Options
- X-XSS-Protection

### 6. **HTTPS Enforcement**
- Automatic redirect to HTTPS in production
- Checks `x-forwarded-proto` header

### 7. **Secure Frontend API Client**
- API key sent in headers (not URL)
- Credentials included for cookies
- Error handling with sanitized messages

---

### 8. **Parent verification, PIN lockout and parent-only writes**
- **Override de tareas ("papá")**: `POST /api/child-auth/verify-parent` `{ pin }` (`backend/src/routes/parent-verify.ts`). Exige
  sesión viva (`requireChild` + `requireOrganization`) y compara el PIN con el `pin_hash` (bcrypt) de los usuarios `parent`
  activos de la organización. Responde `{ ok: true }`; el override es solo una compuerta de UI. No existe contraseña por
  defecto ni valor en el bundle (antes había una constante en el frontend): sin padres con PIN, siempre 401.
- **Bloqueo por intentos**: `services/loginThrottle.ts` (en memoria, proceso único). Tras 5 fallos por usuario/organización
  (20 por IP) se aplica backoff exponencial 30s, 60s, 120s... hasta 15 min, con `429` + `Retry-After`. `verify-parent` y
  `/api/child-auth/login` comparten el mecanismo.
- **`parentWritesOnly`** (`middleware/parentWritesOnly.ts`): en tasks, rewards, punishments, categories y calendar, un JWT de
  niño solo puede leer (403 en escrituras, salvo la lista `allow`: canjear/deshacer premios, reordenar). Las demás escrituras
  exigen sesión de padre (`requireParentOrg`).

### 9. **Home Assistant token exposure (trade-off aceptado)**
El servidor de producción (DigitalOcean) no alcanza la LAN de la casa, así que el control de HA tiene un fallback desde el
navegador de la tablet. Por eso `GET /api/monitoring/homeassistant/env-urls` entrega el token de HA al cliente, que lo guarda en
`localStorage` (`ha_browser_config`). Riesgo: quien tenga acceso a la tablet/sesión puede leerlo. Mitigación: usar un token de
larga duración dedicado y con los mínimos permisos, rotarlo si se pierde un dispositivo. Quitar el fallback rompería el
control de HA, por eso no se elimina.

## 🔑 Environment Setup

### Backend (backend/.env)
```env
# API Security
API_SECRET=<your-generated-key>
NODE_ENV=production

# CORS
ALLOWED_ORIGINS=https://app.example.com,http://localhost:4010

# Home Assistant
HA_URL=http://homeassistant.local:8123
HA_TOKEN=<new-token>

# Server
PORT=3001
```

### Frontend (.env)
```env
VITE_API_URL=https://api.app.example.com
VITE_API_KEY=<same-as-backend-API_SECRET>
VITE_NODE_ENV=production
```

---

## 🚀 Deployment Checklist

### Before Deploying:

1. **Regenerate all tokens:**
   - [ ] Home Assistant long-lived token
   - [ ] Generate new API_SECRET (see below)

2. **Update environment variables:**
   - [ ] Set `NODE_ENV=production` in backend
   - [ ] Update `ALLOWED_ORIGINS` with production domain
   - [ ] Set `VITE_API_URL` to production API URL

3. **Enable HTTPS:**
   - [ ] Configure SSL certificate
   - [ ] Ensure reverse proxy passes `x-forwarded-proto`

4. **Test security:**
   - [ ] Verify API key is required
   - [ ] Test CORS blocks unauthorized origins
   - [ ] Confirm rate limiting works
   - [ ] Check HTTPS redirect

---

## 🔧 Generate New API Secret

```bash
# Generate secure random key
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copy output to both:
- `backend/.env` as `API_SECRET`
- Frontend `.env` as `VITE_API_KEY`

---

## 📋 Security Audit Results

| Vulnerability | Status | Solution |
|--------------|--------|----------|
| Exposed tokens | ⚠️ **REGENERATE** | New HA tokens needed |
| No API authentication | ✅ Fixed | API key required |
| Open CORS | ✅ Fixed | Whitelisted origins |
| No input validation | ✅ Fixed | Zod schemas |
| No rate limiting | ✅ Fixed | express-rate-limit |
| Missing security headers | ✅ Fixed | Helmet middleware |
| HTTP only | ✅ Fixed | HTTPS enforcement |
| Hardcoded passwords | ⚠️ To review | Check frontend auth |

---

## 🛡️ Additional Recommendations

### High Priority:
1. **Regenerate exposed tokens immediately**
2. **Set up automated security audits** (`npm audit`)
3. **Implement logging and monitoring**
4. **Add CAPTCHA for public endpoints** (if applicable)

### Medium Priority:
5. **Implement JWT for user sessions** (if multi-user)
6. **Add request signing** for critical operations
7. **Set up WAF** (Web Application Firewall)
8. **Enable 2FA** for admin access

### Low Priority:
9. **Implement CSP reporting**
10. **Add security.txt** file
11. **Set up dependency scanning** (Snyk, Dependabot)

---

## 📞 Support

For security concerns, contact: [security contact here]

**Never commit:**
- `.env` files
- API keys
- Passwords
- Tokens

**Always use:**
- `.env.example` for documentation
- Environment variables for secrets
- Strong, randomly generated keys

## Analítica y privacidad

La app de Chichi no usa cookies de seguimiento ni envía datos personales. Si `VITE_UMAMI_WEBSITE_ID`
está configurado (vacío = apagado) y el navegador no tiene Do Not Track, `trackEvent`
(`src/utils/analytics.ts`) envía solo estos 5 eventos agregados, sin nombres, ids ni texto libre:

| Evento | Payload | Cuándo |
|---|---|---|
| `task_completed` | `kind` (rutina/incentivo), `offline` | tarea completada (también si quedó en la cola offline) |
| `reward_redeemed` | — | canje exitoso |
| `modal_abandoned` | `modal: difficulty` | se cierra el modal de dificultad sin elegir |
| `first_action_of_day_ms` | `ms` | ms entre la primera apertura del día y la primera tarea |
| `offline_queue_replayed` | `count` | acciones guardadas sin conexión que se reenviaron |

La cola offline (`src/services/offlineQueue.ts`) guarda en `localStorage` solo tareas completadas/descompletadas
(máx. 24 h); nunca canjes.
