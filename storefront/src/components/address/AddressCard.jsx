import {
  House,
  Briefcase,
  MapPin,
  Pencil,
  Trash2
} from "lucide-react";

export default function AddressCard({
  address,
  busy,
  onEdit,
  onDelete,
  onDefault
}) {
  const Icon = address.label === "Home"
    ? House
    : address.label === "Office"
      ? Briefcase
      : MapPin;

  return (
    <article className={
      `customer-account-card saved-address-card ${
        address.isDefault ? "default-address" : ""
      }`
    }>
      <div className="saved-address-heading">
        <Icon size={22} aria-hidden="true" />
        <h2>{address.label}</h2>

        {address.isDefault && (
          <span className="address-default-badge">
            Default
          </span>
        )}
      </div>

      <strong>{address.recipientName}</strong>

      <address>
        <span>{address.addressLine1}</span>
        <span>{address.addressLine2}</span>

        {address.landmark && (
          <span>{address.landmark}</span>
        )}

        <span>
          {address.city}, {address.state} - {address.pincode}
        </span>

        <span>{address.country}</span>
      </address>

      <p className="saved-address-phone">
        Mobile: {address.phoneNumber}

        {address.alternatePhoneNumber && (
          <>
            <br />
            Alternate: {address.alternatePhoneNumber}
          </>
        )}
      </p>

      <div className="address-card-actions">
        <button
          type="button"
          className="customer-outline-button"
          disabled={busy}
          onClick={() => onEdit(address)}
        >
          <Pencil size={15} aria-hidden="true" />
          Edit
        </button>

        <button
          type="button"
          className="address-delete-button"
          disabled={busy}
          onClick={() => onDelete(address)}
        >
          <Trash2 size={15} aria-hidden="true" />
          Delete
        </button>

        {!address.isDefault && (
          <button
            type="button"
            className="customer-text-link address-default-button"
            disabled={busy}
            onClick={() => onDefault(address)}
          >
            Set as default
          </button>
        )}
      </div>
    </article>
  );
}
