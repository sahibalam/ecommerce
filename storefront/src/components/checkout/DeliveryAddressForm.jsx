import {
  INDIAN_STATES
} from "../../constants/indianStates";

const fields = [
  ["recipientName", "Full name", 100, true],
  ["phoneNumber", "Mobile number", 20, true],
  ["alternatePhoneNumber", "Alternate mobile number", 20, false],
  ["addressLine1", "House / Flat / Building", 200, true],
  ["addressLine2", "Street / Locality", 200, true],
  ["landmark", "Landmark", 150, false],
  ["pincode", "PIN code", 6, true],
  ["city", "City", 100, true]
];

export default function DeliveryAddressForm({
  address,
  onChange,
  disabled
}) {
  function update(key, value) {
    onChange({
      ...address,
      [key]: value
    });
  }

  return (
    <fieldset
      className="checkout-fields"
      disabled={disabled}
    >
      {fields.map(([key, label, maxLength, required]) => (
        <label
          key={key}
          className={
            key.startsWith("addressLine")
              ? "checkout-wide"
              : ""
          }
        >
          <span>
            {label}{required ? " *" : " (optional)"}
          </span>

          <input
            value={address[key]}
            maxLength={maxLength}
            required={required}
            type={
              key.toLowerCase().includes("phone")
                ? "tel"
                : "text"
            }
            inputMode={
              key === "pincode" ? "numeric" : undefined
            }
            onChange={event =>
              update(key, event.target.value)
            }
          />
        </label>
      ))}

      <label>
        <span>State *</span>
        <select
          required
          value={address.state}
          onChange={event =>
            update("state", event.target.value)
          }
        >
          <option value="">Select state</option>
          {INDIAN_STATES.map(state => (
            <option key={state} value={state}>
              {state}
            </option>
          ))}
        </select>
      </label>

      <label>
        <span>Country</span>
        <input value="India" readOnly />
      </label>
    </fieldset>
  );
}
