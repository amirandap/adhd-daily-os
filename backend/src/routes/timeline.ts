import { Router, Request, Response } from 'express';
import {
  TABLES,
  getAllRecords,
  type AirtableTaskActivity,
  type AirtableRewardRedemption
} from '../services/airtable.js';
import { extractUTCDate } from '../utils/dateUtils.js';

const router = Router();

// GET /api/timeline - Get timeline events (tasks + rewards)
router.get('/', async (req: Request, res: Response) => {
  try {
    const { date } = req.query;

    let filterFormula: string | undefined;
    if (date && typeof date === 'string') {
      // Filter by specific date
      filterFormula = `IS_SAME({timestamp}, '${date}', 'day')`;
    }

    // Fetch task activities
    const taskActivities = await getAllRecords<AirtableTaskActivity>(
      TABLES.TASK_ACTIVITIES,
      {
        filterByFormula: filterFormula,
        sort: [{ field: 'timestamp', direction: 'desc' }]
      }
    );

    // Fetch reward redemptions
    const rewardRedemptions = await getAllRecords<AirtableRewardRedemption>(
      TABLES.REWARD_REDEMPTIONS,
      {
        filterByFormula: filterFormula,
        sort: [{ field: 'timestamp', direction: 'desc' }]
      }
    );

    // Combine and sort by timestamp
    const timeline = [
      ...taskActivities.map(r => ({
        id: `task-${r.fields.activity_id}`,
        type: 'task' as const,
        action: r.fields.action,
        taskId: r.fields.task_id,
        taskName: r.fields.task_name,
        coins: r.fields.coins_change,
        difficultyFeedback: r.fields.difficulty_feedback,
        timestamp: r.fields.timestamp,
        date: extractUTCDate(r.fields.timestamp)
      })),
      ...rewardRedemptions.map(r => ({
        id: `reward-${r.fields.redemption_id}`,
        type: 'reward' as const,
        rewardId: r.fields.reward_id,
        rewardName: r.fields.reward_name,
        rewardEmoji: r.fields.reward_emoji,
        cost: r.fields.cost,
        timestamp: r.fields.timestamp,
        date: extractUTCDate(r.fields.timestamp)
      }))
    ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    res.json(timeline);
  } catch (error) {
    console.error('Error fetching timeline from Airtable:', error);
    res.status(500).json({ error: 'Failed to fetch timeline' });
  }
});

export default router;
