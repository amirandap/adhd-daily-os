/**
 * API Service
 * Punto de entrada público: re-exporta los módulos por dominio de `./api/`
 * para que los imports existentes (`core/services/api.service`) sigan válidos.
 */
import { TaskRepository } from './api/tasks.repository';
import { RewardRepository, RewardCategoryRepository, IncentiveCategoryRepository } from './api/rewards.repository';
import {
  CategoryRepository,
  StatsRepository,
  TimelineRepository,
  HealthRepository,
  ProgressRepository
} from './api/catalog.repository';
import { PunishmentRepository, RouletteRepository } from './api/game.repository';
import { AuthRepository } from './api/auth.repository';

export { AUTH_EXPIRED_EVENT, ApiError, ApiClient } from './api/client';
export { TaskRepository, ApiRepository } from './api/tasks.repository';
export type { PrerequisiteConfigRow } from './api/rewards.repository';
export { RewardRepository, RewardCategoryRepository, IncentiveCategoryRepository } from './api/rewards.repository';
export {
  CategoryRepository,
  StatsRepository,
  TimelineRepository,
  HealthRepository,
  ProgressRepository
} from './api/catalog.repository';
export { PunishmentRepository, RouletteRepository } from './api/game.repository';
export type { ManagedChild, ChildSession, ProfileChild, ProfileParent, ProfilesResponse } from './api/auth.repository';
export { AuthRepository, AuthManageRepository, ProfileRepository, IncidentRepository } from './api/auth.repository';

// Exportación unificada de todos los repositorios
export const ApiService = {
  Tasks: TaskRepository,
  // ExtraTasks: ExtraTaskRepository, // DEPRECATED: Ya no existe (2025-01-13)
  Rewards: RewardRepository,
  RewardCategories: RewardCategoryRepository,
  IncentiveCategories: IncentiveCategoryRepository,
  Categories: CategoryRepository,
  Stats: StatsRepository,
  Timeline: TimelineRepository,
  Progress: ProgressRepository,
  Health: HealthRepository,
  Roulette: RouletteRepository,
  Punishments: PunishmentRepository,
  Auth: AuthRepository,
};
