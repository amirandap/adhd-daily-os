import { motion, AnimatePresence } from 'framer-motion';
import { memo, useState, useEffect, useRef } from 'react';
import { 
  normalizeSkill
} from '../utils/skillColors';
import { fixMojibake } from '../utils/textEncoding';
import { soundPlayer } from '../utils/sounds';
import { useTaskOverride } from '../hooks/useTaskOverride';
import { useTaskConsistency } from '../hooks/queries/useConsistency';
import { PasswordModal } from './PasswordModal';
import { IconDisplay } from './IconDisplay';
import type { FC } from 'react';
import type { Task } from '../models';
import { Logger } from '../utils/logger';

type CardVariant = 'routine' | 'incentive';

interface UniversalTaskCardProps {
  task: Task;
  isAvailable: boolean;
  isOverdue: boolean;
  onClick: () => void;
  index: number;
  variant?: CardVariant; // 'routine' por defecto, 'incentive' para tamaño reducido
  rouletteMultiplier?: number; // Si > 1, esta tarea fue elegida por la ruleta del día
  rouletteCompleted?: boolean; // Si true, ya se reclamó el bonus 3× hoy
}

// Campos de `task` que esta tarjeta realmente renderiza. Comparar solo estos
// permite filtrar el re-render aunque el padre reconstruya el objeto.
const areTasksEqual = (a: Task, b: Task): boolean =>
  a.id === b.id &&
  a.name === b.name &&
  a.emoji === b.emoji &&
  a.coins === b.coins &&
  a.skillId === b.skillId &&
  a.priceTrend === b.priceTrend &&
  a.completed === b.completed &&
  a.displayOrder === b.displayOrder;

const arePropsEqual = (
  prev: UniversalTaskCardProps,
  next: UniversalTaskCardProps
): boolean =>
  prev.onClick === next.onClick &&
  prev.index === next.index &&
  prev.variant === next.variant &&
  prev.isAvailable === next.isAvailable &&
  prev.isOverdue === next.isOverdue &&
  prev.rouletteMultiplier === next.rouletteMultiplier &&
  prev.rouletteCompleted === next.rouletteCompleted &&
  areTasksEqual(prev.task, next.task);

// Frases motivacionales para el momento de celebración (toast temporal)
const getCelebrationPhrase = (skill: string): string => {
  const skillNormalized = normalizeSkill(skill);
  
  const phrases = {
    'higiene': [
      "¡Excelente, Chichi! ✨",
      "¡Papá vio tu esfuerzo! 🎯",
      "¡Qué tranquilo lo hiciste! 🌟"
    ],
    'orden': [
      "¡Genial ordenando! ⭐",
      "¡Perfecto, Chichi! 🏠",
      "¡Qué bien organizas! 📦"
    ],
    'responsabilidad': [
      "¡Súper responsable! 👏",
      "¡Papá está orgulloso! 💝",
      "¡Eres increíble! 🚀"
    ],
    'creatividad': [
      "¡Qué creativo! 🎨",
      "¡Tu imaginación brilla! ✨",
      "¡Fantástico trabajo! 🌈"
    ],
    'ejercicio': [
      "¡Tienes superpoderes! 💪",
      "¡Qué energía! ⚡",
      "¡Excelente movimiento! 🏃‍♂️"
    ],
    'incentivos': [
      "¡Bien ganado! 🎉",
      "¡Te lo mereces! 🌟",
      "¡Excelente trabajo! ⭐"
    ]
  };
  
  const skillPhrases = phrases[skillNormalized as keyof typeof phrases] || phrases['responsabilidad'];
  return skillPhrases[Math.floor(Math.random() * skillPhrases.length)];
};

