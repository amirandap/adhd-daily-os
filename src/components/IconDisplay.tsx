import type { FC } from 'react';
import { motion } from 'framer-motion';
import { normalizeIcon } from '../utils/iconHelpers';

interface IconDisplayProps {
  icon?: string;
  category?: string;
  size?: number;
  className?: string;
  animate?: boolean;
  animationType?: 'spin' | 'bounce' | 'pulse' | 'shake' | 'celebration';
  entityType?: 'task' | 'reward'; // DEPRECATED: 'extra_task' eliminado (2025-01-13)
}

export const IconDisplay: FC<IconDisplayProps> = ({ 
  icon, 
  category,
  size = 24, 
  className = '',
  animate = false,
  animationType = 'pulse',
  entityType = 'task'
}) => {
  // Obtener el icono seguro para mostrar
  const safeIcon = normalizeIcon(icon, category, entityType);
  
  // Check if it's an SVG path (starts with / or contains .svg)
  const isSvgPath = typeof safeIcon === 'string' && (safeIcon.startsWith('/') || safeIcon.includes('.svg'));
  
  // Animation configurations for different types
  const getAnimationProps = () => {
    if (!animate) return {};
    
    switch (animationType) {
      case 'spin':
        return {
          animate: { rotate: 360 },
          transition: { duration: 1, repeat: Infinity }
        };
      case 'bounce':
        return {
          animate: { y: [0, -10, 0] },
          transition: { duration: 0.6, repeat: Infinity }
        };
      case 'pulse':
        return {
          animate: { scale: [1, 1.1, 1] },
          transition: { duration: 1, repeat: Infinity }
        };
      case 'shake':
        return {
          animate: { x: [0, -5, 5, -5, 5, 0] },
          transition: { duration: 0.5 }
        };
      case 'celebration':
        return {
          animate: {
            scale: [1, 1.3, 1.1, 1.3, 1],
            rotate: [0, 10, -10, 10, 0],
            y: [0, -8, 0, -5, 0]
          },
          transition: { 
            duration: 1.5,
            times: [0, 0.3, 0.5, 0.7, 1]
          }
        };
      default:
        return {};
    }
  };
  
  const animationProps = getAnimationProps();
  
  if (isSvgPath) {
    const MotionImg = motion.img;
    
    return (
      <MotionImg
        src={icon}
        alt="Icon"
        width={size}
        height={size}
        className={`inline-block ${className}`}
        style={{ 
          width: size, 
          height: size,
          objectFit: 'contain'
        }}
        {...animationProps}
      />
    );
  }
  
  // For emojis, calculate the text size based on the pixel size
  const fontSize = Math.max(size / 16, 0.75); // Minimum 0.75rem
  
  return (
    <motion.span 
      className={`inline-block ${className}`}
      style={{ 
        fontSize: `${fontSize}rem`,
        lineHeight: 1,
        width: size,
        height: size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}
      {...animationProps}
    >
      {safeIcon}
    </motion.span>
  );
};