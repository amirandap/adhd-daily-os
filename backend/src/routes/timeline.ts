import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  type ActivityLog as ActivityLog
} from '../services/database.js';
import { extractUTCDate } from '../utils/dateUtils.js';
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

    // Map activities to timeline format (using mappers)
    const timeline = activities.map(r => {
      const activity = mapFields<any>(r);
      
      const baseEvent = {
        id: activity.activityId || activity.id,
        timestamp: activity.timestamp,
        date: extractUTCDate(activity.timestamp),
        coins: activity.coinsChange,
        difficultyFeedback: activity.difficultyFeedback
      };

      if (activity.type === 'reward') {
        return {
          ...baseEvent,
          type: 'reward' as const,
          rewardId: activity.rewardId,
          rewardName: activity.rewardName,
          cost: Math.abs(activity.coinsChange)
        };
      } else {
        return {
          ...baseEvent,
          type: 'task' as const,
          action: activity.action || 'complete',
          taskId: activity.taskId,
          taskName: activity.taskName
        };
      }
    });

    res.json(timeline);
  } catch (error) {
    console.error('Error fetching timeline from database:', error);
    res.status(500).json({ error: 'Failed to fetch timeline' });
  }
});

export default router;
