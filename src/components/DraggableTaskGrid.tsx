import { useState, useEffect, useRef } from 'react';
import type { FC } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
} from '@dnd-kit/sortable';
import { SortableTaskCard } from './SortableTaskCard';
import type { Task } from '../models';

interface DraggableTaskGridProps {
  tasks: Task[];
  onTaskClick: (taskId: string) => void;
  onTaskReorder: (tasks: Task[]) => void;
  isAvailableMap: Map<string, boolean>;
  variant?: 'routine' | 'incentive';
}

export const DraggableTaskGrid: FC<DraggableTaskGridProps> = ({
  tasks,
  onTaskClick,
  onTaskReorder,
  isAvailableMap,
  variant = 'routine',
}) => {
  const [items, setItems] = useState(tasks);
  const isReorderingRef = useRef(false);

  // Configurar sensores para drag and drop
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // Requiere mover 8px antes de iniciar el drag (evita clicks accidentales)
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (!over || active.id === over.id) {
      return;
    }

    isReorderingRef.current = true;

    setItems((items) => {
      const oldIndex = items.findIndex((item) => item.id === active.id);
      const newIndex = items.findIndex((item) => item.id === over.id);

      const reorderedItems = arrayMove(items, oldIndex, newIndex);
      
      // Actualizar displayOrder para cada tarea
      const updatedItems = reorderedItems.map((item, index) => ({
        ...item,
        displayOrder: index + 1,
      }));

      // Llamar al callback en el próximo tick para evitar actualización durante render
      setTimeout(() => {
        onTaskReorder(updatedItems);
        // Resetear el flag después de un tiempo
        setTimeout(() => {
          isReorderingRef.current = false;
        }, 100);
      }, 0);

      return updatedItems;
    });
  };

  // Sincronizar items cuando las tareas cambien desde el padre
  // Solo si no estamos en medio de un reordenamiento
  useEffect(() => {
    if (isReorderingRef.current) {
      console.log('⏸️ DraggableTaskGrid: Skipping sync, reordering in progress');
      return;
    }

    // Comparar IDs para detectar si hay tareas nuevas/eliminadas
    const taskIds = tasks.map(t => t.id).sort().join(',');
    const itemIds = items.map(i => i.id).sort().join(',');
    
    // Solo actualizar si hay cambios en las tareas (nuevas, eliminadas, o completamente diferentes)
    if (taskIds !== itemIds) {
      console.log('🔄 DraggableTaskGrid: Sincronizando tareas desde el padre', {
        tasks: tasks.length,
        items: items.length
      });
      setItems(tasks);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks]); // Solo sincronizar cuando tasks cambie, no items

  // Combinar: usar items para el ORDEN (drag & drop) pero datos frescos de tasks (completed, coins, etc.)
  // Esto asegura que los cambios de estado (completado/pendiente) se reflejen aunque no cambie el orden.
  const taskMap = useRef<Map<string, Task>>(new Map());
  taskMap.current = new Map(tasks.map(t => [t.id, t]));
  const displayItems = items.map(item => taskMap.current.get(item.id) ?? item);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={items.map(task => task.id)}
        strategy={rectSortingStrategy} // Usa rectSortingStrategy para grid layouts
      >
        <div 
          data-section="draggable-task-grid"
          className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 lg:gap-3 flex-1 min-h-0 overflow-y-auto smooth-scroll p-1"
          style={{
            gridAutoRows: 'minmax(160px, 1fr)',
            alignContent: 'start'
          }}
        >
          {displayItems.map((task, index) => (
            <SortableTaskCard
              key={task.id}
              task={task}
              isAvailable={isAvailableMap.get(task.id) ?? true}
              isOverdue={false}
              onClick={() => onTaskClick(task.id)}
              index={index}
              variant={variant}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
};
