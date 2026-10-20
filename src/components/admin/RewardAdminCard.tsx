import { CalendarDays, Ban, Clock, Lock, Pencil, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { IconDisplay } from '../IconDisplay';
import { getRewardColors } from '../rewardColors';
import { summarizeWindow } from './summarizeWindow';
import type { Reward } from '../../models/interfaces';

interface RewardAdminCardProps {
  reward: Reward;
  onEdit: () => void;
  onDelete: () => void;
}

interface Chip {
  key: string;
  icon: ReactNode;
  text: string;
  label: string;
}

function buildChips(reward: Reward): Chip[] {
  const chips: Chip[] = [];
  if (reward.dailyRedeemLimit != null) {
    chips.push({ key: 'daily', icon: <Lock size={12} aria-hidden="true" />, text: `${reward.dailyRedeemLimit}×/día`, label: 'Límite diario' });
  }
  if (reward.weeklyRedeemLimit != null) {
    chips.push({ key: 'weekly', icon: <CalendarDays size={12} aria-hidden="true" />, text: `${reward.weeklyRedeemLimit}×/sem`, label: 'Límite semanal' });
  }
  if (reward.globalRedeemLimit != null) {
    chips.push({ key: 'global', icon: <Ban size={12} aria-hidden="true" />, text: `${reward.globalRedeemLimit}×total`, label: 'Límite global' });
  }
  reward.unlockWindows?.forEach((w, i) => {
    chips.push({ key: `win-${i}`, icon: <Clock size={12} aria-hidden="true" />, text: summarizeWindow(w), label: 'Ventana de desbloqueo' });
  });
  return chips;
}

/** Tarjeta compacta de premio para el panel de papá, con la misma paleta que la tienda del niño. */
export function RewardAdminCard({ reward, onEdit, onDelete }: RewardAdminCardProps) {
  const colors = getRewardColors(reward.rewardTypeId);
  const chips = buildChips(reward);

  return (
    <div
      className={`relative rounded-2xl border-2 bg-gradient-to-br ${colors.bg} ${colors.border} shadow-sm
        transition-transform duration-150 ease-out motion-reduce:transition-none
        active:scale-[0.97] [@media(hover:hover)]:hover:-translate-y-0.5`}
    >
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Editar recompensa ${reward.name}`}
        className="flex w-full min-h-[8.5rem] flex-col items-center gap-1.5 rounded-2xl p-3 pt-4 text-center
          focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/70"
      >
        <IconDisplay icon={reward.emoji} category={reward.rewardTypeId} size={36} entityType="reward" />
        <span className="line-clamp-2 text-xs font-black uppercase leading-tight text-white drop-shadow-md sm:text-sm">
          {reward.name}
        </span>
        <span className="mt-auto flex items-center gap-1 rounded-xl border-2 border-yellow-600 bg-yellow-400/90 px-2 py-0.5 text-sm font-black tabular-nums text-yellow-900">
          <span aria-hidden="true">🪙</span>
          {reward.cost}
        </span>
        {chips.length > 0 && (
          <span className="flex w-full flex-wrap justify-center gap-1">
            {chips.map(chip => (
              <span
                key={chip.key}
                title={chip.label}
                className="inline-flex max-w-full items-center gap-1 rounded-full bg-black/25 px-2 py-0.5 text-xs font-semibold text-white"
              >
                {chip.icon}
                <span className="sr-only">{chip.label}: </span>
                <span className="truncate">{chip.text}</span>
              </span>
            ))}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={onDelete}
        aria-label={`Eliminar recompensa ${reward.name}`}
        title="Eliminar"
        className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center rounded-full bg-black/25 text-white
          transition-colors duration-150 hover:bg-red-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/70"
      >
        <Trash2 size={16} aria-hidden="true" />
      </button>
      <Pencil size={14} aria-hidden="true" className="pointer-events-none absolute left-2.5 top-2.5 text-white/80" />
    </div>
  );
}
