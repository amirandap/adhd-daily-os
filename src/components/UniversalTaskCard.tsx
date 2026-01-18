import { motion, AnimatePresence } from 'framer-motion';
import { useState, useEffect } from 'react';
import { 
  normalizeSkill
} from '../utils/skillColors';
import { soundPlayer } from '../utils/sounds';
import { useTaskOverride } from '../hooks/useTaskOverride';
import { PasswordModal } from './PasswordModal';
import { IconDisplay } from './IconDisplay';
import type { FC } from 'react';

interface Task {
  id: string;
  name: string;
  description: string;
  
  // Campos normalizados con fallback a legacy
  skillId?: string;
  skill?: string; // Legacy fallback
  
  coins: number;
  completed: boolean;
  emoji?: string;
  startTime?: string;
  endTime?: string;
  bonusTime?: number;
}

type CardVariant = 'routine' | 'incentive';

interface UniversalTaskCardProps {
  task: Task;
  isAvailable: boolean;
  isOverdue: boolean;
  onClick: () => void;
  index: number;
  variant?: CardVariant; // 'routine' por defecto, 'incentive' para tamaño reducido
}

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

// Convertir nombres negativos a positivos
const getPositiveTaskName = (name: string): string => {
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
      container: 'p-2 sm:p-3',
      iconSize: 'clamp(1.5rem, 4vw, 2.5rem)',
      iconDisplaySize: 64,
      titleSize: 'clamp(0.65rem, 1.5vw, 0.85rem)',
      buttonSize: 'clamp(2.5rem, 8vw, 4rem)',
      coinTextSize: '52',
      spacing: 'space-y-1',
      gap: 'gap-1'
    },
    incentive: {
      container: 'p-1.5 sm:p-2',
      iconSize: 'clamp(1rem, 3vw, 1.8rem)',
      iconDisplaySize: 40,
      titleSize: 'clamp(0.55rem, 1.2vw, 0.7rem)',
      buttonSize: 'clamp(1.8rem, 5vw, 2.8rem)',
      coinTextSize: '36',
      spacing: 'space-y-0.5',
      gap: 'gap-0.5'
    }
  };
  
  return styles[variant];
};

