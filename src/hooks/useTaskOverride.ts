import { useState, useRef, useCallback } from 'react';
import { soundPlayer } from '../utils/sounds';

interface UseTaskOverrideOptions {
  onOverrideSuccess?: () => void;
  password?: string;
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
  handlePasswordSubmit: (e: React.FormEvent) => void;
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
  const {
    onOverrideSuccess,
    password: expectedPassword = '8080'
  } = options;

  // Estados del override
  const [isOverridden, setIsOverridden] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    console.log('🔓 Ejecutando override...');
    setIsOverridden(true);
    soundPlayer.playTaskComplete();
    
    // Ejecutar callback si está definido
    if (onOverrideSuccess) {
      console.log('✅ Activando tarea después del override...');
      // Usar setTimeout simple y directo
      setTimeout(() => {
        console.log('🎯 Llamando onClick...');
        onOverrideSuccess();
      }, 200); // Aumentar el delay para dar tiempo a que se actualice el estado
    }
  }, [onOverrideSuccess]);

  // Función para manejar el submit del modal
  const handlePasswordSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    
    if (password === expectedPassword) {
      // Contraseña correcta - ejecutar override
      handleModalClose();
      executeOverride();
    } else {
      // Contraseña incorrecta
      setPasswordError(true);
      soundPlayer.playError();
      
      // Limpiar error después de 2 segundos
      setTimeout(() => {
        setPasswordError(false);
      }, 2000);
    }
  }, [password, expectedPassword, handleModalClose, executeOverride]);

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