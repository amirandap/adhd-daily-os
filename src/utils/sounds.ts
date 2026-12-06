// Sistema de sonidos usando Web Audio API
// Genera sonidos programáticamente sin necesidad de archivos de audio

import { getEffectiveSensory, vibrate } from './sensory';

// Declaración de tipo para navegadores con prefijo webkit
declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

class SoundGenerator {
  private audioContext: AudioContext | null = null;

  private getAudioContext(): AudioContext {
    if (!this.audioContext) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      this.audioContext = new AudioContextClass();
    }
    return this.audioContext;
  }

  // Sonido de celebración cuando se completa una tarea
  playTaskComplete() {
    vibrate([30]);
    if (!getEffectiveSensory().sounds) return;
    const ctx = this.getAudioContext();
    const now = ctx.currentTime;

    // Secuencia de notas alegres: Do-Mi-Sol ascendente
    const notes = [
      { freq: 523.25, time: 0 },     // Do (C5)
      { freq: 659.25, time: 0.1 },   // Mi (E5)
      { freq: 783.99, time: 0.2 },   // Sol (G5)
    ];

    notes.forEach(({ freq, time }) => {
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      oscillator.type = 'sine';
      oscillator.frequency.value = freq;

      // Envolvente ADSR para sonido más natural
      const startTime = now + time;
      gainNode.gain.setValueAtTime(0, startTime);
      gainNode.gain.linearRampToValueAtTime(0.3, startTime + 0.02); // Attack
      gainNode.gain.exponentialRampToValueAtTime(0.1, startTime + 0.15); // Decay/Sustain
      gainNode.gain.exponentialRampToValueAtTime(0.01, startTime + 0.25); // Release

      oscillator.start(startTime);
      oscillator.stop(startTime + 0.25);
    });

    // Agregar efecto de brillo con frecuencia más alta
    const sparkle = ctx.createOscillator();
    const sparkleGain = ctx.createGain();
    
    sparkle.connect(sparkleGain);
    sparkleGain.connect(ctx.destination);
    
    sparkle.type = 'sine';
    sparkle.frequency.value = 1318.51; // Mi alta (E6)
    
    sparkleGain.gain.setValueAtTime(0, now + 0.3);
    sparkleGain.gain.linearRampToValueAtTime(0.15, now + 0.32);
    sparkleGain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);
    
    sparkle.start(now + 0.3);
    sparkle.stop(now + 0.5);
  }

  // Sonido de compra/canje de recompensa
  playPurchase() {
    vibrate([30]);
    if (!getEffectiveSensory().sounds) return;
    const ctx = this.getAudioContext();
    const now = ctx.currentTime;

    // Sonido de "cha-ching" de moneda/caja registradora
    // Secuencia: nota alta → nota baja con efecto metálico
    
    // Primera nota (ding)
    const ding = ctx.createOscillator();
    const dingGain = ctx.createGain();
    
    ding.connect(dingGain);
    dingGain.connect(ctx.destination);
    
    ding.type = 'triangle';
    ding.frequency.value = 1760; // La alta (A6)
    
    dingGain.gain.setValueAtTime(0, now);
    dingGain.gain.linearRampToValueAtTime(0.4, now + 0.01);
    dingGain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
    
    ding.start(now);
    ding.stop(now + 0.3);

    // Segunda nota (cash)
    const cash = ctx.createOscillator();
    const cashGain = ctx.createGain();
    
    cash.connect(cashGain);
    cashGain.connect(ctx.destination);
    
    cash.type = 'triangle';
    cash.frequency.value = 880; // La media (A5)
    
    cashGain.gain.setValueAtTime(0, now + 0.05);
    cashGain.gain.linearRampToValueAtTime(0.35, now + 0.06);
    cashGain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
    
    cash.start(now + 0.05);
    cash.stop(now + 0.4);

    // Efecto de brillo metálico
    const shimmer = ctx.createOscillator();
    const shimmerGain = ctx.createGain();
    
    shimmer.connect(shimmerGain);
    shimmerGain.connect(ctx.destination);
    
    shimmer.type = 'sine';
    shimmer.frequency.value = 2637; // Mi muy alta (E7)
    
    shimmerGain.gain.setValueAtTime(0, now + 0.1);
    shimmerGain.gain.linearRampToValueAtTime(0.1, now + 0.12);
    shimmerGain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
    
    shimmer.start(now + 0.1);
    shimmer.stop(now + 0.35);
  }

  // Sonido de error/shake
  playError() {
    vibrate([60, 40, 60]);
    if (!getEffectiveSensory().sounds) return;
    const ctx = this.getAudioContext();
    const now = ctx.currentTime;

    // Sonido de "buzz" corto
    const buzz = ctx.createOscillator();
    const buzzGain = ctx.createGain();
    
    buzz.connect(buzzGain);
    buzzGain.connect(ctx.destination);
    
    buzz.type = 'sawtooth';
    buzz.frequency.value = 100; // Frecuencia baja
    
    buzzGain.gain.setValueAtTime(0, now);
    buzzGain.gain.linearRampToValueAtTime(0.15, now + 0.02);
    buzzGain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
    
    buzz.start(now);
    buzz.stop(now + 0.15);
  }

  // Sonido cuando se ganan monedas extra
  playCoinsEarned() {
    vibrate([20]);
    if (!getEffectiveSensory().sounds) return;
    const ctx = this.getAudioContext();
    const now = ctx.currentTime;

    // Secuencia rápida de notas ascendentes (como recoger monedas)
    const coinNotes = [
      { freq: 659.25, time: 0 },      // Mi (E5)
      { freq: 783.99, time: 0.05 },   // Sol (G5)
      { freq: 987.77, time: 0.1 },    // Si (B5)
      { freq: 1318.51, time: 0.15 },  // Mi alta (E6)
    ];

    coinNotes.forEach(({ freq, time }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.type = 'square';
      osc.frequency.value = freq;

      const startTime = now + time;
      gain.gain.setValueAtTime(0, startTime);
      gain.gain.linearRampToValueAtTime(0.2, startTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.01, startTime + 0.12);

      osc.start(startTime);
      osc.stop(startTime + 0.12);
    });
  }
}

// Instancia singleton
export const soundPlayer = new SoundGenerator();
