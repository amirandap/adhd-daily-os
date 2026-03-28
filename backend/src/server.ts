import 'dotenv/config';
import express from 'express';
import { startSupermercadoScheduler } from './services/scheduler.js';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';

// Import security middleware
import { apiKeyAuth } from './middleware/auth.js';
// @ts-expect-error - no bundled types
import hpp from 'hpp';

// Import database routes
import tasksRouter from './routes/tasks.js';
import rewardsRouter from './routes/rewards.js';
import progressRouter from './routes/progress.js';
import statsRouter from './routes/stats.js';
import timelineRouter from './routes/timeline.js';
import categoriesRouter from './routes/categories.js';
import rewardCategoriesRouter from './routes/reward-categories.js';
import taskCategoriesRouter from './routes/task-categories.js';
import papaRouter from './routes/papa.js';
import monitoringRouter from './routes/monitoring.js';
import supermercadoRouter from './routes/supermercado.js';
import supermercadoInvoicesRouter from './routes/supermercado-invoices.js';
import recetasRouter from './routes/recetas.js';
import stagesRouter from './routes/stages.js';
import browserSessionsRouter from './routes/browser-sessions.js';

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
  'http://localhost:4011',
  'http://192.0.2.126:4010',
  'http://192.0.2.126:4011'
];

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, Postman, etc.)
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      console.warn('⚠️ CORS blocked origin:', origin);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key']
}));

// 3. Rate Limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: NODE_ENV === 'production' ? 100 : 1000, // Limit each IP to 100 requests per windowMs in production
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false
});

app.use(limiter);

// 4. Stricter rate limit for sensitive endpoints
const strictLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: NODE_ENV === 'production' ? 20 : 200,
  message: 'Too many requests to this endpoint, please try again later.'
});

// 5. Body parser and cookie parser
app.use(express.json({ limit: '1mb' })); // Limit payload size
app.use(cookieParser());

// 5b. HTTP Parameter Pollution protection
// Note: XSS sanitization is handled by input validation using DOMPurify and express-validator
app.use(hpp());

// 6. HTTPS redirect in production
if (NODE_ENV === 'production') {
  app.use((req, res, next) => {
    if (req.header('x-forwarded-proto') !== 'https') {
      res.redirect(`https://${req.header('host')}${req.url}`);
    } else {
      next();
    }
  });
}

// 7. API Key Authentication (all routes except health check)
app.use(apiKeyAuth);

// ============================================
// ROUTES
// ============================================
// ============================================
// ROUTES
// ============================================

// Apply strict rate limiting to write operations
app.use('/api/progress', strictLimiter);
app.use('/api/rewards/:id/redeem', strictLimiter);
app.use('/api/papa', strictLimiter);

app.use('/api/tasks', tasksRouter);
app.use('/api/task-categories', taskCategoriesRouter);
app.use('/api/rewards', rewardsRouter);
app.use('/api/reward-categories', rewardCategoriesRouter);
app.use('/api/categories', categoriesRouter);
app.use('/api/progress', progressRouter);
app.use('/api/stats', statsRouter);
app.use('/api/timeline', timelineRouter);
app.use('/api/papa', papaRouter);
app.use('/api/monitoring', monitoringRouter);
app.use('/api/supermercado/invoices', supermercadoInvoicesRouter);
app.use('/api/supermercado', supermercadoRouter);
app.use('/api/supermercado/stages', stagesRouter);
app.use('/api/recetas', recetasRouter);
app.use('/api/browser-sessions', browserSessionsRouter);

// ============================================
// HEALTH CHECK & ERROR HANDLING
// ============================================

// Health check - both with and without /api prefix (no auth required)
app.get('/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    environment: NODE_ENV
  });
});

app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    environment: NODE_ENV
  });
});

// Error handling middleware
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => { // eslint-disable-line @typescript-eslint/no-unused-vars
  console.error('Unhandled error:', err.message);
  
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
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📊 Health check: http://localhost:${PORT}/health`);
  console.log(`🔒 Security enabled: ${NODE_ENV} mode`);
  console.log(`🌐 CORS origins: ${allowedOrigins.join(', ')}`);

  // Start background reminder scheduler
  startSupermercadoScheduler();
});