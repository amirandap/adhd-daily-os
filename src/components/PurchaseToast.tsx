import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useState, useRef, useId } from "react";
import Confetti from "react-confetti";
import { IconDisplay } from "./IconDisplay";
import { confettiManager } from "../utils/confettiManager";
import { useModalA11y } from "../hooks/useModalA11y";
import { UndoPurchaseBar } from "./UndoPurchaseBar";
import type { ActiveUndo } from "../utils/purchaseUndo";

interface PurchaseToastProps {
  isVisible: boolean;
  reward: {
    name: string;
    emoji: string;
    /** Oferta de deshacer (ventana de gracia); el toast permanece hasta que termine. */
    undo?: ActiveUndo | null;
  } | null;
  onComplete: () => void;
}

export function PurchaseToast({
  isVisible,
  reward,
  onComplete,
}: PurchaseToastProps) {
  const [show, setShow] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [celebrationDone, setCelebrationDone] = useState(false);
  const [undoDone, setUndoDone] = useState(false);
  const undo = reward?.undo ?? null;
  const handleUndoDone = useCallback(() => setUndoDone(true), []);

  // Callback estable: un re-render del padre no debe reiniciar la celebración.
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  // El toast se cierra cuando terminó la celebración Y la ventana de deshacer.
  useEffect(() => {
    if (isVisible && celebrationDone && (undoDone || !undo)) {
      onCompleteRef.current();
      setCelebrationDone(false);
      setUndoDone(false);
    }
  }, [isVisible, celebrationDone, undoDone, undo]);
  
  // ID único para esta instancia (estable en Strict Mode)
  const instanceId = useId();
  const cleanupRef = useRef<(() => void) | null>(null);
  const isRegisteredRef = useRef(false);

  // Cleanup general en unmount o hot reload
  useEffect(() => {
    return () => {
      if (isRegisteredRef.current) {
        confettiManager.unregister(`purchase-toast-${instanceId}`);
        isRegisteredRef.current = false;
      }
      
      if (cleanupRef.current) {
        cleanupRef.current();
        cleanupRef.current = null;
      }
    };
  }, [instanceId]);

  useEffect(() => {
    if (isVisible && reward) {
      // Registrar en el manager si no está ya registrado
      if (!isRegisteredRef.current) {
        confettiManager.register(`purchase-toast-${instanceId}`, () => {
          setShowConfetti(false);
        });
        isRegisteredRef.current = true;
      }

      setShow(true);
      setShowConfetti(true);
      
      // Auto-cerrar después de 2.5 segundos
      const timer = setTimeout(() => {
        setShow(false);
        setShowConfetti(false);
        setTimeout(() => {
          setCelebrationDone(true);
          
          // Desregistrar después de completar
          if (isRegisteredRef.current) {
            confettiManager.unregister(`purchase-toast-${instanceId}`);
            isRegisteredRef.current = false;
          }
        }, 500); // Esperar animación de salida
      }, 2500);
      
      // Guardar cleanup en ref
      cleanupRef.current = () => {
        clearTimeout(timer);
      };

      return () => {
        if (cleanupRef.current) {
          cleanupRef.current();
          cleanupRef.current = null;
        }
      };
    }
  }, [isVisible, reward, instanceId]);

  const reduceMotion = useReducedMotion();
  const titleId = useId();
  const dismiss = useCallback(() => {
    setShow(false);
    setShowConfetti(false);
    setTimeout(() => setCelebrationDone(true), 300);
  }, []);
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen: show, onClose: dismiss });

  if (!reward) return null;

  return (
    <>
    {isVisible && undo && !undoDone && (
      <UndoPurchaseBar
        key={undo.redemptionId}
        undo={undo}
        onDone={handleUndoDone}
      />
    )}
    <AnimatePresence>
      {show && (
        <>
          {/* Confetti de celebración */}
          {showConfetti && !reduceMotion && (
            <Confetti
              width={window.innerWidth}
              height={window.innerHeight}
              recycle={false}
              numberOfPieces={60}
              gravity={0.3}
            />
          )}

          {/* Toast central gigante */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/40"
            onClick={dismiss}
          >
            <motion.div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              tabIndex={-1}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              transition={{ 
                type: "spring", 
                damping: 15,
                duration: 0.6
              }}
              className="bg-gradient-to-br from-yellow-400 via-amber-500 to-orange-500 
                         rounded-3xl p-4 sm:p-8 max-w-2xl w-full shadow-2xl 
                         border-4 sm:border-8 border-yellow-600 max-h-[90dvh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Emoji gigante con animación */}
              <motion.div
                animate={{ 
                  scale: [1, 1.1, 1],
                  rotate: [0, 5, -5, 0]
                }}
                transition={{ 
                  repeat: 2, 
                  duration: 0.8 
                }}
                className="text-center mb-3 sm:mb-6"
              >
                <div className="flex justify-center drop-shadow-2xl">
                  <IconDisplay icon={reward.emoji} size={96} category="recompensa" entityType="reward" />
                </div>
              </motion.div>

              {/* Mensaje de éxito GIGANTE */}
              <motion.h2
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
                id={titleId}
                className="font-black text-center text-amber-950 mb-2 sm:mb-4 uppercase break-words"
                style={{ fontSize: 'clamp(1.75rem, 8vw, 3.75rem)' }}
              >
                ¡GANASTE!
              </motion.h2>

              {/* Nombre de la recompensa */}
              <motion.p
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.5 }}
                className="font-bold text-center text-amber-950 mb-3 sm:mb-6 uppercase break-words"
                style={{ fontSize: 'clamp(1.25rem, 5vw, 2.25rem)' }}
              >
                {reward.name}
              </motion.p>

              {/* Emoji de celebración */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.7 }}
                className="flex justify-center gap-4 text-4xl sm:text-6xl" aria-hidden="true"
              >
                <motion.span
                  animate={{ rotate: [0, 15, -15, 0] }}
                  transition={{ repeat: 2, duration: 0.5 }}
                >
                  🎉
                </motion.span>
                <motion.span
                  animate={{ scale: [1, 1.3, 1] }}
                  transition={{ repeat: 2, duration: 0.6 }}
                >
                  🎊
                </motion.span>
                <motion.span
                  animate={{ rotate: [0, -15, 15, 0] }}
                  transition={{ repeat: 2, duration: 0.5 }}
                >
                  🎉
                </motion.span>
              </motion.div>

              {/* Instrucción para papá/mamá */}
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 1 }}
                className="text-lg sm:text-2xl text-center text-amber-950 mt-3 sm:mt-6 font-bold"
              >
                ¡Pídele a papá o mamá! 👨‍👩‍👧
              </motion.p>
            </motion.div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
    </>
  );
}
