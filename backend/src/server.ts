import 'dotenv/config';
import express from 'express';
import { startSupermercadoScheduler } from './services/scheduler.js';
import { startDynamicPricingScheduler } from './jobs/dailyPriceAdjustment.js';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import cookieParser from 'cookie-parser';

// Import security middleware
import { apiKeyAuth } from './middleware/auth.js';
import { rateLimitKey, strictLimiter } from './middleware/rateLimiters.js';
// @ts-expect-error - no bundled types
import hpp from 'hpp';
import { express5Compat } from './middleware/express5Compat.js';

// Import database routes
import tasksRouter from './routes/tasks.js';
import rewardsRouter from './routes/rewards.js';
import routineRouter from './routes/routine.js';
import calendarRouter from './routes/calendar.js';
import progressRouter from './routes/progress.js';
import statsRouter from './routes/stats.js';
import timelineRouter from './routes/timeline.js';
import categoriesRouter from './routes/categories.js';
import monitoringRouter from './routes/monitoring.js';
import supermercadoRouter from './routes/supermercado.js';
import supermercadoVariantsRouter from './routes/supermercado-variants.js';
import supermercadoInvoicesRouter from './routes/supermercado-invoices.js';
import stagesRouter from './routes/stages.js';
import settingsRouter from './routes/settings.js';
import sensoryRouter from './routes/sensory.js';
import browserSessionsRouter from './routes/browser-sessions.js';
import rouletteRouter from './routes/roulette.js';
import { startDailyRouletteReset } from './jobs/dailyRouletteReset.js';
import authRouter from './routes/auth.js';
import childAuthManageRouter from './routes/child-auth-manage.js';
import parentVerifyRouter from './routes/parent-verify.js';
import profilesRouter from './routes/profiles.js';
import childScreenRouter from './routes/child-screen.js';
import { AVATARS_DIR } from './middleware/upload.js';
import punishmentsRouter from './routes/punishments.js';
import incidentesRouter from './routes/incidentes.js';
import weeklySummaryRouter from './routes/weeklySummary.js';
import templatesRouter from './routes/templates.js';
import { extractChildId, requireOrganization, requireChild, requireParentOrg } from './middleware/auth.js';
import { embedAuth } from './middleware/embedAuth.js';
import embedRouter from './routes/embed.js';
import { parentWritesOnly } from './middleware/parentWritesOnly.js';
import { toNodeHandler } from 'better-auth/node';
import { auth } from './services/better-auth.js';
import familyRouter from './routes/family.js';
import familyOnboardingRouter, { onboardingGate } from './routes/family-onboarding.js';

import { logger } from './utils/logger.js';
const app = express();
const PORT = process.env.PORT || 3001;
const NODE_ENV = process.env.NODE_ENV || 'development';

// Trust proxy - Required for nginx reverse proxy
app.set('trust proxy', 1);

// ============================================
// 🔒 SECURITY MIDDLEWARE
// ============================================

// 1. Helmet - Secure HTTP headers
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'self'", 'blob:']
    }
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  }
}));

// 2. CORS - Configured origins only
const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || [
  'http://localhost:4010',
  'http://localhost:4011'
];

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, Postman, etc.)
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      logger.warn('⚠️ CORS blocked origin:', origin);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key']
}));

// 3. Rate Limiting
// NOTE: Esta es una app familiar — múltiples dispositivos (niño + papá + mamá)
// pueden compartir la misma IP pública (NAT del router doméstico). Por eso
// usamos la API key como discriminador cuando está presente, y los límites
// están dimensionados para uso intensivo legítimo:
//
//   - Polling react-query por dispositivo: ~3 GET/min sostenido
//   - Bursts del niño: hasta 10 tareas en 30s (bonificación, sesión activa)
//   - 2-3 dispositivos simultáneos en la misma IP
//
// 15 min × 3 disp × 3 GET/min ≈ 135 GETs base + bursts ≈ ~500 reqs reales.
// Dejamos headroom 6x para no bloquear nunca a una familia legítima.
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: NODE_ENV === 'production' ? 3000 : 10000, // ~200 req/min sostenido por familia
  message: { error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKey
});

app.use(limiter);

// 5. Body parser and cookie parser
app.use(express.json({ limit: '1mb' })); // Limit payload size
app.use(cookieParser());
app.use(express5Compat);

// 5b. HTTP Parameter Pollution protection
// Note: no HTML/XSS sanitization happens server-side; request bodies are validated
// against zod schemas (middleware/validation.ts) and the frontend (React) escapes output.
app.use(hpp());

