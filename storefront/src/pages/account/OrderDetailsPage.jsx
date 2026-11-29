import { useEffect, useState } from "react";

import {
  Link,
  useParams
} from "react-router-dom";

import {
  ArrowLeft,
  Package,
  Truck,
  MapPin,
  CheckCircle,
  Circle,
  Clock,
  XCircle,
  RefreshCw,
  Copy,
  ExternalLink,
  CreditCard
} from "lucide-react";

import useCustomerAuth from "../../hooks/useCustomerAuth";

import OrderProductThumbnail from "../../components/account/OrderProductThumbnail.jsx";

import {
  getCustomerOrder
} from "../../services/customerOrderService";

import {
  isOrderId,
  orderStatusLabel,
  paymentStatusLabel,
  formatOrderMoney,
  formatOrderDate,
  formatOrderDateTime,
  buildOrderTimeline,
  customerOrderError,
  safeTrackingUrl
} from "../../utils/customerOrderPresentation";

import "../../styles/customerOrders.css";

const TIMELINE_MESSAGES = {
  confirmed: "Your order has been received.",
  processing: "Your order is being prepared.",
  packed: "Your order is ready for dispatch.",
  shipped: "Your order has been dispatched.",
  delivered: "Your order has been delivered.",
  cancelled: "Your order has been cancelled."
};

function TimelineIcon({ step }) {
  if (step.state === "cancelled") {
    return <XCircle size={24} aria-hidden="true" />;
  }

  if (step.state === "completed") {
    return <CheckCircle size={24} aria-hidden="true" />;
  }

  if (step.state === "current") {
    return step.status === "shipped"
      ? <Truck size={24} aria-hidden="true" />
      : <Clock size={24} aria-hidden="true" />;
  }

  return <Circle size={24} aria-hidden="true" />;
}

