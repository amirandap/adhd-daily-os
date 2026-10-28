import { useCallback, useEffect, useState, type ReactNode } from 'react';
import useEmblaCarousel from 'embla-carousel-react';
import type { EmblaOptionsType } from 'embla-carousel';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface EmblaCarouselProps {
  children: ReactNode;
  /** Number of rows in the grid (1 or 2) */
  rows?: 1 | 2;
  /** Show chevron navigation arrows (auto-hidden when no overflow) */
  showArrows?: boolean;
  /** Embla options override */
  options?: Partial<EmblaOptionsType>;
  /** Additional className for the viewport container */
  className?: string;
  /** Arrow size variant */
  arrowSize?: 'sm' | 'md' | 'lg';
  /** Arrow style variant */
  arrowStyle?: 'overlay' | 'outside';
  /** Custom gap between slides (Tailwind gap class, e.g. "gap-3") */
  gap?: string;
  /** Custom grid auto-cols (CSS value, e.g. "minmax(140px, 220px)") */
  slideWidth?: string;
  /** Con 2 filas: reparte el alto disponible entre ambas en vez de dejar que cada ficha decida su alto */
  fillHeight?: boolean;
  /** data-section attribute for the wrapper */
  dataSection?: string;
}

export function EmblaCarousel({
  children,
  rows = 1,
  showArrows = true,
  options,
  className = '',
  arrowSize = 'md',
  arrowStyle = 'overlay',
  gap = 'gap-3',
  slideWidth,
  fillHeight = false,
  dataSection,
}: EmblaCarouselProps) {
  const defaultOptions: EmblaOptionsType = {
    align: 'start',
    dragFree: true,
    containScroll: 'trimSnaps',
    ...options,
  };

  const [emblaRef, emblaApi] = useEmblaCarousel(defaultOptions);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setCanScrollPrev(emblaApi.canScrollPrev());
    setCanScrollNext(emblaApi.canScrollNext());
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    onSelect();
    emblaApi.on('select', onSelect);
    emblaApi.on('reInit', onSelect);
    // Also check on scroll for dragFree mode
    emblaApi.on('scroll', onSelect);
    return () => {
      emblaApi.off('select', onSelect);
      emblaApi.off('reInit', onSelect);
      emblaApi.off('scroll', onSelect);
    };
  }, [emblaApi, onSelect]);

  const scrollPrev = useCallback(() => emblaApi?.scrollPrev(), [emblaApi]);
  const scrollNext = useCallback(() => emblaApi?.scrollNext(), [emblaApi]);

  const arrowSizeMap = {
    sm: { icon: 20, btn: 'w-11 h-6' },
    md: { icon: 24, btn: 'w-10 h-10' },
    lg: { icon: 32, btn: 'w-14 h-14' },
  };
  const arrow = arrowSizeMap[arrowSize];

  const gridRowsClass = rows === 2 ? 'grid-rows-2 grid-flow-col' : '';
  const autoColsStyle = slideWidth
    ? { gridAutoColumns: slideWidth }
    : undefined;
  const fillRows = fillHeight && rows === 2;

  return (
    <div data-section={dataSection} className={`relative ${className}`}>
      {/* Viewport */}
      <div
        ref={emblaRef}
        className={`overflow-hidden ${fillRows ? 'h-full' : ''}`}
        // Difumina el borde derecho cuando hay más premios, para que no parezca un corte
        style={canScrollNext ? {
          maskImage: 'linear-gradient(to right, black 88%, transparent)',
          WebkitMaskImage: 'linear-gradient(to right, black 88%, transparent)',
        } : undefined}
      >
        <div
          className={`grid ${gridRowsClass} ${gap} ${fillRows ? 'h-full' : ''}`}
          style={{
            ...autoColsStyle,
            ...(fillRows ? { gridTemplateRows: 'repeat(2, minmax(0, 1fr))' } : {}),
            // For single row, use flex instead of grid
            ...(rows === 1 ? { display: 'flex' } : {}),
          }}
        >
          {children}
        </div>
      </div>

      {/* Left arrow */}
      {showArrows && canScrollPrev && (
        <button
          onClick={scrollPrev}
          className={`
            absolute top-1/2 -translate-y-1/2 z-20
            ${arrowStyle === 'overlay'
              ? 'left-0 bg-gradient-to-r from-black/30 to-transparent hover:from-black/50 h-full rounded-l-xl'
              : '-left-3'
            }
            flex items-center justify-center ${arrow.btn}
            text-white transition-all duration-200
          `}
          aria-label="Scroll izquierda"
        >
          <ChevronLeft size={arrow.icon} className="drop-shadow-md" />
        </button>
      )}

      {/* Right arrow */}
      {showArrows && canScrollNext && (
        <button
          onClick={scrollNext}
          className={`
            absolute top-1/2 -translate-y-1/2 z-20
            ${arrowStyle === 'overlay'
              ? 'right-0 bg-gradient-to-l from-black/30 to-transparent hover:from-black/50 h-full rounded-r-xl'
              : '-right-3'
            }
            flex items-center justify-center ${arrow.btn}
            text-white transition-all duration-200
          `}
          aria-label="Scroll derecha"
        >
          <ChevronRight size={arrow.icon} className="drop-shadow-md" />
        </button>
      )}
    </div>
  );
}
