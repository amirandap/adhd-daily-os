import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** Obligatorio: nombre accesible del botón (aria-label). */
  label: string;
  /** 'danger' pinta el ícono en rojo (acciones destructivas). */
  tone?: 'default' | 'danger';
  children: ReactNode;
}

/** Botón solo-ícono con área táctil mínima de 44x44. */
export function IconButton({ label, tone = 'default', type = 'button', className = '', children, ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex h-11 w-11 min-h-11 min-w-11 items-center justify-center rounded-full ${tone === 'danger' ? 'text-red-600 hover:bg-red-50' : 'text-gray-600 hover:bg-gray-100'} transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
