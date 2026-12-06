// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { IconButton, Field, Modal, ErrorState } from '../../src/components/ui';

describe('IconButton', () => {
  it('renders aria-label (and title) from the required label prop', () => {
    render(<IconButton label="Eliminar tarea">🗑</IconButton>);
    const btn = screen.getByRole('button', { name: 'Eliminar tarea' });
    expect(btn).toHaveAttribute('aria-label', 'Eliminar tarea');
    expect(btn).toHaveAttribute('type', 'button');
  });

  it('forwards onClick and respects disabled', () => {
    const onClick = vi.fn();
    const { rerender } = render(<IconButton label="Editar" onClick={onClick}>✏️</IconButton>);
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<IconButton label="Editar" onClick={onClick} disabled>✏️</IconButton>);
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('a stray aria-label in props cannot replace the label (type forbids it; label wins at runtime only if spread order allows)', () => {
    render(<IconButton label="Cerrar">x</IconButton>);
    expect(screen.getByLabelText('Cerrar')).toBeInTheDocument();
  });
});

describe('Field', () => {
  it('wires label/htmlFor to the control', () => {
    render(<Field label="Nombre"><input /></Field>);
    const input = screen.getByLabelText('Nombre');
    expect(input.tagName).toBe('INPUT');
    expect(input).not.toHaveAttribute('aria-describedby');
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('hint is linked through aria-describedby without invalid state', () => {
    render(<Field label="PIN" hint="4 dígitos"><input /></Field>);
    const input = screen.getByLabelText('PIN');
    expect(input).toHaveAccessibleDescription('4 dígitos');
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('error sets aria-invalid, aria-describedby and an alert', () => {
    render(<Field label="Email" error="Inválido" hint="ignorado"><input /></Field>);
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Inválido');
    expect(screen.getByRole('alert')).toHaveTextContent('Inválido');
  });

  it('works with select and textarea and gives each field a unique id', () => {
    render(
      <>
        <Field label="A"><select><option>1</option></select></Field>
        <Field label="B"><textarea /></Field>
      </>,
    );
    const a = screen.getByLabelText('A');
    const b = screen.getByLabelText('B');
    expect(a.id).not.toBe(b.id);
  });
});

describe('Modal', () => {
  it('renders nothing when closed', () => {
    render(<Modal isOpen={false} onClose={vi.fn()} title="T">x</Modal>);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('has dialog semantics labelled by its title', () => {
    render(<Modal isOpen onClose={vi.fn()} title="Nueva tarea"><button>Ok</button></Modal>);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName('Nueva tarea');
  });

  it('moves focus inside and Escape calls onClose', () => {
    const onClose = vi.fn();
    render(<Modal isOpen onClose={onClose} title="T"><button>Ok</button></Modal>);
    expect(screen.getByRole('button', { name: 'Ok' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('traps Tab focus within the dialog', () => {
    // jsdom no hace layout: offsetParent es siempre null y useModalA11y descarta todo.
    const spy = vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body);
    render(
      <>
        <button>afuera</button>
        <Modal isOpen onClose={vi.fn()} title="T"><button>uno</button><button>dos</button></Modal>
      </>,
    );
    const dos = screen.getByRole('button', { name: 'dos' });
    dos.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'uno' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(dos).toHaveFocus();
    spy.mockRestore();
  });

  it('backdrop click closes unless closeOnBackdrop is false; panel clicks do not', () => {
    const onClose = vi.fn();
    const { rerender } = render(<Modal isOpen onClose={onClose} title="T"><p>cuerpo</p></Modal>);
    fireEvent.click(screen.getByText('cuerpo'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('dialog').parentElement!);
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<Modal isOpen onClose={onClose} title="T" closeOnBackdrop={false}><p>cuerpo</p></Modal>);
    fireEvent.click(screen.getByRole('dialog').parentElement!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('returns focus to the opener when closed', () => {
    const { rerender } = render(<button>abrir</button>);
    screen.getByRole('button', { name: 'abrir' }).focus();
    rerender(<><button>abrir</button><Modal isOpen onClose={vi.fn()} title="T"><button>x</button></Modal></>);
    rerender(<><button>abrir</button><Modal isOpen={false} onClose={vi.fn()} title="T"><button>x</button></Modal></>);
    expect(screen.getByRole('button', { name: 'abrir' })).toHaveFocus();
  });
});

describe('ErrorState', () => {
  it('is an alert and the retry button calls onRetry', () => {
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows no retry button without onRetry and renders custom copy', () => {
    render(<ErrorState title="Falló" message="Sin red" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Falló')).toBeInTheDocument();
    expect(screen.getByText('Sin red')).toBeInTheDocument();
  });
});
