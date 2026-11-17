import PropTypes from 'prop-types';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';

export function ProtectedRoute({ children }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <p className="mx-auto max-w-6xl px-4 py-10" role="status">
        …
      </p>
    );
  }
  if (!user) return <Navigate replace state={{ from: location }} to="/login" />;
  if (user.mustChangePassword && location.pathname !== '/account/password') {
    return <Navigate replace to="/account/password" />;
  }
  return children;
}

export function RoleRoute({ role, children }) {
  const { user } = useAuth();
  if (user?.role !== role) return <Navigate replace to="/403" />;
  return children;
}

ProtectedRoute.propTypes = {
  children: PropTypes.node.isRequired,
};

RoleRoute.propTypes = {
  role: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
};
