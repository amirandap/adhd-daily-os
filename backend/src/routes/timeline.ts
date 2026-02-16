import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  type ActivityLog as ActivityLog
} from '../services/database.js';
import { extractUTCDate } from '../utils/dateUtils.js';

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

    // Map activities to timeline format
    const timeline = activities.map(r => {
      const baseEvent = {
        id: r.fields.activity_id || r.id,
        timestamp: r.fields.timestamp,
        date: extractUTCDate(r.fields.timestamp),
        coins: r.fields.coins_change,
        difficultyFeedback: r.fields.difficulty_feedback
      };

      if (r.fields.type === 'reward') {
        return {
          ...baseEvent,
          type: 'reward' as const,
          rewardId: r.fields.reward_id,
          rewardName: r.fields.reward_name,
          cost: Math.abs(r.fields.coins_change) // cost is always positive
        };
      } else {
        return {
          ...baseEvent,
          type: 'task' as const,
          action: r.fields.action || 'complete',
          taskId: r.fields.task_id,
          taskName: r.fields.task_name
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
