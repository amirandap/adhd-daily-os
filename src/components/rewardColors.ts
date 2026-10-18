/** Paleta por tipo de premio, compartida entre la vista del niño y el panel de papá. */
export const rewardCategoryColors: Record<string, { bg: string; border: string; glow: string }> = {
  Actividad:    { bg: 'from-blue-400 to-blue-600',   border: 'border-blue-700',   glow: 'shadow-[0_0_12px_3px_rgba(59,130,246,0.5)]'   },
  Juego:        { bg: 'from-green-400 to-green-600',  border: 'border-green-700',  glow: 'shadow-[0_0_12px_3px_rgba(34,197,94,0.5)]'    },
  Privilegio:   { bg: 'from-purple-400 to-purple-600',border: 'border-purple-700', glow: 'shadow-[0_0_12px_3px_rgba(168,85,247,0.5)]'   },
  Experiencia:  { bg: 'from-orange-400 to-orange-600',border: 'border-orange-700', glow: 'shadow-[0_0_12px_3px_rgba(251,146,60,0.5)]'   },
  'Gran premio':{ bg: 'from-red-400 to-red-600',     border: 'border-red-700',    glow: 'shadow-[0_0_12px_3px_rgba(239,68,68,0.5)]'    },
};

export function getRewardColors(rewardTypeId?: string | null) {
  return rewardCategoryColors[rewardTypeId ?? ''] ?? rewardCategoryColors['Actividad'];
}
