import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Spinner from '../components/common/Spinner.jsx';

/**
 * Guards the staff area: visitors must be signed in with one of `roles`.
 * Customers who land here are sent back to their own dashboard. The API
 * enforces the same rule — this only keeps the screens out of sight.
 */
export default function RequireRole({ roles = ['admin', 'staff'] }) {
  const { user, checking } = useAuth();
  const location = useLocation();
  if (checking) return <div className="page-loading"><Spinner size={28} label="Checking your session…" /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (!roles.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}
