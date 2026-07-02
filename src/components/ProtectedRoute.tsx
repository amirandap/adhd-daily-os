import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredRole?: 'child' | 'parent';
}

export function ProtectedRoute({ children, requiredRole }: ProtectedRouteProps) {
  const { isAuthenticated, isLoading, user, betterAuthSession } = useAuth();

  if (isLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', fontSize: '2rem' }}>
        ⏳
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // better-auth sessions (email/password login) only exist for parents — kids
  // never sign up that way — so any better-auth session satisfies "parent".
  // The legacy `user.role` field covers the PIN-login path instead.
  const hasRequiredRole =
    user?.role === requiredRole ||
    (requiredRole === 'parent' && !!betterAuthSession?.user);

  if (requiredRole && !hasRequiredRole) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
