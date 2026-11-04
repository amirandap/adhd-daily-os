import { motion, AnimatePresence } from "framer-motion";
import { useCallback, useEffect, useState, useRef, useId } from "react";
import Confetti from "react-confetti";
import { IconDisplay } from "./IconDisplay";
import { confettiManager } from "../utils/confettiManager";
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
          {showConfetti && (
            <Confetti
              width={window.innerWidth}
              height={window.innerHeight}
              recycle={false}
              numberOfPieces={100}
              gravity={0.3}
            />
          )}

          {/* Toast central gigante */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/40"
            onClick={() => {
              setShow(false);
              setShowConfetti(false);
              setTimeout(() => setCelebrationDone(true), 300);
            }}
          >
            <motion.div
              initial={{ scale: 0, rotate: -180 }}
              animate={{ 
                scale: 1,
                rotate: 0
              }}
              exit={{ scale: 0, rotate: 180 }}
              transition={{ 
                type: "spring", 
                damping: 15,
                duration: 0.6
              }}
              className="bg-gradient-to-br from-yellow-400 via-amber-500 to-orange-500 
                         rounded-3xl p-12 max-w-2xl w-full shadow-2xl 
                         border-8 border-yellow-600"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Emoji gigante con animación */}
              <motion.div
                animate={{ 
                  scale: [1, 1.1, 1],
                  rotate: [0, 5, -5, 0]
                }}
                transition={{ 
                  repeat: Infinity, 
                  duration: 0.8 
                }}
                className="text-center mb-6"
              >
                <div className="text-[12rem] flex justify-center drop-shadow-2xl">
                  <IconDisplay icon={reward.emoji} size={192} category="recompensa" entityType="reward" />
                </div>
              </motion.div>

              {/* Mensaje de éxito GIGANTE */}
              <motion.h2
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
                className="text-6xl font-black text-center text-white mb-4 uppercase"
                style={{ 
                  textShadow: '4px 4px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000',
                  fontFamily: 'Comic Sans MS, cursive'
                }}
              >
                ¡GANASTE!
              </motion.h2>

              {/* Nombre de la recompensa */}
              <motion.p
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.5 }}
                className="text-4xl font-bold text-center text-white mb-6 uppercase"
              >
                {reward.name}
              </motion.p>

              {/* Emoji de celebración */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.7 }}
                className="flex justify-center gap-4 text-6xl"
              >
                <motion.span
                  animate={{ rotate: [0, 15, -15, 0] }}
                  transition={{ repeat: Infinity, duration: 0.5 }}
                >
                  🎉
                </motion.span>
                <motion.span
                  animate={{ scale: [1, 1.3, 1] }}
                  transition={{ repeat: Infinity, duration: 0.6 }}
                >
                  🎊
                </motion.span>
                <motion.span
                  animate={{ rotate: [0, -15, 15, 0] }}
                  transition={{ repeat: Infinity, duration: 0.5 }}
                >
                  🎉
                </motion.span>
              </motion.div>

              {/* Instrucción para papá/mamá */}
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 1 }}
                className="text-2xl text-center text-white/90 mt-6 font-bold"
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
