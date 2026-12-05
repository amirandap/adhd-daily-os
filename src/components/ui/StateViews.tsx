import type { ReactNode } from 'react';
import { Button } from './Button';
import { Spinner } from './Spinner';

const BOX = 'flex flex-col items-center justify-center gap-3 p-8 text-center';

export function LoadingState({ message = 'Cargando...', className = '' }: { message?: string; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={`${BOX} text-violet-600 ${className}`}>
      <Spinner size="lg" label="" />
      <p className="text-base font-semibold text-gray-600">{message}</p>
    </div>
  );
}

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, icon = '📭', action, className = '' }: EmptyStateProps) {
  return (
    <div className={`${BOX} ${className}`}>
      <div className="text-5xl" aria-hidden="true">{icon}</div>
      <h2 className="text-lg font-bold text-gray-800">{title}</h2>
      {description && <p className="max-w-sm text-sm text-gray-600">{description}</p>}
      {action}
    </div>
  );
}

export interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({
  title = 'Algo salió mal',
  message = 'No pudimos cargar esto. Intenta de nuevo.',
  onRetry,
  className = '',
}: ErrorStateProps) {
  return (
    <div role="alert" className={`${BOX} ${className}`}>
      <div className="text-5xl" aria-hidden="true">😕</div>
      <h2 className="text-lg font-bold text-gray-800">{title}</h2>
      <p className="max-w-sm text-sm text-gray-600">{message}</p>
      {onRetry && <Button onClick={onRetry}>Reintentar</Button>}
    </div>
  );
}
