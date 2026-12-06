import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success' | 'warning' | 'toggle';
export type ButtonSize = 'sm' | 'md' | 'lg';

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

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-indigo-600 text-white hover:bg-indigo-700 active:bg-indigo-800 focus-visible:outline-indigo-600',
  secondary: 'bg-white text-indigo-700 border border-indigo-300 hover:bg-indigo-50 focus-visible:outline-indigo-600',
  danger: 'bg-red-600 text-white hover:bg-red-700 active:bg-red-800',
  ghost: 'bg-transparent text-gray-700 hover:bg-gray-100',
  success: 'bg-green-600 text-white hover:bg-green-700 active:bg-green-800',
  warning: 'bg-amber-100 text-amber-800 hover:bg-amber-200',
  toggle:
    'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50 aria-pressed:bg-indigo-600 aria-pressed:text-white aria-pressed:border-indigo-600',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-3 text-sm',
  md: 'min-h-11 px-4 text-base',
  lg: 'min-h-14 px-6 text-lg',
};

export function buttonClasses({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
}: { variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean } = {}): string {
  return `inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]} ${fullWidth ? 'w-full' : ''}`;
}

/** Link de react-router con el aspecto de Button (sin elementos interactivos anidados). */
export function ButtonLink({
  variant,
  size,
  fullWidth,
  className = '',
  ...rest
}: LinkProps & { variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean }) {
  return <Link className={`${buttonClasses({ variant, size, fullWidth })} ${className}`} {...rest} />;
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
