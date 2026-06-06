import type { FC } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { UniversalTaskCard } from './UniversalTaskCard';
import type { Task } from '../models';

type CardVariant = 'routine' | 'incentive';

interface SortableTaskCardProps {
  task: Task;
  isAvailable: boolean;
  isOverdue: boolean;
  onClick: () => void;
  index: number;
  variant?: CardVariant;
  rouletteMultiplier?: number;
  rouletteCompleted?: boolean;
}

export const SortableTaskCard: FC<SortableTaskCardProps> = (props) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: props.task.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    cursor: isDragging ? 'grabbing' : 'grab',
  };

  return (
    <div
      ref={setNodeRef}
      style={{
        ...style,
        height: '100%',
        minHeight: props.variant === 'incentive' ? 'clamp(100px, 14vw, 140px)' : 'clamp(100px, 14vw, 150px)',
      }}
      {...attributes}
      {...listeners}
    >
      <UniversalTaskCard {...props} />
    </div>
  );
};
