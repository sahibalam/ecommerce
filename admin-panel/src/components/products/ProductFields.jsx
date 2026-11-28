import { useId } from "react";

export function ProductField({
  label,
  error,
  help,
  multiline = false,
  required = false,
  ...props
}) {
  const id = useId();
  const Component = multiline ? "textarea" : "input";

  return (
    <div className="product-field">
      <label htmlFor={id}>
        {label}
        {required && <span className="product-required"> *</span>}
      </label>

      <Component
        {...props}
        id={id}
        aria-required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={
          error || help ? `${id}-message` : undefined
        }
      />

      {(error || help) && (
        <small
          id={`${id}-message`}
          className={error ? "product-field-error" : ""}
        >
          {error || help}
        </small>
      )}
    </div>
  );
}

export function ProductSection({
  title,
  description,
  children
}) {
  return (
    <section className="product-section">
      <header className="product-section-heading">
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </header>

      {children}
    </section>
  );
}

export function ProductCheckbox({
  label,
  checked,
  onChange,
  disabled = false
}) {
  return (
    <label className="product-checkbox">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={event => onChange(event.target.checked)}
      />

      <span>{label}</span>
    </label>
  );
}
