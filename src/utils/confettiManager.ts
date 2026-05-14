/**
 * ConfettiManager - Singleton para gestionar instancias de Confetti
 * Previene múltiples contextos WebGL y memory leaks
 */

type ConfettiInstance = {
  id: string;
  timestamp: number;
};

class ConfettiManager {
  private static instance: ConfettiManager;
  private activeInstances: Map<string, ConfettiInstance> = new Map();
  private maxInstances = 2; // Máximo 2 confetti simultáneos
  private cleanupCallbacks: Map<string, () => void> = new Map();

  private constructor() {
    // Singleton
    if (typeof window !== 'undefined') {
      // Cleanup on page unload
      window.addEventListener('beforeunload', () => this.destroyAll());
      
      // Cleanup on Vite HMR
      if (import.meta.hot) {
        import.meta.hot.dispose(() => {
          this.destroyAll();
        });
      }
    }
  }

  static getInstance(): ConfettiManager {
    if (!ConfettiManager.instance) {
      ConfettiManager.instance = new ConfettiManager();
    }
    return ConfettiManager.instance;
  }

  /**
   * Registra una nueva instancia de confetti
   * Si alcanza el máximo, destruye la más antigua
   */
  register(id: string, cleanup?: () => void): boolean {
    // Si ya existe esta instancia, la destruye primero
    if (this.activeInstances.has(id)) {
      this.unregister(id);
    }

    // Si alcanzamos el límite, destruir la más antigua
    if (this.activeInstances.size >= this.maxInstances) {
      const oldestId = this.getOldestInstance();
      if (oldestId) {
        this.unregister(oldestId);
      }
    }

    this.activeInstances.set(id, {
      id,
      timestamp: Date.now()
    });

    if (cleanup) {
      this.cleanupCallbacks.set(id, cleanup);
    }

    if (import.meta.env.DEV) {
      console.warn(`🎊 [ConfettiManager] Registered: ${id} (${this.activeInstances.size}/${this.maxInstances})`);
    }
    return true;
  }

  /**
   * Desregistra y limpia una instancia
   */
  unregister(id: string): void {
    const cleanup = this.cleanupCallbacks.get(id);
    if (cleanup) {
      try {
        cleanup();
      } catch (error) {
        console.warn(`⚠️  [ConfettiManager] Error cleaning up ${id}:`, error);
      }
      this.cleanupCallbacks.delete(id);
    }

    this.activeInstances.delete(id);
    if (import.meta.env.DEV) {
      console.warn(`🧹 [ConfettiManager] Unregistered: ${id} (${this.activeInstances.size}/${this.maxInstances})`);
    }
  }

  /**
   * Obtiene el ID de la instancia más antigua
   */
  private getOldestInstance(): string | null {
    let oldestId: string | null = null;
    let oldestTimestamp = Infinity;

    for (const [id, instance] of this.activeInstances) {
      if (instance.timestamp < oldestTimestamp) {
        oldestTimestamp = instance.timestamp;
        oldestId = id;
      }
    }

    return oldestId;
  }

  /**
   * Destruye todas las instancias activas
   */
  destroyAll(): void {
    if (import.meta.env.DEV) {
      console.warn(`🧹 [ConfettiManager] Destroying all instances (${this.activeInstances.size})`);
    }
    
    for (const id of Array.from(this.activeInstances.keys())) {
      this.unregister(id);
    }
  }

  /**
   * Verifica si una instancia está registrada
   */
  isRegistered(id: string): boolean {
    return this.activeInstances.has(id);
  }

  /**
   * Obtiene el número de instancias activas
   */
  getActiveCount(): number {
    return this.activeInstances.size;
  }
}

export const confettiManager = ConfettiManager.getInstance();
