/**
 * AppContext.tsx
 * Contexto principal que agrupa todos los proveedores de contexto de la aplicación
 */

import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../config/queryClient';
// Importamos el Provider del módulo de estado
import { TaskProvider } from '../state/tasks/TaskProvider';
import { RewardProvider } from './RewardContext';
import { ICSCalendarProvider } from './ICSCalendarProvider';

interface AppProviderProps {
  children: ReactNode;
}

/**
 * Proveedor de contexto principal que combina todos los proveedores de la aplicación
 * Incluye React Query para gestión de estado del servidor
 */
export function AppProvider({ children }: AppProviderProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <TaskProvider>
        <RewardProvider>
          <ICSCalendarProvider>
            {children}
          </ICSCalendarProvider>
        </RewardProvider>
      </TaskProvider>
    </QueryClientProvider>
  );
}