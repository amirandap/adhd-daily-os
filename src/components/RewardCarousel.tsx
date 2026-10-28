/**
 * RewardCarousel — unified reward card carousel
 *
 * Wraps EmblaCarousel and renders a consistent reward card for both:
 *  - The shop modal  (rows=2, size="full",    showText=true)
 *  - The MVP header  (rows=1, size="compact", showText=false)
 *
 * Props:
 *  rewards       – array of rewards to display
 *  balance       – current user coin balance (determines affordability)
 *  onRewardClick – called when a card is tapped
 *  showIcon      – render the emoji/icon            (default: true)
 *  showText      – render the reward name           (default: true)
 *  showPrice     – render the coin price badge      (default: true)
 *  categoryIds   – filter to only these categoryIds (empty = all)
 *  rows          – 1 or 2 carousel rows             (default: 1)
 *  size          – "compact" (header) | "full" (shop) (default: "compact")
 *  className     – extra classes on the wrapper
 *  dataSection   – data-section attribute for debugging
 */
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { EmblaCarousel } from './EmblaCarousel';
import { IconDisplay } from './IconDisplay';
import { getRewardColors as getColors } from './rewardColors';
import type { Reward } from '../models/interfaces';

/* ── props ───────────────────────────────────────────────────────────────── */
export interface RewardCarouselProps {
  rewards: Reward[];
  balance: number;
  onRewardClick: (reward: Reward) => void;
  /** Show emoji / icon on each card   (default: true) */
  showIcon?: boolean;
  /** Show reward name label           (default: true) */
  showText?: boolean;
  /** Show coin price badge            (default: true) */
  showPrice?: boolean;
  /** Filter by timeSlotId / categoryId values — empty means show all */
  categoryIds?: string[];
  /** Carousel rows                    (default: 1) */
  rows?: 1 | 2;
  /** Card size variant                (default: "compact") */
  size?: 'compact' | 'full';
  className?: string;
  dataSection?: string;
}

/** Ícono de la tienda grande: crece con el alto de pantalla (40px en celular horizontal, 72px en tablet). */
const FULL_ICON_MIN = 40;
const FULL_ICON_MAX = 72;
const FULL_ICON_VIEWPORT_RATIO = 0.09;

