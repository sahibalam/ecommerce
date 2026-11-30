import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { brand } from "../../config/brand";
import useCustomerAuth from "../../hooks/useCustomerAuth";
import AuthField from "../../components/auth/AuthField";

import {
  validateRegistration,
  customerAuthError
} from "../../utils/customerAuthValidation";

const initial = {
  firstName: "",
  lastName: "",
  username: "",
  email: "",
  phoneNumber: "",
  password: "",
  crmConsent: false,
  marketingConsent: false,
  confirmPassword: ""
};

export default function RegisterPage() {
  const auth = useCustomerAuth();
  const location = useLocation();

  const [form, setForm] = useState(initial);
  const [error, setError] = useState("");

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
      await auth.register(validateRegistration(form));
    } catch (failure) {
      setError(customerAuthError(failure));
    }
  }

  return (
    <section className="customer-auth-section">
      <div className="customer-auth-card customer-register-card">
        <span className="section-eyebrow">{brand.name}</span>
        <h1>Create your account</h1>
        <p>Begin your personalized beauty journey.</p>

        {error && (
          <p className="customer-error" role="alert">{error}</p>
        )}

        <form onSubmit={submit}>
          <div className="customer-field-grid">
            <AuthField
              label="First name"
              autoComplete="given-name"
              maxLength={80}
              required
              {...field("firstName")}
            />

            <AuthField
              label="Last name (optional)"
              autoComplete="family-name"
              maxLength={80}
              {...field("lastName")}
            />
          </div>

          <AuthField
            label="Email address"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            {...field("email")}
          />

          <AuthField
            label="Username"
            autoComplete="username"
            minLength={3}
            maxLength={50}
            required
            {...field("username")}
          />

          <AuthField
            label="Phone number (optional)"
            type="tel"
            autoComplete="tel"
            placeholder="+91..."
            maxLength={16}
            {...field("phoneNumber")}
          />

          <AuthField
            label="Password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={72}
            required
            {...field("password")}
          />

          <small className="customer-help">
            Use at least 12 characters.
          </small>

          <AuthField
            label="Confirm password"
            type="password"
            autoComplete="new-password"
            maxLength={72}
            required
            {...field("confirmPassword")}
          />

          <fieldset style={{
            border: "1px solid #ddd",
            padding: "12px",
            margin: "16px 0"
          }}>
            <legend>Communication preferences</legend>

            <label style={{ display: "flex", gap: "8px" }}>
              <input
                type="checkbox"
                checked={form.crmConsent}
                onChange={event => {
                  const checked = event.target.checked;

                  setForm(previous => ({
                    ...previous,
                    crmConsent: checked,
                    marketingConsent: checked
                      ? previous.marketingConsent
                      : false
                  }));
                }}
              />
              <span>
                I agree to share my contact details with
                BotClap for customer support and communication.
              </span>
            </label>

            <label style={{
              display: "flex",
              gap: "8px",
              marginTop: "12px"
            }}>
              <input
                type="checkbox"
                checked={form.marketingConsent}
                disabled={!form.crmConsent}
                onChange={event => {
                  const checked = event.target.checked;

                  setForm(previous => ({
                    ...previous,
                    marketingConsent: checked
                  }));
                }}
              />
              <span>
                I agree to receive promotional offers
                and product updates on WhatsApp.
              </span>
            </label>

            <small>
              Both preferences are optional.
            </small>
          </fieldset>

          <button
            className="button customer-submit"
            disabled={auth.busy}
          >
            {auth.busy ? "Creating account..." : "Create account"}
          </button>
        </form>

        <p className="customer-switch">
          Already registered?{" "}
          <Link to="/login" state={location.state}>
            Sign in
          </Link>
        </p>
      </div>
    </section>
  );
}
