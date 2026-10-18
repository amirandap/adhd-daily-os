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
import { motion } from 'framer-motion';
import { EmblaCarousel } from './EmblaCarousel';
import { IconDisplay } from './IconDisplay';
import type { Reward } from '../models/interfaces';

/* ── category color palette ─────────────────────────────────────────────── */
const categoryColors: Record<string, { bg: string; border: string; glow: string }> = {
  Actividad:    { bg: 'from-blue-400 to-blue-600',   border: 'border-blue-700',   glow: 'shadow-[0_0_12px_3px_rgba(59,130,246,0.5)]'   },
  Juego:        { bg: 'from-green-400 to-green-600',  border: 'border-green-700',  glow: 'shadow-[0_0_12px_3px_rgba(34,197,94,0.5)]'    },
  Privilegio:   { bg: 'from-purple-400 to-purple-600',border: 'border-purple-700', glow: 'shadow-[0_0_12px_3px_rgba(168,85,247,0.5)]'   },
  Experiencia:  { bg: 'from-orange-400 to-orange-600',border: 'border-orange-700', glow: 'shadow-[0_0_12px_3px_rgba(251,146,60,0.5)]'   },
  'Gran premio':{ bg: 'from-red-400 to-red-600',     border: 'border-red-700',    glow: 'shadow-[0_0_12px_3px_rgba(239,68,68,0.5)]'    },
};

function getColors(rewardTypeId?: string | null) {
  return categoryColors[rewardTypeId ?? ''] ?? categoryColors['Actividad'];
}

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
    ? { w: 'flex-shrink-0', h: 'h-auto', iconSize: 72, rounded: 'rounded-3xl', padding: 'p-3 sm:p-4', text: 'text-base sm:text-lg', priceIcon: 'text-2xl', priceText: 'text-2xl' }
    : { w: 'flex-shrink-0 w-16 sm:w-[4.5rem]', h: 'h-20 sm:h-[5.5rem]', iconSize: 24, rounded: 'rounded-2xl', padding: 'p-1.5 sm:p-2', text: 'text-[10px] sm:text-xs', priceIcon: 'text-xs', priceText: 'text-xs sm:text-sm' };

  const slideWidth = size === 'full'
    ? 'clamp(140px, 18vw, 220px)'
    : undefined;

  const gap = size === 'full' ? 'gap-4 sm:gap-6' : 'gap-2 sm:gap-3';

  return (
    <EmblaCarousel
      rows={rows}
      arrowSize={size === 'full' ? 'lg' : 'sm'}
      arrowStyle="overlay"
      gap={gap}
      slideWidth={slideWidth}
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
              <div className="flex-1 flex items-center justify-center">
                <div className={size === 'full' ? 'text-6xl sm:text-7xl mb-2' : 'text-xl sm:text-2xl'}>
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
                className="w-full mt-1 rounded-xl bg-amber-100 text-amber-900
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
