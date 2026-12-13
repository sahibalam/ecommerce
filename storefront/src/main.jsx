
import "./styles/customer-auth.css";
import "./styles/product-details.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { brand } from "./config/brand";
import "./styles/global.css";
import "./styles/storefront-design.css";
import "./styles/product-footer.css";
import "./styles/shop.css";
import "./styles/premium-elegance.css";

document.title = brand.appName;

for (const [name, value] of Object.entries(brand.theme)) {
  document.documentElement.style.setProperty(
    `--color-${name}`,
    value
  );
}

for (const [name, value] of Object.entries(brand.typography)) {
  document.documentElement.style.setProperty(
    `--font-${name}`,
    value
  );
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);
