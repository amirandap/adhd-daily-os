import { findPictogram } from '../../utils/pictograms';

interface TaskGlyphProps {
  emoji?: string | null;
  name?: string;
  /** Tamaño del recuadro en Tailwind (por defecto grande). */
  size?: 'md' | 'lg';
  className?: string;
}

/** Recuadro grande y de alto contraste con el emoji (o pictograma local si hay uno). Decorativo: el nombre va en texto. */
export function TaskGlyph({ emoji, name, size = 'lg', className = '' }: TaskGlyphProps) {
  const pic = findPictogram([name, emoji]);
  const box = size === 'lg' ? 'h-32 w-32 text-7xl sm:h-40 sm:w-40 sm:text-8xl' : 'h-16 w-16 text-4xl';
  return (
    <div aria-hidden="true" className={`mx-auto flex items-center justify-center rounded-3xl border-4 border-slate-800 bg-white ${box} ${className}`}>
      {pic ? <img src={pic} alt="" className="h-4/5 w-4/5 object-contain" /> : (emoji || '🌟')}
    </div>
  );
}
