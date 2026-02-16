import { useState } from 'react';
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

    setItems((items) => {
      const oldIndex = items.findIndex((item) => item.id === active.id);
      const newIndex = items.findIndex((item) => item.id === over.id);

      const reorderedItems = arrayMove(items, oldIndex, newIndex);
      
      // Actualizar displayOrder para cada tarea
      const updatedItems = reorderedItems.map((item, index) => ({
        ...item,
        displayOrder: index + 1,
      }));

      // Notificar al componente padre del nuevo orden
      onTaskReorder(updatedItems);

      return updatedItems;
    });
  };

  // Sincronizar items cuando las tareas cambien desde el padre
  if (JSON.stringify(items.map(i => i.id)) !== JSON.stringify(tasks.map(t => t.id))) {
    setItems(tasks);
  }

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
          className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 md:gap-3 flex-1 min-h-0 overflow-y-auto smooth-scroll p-1"
          style={{
            gridAutoRows: 'minmax(160px, max-content)',
            alignContent: 'start'
          }}
        >
          {items.map((task, index) => (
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