function OrderTimeline({ order }) {
  const steps = buildOrderTimeline(order);

  return (
    <section className="customer-detail-panel">
      <h2>Order tracking</h2>

      <ol className="customer-order-timeline">
        {steps.map(step => (
          <li
            key={step.status}
            className={`timeline-step timeline-${step.state}`}
            aria-current={
              step.state === "current"
                ? "step"
                : undefined
            }
          >
            <div className="timeline-icon">
              <TimelineIcon step={step} />
            </div>

            <div className="timeline-content">
              <h3>{step.label}</h3>

              <p>
                {step.state === "pending"
                  ? "Pending"
                  : TIMELINE_MESSAGES[step.status]}
              </p>

              {step.changedAt && (
                <time dateTime={step.changedAt}>
                  {formatOrderDateTime(step.changedAt)}
                </time>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ShipmentInformation({ shipment }) {
  const [notice, setNotice] = useState("");

  const trackingUrl = safeTrackingUrl(
    shipment.trackingUrl
  );

  const hasShipment = Boolean(
    shipment.courier ||
    shipment.awbNumber ||
    shipment.shippedAt ||
    shipment.deliveredAt ||
    trackingUrl
  );

  if (!hasShipment) return null;

  async function copyTrackingNumber() {
    try {
      await navigator.clipboard.writeText(
        shipment.awbNumber
      );

      setNotice("Tracking number copied.");
    } catch {
      setNotice(
        "Unable to copy. Please select and copy the tracking number manually."
      );
    }
  }

  return (
    <section className="customer-detail-panel">
      <h2>
        <Truck size={21} aria-hidden="true" />
        Shipment information
      </h2>

      <dl className="customer-shipment-fields">
        {shipment.courier && (
          <div>
            <dt>Courier partner</dt>
            <dd>{shipment.courier}</dd>
          </div>
        )}

        {shipment.awbNumber && (
          <div>
            <dt>Tracking number / AWB</dt>

            <dd className="customer-tracking-number">
              <span>{shipment.awbNumber}</span>

              <button
                type="button"
                className="customer-outline-button"
                onClick={copyTrackingNumber}
                aria-label="Copy tracking number"
              >
                <Copy size={16} aria-hidden="true" />
              </button>
            </dd>
          </div>
        )}

        {shipment.shippedAt && (
          <div>
            <dt>Shipped on</dt>
            <dd>
              {formatOrderDateTime(shipment.shippedAt)}
            </dd>
          </div>
        )}

        {shipment.deliveredAt && (
          <div>
            <dt>Delivered on</dt>
            <dd>
              {formatOrderDateTime(shipment.deliveredAt)}
            </dd>
          </div>
        )}
      </dl>

      {notice && (
        <p className="customer-tracking-notice" role="status">
          {notice}
        </p>
      )}

      {trackingUrl && (
        <a
          className="button customer-track-button"
          href={trackingUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Track shipment
          <ExternalLink size={17} aria-hidden="true" />
        </a>
      )}
    </section>
  );
}

function PurchasedProducts({ order }) {
  return (
    <section className="customer-detail-panel">
      <h2>
        <Package size={21} aria-hidden="true" />
        Purchased products
      </h2>

      <div className="customer-detail-products">
        {order.items.map((item, index) => (
          <article
            key={`${item.productId}-${item.variantId}-${index}`}
            className="customer-order-item"
          >
            <OrderProductThumbnail
              image={item.image}
              name={item.name}
            />

            <div className="customer-order-item-info">
              {item.brandName && (
                <span className="customer-order-brand">
                  {item.brandName}
                </span>
              )}

              <h3>{item.name}</h3>

              {item.netQuantity && (
                <p>{item.netQuantity}</p>
              )}

              {item.options.map((option, optionIndex) => (
                <p key={`${option.name}-${optionIndex}`}>
                  {option.name}: {option.value}
                </p>
              ))}

              {item.sku && (
                <p>SKU: {item.sku}</p>
              )}

              <p>Quantity: {item.quantity}</p>

              <p>
                Unit price: {
                  formatOrderMoney(
                    item.unitPrice,
                    order.currency
                  )
                }
              </p>
            </div>

            <strong className="customer-order-item-price">
              {formatOrderMoney(
                item.lineTotal,
                order.currency
              )}
            </strong>
          </article>
        ))}
      </div>
    </section>
  );
}

function DeliveryAddress({ address }) {
  const cityLine = [
    address.city,
    address.state
  ].filter(Boolean).join(", ");

  return (
    <section className="customer-detail-panel">
      <h2>
        <MapPin size={21} aria-hidden="true" />
        Delivery address
      </h2>

      <address className="customer-order-address">
        <strong>{address.recipientName}</strong>

        {address.addressLine1 && (
          <span>{address.addressLine1}</span>
        )}

        {address.addressLine2 && (
          <span>{address.addressLine2}</span>
        )}

        {address.landmark && (
          <span>Landmark: {address.landmark}</span>
        )}

        <span>
          {[cityLine, address.pincode]
            .filter(Boolean)
            .join(" - ")}
        </span>

        {address.country && (
          <span>{address.country}</span>
        )}

        {address.phoneNumber && (
          <span>Phone: {address.phoneNumber}</span>
        )}

        {address.alternatePhoneNumber && (
          <span>
            Alternate phone: {address.alternatePhoneNumber}
          </span>
        )}
      </address>
    </section>
  );
}

function PaymentSummary({ order }) {
  const money = value =>
    formatOrderMoney(value, order.currency);

  return (
    <section className="customer-detail-panel">
      <h2>
        <CreditCard size={21} aria-hidden="true" />
        Payment summary
      </h2>

      <dl className="customer-payment-summary">
        <div>
          <dt>Subtotal</dt>
          <dd>{money(order.subtotal)}</dd>
        </div>

        <div>
          <dt>Shipping charge</dt>

          <dd>
            {order.shippingCharge === 0
              ? <span className="customer-free-shipping">FREE</span>
              : money(order.shippingCharge)}
          </dd>
        </div>

        <div className="customer-payment-total">
          <dt>Order total</dt>
          <dd>{money(order.totalPayable)}</dd>
        </div>
      </dl>

      <div className={
        `customer-payment-result payment-${order.paymentStatus}`
      }>
        {order.paymentStatus === "paid" ? (
          <>
            <CheckCircle size={19} aria-hidden="true" />
            Payment successful
          </>
        ) : (
          <>
            <CreditCard size={19} aria-hidden="true" />
            {paymentStatusLabel(order.paymentStatus)}
          </>
        )}
      </div>
    </section>
  );
}

function OrderDetails({ orderId }) {
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    setOrder(null);
    setError("");
    setLoading(true);

    if (!isOrderId(orderId)) {
      setError("Invalid order request.");
      setLoading(false);

      return () => controller.abort();
    }

    getCustomerOrder(orderId, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setOrder(result);
      })
      .catch(failure => {
        if (controller.signal.aborted) return;
        setError(customerOrderError(failure));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [orderId, revision]);

  function refresh() {
    setLoading(true);
    setRevision(value => value + 1);
  }

  return (
    <section className="container customer-account-section customer-orders-page">
      <Link
        to="/account/orders"
        className="customer-text-link address-back-link"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Back to my orders
      </Link>

      <div className="customer-orders-heading">
        <div>
          <span className="section-eyebrow">
            YOUR ACCOUNT
          </span>

          <h1>Order Details</h1>

          {order && (
            <p className="customer-detail-reference">
              {order.orderNumber}
            </p>
          )}
        </div>

        <button
          type="button"
          className="customer-outline-button"
          disabled={loading || !isOrderId(orderId)}
          onClick={refresh}
        >
          <RefreshCw size={16} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {loading && (
        <div className="customer-order-state" role="status">
          <RefreshCw
            size={26}
            className="customer-order-spinner"
            aria-hidden="true"
          />

          <p>Loading order details...</p>
        </div>
      )}

      {!loading && error && (
        <div className="customer-order-state">
          <p className="customer-error" role="alert">
            {error}
          </p>

          {isOrderId(orderId) && (
            <button
              type="button"
              className="customer-outline-button"
              onClick={refresh}
            >
              Try again
            </button>
          )}

          <Link
            className="customer-text-link"
            to="/account/orders"
          >
            Return to my orders
          </Link>
        </div>
      )}

      {!loading && !error && order && (
        <>
          <div className="customer-detail-overview">
            <div>
              <span className="customer-order-total-label">
                ORDER PLACED
              </span>

              <strong>
                {formatOrderDate(order.createdAt)}
              </strong>
            </div>

            <div className="customer-order-badges">
              <span className={
                `customer-order-status status-${order.status}`
              }>
                {orderStatusLabel(order.status)}
              </span>

              <span className={
                `customer-order-payment payment-${order.paymentStatus}`
              }>
                {paymentStatusLabel(order.paymentStatus)}
              </span>
            </div>
          </div>

          <div className="customer-detail-grid">
            <div className="customer-detail-column">
              <OrderTimeline order={order} />

              <ShipmentInformation
                shipment={order.shipment}
              />

              <PurchasedProducts order={order} />
            </div>

            <div className="customer-detail-column">
              <DeliveryAddress
                address={order.deliveryAddress}
              />

              <PaymentSummary order={order} />
            </div>
          </div>
        </>
      )}
    </section>
  );
}

export default function OrderDetailsPage() {
  const auth = useCustomerAuth();
  const { id } = useParams();

  return (
    <OrderDetails
      key={`${auth.customer.id}-${id}`}
      orderId={id}
    />
  );
}
