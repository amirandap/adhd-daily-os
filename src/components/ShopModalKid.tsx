import { useState, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconDisplay } from "./IconDisplay";
import type { Reward } from "../models";
import { CATEGORY_IDS } from "../constants";

interface TimeSlotCategory {
  id: string;
  name: string;
  emoji: string;
  count: number;
  startHour?: string;
  endHour?: string;
  isActive?: boolean;
}

interface ShopModalKidProps {
  open: boolean;
  onClose: () => void;
  balance: number;
  rewards: Reward[];
  onRedeemRequest: (reward: Reward) => void;
}

// Colores por categoría - vivos y game-style
const categoryColors: Record<string, { bg: string; border: string; glow: string }> = {
  'Actividad': { 
    bg: 'from-blue-400 to-blue-600', 
    border: 'border-blue-700',
    glow: 'shadow-[0_0_12px_3px_rgba(59,130,246,0.5)]'
  },
  'Juego': { 
    bg: 'from-green-400 to-green-600', 
    border: 'border-green-700',
    glow: 'shadow-[0_0_12px_3px_rgba(34,197,94,0.5)]'
  },
  'Privilegio': { 
    bg: 'from-purple-400 to-purple-600', 
    border: 'border-purple-700',
    glow: 'shadow-[0_0_12px_3px_rgba(168,85,247,0.5)]'
  },
  'Experiencia': { 
    bg: 'from-orange-400 to-orange-600', 
    border: 'border-orange-700',
    glow: 'shadow-[0_0_12px_3px_rgba(251,146,60,0.5)]'
  },
  'Gran premio': { 
    bg: 'from-red-400 to-red-600', 
    border: 'border-red-700',
    glow: 'shadow-[0_0_12px_3px_rgba(239,68,68,0.5)]'
  },
};

// Mapear IDs de time_slot a nombres y emojis legibles
function getCategoryInfo(timeSlotId: string): { name: string; emoji: string } {
  // Mapeo para category_ids (MySQL)
  const categoryIdMap: Record<string, { name: string; emoji: string }> = {
    'cerebro-enfocado': { name: 'Cerebro Enfocado', emoji: '🎯' },
    'cuerpo-en-marcha': { name: 'Cuerpo en Marcha', emoji: '☀️' },
    'corazon-tranquilo': { name: 'Corazón Tranquilo', emoji: '🌙' },
    'manos-que-piensan': { name: 'Manos que Piensan', emoji: '🌈' },
    'modo-sueno': { name: 'Modo Sueño', emoji: '💛' },
    'soy-responsable': { name: 'Soy Responsable', emoji: '🏠' },
    'premios': { name: 'Premios', emoji: '💎' },
  };
  
  return categoryIdMap[timeSlotId] || { name: timeSlotId, emoji: '🎯' };
}

// Verificar si un time slot está activo ahora
function isTimeSlotActive(startHour: string, endHour: string): boolean {
  const now = new Date();
  const currentTime = now.getHours() * 60 + now.getMinutes();
  
  const [startH, startM] = startHour.split(':').map(Number);
  const [endH, endM] = endHour.split(':').map(Number);
  
  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;
  
  return currentTime >= startMinutes && currentTime < endMinutes;
}

