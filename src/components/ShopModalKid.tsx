import { useState, useMemo, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { RewardCarousel } from "./RewardCarousel";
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
  allowedCategoryIds?: string[];
  title?: string;
  closeLabel?: string;
  closing?: boolean;
  error?: string | null;
}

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
    'weekly-rewards': { name: 'Premios Semanales', emoji: '🌟' },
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
  allowedCategoryIds,
  title = 'TIENDA',
  closeLabel,
  closing = false,
  error,
}: ShopModalKidProps) {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement;
    closeButtonRef.current?.focus();
    return () => {
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) previouslyFocused.focus();
    };
  }, [open]);
  // Scope before building filters: "Todos" includes only this routine window.
  // An empty allow-list grants no categories; uncategorized rewards stay hidden.
  const scopedRewards = useMemo(() => allowedCategoryIds === undefined
    ? rewards
    : rewards.filter(reward => !!reward.timeSlotId && allowedCategoryIds.includes(reward.timeSlotId)),
  [rewards, allowedCategoryIds]);
  const effectiveCategory = scopedRewards.some(reward => reward.timeSlotId === selectedCategory)
    ? selectedCategory : null;

  // Construir categorías dinámicamente desde los rewards
  const timeSlotCategories = useMemo(() => {
    const categoryMap = new Map<string, TimeSlotCategory>();
    
    scopedRewards.forEach(reward => {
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
    
    // Premios first, weekly-rewards second, then alphabetical
    const premiosCategory = categories.find(c => c.id === CATEGORY_IDS.PREMIOS);
    const weeklyCategory = categories.find(c => c.id === CATEGORY_IDS.WEEKLY_REWARDS);
    const otherCategories = categories
      .filter(c => c.id !== CATEGORY_IDS.PREMIOS && c.id !== CATEGORY_IDS.WEEKLY_REWARDS)
      .sort((a, b) => a.name.localeCompare(b.name));
    
    const ordered = [];
    if (premiosCategory) ordered.push(premiosCategory);
    if (weeklyCategory) ordered.push(weeklyCategory);
    ordered.push(...otherCategories);
    return ordered;
  }, [scopedRewards]);

  // Obtener IDs de categorías activas
  const activeCategoryIds = useMemo(() => {
    return new Set(timeSlotCategories.map(c => c.id));
  }, [timeSlotCategories]);

  // Filtrar rewards según categoría seleccionada
  const filteredRewards = useMemo(() => {
    let filtered: Reward[];
    
    if (effectiveCategory) {
      // Si hay categoría seleccionada, filtrar por ella
      filtered = scopedRewards.filter(r => r.timeSlotId === effectiveCategory);
    } else {
      // Si no hay categoría o no hay timeSlotIds, mostrar todos
      filtered = scopedRewards.filter(r => {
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
  }, [effectiveCategory, scopedRewards, activeCategoryIds]);

  if (!open) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-modal flex items-center justify-center bg-gradient-to-br from-blue-900 to-purple-900"
        data-section="shop-modal-kid"
        onClick={() => !closing && onClose()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="kid-shop-title"
      >
        <motion.div
          ref={dialogRef}
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.8, opacity: 0 }}
          className="w-full h-full flex flex-col"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={event => {
            if (event.key === 'Escape' && !closing) {
              event.preventDefault();
              onClose();
            }
            if (event.key !== 'Tab') return;
            const buttons = dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
            if (!buttons?.length) return;
            const first = buttons[0];
            const last = buttons[buttons.length - 1];
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault(); last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault(); first.focus();
            }
          }}
        >
          {/* HEADER - Estilo HUD/Game */}
          <div data-section="shop-header" className="flex items-center justify-between p-3 sm:p-4 gap-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
            {/* Título tipo cartoon */}
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <span aria-hidden="true" className="hidden sm:inline text-5xl sm:text-6xl">🏪</span>
              <h2 id="kid-shop-title" className="min-w-0 truncate font-display text-2xl sm:text-4xl font-black text-white drop-shadow-[0_4px_8px_rgba(0,0,0,0.8)]"
                  style={{ 
                    textShadow: '3px 3px 0 #000, -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000'
                  }}>
                {title}
              </h2>
            </div>

            {/* Saldo en cápsula brillante */}
            <div className="flex items-center gap-2 bg-gradient-to-r from-yellow-400 to-amber-500 rounded-full px-3 py-1.5 sm:px-6 sm:py-3 border-2 sm:border-4 border-yellow-600 shadow-lg shrink-0">
              <span aria-hidden="true" className="text-2xl sm:text-4xl">🪙</span>
              <span className="text-2xl sm:text-4xl font-black text-amber-950 tabular-nums">
                {balance}
              </span>
            </div>

            {/* Botón cerrar - flex-shrink-0 garantiza visibilidad en móvil */}
            <motion.button
              ref={closeButtonRef}
              onClick={onClose}
              disabled={closing}
              whileTap={{ scale: 0.9 }}
              className="flex-shrink-0 w-11 h-11 sm:w-14 sm:h-14 flex items-center justify-center rounded-full bg-red-500 border-4 border-red-700 shadow-lg text-white text-2xl sm:text-3xl hover:bg-red-400 transition-colors"
              aria-label={closeLabel || 'Cerrar tienda'}
            >
              ✕
            </motion.button>
          </div>

          {/* FILTROS POR CATEGORÍA */}
          {timeSlotCategories.length > 1 && <div data-section="shop-filters" className="px-4 sm:px-8 mb-3">
            <div
              className="flex gap-2 sm:gap-3 overflow-x-auto pb-2 pr-8"
              style={{
                scrollbarWidth: 'none',
                maskImage: 'linear-gradient(to right, black calc(100% - 32px), transparent)',
                WebkitMaskImage: 'linear-gradient(to right, black calc(100% - 32px), transparent)',
              }}
            >
              {/* Botón "Todos" */}
              <motion.button
                onClick={() => setSelectedCategory(null)}
                whileTap={{ scale: 0.95 }}
                className={`
                  flex items-center gap-2 px-4 sm:px-6 py-2 sm:py-3 rounded-2xl font-black text-lg sm:text-xl
                  border-4 transition-all whitespace-nowrap
                  ${effectiveCategory === null
                    ? 'bg-gradient-to-r from-purple-500 to-pink-500 border-purple-700 text-white shadow-lg'
                    : 'bg-white/20 border-white/30 text-white hover:bg-white/30'
                  }
                `}
              >
                <span className="text-2xl sm:text-3xl">✨</span>
                <span>Todos</span>
                <span className="bg-white/30 px-2 py-1 rounded-lg text-sm">
                  {scopedRewards.length}
                </span>
              </motion.button>

              {/* Botones de categorías */}
              {timeSlotCategories.map((category) => (
                <motion.button
                  key={category.id}
                  onClick={() => setSelectedCategory(category.id)}
                    whileTap={{ scale: 0.95 }}
                  className={`
                    relative flex items-center gap-2 px-4 sm:px-6 py-2 sm:py-3 rounded-2xl font-black text-lg sm:text-xl
                    border-4 transition-all whitespace-nowrap
                    ${effectiveCategory === category.id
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
          </div>}

          {error && <p role="alert" className="mx-4 mb-3 rounded-xl bg-red-100 p-3 text-center text-red-900">{error}</p>}

          {/* CARRUSEL CON FLECHAS — 2 filas, powered by Embla */}
          <div data-section="shop-carousel" className="flex-1 min-h-0 overflow-y-auto px-2 sm:px-4">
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
              <RewardCarousel
                rewards={filteredRewards}
                balance={balance}
                onRewardClick={reward => { if (!closing) onRedeemRequest(reward); }}
                rows={2}
                size="full"
                showIcon
                showText
                showPrice
                dataSection="shop-reward-carousel"
              />
            )}
          </div>
          {closeLabel && <div className="shrink-0 px-4 py-3 sm:px-8">
            <button type="button" onClick={onClose} disabled={closing} className="min-h-12 w-full rounded-2xl border-2 border-white/40 bg-white/20 px-5 py-3 text-lg font-bold text-white hover:bg-white/30 focus-visible:outline focus-visible:outline-4 focus-visible:outline-white disabled:opacity-50">{closing ? 'Un momento…' : closeLabel}</button>
          </div>}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
