import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  type ActivityLog as ActivityLog
} from '../services/database.js';
import { mapFields } from '../utils/mappers.js';

const router = Router();

// GET /api/timeline - Get timeline events from Activity_Log
router.get('/', async (req: Request, res: Response) => {
  try {
    const { date } = req.query;

    let filterFormula: string | undefined;
    if (date && typeof date === 'string') {
      // Filter by specific date
      filterFormula = `IS_SAME({timestamp}, '${date}', 'day')`;
    }

    // Fetch all activities from Activity_Log
    const activities = await getAllRecords<ActivityLog>(
      TABLES.ACTIVITY_LOG,
      {
        filterByFormula: filterFormula,
        sort: [{ field: 'timestamp', direction: 'desc' }]
      }
    );

    // Map activities to timeline format matching frontend TimelineEvent interface
    const getHour = (timestamp: string): string => {
      const d = new Date(timestamp);
      return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
    };

    const mapType = (
      type: string,
      action: string
    ): 'task_complete' | 'task_uncomplete' | 'reward_redemption' => {
      if (type === 'reward') return 'reward_redemption';
      if (action === 'uncomplete') return 'task_uncomplete';
      return 'task_complete';
    };

    const timeline = activities.map(r => {
      const activity = mapFields<any>(r);
      const action = activity.action || 'complete';
      const isReward = activity.type === 'reward';

      return {
        id: activity.activityId || activity.id,
        type: mapType(activity.type, action),
        timestamp: activity.timestamp,
        hour: getHour(activity.timestamp),
        emoji: isReward ? '🎁' : (action === 'uncomplete' ? '↩️' : '✅'),
        title: activity.taskName || activity.rewardName || 'Actividad',
        subtitle: isReward ? 'Premio canjeado' : undefined,
        coinsChange: activity.coinsChange,
        difficultyFeedback: activity.difficultyFeedback ?? undefined,
      };
    });

    res.json(timeline);
  } catch (error) {
    console.error('Error fetching timeline from database:', error);
    res.status(500).json({ error: 'Failed to fetch timeline' });
  }
});

export default router;
