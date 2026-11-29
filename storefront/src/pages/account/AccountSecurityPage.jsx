import { useState } from "react";
import { Link } from "react-router-dom";
import AuthField from "../../components/auth/AuthField";
import useCustomerAuth from "../../hooks/useCustomerAuth";

import {
  validatePasswordChange,
  customerAuthError
} from "../../utils/customerAuthValidation";

export default function AccountSecurityPage() {
  const auth = useCustomerAuth();

  const [form, setForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: ""
  });

  const [error, setError] = useState("");
  const [confirmLogout, setConfirmLogout] = useState(false);

  function field(name) {
    return {
      value: form[name],
      onChange: event => setForm(previous => ({
        ...previous,
        [name]: event.target.value
      }))
    };
  }

  async function submit(event) {
    event.preventDefault();
    setError("");

    try {
      await auth.changePassword(
        validatePasswordChange(form)
      );
    } catch (failure) {
      setError(customerAuthError(failure));
    }
  }

  async function logoutAll() {
    setError("");

    try {
      await auth.logoutAll();
    } catch (failure) {
      setError(customerAuthError(failure));
    }
  }

  return (
    <section className="customer-auth-section">
      <div className="customer-auth-card">
        <Link className="customer-back" to="/account">
          Back to my account
        </Link>

        <h1>Account security</h1>
        <p>Update your password and protect your account.</p>

        {error && (
          <p className="customer-error" role="alert">{error}</p>
        )}

        <form onSubmit={submit}>
          <AuthField
            label="Current password"
            type="password"
            autoComplete="current-password"
            required
            {...field("currentPassword")}
          />

          <AuthField
            label="New password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={72}
            required
            {...field("newPassword")}
          />

          <AuthField
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            required
            {...field("confirmPassword")}
          />

          <small className="customer-help">
            Changing your password signs you out of all devices.
          </small>

          <button
            className="button customer-submit"
            disabled={auth.busy}
          >
            Update password
          </button>
        </form>

        <div className="customer-security-section">
          <h2>Active sessions</h2>
          <p>Sign out of every device using your account.</p>

          {!confirmLogout ? (
            <button
              type="button"
              className="customer-outline-button"
              disabled={auth.busy}
              onClick={() => setConfirmLogout(true)}
            >
              Sign out all devices
            </button>
          ) : (
            <div className="customer-confirmation">
              <p>Are you sure you want to sign out everywhere?</p>

              <button
                type="button"
                className="button"
                disabled={auth.busy}
                onClick={logoutAll}
              >
                Confirm sign out
              </button>

              <button
                type="button"
                className="customer-outline-button"
                disabled={auth.busy}
                onClick={() => setConfirmLogout(false)}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
