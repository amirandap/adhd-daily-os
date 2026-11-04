import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ConfirmDialog } from '../src/components/ConfirmDialog';
import { NotFoundView } from '../src/components/NotFoundView';

const noop = () => {};

function renderDialog(props: Partial<Parameters<typeof ConfirmDialog>[0]> = {}) {
  return renderToStaticMarkup(
    createElement(ConfirmDialog, {
      title: 'Eliminar tarea',
      message: 'No se puede deshacer.',
      confirmLabel: 'Sí, eliminar tarea',
      onConfirm: noop,
      onCancel: noop,
      ...props,
    }),
  );
}

describe('ConfirmDialog', () => {
  it('expone rol alertdialog con título y mensaje enlazados', () => {
    const html = renderDialog();
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain('aria-labelledby="confirm-dialog-title"');
    expect(html).toContain('aria-describedby="confirm-dialog-message"');
    expect(html).toContain('Eliminar tarea');
    expect(html).toContain('No se puede deshacer.');
  });

  it('el botón de confirmar nombra la acción y cancelar tiene texto por defecto', () => {
    const html = renderDialog();
    expect(html).toContain('Sí, eliminar tarea');
    expect(html).toContain('Cancelar');
  });

  it('usa rojo solo cuando la acción es destructiva', () => {
    expect(renderDialog({ destructive: true })).toContain('bg-red-600');
    expect(renderDialog()).not.toContain('bg-red-600');
  });
});

describe('NotFoundView', () => {
  it('muestra el 404 y un enlace de vuelta al inicio', () => {
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(NotFoundView)),
    );
    expect(html).toContain('Esta página no existe');
    expect(html).toMatch(/<a [^>]*href="\/"[^>]*>Volver al inicio<\/a>/);
  });
});
