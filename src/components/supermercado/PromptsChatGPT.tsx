import type { CycleItem } from './types';
import { groupByStore, NO_STORE_LABEL } from './types';
import { PromptCard } from './PromptCard';

export function PromptsChatGPT({ items }: { items: CycleItem[] }) {
  const storeGroups = groupByStore(items).filter(g => g.store !== NO_STORE_LABEL);
  if (storeGroups.length === 0) return null;

  return (
    <div className="mt-6">
      <div className="flex items-center gap-2 mb-3 px-1">
        <span className="text-lg">🤖</span>
        <h3 className="text-sm font-bold text-indigo-700 uppercase tracking-wide">Prompts para ChatGPT</h3>
        <span className="text-xs text-indigo-400 font-medium">— uno por supermercado</span>
      </div>
      <div className="space-y-2">
        {storeGroups.map(({ store, items: sItems }) => (
          <PromptCard key={store} store={store} items={sItems} />
        ))}
      </div>
    </div>
  );
}
