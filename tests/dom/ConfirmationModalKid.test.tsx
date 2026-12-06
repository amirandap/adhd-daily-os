// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConfirmationModalKid } from '../../src/components/ConfirmationModalKid';
import type { Reward } from '../../src/models/interfaces';

const reward = { id: 'r1', name: 'Helado', emoji: '🍦', cost: 10 } as unknown as Reward;

function setup(props: Partial<React.ComponentProps<typeof ConfirmationModalKid>> = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(<ConfirmationModalKid isOpen reward={reward} onConfirm={onConfirm} onCancel={onCancel} {...props} />);
  return { onConfirm, onCancel };
}

describe('ConfirmationModalKid', () => {
  it('has dialog semantics', () => {
    setup();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName('¿COMPRAR?');
    expect(dialog).toHaveAccessibleDescription('Helado');
  });

  it('confirm is enabled when nothing is redeeming and calls onConfirm', () => {
    const { onConfirm } = setup({ redeeming: { other: true } });
    const btn = screen.getByRole('button', { name: 'Sí, comprar' });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('confirm is disabled while redeeming[reward.id]', () => {
    const { onConfirm } = setup({ redeeming: { r1: true } });
    const btn = screen.getByRole('button', { name: 'Sí, comprar' });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('confirm is disabled when prerequisites are not met', () => {
    setup({ reward: { ...reward, prerequisiteStatus: { eligible: false, missing: [] } } as unknown as Reward });
    expect(screen.getByRole('button', { name: 'Completa las actividades pendientes' })).toBeDisabled();
  });

  it('cancel button and Escape call onCancel; the error is announced as an alert', () => {
    const { onCancel } = setup({ redeemError: 'Sin monedas' });
    expect(screen.getByRole('alert')).toHaveTextContent('Sin monedas');
    fireEvent.click(screen.getByRole('button', { name: 'No comprar' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('renders nothing without a reward', () => {
    setup({ reward: null });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
