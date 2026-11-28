import { useState, useEffect } from "react";
import { Outlet } from "react-router-dom";

import AdminSidebar from "./AdminSidebar";
import AdminHeader from "./AdminHeader";

import branding from "../config/branding";
import "../styles/admin.css";

export default function AdminLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia("(max-width: 900px)").matches
  );

  useEffect(() => {
    const query = window.matchMedia("(max-width: 900px)");

    function handleResize(event) {
      setIsMobile(event.matches);
      setMobileOpen(false);
    }

    query.addEventListener("change", handleResize);

    return () => {
      query.removeEventListener("change", handleResize);
    };
  }, []);

  useEffect(() => {
    function handleEscape(event) {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    }

    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, []);

  function toggleSidebar() {
    if (isMobile) {
      setMobileOpen(value => !value);
    } else {
      setCollapsed(value => !value);
    }
  }

  const theme = branding.theme;

  return (
    <div
      className={`admin-layout ${collapsed ? "layout-collapsed" : ""}`}
      style={{
        "--admin-primary": theme.primary,
        "--admin-accent": theme.accent,
        "--admin-background": theme.background,
        "--admin-surface": theme.surface,
        "--admin-text": theme.text,
        "--admin-muted": theme.muted,
        "--admin-border": theme.border
      }}
    >
      <AdminSidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />

      <div className="admin-workspace">
        <AdminHeader
          onToggleSidebar={toggleSidebar}
          sidebarExpanded={isMobile ? mobileOpen : !collapsed}
        />

        <main className="admin-content">
          <Outlet />
        </main>

        <footer className="admin-footer">
          {branding.brandName} · Administration Portal
        </footer>
      </div>
    </div>
  );
}
