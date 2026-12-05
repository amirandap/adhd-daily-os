import { motion } from 'framer-motion';

export function WaitingScreen({
  emoji,
  title,
  body,
  color,
}: {
  emoji: string;
  title: string;
  body: string;
  color: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className="flex flex-col items-center justify-center h-full min-h-[60dvh] p-8 text-center gap-5"
    >
      <span className="text-7xl">{emoji}</span>
      <h2 className={`text-2xl font-bold ${color}`}>{title}</h2>
      <p className={`text-base leading-relaxed ${color} opacity-80 max-w-xs`}>{body}</p>
    </motion.div>
  );
}