// 6. HTTPS redirect in production
if (NODE_ENV === 'production') {
  app.use((req, res, next) => {
    if (req.path === '/health') return next();
    if (req.header('x-forwarded-proto') !== 'https') {
      res.redirect(`https://${req.header('host')}${req.url}`);
    } else {
      next();
    }
  });
}

// Better Auth handler (public — no API key required)
// Handles: /api/auth/sign-up/email, /api/auth/sign-in/email, /api/auth/sign-out,
//          /api/auth/get-session, /api/auth/organization/*, /api/auth/admin/*, etc.
app.all('/api/auth/*splat', toNodeHandler(auth));

// Uploaded avatar photos — served publicly (no API key) so plain <img src>
// tags work: browsers can't attach the X-API-Key header to an image request.
// Mounted BEFORE apiKeyAuth so the static handler ends the response first.
// Filenames are unguessable UUIDs; these are low-sensitivity avatar images.
// Under /api/uploads so the existing nginx /api proxy (and vite dev proxy)
// route it to the backend with no extra config.
app.use('/api/uploads/avatars', express.static(AVATARS_DIR, { maxAge: '7d' }));
// A missing avatar file falls through to here (still before apiKeyAuth) → a
// clean 404 for <img> tags, instead of hitting the API-key gate (401) or the
// generic error handler (500).
app.use('/api/uploads/avatars', (_req, res) => res.status(404).json({ error: 'Avatar no encontrado' }));

// 7. API Key Authentication (all routes below this line except health check)
// /api/child-auth and /api/family used to be mounted BEFORE this, i.e.
// completely public: /api/child-auth/users leaked every family's parent/child
// names+PINs-accounts, and /login never verified the PIN belonged to the
// requesting family. They now require the shared API key like everything
// else — not full tenant isolation (the key is still shared across
// families), but it closes off anonymous internet-wide access.
app.use(apiKeyAuth);

// Token de embed de SOLO LECTURA (iframe de Home Assistant, X-Embed-Token): solo
// actúa si el header viene; valida el token, el allowlist de GET y fija childId.
// Debe ir ANTES de extractChildId (descarta cualquier Bearer en su petición).
app.use(embedAuth);

// Extract childId/organizationId from JWT (optional — does not reject requests without JWT)
app.use(extractChildId);

// Stricter rate limit specifically on PIN login to slow down brute-force
// attempts against the 4-digit PIN (10,000 possible values).
app.use('/api/child-auth/login', strictLimiter);

// Parent-only PIN & session management. Mounted BEFORE the child-auth router
// and gated by requireParentOrg (better-auth parent session only) so a
// child's PIN JWT can never reach these endpoints.
app.use('/api/child-auth/manage', requireParentOrg, childAuthManageRouter);

// Parent PIN check for the kid-tablet task override (needs a live session).
app.use('/api/child-auth/verify-parent', requireChild, requireOrganization, parentVerifyRouter);

// Legacy PIN-based child auth (kept for children's login)
app.use('/api/child-auth', authRouter);

// Netflix-style profile switcher. Mounted with requireOrganization so BOTH a
// parent (better-auth session) and a child (PIN JWT) can list profiles and
// switch to a sibling — scoped to their own org either way. The avatar-upload
// routes re-gate themselves with requireParentOrg internally (parent-only);
// switching TO a parent still requires that parent's password (client-side).
app.use('/api/profiles', requireOrganization, profilesRouter);

// Pantalla del niño por URL (/:familia/:nino): valida el slug contra la organización de la sesión.
app.use('/api/child-screen', requireOrganization, childScreenRouter);

// Family slug lookup (used during signup to check availability)
// Onboarding (crear niño/a, PIN, estado): parent-only, antes del /:slug público.
app.use('/api/family', onboardingGate, familyOnboardingRouter);
app.use('/api/family', familyRouter);

// ============================================
// ROUTES
// ============================================
// ============================================
// ROUTES
// ============================================

// Apply strict rate limiting to write operations. Router-level mount only —
// las rutas puntuales (rewards/:id/redeem, roulette/spin, roulette/complete,
// punishments/:id/apply) aplican strictLimiter en su propia definición.
app.use('/api/progress', strictLimiter);

