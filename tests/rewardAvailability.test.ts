import { describe, expect, it } from 'vitest';
import { rewardAvailability } from '../src/utils/rewardAvailability';
import type { Reward } from '../src/models/interfaces';

const reward = (cost: number, extra: Partial<Reward> = {}): Reward => ({ id: 'r', name: 'Premio', cost, emoji: '🎁', ...extra });

describe('rewardAvailability', () => {
  it('alcanza cuando el saldo cubre el precio', () => {
    expect(rewardAvailability(reward(50), 50)).toMatchObject({ affordable: true, blocked: null, missing: 0, isFree: false });
  });

  it('calcula las monedas que faltan', () => {
    expect(rewardAvailability(reward(300), 243)).toMatchObject({ affordable: false, missing: 57 });
  });

  it('un requisito pendiente bloquea aunque alcance el saldo y nombra la tarea', () => {
    const blocked = reward(10, {
      prerequisiteStatus: {
        rewardId: 'r',
        eligible: false,
        requirements: [],
        missing: [{ taskId: 't', taskName: 'Tarea', daysOfWeek: '1,2,3', appliesToday: true, completedToday: false }],
      } as Reward['prerequisiteStatus'],
    });

    const result = rewardAvailability(blocked, 999);

    expect(result.affordable).toBe(false);
    expect(result.blocked).toContain('Tarea');
  });

  it('un premio gratis alcanza con saldo cero', () => {
    expect(rewardAvailability(reward(0), 0)).toMatchObject({ affordable: true, isFree: true, missing: 0 });
  });
});