// Convertir nombres negativos a positivos.
// Defensa: aunque el tipo diga `string`, en runtime el nombre puede llegar
// undefined/null (dato parcial de la API, o un objeto de tarea mal construido).
// Antes eso reventaba en `.toLowerCase()` y tumbaba toda la app vía ErrorBoundary.
const getPositiveTaskName = (name: string | null | undefined): string => {
  if (!name) return '';
  const positiveTransformations: Record<string, string> = {
    'sin berrinches': 'tranquilo y feliz',
    'sin gritar': 'con voz suave',
    'sin llorar': 'siendo valiente',
    'no pelear': 'siendo amable',
    'no tirar': 'cuidando las cosas',
    'sin ensuciar': 'manteniéndolo limpio'
  };
  
  let positiveName = name.toLowerCase();
  
  Object.entries(positiveTransformations).forEach(([negative, positive]) => {
    if (positiveName.includes(negative)) {
      positiveName = positiveName.replace(negative, positive);
    }
  });
  
  return positiveName.charAt(0).toUpperCase() + positiveName.slice(1);
};

// Colores por categoría según especificación
const getCategoryColor = (skill: string): string => {
  const skillNormalized = normalizeSkill(skill);
  
  const categoryColors = {
    'higiene': 'border-purple-300 bg-purple-50', // 💜 Lavanda
    'orden': 'border-blue-300 bg-blue-50',       // 🩵 Azul claro
    'responsabilidad': 'border-green-300 bg-green-50', // 💚 Verde menta
    'creatividad': 'border-yellow-300 bg-yellow-50',   // 💛 Amarillo pastel
    'ejercicio': 'border-pink-300 bg-pink-50',    // 🩷 Rosa cálido
    'incentivos': 'border-orange-300 bg-orange-50' // 🧡 Naranja para incentivos
  };
  
  return categoryColors[skillNormalized as keyof typeof categoryColors] || categoryColors['responsabilidad'];
};

// Configuración de estilos por variante
const getVariantStyles = (variant: CardVariant) => {
  const styles = {
    routine: {
      iconDisplaySize: 52,
      titleSize: 'clamp(0.8rem, 1.5vw, 0.95rem)',
      buttonSize: 'clamp(2.5rem, 6vw, 3rem)',
      coinTextSize: '40',
    },
    incentive: {
      iconDisplaySize: 36,
      titleSize: '0.85rem',
      buttonSize: 'clamp(2.5rem, 5.5vw, 2.8rem)',
      coinTextSize: '38',
    }
  };
  return styles[variant];
};

