import { motion } from "framer-motion";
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
  // Separar TODOS los premios desbloqueados y bloqueados
  const unlockedRewards = rewards.filter(r => totalCoins >= r.cost);
  const lockedRewards = rewards.filter(r => totalCoins < r.cost);
  
  // Todos los premios ordenados para el carousel completo
  const allRewards = [...unlockedRewards, ...lockedRewards];
  
  return (
    <div className="flex items-center gap-2 sm:gap-3">
      {/* Carousel de premios scrolleable */}
      <div className="relative flex-1">
        {/* Contenedor con fondo para mejor contraste */}
        <div className="bg-white/20 backdrop-blur-sm rounded-2xl p-2 shadow-inner relative">
          {/* Gradiente fade a la derecha - indica scroll */}
          {allRewards.length > 5 && (
            <div className="absolute right-0 top-0 bottom-0 w-16 bg-gradient-to-l from-white/40 to-transparent pointer-events-none z-10 rounded-r-2xl"></div>
          )}
          
          <div className="flex gap-2 sm:gap-3 overflow-x-auto scrollbar-hide max-w-[280px] sm:max-w-[360px] relative">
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
                w-16 h-20 sm:w-20 sm:h-24 rounded-2xl p-2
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
                  className="absolute -top-1 -right-1 text-lg sm:text-xl"
                  animate={{ rotate: [0, -10, 10, -10, 0] }}
                  transition={{ repeat: Infinity, duration: 2 }}
                >
                  🔒
                </motion.div>
              )}

              {/* Brillo disponible */}
              {canAfford && (
                <motion.div
                  className="absolute -top-1 -right-1 text-lg sm:text-xl"
                  animate={{ 
                    scale: [1, 1.3, 1],
                    rotate: [0, 20, 0]
                  }}
                  transition={{ repeat: Infinity, duration: 1.5 }}
                >
                  ✨
                </motion.div>
              )}

              {/* Emoji grande */}
              <div className="flex-1 flex items-center justify-center">
                <div className="text-2xl sm:text-3xl">
                  <IconDisplay icon={reward.emoji} category={reward.rewardTypeId} size={28} entityType="reward" />
                </div>
              </div>

              {/* Precio */}
              <div className="flex items-center justify-center gap-1 bg-yellow-400/90 rounded-lg px-1.5 py-0.5 border-2 border-yellow-600">
                <span className="text-xs sm:text-sm">🪙</span>
                <span className="text-xs sm:text-sm font-black text-yellow-900 tabular-nums">
                  {reward.cost}
                </span>
              </div>
            </motion.button>
          );
        })}
          </div>
        </div>
        
        {/* Indicador de scroll - Flecha animada a la derecha */}
        {allRewards.length > 5 && (
          <motion.div
            className="absolute -right-2 top-1/2 -translate-y-1/2 text-2xl pointer-events-none"
            animate={{ x: [0, 5, 0] }}
            transition={{ repeat: Infinity, duration: 1.5 }}
          >
            👉
          </motion.div>
        )}
      </div>

      {/* Separador vertical */}
      {onShopClick && (
        <div className="h-20 sm:h-24 w-0.5 bg-white/40 rounded-full flex-shrink-0"></div>
      )}

      {/* Tarjeta de TIENDA fija (no scrollea) */}
      {onShopClick && (
        <motion.button
          onClick={onShopClick}
          whileHover={{ scale: 1.15, y: -4, rotate: 5 }}
          whileTap={{ scale: 0.95 }}
          className={`
            relative flex flex-col items-center justify-center flex-shrink-0
            w-16 h-20 sm:w-20 sm:h-24 rounded-2xl p-2
            bg-gradient-to-br from-purple-500 to-pink-500
            border-3 border-white
            transition-all duration-300 cursor-pointer
            shadow-lg
          `}
          style={{ fontFamily: 'Comic Sans MS, cursive' }}
          aria-label="Abrir tienda Chichi"
        >
          {/* Brillo animado permanente */}
          <motion.div
            className="absolute -top-1 -right-1 text-lg sm:text-xl"
            animate={{ 
              scale: [1, 1.4, 1],
              rotate: [0, 360]
            }}
            transition={{ repeat: Infinity, duration: 2 }}
          >
            🎮
          </motion.div>

          {/* Emoji de tienda */}
          <div className="flex-1 flex items-center justify-center">
            <div className="text-2xl sm:text-3xl">
              🏪
            </div>
          </div>

          {/* Texto "TIENDA" */}
          <div className="text-[8px] sm:text-[10px] font-black text-white tracking-wide">
            TIENDA
          </div>
        </motion.button>
      )}
    </div>
  );
}
