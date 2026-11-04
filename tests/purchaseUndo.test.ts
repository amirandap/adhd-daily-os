import { describe, expect, it } from 'vitest';
import {
  describeUndoError,
  isTerminalUndoError,
  isUndoExpired,
  toActiveUndo,
  undoButtonLabel,
  undoCountdownText,
  undoSecondsLeft,
  undoSuccessMessage,
} from '../src/utils/purchaseUndo';

const NOW = 1_000_000;

describe('toActiveUndo', () => {
  it('ancla la ventana al reloj del cliente', () => {
    expect(toActiveUndo({ redemptionId: 7, windowSeconds: 30 }, NOW)).toEqual({
      redemptionId: 7,
      expiresAt: NOW + 30_000,
    });
  });

  it.each([null, undefined, { redemptionId: 1, windowSeconds: 0 }, { redemptionId: NaN, windowSeconds: 30 }])(
    'devuelve null sin oferta válida (%j)',
    (offer) => {
      expect(toActiveUndo(offer, NOW)).toBeNull();
    },
  );
});

describe('cuenta regresiva', () => {
  it('redondea hacia arriba y nunca baja de 0', () => {
    expect(undoSecondsLeft(NOW + 29_001, NOW)).toBe(30);
    expect(undoSecondsLeft(NOW + 1, NOW)).toBe(1);
    expect(undoSecondsLeft(NOW, NOW)).toBe(0);
    expect(undoSecondsLeft(NOW - 5_000, NOW)).toBe(0);
  });

  it('isUndoExpired coincide con 0 segundos', () => {
    expect(isUndoExpired(NOW + 500, NOW)).toBe(false);
    expect(isUndoExpired(NOW, NOW)).toBe(true);
  });

  it('los textos usan palabras y número, con singular correcto', () => {
    expect(undoButtonLabel(12)).toBe('Deshacer compra (12 s)');
    expect(undoCountdownText(1)).toBe('Te queda 1 segundo para deshacer');
    expect(undoCountdownText(5)).toBe('Te quedan 5 segundos para deshacer');
  });

  it('el mensaje de éxito pluraliza las monedas', () => {
    expect(undoSuccessMessage(1)).toBe('Compra deshecha. Te devolvimos 1 moneda.');
    expect(undoSuccessMessage(10)).toBe('Compra deshecha. Te devolvimos 10 monedas.');
  });
});

describe('errores', () => {
  it('ramifica por código, sin importar mayúsculas', () => {
    expect(describeUndoError('REDEMPTION_UNDO_EXPIRED')).toContain('Ya pasó el tiempo');
    expect(describeUndoError('redemption_not_found')).toContain('ya se deshizo');
    expect(describeUndoError('REDEMPTION_NOT_UNDOABLE')).toContain('no se puede deshacer');
  });

  it('usa un mensaje genérico para códigos desconocidos o red caída', () => {
    expect(describeUndoError(null)).toContain('Inténtalo otra vez');
    expect(describeUndoError('OTRO')).toContain('Inténtalo otra vez');
  });

  it('solo los errores de negocio cierran la oferta; los demás permiten reintentar', () => {
    expect(isTerminalUndoError('REDEMPTION_UNDO_EXPIRED')).toBe(true);
    expect(isTerminalUndoError('REDEMPTION_NOT_FOUND')).toBe(true);
    expect(isTerminalUndoError(null)).toBe(false);
    expect(isTerminalUndoError('INTERNAL_ERROR')).toBe(false);
  });
});
