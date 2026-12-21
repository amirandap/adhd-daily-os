import { useMemo } from 'react';
import type { FC } from 'react';
import { motion } from 'framer-motion';
import { useNavigate, useLocation } from 'react-router-dom';
import { IconDisplay } from '../IconDisplay';
import { useRewards } from '../../hooks/queries/useRewards';
import { pickPreviewRewards, SHOP_PREVIEW_COUNT, SHOP_SCROLL_COUNT } from '../../utils/timelineGaps';
import { formatTime12h } from '../../utils/timeHelpers';
import { CoinToken } from '../CoinToken';
import { isEmbedSession } from '../../services/embedSession';
import { timelineRoutes } from '../../services/embedScope';
import { useChildBase } from '../../context/ChildBaseContext';

const ENTER_EASE = [0.23, 1, 0.32, 1] as const;

interface TimelineShopCardProps {
  /** Muestra solo los premios de estas categorías (time_slot). Sin valor: todos. */
  categoryIds?: string[];
  /** Hora de inicio y fin del momento de tienda (HH:MM). */
  from: string;
  to: string;
  /** Tienda de «tiempo libre» sin horario: en vez de horas muestra «Tiempo libre». */
  generic?: boolean;
  /** Lado de la ruta, igual que las tarjetas de tarea. */
  position: 'left' | 'right';
  index: number;
  /** Vista de solo lectura (iframe de HA): los botones no abren la tienda. */
  readOnly?: boolean;
}

/**
 * Momento de tienda en la ruta, con el mismo formato que una actividad: horas en
 * burbuja, círculo con el ícono de tienda y una tarjeta con los premios en un
 * carrusel horizontal. Tocar el círculo o un premio abre la tienda.
 */
export const TimelineShopCard: FC<TimelineShopCardProps> = ({ categoryIds, from, to, generic = false, position, index, readOnly = false }) => {
  const navigate = useNavigate();
  const { search } = useLocation();
  const base = useChildBase();
  const { data: rewards = [], isLoading } = useRewards();
  // Si ningún premio tiene todavía una de esas categorías, se ofrecen todos: una tienda agendada nunca queda vacía.
  const preview = useMemo(() => {
    const filtered = pickPreviewRewards(rewards, categoryIds, SHOP_SCROLL_COUNT);
    return filtered.length > 0 ? filtered : pickPreviewRewards(rewards, undefined, SHOP_SCROLL_COUNT);
  }, [rewards, categoryIds]);

  // La tienda se abre con el mismo formato (y los mismos ?embed y ?height) y, si el bloque lo limita, solo con sus categorías
  const openShop = () => {
    const params = new URLSearchParams(search);
    if (categoryIds?.length) params.set('cat', categoryIds.join(','));
    navigate(`${timelineRoutes(isEmbedSession(), base).shop}?${params.toString()}`);
  };

  if (!isLoading && preview.length === 0) return null;

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 6) * 0.04, duration: 0.3, ease: ENTER_EASE }}
      aria-label="Tienda de premios"
      data-tl-card
      className={`mx-auto flex w-full max-w-[25rem] items-center gap-4 ${position === 'right' ? 'flex-row-reverse' : 'flex-row'}`}
    >
      <div className="tl-col flex w-24 flex-shrink-0 flex-col items-center gap-1.5">
        <span
          aria-label={generic ? 'Tiempo libre' : `Empieza a las ${formatTime12h(from)}`}
          className="tl-time-badge flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-indigo-700 shadow-md ring-1 ring-black/5"
        >
          {generic ? 'Tiempo libre' : formatTime12h(from)}
        </span>
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          transition={{ duration: 0.15, ease: ENTER_EASE }}
          disabled={readOnly}
          onClick={readOnly ? undefined : openShop}
          aria-label="Abrir la tienda de premios"
          className={`tl-circle tl-circle-shop no-select timeline-interactive flex h-20 w-20 flex-shrink-0 ${readOnly ? 'cursor-default' : 'cursor-pointer'} items-center justify-center rounded-full border-4 border-white bg-gradient-to-br from-amber-200 to-amber-100 shadow-xl`}
        >
          <span aria-hidden="true" className="text-4xl leading-none">🏪</span>
        </motion.button>
        {!generic && (
        <span
          aria-label={`Termina a las ${formatTime12h(to)}`}
          className="tl-time-badge flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-indigo-700 shadow-md ring-1 ring-black/5"
        >
          <span aria-hidden="true">🏁</span>{formatTime12h(to)}
        </span>
        )}
      </div>

      <div className="tl-label flex min-h-[8.5rem] min-w-0 flex-1 flex-col justify-center rounded-3xl border-2 border-white bg-white p-2 shadow-md">
        <ul className="flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1" aria-label="Premios (desliza para ver más)">
          {isLoading
            ? Array.from({ length: SHOP_PREVIEW_COUNT }).map((_, i) => (
                <li key={i} className="h-24 w-24 shrink-0 animate-pulse rounded-2xl bg-gray-100" aria-hidden="true" />
              ))
            : preview.map(reward => (
                <li key={reward.id} className="w-24 shrink-0 snap-start">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    transition={{ duration: 0.15, ease: ENTER_EASE }}
                    disabled={readOnly}
                    onClick={readOnly ? undefined : openShop}
                    className={`tl-reward flex h-full min-h-24 w-full ${readOnly ? 'cursor-default' : 'cursor-pointer'} flex-col items-center justify-between gap-1 rounded-2xl border border-purple-100 bg-purple-50 p-1.5 text-center`}
                    aria-label={`${reward.name}, ${reward.cost} monedas`}
                  >
                    <IconDisplay icon={reward.emoji} size={32} entityType="reward" />
                    <span className="tl-title line-clamp-2 text-xs font-bold leading-tight text-gray-800">{reward.name}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-xs font-extrabold tabular-nums text-amber-900">
                      {reward.cost} <CoinToken size={14} />
                    </span>
                  </motion.button>
                </li>
              ))}
        </ul>
      </div>
    </motion.section>
  );
};

export default TimelineShopCard;
