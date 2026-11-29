import { useState, useRef } from "react";

import AuthField from "../auth/AuthField";

import {
  INDIAN_STATES
} from "../../constants/indianStates";

import {
  addressFormValues,
  emptyAddress,
  validateAddress
} from "../../utils/customerAddressValidation";

export default function AddressEditor({
  address,
  customer,
  firstAddress,
  busy,
  onSave,
  onCancel
}) {
  const [form, setForm] = useState(() =>
    address
      ? addressFormValues(address)
      : {
          ...emptyAddress(customer),
          isDefault: firstAddress
        }
  );

  const [error, setError] = useState("");
  const submitting = useRef(false);

  const mandatoryDefault =
    firstAddress || address?.isDefault === true;

  function change(field, value) {
    setForm(previous => ({
      ...previous,
      [field]: value
    }));
  }

  function field(name, label, options = {}) {
    return (
      <AuthField
        label={label}
        name={name}
        value={form[name]}
        disabled={busy}
        onChange={event =>
          change(name, event.target.value)
        }
        {...options}
      />
    );
  }

  async function submit(event) {
    event.preventDefault();

    if (submitting.current || busy) return;

    setError("");

    let payload;

    try {
      payload = validateAddress({
        ...form,
        isDefault: mandatoryDefault || form.isDefault
      });
    } catch (failure) {
      setError(failure.message);
      return;
    }

    submitting.current = true;

    try {
      await onSave(payload);
    } finally {
      submitting.current = false;
    }
  }

  return (
    <article className="customer-account-card address-editor">
      <h2>{address ? "Edit address" : "Add delivery address"}</h2>

      <p>Fields marked with * are required.</p>

      {error && (
        <p className="customer-error" role="alert">{error}</p>
      )}

      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <legend>Address type</legend>

          <div className="address-label-options">
            {["Home", "Office", "Other"].map(label => (
              <label
                key={label}
                className={
                  form.label === label
                    ? "address-label selected"
                    : "address-label"
                }
              >
                <input
                  type="radio"
                  name="addressLabel"
                  checked={form.label === label}
                  onChange={() => change("label", label)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        {field("recipientName", "Recipient full name *", {
          required: true,
          maxLength: 100,
          autoComplete: "name"
        })}

        <div className="address-form-grid">
          {field("phoneNumber", "Mobile number *", {
            type: "tel",
            required: true,
            maxLength: 20,
            autoComplete: "tel",
            placeholder: "+91"
          })}

          {field("alternatePhoneNumber", "Alternate mobile", {
            type: "tel",
            maxLength: 20,
            placeholder: "Optional"
          })}
        </div>

        {field("addressLine1", "Flat / House / Building *", {
          required: true,
          maxLength: 200,
          autoComplete: "address-line1"
        })}

        {field("addressLine2", "Street / Area / Locality *", {
          required: true,
          maxLength: 200,
          autoComplete: "address-line2"
        })}

        {field("landmark", "Landmark", {
          maxLength: 150,
          placeholder: "Optional"
        })}

        <div className="address-form-grid">
          {field("pincode", "PIN code *", {
            required: true,
            inputMode: "numeric",
            maxLength: 6,
            autoComplete: "postal-code"
          })}

          {field("city", "City *", {
            required: true,
            maxLength: 100,
            autoComplete: "address-level2"
          })}

          <div className="customer-field">
            <label htmlFor="delivery-state">State *</label>
            <select
              id="delivery-state"
              value={form.state}
              required
              disabled={busy}
              autoComplete="address-level1"
              onChange={event =>
                change("state", event.target.value)
              }
            >
              <option value="">Select state</option>

              {INDIAN_STATES.map(state => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </select>
          </div>

          <AuthField
            label="Country"
            value="India"
            readOnly
          />
        </div>

        <label className="address-default-option">
          <input
            type="checkbox"
            checked={mandatoryDefault || form.isDefault}
            disabled={busy || mandatoryDefault}
            onChange={event =>
              change("isDefault", event.target.checked)
            }
          />
          Set as default delivery address
        </label>

        {mandatoryDefault && (
          <small>
            Your address book must have a default address
            whenever an address is saved.
          </small>
        )}

        <div className="address-card-actions">
          <button
            type="submit"
            className="button"
            disabled={busy}
          >
            {busy ? "Saving..." : "Save address"}
          </button>

          <button
            type="button"
            className="customer-outline-button"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      </form>
    </article>
  );
}
