import { motion } from 'framer-motion';
import type { CycleItem } from './types';
import { groupBySection } from './types';
import { SectionCard } from './SectionCard';

export function DraftScreen({
  items,
  onToggle,
}: {
  items: CycleItem[];
  onToggle: (productId: number, current: number) => void;
}) {
  const groups = groupBySection(items);
  const despensaGroup = groups.find(g => g.section === 'Despensa');
  const otherGroups = groups.filter(g => g.section !== 'Despensa');

  return (
    <motion.div
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -40 }}
      className="p-3 pt-4"
    >

      {/* Responsive grid: 1 col mobile, 2 cols tablet+ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {otherGroups.map(({ section, items: sItems }) => (
          <SectionCard key={section} section={section} items={sItems} onToggle={onToggle} />
        ))}

        {/* Despensa always last — spans full width */}
        {despensaGroup && (
          <SectionCard
            section={despensaGroup.section}
            items={despensaGroup.items}
            onToggle={onToggle}
            fullWidth
          />
        )}
      </div>
    </motion.div>
  );
}
