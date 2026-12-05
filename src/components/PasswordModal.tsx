import React, { useId } from 'react';
import { useModalA11y } from '../hooks/useModalA11y';
import { motion, AnimatePresence } from 'framer-motion';

interface PasswordModalProps {
  isOpen: boolean;
  password: string;
  passwordError: boolean;
  onPasswordChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  title?: string;
  description?: string;
}

/**
 * Modal reutilizable para pedir contraseña de override
 * Componente centralizado que mantiene consistencia visual
 */
export const PasswordModal: React.FC<PasswordModalProps> = ({
  isOpen,
  password,
  passwordError,
  onPasswordChange,
  onSubmit,
  onClose,
  title = 'Contraseña de padre/madre',
  description = 'Ingresa la contraseña para habilitar esta tarea'
}) => {
  const uid = useId();
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen, onClose });
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-slate-900/50 flex items-center justify-center z-modal-top"
          onClick={onClose}
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${uid}-title`}
            aria-describedby={`${uid}-desc`}
            tabIndex={-1}
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            className="bg-white rounded-2xl p-6 shadow-2xl max-w-sm w-full mx-4 max-h-[90dvh] overflow-y-auto relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-center mb-6">
              <div className="text-4xl mb-3">🔐</div>
              <h3 id={`${uid}-title`} className="text-xl font-bold text-gray-800 mb-2">{title}</h3>
              <p id={`${uid}-desc`} className="text-sm text-gray-600">{description}</p>
            </div>

            <form onSubmit={onSubmit} className="space-y-4">
              <div>
                <input
                  id={`${uid}-pw`}
                  aria-label="Contraseña"
                  aria-invalid={passwordError}
                  aria-describedby={passwordError ? `${uid}-err` : undefined}
                  type="password"
                  value={password}
                  onChange={(e) => onPasswordChange(e.target.value)}
                  className={`w-full px-4 py-3 text-center text-2xl font-bold tracking-widest rounded-xl border-2 focus:outline-none focus:ring-2 transition-colors ${
                    passwordError
                      ? "border-red-400 bg-red-50 focus:ring-red-400"
                      : "border-gray-300 bg-gray-50 focus:ring-blue-400 focus:border-blue-400"
                  }`}
                  placeholder="••••"
                  maxLength={4}
                  autoFocus
                />
                {passwordError && (
                  <motion.p
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    id={`${uid}-err`}
                    role="alert"
                    className="text-red-600 text-sm mt-2 text-center"
                  >
                    Contraseña incorrecta
                  </motion.p>
                )}
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 px-4 py-3 bg-gray-200 text-gray-700 rounded-xl font-semibold hover:bg-gray-300 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-3 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700 transition-colors"
                >
                  Confirmar
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};