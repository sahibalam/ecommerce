import {
  useEffect,
  useRef,
  useState
} from "react";

import { Link } from "react-router-dom";

import useCart from "../hooks/useCart";
import useCustomerAuth from "../hooks/useCustomerAuth";

import {
  emptyAddress,
  addressFormValues
} from "../utils/customerAddressValidation";

import {
  validateCheckoutDetails,
  checkoutCartFingerprint
} from "../utils/checkoutValidation";

import {
  listAddresses
} from "../services/customerAddressService";

import {
  createCheckout
} from "../services/checkoutService";

import DeliveryAddressForm from
  "../components/checkout/DeliveryAddressForm";

import CheckoutSummary from
  "../components/checkout/CheckoutSummary";

import "../styles/checkout.css";

export default function CheckoutPage() {
  const auth = useCustomerAuth();

  if (auth.loading) {
    return <p className="checkout-page">Loading checkout...</p>;
  }

  if (auth.sessionError) {
    return (
      <section className="checkout-page">
        <p role="alert">
          Unable to confirm your account session.
        </p>
        <Link to="/cart">Return to shopping bag</Link>
      </section>
    );
  }

  return (
    <CheckoutSession
      key={auth.customer?.id || "guest"}
      customer={auth.customer}
      authBusy={auth.busy}
    />
  );
}

