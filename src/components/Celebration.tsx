import { useEffect, useState, useRef, useId, useMemo } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'framer-motion';
import { renderConfetti } from '../utils/confetti';
import { getRandomMotivationalPhrase, type MotivationalPhrase } from '../utils/motivationalPhrases';
import { confettiManager } from '../utils/confettiManager';
import { useSensoryFlags } from '../utils/sensory';
import { CompactCelebration } from './CompactCelebration';
import type { FC } from 'react';

interface CelebrationProps {
  isVisible: boolean;
  onComplete: () => void;
  customPhrase?: MotivationalPhrase; // Permite pasar una frase específica
}

// Constantes module-level para evitar recrear arrays en cada render
const CELEBRATION_EMOJIS = ['🎉', '🎊', '⭐', '✨', '🌟', '💫', '🎈', '🎁'];
const SPARKLE_COUNT = 12;
const CONFETTI_COLORS = ['#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4', '#feca57', '#ff9ff3'];

export const Celebration: FC<CelebrationProps> = ({ isVisible, onComplete, customPhrase }) => {
  const compact = useSensoryFlags().celebration === 'compact';
  const compactRef = useRef(compact);
  compactRef.current = compact;
  const [showConfetti, setShowConfetti] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);
  const [motivationalPhrase, setMotivationalPhrase] = useState<MotivationalPhrase | null>(null);
  const [windowDimensions, setWindowDimensions] = useState({ 
    width: window.innerWidth, 
    height: window.innerHeight 
  });

  // ID único para esta instancia (estable en Strict Mode)
  const instanceId = useId();
  const cleanupRef = useRef<(() => void) | null>(null);
  const isRegisteredRef = useRef(false);

  // Contador que se incrementa SOLO al pasar de oculto → visible. Se usa como
  // dependencia de los useMemo de posiciones aleatorias para que se
  // recalculen una sola vez por celebración (no en cada render ni al cerrar).
  const [celebrationKey, setCelebrationKey] = useState(0);
  useEffect(() => {
    if (isVisible) {
      setCelebrationKey((k) => k + 1);
    }
  }, [isVisible]);

  // Memoizar las posiciones aleatorias de los emojis y sparkles para que NO
  // se recalculen en cada render (cada parent state change re-randomizaba todo
  // y forzaba a Framer Motion a reiniciar las animaciones, lo que tira CPU/GPU
  // en tablets).
  const flyingEmojis = useMemo(
    () =>
      CELEBRATION_EMOJIS.map((emoji, index) => ({
        emoji,
        index,
        x: (Math.random() - 0.5) * 400,
        y: (Math.random() - 0.5) * 300,
        rotate: Math.random() * 360,
      })),
    // celebrationKey se usa intencionalmente como gatillo de recálculo
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [celebrationKey]
  );

  const sparkles = useMemo(
    () =>
      Array.from({ length: SPARKLE_COUNT }, (_, index) => ({
        index,
        left: `${Math.random() * 100}%`,
        top: `${Math.random() * 100}%`,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [celebrationKey]
  );

  // Cleanup general en unmount o hot reload
  useEffect(() => {
    return () => {
      if (isRegisteredRef.current) {
        confettiManager.unregister(`celebration-${instanceId}`);
        isRegisteredRef.current = false;
      }
      
      if (cleanupRef.current) {
        cleanupRef.current();
        cleanupRef.current = null;
      }
    };
  }, [instanceId]);

  // Callback y frase en refs: el efecto de timers depende sólo de `isVisible`,
  // así un re-render del padre no reinicia los timers ni cambia la frase.
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const customPhraseRef = useRef(customPhrase);
  customPhraseRef.current = customPhrase;

  useEffect(() => {
    if (isVisible) {
      // Registrar en el manager si no está ya registrado
      if (!isRegisteredRef.current) {
        confettiManager.register(`celebration-${instanceId}`, () => {
          setShowConfetti(false);
          setShowEmojis(false);
        });
        isRegisteredRef.current = true;
      }

      // Seleccionar frase motivacional
      const phrase = customPhraseRef.current || getRandomMotivationalPhrase();
      setMotivationalPhrase(phrase);
      
      setShowConfetti(true);
      setShowEmojis(true);
      
      // Hide confetti after 3 seconds
      const confettiTimer = setTimeout(() => {
        setShowConfetti(false);
      }, 3000);

      // Hide emojis after 2.5 seconds
      const emojiTimer = setTimeout(() => {
        setShowEmojis(false);
      }, 2500);

      // Complete celebration after 4 seconds (más tiempo para leer la frase)
      const completeTimer = setTimeout(() => {
        setMotivationalPhrase(null);
        onCompleteRef.current();

        // Desregistrar después de completar
        if (isRegisteredRef.current) {
          confettiManager.unregister(`celebration-${instanceId}`);
          isRegisteredRef.current = false;
        }
      }, compactRef.current ? 2000 : 4000);

      // Guardar cleanup en ref
      cleanupRef.current = () => {
        clearTimeout(confettiTimer);
        clearTimeout(emojiTimer);
        clearTimeout(completeTimer);
      };

      return () => {
        if (cleanupRef.current) {
          cleanupRef.current();
          cleanupRef.current = null;
        }
      };
    }
  }, [isVisible, instanceId]);

  useEffect(() => {
    const handleResize = () => {
      setWindowDimensions({
        width: window.innerWidth,
        height: window.innerHeight
      });
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (compact) return isVisible ? <CompactCelebration phrase={motivationalPhrase} /> : null;

  return (
    <MotionConfig reducedMotion="user">
    <AnimatePresence>
      {isVisible && (
        <>
          {/* Confetti */}
          {showConfetti && renderConfetti({
            width: windowDimensions.width,
            height: windowDimensions.height,
            numberOfPieces: 60,
            gravity: 0.3,
            colors: CONFETTI_COLORS,
          })}

          {/* Main celebration overlay */}
          <motion.div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 flex items-center justify-center pointer-events-none z-modal"
          >
            {/* Big celebration emoji */}
            <motion.div
              aria-hidden="true"
              initial={{ scale: 0, rotate: -180 }}
              animate={{ 
                scale: [0, 1.5, 1.2, 1.4, 1.1], 
                rotate: [0, 180, 360],
              }}
              exit={{ scale: 0, opacity: 0 }}
              transition={{ 
                duration: 1.5, 
                ease: "easeOut",
                times: [0, 0.3, 0.5, 0.7, 1]
              }}
              className="text-7xl sm:text-9xl mb-8"
            >
              🎉
            </motion.div>

            {/* Flying emojis */}
            <AnimatePresence>
              {showEmojis && flyingEmojis.map(({ emoji, index, x, y, rotate }) => (
                <motion.div
                  key={index}
                  aria-hidden="true"
                  initial={{
                    scale: 0,
                    x: 0,
                    y: 0,
                    rotate: 0
                  }}
                  animate={{ 
                    scale: [0, 1.5, 1],
                    x: [0, x],
                    y: [0, y],
                    rotate: [0, rotate]
                  }}
                  exit={{ 
                    scale: 0,
                    opacity: 0
                  }}
                  transition={{ 
                    duration: 2,
                    delay: index * 0.1,
                    ease: "easeOut"
                  }}
                  className="absolute text-6xl"
                  style={{
                    left: '50%',
                    top: '50%',
                  }}
                >
                  {emoji}
                </motion.div>
              ))}
            </AnimatePresence>

            {/* Success message - minimal text */}
            <motion.div
              initial={{ scale: 0, y: 100 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0, y: -100 }}
              transition={{ delay: 0.5, duration: 1, type: "spring", bounce: 0.4 }}
              className="absolute bottom-1/3 w-full max-w-[92vw] text-center"
            >
              <div className="text-6xl mb-4" aria-hidden="true">🏆</div>
              <motion.div
                animate={{ 
                  scale: [1, 1.1, 1],
                  rotate: [0, 2, -2, 0]
                }}
                transition={{ 
                  duration: 0.5,
                  repeat: 3,
                  delay: 1
                }}
                className="text-center"
              >
                {motivationalPhrase && (
                  <>
                    {/* Motivational phrase text with background */}
                    <motion.div
                      className="px-4 py-3 sm:px-8 sm:py-4 bg-linear-to-r from-yellow-300 via-amber-300 to-orange-300 rounded-2xl border-4 border-white shadow-2xl mb-4"
                      initial={{ opacity: 0, y: 20, scale: 0.5 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ delay: 1.5, duration: 0.8, type: "spring", bounce: 0.4 }}
                    >
                      <div className="font-black text-amber-950 text-center wrap-break-word" style={{ fontSize: 'clamp(1.75rem, 9vw, 3.75rem)' }}>
                        {motivationalPhrase.text}
                      </div>
                    </motion.div>
                    
                    {/* Phrase emoji - bigger */}
                    <motion.div
                      aria-hidden="true"
                      className="text-6xl sm:text-8xl mb-4"
                      initial={{ scale: 0 }}
                      animate={{ scale: [0, 1.5, 1] }}
                      transition={{ delay: 2.2, duration: 0.6, type: "tween", ease: "backOut" }}
                    >
                      {motivationalPhrase.emoji}
                    </motion.div>
                    
                    {/* Sound effect visual with background */}
                    <motion.div
                      className="px-4 py-2 bg-orange-700 rounded-xl border-2 border-yellow-300"
                      initial={{ opacity: 0, scale: 0.5 }}
                      animate={{ 
                        opacity: [0, 1, 1, 0],
                        scale: [0.5, 1.3, 1.3, 0.8],
                        rotate: [0, 5, -5, 0]
                      }}
                      transition={{ 
                        delay: 2.8,
                        duration: 1.5,
                        type: "tween",
                        ease: "easeInOut",
                        times: [0, 0.3, 0.7, 1]
                      }}
                    >
                      <div className="text-2xl sm:text-3xl font-black text-white drop-shadow-lg">
                        {motivationalPhrase.soundEffect}
                      </div>
                    </motion.div>
                  </>
                )}
              </motion.div>
            </motion.div>

            {/* Sparkles around the screen */}
            {sparkles.map(({ index, left, top }) => (
              <motion.div
                key={`sparkle-${index}`}
                aria-hidden="true"
                initial={{ scale: 0, opacity: 0 }}
                animate={{ 
                  scale: [0, 1, 0],
                  opacity: [0, 1, 0],
                  rotate: [0, 180, 360]
                }}
                transition={{ 
                  duration: 1.5,
                  delay: index * 0.1,
                  repeat: 1
                }}
                className="absolute text-3xl"
                style={{
                  left,
                  top,
                }}
              >
                ✨
              </motion.div>
            ))}
          </motion.div>
        </>
      )}
    </AnimatePresence>
    </MotionConfig>
  );
};