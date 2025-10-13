/**
 * AppContext.tsx
 * Contexto principal que agrupa todos los proveedores de contexto de la aplicación
 */

import type { ReactNode } from 'react';
// Importamos el Provider del módulo de estado
import { TaskProvider } from '../state/tasks/TaskProvider';
import { RewardProvider } from './RewardContext';

interface AppProviderProps {
  children: ReactNode;
}

/**
 * Proveedor de contexto principal que combina todos los proveedores de la aplicación
 */
export function AppProvider({ children }: AppProviderProps) {
  return (
    <TaskProvider>
      <RewardProvider>
        {children}
      </RewardProvider>
    </TaskProvider>
  );
}