import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  ArrowLeft,
  Package,
  RefreshCw,
  ChevronLeft,
  ChevronRight
} from "lucide-react";

import useCustomerAuth from "../../hooks/useCustomerAuth";

import OrderProductThumbnail from "../../components/account/OrderProductThumbnail.jsx";

import {
  listCustomerOrders
} from "../../services/customerOrderService";

import {
  orderStatusLabel,
  paymentStatusLabel,
  formatOrderMoney,
  formatOrderDate,
  customerOrderError
} from "../../utils/customerOrderPresentation";

import "../../styles/customerOrders.css";

const PAGE_SIZE = 10;

function OrderItem({ item, currency }) {
  return (
    <div className="customer-order-item">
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

        {item.options.length > 0 && (
          <p>
            {item.options.map(option =>
              `${option.name}: ${option.value}`
            ).join(" · ")}
          </p>
        )}

        <p>Quantity: {item.quantity}</p>
      </div>

      <strong className="customer-order-item-price">
        {formatOrderMoney(item.lineTotal, currency)}
      </strong>
    </div>
  );
}

function OrderCard({ order }) {
  const visibleItems = order.items.slice(0, 3);
  const remainingItems =
    order.items.length - visibleItems.length;

  return (
    <article className="customer-order-card">
      <header className="customer-order-card-header">
        <div className="customer-order-reference">
          <span>ORDER NUMBER</span>
          <strong>{order.orderNumber}</strong>

          <p>
            Placed on {formatOrderDate(order.createdAt)}
          </p>
        </div>

        <div className="customer-order-badges">
          <span
            className={
              `customer-order-status status-${order.status}`
            }
          >
            {orderStatusLabel(order.status)}
          </span>

          <span
            className={
              `customer-order-payment payment-${order.paymentStatus}`
            }
          >
            {paymentStatusLabel(order.paymentStatus)}
          </span>
        </div>
      </header>

      <div className="customer-order-items">
        {visibleItems.map((item, index) => (
          <OrderItem
            key={`${item.productId}-${item.variantId}-${index}`}
            item={item}
            currency={order.currency}
          />
        ))}

        {remainingItems > 0 && (
          <p className="customer-order-more">
            + {remainingItems} more product
            {remainingItems === 1 ? "" : "s"}
          </p>
        )}
      </div>

      <footer className="customer-order-card-footer">
        <div>
          <span className="customer-order-total-label">
            ORDER TOTAL
          </span>

          <strong className="customer-order-total">
            {formatOrderMoney(
              order.totalPayable,
              order.currency
            )}
          </strong>

          <p>
            {order.itemCount} item
            {order.itemCount === 1 ? "" : "s"}
          </p>
        </div>

        <Link
          className="button customer-order-view-button"
          to={`/account/orders/${order.id}`}
        >
          View order
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      </footer>
    </article>
  );
}

function OrderHistory() {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    setLoading(true);
    setError("");
    setResult(null);

    listCustomerOrders({
      page,
      limit: PAGE_SIZE,
      signal: controller.signal
    })
      .then(data => {
        if (controller.signal.aborted) return;

        if (
          page > 1 &&
          page > data.pagination.totalPages
        ) {
          setPage(
            Math.max(1, data.pagination.totalPages)
          );
          return;
        }

        setResult(data);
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
  }, [page, revision]);

  function refresh() {
    setLoading(true);
    setRevision(value => value + 1);
  }

  function changePage(nextPage) {
    if (
      loading ||
      nextPage < 1 ||
      nextPage > 1000 ||
      nextPage === page
    ) return;

    setLoading(true);
    setPage(nextPage);
  }

  const orders = result?.items || [];
  const pagination = result?.pagination;

  return (
    <section
      className="container customer-account-section customer-orders-page"
    >
      <Link
        to="/account"
        className="customer-text-link address-back-link"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Back to my account
      </Link>

      <div className="customer-orders-heading">
        <div>
          <span className="section-eyebrow">
            YOUR ACCOUNT
          </span>

          <h1>My Orders</h1>

          <p>
            View your purchases and track your deliveries.
          </p>
        </div>

        <button
          type="button"
          className="customer-outline-button"
          disabled={loading}
          onClick={refresh}
        >
          <RefreshCw size={16} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {loading && (
        <div
          className="customer-order-state"
          role="status"
        >
          <RefreshCw
            size={26}
            className="customer-order-spinner"
            aria-hidden="true"
          />

          <p>Loading your orders...</p>
        </div>
      )}

      {!loading && error && (
        <div className="customer-order-state">
          <p className="customer-error" role="alert">
            {error}
          </p>

          <button
            type="button"
            className="customer-outline-button"
            onClick={refresh}
          >
            Try again
          </button>
        </div>
      )}

      {!loading && !error && result &&
        orders.length === 0 && (
          <div className="customer-order-state">
            <Package size={48} aria-hidden="true" />

            <h2>No orders yet</h2>

            <p>
              Your completed purchases will appear here.
            </p>

            <Link className="button" to="/products">
              Explore products
            </Link>
          </div>
        )}

      {!loading && !error && orders.length > 0 && (
        <>
          <p className="customer-order-count">
            {pagination.total} order
            {pagination.total === 1 ? "" : "s"}
          </p>

          <div className="customer-orders-list">
            {orders.map(order => (
              <OrderCard key={order.id} order={order} />
            ))}
          </div>

          {pagination.totalPages > 1 && (
            <nav
              className="customer-order-pagination"
              aria-label="Order history pagination"
            >
              <button
                type="button"
                className="customer-outline-button"
                disabled={page <= 1 || loading}
                onClick={() => changePage(page - 1)}
              >
                <ChevronLeft
                  size={18}
                  aria-hidden="true"
                />
                Previous
              </button>

              <span aria-live="polite">
                Page {page} of {pagination.totalPages}
              </span>

              <button
                type="button"
                className="customer-outline-button"
                disabled={
                  page >= pagination.totalPages ||
                  page >= 1000 ||
                  loading
                }
                onClick={() => changePage(page + 1)}
              >
                Next
                <ChevronRight
                  size={18}
                  aria-hidden="true"
                />
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}

export default function OrdersPage() {
  const auth = useCustomerAuth();

  return (
    <OrderHistory key={auth.customer.id} />
  );
}
