import { Navigate, Outlet } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import SessionLoader from "../components/SessionLoader";

export default function PublicRoute() {
  const {
    loading,
    isAuthenticated
  } = useAuth();

  if (loading) {
    return <SessionLoader />;
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
