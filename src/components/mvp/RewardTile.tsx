import type { FC } from 'react';
import { motion } from 'framer-motion';
import { IconDisplay } from '../IconDisplay';
import { CoinToken } from '../CoinToken';
import type { Reward } from '../../models/interfaces';
import { rewardAvailability } from '../../utils/rewardAvailability';

const ENTER_EASE = [0.23, 1, 0.32, 1] as const;

interface RewardTileProps {
  reward: Reward;
  /** Saldo actual, para pintarla como disponible (azul con ✨) o no (gris con 🔒). */
  coins: number;
  /** Emoji de la categoría del premio (esquina superior izquierda). */
  categoryEmoji?: string;
  /** Sin esta función la ficha no es tocable. */
  onSelect?: () => void;
  className?: string;
}

/**
 * Ficha de un premio, la misma del carrusel del frontend: azul con ✨ si el saldo alcanza y gris con 🔒 si no,
 * con ícono, nombre y precio. Es el único lugar donde se define su aspecto: la usan la tienda del timeline y la
 * tarjeta de tienda de la ruta. Llena el alto y el ancho que le dé quien la contiene; los avisos van dentro de la
 * ficha (no sobresalen) para que ningún borde o contenedor los recorte.
 */
export const RewardTile: FC<RewardTileProps> = ({ reward, coins, categoryEmoji, onSelect, className = '' }) => {
  const { affordable, blocked, missing } = rewardAvailability(reward, coins);
  const label = affordable
    ? `${reward.name}, ${reward.cost} monedas`
    : `${reward.name}, ${reward.cost} monedas. ${blocked ?? `Te faltan ${missing} monedas`}`;

  return (
    <motion.button
      type="button"
      disabled={!onSelect}
      whileTap={onSelect ? { scale: 0.96 } : undefined}
      transition={{ duration: 0.15, ease: ENTER_EASE }}
      onClick={onSelect}
      title={blocked ?? (missing > 0 ? `Te faltan ${missing} monedas` : undefined)}
      aria-label={label}
      className={`relative flex h-full w-full flex-col items-center justify-between gap-0.5 rounded-2xl border-2 px-1.5 pb-1.5 pt-4 text-center transition-all ${
        affordable
          ? 'border-blue-700 bg-gradient-to-br from-blue-400 to-blue-600 shadow-[0_0_12px_3px_rgba(59,130,246,0.5)]'
          : 'border-gray-500 bg-gradient-to-br from-gray-300 to-gray-400 opacity-80'
      } ${onSelect ? 'cursor-pointer' : 'cursor-default'} ${className}`}
    >
      {categoryEmoji && <span aria-hidden="true" className="absolute left-1.5 top-1 text-sm leading-none">{categoryEmoji}</span>}
      <span aria-hidden="true" className="absolute right-1.5 top-1 text-base leading-none">{affordable ? '✨' : '🔒'}</span>
      <span className="flex flex-1 items-center justify-center">
        <IconDisplay icon={reward.emoji} size={30} entityType="reward" />
      </span>
      <span className={`line-clamp-2 text-[11px] font-bold leading-tight ${affordable ? 'text-white' : 'text-gray-700'}`}>{reward.name}</span>
      <span className="flex items-center justify-center gap-1 rounded-xl border-2 border-yellow-600 bg-yellow-400/90 px-1.5 py-px text-xs font-black tabular-nums text-yellow-900">
        <CoinToken size={14} />
        {reward.cost}
      </span>
    </motion.button>
  );
};

export default RewardTile;
