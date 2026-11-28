import CatalogPage from "./pages/catalog/CatalogPage";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate
} from "react-router-dom";

import AuthProvider from "./context/AuthProvider";

import ProtectedRoute from "./routes/ProtectedRoute";
import PublicRoute from "./routes/PublicRoute";

import AdminLayout from "./layouts/AdminLayout";
import LoginPage from "./pages/auth/LoginPage";
import DashboardPage from "./pages/dashboard/DashboardPage";
import ModulePage from "./pages/shared/ModulePage";
import SettingsPage from "./pages/settings/SettingsPage";

import navigation from "./config/navigation";

const modules = navigation
  .flatMap(group => group.items)
  .filter(item => item.path !== "/dashboard");

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route
            path="/"
            element={<Navigate to="/dashboard" replace />}
          />

          <Route element={<PublicRoute />}>
            <Route path="/login" element={<LoginPage />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route element={<AdminLayout />}>
              <Route
                path="/dashboard"
                element={<DashboardPage />}
              />

              {modules.map(item => (
                <Route
                  key={item.path}
                  path={item.path}
                  element={
    item.path === "/settings"
      ? <SettingsPage />
      : item.path === "/categories" ? (
    <CatalogPage key="categories" type="categories" />
  ) : item.path === "/collections" ? (
    <CatalogPage key="collections" type="collections" />
  ) : (
    <ModulePage title={item.label} />
  )
  }
                />
              ))}
            </Route>
          </Route>

          <Route
            path="*"
            element={<Navigate to="/dashboard" replace />}
          />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
