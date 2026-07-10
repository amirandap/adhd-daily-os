import type { CycleItem } from './types';
import { SectionCarousel } from './SectionCarousel';

export function SectionCard({
  section,
  items,
  onToggle,
  fullWidth = false,
}: {
  section: string;
  items: CycleItem[];
  onToggle: (productId: number, current: number) => void;
  fullWidth?: boolean;
}) {
  const selected = items.filter(i => i.to_buy).length;
  return (
    <div
      className={`bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden ${
        fullWidth ? 'col-span-full' : ''
      }`}
    >
      <div className="flex items-center gap-1.5 px-3 pt-2.5 pb-1">
        <span className="text-sm font-bold text-green-900 flex-1 uppercase tracking-wide">{section}</span>
        {selected > 0 && (
          <span className="bg-green-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
            {selected}
          </span>
        )}
      </div>
      <SectionCarousel items={items} onToggle={onToggle} />
    </div>
  );
}
