/**
 * Query Hooks Index
 * Re-exporta todos los hooks de queries para fácil importación
 */

// Tasks
export { useTasks, useTask, useTaskFromCache } from './useTasks';
export { useTaskDeadlineEnforcement, useSetTaskDeadlineEnforcement } from './useTaskDeadlineEnforcement';

// Progress
export { 
  useProgress, 
  useTodayProgress, 
  useIsTaskCompleted, 
  useProgressByDate 
} from './useProgress';

// Rewards
export { 
  useRewards, 
  useReward, 
  useRewardCategories,
  useRewardFromCache, 
  useRewardsByCategory 
} from './useRewards';

// User Stats
export { 
  useUserStats, 
  useAvailableCoins, 
  useHasEnoughCoins 
} from './useUserStats';

// Timeline
export { 
  useTimeline, 
  useTimelineByDate, 
  useTodayTimeline 
} from './useTimeline';

// Categories
export { useCategories, useTaskCategories } from './useCategories';

// Calendar
export { 
  useCalendarEvents, 
  useTodayCalendarEvents, 
  useCalendarEventsByDate,
  useIsCalendarConfigured 
} from './useCalendar';

// Daily Roulette
export {
  useRouletteToday,
  useSpinRoulette,
  useCompleteRouletteTask,
} from './useRoulette';