export const UniversalTaskCard: FC<UniversalTaskCardProps> = ({ 
  task, 
  isAvailable, 
  isOverdue, 
  onClick, 
  index,
  variant = 'routine'
}) => {
  const [showCelebration, setShowCelebration] = useState(false);
  const [wasCompleted, setWasCompleted] = useState(task.completed);
  const [celebrationPhrase, setCelebrationPhrase] = useState('');
  
  // Hook personalizado para manejar override de manera consistente
  const override = useTaskOverride({
    onOverrideSuccess: () => {
      console.log('📞 onOverrideSuccess llamado, forzando click...');
      // Forzar el click cuando el override esté activo
      onClick();
    }
  });
  
  // Detectar cuando una tarea se completa para mostrar celebración temporal
  useEffect(() => {
    if (task.completed && !wasCompleted) {
      const phrase = getCelebrationPhrase(task.skill || 'higiene'); // Fallback a 'higiene'
      setCelebrationPhrase(phrase);
      setShowCelebration(true);
      soundPlayer.playTaskComplete(); // 🔊 Sonido de celebración
      setTimeout(() => setShowCelebration(false), 1500); // Toast por 1.5s
    }
    setWasCompleted(task.completed);
  }, [task.completed, task.skill, wasCompleted]);
  
  const positiveName = getPositiveTaskName(task.name);
  const categoryColor = getCategoryColor(task.skill || 'higiene'); // Fallback a 'higiene'
  const variantStyles = getVariantStyles(variant);
  
  // Versión simplificada sin ventanas de tiempo
  // En esta versión simplificada, todas las tareas están dentro de ventana de tiempo
  const isInTimeWindow = true;
  
  // En esta versión simplificada, ninguna tarea está fuera de ventana
  const isPostWindow = false;
  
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
    return `bg-white ${categoryColor} border-2 hover:shadow-lg transition-all duration-200`; // Disponible: color de categoría
  };
  
  // Manejar click de tarjeta con lógica simplificada
  const handleCardClick = () => {
    console.log('🖱️ handleCardClick - Estado:', {
      completed: task.completed,
      isAvailable,
      isInTimeWindow,
      isOverridden: override.isOverridden,
      taskName: task.name
    });
    
    // Si está completada, permitir descompleta directamente
    if (task.completed) {
      console.log('✅ Tarea completada, permitiendo descompleta vía onClick');
      onClick();
      return;
    }
    
    // Si está disponible y en ventana de tiempo O tiene override
    if (isAvailable && (isInTimeWindow || override.isOverridden)) {
      console.log('🎯 Tarea disponible y en ventana/override, ejecutando onClick');
      onClick();
      return;
    }
    
    console.log('🚫 No se puede hacer click en la tarea');
    // Para otros casos, no hacer nada (el long press manejará el override)
  };
  
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.1 }}
      className={`
        relative rounded-2xl transition-all duration-300 shadow-lg
        ${!task.completed && (isInTimeWindow || override.isOverridden) && isAvailable ? 'cursor-pointer' : task.completed ? 'cursor-pointer' : 'cursor-default'}
        ${getCardStyle()}
      `}
      onClick={handleCardClick}
      whileHover={(!task.completed && (isInTimeWindow || override.isOverridden) && isAvailable) || task.completed ? { scale: 1.02 } : {}}
      whileTap={(!task.completed && (isInTimeWindow || override.isOverridden) && isAvailable) || task.completed ? { scale: 0.98 } : {}}
    >
      {/* Toast de celebración - Solo aparece temporalmente */}
      <AnimatePresence>
        {showCelebration && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8, y: -20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: -20 }}
            className="absolute -top-12 left-1/2 transform -translate-x-1/2 z-20 bg-purple-500 text-white px-4 py-2 rounded-xl shadow-lg"
          >
            <div className="text-sm font-bold text-center">
              {celebrationPhrase}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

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

      {/* Contenido principal - Escalable con la tarjeta */}
      <div className={`${variantStyles.container} flex flex-col items-center text-center h-full justify-between ${variantStyles.gap}`}>
        
        {/* 1. Ícono + acción principal (grande, centrado) */}
        <div className={`flex flex-col items-center ${variantStyles.spacing} flex-shrink-0`}>
          <div style={{ fontSize: variantStyles.iconSize }}>
            <IconDisplay 
              icon={task.emoji} 
              category={task.skill}
              size={variantStyles.iconDisplaySize} 
              entityType="task"
            />
          </div>
          <h3 className="font-bold text-gray-800 leading-tight" style={{ fontSize: variantStyles.titleSize }}>
            {positiveName}
          </h3>
        </div>

        {/* 2. Botón de acción (moneda plateada con relieve SVG o icono de estado) - Escalable */}
        <div className="flex-shrink-0">
          {task.completed ? (
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="rounded-full flex items-center justify-center shadow-lg bg-green-500"
              style={{ width: variantStyles.buttonSize, height: variantStyles.buttonSize }}
            >
              <div className="text-white" style={{ fontSize: variant === 'incentive' ? 'clamp(0.9rem, 3vw, 1.4rem)' : 'clamp(1.25rem, 4vw, 2rem)' }}>✅</div>
            </motion.div>
          ) : isPostWindow && !override.isOverridden ? (
            // Mostrar emoji rojo grande para estado post, requiere long press para override
            <motion.div 
              className="bg-red-100 rounded-full flex items-center justify-center shadow-md cursor-pointer transition-colors"
              style={{ width: variantStyles.buttonSize, height: variantStyles.buttonSize }}
              onTapStart={override.handleLongPressStart}
              onTap={(e) => {
                e.stopPropagation();
                override.handleLongPressEnd();
                // Touch corto = animación de shake + sonido de error
                soundPlayer.playError();
                const element = (e.target as HTMLElement).closest('div[style*="clamp"]') as HTMLElement;
                if (element) {
                  element.style.animation = 'shake 0.5s';
                  setTimeout(() => {
                    element.style.animation = '';
                  }, 500);
                }
              }}
              onTapCancel={override.handleLongPressEnd}
              whileHover={{ backgroundColor: 'rgb(254 226 226)' }}
              whileTap={{ scale: 0.95 }}
            >
              <div style={{ fontSize: variant === 'incentive' ? 'clamp(0.9rem, 3vw, 1.4rem)' : 'clamp(1.25rem, 4vw, 2rem)' }}>⏰</div>
            </motion.div>
          ) : isOverdue && !override.isOverridden ? (
            <div className="bg-red-500 rounded-full flex items-center justify-center shadow-lg" style={{ width: variantStyles.buttonSize, height: variantStyles.buttonSize }}>
              <div className="text-white" style={{ fontSize: variant === 'incentive' ? 'clamp(0.9rem, 3vw, 1.4rem)' : 'clamp(1.25rem, 4vw, 2rem)' }}>⚠️</div>
            </div>
          ) : !isAvailable || (!isInTimeWindow && !override.isOverridden) ? (
            // Icono de reloj para tareas fuera de ventana de tiempo
            <div className="bg-gray-400 rounded-full flex items-center justify-center" style={{ width: variantStyles.buttonSize, height: variantStyles.buttonSize }}>
              <div className="text-white" style={{ fontSize: variant === 'incentive' ? 'clamp(0.9rem, 3vw, 1.4rem)' : 'clamp(1.25rem, 4vw, 2rem)' }}>⏳</div>
            </div>
          ) : (
            <motion.div
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              className="relative"
              style={{ width: variantStyles.buttonSize, height: variantStyles.buttonSize }}
            >
              <svg 
                width="100%" 
                height="100%" 
                viewBox="0 0 100 100" 
                aria-label={`Ficha ${task.coins}`} 
                role="img"
                style={{ display: 'block' }}
              >
                <defs>
                  <radialGradient id={`silverGrad-${task.id}`} cx="30%" cy="25%" r="80%">
                    <stop offset="0%" stopColor="#f7f8fa"/>
                    <stop offset="55%" stopColor="#d4d7dc"/>
                    <stop offset="100%" stopColor="#9aa1a9"/>
                  </radialGradient>

                  <linearGradient id={`rimGrad-${task.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgba(255,255,255,.85)"/>
                    <stop offset="50%" stopColor="rgba(255,255,255,.25)"/>
                    <stop offset="100%" stopColor="rgba(0,0,0,.35)"/>
                  </linearGradient>

                  <filter id={`innerBevel-${task.id}`}>
                    <feGaussianBlur in="SourceAlpha" stdDeviation="1.2" result="blur"/>
                    <feOffset in="blur" dx="0.8" dy="0.8" result="off1"/>
                    <feComposite in="off1" in2="SourceAlpha" operator="arithmetic" k2="-1" k3="1" result="innerShadow"/>
                    <feMerge>
                      <feMergeNode in="innerShadow"/>
                      <feMergeNode in="SourceGraphic"/>
                    </feMerge>
                  </filter>

                  <filter id={`emboss-${task.id}`}>
                    <feOffset dx="-0.8" dy="-0.8" in="SourceAlpha" result="hiOff"/>
                    <feGaussianBlur in="hiOff" stdDeviation="0.6" result="hiBlur"/>
                    <feComponentTransfer in="hiBlur" result="hi">
                      <feFuncA type="table" tableValues="0 0.9"/>
                    </feComponentTransfer>

                    <feOffset dx="0.9" dy="0.9" in="SourceAlpha" result="loOff"/>
                    <feGaussianBlur in="loOff" stdDeviation="0.9" result="loBlur"/>
                    <feComponentTransfer in="loBlur" result="lo">
                      <feFuncA type="table" tableValues="0 0.6"/>
                    </feComponentTransfer>

                    <feMerge>
                      <feMergeNode in="lo"/>
                      <feMergeNode in="hi"/>
                      <feMergeNode in="SourceGraphic"/>
                    </feMerge>
                  </filter>
                </defs>

                <g filter={`url(#innerBevel-${task.id})`}>
                  <circle cx="50" cy="50" r="46" fill={`url(#silverGrad-${task.id})`}/>
                  <circle cx="50" cy="50" r="46" fill="none" stroke={`url(#rimGrad-${task.id})`} strokeWidth="2.5"/>
                  <circle cx="50" cy="50" r="38" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="1.2"/>
                </g>

                <ellipse cx="33" cy="22" rx="16" ry="6" fill="white" opacity=".45"/>
                <ellipse cx="33" cy="23" rx="16" ry="6" fill="white" opacity=".35"/>

                <text x="50" y="66" textAnchor="middle" fontFamily="ui-sans-serif, system-ui"
                      fontWeight="800" fontSize={variantStyles.coinTextSize} fill="#6b7280" opacity=".85">{task.coins}</text>
                <text x="49.2" y="64.8" textAnchor="middle" fontFamily="ui-sans-serif, system-ui"
                      fontWeight="900" fontSize={variantStyles.coinTextSize} fill="white" opacity=".85" filter={`url(#emboss-${task.id})`}>{task.coins}</text>
                <text x="50" y="65" textAnchor="middle" fontFamily="ui-sans-serif, system-ui"
                      fontWeight="900" fontSize={variantStyles.coinTextSize} fill="#c7ccd3" filter={`url(#emboss-${task.id})`}>{task.coins}</text>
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
};