export const UniversalTaskCard: FC<UniversalTaskCardProps> = memo(({ 
  task, 
  isAvailable, 
  isOverdue, 
  onClick, 
  index,
  variant = 'routine',
  rouletteMultiplier,
  rouletteCompleted = false,
}) => {
  const [showCelebration, setShowCelebration] = useState(false);
  const [wasCompleted, setWasCompleted] = useState(task.completed);
  const [celebrationPhrase, setCelebrationPhrase] = useState('');
  // Ref al timer del toast de celebración para poder limpiarlo
  // (evita setState sobre componente desmontado y acumulación de timers
  // si la tarea cambia rápidamente entre completada/no completada)
  const celebrationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  // Hook personalizado para manejar override de manera consistente
  const override = useTaskOverride({
    onOverrideSuccess: () => {
      Logger.debug('📞 onOverrideSuccess llamado, forzando click...');
      // Forzar el click cuando el override esté activo
      onClick();
    }
  });
  
  // Detectar cuando una tarea se completa para mostrar celebración temporal
  useEffect(() => {
    if (task.completed && !wasCompleted) {
      const phrase = getCelebrationPhrase(task.skillId || 'higiene');
      setCelebrationPhrase(phrase);
      setShowCelebration(true);
      soundPlayer.playTaskComplete(); // 🔊 Sonido de celebración
      // Limpiar timer previo antes de programar el siguiente
      if (celebrationTimerRef.current) {
        clearTimeout(celebrationTimerRef.current);
      }
      celebrationTimerRef.current = setTimeout(() => {
        setShowCelebration(false);
        celebrationTimerRef.current = null;
      }, 1500); // Toast por 1.5s
    }
    setWasCompleted(task.completed);
  }, [task.completed, task.skillId, wasCompleted]);

  // Limpiar el timer al desmontar el componente para evitar memory leak
  useEffect(() => {
    return () => {
      if (celebrationTimerRef.current) {
        clearTimeout(celebrationTimerRef.current);
        celebrationTimerRef.current = null;
      }
    };
  }, []);
  
  // React Query deduplicates requests across cards. Show the potential
  // consistency bonus persistently, not only in a 4-second celebration.
  const { data: consistencyEntries } = useTaskConsistency();
  const consistency = consistencyEntries?.find(entry => entry.taskId === task.id);
  const consistencyExtra = !task.completed ? (consistency?.bonusCoins ?? 0) : 0;

  const positiveName = getPositiveTaskName(fixMojibake(task.name));
  const categoryColor = getCategoryColor(task.skillId || 'higiene');
  const variantStyles = getVariantStyles(variant);

  // Tendencia de precio dinámico (badge 🔺/🔻)
  // Se muestra solo cuando el algoritmo movió el precio respecto a base_coins.
  const priceTrend: 'up' | 'down' | 'stable' = task.priceTrend ?? 'stable';
  const showTrendBadge =
    !task.completed &&
    priceTrend !== 'stable';
  const trendTooltip =
    priceTrend === 'up'
      ? '¡Esta tarea vale más porque la has saltado!'
      : '¡Esta tarea vale menos porque la haces siempre!';
  
  // Versión simplificada sin ventanas de tiempo
  // En esta versión simplificada, todas las tareas están dentro de ventana de tiempo
  const isInTimeWindow = true;
  
  // En esta versión simplificada, ninguna tarea está fuera de ventana
  const isPostWindow = false;
  
  const isRouletteTask = !!rouletteMultiplier && rouletteMultiplier > 1;
  const isRouletteActive = isRouletteTask && !rouletteCompleted;
  const isRouletteWon = isRouletteTask && rouletteCompleted;

  // Estilo base de la tarjeta según estado
  const getCardStyle = () => {
    if (task.completed) {
      return `bg-gradient-to-br from-gray-100 to-gray-200 border-gray-400 border-4 opacity-80`; // Completado: gris/plateado con borde grueso
    }
    if (isPostWindow && !override.isOverridden) {
      return `bg-slate-50 border-slate-300 border-2 opacity-60`; // Fuera de ventana: gris suave
    }
    if (isOverdue) {
      return `bg-red-50 border-red-400 border-2 animate-pulse`; // Vencido: rojo pulsante
    }
    if (!isAvailable || (!isInTimeWindow && !override.isOverridden)) {
      return `bg-gray-50 border-gray-300 opacity-50`; // No disponible: gris
    }
    if (isRouletteActive) {
      // Bonus de la ruleta: borde dorado pulsante para destacar la misión del día
      return `bg-gradient-to-br from-yellow-50 to-orange-50 border-yellow-400 border-4 animate-pulse hover:shadow-xl transition-all duration-200`;
    }
    // Fondo tintado según tendencia de precio dinámico
    if (priceTrend === 'up') {
      return `bg-gradient-to-br from-orange-50 to-red-50 border-orange-400 border-2 hover:shadow-lg transition-all duration-200`;
    }
    if (priceTrend === 'down') {
      return `bg-gradient-to-br from-blue-50 to-cyan-50 border-blue-300 border-2 hover:shadow-lg transition-all duration-200`;
    }
    return `bg-white ${categoryColor} border-2 hover:shadow-lg transition-all duration-200`; // Disponible: color de categoría
  };
  
  // Manejar click de tarjeta con lógica simplificada
  const handleCardClick = () => {
    Logger.debug('🖱️ handleCardClick - Estado:', {
      completed: task.completed,
      isAvailable,
      isInTimeWindow,
      isOverridden: override.isOverridden,
      taskName: task.name
    });
    
    // Si está completada, permitir descompleta directamente
    if (task.completed) {
      Logger.debug('✅ Tarea completada, permitiendo descompleta vía onClick');
      onClick();
      return;
    }
    
    // Si está disponible y en ventana de tiempo O tiene override
    if (isAvailable && (isInTimeWindow || override.isOverridden)) {
      Logger.debug('🎯 Tarea disponible y en ventana/override, ejecutando onClick');
      onClick();
      return;
    }
    
    Logger.debug('🚫 No se puede hacer click en la tarea');
    // Para otros casos, no hacer nada (el long press manejará el override)
  };
  
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.1 }}
      className={`
        relative rounded-2xl transition-all duration-300 shadow-lg h-full overflow-hidden isolate
        ${!task.completed && (isInTimeWindow || override.isOverridden) && isAvailable ? 'cursor-pointer' : task.completed ? 'cursor-pointer' : 'cursor-default'}
        ${getCardStyle()}
      `}
      onClick={handleCardClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          if (e.key === ' ') e.preventDefault();
          handleCardClick();
        }
      }}
      whileHover={(!task.completed && (isInTimeWindow || override.isOverridden) && isAvailable) || task.completed ? { scale: 1.02 } : {}}
      whileTap={(!task.completed && (isInTimeWindow || override.isOverridden) && isAvailable) || task.completed ? { scale: 0.98 } : {}}
    >
      {/* Badge de tendencia de precio dinámico */}
      {showTrendBadge && (
        <div
          className={`absolute top-1 left-1 z-10 flex items-center gap-0.5 px-1.5 py-0.5 rounded-full shadow text-[10px] font-bold pointer-events-auto ${
            priceTrend === 'up'
              ? 'bg-red-500 text-white'
              : 'bg-green-500 text-white'
          }`}
          title={trendTooltip}
          aria-label={trendTooltip}
        >
          <span>{priceTrend === 'up' ? '🔺' : '🔻'}</span>
        </div>
      )}

      {/* Toast de celebración - Solo aparece temporalmente */}
      <AnimatePresence>
        {showCelebration && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8, y: -20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: -20 }}
            className="absolute top-1 left-1/2 transform -translate-x-1/2 z-20 bg-purple-500 text-white px-3 py-1.5 rounded-xl shadow-lg"
          >
            <div className="text-sm font-bold text-center">
              {celebrationPhrase}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {consistencyExtra > 0 && !isRouletteActive && (
        <div
          className="absolute bottom-1 left-1 z-20 rounded-full border border-amber-700 bg-gradient-to-r from-amber-400 to-yellow-300 px-1.5 py-0.5 text-[11px] font-black text-amber-950 shadow-md pointer-events-none"
          aria-label={`Si completas esta tarea, puedes obtener ${consistencyExtra} monedas extra por constancia`}
          title={`Constancia: +${consistencyExtra} monedas adicionales`}
        >
          🔥 +{consistencyExtra} extra
        </div>
      )}

      {/* Badge ruleta 3× — bottom-left para no tapar el monto de monedas (que está arriba-derecha) */}
      {isRouletteActive && !showCelebration && (
        <motion.div
          initial={{ scale: 0, rotate: -20 }}
          animate={{ scale: [1, 1.15, 1], rotate: 0 }}
          transition={{ scale: { repeat: Infinity, duration: 1.6 }, rotate: { duration: 0.4 } }}
          className="absolute bottom-1 left-1 z-20 bg-gradient-to-r from-yellow-400 to-orange-500 text-white px-1.5 py-0.5 rounded-full shadow-lg pointer-events-none"
          aria-label={`Bonus ${rouletteMultiplier}x de la ruleta`}
        >
          <span className="text-[10px] font-extrabold whitespace-nowrap">
            🎡 {rouletteMultiplier}×
          </span>
        </motion.div>
      )}

      {/* Badge ruleta conseguida 🏆 — bonus ya reclamado */}
      {isRouletteWon && (
        <div
          className="absolute bottom-1 left-1 z-20 bg-yellow-500 text-white px-1.5 py-0.5 rounded-full shadow-md pointer-events-none"
          aria-label="Bonus de la ruleta conseguido"
        >
          <span className="text-[10px] font-extrabold whitespace-nowrap">🏆 ¡Bonus!</span>
        </div>
      )}

      {/* Ícono de recompensa - Solo se muestra durante la celebración, luego se elimina */}
      {!task.completed && showCelebration && (
        <motion.div
          className="absolute top-3 right-3 z-10"
          animate={{
            scale: [1, 1.3, 0],
            rotate: [0, 180, 360]
          }}
          transition={{ duration: 0.6 }}
        >
          <div className="text-4xl" style={{ fontSize: variant === 'incentive' ? '32px' : '48px' }}>
            🎉
          </div>
        </motion.div>
      )}

      {/* ── LAYOUT COMPACTO: siempre para incentivos, tablet/móvil para tareas ── */}
      {/* Grid 2 columnas: emoji | moneda arriba, título abajo col-span-2 */}
      <div
        className={`p-1.5 grid gap-1 w-full ${variant === 'incentive' ? '' : 'xl:hidden'}`}
        style={{
          gridTemplateColumns: '1fr 1fr',
          gridTemplateRows: 'auto auto',
        }}
      >
        {/* Col 1: Emoji */}
        <div className="flex items-center justify-center">
          <IconDisplay
            icon={task.emoji}
            category={task.skillId}
            size={variantStyles.iconDisplaySize}
            entityType="task"
          />
        </div>

        {/* Col 2: Moneda / Estado */}
        <div className="flex items-center justify-center">
          {task.completed ? (
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="rounded-full flex items-center justify-center shadow-lg bg-green-500"
              style={{ width: variantStyles.buttonSize, height: variantStyles.buttonSize }}
            >
              <span style={{ fontSize: 'clamp(0.9rem, 3vw, 1.4rem)' }}>✅</span>
            </motion.div>
          ) : isOverdue && !override.isOverridden ? (
            <div className="rounded-full flex items-center justify-center shadow-lg bg-red-500"
              style={{ width: variantStyles.buttonSize, height: variantStyles.buttonSize }}>
              <span className="text-white" style={{ fontSize: 'clamp(0.9rem, 3vw, 1.4rem)' }}>⚠️</span>
            </div>
          ) : !isAvailable || (!isInTimeWindow && !override.isOverridden) ? (
            <div className="rounded-full flex items-center justify-center bg-gray-400"
              style={{ width: variantStyles.buttonSize, height: variantStyles.buttonSize }}>
              <span className="text-white" style={{ fontSize: 'clamp(0.9rem, 3vw, 1.4rem)' }}>⏳</span>
            </div>
          ) : (
            <motion.div
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              style={{ width: variantStyles.buttonSize, height: variantStyles.buttonSize }}
            >
              <svg width="100%" height="100%" viewBox="0 0 100 100"
                aria-label={`Ficha ${task.coins}`} role="img">
                <defs>
                  <radialGradient id={`sg-${task.id}`} cx="30%" cy="25%" r="80%">
                    <stop offset="0%" stopColor="#f7f8fa"/>
                    <stop offset="55%" stopColor="#d4d7dc"/>
                    <stop offset="100%" stopColor="#9aa1a9"/>
                  </radialGradient>
                  <linearGradient id={`rg-${task.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgba(255,255,255,.85)"/>
                    <stop offset="50%" stopColor="rgba(255,255,255,.25)"/>
                    <stop offset="100%" stopColor="rgba(0,0,0,.35)"/>
                  </linearGradient>
                  <filter id={`ib-${task.id}`}>
                    <feGaussianBlur in="SourceAlpha" stdDeviation="1.2" result="blur"/>
                    <feOffset in="blur" dx="0.8" dy="0.8" result="off1"/>
                    <feComposite in="off1" in2="SourceAlpha" operator="arithmetic" k2="-1" k3="1" result="is"/>
                    <feMerge><feMergeNode in="is"/><feMergeNode in="SourceGraphic"/></feMerge>
                  </filter>
                  <filter id={`em-${task.id}`}>
                    <feOffset dx="-0.8" dy="-0.8" in="SourceAlpha" result="h"/>
                    <feGaussianBlur in="h" stdDeviation="0.6" result="hb"/>
                    <feComponentTransfer in="hb" result="hi"><feFuncA type="table" tableValues="0 0.9"/></feComponentTransfer>
                    <feOffset dx="0.9" dy="0.9" in="SourceAlpha" result="l"/>
                    <feGaussianBlur in="l" stdDeviation="0.9" result="lb"/>
                    <feComponentTransfer in="lb" result="lo"><feFuncA type="table" tableValues="0 0.6"/></feComponentTransfer>
                    <feMerge><feMergeNode in="lo"/><feMergeNode in="hi"/><feMergeNode in="SourceGraphic"/></feMerge>
                  </filter>
                </defs>
                <g filter={`url(#ib-${task.id})`}>
                  <circle cx="50" cy="50" r="46" fill={`url(#sg-${task.id})`}/>
                  <circle cx="50" cy="50" r="46" fill="none" stroke={`url(#rg-${task.id})`} strokeWidth="2.5"/>
                  <circle cx="50" cy="50" r="38" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="1.2"/>
                </g>
                <ellipse cx="33" cy="22" rx="16" ry="6" fill="white" opacity=".45"/>
                <text x="50" y="66" textAnchor="middle" fontFamily="ui-sans-serif,system-ui"
                  fontWeight="800" fontSize={variantStyles.coinTextSize} fill="#374151" opacity=".9">{task.coins}</text>
                <text x="50" y="65" textAnchor="middle" fontFamily="ui-sans-serif,system-ui"
                  fontWeight="900" fontSize={variantStyles.coinTextSize} fill="#ffffff"
                  opacity=".4" filter={`url(#em-${task.id})`}>{task.coins}</text>
              </svg>
            </motion.div>
          )}
        </div>

        {/* Fila inferior: nombre (col-span-2) */}
        <h3
          className="col-span-2 font-bold text-gray-800 leading-tight text-center line-clamp-2 overflow-hidden"
          style={{ fontSize: variantStyles.titleSize }}
        >
          {positiveName}
        </h3>
      </div>

      {/* ── LAYOUT ESTÉTICO: desktop (lg+), solo para tareas ── */}
      {/* Vertical: emoji arriba centrado, título en medio, moneda abajo */}
      <div className={`${variant === 'incentive' ? 'hidden' : 'hidden xl:flex'} flex-col items-center gap-2 p-3 w-full`}>
        {/* Emoji/ícono centrado arriba */}
        <IconDisplay
          icon={task.emoji}
          category={task.skillId}
          size={variantStyles.iconDisplaySize + 16}
          entityType="task"
        />

        {/* Nombre de la tarea */}
        <h3
          className="font-bold text-gray-800 leading-tight text-center line-clamp-2 overflow-hidden w-full"
          style={{ fontSize: 'clamp(0.65rem, 1.2vw, 0.875rem)' }}
        >
          {positiveName}
        </h3>

        {/* Moneda / Estado abajo centrado */}
        <div className="flex items-center justify-center">
          {task.completed ? (
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="rounded-full flex items-center justify-center shadow-lg bg-green-500"
              style={{ width: '3rem', height: '3rem' }}
            >
              <span style={{ fontSize: '1.4rem' }}>✅</span>
            </motion.div>
          ) : isOverdue && !override.isOverridden ? (
            <div className="rounded-full flex items-center justify-center shadow-lg bg-red-500"
              style={{ width: '3rem', height: '3rem' }}>
              <span className="text-white" style={{ fontSize: '1.4rem' }}>⚠️</span>
            </div>
          ) : !isAvailable || (!isInTimeWindow && !override.isOverridden) ? (
            <div className="rounded-full flex items-center justify-center bg-gray-400"
              style={{ width: '3rem', height: '3rem' }}>
              <span className="text-white" style={{ fontSize: '1.4rem' }}>⏳</span>
            </div>
          ) : (
            <motion.div
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              style={{ width: '3rem', height: '3rem' }}
            >
              <svg width="100%" height="100%" viewBox="0 0 100 100"
                aria-label={`Ficha ${task.coins}`} role="img">
                <defs>
                  <radialGradient id={`sg-lg-${task.id}`} cx="30%" cy="25%" r="80%">
                    <stop offset="0%" stopColor="#f7f8fa"/>
                    <stop offset="55%" stopColor="#d4d7dc"/>
                    <stop offset="100%" stopColor="#9aa1a9"/>
                  </radialGradient>
                  <linearGradient id={`rg-lg-${task.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgba(255,255,255,.85)"/>
                    <stop offset="50%" stopColor="rgba(255,255,255,.25)"/>
                    <stop offset="100%" stopColor="rgba(0,0,0,.35)"/>
                  </linearGradient>
                  <filter id={`ib-lg-${task.id}`}>
                    <feGaussianBlur in="SourceAlpha" stdDeviation="1.2" result="blur"/>
                    <feOffset in="blur" dx="0.8" dy="0.8" result="off1"/>
                    <feComposite in="off1" in2="SourceAlpha" operator="arithmetic" k2="-1" k3="1" result="is"/>
                    <feMerge><feMergeNode in="is"/><feMergeNode in="SourceGraphic"/></feMerge>
                  </filter>
                  <filter id={`em-lg-${task.id}`}>
                    <feOffset dx="-0.8" dy="-0.8" in="SourceAlpha" result="h"/>
                    <feGaussianBlur in="h" stdDeviation="0.6" result="hb"/>
                    <feComponentTransfer in="hb" result="hi"><feFuncA type="table" tableValues="0 0.9"/></feComponentTransfer>
                    <feOffset dx="0.9" dy="0.9" in="SourceAlpha" result="l"/>
                    <feGaussianBlur in="l" stdDeviation="0.9" result="lb"/>
                    <feComponentTransfer in="lb" result="lo"><feFuncA type="table" tableValues="0 0.6"/></feComponentTransfer>
                    <feMerge><feMergeNode in="lo"/><feMergeNode in="hi"/><feMergeNode in="SourceGraphic"/></feMerge>
                  </filter>
                </defs>
                <g filter={`url(#ib-lg-${task.id})`}>
                  <circle cx="50" cy="50" r="46" fill={`url(#sg-lg-${task.id})`}/>
                  <circle cx="50" cy="50" r="46" fill="none" stroke={`url(#rg-lg-${task.id})`} strokeWidth="2.5"/>
                  <circle cx="50" cy="50" r="38" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="1.2"/>
                </g>
                <ellipse cx="33" cy="22" rx="16" ry="6" fill="white" opacity=".45"/>
                <text x="50" y="66" textAnchor="middle" fontFamily="ui-sans-serif,system-ui"
                  fontWeight="800" fontSize={variantStyles.coinTextSize} fill="#374151" opacity=".9">{task.coins}</text>
                <text x="50" y="65" textAnchor="middle" fontFamily="ui-sans-serif,system-ui"
                  fontWeight="900" fontSize={variantStyles.coinTextSize} fill="#ffffff"
                  opacity=".4" filter={`url(#em-lg-${task.id})`}>{task.coins}</text>
              </svg>
            </motion.div>
          )}
        </div>
      </div>

      {/* Modal de contraseña para override - Componente reutilizable */}
      <PasswordModal
        isOpen={override.showPasswordModal}
        password={override.password}
        passwordError={override.passwordError}
        onPasswordChange={override.handlePasswordChange}
        onSubmit={override.handlePasswordSubmit}
        onClose={override.handleModalClose}
        title="Contraseña de Papá"
        description="Ingresa la contraseña para habilitar esta tarea"
      />
    </motion.div>
  );
}, arePropsEqual);

UniversalTaskCard.displayName = 'UniversalTaskCard';