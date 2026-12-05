export interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  /** Texto para lectores de pantalla; '' lo oculta (spinner decorativo). */
  label?: string;
  className?: string;
}

const SIZES = { sm: 'h-4 w-4 border-2', md: 'h-8 w-8 border-4', lg: 'h-12 w-12 border-4' };

export function Spinner({ size = 'md', label = 'Cargando', className = '' }: SpinnerProps) {
  return (
    <span
      role={label ? 'status' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      className={`inline-block animate-spin rounded-full border-current border-t-transparent ${SIZES[size]} ${className}`}
    />
  );
}