function CheckoutSession({ customer, authBusy }) {
  const {
    cart,
    loading,
    disabled,
    error: cartError,
    refresh
  } = useCart();

  const [email, setEmail] = useState(customer?.email || "");
  const [address, setAddress] = useState(
    () => emptyAddress(customer || {})
  );

  const [addresses, setAddresses] = useState([]);
  const [selected, setSelected] = useState("new");

  const [addressLoading, setAddressLoading] =
    useState(Boolean(customer));

  const [addressError, setAddressError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(null);

  const locked = useRef(false);
  const active = useRef(false);

  const fingerprint = checkoutCartFingerprint(cart);
  const currentFingerprint = useRef(fingerprint);
  currentFingerprint.current = fingerprint;

  useEffect(() => {
    active.current = true;

    const controller = new AbortController();

    if (customer) {
      listAddresses(controller.signal)
        .then(result => {
          if (controller.signal.aborted) return;

          setAddresses(result.addresses);

          const preferred = result.addresses.find(
            item => item.isDefault
          );

          if (preferred) {
            setSelected(preferred.id);
            setAddress(addressFormValues(preferred));
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setAddressError(
              "Saved addresses could not be loaded. You may enter a new address."
            );
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setAddressLoading(false);
          }
        });
    }

    return () => {
      active.current = false;
      controller.abort();
    };
  }, [customer]);

  function selectAddress(id) {
    setSelected(id);
    setReview(null);
    setError("");

    if (id === "new") {
      setAddress(emptyAddress(customer || {}));
      return;
    }

    const saved = addresses.find(item => item.id === id);

    if (saved) {
      setAddress(addressFormValues(saved));
    }
  }

  async function continueToReview(event) {
    event.preventDefault();

    if (
      locked.current ||
      disabled ||
      authBusy ||
      !cart.canCheckout
    ) return;

    locked.current = true;
    setBusy(true);
    setError("");
    setReview(null);

    try {
      const details = validateCheckoutDetails(email, address);
      const before = checkoutCartFingerprint(cart);

      const input = customer
        ? {
            email: details.email,
            cartRevision: cart.revision,
            ...(selected === "new"
              ? { address: details.address }
              : { savedAddressId: selected })
          }
        : {
            ...details,
            items: cart.items.map(item => ({
              productId: item.productId,
              variantId: item.variantId || null,
              quantity: item.quantity
            }))
          };

      const checkout = await createCheckout(
        customer,
        input
      );

      const latest = checkout.cart;

      if (!active.current) return;

      if (
        !latest.canCheckout ||
        checkoutCartFingerprint(latest) !== before ||
        currentFingerprint.current !== before
      ) {
        await refresh();

        throw new Error(
          "Your bag has changed. Review the updated prices and availability before continuing."
        );
      }

      setReview({
        ...details,
        address: checkout.address,
        fingerprint: before,
        cart: latest,
        checkout
      });
    } catch (error) {
      if (active.current) {
        const status = error.response?.status;

        if (status === 409) {
          await refresh();
        }

        setError(
          status === 409
            ? "Your bag or delivery policy changed. Review your order again."
            : status === 404
            ? "Delivery address unavailable. Select another address."
            : status === 400
            ? "Please check your delivery information."
            : error.response || error.request
            ? "Unable to validate checkout. Please try again."
            : error.message
        );
      }
    } finally {
      locked.current = false;

      if (active.current) setBusy(false);
    }
  }

  const validReview = review &&
    review.fingerprint === fingerprint &&
    !disabled &&
    !authBusy;

  if (loading) {
    return <p className="checkout-page">Loading your bag...</p>;
  }

  if (cartError || !cart.canCheckout) {
    return (
      <section className="checkout-page">
        <h1>Checkout</h1>
        <p role="alert">
          {cartError || "Your bag is empty or contains unavailable items."}
        </p>
        <Link to="/cart">Return to shopping bag</Link>
      </section>
    );
  }

  return (
    <section className="checkout-page">
      <nav className="checkout-progress" aria-label="Checkout progress">
        <Link to="/cart">Bag</Link>
        <span>›</span>
        <strong>{validReview ? "Review" : "Address"}</strong>
        <span>›</span>
        <span>Payment</span>
      </nav>

      <h1>Checkout</h1>

      <p className="checkout-mode">
        {customer
          ? `Shopping as ${customer.firstName}`
          : "Guest checkout — no account required"}
      </p>

      <div className="checkout-layout">
        <div>
          {error && (
            <p role="alert" className="cart-error">
              {error}
            </p>
          )}

          {validReview ? (
            <div className="checkout-panel">
              <h2>Review your delivery details</h2>

              <p>{review.email}</p>
              <strong>{review.address.recipientName}</strong>
              <p>{review.address.phoneNumber}</p>
              <p>{review.address.addressLine1}</p>
              <p>{review.address.addressLine2}</p>
              <p>
                {review.address.city}, {review.address.state}
                {" — "}{review.address.pincode}
              </p>
              <p>India</p>

              <button
                type="button"
                className="checkout-secondary"
                onClick={() => setReview(null)}
              >
                Edit delivery details
              </button>

              <p className="checkout-notice">
                Delivery details, product prices and shipping
                charges validated by the server.
                Payment is not enabled yet.
              </p>

              <button
                className="cart-primary"
                type="button"
                disabled
              >
                Continue to payment
              </button>
            </div>
          ) : (
            <form onSubmit={continueToReview}>
              <div className="checkout-panel">
                <h2>Contact information</h2>

                <label className="checkout-label">
                  <span>Email address *</span>
                  <input
                    type="email"
                    value={email}
                    required
                    maxLength={254}
                    disabled={busy || authBusy}
                    onChange={event =>
                      setEmail(event.target.value)
                    }
                  />
                </label>
              </div>

              <div className="checkout-panel">
                <h2>Delivery address</h2>

                {addressLoading && (
                  <p>Loading saved addresses...</p>
                )}

                {addressError && (
                  <p role="alert">{addressError}</p>
                )}

                {customer && !addressLoading && (
                  <div className="checkout-address-options">
                    {addresses.map(saved => (
                      <label
                        className="checkout-address-option"
                        key={saved.id}
                      >
                        <input
                          type="radio"
                          name="delivery-address"
                          checked={selected === saved.id}
                          disabled={busy}
                          onChange={() =>
                            selectAddress(saved.id)
                          }
                        />

                        <span>
                          <strong>
                            {saved.label}
                            {saved.isDefault ? " · Default" : ""}
                          </strong>

                          <small>{saved.recipientName}</small>
                          <small>{saved.addressLine1}</small>
                          <small>
                            {saved.city}, {saved.state} — {saved.pincode}
                          </small>
                        </span>
                      </label>
                    ))}

                    <label className="checkout-address-option">
                      <input
                        type="radio"
                        name="delivery-address"
                        checked={selected === "new"}
                        disabled={busy}
                        onChange={() => selectAddress("new")}
                      />
                      Use a new address
                    </label>
                  </div>
                )}

                <DeliveryAddressForm
                  address={address}
                  onChange={setAddress}
                  disabled={
                    busy ||
                    authBusy ||
                    addressLoading ||
                    selected !== "new"
                  }
                />
              </div>

              <button
                type="submit"
                className="cart-primary"
                disabled={
                  busy ||
                  disabled ||
                  authBusy ||
                  addressLoading
                }
              >
                {busy
                  ? "Validating your order..."
                  : "Continue to order review"}
              </button>
            </form>
          )}

          <Link
            className="checkout-back"
            to="/cart"
          >
            Return to shopping bag
          </Link>
        </div>

        <CheckoutSummary
          cart={validReview ? review.cart : cart}
          checkout={validReview ? review.checkout : null}
        />
      </div>
    </section>
  );
}
