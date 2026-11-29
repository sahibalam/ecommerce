import CartProvider from "./context/CartProvider";
import "./styles/cart.css";
import CustomerAuthProvider from "./context/CustomerAuthProvider";
import CustomerRoute from "./components/auth/CustomerRoute";

import { lazy, Suspense } from "react";
import RouteSeo from "./components/seo/RouteSeo";
import { LoadingState } from "./components/common/AsyncState";
import {
  BrowserRouter,
  Routes,
  Route
} from "react-router-dom";

import StorefrontLayout from "./layouts/StorefrontLayout";
const HomePage = lazy(() => import("./pages/HomePage"));
const ProductsPage = lazy(() => import("./pages/ProductsPage"));
const ProductDetailsPage = lazy(() => import("./pages/ProductDetailsPage"));
const StaticPage = lazy(() => import("./pages/StaticPage"));

const LoginPage = lazy(() => import("./pages/account/LoginPage"));
const RegisterPage = lazy(() => import("./pages/account/RegisterPage"));
const AccountPage = lazy(() => import("./pages/account/AccountPage"));
const AccountSecurityPage = lazy(() => import("./pages/account/AccountSecurityPage"));
const AddressesPage = lazy(() => import("./pages/account/AddressesPage"));
const OrdersPage = lazy(() => import("./pages/account/OrdersPage"));
const OrderDetailsPage = lazy(() => import("./pages/account/OrderDetailsPage"));

const CartPage = lazy(() => import("./pages/CartPage"));
const CheckoutPage = lazy(() => import("./pages/CheckoutPage"));

export default function App() {
  return (
    <BrowserRouter>
      <CustomerAuthProvider>
      <CartProvider>
      <RouteSeo />
      <Suspense fallback={<LoadingState />}>
      <Routes>
        <Route element={<StorefrontLayout />}>
          <Route index element={<HomePage />} />

          <Route
            path="products"
            element={<ProductsPage />}
          />

          <Route
            path="products/:slug"
            element={<ProductDetailsPage />}
          />

          <Route
            path="categories/:slug"
            element={<ProductsPage type="category" />}
          />

          <Route
            path="collections/:slug"
            element={<ProductsPage type="collection" />}
          />

          <Route
            path="search"
            element={<ProductsPage type="search" />}
          />

          <Route path="cart" element={<CartPage />} />
          <Route path="checkout" element={<CheckoutPage />} />


          <Route path="login" element={
            <CustomerRoute guestOnly>
              <LoginPage />
            </CustomerRoute>
          } />

          <Route path="register" element={
            <CustomerRoute guestOnly>
              <RegisterPage />
            </CustomerRoute>
          } />

          <Route path="account" element={
            <CustomerRoute>
              <AccountPage />
            </CustomerRoute>
          } />

          <Route path="account/addresses" element={
            <CustomerRoute>
              <AddressesPage />
            </CustomerRoute>
          } />

          <Route path="account/orders" element={
            <CustomerRoute>
              <OrdersPage />
            </CustomerRoute>
          } />

          <Route path="account/orders/:id" element={
            <CustomerRoute>
              <OrderDetailsPage />
            </CustomerRoute>
          } />

          <Route path="account/security" element={
            <CustomerRoute>
              <AccountSecurityPage />
            </CustomerRoute>
          } />


          <Route
            path="about"
            element={
              <StaticPage
                title="About us"
                message="Discover our beauty collection."
              />
            }
          />

          <Route
            path="contact"
            element={
              <StaticPage
                title="Contact us"
                message="Contact information will be available soon."
              />
            }
          />

          <Route
            path="*"
            element={
              <StaticPage
                title="Page not found"
                message="The requested page does not exist."
              />
            }
          />
        </Route>
      </Routes>
      </Suspense>
    </CartProvider>
    </CustomerAuthProvider>
    </BrowserRouter>
  );
}
