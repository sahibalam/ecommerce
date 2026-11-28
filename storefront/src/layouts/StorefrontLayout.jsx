import {
  Link,
  NavLink,
  Outlet
} from "react-router-dom";

import { ShoppingBag, UserRound } from "lucide-react";
import { brand } from "../config/brand";

const copyrightYear = new Date().getFullYear();

export default function StorefrontLayout() {
  return (
    <div className="storefront">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <header className="site-header">
        <div className="container header-inner">
          <Link className="brand-name" to="/">
            {brand.name}
          </Link>

          <nav aria-label="Main navigation">
            <NavLink to="/" end>Home</NavLink>
            <NavLink to="/products">Shop</NavLink>
            <NavLink to="/about">About</NavLink>
            <NavLink to="/contact">Contact</NavLink>
          </nav>

          <div className="header-actions">
            <Link to="/account" aria-label="Account">
              <UserRound size={22} />
            </Link>

            <Link to="/cart" aria-label="Shopping cart">
              <ShoppingBag size={22} />
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="container main-content">
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="container">
          <strong>{brand.name}</strong>
          <p>{brand.tagline}</p>
          <small>
            © {copyrightYear} {brand.name}
          </small>
        </div>
      </footer>
    </div>
  );
}
