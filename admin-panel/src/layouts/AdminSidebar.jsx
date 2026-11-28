import { NavLink } from "react-router-dom";
import { ShoppingBag, X } from "lucide-react";

import branding from "../config/branding";
import navigation from "../config/navigation";

export default function AdminSidebar({
  collapsed,
  mobileOpen,
  onClose
}) {
  return (
    <>
      {mobileOpen && (
        <button
          className="sidebar-overlay"
          aria-label="Close navigation"
          onClick={onClose}
        />
      )}

      <aside
        id="admin-sidebar"
        className={[
          "admin-sidebar",
          collapsed ? "sidebar-collapsed" : "",
          mobileOpen ? "sidebar-mobile-open" : ""
        ].join(" ")}
      >
        <div className="sidebar-brand">
          <div className="sidebar-logo">
            <ShoppingBag size={23} />
          </div>

          <div className="sidebar-brand-text">
            <strong>{branding.brandName}</strong>
            <small>Administration</small>
          </div>

          <button
            className="mobile-close"
            onClick={onClose}
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-navigation" aria-label="Main navigation">
          {navigation.map(group => (
            <div className="navigation-group" key={group.title}>
              <div className="navigation-heading">
                {group.title}
              </div>

              {group.items.map(item => {
                const Icon = item.icon;

                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    title={item.label}
                    aria-label={item.label}
                    onClick={onClose}
                    className={({ isActive }) =>
                      `navigation-link ${isActive ? "active" : ""}`
                    }
                  >
                    <Icon size={19} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <span>Store Administration</span>
        </div>
      </aside>
    </>
  );
}
