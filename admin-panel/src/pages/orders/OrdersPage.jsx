import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { listOrders } from "../../services/orderService";

import {
  money,
  dateLabel,
  statusLabel,
  orderStatuses
} from "../../utils/orderPresentation";

import "../../styles/orders.css";

export default function OrdersPage() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [customerType, setCustomerType] = useState("");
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

    listOrders({
      page,
      limit: 20,
      ...(query ? { search: query } : {}),
      ...(status ? { status } : {}),
      ...(customerType ? { customerType } : {})
    }, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) {
          setResult(data);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError("Unable to load orders. Please retry.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [page, query, status, customerType, revision]);

  const orders = result?.items || [];
  const pagination = result?.pagination;

  return (
    <section className="om-page">
      <header className="om-heading">
        <div>
          <h1>Orders</h1>
          <p>Manage customer orders and shipments.</p>
        </div>

        <button
          className="om-button"
          onClick={() => setRevision(n => n + 1)}
          disabled={loading}
        >
          Refresh
        </button>
      </header>

      <form
        className="om-card om-filters"
        onSubmit={event => {
          event.preventDefault();
          setPage(1);
          setQuery(search.trim());
        }}
      >
        <label>
          Search orders
          <input
            value={search}
            maxLength={100}
            placeholder="Order number or email"
            onChange={e => setSearch(e.target.value)}
          />
        </label>

        <label>
          Order status
          <select
            value={status}
            onChange={e => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {orderStatuses.map(value => (
              <option key={value} value={value}>
                {statusLabel(value)}
              </option>
            ))}
          </select>
        </label>

        <label>
          Customer type
          <select
            value={customerType}
            onChange={e => {
              setCustomerType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All customers</option>
            <option value="registered">Registered</option>
            <option value="guest">Guest</option>
          </select>
        </label>

        <button className="om-button" type="submit">
          Search
        </button>

        <button
          className="om-button om-secondary"
          type="button"
          onClick={() => {
            setSearch("");
            setQuery("");
            setStatus("");
            setCustomerType("");
            setPage(1);
          }}
        >
          Reset
        </button>
      </form>

      {loading && <p role="status">Loading orders...</p>}
      {error && <p role="alert" className="om-error">{error}</p>}

      {!loading && !error && (
        <div className="om-card">
          <h2>{pagination?.total || 0} orders found</h2>

          {orders.length === 0 ? (
            <p>No matching orders found.</p>
          ) : (
            <div className="om-table-wrap">
              <table className="om-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Customer</th>
                    <th>Items</th>
                    <th>Total</th>
                    <th>Payment</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map(order => (
                    <tr key={order.id}>
                      <td>
                        <strong>{order.orderNumber}</strong>
                        <small>{dateLabel(order.createdAt)}</small>
                      </td>
                      <td>
                        {order.recipientName || order.email}
                        <small>{statusLabel(order.customerType)}</small>
                      </td>
                      <td>{order.itemCount}</td>
                      <td>{money(order.totalPayable)}</td>
                      <td>
                        <span className={`om-status ${order.paymentStatus}`}>
                          {statusLabel(order.paymentStatus)}
                        </span>
                      </td>
                      <td>
                        <span className={`om-status ${order.status}`}>
                          {statusLabel(order.status)}
                        </span>
                      </td>
                      <td>
                        <Link to={`/orders/${order.id}`}>
                          View order
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="om-pagination">
            <button
              className="om-button om-secondary"
              disabled={page <= 1}
              onClick={() => setPage(n => n - 1)}
            >
              Previous
            </button>

            <span>
              Page {page} of {Math.max(1, pagination?.totalPages || 1)}
            </span>

            <button
              className="om-button om-secondary"
              disabled={page >= (pagination?.totalPages || 1)}
              onClick={() => setPage(n => n + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
