/**
 * Query Hooks Index
 * Re-exporta todos los hooks de queries para fácil importación
 */

// Tasks
export { useTasks } from './useTasks';
export { useTaskDeadlineEnforcement, useSetTaskDeadlineEnforcement } from './useTaskDeadlineEnforcement';
export { useTaskConsistency } from './useConsistency';
export { useTimelineRescroll, useSetTimelineRescroll } from './useTimelineRescroll';

// Progress
export { useTodayProgress } from './useProgress';

// Rewards
export {
  useRewards,
  useRewardCategories,
  useIncentiveCategories,
} from './useRewards';

// User Stats
export { useUserStats } from './useUserStats';

// Timeline
export { useTimelineByDate } from './useTimeline';

// Categories
export { useTaskCategories } from './useCategories';

// Calendar
export { useCalendarEvents } from './useCalendar';

// Daily Roulette
export {
  useRouletteToday,
  useSpinRoulette,
  useCompleteRouletteTask,
} from './useRoulette';
