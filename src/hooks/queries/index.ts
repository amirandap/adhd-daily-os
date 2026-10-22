/**
 * Query Hooks Index
 * Re-exporta todos los hooks de queries para fácil importación
 */

// Tasks
export { useTasks, useTaskFromCache } from './useTasks';
export { useTaskDeadlineEnforcement, useSetTaskDeadlineEnforcement } from './useTaskDeadlineEnforcement';
export { useTaskConsistency, useConsistencyDays } from './useConsistency';
export { useTimelineRescroll, useSetTimelineRescroll } from './useTimelineRescroll';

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
  useRewardCategories,
  useIncentiveCategories,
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
  useTimelineByDate,
  useTodayTimeline
} from './useTimeline';

// Categories
export { useTaskCategories } from './useCategories';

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
