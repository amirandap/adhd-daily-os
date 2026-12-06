import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { Spinner } from './Spinner';

import { buttonClasses, type ButtonVariant, type ButtonSize } from './buttonClasses';
export type { ButtonVariant, ButtonSize };

/**
 * Variantes: primary/secondary/danger/ghost; success = verde sólido, warning = tinte ámbar; toggle = pastilla que se
 * pinta según aria-pressed. Para links usar ButtonLink; buttonClasses() da las mismas clases.
 */
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Muestra spinner y deshabilita el botón. */
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: ReactNode;
}

/** Link de react-router con el aspecto de Button (sin elementos interactivos anidados); unstyled deja solo el layout. */
export function ButtonLink({
  variant,
  size,
  fullWidth,
  unstyled = false,
  className = '',
  ...rest
}: LinkProps & { variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean; unstyled?: boolean }) {
  // unstyled: solo layout + área táctil mínima; el aspecto (p. ej. botones "clay" del landing) viene en className.
  const base = unstyled
    ? `inline-flex min-h-11 items-center justify-center ${fullWidth ? 'w-full' : ''}`
    : buttonClasses({ variant, size, fullWidth });
  return <Link className={`${base} ${className}`} {...rest} />;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  leftIcon,
  disabled,
  type = 'button',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${buttonClasses({ variant, size, fullWidth })} ${className}`}
      {...rest}
    >
      {loading ? <Spinner size="sm" label="" /> : leftIcon}
      {children}
    </button>
  );
}
