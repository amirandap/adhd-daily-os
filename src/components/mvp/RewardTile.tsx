import type { FC } from 'react';
import { motion } from 'framer-motion';
import { IconDisplay } from '../IconDisplay';
import { CoinToken } from '../CoinToken';
import { getRewardColors } from '../rewardColors';
import { rewardAvailability } from '../../utils/rewardAvailability';
import type { Reward } from '../../models/interfaces';

/**
 * Tamaños de la ficha. Es el ÚNICO lugar donde se define su aspecto: la usan el carrusel del frontend
 * (RewardCarousel: cabecera `compact` y tienda `full`, o sea /tienda/premios) y la tienda del timeline
 * (`grid`, /timeline/tienda). Cambiar esta ficha cambia todas.
 *
 *  · compact – cabecera del frontend: ícono y precio, ficha chica.
 *  · full    – tienda del frontend: ficha grande con avisos «Te faltan» y «Antes: …».
 *  · grid    – tienda del timeline: ficha de alto fijo que llena su celda, con los avisos dentro (nada sobresale).
 */
export type RewardTileSize = 'compact' | 'full' | 'grid';

const SIZES: Record<RewardTileSize, {
  box: string; iconSize: number; iconBox: string; text: string; priceIcon: number; priceText: string; lockText: string; sparkText: string; badges: string;
}> = {
  compact: { box: 'flex-shrink-0 w-16 sm:w-[4.5rem] h-20 sm:h-[5.5rem] rounded-2xl p-1.5 sm:p-2', iconSize: 24, iconBox: 'text-xl sm:text-2xl', text: 'text-[10px] sm:text-xs', priceIcon: 14, priceText: 'text-xs sm:text-sm', lockText: 'text-sm sm:text-lg', sparkText: 'text-sm sm:text-lg', badges: '-top-1 -right-1' },
  full: { box: 'min-w-0 h-full min-h-0 overflow-hidden rounded-2xl sm:rounded-3xl p-2 sm:p-3 lg:p-4', iconSize: 72, iconBox: 'text-6xl sm:text-7xl mb-1 sm:mb-2', text: 'text-sm sm:text-base lg:text-lg', priceIcon: 28, priceText: 'text-xl sm:text-2xl', lockText: 'text-4xl', sparkText: 'text-3xl', badges: '-top-1 -right-1' },
  grid: { box: 'h-full w-full rounded-2xl px-1.5 pb-1.5 pt-4', iconSize: 30, iconBox: '', text: 'text-[11px]', priceIcon: 14, priceText: 'text-xs', lockText: 'text-base', sparkText: 'text-base', badges: 'top-1 right-1.5' },
};

/** Lo mínimo que la ficha necesita de un premio; las tareas de incentivo se adaptan a esta forma (`cost` = monedas que gana). */
export type TileItem = Pick<Reward, 'id' | 'name' | 'emoji' | 'cost' | 'rewardTypeId' | 'prerequisiteStatus'>;

/**
 * Tono de la ficha: `shop` son premios (colores por tipo, el valor es el precio) e `incentive` son tareas de
 * incentivo (ámbar, el valor es lo que ganas: «+5»). Misma ficha, otros colores y otros valores.
 */
export type RewardTileTone = 'shop' | 'incentive';
export type RewardTileState = 'available' | 'locked' | 'done';

const INCENTIVE_COLORS: Record<RewardTileState, { bg: string; border: string; glow: string }> = {
  available: { bg: 'from-amber-400 to-orange-500', border: 'border-orange-700', glow: 'shadow-[0_0_12px_3px_rgba(251,146,60,0.55)]' },
  locked: { bg: 'from-amber-400 to-orange-500', border: 'border-orange-700', glow: '' },
  done: { bg: 'from-emerald-400 to-emerald-600', border: 'border-emerald-700', glow: 'shadow-[0_0_12px_3px_rgba(34,197,94,0.45)]' },
};

interface RewardTileProps {
  reward: TileItem;
  /** Saldo actual: decide si la ficha está disponible (con ✨) o no (con 🔒). */
  balance?: number;
  tone?: RewardTileTone;
  /** Fuerza el estado (las tareas de incentivo no dependen del saldo); si falta se calcula con el saldo. */
  state?: RewardTileState;
  size?: RewardTileSize;
  /** Reemplaza el tamaño del ícono del tamaño elegido (la tienda grande lo escala con el alto de pantalla). */
  iconSize?: number;
  onSelect?: () => void;
  showIcon?: boolean;
  showText?: boolean;
  showPrice?: boolean;
  /** Emoji de la categoría del premio (esquina superior izquierda, solo `grid`). */
  categoryEmoji?: string;
  className?: string;
}

