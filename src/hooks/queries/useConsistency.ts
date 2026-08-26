/**
 * useConsistency Hook
 * Constancia de cada tarea en la ventana móvil de 7 días.
 */
import { useQuery } from '@tanstack/react-query';
import { ApiService } from '../../core/services/api.service';
import { queryKeys } from '../../config/queryClient';
import { useAuthEnabled } from '../useAuthEnabled';
import type { ConsistencyDay, TaskConsistency } from '../../models';

/**
 * Todas las tareas con su constancia.
 *
 * Se consulta con la misma queryKey desde cualquier componente: React Query
 * deduplica, así que aunque cada tarjeta llame al hook sale UNA sola request.
 * Eso evita tener que bajar los datos por props a través de MVPView →
 * DraggableTaskGrid → SortableTaskCard → UniversalTaskCard.
 */
export function useTaskConsistency() {
  const enabled = useAuthEnabled();
  return useQuery({
    queryKey: queryKeys.taskConsistency,
    queryFn: () => ApiService.Tasks.getConsistency(),
    // Cambia como mucho una vez por completación, y esa invalida la query.
    staleTime: 1000 * 60 * 5,
    enabled,
  });
}

/** Los días de la ventana para UNA tarea. `undefined` si todavía no cargó. */
export function useConsistencyDays(taskId: string): ConsistencyDay[] | undefined {
  const { data } = useTaskConsistency();
  return data?.find((entry: TaskConsistency) => entry.taskId === taskId)?.days;
}
