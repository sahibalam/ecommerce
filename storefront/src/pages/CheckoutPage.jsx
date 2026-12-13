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

import {
  startRazorpayPayment,
  recoverPayment
} from "../services/razorpayPaymentService";

import {
  readGuestCart,
  saveGuestCart
} from "../utils/cart";

import {
  hasPendingGuestMerge
} from "../utils/guestCartMerge";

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
  const [whatsappOrderUpdates, setWhatsappOrderUpdates] = useState(true);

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
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState("");
  const [confirmedOrder, setConfirmedOrder] = useState(null);
  const paymentLock = useRef(false);
  const recoveryKey =
    "beauty-commerce:payment-recovery:v1:" +
    (customer?.id || "guest");

  const [pendingToken, setPendingToken] = useState(() => {
    const token = sessionStorage.getItem(recoveryKey);

    return /^[a-f0-9]{64}$/.test(token || "")
      ? token
      : null;
  });

  const paymentToken = useRef(pendingToken);

  const guestSnapshotKey = recoveryKey + ":cart";

  function clearRecovery() {
    sessionStorage.removeItem(recoveryKey);
    sessionStorage.removeItem(guestSnapshotKey);

    paymentToken.current = null;
    setPendingToken(null);
  }

  function clearPurchasedGuestCart() {
    if (customer) return;

    try {
      if (hasPendingGuestMerge(localStorage)) return;

      const snapshot =
        sessionStorage.getItem(guestSnapshotKey);

      if (!snapshot) return;

      const current = JSON.stringify(
        readGuestCart(localStorage)
      );

      // Preserve changed carts.
      if (current === snapshot) {
        saveGuestCart(localStorage, []);
      }
    } catch {
      // Never discard an unreadable or uncertain cart.
    }
  }

  const paymentEnabled =
    import.meta.env.VITE_RAZORPAY_ENABLED === "true";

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
            whatsappOrderUpdates,
            email: details.email,
            cartRevision: cart.revision,
            ...(selected === "new"
              ? { address: details.address }
              : { savedAddressId: selected })
          }
        : {
            ...details,
            whatsappOrderUpdates,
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
        whatsappOrderUpdates,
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

  async function pay() {
    if (
      paymentLock.current ||
      !validReview ||
      !paymentEnabled
    ) return;

    paymentLock.current = true;
    setPaymentBusy(true);
    setPaymentMessage("");

    try {
      if (pendingToken) return;

      if (!customer) {
        sessionStorage.setItem(
          guestSnapshotKey,
          JSON.stringify(readGuestCart(localStorage))
        );
      }

      sessionStorage.setItem(
        recoveryKey,
        review.checkout.token
      );

      paymentToken.current = review.checkout.token;
      setPendingToken(review.checkout.token);

      const result = await startRazorpayPayment({
        customer,
        checkout: review.checkout,
        email: review.email,
        address: review.address
      });

      if (!active.current) return;

      if (result.status === "confirmed") {
        setConfirmedOrder(result.order);
        clearPurchasedGuestCart();
        clearRecovery();
        await refresh();
      } else {
        setPaymentMessage(
          "Payment not confirmed. Check payment status before trying again."
        );
      }
    } catch {
      if (active.current) {
        setPaymentMessage(
          "Unable to confirm payment. Check payment status before retrying."
        );
      }
    } finally {
      paymentLock.current = false;
      if (active.current) setPaymentBusy(false);
    }
  }

  async function resumePayment() {
    if (
      !paymentToken.current ||
      paymentLock.current ||
      !paymentEnabled ||
      authBusy
    ) return;

    paymentLock.current = true;
    setPaymentBusy(true);
    setPaymentMessage("");

    try {
      const token = paymentToken.current;

      const recovered = await recoverPayment(
        customer,
        token
      );

      if (!active.current) return;

      if (
        recovered.status === "confirmed" &&
        recovered.order
      ) {
        setConfirmedOrder(recovered.order);
        clearPurchasedGuestCart();
        clearRecovery();
        await refresh();
        return;
      }

      if (recovered.canRestart === true) {
        clearRecovery();
        setReview(null);
        setError(
          "Previous payment expired. Review your bag again."
        );
        await refresh();
        return;
      }

      if (
        !["created", "not_started"].includes(
          recovered.status
        )
      ) {
        setPaymentMessage(
          "Payment requires verification. Please check its status."
        );
        return;
      }

      const result = await startRazorpayPayment({
        customer,
        checkout: { token },
        email,
        address,
        resume: true
      });

      if (!active.current) return;

      if (result.status === "confirmed" && result.order) {
        setConfirmedOrder(result.order);
        clearPurchasedGuestCart();
        clearRecovery();
        await refresh();
      } else {
        setPaymentMessage(
          "Payment not confirmed. Check status or resume payment."
        );
      }
    } catch {
      if (active.current) {
        setPaymentMessage(
          "Payment cannot be resumed yet. Check its status before retrying."
        );
      }
    } finally {
      paymentLock.current = false;
      if (active.current) setPaymentBusy(false);
    }
  }

  async function checkPayment() {
    if (!paymentToken.current || paymentLock.current) return;

    paymentLock.current = true;
    setPaymentBusy(true);

    try {
      const result = await recoverPayment(
        customer,
        paymentToken.current
      );

      if (!active.current) return;

      if (result.status === "confirmed" && result.order) {
        setConfirmedOrder(result.order);
        clearPurchasedGuestCart();
        clearRecovery();
        await refresh();
      } else if (result.canRestart === true) {
        clearRecovery();
        setReview(null);
        setPaymentMessage("");
        setError(
          "Previous payment session closed. Review your cart before continuing."
        );
        await refresh();
      } else {
        setPaymentMessage(
          "Payment status: " + result.status
        );
      }
    } catch {
      if (active.current) {
        setPaymentMessage(
          "Payment status unavailable. Please try checking again."
        );
      }
    } finally {
      paymentLock.current = false;
      if (active.current) setPaymentBusy(false);
    }
  }

  const validReview = review &&
    review.fingerprint === fingerprint &&
    !disabled &&
    !authBusy;

  if (confirmedOrder) {
    return (
      <section className="checkout-page">
        <div className="checkout-panel">
          <h1>Order confirmed</h1>
          <p>Thank you for your purchase.</p>
          <strong>{confirmedOrder.orderNumber}</strong>
          <p>Payment successfully verified.</p>
          <Link to="/products">Continue shopping</Link>
        </div>
      </section>
    );
  }

  if (pendingToken) {
    return (
      <section className="checkout-page">
        <div className="checkout-panel">
          <h1>Payment status</h1>

          <p>
            A payment session is awaiting confirmation.
            Check its status before starting another payment.
          </p>

          {paymentMessage && (
            <p role="status">{paymentMessage}</p>
          )}

          <button
            type="button"
            className="cart-primary"
            disabled={paymentBusy || authBusy}
            onClick={checkPayment}
          >
            {paymentBusy
              ? "Checking payment..."
              : "Check payment status"}
          </button>

          {paymentEnabled && (
            <button
              type="button"
              className="checkout-secondary"
              disabled={paymentBusy || authBusy}
              onClick={resumePayment}
            >
              Resume payment
            </button>
          )}
        </div>
      </section>
    );
  }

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
              <p>WhatsApp order updates: {review.whatsappOrderUpdates ? "Enabled" : "Not requested"}</p>

              <button
                type="button"
                className="checkout-secondary"
                disabled={paymentBusy || Boolean(paymentMessage)}
                onClick={() => setReview(null)}
              >
                Edit delivery details
              </button>

              <p className="checkout-notice">
                Delivery details, product prices and shipping
                charges validated by the server.
                {paymentEnabled
                  ? " Secure Razorpay test payment."
                  : " Payment is not enabled yet."}
              </p>

              <button
                className="cart-primary"
                type="button"
                disabled={
                  !paymentEnabled ||
                  paymentBusy ||
                  Boolean(paymentMessage)
                }
                onClick={pay}
              >
                {paymentBusy
                  ? "Processing..."
                  : "Continue to payment"}
              </button>

              {paymentMessage && (
                <div role="status">
                  <p>{paymentMessage}</p>
                  <button
                    type="button"
                    className="checkout-secondary"
                    disabled={paymentBusy}
                    onClick={checkPayment}
                  >
                    Check payment status
                  </button>
                </div>
              )}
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



              <div className="checkout-panel">
                <h2 style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px"
                }}>
                  <svg
                    width="23"
                    height="23"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#087443"
                    strokeWidth="1.8"
                    aria-hidden="true"
                  >
                    <path d="M21 11.5a9 9 0 0 1-9 9
                    9.5 9.5 0 0 1-4-.9L3 21l1.4-4.8
                    A9 9 0 1 1 21 11.5Z" />
                  </svg>
                  WhatsApp order updates
                </h2>

                <label className="checkout-address-option">
                  <input
                    type="checkbox"
                    checked={whatsappOrderUpdates}
                    disabled={busy || authBusy}
                    style={{ accentColor: "#087443" }}
                    onChange={event =>
                      setWhatsappOrderUpdates(event.target.checked)
                    }
                  />
                  <span>
                    <strong>
                      Send me order and delivery updates on WhatsApp.
                    </strong>
                    <small>
                      Receive order confirmation, payment,
                      shipment and delivery updates.
                      No promotional messages.
                    </small>
                    <small>
                      By continuing to order review with this
                      option selected, you agree to receive
                      these WhatsApp messages.
                      You may uncheck this option.
                    </small>
                  </span>
                </label>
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