// These are child-scoped resources (tasks/rewards/progress/stats/timeline/
// punishments/roulette) — require a resolved childId (legacy JWT or
// the better-auth session's organization), no default-child fallback.
// Writes are parent-only (parentWritesOnly) except what the kid UI does itself:
// reordering the task grid and redeeming/undoing a reward.
app.use('/api/embed', embedRouter);
app.use('/api/tasks', requireChild, parentWritesOnly({
  allow: [{ method: 'PATCH', path: /^\/reorder\/?$/ }],
}), tasksRouter);
app.use('/api/rewards', requireChild, parentWritesOnly({
  allow: [
    { method: 'POST', path: /^\/[^/]+\/redeem\/?$/ },
    { method: 'POST', path: /^\/redemptions\/[^/]+\/undo\/?$/ },
  ],
}), rewardsRouter);
app.use('/api/routine', requireChild, routineRouter);
app.use('/api/calendar', requireChild, parentWritesOnly(), calendarRouter);
app.use('/api/categories', parentWritesOnly(), categoriesRouter);
app.use('/api/progress', requireChild, progressRouter);
// Resumen semanal (solo padre/madre): ANTES de /api/stats para que statsRouter no lo intercepte.
app.use('/api/stats/weekly-summary', requireChild, requireParentOrg, weeklySummaryRouter);
app.use('/api/stats', requireChild, statsRouter);
app.use('/api/timeline', requireChild, timelineRouter);
app.use('/api/monitoring', monitoringRouter);
// Config del hogar. requireChild (no requireParentOrg) a nivel de mount porque
// GET /api/settings/task-deadline lo lee TaskProvider en cada carga, también
// en la vista de la niña — un 401 ahí la desloguea. Cada ruta de escritura y la
// de pricing añade requireParentOrg por su cuenta.
app.use('/api/settings/sensory', requireChild, sensoryRouter);
app.use('/api/settings', requireChild, settingsRouter);
// These are household-shared resources scoped by organizationId (not
// child_id) — require a resolved organization (legacy JWT or better-auth
// session), no default-organization fallback.
app.use('/api/supermercado/invoices', requireOrganization, supermercadoInvoicesRouter);
app.use('/api/supermercado/stages', requireOrganization, stagesRouter);
app.use('/api/supermercado/variants', requireOrganization, supermercadoVariantsRouter);
app.use('/api/supermercado', requireOrganization, supermercadoRouter);
// browser-sessions is reached anonymously by every device on page load
// (fire-and-forget fingerprint reporting for HA network detection, before
// any login exists) — its own router gates only the admin-facing GET/PATCH.
app.use('/api/browser-sessions', browserSessionsRouter);
app.use('/api/roulette', requireChild, rouletteRouter);
app.use('/api/punishments', requireChild, parentWritesOnly(), punishmentsRouter);
app.use('/api/incidentes', requireChild, incidentesRouter);
// Exportar/importar configuración (solo padre/madre).
app.use('/api/templates', requireChild, requireParentOrg, templatesRouter);

// ============================================
// HEALTH CHECK & ERROR HANDLING
// ============================================

// Health check (no auth required). Es el que usa el health check del CI
// (.github/workflows/deploy.yml, por SSH contra localhost:3001/health).
app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    environment: NODE_ENV
  });
});

// Error handling middleware
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => { // eslint-disable-line @typescript-eslint/no-unused-vars
  logger.error('Unhandled error:', err.message);
  
  // Don't expose internal errors in production
  if (NODE_ENV === 'production') {
    res.status(500).json({ error: 'Internal server error' });
  } else {
    res.status(500).json({ 
      error: 'Internal server error',
      message: err.message,
      stack: err.stack
    });
  }
});

// 404 handler
app.use((req: express.Request, res: express.Response) => {
  res.status(404).json({ error: 'Route not found' });
});

app.listen(PORT, () => {
  logger.info(`🚀 Server running on http://localhost:${PORT}`);
  logger.info(`📊 Health check: http://localhost:${PORT}/health`);
  logger.info(`🔒 Security enabled: ${NODE_ENV} mode`);
  logger.info(`🌐 CORS origins: ${allowedOrigins.join(', ')}`);

  // Start background reminder scheduler (only if enabled via env)
  if (process.env.SUPERMERCADO_CRON_ENABLED !== 'false') {
    startSupermercadoScheduler();
  } else {
    logger.warn('[Scheduler] Supermercado cron DISABLED (SUPERMERCADO_CRON_ENABLED=false).');
  }

  // Start daily roulette reset/prune job
  startDailyRouletteReset();

  // Start dynamic pricing daily adjustment job
  startDynamicPricingScheduler().catch(err =>
    logger.error('[DynamicPricing] Failed to start scheduler:', err)
  );
});
