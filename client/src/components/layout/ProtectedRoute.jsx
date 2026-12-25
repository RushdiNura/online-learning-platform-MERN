import { Navigate, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';

// Wrap routes that require auth; optionally restrict to specific roles
const ProtectedRoute = ({ children, roles }) => {
  const { isAuthenticated, user } = useSelector((state) => state.auth);
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (roles && roles.length > 0 && !roles.includes(user?.role)) {
    let roleHome = '/dashboard';
    if (user?.role === 'admin') roleHome = '/admin/dashboard';
    else if (user?.role === 'instructor') roleHome = '/instructor/dashboard';
    return <Navigate to={roleHome} replace />;
  }

  return children;
};

export default ProtectedRoute;
