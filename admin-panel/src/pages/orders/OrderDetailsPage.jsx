import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";

import {
  getOrder,
  updateOrderStatus
} from "../../services/orderService";

import {
  money,
  dateLabel,
  statusLabel,
  safeTrackingUrl,
  buildStatusInput
} from "../../utils/orderPresentation";

import "../../styles/orders.css";

const emptyShipment = {
  courier: "",
  awbNumber: "",
  trackingUrl: ""
};

export default function OrderDetailsPage() {
  const { id } = useParams();

  return <OrderDetails key={id} id={id} />;
}

function OrderDetails({ id }) {
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const [note, setNote] = useState("");
  const [shipment, setShipment] = useState(emptyShipment);

  const active = useRef(false);
  const mutationLock = useRef(false);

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
    setOrder(null);

    getOrder(id, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) {
          setOrder(data);
          setBlocked(false);
          setNote("");
          setShipment(emptyShipment);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError("Unable to load order.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [id, revision]);

  async function handleUpdate(event) {
    event.preventDefault();

    if (mutationLock.current || blocked || !order) return;

    setError("");
    setMessage("");

    let input;

    try {
      input = buildStatusInput(order, note, shipment);
    } catch (error) {
      setError(error.message);
      return;
    }

    if (!window.confirm(
      `Change order status to ${statusLabel(input.status)}?`
    )) return;

    mutationLock.current = true;
    setSaving(true);

    try {
      const updated = await updateOrderStatus(id, input);

      if (!active.current) return;

      setOrder(updated);
      setNote("");
      setShipment(emptyShipment);
      setMessage("Order status updated successfully.");
    } catch {
      if (active.current) {
        setBlocked(true);
        setError(
          "Update could not be confirmed. Reload the order before retrying."
        );
      }
    } finally {
      mutationLock.current = false;

      if (active.current) setSaving(false);
    }
  }

  const address = order?.deliveryAddress || {};
  const trackingUrl = safeTrackingUrl(order?.shipment?.trackingUrl);

  return (
    <section className="om-page">
      <Link to="/orders">Back to orders</Link>

      <header className="om-heading">
        <div>
          <h1>Order details</h1>
          <p>{order?.orderNumber}</p>
        </div>

        <button
          className="om-button om-secondary"
          disabled={saving || loading}
          onClick={() => {
            setMessage("");
            setRevision(n => n + 1);
          }}
        >
          Reload order
        </button>
      </header>

      {loading && <p role="status">Loading order...</p>}
      {error && <p className="om-error" role="alert">{error}</p>}
      {message && <p className="om-success" role="status">{message}</p>}

      {order && !loading && (
        <>
          <div className="om-grid">
            <div className="om-card">
              <h2>Order information</h2>
              <p>Status: <strong>{statusLabel(order.status)}</strong></p>
              <p>Payment: <strong>{statusLabel(order.paymentStatus)}</strong></p>
              <p>Customer: {statusLabel(order.customerType)}</p>
              <p>Email: {order.email}</p>
              <p>Confirmed: {dateLabel(order.confirmedAt)}</p>
            </div>

            <div className="om-card">
              <h2>Delivery address</h2>
              <strong>{address.recipientName}</strong>
              <p>{address.addressLine1}</p>
              <p>{address.addressLine2}</p>
              <p>{address.landmark}</p>
              <p>{address.city}, {address.state} - {address.pincode}</p>
              <p>{address.country}</p>
              <p>Phone: {address.phoneNumber}</p>
              {address.alternatePhoneNumber && (
                <p>Alternate: {address.alternatePhoneNumber}</p>
              )}
            </div>
          </div>

          <div className="om-card">
            <h2>Purchased products</h2>

            <div className="om-table-wrap">
              <table className="om-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>SKU</th>
                    <th>Quantity</th>
                    <th>Unit price</th>
                    <th>Total</th>
                  </tr>
                </thead>

                <tbody>
                  {order.items.map(item => (
                    <tr key={`${item.productId}:${item.variantId || ""}`}>
                      <td>
                        <strong>{item.name}</strong>
                        <small>{item.netQuantity}</small>
                        {(item.options || []).map(option => (
                          <small key={option.name}>
                            {option.name}: {option.value}
                          </small>
                        ))}
                      </td>
                      <td>{item.sku}</td>
                      <td>{item.quantity}</td>
                      <td>{money(item.unitPrice)}</td>
                      <td>{money(item.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="om-totals">
              <p>Subtotal <strong>{money(order.subtotal)}</strong></p>
              <p>Shipping <strong>
                {order.shippingCharge === 0
                  ? "Free"
                  : money(order.shippingCharge)}
              </strong></p>
              <p>Total paid <strong>{money(order.totalPayable)}</strong></p>
            </div>
          </div>

          <div className="om-grid">
            <div className="om-card">
              <h2>Payment details</h2>
              <p>Provider: Razorpay</p>
              <p>Order ID: {order.payment?.orderId}</p>
              <p>Payment ID: {order.payment?.paymentId}</p>
            </div>

            <div className="om-card">
              <h2>Shipment details</h2>

              {order.shipment?.awbNumber ? (
                <>
                  <p>Courier: {order.shipment.courier}</p>
                  <p>AWB: {order.shipment.awbNumber}</p>
                  <p>Shipped: {dateLabel(order.shipment.shippedAt)}</p>
                  <p>Delivered: {dateLabel(order.shipment.deliveredAt)}</p>
                  {trackingUrl && (
                    <a
                      href={trackingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Track shipment
                    </a>
                  )}
                </>
              ) : (
                <p>Shipment not assigned yet.</p>
              )}
            </div>
          </div>

          {order.nextStatus && (
            <form className="om-card" onSubmit={handleUpdate}>
              <h2>Update order status</h2>
              <p>
                {statusLabel(order.status)} to {statusLabel(order.nextStatus)}
              </p>

              <fieldset disabled={saving || blocked}>
                {order.nextStatus === "shipped" && (
                  <div className="om-grid">
                    {[
                      ["courier", "Courier name", 100],
                      ["awbNumber", "AWB / Tracking number", 100],
                      ["trackingUrl", "Tracking URL (optional)", 500]
                    ].map(([key, label, max]) => (
                      <label key={key}>
                        {label}
                        <input
                          value={shipment[key]}
                          required={key !== "trackingUrl"}
                          maxLength={max}
                          onChange={event => setShipment(previous => ({
                            ...previous,
                            [key]: event.target.value
                          }))}
                        />
                      </label>
                    ))}
                  </div>
                )}

                <label>
                  Internal note (optional)
                  <textarea
                    value={note}
                    maxLength={500}
                    onChange={event => setNote(event.target.value)}
                  />
                </label>

                <button className="om-button" type="submit">
                  {saving
                    ? "Updating..."
                    : `Mark as ${statusLabel(order.nextStatus)}`}
                </button>
              </fieldset>
            </form>
          )}

          <div className="om-card">
            <h2>Order timeline</h2>

            <ol className="om-timeline">
              {order.timeline.map((event, index) => (
                <li key={`${event.changedAt}:${index}`}>
                  <strong>{statusLabel(event.to)}</strong>
                  <small>{dateLabel(event.changedAt)}</small>
                  {event.note && <p>{event.note}</p>}
                </li>
              ))}
            </ol>
          </div>
        </>
      )}
    </section>
  );
}
