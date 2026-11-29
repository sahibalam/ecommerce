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

export default function App() {
  return (
    <BrowserRouter>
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

          <Route
            path="cart"
            element={
              <StaticPage
                title="Shopping cart"
                message="Shopping cart functionality is coming soon."
              />
            }
          />

          <Route
            path="account"
            element={
              <StaticPage
                title="My account"
                message="Customer accounts are coming soon."
              />
            }
          />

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
    </BrowserRouter>
  );
}
