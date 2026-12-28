import { useId } from 'react';
import type { FC } from 'react';

interface CoinTokenProps {
  /** Monto que lleva la ficha en el centro; sin valor es solo el ícono de moneda. */
  value?: number;
  /** Lado en px. */
  size?: number;
  className?: string;
}

/**
 * Ficha de plata de las tarjetas de tarea del frontend, reutilizada como SVG: se ve igual en cualquier
 * pantalla (el emoji 🪙 no existe en el Android de algunos tableros y sale como un edificio).
 */
export const CoinToken: FC<CoinTokenProps> = ({ value, size = 24, className }) => {
  const uid = useId().replace(/:/g, '');
  const text = value === undefined ? null : String(value);
  // Número grande: a 52–72 px cada unidad del viewBox son <1 px, así que cada trazo se dibuja con >= 3 unidades.
  const fontSize = text && text.length > 2 ? 32 : 42;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      shapeRendering="geometricPrecision"
      role="img"
      aria-label={value === undefined ? 'Moneda' : `Ficha ${value}`}
      className={`inline-block shrink-0 ${className ?? ''}`}
    >
      <defs>
        <radialGradient id={`sg-${uid}`} cx="30%" cy="25%" r="80%">
          <stop offset="0%" stopColor="#f7f8fa" />
          <stop offset="55%" stopColor="#d4d7dc" />
          <stop offset="100%" stopColor="#9aa1a9" />
        </radialGradient>
        <linearGradient id={`rg-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(255,255,255,.85)" />
          <stop offset="50%" stopColor="rgba(255,255,255,.25)" />
          <stop offset="100%" stopColor="rgba(0,0,0,.35)" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="47" fill={`url(#sg-${uid})`} />
      <circle cx="50" cy="50" r="45.5" fill="none" stroke={`url(#rg-${uid})`} strokeWidth="5" />
      <circle cx="50" cy="50" r="37" fill="none" stroke="rgba(255,255,255,.5)" strokeWidth="3" />
      <ellipse cx="33" cy="22" rx="16" ry="6" fill="white" opacity=".45" />
      {text && (
        <text x="50" y={50 + fontSize * 0.36} textAnchor="middle" fontFamily="ui-sans-serif,system-ui" fontWeight="800" fontSize={fontSize} fill="#111827">
          {text}
        </text>
      )}
    </svg>
  );
};

/** Check de «hecho» del frontend: círculo verde con ✅. */
export const DoneBadge: FC<{ size?: number; className?: string }> = ({ size = 24, className }) => (
  <span
    aria-hidden="true"
    style={{ width: size, height: size, fontSize: size * 0.55 }}
    className={`inline-flex shrink-0 items-center justify-center rounded-full bg-green-500 leading-none shadow-sm ${className ?? ''}`}
  >
    ✅
  </span>
);

export default CoinToken;
