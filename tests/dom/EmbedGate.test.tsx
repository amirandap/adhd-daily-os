// @vitest-environment jsdom
/**
 * EmbedGate: el alcance sale del servidor (`/api/embed/status`), se publica por contexto y las
 * pantallas que escriben (tienda, incentivos) no se abren con el alcance `read`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), token: 'cre_fake' as string | null }));

vi.mock('../../src/services/apiFetch', () => {
  class ApiError extends Error {
    status: number;
    constructor(message: string, init: { status: number }) {
      super(message);
      this.status = init.status;
    }
  }
  return { ApiError, apiFetch: mocks.apiFetch };
});
vi.mock('../../src/services/embedSession', () => ({ getEmbedToken: () => mocks.token }));

import { EmbedGate } from '../../src/components/EmbedGate';
import { isEmbedReadOnly, useEmbedScope } from '../../src/services/embedScope';
import { ApiError } from '../../src/services/apiFetch';

/** Imita a TimelineView: habilita el círculo solo si el alcance lo permite. */
const Probe = () => {
  const readOnly = isEmbedReadOnly(true, useEmbedScope());
  return <button type="button" disabled={readOnly}>círculo</button>;
};

const renderGate = (ui: ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};

beforeEach(() => {
  mocks.token = 'cre_fake';
  mocks.apiFetch.mockReset();
});

describe('EmbedGate', () => {
  it('alcance interactive: habilita el círculo', async () => {
    mocks.apiFetch.mockResolvedValue({ ok: true, scope: 'interactive' });
    renderGate(<EmbedGate><Probe /></EmbedGate>);
    const button = await screen.findByRole('button', { name: 'círculo' });
    expect(button).toBeEnabled();
  });

  it('alcance read: el círculo queda deshabilitado', async () => {
    mocks.apiFetch.mockResolvedValue({ ok: true, scope: 'read' });
    renderGate(<EmbedGate><Probe /></EmbedGate>);
    expect(await screen.findByRole('button', { name: 'círculo' })).toBeDisabled();
  });

  it('un alcance ausente o desconocido (servidor viejo, "timeline:read") es de solo lectura', async () => {
    mocks.apiFetch.mockResolvedValue({ ok: true, scope: 'timeline:read' });
    renderGate(<EmbedGate><Probe /></EmbedGate>);
    expect(await screen.findByRole('button', { name: 'círculo' })).toBeDisabled();
  });

  it('tienda/incentivos (requireInteractive) no se abren con alcance read', async () => {
    mocks.apiFetch.mockResolvedValue({ ok: true, scope: 'read' });
    renderGate(<EmbedGate requireInteractive><Probe /></EmbedGate>);
    expect(await screen.findByText('Esta pantalla es solo para ver')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'círculo' })).not.toBeInTheDocument();
  });

  it('tienda/incentivos se abren con alcance interactive', async () => {
    mocks.apiFetch.mockResolvedValue({ ok: true, scope: 'interactive' });
    renderGate(<EmbedGate requireInteractive><Probe /></EmbedGate>);
    expect(await screen.findByRole('button', { name: 'círculo' })).toBeEnabled();
  });

  it('token revocado (401) → aviso, sin vista', async () => {
    mocks.apiFetch.mockRejectedValue(new ApiError('no', { status: 401 } as never));
    renderGate(<EmbedGate><Probe /></EmbedGate>);
    expect(await screen.findByText('Enlace de acceso inválido o revocado')).toBeInTheDocument();
  });

  it('sin token no consulta nada y avisa', () => {
    mocks.token = null;
    renderGate(<EmbedGate><Probe /></EmbedGate>);
    expect(screen.getByText('Falta el enlace de acceso')).toBeInTheDocument();
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });
});
