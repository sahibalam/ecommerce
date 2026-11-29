import {
  useEffect,
  useRef,
  useState
} from "react";

import { Link } from "react-router-dom";
import { MapPin, Plus, ArrowLeft } from "lucide-react";

import useCustomerAuth from "../../hooks/useCustomerAuth";

import AddressEditor from "../../components/address/AddressEditor";
import AddressCard from "../../components/address/AddressCard";

import {
  listAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddress
} from "../../services/customerAddressService";

import {
  addressError,
  MAX_ADDRESSES
} from "../../utils/customerAddressValidation";

function AddressBook({ customer, accountBusy }) {
  const [addresses, setAddresses] = useState([]);
  const [limit, setLimit] = useState(MAX_ADDRESSES);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState(null);
  const [revision, setRevision] = useState(0);
  const [needsReload, setNeedsReload] = useState(false);

  const operation = useRef(false);
  const active = useRef(false);

  useEffect(() => {
    active.current = true;

    return () => {
      active.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    setLoading(true);
    setError("");

    listAddresses(controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;

        setAddresses(result.addresses);
        setLimit(result.maxAddresses);
        setNeedsReload(false);
      })
      .catch(failure => {
        if (controller.signal.aborted) return;

        setError(addressError(failure));
        setNeedsReload(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [revision]);

  const disabled =
    busy || loading || accountBusy || needsReload;

  function refresh() {
    if (operation.current || accountBusy) return;

    setEditor(null);
    setNotice("");
    setRevision(value => value + 1);
  }

  async function mutate(action, message) {
    if (operation.current || disabled) return;

    operation.current = true;
    setBusy(true);
    setError("");
    setNotice("");

    let confirmed = false;

    try {
      await action();

      confirmed = true;

      if (!active.current) return;

      setEditor(null);

      const result = await listAddresses();

      if (!active.current) return;

      setAddresses(result.addresses);
      setLimit(result.maxAddresses);
      setNotice(message);

    } catch (failure) {
      if (!active.current) return;

      setError(confirmed
        ? "Change saved. Refresh to view your latest addresses."
        : addressError(failure)
      );

      const status = failure.response?.status;

      if (confirmed || status !== 400) {
        setNeedsReload(true);
      }

    } finally {
      operation.current = false;

      if (active.current) {
        setBusy(false);
      }
    }
  }

  function save(payload) {
    const selected = editor?.address;

    return mutate(
      () => selected
        ? updateAddress(selected.id, payload)
        : createAddress(payload),
      selected
        ? "Address updated successfully."
        : "Address added successfully."
    );
  }

  function remove(address) {
    if (disabled) return;

    if (!window.confirm(
      `Delete your ${address.label.toLowerCase()} address?`
    )) return;

    return mutate(
      () => deleteAddress(address.id),
      "Address deleted successfully."
    );
  }

  function makeDefault(address) {
    return mutate(
      () => setDefaultAddress(address.id),
      "Default delivery address updated."
    );
  }

  return (
    <section className="container customer-account-section">
      <Link
        to="/account"
        className="customer-text-link address-back-link"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Back to my account
      </Link>

      <div className="address-page-heading">
        <div>
          <span className="section-eyebrow">YOUR ACCOUNT</span>
          <h1>Saved addresses</h1>
          <p>Manage your delivery addresses for future orders.</p>
        </div>

        {!editor && (
          <button
            type="button"
            className="button"
            disabled={disabled || addresses.length >= limit}
            onClick={() => setEditor({ address: null })}
          >
            <Plus size={18} aria-hidden="true" />
            Add address
          </button>
        )}
      </div>

      {!loading && (
        <p className="address-count">
          {addresses.length} of {limit} addresses saved
        </p>
      )}

      {notice && (
        <p className="customer-notice" role="status">
          {notice}
        </p>
      )}

      {error && (
        <p className="customer-error" role="alert">
          {error}
        </p>
      )}

      {needsReload && (
        <button
          type="button"
          className="customer-outline-button"
          disabled={busy || loading || accountBusy}
          onClick={refresh}
        >
          Refresh addresses
        </button>
      )}

      {loading && (
        <p role="status">Loading saved addresses...</p>
      )}

      {!loading && !needsReload && editor && (
        <AddressEditor
          key={editor.address?.id || "new"}
          address={editor.address}
          customer={customer}
          firstAddress={addresses.length === 0}
          busy={busy || accountBusy}
          onSave={save}
          onCancel={() => {
            setEditor(null);
            setError("");
          }}
        />
      )}

      {!loading && !needsReload &&
        !editor && addresses.length === 0 && (
          <article className="customer-account-card address-empty">
            <MapPin size={42} aria-hidden="true" />
            <h2>No saved addresses yet</h2>
            <p>
              Add a delivery address for faster checkout
              when online ordering becomes available.
            </p>

            <button
              type="button"
              className="button"
              disabled={disabled}
              onClick={() => setEditor({ address: null })}
            >
              Add your first address
            </button>
          </article>
        )
      }

      {!loading && !needsReload &&
        !editor && addresses.length > 0 && (
          <div className="saved-address-grid">
            {addresses.map(address => (
              <AddressCard
                key={address.id}
                address={address}
                busy={disabled}
                onEdit={selected =>
                  setEditor({ address: selected })
                }
                onDelete={remove}
                onDefault={makeDefault}
              />
            ))}
          </div>
        )
      }

      {!loading && addresses.length >= limit && (
        <p className="address-count">
          Address limit reached. Delete an existing
          address before adding another.
        </p>
      )}
    </section>
  );
}

export default function AddressesPage() {
  const auth = useCustomerAuth();

  return (
    <AddressBook
      key={auth.customer.id}
      customer={auth.customer}
      accountBusy={auth.busy}
    />
  );
}
