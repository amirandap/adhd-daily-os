import express from 'express';
import cors from 'cors';
import { initDatabase } from './database/database.js';

// Import routes
import tasksRouter from './routes/tasks.js';
import extraTasksRouter from './routes/extra-tasks.js';
import taskCategoriesRouter from './routes/task-categories.js';
import rewardsRouter from './routes/rewards.js';
import rewardCategoriesRouter from './routes/reward-categories.js';
import progressRouter from './routes/progress.js';
import statsRouter from './routes/stats.js';
import timelineRouter from './routes/timeline.js';
import papaRouter from './routes/papa.js';

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Initialize database
initDatabase();

// Routes
app.use('/api/tasks', tasksRouter);
app.use('/api/extra-tasks', extraTasksRouter);
app.use('/api/task-categories', taskCategoriesRouter);
app.use('/api/rewards', rewardsRouter);
app.use('/api/reward-categories', rewardCategoriesRouter);
app.use('/api/progress', progressRouter);
app.use('/api/stats', statsRouter);
app.use('/api/timeline', timelineRouter);
app.use('/api/papa', papaRouter);

// Legacy routes (without /api prefix) for backward compatibility
app.use('/tasks', tasksRouter);
app.use('/extra-tasks', extraTasksRouter);
app.use('/task-categories', taskCategoriesRouter);
app.use('/rewards', rewardsRouter);
app.use('/reward-categories', rewardCategoriesRouter);
app.use('/progress', progressRouter);
app.use('/stats', statsRouter);
app.use('/timeline', timelineRouter);
app.use('/papa', papaRouter);

// Health check - both with and without /api prefix
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Error handling middleware
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => { // eslint-disable-line @typescript-eslint/no-unused-vars
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// 404 handler
app.use((req: express.Request, res: express.Response) => {
  res.status(404).json({ error: 'Route not found' });
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📊 Health check: http://localhost:${PORT}/health`);
});