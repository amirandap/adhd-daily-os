import { useState, useEffect, useRef, useCallback } from 'react';
import type { FC, ReactNode } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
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
  /** When set, the grid becomes a droppable zone with this ID (for cross-section drag) */
  droppableId?: string;
  /** When true, skips creating its own DndContext (expects a parent DndContext) */
  externalDnd?: boolean;
  /** Task ID elegida por la ruleta del día (para mostrar badge 3×) */
  rouletteTaskId?: string | null;
  /** Multiplicador aplicado al bonus de la ruleta (default 3) */
  rouletteMultiplier?: number;
  /** True si el bonus de la ruleta ya fue reclamado hoy */
  rouletteCompleted?: boolean;
  /** Elemento opcional que se renderiza como primera celda del grid (ej: tarjeta de ruleta) */
  prefixElement?: ReactNode;
}

/**
 * Inner grid content — separated so we can optionally wrap with DndContext
 */
const GridContent: FC<{
  items: Task[];
  displayItems: Task[];
  isAvailableMap: Map<string, boolean>;
  getTaskClickHandler: (taskId: string) => () => void;
  variant: 'routine' | 'incentive';
  droppableId?: string;
  rouletteTaskId?: string | null;
  rouletteMultiplier?: number;
  rouletteCompleted?: boolean;
  prefixElement?: ReactNode;
}> = ({ items, displayItems, isAvailableMap, getTaskClickHandler, variant, droppableId, rouletteTaskId, rouletteMultiplier, rouletteCompleted, prefixElement }) => {
  const { setNodeRef } = useDroppable({ id: droppableId || variant });

  return (
    <SortableContext
      items={items.map(task => task.id)}
      strategy={rectSortingStrategy}
    >
      <div 
        ref={setNodeRef}
        data-section="draggable-task-grid"
        data-droppable-id={droppableId || variant}
        className={
          variant === 'incentive'
            // incentive column = 2/5 of screen → one fewer column per breakpoint
            ? "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-1.5 flex-1 min-h-0 overflow-y-auto overflow-x-hidden smooth-scroll p-1"
            : "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-1.5 flex-1 min-h-0 overflow-y-auto overflow-x-hidden smooth-scroll p-1"
        }
        style={{
          alignContent: 'start'
        }}
      >
        {prefixElement}
        {displayItems.map((task, index) => {
          const isRoulette = !!rouletteTaskId && task.id === rouletteTaskId;
          return (
            <SortableTaskCard
              key={task.id}
              task={task}
              isAvailable={isAvailableMap.get(task.id) ?? true}
              isOverdue={false}
              onClick={getTaskClickHandler(task.id)}
              index={index}
              variant={variant}
              rouletteMultiplier={isRoulette ? (rouletteMultiplier || 3) : undefined}
              rouletteCompleted={isRoulette ? !!rouletteCompleted : false}
            />
          );
        })}
      </div>
    </SortableContext>
  );
};

export const DraggableTaskGrid: FC<DraggableTaskGridProps> = ({
  tasks,
  onTaskClick,
  onTaskReorder,
  isAvailableMap,
  variant = 'routine',
  droppableId,
  externalDnd = false,
  rouletteTaskId,
  rouletteMultiplier,
  rouletteCompleted,
  prefixElement,
}) => {
  const [items, setItems] = useState(tasks);
  const isReorderingRef = useRef(false);
  // Prevents useEffect from resetting items while a drag is in progress
  const isDraggingRef = useRef(false);

  // Handlers de click estables por task.id: el padre recrea `onTaskClick` en
  // cada render, así que se lee vía ref y la identidad del handler no cambia.
  const onTaskClickRef = useRef(onTaskClick);
  onTaskClickRef.current = onTaskClick;
  const clickHandlersRef = useRef(new Map<string, () => void>());

  const getTaskClickHandler = useCallback((taskId: string) => {
    let handler = clickHandlersRef.current.get(taskId);
    if (!handler) {
      handler = () => onTaskClickRef.current(taskId);
      clickHandlersRef.current.set(taskId, handler);
    }
    return handler;
  }, []);

  // Configurar sensores para drag and drop
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragStart = () => {
    isDraggingRef.current = true;
  };

  const handleDragEnd = (event: DragEndEvent) => {
    isDraggingRef.current = false;
    const { active, over } = event;

    if (!over || active.id === over.id) {
      return;
    }

    // Only handle if the dragged item belongs to this grid
    const activeIndex = items.findIndex((item) => item.id === active.id);
    if (activeIndex === -1) return;

    const overIndex = items.findIndex((item) => item.id === over.id);
    if (overIndex === -1) return;

    isReorderingRef.current = true;

    setItems((items) => {
      const oldIndex = items.findIndex((item) => item.id === active.id);
      const newIndex = items.findIndex((item) => item.id === over.id);

      const reorderedItems = arrayMove(items, oldIndex, newIndex);
      
      const updatedItems = reorderedItems.map((item, index) => ({
        ...item,
        displayOrder: index + 1,
      }));

      setTimeout(() => {
        onTaskReorder(updatedItems);
        setTimeout(() => {
          isReorderingRef.current = false;
        }, 100);
      }, 0);

      return updatedItems;
    });
  };

  // Sync items when tasks change from parent (if not reordering or dragging).
  // Compare ordered IDs so that order-only changes (from React Query optimistic
  // updates) also propagate correctly to local state.
  useEffect(() => {
    if (isReorderingRef.current || isDraggingRef.current) return;

    const taskIds = tasks.map(t => t.id).join(',');
    const itemIds = items.map(i => i.id).join(',');
    
    if (taskIds !== itemIds) {
      setItems(tasks);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks]);

  // Merge drag order with fresh parent data
  const taskMap = useRef<Map<string, Task>>(new Map());
  taskMap.current = new Map(tasks.map(t => [t.id, t]));
  const displayItems = items.map(item => taskMap.current.get(item.id) ?? item);

  // If externalDnd, skip inner DndContext (parent manages it)
  if (externalDnd) {
    return (
      <GridContent
        items={items}
        displayItems={displayItems}
        isAvailableMap={isAvailableMap}
        getTaskClickHandler={getTaskClickHandler}
        variant={variant}
        droppableId={droppableId}
        rouletteTaskId={rouletteTaskId}
        rouletteMultiplier={rouletteMultiplier}
        rouletteCompleted={rouletteCompleted}
        prefixElement={prefixElement}
      />
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => { isDraggingRef.current = false; }}
    >
      <GridContent
        items={items}
        displayItems={displayItems}
        isAvailableMap={isAvailableMap}
        getTaskClickHandler={getTaskClickHandler}
        variant={variant}
        droppableId={droppableId}
        rouletteTaskId={rouletteTaskId}
        rouletteMultiplier={rouletteMultiplier}
        rouletteCompleted={rouletteCompleted}
        prefixElement={prefixElement}
      />
    </DndContext>
  );
};
