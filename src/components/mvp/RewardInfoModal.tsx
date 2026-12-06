import { motion, AnimatePresence } from 'framer-motion';
import { IconDisplay } from '../IconDisplay';
import { ReadAloudButton } from '../ui';
import { RewardPrerequisitesNotice } from './RewardPrerequisitesNotice';
import { useModalA11y } from '../../hooks/useModalA11y';
import type { Reward } from '../../models/interfaces';
import type { Task } from '../../models';

type TaskWithCompleted = Task & { completed: boolean };

interface RewardInfoModalProps {
  selectedReward: Reward | null;
  totalCoins: number;
  redeeming: Record<string, boolean>;
  redeemError: string | null;
  tasksWithCompletionStatus: TaskWithCompleted[];
  onClose: () => void;
  onRedeem: (reward: Reward) => void;
}

/**
 * Adult reward-info modal extracted verbatim from MVPView. Shows the selected
 * reward, an in-flight loading overlay, a cooldown/error overlay, and suggested
 * tasks when the child can't yet afford it. Behavior unchanged.
 */
export function RewardInfoModal({
  selectedReward,
  totalCoins,
  redeeming,
  redeemError,
  tasksWithCompletionStatus,
  onClose,
  onRedeem,
}: RewardInfoModalProps) {
  const isRedeemInFlight = !!(selectedReward && redeeming[selectedReward.id]);
  const dialogRef = useModalA11y<HTMLDivElement>({
    isOpen: !!selectedReward,
    onClose,
    closeOnEscape: !isRedeemInFlight,
  });

  return (
    <AnimatePresence>
      {selectedReward && (() => {
        const canAffordSelected = totalCoins >= selectedReward.cost;
        const coinsNeeded = selectedReward.cost - totalCoins;
        const isRedeeming = !!redeeming[selectedReward.id];
        // Top 4 incomplete tasks sorted by coins desc — to suggest when can't afford
        const suggestedTasks = tasksWithCompletionStatus
          .filter(t => !t.completed && (t.coins || 0) > 0)
          .sort((a, b) => (b.coins || 0) - (a.coins || 0))
          .slice(0, 4);

        return (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 flex items-center justify-center z-modal p-4"
            onClick={() => !isRedeeming && onClose()}
          >
            <motion.div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="reward-info-modal-title"
              tabIndex={-1}
              initial={{ scale: 0.8, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.8, opacity: 0, y: 20 }}
              className="bg-white rounded-3xl max-w-sm w-full shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col relative"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Loading overlay — shown while the redeem request is in flight */}
              <AnimatePresence>
                {isRedeeming && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    role="status"
                    aria-live="polite"
                    className="absolute inset-0 bg-white/95 rounded-3xl z-10 flex flex-col items-center justify-center gap-3"
                  >
                    <motion.div
                      aria-hidden="true"
                      animate={{ scale: [1, 1.2, 1], rotate: [0, 10, -10, 0] }}
                      transition={{ repeat: Infinity, duration: 1.2 }}
                      className="text-6xl"
                    >
                      <IconDisplay icon={selectedReward.emoji} size={76} entityType="reward" />
                    </motion.div>
                    <p className="text-xl font-black text-green-600">Canjeando…</p>
                    <div className="flex gap-1.5" aria-hidden="true">
                      {[0, 1, 2].map(i => (
                        <motion.div
                          key={i}
                          animate={{ y: [0, -8, 0] }}
                          transition={{ repeat: Infinity, duration: 0.6, delay: i * 0.15 }}
                          className="w-2.5 h-2.5 bg-green-400 rounded-full"
                        />
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Cooldown / error overlay */}
              <AnimatePresence>
                {redeemError && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    role="alert"
                    className="absolute inset-0 bg-amber-50/97 rounded-3xl z-10 flex flex-col items-center justify-center gap-4 px-6 text-center"
                  >
                    <div className="text-6xl" aria-hidden="true">⏳</div>
                    <p className="text-xl font-black text-amber-700">¡Espera un poco!</p>
                    <p className="text-sm font-semibold text-amber-600">{redeemError}</p>
                    <div className="flex gap-1.5 mt-2" aria-hidden="true">
                      {[0, 1, 2].map(i => (
                        <motion.div
                          key={i}
                          animate={{ opacity: [1, 0.3, 1] }}
                          transition={{ repeat: Infinity, duration: 1, delay: i * 0.3 }}
                          className="w-2 h-2 bg-amber-400 rounded-full"
                        />
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              {/* Header con gradiente */}
              <div className={`px-6 pt-6 pb-4 text-center ${canAffordSelected ? 'bg-gradient-to-b from-green-50 to-white' : 'bg-gradient-to-b from-amber-50 to-white'}`}>
                <motion.div
                  aria-hidden="true"
                  animate={canAffordSelected ? { scale: [1, 1.1, 1] } : { rotate: [0, -5, 5, 0] }}
                  transition={{ repeat: Infinity, duration: 2 }}
                  className="text-6xl mb-3 flex justify-center"
                >
                  <IconDisplay icon={selectedReward.emoji} size={80} />
                </motion.div>
                <div className="flex items-center justify-center gap-2 mb-1">
                  <h3 id="reward-info-modal-title" className="text-xl font-black text-gray-800">
                    {selectedReward.name}
                  </h3>
                  <ReadAloudButton text={selectedReward.name} />
                </div>
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-base font-black ${canAffordSelected ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}
                  aria-label={`Cuesta ${selectedReward.cost} fichas. ${canAffordSelected ? 'Te alcanza' : 'No te alcanza todavía'}`}
                >
                  <span aria-hidden="true">🪙 {selectedReward.cost} fichas</span>
                </div>
                {!canAffordSelected && (
                  <motion.div
                    role="status"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mt-2 text-sm font-bold text-red-500"
                  >
                    ¡Te faltan {coinsNeeded} 🪙!
                  </motion.div>
                )}
              </div>

              <div className="px-4 pb-3">
                <RewardPrerequisitesNotice status={selectedReward.prerequisiteStatus} />
              </div>

              {/* Tareas sugeridas — solo cuando no puede pagar */}
              {!canAffordSelected && suggestedTasks.length > 0 && (
                <div className="px-4 pb-3 overflow-y-auto flex-1">
                  <p className="text-xs font-black text-gray-500 uppercase tracking-wide mb-2 text-center">
                    ¡Completa estas para ganarla! 🚀
                  </p>
                  <div className="flex flex-col gap-2">
                    {suggestedTasks.map(task => (
                      <motion.div
                        key={task.id}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        className="flex items-center gap-3 bg-gradient-to-r from-purple-50 to-blue-50 rounded-2xl px-3 py-2 border-2 border-purple-100"
                      >
                        <span className="text-2xl flex-shrink-0">
                          <IconDisplay icon={task.emoji} size={32} entityType="task" />
                        </span>
                        <span className="flex-1 text-sm font-bold text-gray-700 leading-tight">
                          {task.name}
                        </span>
                        <div className="flex items-center gap-0.5 bg-yellow-300 rounded-xl px-2 py-0.5 flex-shrink-0">
                          <span className="text-xs">🪙</span>
                          <span className="text-xs font-black text-yellow-900">{task.coins}</span>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </div>
              )}

              {/* Botones */}
              <div className="flex gap-3 px-6 py-4 border-t border-gray-100">
                <button
                  type="button"
                  disabled={isRedeeming}
                  onClick={() => !isRedeeming && onClose()}
                  className={`flex-1 px-4 py-2.5 rounded-xl font-bold transition-colors ${isRedeeming ? 'bg-gray-50 text-gray-300 cursor-not-allowed' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                >
                  Cerrar
                </button>
                {canAffordSelected && selectedReward.prerequisiteStatus?.eligible !== false && (
                  <motion.button
                    type="button"
                    whileHover={isRedeeming ? undefined : { scale: 1.05 }}
                    whileTap={isRedeeming ? undefined : { scale: 0.95 }}
                    disabled={isRedeeming}
                    onClick={() => {
                      if (isRedeeming) return;
                      onRedeem(selectedReward);
                    }}
                    className={`flex-1 px-4 py-2.5 rounded-xl font-bold transition-colors shadow-lg ${
                      isRedeeming
                        ? 'bg-green-300 text-white cursor-not-allowed'
                        : 'bg-green-500 text-white hover:bg-green-600'
                    }`}
                  >
                    🛒 ¡Canjear!
                  </motion.button>
                )}
              </div>
            </motion.div>
          </motion.div>
        );
      })()}
    </AnimatePresence>
  );
}
