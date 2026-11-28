import { Navigate, Outlet } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import SessionLoader from "../components/SessionLoader";

export default function ProtectedRoute() {
  const {
    loading,
    isAuthenticated
  } = useAuth();

  if (loading) {
    return <SessionLoader />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
