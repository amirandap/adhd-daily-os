import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LoadingState } from './ui';
import { loginPathWithReturn } from '../utils/returnTo';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredRole?: 'child' | 'parent';
}

const Spinner = () => (
  <div className="h-dvh flex items-center justify-center bg-slate-50">
    <LoadingState message="Cargando..." />
  </div>
);

export function ProtectedRoute({ children, requiredRole }: ProtectedRouteProps) {
  const { isAuthenticated, isLoading, isSessionLoading, user, betterAuthSession } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <Spinner />;
  }

  if (!isAuthenticated) {
    // Tras el login se vuelve a la URL pedida (returnTo seguro); sin URL concreta el destino sigue siendo `/`.
    return <Navigate to={loginPathWithReturn(`${location.pathname}${location.search}${location.hash}`)} replace />;
  }

  // better-auth sessions (email/password login) only exist for parents — kids
  // never sign up that way — so any better-auth session satisfies "parent".
  // The legacy `user.role` field covers the PIN-login path instead.
  const hasRequiredRole =
    user?.role === requiredRole ||
    (requiredRole === 'parent' && !!betterAuthSession?.user);

  if (requiredRole && !hasRequiredRole) {
    // Tablet compartido: el JWT de PIN resuelve síncrono pero la cookie de padre
    // no. Rebotar antes de que `useSession` responda tumbaría una carga en frío
    // legítima de /admin o /papa. Solo espera en rutas con requiredRole — las de
    // Chichi no pasan por aquí y siguen sin frame en blanco.
    if (isSessionLoading) {
      return <Spinner />;
    }
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
