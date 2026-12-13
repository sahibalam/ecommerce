import { lazy, Suspense } from "react";





import {
  createBrowserRouter,
  createRoutesFromElements,
  RouterProvider,
  Outlet,
  Route,
  Navigate
} from "react-router-dom";

import AuthProvider from "./context/AuthProvider";

import ProtectedRoute from "./routes/ProtectedRoute";
import PublicRoute from "./routes/PublicRoute";

import AdminLayout from "./layouts/AdminLayout";
import LoginPage from "./pages/auth/LoginPage";

import ModulePage from "./pages/shared/ModulePage";


import navigation from "./config/navigation";

const CatalogPage = lazy(() => import("./pages/catalog/CatalogPage"));
const ProductCreatePage = lazy(() => import("./pages/products/ProductCreatePage"));
const ProductListPage = lazy(() => import("./pages/products/ProductListPage"));
const ProductEditPage = lazy(() => import("./pages/products/ProductEditPage"));
const ProductDetailsPage = lazy(() => import("./pages/products/ProductDetailsPage"));
const ProductVariantsPage = lazy(() => import("./pages/products/ProductVariantsPage"));
const InventoryPage = lazy(() => import("./pages/inventory/InventoryPage"));
const DashboardPage = lazy(() => import("./pages/dashboard/DashboardPage"));
const SettingsPage = lazy(() => import("./pages/settings/SettingsPage"));
const IntegrationsPage = lazy(() => import("./pages/integrations/IntegrationsPage"));
const ShippingPage = lazy(() => import("./pages/shipping/ShippingPage"));


const OrdersPage = lazy(() => import("./pages/orders/OrdersPage"));
const OrderDetailsPage = lazy(() => import("./pages/orders/OrderDetailsPage"));

const HomepageBannersPage = lazy(() => import("./pages/website/HomepageBannersPage"));
const modules = navigation
  .flatMap(group => group.items)
  .filter(item => item.path !== "/dashboard");

function AuthRoot() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  );
}

const router = createBrowserRouter(
  createRoutesFromElements(
    <Route element={<AuthRoot />}>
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

              <Route
                path="/products/new"
                element={<ProductCreatePage />}
              />

              <Route
                path="/products/:id/edit"
                element={<ProductEditPage />}
              />

              <Route
                path="/products/:id"
                element={<ProductDetailsPage />}
              />

              <Route
                path="/products/:id/variants"
                element={<ProductVariantsPage />}
              />


<Route path="/orders/:id" element={<OrderDetailsPage />} />

{modules.map(item => (
                <Route
                  key={item.path}
                  path={item.path}
                  element={
    item.path === "/website" ? <HomepageBannersPage /> : item.path === "/orders"
      ? <OrdersPage />
      : item.path === "/products"
      ? <ProductListPage />
      : item.path === "/inventory"
      ? <InventoryPage />
      : item.path === "/shipping"
      ? <ShippingPage />
      : item.path === "/integrations"
      ? <IntegrationsPage />
      : item.path === "/settings"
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
    </Route>
  )
);

export default function App() {
  return (
    <Suspense fallback={
      <div
        role="status"
        style={{
          padding: "32px",
          textAlign: "center"
        }}
      >
        Loading page...
      </div>
    }>
      <RouterProvider router={router} />
    </Suspense>
  );
}
