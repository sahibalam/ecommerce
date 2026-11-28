import { useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  ShoppingBag,
  User,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  AlertCircle
} from "lucide-react";

import useAuth from "../../hooks/useAuth";
import branding from "../../config/branding";

function getLoginError(error) {
  const status = error.response?.status;

  if (status === 401) {
    return "Invalid username or password.";
  }

  if (status === 429) {
    return "Too many login attempts. Please try again later.";
  }

  if (status === 400) {
    return "Please enter a valid username and password.";
  }

  if (status === 403) {
    return "This application origin is not authorized.";
  }

  return "Unable to sign in. Please check your connection and try again.";
}

export default function LoginPage() {
  const navigate = useNavigate();

  const { login, sessionError } = useAuth();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();

    if (submitting) return;

    setError("");
    setSubmitting(true);

    try {
      await login(username.trim(), password);

      setPassword("");

      navigate("/dashboard", { replace: true });
    } catch (error) {
      setError(getLoginError(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-container">

        <header className="login-brand">
          <div className="brand-icon">
            <ShoppingBag size={28} />
          </div>

          <h1>{branding.brandName}</h1>
          <p>Store Management Portal</p>
        </header>

        <section className="login-card">
          <h2>Welcome back</h2>
          <p className="login-description">
            Sign in to manage your store.
          </p>

          {(error || sessionError) && (
            <div className="error-alert" role="alert">
              <AlertCircle size={18} />
              <span>{error || sessionError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label htmlFor="username">Username</label>

              <div className="input-wrapper">
                <User size={19} />

                <input
                  id="username"
                  name="username"
                  autoComplete="username"
                  placeholder="Enter your username"
                  value={username}
                  onChange={event => setUsername(event.target.value)}
                  minLength={3}
                  maxLength={50}
                  required
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="password">Password</label>

              <div className="input-wrapper">
                <Lock size={19} />

                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                  required
                  disabled={submitting}
                />

                <button
                  type="button"
                  className="password-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword(value => !value)}
                >
                  {showPassword
                    ? <EyeOff size={19} />
                    : <Eye size={19} />}
                </button>
              </div>
            </div>

            <button
              className="primary-button"
              type="submit"
              disabled={submitting}
            >
              {submitting ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <div className="secure-access">
            <ShieldCheck size={16} />
            Secure administrator access
          </div>
        </section>

        <footer className="login-footer">
          {branding.brandName} · Administration Portal
        </footer>
      </div>
    </main>
  );
}
