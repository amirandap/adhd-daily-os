import { motion, AnimatePresence } from "framer-motion";
import { IconDisplay } from "./IconDisplay";

interface ConfirmationModalKidProps {
  isOpen: boolean;
  reward: {
    id: string;
    emoji: string;
    name: string;
    cost: number;
    rewardTypeId?: string;
  } | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmationModalKid({
  isOpen,
  reward,
  onConfirm,
  onCancel,
}: ConfirmationModalKidProps) {
  if (!reward) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60"
          onClick={onCancel}
        >
          <motion.div
            initial={{ scale: 0.5, rotate: -15, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            exit={{ scale: 0.5, rotate: 15, opacity: 0 }}
            transition={{ type: "spring", damping: 20, stiffness: 300 }}
            className="bg-gradient-to-br from-purple-500 to-pink-500 rounded-3xl p-8 max-w-md w-full shadow-2xl border-8 border-white"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Emoji GIGANTE */}
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring", damping: 10 }}
              className="text-center mb-6"
            >
              <div className="text-9xl mb-4 flex justify-center">
                <IconDisplay icon={reward.emoji} size={144} category={reward.rewardTypeId || 'recompensa'} entityType="reward" />
              </div>
            </motion.div>

            {/* Pregunta simple y grande */}
            <motion.h3
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="text-4xl font-black text-center text-white mb-4 uppercase"
              style={{ 
                textShadow: '3px 3px 0 #000, -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000',
                fontFamily: 'Comic Sans MS, cursive'
              }}
            >
              ¿COMPRAR?
            </motion.h3>

            {/* Nombre de la recompensa */}
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4 }}
              className="text-2xl font-bold text-center text-white mb-6 uppercase"
            >
              {reward.name}
            </motion.p>

            {/* Precio GRANDE */}
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.5 }}
              className="flex items-center justify-center gap-3 bg-yellow-400 rounded-2xl px-6 py-4 mb-8 border-4 border-yellow-600"
            >
              <span className="text-5xl">🪙</span>
              <span className="text-5xl font-black text-yellow-900 tabular-nums">
                {reward.cost}
              </span>
            </motion.div>

            {/* Botones GRANDES con emojis */}
            <div className="flex gap-4">
              <motion.button
                onClick={onCancel}
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                className="flex-1 flex items-center justify-center gap-3 px-6 py-6 
                           bg-red-500 hover:bg-red-600 text-white rounded-2xl 
                           text-4xl font-black border-4 border-red-700 shadow-lg
                           transition-colors"
                aria-label="No comprar"
              >
                <span className="text-5xl">❌</span>
              </motion.button>
              
              <motion.button
                onClick={onConfirm}
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                className="flex-1 flex items-center justify-center gap-3 px-6 py-6 
                           bg-green-500 hover:bg-green-600 text-white rounded-2xl 
                           text-4xl font-black border-4 border-green-700 shadow-lg
                           transition-colors"
                aria-label="Sí, comprar"
              >
                <span className="text-5xl">✅</span>
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
