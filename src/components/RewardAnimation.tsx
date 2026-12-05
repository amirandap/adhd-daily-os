import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { IconDisplay } from './IconDisplay';

interface RewardAnimationProps {
  isVisible: boolean;
  reward?: {
    name: string;
    emoji: string;
    cost: number;
  } | null;
  onComplete: () => void;
}

export const RewardAnimation: React.FC<RewardAnimationProps> = ({
  isVisible,
  reward,
  onComplete
}) => {
  return (
    <AnimatePresence>
      {isVisible && reward && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-modal"
          onAnimationComplete={() => {
            setTimeout(onComplete, 3000); // Show animation for 3 seconds
          }}
        >
          <div className="text-center">
            {/* Gran transición visual del emoji/Pokémon */}
            <motion.div
              initial={{ scale: 0, rotate: 0 }}
              animate={{ 
                scale: reward.emoji && typeof reward.emoji === 'string' && reward.emoji.includes('pokeball') 
                  ? [0, 1.5, 1.2, 1.5, 1.2, 1.5]
                  : [0, 1.5, 1.2, 1.5, 1.2, 1.5],
                rotate: reward.emoji && typeof reward.emoji === 'string' && reward.emoji.includes('pokeball')
                  ? [0, 180, 360, 540, 720, 900]
                  : [0, 180, 360, 540, 720],
                y: [0, -20, 0, -15, 0]
              }}
              transition={{ 
                duration: reward.emoji.includes('pokeball') ? 3 : 2.5,
                times: [0, 0.3, 0.5, 0.7, 0.85, 1],
                ease: "easeInOut"
              }}
              className="mb-6"
            >
              <div className="text-8xl sm:text-9xl">
                <IconDisplay 
                  icon={reward.emoji || '🎁'} 
                  size={144} 
                  category="recompensa"
                  entityType="reward"
                  animate={true}
                  animationType={reward.emoji && typeof reward.emoji === 'string' && reward.emoji.includes('pokeball') ? 'spin' : 'celebration'}
                />
              </div>
            </motion.div>

            {/* Texto de celebración con animación */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5, duration: 0.8 }}
              className="bg-white bg-opacity-95 rounded-2xl p-6 mx-4 max-w-md"
            >
              <motion.h2
                initial={{ scale: 0.8 }}
                animate={{ scale: [0.8, 1.1, 1] }}
                transition={{ delay: 0.8, duration: 0.6 }}
                className="text-2xl sm:text-3xl font-bold text-green-600 mb-3"
              >
                ¡RECOMPENSA CANJEADA! 🎉
              </motion.h2>
              
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 1.2, duration: 0.5 }}
                className="text-xl font-semibold text-gray-800 mb-2"
              >
                {reward.name}
              </motion.p>
              
              <motion.div
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 1.5, duration: 0.5 }}
                className="text-lg text-amber-600 font-bold"
              >
                💸 {reward.cost} fichas gastadas
              </motion.div>
            </motion.div>

            {/* Efectos de partículas/confetti */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="absolute inset-0 pointer-events-none"
            >
              {/* Monedas girando */}
              {[...Array(8)].map((_, i) => (
                <motion.div
                  key={i}
                  initial={{ 
                    scale: 0,
                    x: 0,
                    y: 0,
                    rotate: 0
                  }}
                  animate={{ 
                    scale: [0, 1.5, 0],
                    x: Math.cos(i * Math.PI / 4) * 200,
                    y: Math.sin(i * Math.PI / 4) * 200,
                    rotate: 720
                  }}
                  transition={{ 
                    duration: 2,
                    delay: 0.3 + i * 0.1,
                    ease: "easeOut"
                  }}
                  className="absolute top-1/2 left-1/2 text-4xl"
                  style={{ transform: 'translate(-50%, -50%)' }}
                >
                  🪙
                </motion.div>
              ))}

              {/* Estrellas parpadeantes */}
              {[...Array(12)].map((_, i) => (
                <motion.div
                  key={`star-${i}`}
                  initial={{ 
                    opacity: 0,
                    scale: 0,
                    x: Math.random() * window.innerWidth,
                    y: Math.random() * window.innerHeight
                  }}
                  animate={{ 
                    opacity: [0, 1, 0],
                    scale: [0, 1.5, 0],
                    rotate: 360
                  }}
                  transition={{ 
                    duration: 1.5,
                    delay: 0.5 + Math.random() * 1.5,
                    repeat: 1,
                    ease: "easeInOut"
                  }}
                  className="absolute text-2xl"
                >
                  ⭐
                </motion.div>
              ))}
            </motion.div>

            {/* Cambio de color de fondo animado */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ 
                opacity: [0, 0.3, 0],
                backgroundColor: [
                  'rgba(16, 185, 129, 0)', 
                  'rgba(16, 185, 129, 0.3)', 
                  'rgba(168, 85, 247, 0.3)',
                  'rgba(59, 130, 246, 0.3)',
                  'rgba(16, 185, 129, 0)'
                ]
              }}
              transition={{ 
                duration: 2.5,
                ease: "easeInOut"
              }}
              className="absolute inset-0 pointer-events-none rounded-3xl"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};