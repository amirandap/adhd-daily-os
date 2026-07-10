import type { CycleItem } from './types';

// ─── Section product grid ─────────────────────────────────────────────────

export function SectionCarousel({
  items,
  onToggle,
}: {
  items: CycleItem[];
  onToggle: (productId: number, current: number) => void;
}) {
  const productButtons = items.map(item => (
    <button
      key={item.product_id}
      onClick={() => onToggle(item.product_id, item.to_buy)}
      className={`
        flex flex-col items-center justify-center
        w-full rounded-2xl border-2 px-1 py-3 text-[13px] font-semibold
        transition-all active:scale-90 select-none touch-manipulation min-h-[60px]
        ${item.to_buy
          ? 'bg-green-500 border-green-600 text-white shadow-md'
          : 'bg-gray-50 border-gray-200 text-gray-800'}
      `}
    >
      <span className="text-center leading-tight line-clamp-2 w-full">
        {item.product_name}
      </span>
    </button>
  ));

  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-1.5 px-3 pb-3">
      {productButtons}
    </div>
  );
}
