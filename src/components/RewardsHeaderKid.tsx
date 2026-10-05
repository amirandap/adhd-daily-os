import { motion } from "framer-motion";
import { RewardCarousel } from "./RewardCarousel";
import type { Reward } from "../models/interfaces";

interface RewardsHeaderKidProps {
  rewards: Reward[];
  totalCoins: number;
  onRewardClick: (reward: Reward) => void;
  onShopClick?: () => void;
}

// Category colors now live in RewardCarousel — no duplication needed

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
    <div data-section="rewards-header-carousel" className="flex items-center gap-1 sm:gap-2 w-full">
      {/* Tarjeta de TIENDA fija — antes del carousel */}
      {onShopClick && (
        <motion.button
          onClick={onShopClick}
          whileHover={{ scale: 1.15, y: -4, rotate: 5 }}
          whileTap={{ scale: 0.95 }}
          className={`
            relative flex flex-col items-center justify-center flex-shrink-0
            w-16 h-20 sm:w-[4.5rem] sm:h-[5.5rem] rounded-2xl p-1.5
            bg-gradient-to-br from-purple-500 to-pink-500
            border-2 border-white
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

          <div className="text-[10px] sm:text-xs font-black text-white tracking-wide">
            TIENDA
          </div>
        </motion.button>
      )}

      {/* Separador vertical */}
      {onShopClick && (
        <div className="h-16 sm:h-[4.5rem] w-0.5 bg-white/40 rounded-full flex-shrink-0"></div>
      )}

      {/* Carousel de premios via RewardCarousel */}
      <div className="relative flex-1 min-w-0">
        <div className="bg-white/20 backdrop-blur-sm rounded-2xl p-1.5 sm:p-2 shadow-inner">
          <RewardCarousel
            rewards={allRewards}
            balance={totalCoins}
            onRewardClick={onRewardClick}
            rows={1}
            size="compact"
            showIcon
            showText={false}
            showPrice
            categoryIds={['premios', 'weekly-rewards']}
            dataSection="rewards-header-reward-carousel"
          />
        </div>
      </div>
    </div>
  );
}