function useFullIconSize(enabled: boolean): number {
  const [size, setSize] = useState(FULL_ICON_MAX);
  useEffect(() => {
    if (!enabled) return;
    const update = () => setSize(Math.round(
      Math.min(FULL_ICON_MAX, Math.max(FULL_ICON_MIN, window.innerHeight * FULL_ICON_VIEWPORT_RATIO))
    ));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [enabled]);
  return size;
}

/* ── component ───────────────────────────────────────────────────────────── */
export function RewardCarousel({
  rewards,
  balance,
  onRewardClick,
  showIcon  = true,
  showText  = true,
  showPrice = true,
  categoryIds,
  rows     = 1,
  size     = 'compact',
  className = '',
  dataSection,
}: RewardCarouselProps) {
  const fullIconSize = useFullIconSize(size === 'full');

  /* Filter by category if provided */
  const filtered = categoryIds?.length
    ? rewards.filter(r => r.timeSlotId && categoryIds.includes(r.timeSlotId))
    : rewards;

  /* Sort: unlocked first, then locked */
  const sorted = [
    ...filtered.filter(r => balance >= r.cost && r.prerequisiteStatus?.eligible !== false),
    ...filtered.filter(r => balance < r.cost || r.prerequisiteStatus?.eligible === false),
  ];

  /* Card size tokens */
  const card = size === 'full'
    ? { w: 'min-w-0', h: 'h-full min-h-0 overflow-hidden', iconSize: fullIconSize, rounded: 'rounded-2xl sm:rounded-3xl', padding: 'p-2 sm:p-3 lg:p-4', text: 'text-sm sm:text-base lg:text-lg', priceIcon: 'text-xl sm:text-2xl', priceText: 'text-xl sm:text-2xl' }
    : { w: 'flex-shrink-0 w-16 sm:w-[4.5rem]', h: 'h-20 sm:h-[5.5rem]', iconSize: 24, rounded: 'rounded-2xl', padding: 'p-1.5 sm:p-2', text: 'text-[10px] sm:text-xs', priceIcon: 'text-xs', priceText: 'text-xs sm:text-sm' };

  const slideWidth = size === 'full'
    ? 'clamp(128px, 18vw, 220px)'
    : undefined;

  const gap = size === 'full' ? 'gap-3 sm:gap-5 lg:gap-6' : 'gap-2 sm:gap-3';

  return (
    <EmblaCarousel
      rows={rows}
      arrowSize={size === 'full' ? 'lg' : 'sm'}
      arrowStyle="overlay"
      gap={gap}
      slideWidth={slideWidth}
      fillHeight={size === 'full'}
      className={size === 'full' ? `h-full ${className}` : className}
      dataSection={dataSection ?? 'reward-carousel'}
    >
      {sorted.map((reward) => {
        const isFree     = reward.cost === 0;
        const canAfford  = isFree || balance >= reward.cost;
        const needsTasks = reward.prerequisiteStatus?.eligible === false;
        const missingNames = reward.prerequisiteStatus?.missing.map(r => r.taskName).join(', ') ?? '';
        const coinsNeeded = Math.max(0, reward.cost - balance);
        const colors     = getColors(reward.rewardTypeId);

        return (
          <motion.button
            key={reward.id}
            onClick={() => onRewardClick(reward)}
            whileHover={{ scale: size === 'full' ? 1.05 : 1.12, y: -3 }}
            whileTap={{ scale: 0.95 }}
            className={[
              'relative flex flex-col items-center justify-between',
              card.w, card.h, card.rounded, card.padding,
              `bg-gradient-to-br ${colors.bg}`,
              `border-2 ${colors.border}`,
              'transition-all duration-300 cursor-pointer',
              canAfford && !needsTasks ? colors.glow : 'opacity-60 shadow-md',
            ].join(' ')}
            aria-label={
              `${reward.name}, ${isFree ? 'gratis' : `${reward.cost} fichas`}${!canAfford ? `, faltan ${coinsNeeded}` : ''}${needsTasks ? `, bloqueado: completa ${missingNames}` : ''}`
            }
            title={needsTasks ? `Completa: ${missingNames}` : undefined}
          >
            {/* Lock badge */}
            {(!canAfford || needsTasks) && (
              <motion.div
                className={`absolute -top-1 -right-1 ${size === 'full' ? 'text-4xl' : 'text-sm sm:text-lg'} z-10`}
                animate={{ rotate: [0, -10, 10, -10, 0] }}
                transition={{ repeat: Infinity, duration: 2 }}
              >
                🔒
              </motion.div>
            )}

            {/* Sparkle badge */}
            {canAfford && !needsTasks && (
              <motion.div
                className={`absolute -top-1 -right-1 ${size === 'full' ? 'text-3xl' : 'text-sm sm:text-lg'} z-10`}
                animate={{ scale: [1, 1.3, 1], rotate: [0, 20, 0] }}
                transition={{ repeat: Infinity, duration: 1.5 }}
              >
                ✨
              </motion.div>
            )}

            {/* Icon */}
            {showIcon && (
              <div className="flex-1 min-h-0 overflow-hidden flex items-center justify-center">
                <div className={size === 'full' ? 'text-6xl sm:text-7xl mb-1 sm:mb-2' : 'text-xl sm:text-2xl'}>
                  <IconDisplay
                    icon={reward.emoji}
                    category={reward.rewardTypeId}
                    size={card.iconSize}
                    entityType="reward"
                  />
                </div>
              </div>
            )}

            {/* Name */}
            {showText && (
              <div className={`${card.text} font-black text-white drop-shadow-md mb-1 uppercase leading-tight line-clamp-2 text-center`}>
                {reward.name}
              </div>
            )}

            {/* Price */}
            {showPrice && (
              isFree ? (
                <div className="flex items-center justify-center gap-1 bg-green-400/90 rounded-xl px-2 py-0.5 border-2 border-green-600">
                  <span className={card.priceIcon}>🎁</span>
                  <span className={`${card.priceText} font-black text-green-900 uppercase`}>GRATIS</span>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-0.5 bg-yellow-400/90 rounded-xl px-2 py-0.5 border-2 border-yellow-600">
                  <span className={card.priceIcon}>🪙</span>
                  <span className={`${card.priceText} font-black text-yellow-900 tabular-nums`}>{reward.cost}</span>
                </div>
              )
            )}

            {/* Show actionable prerequisites; coins alone never unlock this card. */}
            {needsTasks && size === 'full' && (
              <div role="status" className="w-full mt-1 rounded-xl bg-white/90 text-purple-950 font-bold text-center text-xs px-2 py-1 leading-tight">
                🔒 Antes: {missingNames}
              </div>
            )}

            {/* "Te faltan X" hint — full size only */}
            {/* Dentro de la tarjeta (no absoluto): flotando fuera se montaba sobre la fila de abajo. */}
            {size === 'full' && !canAfford && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="w-full mt-1 rounded-xl bg-amber-100 text-amber-900 [@media(max-height:500px)]:hidden
                           border-2 border-amber-300 px-2 py-1 text-center
                           text-xs sm:text-sm font-bold leading-tight tabular-nums"
              >
                Te faltan {coinsNeeded} 🪙
              </motion.div>
            )}
          </motion.button>
        );
      })}
    </EmblaCarousel>
  );
}
