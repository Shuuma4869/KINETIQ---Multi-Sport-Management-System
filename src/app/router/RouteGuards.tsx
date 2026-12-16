import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Role } from '../../domains/shared/types';
import { useCurrentAccount } from '../../shared/api/clientStore';

export const ProtectedRoute: React.FC<{
  allowedRoles: Role[];
  children: React.ReactNode;
}> = ({ allowedRoles, children }) => {
  const account = useCurrentAccount();
  const location = useLocation();

  if (!account || account.status !== 'ACTIVE') {
    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  }

  if (!allowedRoles.includes(account.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <>{children}</>;
};
