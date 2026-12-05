import { useState, useRef, useCallback, useEffect } from 'react';
import { soundPlayer } from '../utils/sounds';
import { apiFetch } from '../services/apiFetch';

interface UseTaskOverrideOptions {
  onOverrideSuccess?: () => void;
}

interface UseTaskOverrideReturn {
  isOverridden: boolean;
  showPasswordModal: boolean;
  password: string;
  passwordError: boolean;
  longPressTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  
  // Funciones
  handleLongPressStart: () => void;
  handleLongPressEnd: () => void;
  handlePasswordSubmit: (e: React.FormEvent) => Promise<void>;
  handlePasswordChange: (value: string) => void;
  handleModalClose: () => void;
  executeOverride: () => void;
  resetOverride: () => void;
}

/**
 * Hook personalizado para manejar el sistema de override de tareas
 * Centraliza toda la lógica de contraseña, modal y activación
 */
export const useTaskOverride = (options: UseTaskOverrideOptions = {}): UseTaskOverrideReturn => {
  // El PIN de papá se valida en el servidor (POST /api/child-auth/verify-parent);
  // ya no existe ninguna contraseña en el bundle.
  const { onOverrideSuccess } = options;

  // Estados del override
  const [isOverridden, setIsOverridden] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Ref al timer del reset de error para poder limpiarlo en unmount
  const errorResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const verifyingRef = useRef(false);

  // Función para iniciar el long press
  const handleLongPressStart = useCallback(() => {
    longPressTimerRef.current = setTimeout(() => {
      setShowPasswordModal(true);
    }, 800); // Long press = 800ms
  }, []);

  // Función para terminar el long press
  const handleLongPressEnd = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  // Función para cerrar el modal
  const handleModalClose = useCallback(() => {
    setShowPasswordModal(false);
    setPassword('');
    setPasswordError(false);
  }, []);

  // Función para cambiar la contraseña
  const handlePasswordChange = useCallback((value: string) => {
    setPassword(value);
    // Limpiar error si había
    if (passwordError) {
      setPasswordError(false);
    }
  }, [passwordError]);

  // Función para ejecutar el override
  const executeOverride = useCallback(() => {
    setIsOverridden(true);
    soundPlayer.playTaskComplete();
    
    // Ejecutar callback si está definido
    if (onOverrideSuccess) {
      onOverrideSuccess();
    }
  }, [onOverrideSuccess]);

  // Función para manejar el submit del modal
  const handlePasswordSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyingRef.current) return;
    verifyingRef.current = true;

    let ok = false;
    try {
      const result = await apiFetch<{ ok?: boolean }>('/api/child-auth/verify-parent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: password }),
        retries: 0
      });
      ok = result?.ok === true;
    } catch {
      // PIN incorrecto (401), bloqueo temporal (429) o error de red: no se autoriza.
      ok = false;
    } finally {
      verifyingRef.current = false;
    }

    if (ok) {
      handleModalClose();
      executeOverride();
    } else {
      setPasswordError(true);
      soundPlayer.playError();

      // Limpiar error después de 2 segundos
      if (errorResetTimerRef.current) {
        clearTimeout(errorResetTimerRef.current);
      }
      errorResetTimerRef.current = setTimeout(() => {
        setPasswordError(false);
        errorResetTimerRef.current = null;
      }, 2000);
    }
  }, [password, handleModalClose, executeOverride]);

  // Limpiar timers pendientes al desmontar para evitar memory leaks
  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      if (errorResetTimerRef.current) {
        clearTimeout(errorResetTimerRef.current);
        errorResetTimerRef.current = null;
      }
    };
  }, []);

  // Función para resetear el override
  const resetOverride = useCallback(() => {
    setIsOverridden(false);
  }, []);

  return {
    // Estados
    isOverridden,
    showPasswordModal,
    password,
    passwordError,
    longPressTimerRef,

    // Funciones
    handleLongPressStart,
    handleLongPressEnd,
    handlePasswordSubmit,
    handlePasswordChange,
    handleModalClose,
    executeOverride,
    resetOverride
  };
};