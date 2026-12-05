import { motion } from 'framer-motion';
import { EmptyState } from '../ui';

export function WaitingScreen({
  emoji,
  title,
  body,
}: {
  emoji: string;
  title: string;
  body: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className="flex h-full min-h-[60dvh] items-center justify-center"
    >
      <EmptyState icon={emoji} title={title} description={body} />
    </motion.div>
  );
}
