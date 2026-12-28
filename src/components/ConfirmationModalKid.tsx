import { motion, AnimatePresence } from "framer-motion";
import { IconDisplay } from "./IconDisplay";
import { useModalA11y } from "../hooks/useModalA11y";
import { RewardPrerequisitesNotice } from "./mvp/RewardPrerequisitesNotice";
import type { Reward } from "../models/interfaces";

interface ConfirmationModalKidProps {
  isOpen: boolean;
  reward: Reward | null;
  redeemError?: string | null;
  /** Canje en vuelo: deshabilita el botón de confirmar. */
  redeeming?: Record<string, boolean>;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmationModalKid({
  isOpen,
  reward,
  redeemError,
  redeeming,
  onConfirm,
  onCancel,
}: ConfirmationModalKidProps) {
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen: isOpen && !!reward, onClose: onCancel });

  if (!reward) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-modal-top flex items-center justify-center p-4 bg-black/60"
          onClick={onCancel}
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirmation-modal-kid-title"
            aria-describedby="confirmation-modal-kid-reward"
            tabIndex={-1}
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.8, opacity: 0 }}
            transition={{ type: "spring", damping: 20, stiffness: 300 }}
            className="bg-linear-to-br from-purple-500 to-pink-500 rounded-3xl p-4 sm:p-8 max-w-md w-full shadow-2xl border-4 sm:border-8 border-white relative max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Overlay de error — cubre el modal cuando el canje falla */}
            <AnimatePresence>
              {redeemError && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  role="alert"
                  className="absolute inset-0 bg-black/80 rounded-2xl z-10 flex flex-col items-center justify-center gap-4 px-6 text-center"
                >
                  <div className="text-6xl" aria-hidden="true">⚠️</div>
                  <p className="text-lg font-black text-white">{redeemError}</p>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Emoji GIGANTE */}
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring", damping: 10 }}
              className="text-center mb-3 sm:mb-6 [@media(max-height:500px)]:hidden"
            >
              <div className="mb-2 flex justify-center">
                <IconDisplay icon={reward.emoji} size={96} category={reward.rewardTypeId || 'recompensa'} entityType="reward" />
              </div>
            </motion.div>

            {/* Pregunta simple y grande */}
            <motion.h3
              id="confirmation-modal-kid-title"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="font-black text-center text-white mb-2 sm:mb-4 uppercase font-display"
              style={{ 
                textShadow: '3px 3px 0 #000, -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000',
                fontSize: 'clamp(1.75rem, 8vw, 2.25rem)'
              }}
            >
              ¿COMPRAR?
            </motion.h3>

            {/* Nombre de la recompensa */}
            <motion.p
              id="confirmation-modal-kid-reward"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4 }}
              className="text-xl sm:text-2xl font-bold text-center text-white mb-3 sm:mb-6 uppercase wrap-break-word"
            >
              {reward.name}
            </motion.p>

            {/* Precio GRANDE */}
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.5 }}
              className="flex items-center justify-center gap-3 bg-yellow-400 rounded-2xl px-4 sm:px-6 py-2 sm:py-4 mb-4 sm:mb-8 border-4 border-yellow-600"
              aria-label={`Cuesta ${reward.cost} monedas`}
            >
              <span className="text-4xl sm:text-5xl" aria-hidden="true">🪙</span>
              <span className="text-4xl sm:text-5xl font-black text-yellow-900 tabular-nums" aria-hidden="true">
                {reward.cost}
              </span>
            </motion.div>

            <RewardPrerequisitesNotice status={reward.prerequisiteStatus} />

            {/* Botones GRANDES con emojis */}
            <div className="flex gap-4">
              <motion.button
                type="button"
                onClick={onCancel}
                whileTap={{ scale: 0.9 }}
                className="flex-1 flex items-center justify-center gap-3 px-4 py-3 sm:py-5 min-h-14 
                           bg-red-500 hover:bg-red-600 text-white rounded-2xl 
                           text-4xl font-black border-4 border-red-700 shadow-lg
                           transition-colors"
                aria-label="No comprar"
              >
                <span className="text-4xl sm:text-5xl" aria-hidden="true">❌</span>
              </motion.button>
              
              <motion.button
                type="button"
                onClick={onConfirm}
                disabled={reward.prerequisiteStatus?.eligible === false || !!redeeming?.[reward.id]}
                whileTap={{ scale: 0.9 }}
                className="flex-1 flex items-center justify-center gap-3 px-4 py-3 sm:py-5 min-h-14 
                           bg-green-500 hover:bg-green-600 text-white rounded-2xl 
                           text-4xl font-black border-4 border-green-700 shadow-lg
                           transition-colors"
                aria-label={reward.prerequisiteStatus?.eligible === false ? 'Completa las actividades pendientes' : 'Sí, comprar'}
              >
                <span className="text-4xl sm:text-5xl" aria-hidden="true">✅</span>
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
