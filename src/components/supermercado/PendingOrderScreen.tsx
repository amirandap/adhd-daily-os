import { motion } from 'framer-motion';
import type { CycleItem } from './types';
import { groupByStore } from './types';
import { PromptsChatGPT } from './PromptsChatGPT';

export function PendingOrderScreen({
  items,
  onQuantityChange,
}: {
  items: CycleItem[];
  onQuantityChange: (productId: number, qty: number) => void;
}) {
  const storeGroups = groupByStore(items);
  return (
    <motion.div
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -40 }}
      className="p-4 space-y-5"
    >
      <p className="text-blue-700 text-base font-semibold text-center">
        Lista agrupada por supermercado
      </p>
      {storeGroups.map(({ store, items: sItems }) => (
        <div key={store} className="bg-white rounded-3xl border border-blue-100 shadow-sm overflow-hidden">
          {/* Store header */}
          <div className="flex items-center gap-2 px-4 py-3 bg-blue-50 border-b border-blue-100">
            <span className="text-xl">🏪</span>
            <h3 className="text-sm font-bold text-blue-800 uppercase tracking-wide flex-1">
              {store}
            </h3>
            <span className="text-xs text-blue-500 font-semibold bg-blue-100 px-2 py-0.5 rounded-full">
              {sItems.length} producto{sItems.length !== 1 ? 's' : ''}
            </span>
          </div>
          {/* Products */}
          <div className="divide-y divide-gray-50">
            {sItems.map(item => (
              <div
                key={item.productId}
                className="flex items-center justify-between px-4 py-3 gap-3"
              >
                <div className="flex-1 min-w-0">
                  <span className="font-semibold text-gray-800 text-sm block truncate">{item.productName}</span>
                  {item.maxPrice != null && (
                    <span className="text-xs text-green-600 font-medium">máx. ${Number(item.maxPrice).toFixed(2)}</span>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => onQuantityChange(item.productId, Math.max(1, item.requestedQuantity - 1))}
                    aria-label={`Quitar una unidad de ${item.productName}`}
                    className="w-11 h-11 rounded-full bg-blue-100 text-blue-700 text-xl font-bold flex items-center justify-center active:scale-90"
                  >
                    −
                  </button>
                  <span className="w-8 text-center font-bold text-lg text-gray-800">
                    {item.requestedQuantity}
                  </span>
                  <button
                    onClick={() => onQuantityChange(item.productId, item.requestedQuantity + 1)}
                    aria-label={`Agregar una unidad de ${item.productName}`}
                    className="w-11 h-11 rounded-full bg-blue-100 text-blue-700 text-xl font-bold flex items-center justify-center active:scale-90"
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* ChatGPT prompts — one per store */}
      <PromptsChatGPT items={items} />
    </motion.div>
  );
}