export function ShopModalKid({
  open,
  onClose,
  balance,
  rewards,
  onRedeemRequest,
}: ShopModalKidProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  // Construir categorías dinámicamente desde los rewards
  const timeSlotCategories = useMemo(() => {
    const categoryMap = new Map<string, TimeSlotCategory>();
    
    rewards.forEach(reward => {
      if (reward.timeSlotId) {
        const existing = categoryMap.get(reward.timeSlotId);
        if (existing) {
          existing.count++;
        } else {
          // Mapear IDs a nombres y emojis legibles
          const categoryInfo = getCategoryInfo(reward.timeSlotId);
          
          // Parsear metadata para obtener startHour y endHour
          let startHour: string | undefined;
          let endHour: string | undefined;
          let isActive = false;
          
          if (reward.timeSlotMetadata) {
            try {
              const metadata = JSON.parse(reward.timeSlotMetadata);
              startHour = metadata.startHour;
              endHour = metadata.endHour;
              
              // Verificar si está activo ahora
              if (startHour && endHour) {
                isActive = isTimeSlotActive(startHour, endHour);
              }
            } catch (error) {
              console.error('Error parsing timeSlotMetadata:', error);
            }
          }
          
          categoryMap.set(reward.timeSlotId, {
            id: reward.timeSlotId,
            name: categoryInfo.name,
            emoji: categoryInfo.emoji,
            count: 1,
            startHour,
            endHour,
            isActive
          });
        }
      }
    });
    
    // Convertir a array y mostrar TODAS las categorías (sin filtrar por hora)
    // El niño puede ver todos los premios organizados por momento del día
    const categories = Array.from(categoryMap.values());
    
    // Hardcode: Premios siempre primero, luego el resto ordenado alfabéticamente
    // Usar category_id de MySQL
    const premiosCategory = categories.find(c => c.id === CATEGORY_IDS.PREMIOS);
    const otherCategories = categories.filter(c => c.id !== CATEGORY_IDS.PREMIOS)
      .sort((a, b) => a.name.localeCompare(b.name));
    
    return premiosCategory ? [premiosCategory, ...otherCategories] : otherCategories;
  }, [rewards]);

  // Obtener IDs de categorías activas
  const activeCategoryIds = useMemo(() => {
    return new Set(timeSlotCategories.map(c => c.id));
  }, [timeSlotCategories]);

  // Filtrar rewards según categoría seleccionada
  const filteredRewards = useMemo(() => {
    let filtered: Reward[];
    
    if (selectedCategory) {
      // Si hay categoría seleccionada, filtrar por ella
      filtered = rewards.filter(r => r.timeSlotId === selectedCategory);
    } else {
      // Si no hay categoría o no hay timeSlotIds, mostrar todos
      filtered = rewards.filter(r => {
        // Si tiene timeSlotId, verificar que esté en categorías activas
        if (r.timeSlotId && activeCategoryIds.size > 0) {
          return activeCategoryIds.has(r.timeSlotId);
        }
        // Si no tiene timeSlotId, mostrar siempre (fallback para rewards sin categoría)
        return true;
      });
    }
    
    // Ordenar de más caros a más baratos (como solicitó el usuario)
    return filtered.sort((a, b) => b.cost - a.cost);
  }, [selectedCategory, rewards, activeCategoryIds]);

  if (!open) return null;

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    setStartX(e.pageX - (scrollContainerRef.current?.offsetLeft || 0));
    setScrollLeft(scrollContainerRef.current?.scrollLeft || 0);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    e.preventDefault();
    const x = e.pageX - (scrollContainerRef.current?.offsetLeft || 0);
    const walk = (x - startX) * 2;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollLeft = scrollLeft - walk;
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleMouseLeave = () => {
    setIsDragging(false);
  };

  // Scroll arrows for carousel
  const scrollByAmount = (direction: 'left' | 'right') => {
    if (scrollContainerRef.current) {
      const amount = direction === 'left' ? -300 : 300;
      scrollContainerRef.current.scrollBy({ left: amount, behavior: 'smooth' });
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-br from-blue-900 to-purple-900"
        data-section="shop-modal-kid"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.8, opacity: 0 }}
          className="w-full h-full flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* HEADER - Estilo HUD/Game */}
          <div data-section="shop-header" className="flex items-center justify-between p-3 sm:p-4">
            {/* Título tipo cartoon */}
            <div className="flex items-center gap-3">
              <span className="text-5xl sm:text-6xl">🏪</span>
              <h2 className="text-4xl sm:text-5xl font-black text-white drop-shadow-[0_4px_8px_rgba(0,0,0,0.8)]"
                  style={{ 
                    textShadow: '3px 3px 0 #000, -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000',
                    fontFamily: 'Comic Sans MS, cursive'
                  }}>
                TIENDA
              </h2>
            </div>

            {/* Saldo en cápsula brillante */}
            <div className="flex items-center gap-2 bg-gradient-to-r from-yellow-400 to-amber-500 rounded-full px-5 py-2 sm:px-6 sm:py-3 border-4 border-yellow-600 shadow-lg">
              <span className="text-3xl sm:text-4xl">🪙</span>
              <span className="text-3xl sm:text-4xl font-black text-white tabular-nums drop-shadow-md">
                {balance}
              </span>
            </div>

            {/* Botón cerrar - Solo emoji */}
            <motion.button
              onClick={onClose}
              whileHover={{ scale: 1.1, rotate: 90 }}
              whileTap={{ scale: 0.9 }}
              className="text-4xl sm:text-5xl hover:drop-shadow-xl transition-all"
              aria-label="Cerrar tienda"
            >
              ❌
            </motion.button>
          </div>

          {/* FILTROS POR CATEGORÍA */}
          <div data-section="shop-filters" className="px-4 sm:px-8 mb-3">
            <div className="flex gap-2 sm:gap-3 overflow-x-auto pb-2" style={{ scrollbarWidth: 'none' }}>
              {/* Botón "Todos" */}
              <motion.button
                onClick={() => setSelectedCategory(null)}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className={`
                  flex items-center gap-2 px-4 sm:px-6 py-2 sm:py-3 rounded-2xl font-black text-lg sm:text-xl
                  border-4 transition-all whitespace-nowrap
                  ${selectedCategory === null
                    ? 'bg-gradient-to-r from-purple-500 to-pink-500 border-purple-700 text-white shadow-lg'
                    : 'bg-white/20 border-white/30 text-white hover:bg-white/30'
                  }
                `}
              >
                <span className="text-2xl sm:text-3xl">✨</span>
                <span>Todos</span>
                <span className="bg-white/30 px-2 py-1 rounded-lg text-sm">
                  {rewards.filter(r => r.timeSlotId && activeCategoryIds.has(r.timeSlotId)).length}
                </span>
              </motion.button>

              {/* Botones de categorías */}
              {timeSlotCategories.map((category) => (
                <motion.button
                  key={category.id}
                  onClick={() => setSelectedCategory(category.id)}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  className={`
                    relative flex items-center gap-2 px-4 sm:px-6 py-2 sm:py-3 rounded-2xl font-black text-lg sm:text-xl
                    border-4 transition-all whitespace-nowrap
                    ${selectedCategory === category.id
                      ? 'bg-gradient-to-r from-blue-500 to-cyan-500 border-blue-700 text-white shadow-lg'
                      : 'bg-white/20 border-white/30 text-white hover:bg-white/30'
                    }
                  `}
                >
                  <span className="text-2xl sm:text-3xl">{category.emoji}</span>
                  <span>{category.name}</span>
                  <span className="bg-white/30 px-2 py-1 rounded-lg text-sm">
                    {category.count}
                  </span>
                </motion.button>
              ))}
            </div>
          </div>

          {/* CARRUSEL CON FLECHAS — 2 filas, ancho completo del viewport */}
          <div data-section="shop-carousel" className="flex-1 relative flex items-center min-h-0">
            {/* Flecha izquierda */}
            <motion.button
              onClick={() => scrollByAmount('left')}
              whileHover={{ scale: 1.2 }}
              whileTap={{ scale: 0.9 }}
              className="flex-shrink-0 z-10 w-12 sm:w-16 h-full flex items-center justify-center bg-gradient-to-r from-black/40 to-transparent hover:from-black/60"
              aria-label="Scroll izquierda"
            >
              <ChevronLeft className="w-8 h-8 sm:w-10 sm:h-10 text-white drop-shadow-lg" />
            </motion.button>

            <div 
              ref={scrollContainerRef}
              className="flex-1 overflow-x-auto overflow-y-hidden h-full"
              style={{ 
                scrollbarWidth: 'none',
                msOverflowStyle: 'none',
                WebkitOverflowScrolling: 'touch'
              }}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseLeave}
            >
              {filteredRewards.length === 0 ? (
                <div className="flex items-center justify-center h-full">
                  <div className="text-center">
                    <div className="text-8xl mb-4">😢</div>
                    <p className="text-3xl font-black text-white">
                      No hay premios en esta categoría
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-rows-2 grid-flow-col gap-4 sm:gap-6 h-full p-4 sm:p-6 auto-cols-[clamp(140px,18vw,220px)]">
                  {filteredRewards.map((reward) => {
                    const isFree = reward.cost === 0;
                    const canAfford = isFree || balance >= reward.cost;
                    const coinsNeeded = Math.max(0, reward.cost - balance);
                    const isAvailable = canAfford;
                    const colors = categoryColors[reward.rewardTypeId || 'Actividad'] || categoryColors['Actividad'];
                    
                    return (
                      <motion.button
                        key={reward.id}
                        onClick={() => isAvailable && onRedeemRequest(reward)}
                        disabled={!isAvailable}
                        whileHover={isAvailable ? { scale: 1.05, y: -4 } : {}}
                        whileTap={isAvailable ? { scale: 0.95 } : {}}
                        className={`
                          relative flex flex-col items-center justify-between 
                          rounded-3xl p-3 sm:p-4 text-center
                          bg-gradient-to-br ${colors.bg}
                          shadow-2xl border-4 ${colors.border}
                          transition-all duration-300
                          ${isAvailable ? `${colors.glow} cursor-pointer` : 'opacity-60 cursor-not-allowed grayscale'}
                        `}
                        aria-label={
                          isFree 
                            ? `${reward.name}, actividad gratis` 
                            : `${reward.name}, cuesta ${reward.cost} fichas${!canAfford ? `, te faltan ${coinsNeeded} fichas` : ''}`
                        }
                      >
                        {/* Candado solo si no tiene monedas suficientes */}
                        {!canAfford && (
                          <motion.div 
                            className="absolute -top-2 -right-2 text-4xl z-10"
                            animate={{ rotate: [0, -10, 10, -10, 0] }}
                            transition={{ repeat: Infinity, duration: 2 }}
                          >
                            🔒
                          </motion.div>
                        )}

                        {/* Brillo disponible */}
                        {canAfford && (
                          <motion.div
                            className="absolute -top-1 -right-1 text-3xl"
                            animate={{ scale: [1, 1.2, 1], rotate: [0, 15, 0] }}
                            transition={{ repeat: Infinity, duration: 1.5 }}
                          >
                            ✨
                          </motion.div>
                        )}

                        {/* Ícono principal */}
                        <div className="flex-1 flex items-center justify-center mb-2">
                          <div className="text-6xl sm:text-7xl">
                            <IconDisplay icon={reward.emoji} category={reward.rewardTypeId} size={72} entityType="reward" />
                          </div>
                        </div>

                        {/* Nombre */}
                        <div className="text-base sm:text-lg font-black text-white drop-shadow-md mb-2 uppercase leading-tight line-clamp-2">
                          {reward.name}
                        </div>

                        {/* Precio o GRATIS */}
                        {reward.cost === 0 ? (
                          <div className="flex items-center justify-center gap-1 bg-green-400/90 rounded-2xl px-3 py-2 border-3 border-green-600">
                            <span className="text-2xl">🎁</span>
                            <span className="text-lg font-black text-green-900 uppercase">GRATIS</span>
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-1 bg-yellow-400/90 rounded-2xl px-3 py-2 border-3 border-yellow-600">
                            <span className="text-2xl">🪙</span>
                            <span className="text-2xl font-black text-yellow-900 tabular-nums">{reward.cost}</span>
                          </div>
                        )}

                        {/* Badge "Te faltan X" — light background for readability */}
                        {!canAfford && (
                          <motion.div
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="absolute -bottom-8 left-1/2 transform -translate-x-1/2 
                                       bg-amber-100 text-amber-800 border-2 border-amber-300
                                       px-3 py-1 rounded-xl text-xs sm:text-sm font-bold
                                       whitespace-nowrap shadow-lg"
                          >
                            Te faltan {coinsNeeded} 🪙
                          </motion.div>
                        )}
                      </motion.button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Flecha derecha */}
            <motion.button
              onClick={() => scrollByAmount('right')}
              whileHover={{ scale: 1.2 }}
              whileTap={{ scale: 0.9 }}
              className="flex-shrink-0 z-10 w-12 sm:w-16 h-full flex items-center justify-center bg-gradient-to-l from-black/40 to-transparent hover:from-black/60"
              aria-label="Scroll derecha"
            >
              <ChevronRight className="w-8 h-8 sm:w-10 sm:h-10 text-white drop-shadow-lg" />
            </motion.button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