export const RewardTile: FC<RewardTileProps> = ({
  reward, balance = 0, tone = 'shop', state, size = 'compact', iconSize, onSelect, showIcon = true, showText = true, showPrice = true, categoryEmoji, className = '',
}) => {
  const token = SIZES[size];
  const availability = rewardAvailability(reward as Reward, balance);
  const { blocked, missing, missingNames } = availability;
  const incentive = tone === 'incentive';
  const tileState: RewardTileState = state ?? (availability.affordable ? 'available' : 'locked');
  const affordable = tileState !== 'locked';
  const isFree = !incentive && availability.isFree;
  const needsTasks = !incentive && blocked !== null;
  const colors = incentive ? INCENTIVE_COLORS[tileState] : getRewardColors(reward.rewardTypeId);

  return (
    <motion.button
      type="button"
      disabled={!onSelect}
      onClick={onSelect}
      whileHover={onSelect && size !== 'grid' ? { scale: size === 'full' ? 1.05 : 1.12, y: -3 } : undefined}
      whileTap={onSelect ? { scale: 0.95 } : undefined}
      className={[
        'relative flex flex-col items-center justify-between',
        token.box,
        `bg-gradient-to-br ${colors.bg}`,
        `border-2 ${colors.border}`,
        'transition-all duration-300',
        onSelect ? 'cursor-pointer' : 'cursor-default',
        affordable ? colors.glow : 'opacity-60 shadow-md',
        className,
      ].join(' ')}
      aria-label={incentive
        ? `${reward.name}, ${tileState === 'done' ? 'hecha' : `gana ${reward.cost} fichas${tileState === 'locked' ? ', todavía no disponible' : ''}`}`
        : `${reward.name}, ${isFree ? 'gratis' : `${reward.cost} fichas`}${missing > 0 ? `, faltan ${missing}` : ''}${needsTasks ? `, bloqueado: completa ${missingNames}` : ''}`}
      title={needsTasks ? `Completa: ${missingNames}` : undefined}
    >
      {categoryEmoji && size === 'grid' && (
        <span aria-hidden="true" className="absolute left-1.5 top-1 text-sm leading-none">{categoryEmoji}</span>
      )}

      {tileState === 'done' ? (
        <div aria-hidden="true" className={`absolute ${token.badges} ${token.sparkText} z-10 leading-none`}>✅</div>
      ) : affordable ? (
        <motion.div
          aria-hidden="true"
          className={`absolute ${token.badges} ${token.sparkText} z-10 leading-none`}
          animate={{ scale: [1, 1.3, 1], rotate: [0, 20, 0] }}
          transition={{ repeat: Infinity, duration: 1.5 }}
        >
          ✨
        </motion.div>
      ) : (
        <motion.div
          aria-hidden="true"
          className={`absolute ${token.badges} ${token.lockText} z-10 leading-none`}
          animate={{ rotate: [0, -10, 10, -10, 0] }}
          transition={{ repeat: Infinity, duration: 2 }}
        >
          🔒
        </motion.div>
      )}

      {showIcon && (
        <div className={`flex min-h-0 flex-1 items-center justify-center overflow-hidden ${tileState === 'done' ? 'opacity-70' : ''}`}>
          <div className={token.iconBox}>
            <IconDisplay icon={reward.emoji} category={reward.rewardTypeId} size={iconSize ?? token.iconSize} entityType="reward" />
          </div>
        </div>
      )}

      {showText && (
        <div className={`${token.text} mb-0.5 line-clamp-2 max-w-full break-words text-center font-black uppercase leading-tight text-white drop-shadow-md`}>
          {reward.name}
        </div>
      )}

      {showPrice && (
        isFree ? (
          <div className="flex items-center justify-center gap-1 rounded-xl border-2 border-green-600 bg-green-400/90 px-2 py-0.5">
            <span className={token.priceText}>🎁</span>
            <span className={`${token.priceText} font-black uppercase text-green-900`}>GRATIS</span>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-1 rounded-xl border-2 border-yellow-600 bg-yellow-400/90 px-2 py-0.5">
            <CoinToken size={token.priceIcon} />
            <span className={`${token.priceText} font-black tabular-nums text-yellow-900`}>{incentive ? `+${reward.cost}` : reward.cost}</span>
          </div>
        )
      )}

      {/* Avisos de la tienda grande: dentro de la ficha (flotando fuera se montaban sobre la fila de abajo) */}
      {needsTasks && size === 'full' && (
        <div role="status" className="mt-1 w-full rounded-xl bg-white/90 px-2 py-1 text-center text-xs font-bold leading-tight text-purple-950">
          🔒 Antes: {missingNames}
        </div>
      )}
      {size === 'full' && missing > 0 && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="mt-1 flex w-full items-center justify-center gap-1 rounded-xl border-2 border-amber-300 [@media(max-height:500px)]:hidden bg-amber-100 px-2 py-1 text-center text-xs font-bold leading-tight tabular-nums text-amber-900 sm:text-sm"
        >
          Te faltan {missing} <CoinToken size={16} />
        </motion.div>
      )}
    </motion.button>
  );
};

export default RewardTile;
