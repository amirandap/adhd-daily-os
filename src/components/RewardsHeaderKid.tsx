import { useRef, useCallback } from "react";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconDisplay } from "./IconDisplay";
import type { Reward } from "../models/interfaces";

interface RewardsHeaderKidProps {
  rewards: Reward[];
  totalCoins: number;
  onRewardClick: (reward: Reward) => void;
  onShopClick?: () => void;
}

// Colores por categoría - mismo estilo que ShopModalKid
const categoryColors: Record<string, { bg: string; border: string; glow: string }> = {
  'Actividad': { 
    bg: 'from-blue-400 to-blue-500', 
    border: 'border-blue-600',
    glow: 'shadow-[0_0_12px_3px_rgba(59,130,246,0.6)]'
  },
  'Juego': { 
    bg: 'from-green-400 to-green-500', 
    border: 'border-green-600',
    glow: 'shadow-[0_0_12px_3px_rgba(34,197,94,0.6)]'
  },
  'Privilegio': { 
    bg: 'from-purple-400 to-purple-500', 
    border: 'border-purple-600',
    glow: 'shadow-[0_0_12px_3px_rgba(168,85,247,0.6)]'
  },
  'Experiencia': { 
    bg: 'from-orange-400 to-orange-500', 
    border: 'border-orange-600',
    glow: 'shadow-[0_0_12px_3px_rgba(251,146,60,0.6)]'
  },
  'Gran premio': { 
    bg: 'from-red-400 to-red-500', 
    border: 'border-red-600',
    glow: 'shadow-[0_0_12px_3px_rgba(239,68,68,0.6)]'
  },
};

