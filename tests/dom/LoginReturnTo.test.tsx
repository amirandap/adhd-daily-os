// @vitest-environment jsdom
/** Login de padre: vuelve a la URL pedida (returnTo seguro) y, sin ella, a `/` (que decide por perfil). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  signIn: vi.fn(),
  getSession: vi.fn(),
  auth: { login: vi.fn(), isAuthenticated: true },
}));

vi.mock('../../src/core/services/auth-client', () => ({
  authClient: { signIn: { email: mocks.signIn }, getSession: mocks.getSession },
}));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => mocks.auth }));
vi.mock('../../src/core/services/api.service', () => ({ AuthRepository: { getUsers: vi.fn(), login: vi.fn() } }));

import { LoginView } from '../../src/components/LoginView';

const renderLogin = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/login" element={<LoginView />} />
        <Route path="/" element={<div>HOME</div>} />
        <Route path="/miranda/chichi" element={<div>PANTALLA-CHICHI</div>} />
      </Routes>
    </MemoryRouter>,
  );

const submit = () => {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'p@example.test' } });
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'pw' } });
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
};

beforeEach(() => {
  mocks.signIn.mockReset().mockResolvedValue({ error: null });
  mocks.getSession.mockReset().mockResolvedValue({});
});

describe('LoginView returnTo', () => {
  it('vuelve a la URL pedida tras iniciar sesión', async () => {
    renderLogin('/login?returnTo=%2Fmiranda%2Fchichi');
    submit();
    expect(await screen.findByText('PANTALLA-CHICHI')).toBeInTheDocument();
  });

  it('sin returnTo el destino sigue siendo `/`', async () => {
    renderLogin('/login');
    submit();
    expect(await screen.findByText('HOME')).toBeInTheDocument();
  });

  it.each(['https%3A%2F%2Fevil.example%2F', '%2F%2Fevil.example', '%2F%5Cevil.example'])(
    'returnTo externo (%s) se ignora y va a `/`',
    async raw => {
      renderLogin(`/login?returnTo=${raw}`);
      submit();
      expect(await screen.findByText('HOME')).toBeInTheDocument();
    },
  );

  it('si la sesión nunca se refleja, avisa en vez de quedarse colgado', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mocks.auth.isAuthenticated = false;
    renderLogin('/login?returnTo=%2Fmiranda%2Fchichi');
    submit();
    await act(async () => { await vi.advanceTimersByTimeAsync(100); }); // signIn + getSession resueltos; arranca la espera
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo confirmar la sesión');
    mocks.auth.isAuthenticated = true;
  });
});
