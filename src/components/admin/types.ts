import type { UnlockWindow } from '../../models/interfaces';

// Shared edit-form state used by the Tasks and Rewards admin sections.
export interface EditFormState {
  name?: string;
  description?: string;
  skill?: string;
  coins?: number;
  emoji?: string;
  startTime?: string;
  endTime?: string;
  bonusTime?: number;
  type?: string;
  cost?: number;
  categoryId?: string;
  /** Categoría de incentivo de la tarea (null = sin categoría). */
  incentiveSlotId?: string | null;
  dailyRedeemLimit?: number | null;
  weeklyRedeemLimit?: number | null;
  globalRedeemLimit?: number | null;
  unlockWindows?: UnlockWindow[] | null;
}