export function RewardsHeaderKid({
  rewards,
  totalCoins,
  onRewardClick,
  onShopClick,
}: RewardsHeaderKidProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Separar TODOS los premios desbloqueados y bloqueados
  const unlockedRewards = rewards.filter(r => totalCoins >= r.cost);
  const lockedRewards = rewards.filter(r => totalCoins < r.cost);
  
  // Todos los premios ordenados para el carousel completo
  const allRewards = [...unlockedRewards, ...lockedRewards];

  const scrollByAmount = useCallback((direction: 'left' | 'right') => {
    if (scrollRef.current) {
      const amount = direction === 'left' ? -160 : 160;
      scrollRef.current.scrollBy({ left: amount, behavior: 'smooth' });
    }
  }, []);
  
  return (
    <div data-section="rewards-header-carousel" className="flex items-center gap-1 sm:gap-2 w-full">
      {/* Arrow left */}
      {allRewards.length > 3 && (
        <motion.button
          onClick={() => scrollByAmount('left')}
          whileHover={{ scale: 1.2 }}
          whileTap={{ scale: 0.8 }}
          className="flex-shrink-0 w-6 h-6 sm:w-8 sm:h-8 flex items-center justify-center rounded-full bg-white/30 hover:bg-white/50 transition-colors"
          aria-label="Scroll izquierda"
        >
          <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
        </motion.button>
      )}

      {/* Carousel de premios scrolleable — adapts to available width */}
      <div className="relative flex-1 min-w-0">
        <div className="bg-white/20 backdrop-blur-sm rounded-2xl p-1.5 sm:p-2 shadow-inner relative">
          {/* Gradiente fade a la derecha */}
          {allRewards.length > 5 && (
            <div className="absolute right-0 top-0 bottom-0 w-12 bg-gradient-to-l from-white/40 to-transparent pointer-events-none z-10 rounded-r-2xl"></div>
          )}
          
          <div ref={scrollRef} className="flex gap-2 sm:gap-3 overflow-x-auto scrollbar-hide relative">
            {allRewards.map((reward) => {
              const canAfford = totalCoins >= reward.cost;
              const coinsNeeded = reward.cost - totalCoins;
              const colors = categoryColors[reward.rewardTypeId || 'Actividad'] || categoryColors['Actividad'];
              
              return (
                <motion.button
                  key={reward.id}
                  onClick={() => onRewardClick(reward)}
                  whileHover={canAfford ? { scale: 1.15, y: -4 } : { scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  className={`
                    relative flex flex-col items-center justify-between flex-shrink-0
                    w-14 h-18 sm:w-18 sm:h-22 rounded-2xl p-1.5 sm:p-2
                    bg-gradient-to-br ${colors.bg}
                    border-3 ${colors.border}
                    transition-all duration-300 cursor-pointer
                    ${canAfford ? colors.glow : 'opacity-70 shadow-md'}
                  `}
                  aria-label={`${reward.name}, cuesta ${reward.cost} fichas${!canAfford ? `, te faltan ${coinsNeeded} fichas` : ''}`}
                >
                  {/* Candado si está bloqueado */}
                  {!canAfford && (
                    <motion.div 
                      className="absolute -top-1 -right-1 text-sm sm:text-lg"
                      animate={{ rotate: [0, -10, 10, -10, 0] }}
                      transition={{ repeat: Infinity, duration: 2 }}
                    >
                      🔒
                    </motion.div>
                  )}

                  {/* Brillo disponible */}
                  {canAfford && (
                    <motion.div
                      className="absolute -top-1 -right-1 text-sm sm:text-lg"
                      animate={{ scale: [1, 1.3, 1], rotate: [0, 20, 0] }}
                      transition={{ repeat: Infinity, duration: 1.5 }}
                    >
                      ✨
                    </motion.div>
                  )}

                  {/* Emoji */}
                  <div className="flex-1 flex items-center justify-center">
                    <div className="text-xl sm:text-2xl">
                      <IconDisplay icon={reward.emoji} category={reward.rewardTypeId} size={24} entityType="reward" />
                    </div>
                  </div>

                  {/* Precio */}
                  <div className="flex items-center justify-center gap-0.5 bg-yellow-400/90 rounded-lg px-1 py-0.5 border-2 border-yellow-600">
                    <span className="text-[10px] sm:text-xs">🪙</span>
                    <span className="text-[10px] sm:text-xs font-black text-yellow-900 tabular-nums">
                      {reward.cost}
                    </span>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Arrow right */}
      {allRewards.length > 3 && (
        <motion.button
          onClick={() => scrollByAmount('right')}
          whileHover={{ scale: 1.2 }}
          whileTap={{ scale: 0.8 }}
          className="flex-shrink-0 w-6 h-6 sm:w-8 sm:h-8 flex items-center justify-center rounded-full bg-white/30 hover:bg-white/50 transition-colors"
          aria-label="Scroll derecha"
        >
          <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
        </motion.button>
      )}

      {/* Separador vertical */}
      {onShopClick && (
        <div className="h-16 sm:h-20 w-0.5 bg-white/40 rounded-full flex-shrink-0"></div>
      )}

      {/* Tarjeta de TIENDA fija */}
      {onShopClick && (
        <motion.button
          onClick={onShopClick}
          whileHover={{ scale: 1.15, y: -4, rotate: 5 }}
          whileTap={{ scale: 0.95 }}
          className={`
            relative flex flex-col items-center justify-center flex-shrink-0
            w-14 h-18 sm:w-18 sm:h-22 rounded-2xl p-1.5
            bg-gradient-to-br from-purple-500 to-pink-500
            border-3 border-white
            transition-all duration-300 cursor-pointer
            shadow-lg
          `}
          style={{ fontFamily: 'Comic Sans MS, cursive' }}
          aria-label="Abrir tienda Chichi"
        >
          <motion.div
            className="absolute -top-1 -right-1 text-sm sm:text-lg"
            animate={{ scale: [1, 1.4, 1], rotate: [0, 360] }}
            transition={{ repeat: Infinity, duration: 2 }}
          >
            🎮
          </motion.div>

          <div className="flex-1 flex items-center justify-center">
            <div className="text-xl sm:text-2xl">🏪</div>
          </div>

          <div className="text-[7px] sm:text-[9px] font-black text-white tracking-wide">
            TIENDA
          </div>
        </motion.button>
      )}
    </div>
  );
}
