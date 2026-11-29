import { useId, useState } from "react";

export default function AuthField({
  label,
  type = "text",
  ...props
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const password = type === "password";

  return (
    <div className="customer-field">
      <label htmlFor={id}>{label}</label>

      <div className="customer-input-wrap">
        <input
          {...props}
          id={id}
          type={password && visible ? "text" : type}
        />

        {password && (
          <button
            type="button"
            className="customer-password-toggle"
            aria-label={`${visible ? "Hide" : "Show"} ${label}`}
            aria-pressed={visible}
            onClick={() => setVisible(value => !value)}
          >
            {visible ? "Hide" : "Show"}
          </button>
        )}
      </div>
    </div>
  );
}
