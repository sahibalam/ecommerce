import { useState } from "react";

import useCustomerAuth from "../../hooks/useCustomerAuth";

import AuthField from "./AuthField";

import {
  customerAuthError
} from "../../utils/customerAuthValidation";

import {
  validateCustomerProfile
} from "../../utils/customerProfileValidation";

export default function CustomerProfileEditor({
  onCancel,
  onSaved
}) {
  const auth = useCustomerAuth();
  const customer = auth.customer;

  const [form, setForm] = useState({
    firstName: customer.firstName || "",
    lastName: customer.lastName || "",
    phoneNumber: customer.phoneNumber || ""
  });

  const [error, setError] = useState("");

  function update(field, value) {
    setForm(previous => ({
      ...previous,
      [field]: value
    }));

    setError("");
  }

  async function submit(event) {
    event.preventDefault();
    setError("");

    try {
      const payload = validateCustomerProfile(form);

      await auth.updateProfile(payload);

      onSaved();

    } catch (failure) {
      setError(customerAuthError(failure));
    }
  }

  return (
    <form
      className="customer-profile-form"
      onSubmit={submit}
    >
      {error && (
        <p className="customer-error" role="alert">
          {error}
        </p>
      )}

      <div className="customer-field-grid">
        <AuthField
          label="First name *"
          autoComplete="given-name"
          value={form.firstName}
          maxLength={80}
          disabled={auth.busy}
          onChange={event =>
            update("firstName", event.target.value)
          }
          required
        />

        <AuthField
          label="Last name"
          autoComplete="family-name"
          value={form.lastName}
          maxLength={80}
          disabled={auth.busy}
          onChange={event =>
            update("lastName", event.target.value)
          }
        />
      </div>

      <AuthField
        label="Username (read-only)"
        value={customer.username}
        readOnly
      />

      <AuthField
        label="Email address (read-only)"
        type="email"
        value={customer.email}
        readOnly
      />

      <AuthField
        label="Phone number (optional)"
        type="tel"
        autoComplete="tel"
        placeholder="+91"
        maxLength={16}
        value={form.phoneNumber}
        disabled={auth.busy}
        onChange={event =>
          update("phoneNumber", event.target.value)
        }
      />

      <p className="customer-help">
        Include the country code when entering a phone number.
      </p>

      <div className="customer-profile-actions">
        <button
          type="submit"
          className="button"
          disabled={auth.busy}
        >
          {auth.busy ? "Saving..." : "Save changes"}
        </button>

        <button
          type="button"
          className="customer-outline-button"
          disabled={auth.busy}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
