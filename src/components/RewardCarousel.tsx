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
import { EmblaCarousel } from './EmblaCarousel';
import { RewardTile } from './mvp/RewardTile';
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
      {sorted.map(reward => (
        <RewardTile
          key={reward.id}
          reward={reward}
          balance={balance}
          size={size}
          iconSize={size === 'full' ? fullIconSize : undefined}
          onSelect={() => onRewardClick(reward)}
          showIcon={showIcon}
          showText={showText}
          showPrice={showPrice}
        />
      ))}
    </EmblaCarousel>
  );
}
