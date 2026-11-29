import useCart from "../../hooks/useCart";
import useCustomerAuth from "../../hooks/useCustomerAuth";
import { useState } from "react";

import {
  Link,
  NavLink,
  useLocation,
  useNavigate
} from "react-router-dom";

import {
  Menu,
  X,
  Search,
  ShoppingBag,
  UserRound
} from "lucide-react";

import { brand } from "../../config/brand";

const navigation = [
  { label: "Home", to: "/" },
  { label: "Shop", to: "/products" },
  { label: "About", to: "/about" },
  { label: "Contact", to: "/contact" }
];

function HeaderContent() {
  const { cart } = useCart();
  const navigate = useNavigate();
  const { customer, loading, sessionError } = useCustomerAuth();

  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");

  function closePanels() {
    setMenuOpen(false);
    setSearchOpen(false);
  }

  function submitSearch(event) {
    event.preventDefault();

    const query = search.trim().slice(0, 100);

    if (!query) return;

    const params = new URLSearchParams({
      q: query
    });

    closePanels();
    navigate(`/search?${params.toString()}`);
  }

  function handleKeyDown(event) {
    if (event.key === "Escape") {
      closePanels();
    }
  }

  return (
    <header
      className="site-header professional-header"
      onKeyDown={handleKeyDown}
    >
      {brand.announcement.enabled &&
        brand.announcement.text && (
          <div className="announcement-bar">
            <Link to={brand.announcement.link}>
              {brand.announcement.text}
            </Link>
          </div>
        )}

      <div className="container professional-header-inner">
        <button
          type="button"
          className="icon-button mobile-menu-toggle"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="mobile-navigation"
          onClick={() => {
            setMenuOpen(value => !value);
            setSearchOpen(false);
          }}
        >
          {menuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>

        <Link
          className="professional-brand"
          to="/"
          onClick={closePanels}
        >
          {brand.logo.url ? (
            <img
              src={brand.logo.url}
              alt={brand.logo.alt}
              className="brand-logo"
            />
          ) : (
            <span>{brand.name}</span>
          )}
        </Link>

        <nav
          className="desktop-navigation"
          aria-label="Main navigation"
        >
          {navigation.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="professional-header-actions">
          <button
            type="button"
            className="icon-button"
            aria-label={searchOpen ? "Close search" : "Search products"}
            aria-expanded={searchOpen}
            aria-controls="header-search"
            onClick={() => {
              setSearchOpen(value => !value);
              setMenuOpen(false);
            }}
          >
            {searchOpen ? <X size={22} /> : <Search size={22} />}
          </button>

          <Link
            className="icon-button"
            to={customer || loading || sessionError ? "/account" : "/login"}
            aria-label={customer ? "My account" : "Sign in to your account"}
          >
            <UserRound size={22} />
          </Link>

          <Link
            className="icon-button"
            to="/cart"
            aria-label="Shopping bag"
          >
            <ShoppingBag size={22} />
              {cart.itemCount > 0 && (
                <span
                  className="header-cart-count"
                  aria-label={cart.itemCount + " items"}
                >
                  {cart.itemCount}
                </span>
              )}
          </Link>
        </div>
      </div>

      <div
        id="header-search"
        className="header-search-panel"
        hidden={!searchOpen}
      >
        {searchOpen && (
          <form
            className="container header-search-form"
            role="search"
            onSubmit={submitSearch}
          >
            <Search size={22} aria-hidden="true" />

            <input
              type="search"
              aria-label="Search our products"
              placeholder="Search our products..."
              maxLength={100}
              value={search}
              onChange={event => setSearch(event.target.value)}
              required
            />

            <button className="button" type="submit">
              Search
            </button>
          </form>
        )}
      </div>

      <nav
        id="mobile-navigation"
        className="mobile-navigation"
        aria-label="Mobile navigation"
        hidden={!menuOpen}
      >
        {navigation.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            onClick={closePanels}
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}

export default function StorefrontHeader() {
  const location = useLocation();

  return <HeaderContent key={location.key} />;
}
