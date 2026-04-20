/// <reference types="vite/client" />

interface Window {
  /** FullyKiosk Browser JS API */
  fully?: {
    loadStartUrl(): void;
    loadURL(url: string): void;
    showToast(message: string): void;
    goBack?(): void;
  };
}
