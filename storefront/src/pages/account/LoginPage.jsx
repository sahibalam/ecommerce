import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { brand } from "../../config/brand";
import useCustomerAuth from "../../hooks/useCustomerAuth";
import AuthField from "../../components/auth/AuthField";
import {
  customerAuthError
} from "../../utils/customerAuthValidation";

export default function LoginPage() {
  const auth = useCustomerAuth();
  const location = useLocation();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");

    try {
      await auth.login(
        username.trim().toLowerCase(),
        password
      );
    } catch (failure) {
      setError(customerAuthError(failure));
    }
  }

  return (
    <section className="customer-auth-section">
      <div className="customer-auth-card">
        <span className="section-eyebrow">{brand.name}</span>
        <h1>Welcome back</h1>
        <p>Sign in to your beauty account.</p>

        {auth.notice && (
          <p className="customer-notice" role="status">
            {auth.notice}
          </p>
        )}

        {error && (
          <p className="customer-error" role="alert">{error}</p>
        )}

        <form onSubmit={submit}>
          <AuthField
            label="Username or email address"
            autoComplete="username"
            value={username}
            maxLength={254}
            placeholder="Enter username or email"
            autoCapitalize="none"
            spellCheck={false}
            onChange={event => setUsername(event.target.value)}
            required
          />

          <AuthField
            label="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            maxLength={72}
            onChange={event => setPassword(event.target.value)}
            required
          />

          <button
            className="button customer-submit"
            disabled={auth.busy}
          >
            {auth.busy ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="customer-switch">
          New here?{" "}
          <Link to="/register" state={location.state}>
            Create an account
          </Link>
        </p>

        <Link className="customer-back" to="/products">
          Continue shopping
        </Link>
      </div>
    </section>
  );
}
