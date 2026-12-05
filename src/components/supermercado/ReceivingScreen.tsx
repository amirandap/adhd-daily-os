import { motion } from 'framer-motion';
import type { CycleItem } from './types';
import { groupBySection } from './types';

export function ReceivingScreen({
  items,
  receivedMap,
  onReceived,
}: {
  items: CycleItem[];
  receivedMap: Record<number, number>;
  onReceived: (productId: number, qty: number) => void;
}) {
  const groups = groupBySection(items);
  return (
    <motion.div
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -40 }}
      className="p-4 space-y-5"
    >
      <p className="text-orange-700 text-base font-semibold text-center">
        ¿Qué llegó? Ajusta las cantidades recibidas
      </p>
      {groups.map(({ section, items: sItems }) => (
        <div key={section}>
          <h3 className="text-sm font-bold text-orange-800 uppercase tracking-wide mb-2 border-b border-orange-200 pb-1">
            {section}
          </h3>
          <div className="space-y-3">
            {sItems.map(item => {
              const requested = item.requestedQuantity;
              const received = receivedMap[item.productId] ?? requested;
              const isComplete = received === requested;
              const isNone = received === 0;
              const isPartial = received > 0 && received < requested;

              let bgColor = 'bg-white';
              let borderColor = 'border-gray-200';
              if (isComplete) {
                bgColor = 'bg-green-50';
                borderColor = 'border-green-300';
              } else if (isPartial) {
                bgColor = 'bg-yellow-50';
                borderColor = 'border-yellow-300';
              } else if (isNone) {
                bgColor = 'bg-red-50';
                borderColor = 'border-red-300';
              }

              return (
                <div
                  key={item.productId}
                  className={`rounded-2xl border-2 p-3 transition-all ${bgColor} ${borderColor}`}
                >
                  {/* Product name and status */}
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex-1">
                      <p className="font-semibold text-gray-800 text-sm">{item.productName}</p>
                      <div className="flex items-center gap-2 text-xs text-gray-500 mt-0.5">
                        <span>Pedido: {requested}</span>
                        <span>•</span>
                        <span className={`font-semibold ${
                          isComplete ? 'text-green-600' :
                          isPartial ? 'text-yellow-600' :
                          isNone ? 'text-red-600' : 'text-gray-600'
                        }`}>
                          Recibido: {received}
                        </span>
                      </div>
                    </div>
                    {isComplete && <span className="text-2xl">✅</span>}
                    {isPartial && <span className="text-2xl">⚠️</span>}
                    {isNone && <span className="text-2xl">❌</span>}
                  </div>

                  {/* Controls */}
                  <div className="flex items-center gap-2">
                    {/* Quick actions */}
                    <button
                      onClick={() => onReceived(item.productId, 0)}
                      className="flex-1 min-h-11 py-2 rounded-xl bg-red-100 hover:bg-red-200 text-red-700 font-semibold text-xs border border-red-300 transition-all active:scale-95"
                      title="No llegó nada"
                    >
                      ❌ Nada
                    </button>

                    {/* Quantity adjuster */}
                    <div className="flex items-center gap-1 bg-orange-50 rounded-xl border border-orange-200 px-2">
                      <button
                        onClick={() => onReceived(item.productId, Math.max(0, received - 1))}
                        disabled={received === 0}
                        aria-label={`Quitar una unidad de ${item.productName}`}
                        className="w-11 h-11 rounded-lg bg-orange-100 text-orange-700 text-lg font-bold flex items-center justify-center active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        −
                      </button>
                      <span className="w-10 text-center font-bold text-base text-gray-800">
                        {received}
                      </span>
                      <button
                        onClick={() => onReceived(item.productId, received + 1)}
                        aria-label={`Agregar una unidad de ${item.productName}`}
                        className="w-11 h-11 rounded-lg bg-orange-100 text-orange-700 text-lg font-bold flex items-center justify-center active:scale-90"
                      >
                        +
                      </button>
                    </div>

                    <button
                      onClick={() => onReceived(item.productId, requested)}
                      className="flex-1 min-h-11 py-2 rounded-xl bg-green-100 hover:bg-green-200 text-green-700 font-semibold text-xs border border-green-300 transition-all active:scale-95"
                      title="Llegó todo"
                    >
                      ✅ Todo
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </motion.div>
  );
}
