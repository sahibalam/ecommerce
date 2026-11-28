import { useState } from "react";

import {
  UserRound,
  ShieldCheck,
  LockKeyhole,
  Eye,
  EyeOff,
  LogOut,
  AlertCircle
} from "lucide-react";

import useAuth from "../../hooks/useAuth";

import {
  validateAdminPassword
} from "../../utils/adminPasswordValidation";

import "../../styles/settings.css";

const initialPasswords = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: ""
};

function getAccountError(error) {
  const status = error.response?.status;
  const code = error.response?.data?.code;

  if (code === "INCORRECT_CURRENT_PASSWORD") {
    return "Your current password is incorrect.";
  }

  if (status === 429) {
    return "Too many attempts. Please try again later.";
  }

  if (status === 409) {
    return "Your account changed during this operation. Please try again.";
  }

  if (status === 400) {
    return "Please check the password requirements.";
  }

  if (status === 401) {
    return "Your session is no longer valid. Please reload or sign in again.";
  }

  if (status === 403) {
    return "This account operation is not authorized.";
  }

  return "Unable to complete the request. Please try again.";
}

function PasswordField({
  name,
  label,
  value,
  onChange,
  autoComplete,
  disabled
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="settings-field">
      <label htmlFor={name}>{label}</label>

      <div className="settings-password-input">
        <input
          id={name}
          name={name}
          type={visible ? "text" : "password"}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          disabled={disabled}
          required
        />

        <button
          type="button"
          onClick={() => setVisible(value => !value)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const {
    admin,
    authBusy,
    changePassword,
    logoutAll
  } = useAuth();

  const [tab, setTab] = useState("profile");
  const [passwords, setPasswords] = useState(initialPasswords);
  const [passwordError, setPasswordError] = useState("");
  const [sessionError, setSessionError] = useState("");
  const [confirmLogout, setConfirmLogout] = useState(false);

  function updatePassword(event) {
    const { name, value } = event.target;

    setPasswords(previous => ({
      ...previous,
      [name]: value
    }));

    setPasswordError("");
  }

  async function handlePasswordChange(event) {
    event.preventDefault();

    if (authBusy) return;

    const validationError = validateAdminPassword(passwords);

    if (validationError) {
      setPasswordError(validationError);
      return;
    }

    setPasswordError("");

    try {
      await changePassword(passwords);

      setPasswords(initialPasswords);
    } catch (error) {
      setPasswordError(getAccountError(error));
    }
  }

  async function handleLogoutAll() {
    if (authBusy) return;

    setSessionError("");

    try {
      await logoutAll();
    } catch (error) {
      setSessionError(getAccountError(error));
    } finally {
      setConfirmLogout(false);
    }
  }

  return (
    <div className="settings-page">
      <div className="page-heading">
        <h1>Account Settings</h1>
        <p>Manage your profile and account security.</p>
      </div>

      <div className="settings-tabs" aria-label="Account sections">
        <button
          type="button"
          className={tab === "profile" ? "selected" : ""}
          aria-pressed={tab === "profile"}
          disabled={authBusy}
          onClick={() => setTab("profile")}
        >
          <UserRound size={18} />
          My Profile
        </button>

        <button
          type="button"
          className={tab === "security" ? "selected" : ""}
          aria-pressed={tab === "security"}
          disabled={authBusy}
          onClick={() => setTab("security")}
        >
          <ShieldCheck size={18} />
          Security
        </button>
      </div>

      {tab === "profile" && (
        <section className="admin-card settings-card">
          <div className="settings-profile-heading">
            <div className="settings-avatar">
              <UserRound size={32} />
            </div>

            <div>
              <h2>{admin?.fullName}</h2>
              <p>Store administrator</p>
            </div>
          </div>

          <div className="settings-profile-grid">
            {[
              ["Full name", admin?.fullName],
              ["Username", admin?.username],
              ["Email address", admin?.email],
              ["Account role", admin?.role]
            ].map(([label, value]) => (
              <div className="settings-field" key={label}>
                <span className="settings-label">{label}</span>
                <div className="settings-readonly">
                  {value || "Not available"}
                </div>
              </div>
            ))}
          </div>

          <p className="settings-help">
            Your profile information is currently read-only.
          </p>
        </section>
      )}

      {tab === "security" && (
        <div className="settings-security-grid">
          <section className="admin-card settings-card">
            <div className="settings-section-heading">
              <LockKeyhole size={22} />
              <h2>Change Password</h2>
            </div>

            <p className="settings-help">
              Changing your password will sign you out from all devices.
            </p>

            {passwordError && (
              <div className="settings-error" role="alert">
                <AlertCircle size={18} />
                {passwordError}
              </div>
            )}

            <form onSubmit={handlePasswordChange}>
              <PasswordField
                name="currentPassword"
                label="Current password"
                value={passwords.currentPassword}
                onChange={updatePassword}
                autoComplete="current-password"
                disabled={authBusy}
              />

              <PasswordField
                name="newPassword"
                label="New password"
                value={passwords.newPassword}
                onChange={updatePassword}
                autoComplete="new-password"
                disabled={authBusy}
              />

              <PasswordField
                name="confirmPassword"
                label="Confirm new password"
                value={passwords.confirmPassword}
                onChange={updatePassword}
                autoComplete="new-password"
                disabled={authBusy}
              />

              <div className="password-requirements">
                <strong>Password requirements</strong>
                <ul>
                  <li>At least 12 characters</li>
                  <li>Maximum 72 UTF-8 bytes</li>
                  <li>Different from your current password</li>
                  <li>Both new password fields must match</li>
                </ul>
              </div>

              <button
                className="settings-primary-button"
                type="submit"
                disabled={authBusy}
              >
                {authBusy ? "Please wait..." : "Update Password"}
              </button>
            </form>
          </section>

          <section className="admin-card settings-card">
            <div className="settings-section-heading">
              <ShieldCheck size={22} />
              <h2>Session Management</h2>
            </div>

            <p className="settings-help">
              Sign out from all browsers and devices connected
              to your administrator account, including this device.
            </p>

            {sessionError && (
              <div className="settings-error" role="alert">
                <AlertCircle size={18} />
                {sessionError}
              </div>
            )}

            {!confirmLogout ? (
              <button
                type="button"
                className="settings-danger-button"
                disabled={authBusy}
                onClick={() => setConfirmLogout(true)}
              >
                <LogOut size={18} />
                Logout From All Devices
              </button>
            ) : (
              <div className="settings-confirmation">
                <strong>Sign out from all devices?</strong>

                <p>
                  You will need to sign in again on every device.
                </p>

                <div className="settings-confirmation-actions">
                  <button
                    type="button"
                    className="settings-secondary-button"
                    disabled={authBusy}
                    onClick={() => setConfirmLogout(false)}
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    className="settings-danger-button"
                    disabled={authBusy}
                    onClick={handleLogoutAll}
                  >
                    {authBusy ? "Please wait..." : "Confirm Logout"}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
