import { useState } from "react";
import { Link } from "react-router-dom";

import {
  Menu,
  UserRound,
  LogOut,
  Settings
} from "lucide-react";

import useAuth from "../hooks/useAuth";
import branding from "../config/branding";

import {
  navigationRegistry,
  getLogoutDecision
} from "../utils/navigationRegistry";

export default function AdminHeader({
  onToggleSidebar,
  sidebarExpanded
}) {
  const { admin, logout } = useAuth();

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleLogout() {
    if (submitting) return;

    const decision = getLogoutDecision(
      navigationRegistry.getState()
    );

    if (decision === "blocked") {
      setError(
        "Please wait for the current product operation to finish before signing out."
      );

      return;
    }

    if (
      decision === "confirm" &&
      !window.confirm(
        "You have unsaved changes or an unconfirmed operation. Sign out anyway?"
      )
    ) {
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      await logout();
    } catch {
      setError("Unable to sign out. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <header className="admin-header">
      <div className="header-main">
        <div className="header-left">
          <button
            className="header-icon-button"
            onClick={onToggleSidebar}
            aria-label="Toggle navigation"
            aria-controls="admin-sidebar"
            aria-expanded={sidebarExpanded}
          >
            <Menu size={23} />
          </button>

          <span className="header-store-name">
            {branding.brandName}
          </span>
        </div>

        <div className="header-right">
          <Link
            to="/settings"
            className="header-icon-button"
            aria-label="Account settings"
            title="Account settings"
          >
            <Settings size={20} />
          </Link>

          <div className="header-profile">
            <div className="profile-avatar">
              <UserRound size={20} />
            </div>

            <div className="header-profile-text">
              <strong>{admin?.fullName}</strong>
              <small>{admin?.role}</small>
            </div>
          </div>

          <button
            className="header-logout"
            onClick={handleLogout}
            disabled={submitting}
            title="Sign out"
          >
            <LogOut size={18} />
            <span>
              {submitting ? "Signing out..." : "Logout"}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="header-error" role="alert">
          {error}
        </div>
      )}
    </header>
  );
}
