import CartThumbnail from "../components/cart/CartThumbnail";
import { Link, useNavigate } from "react-router-dom";

import {
  ShoppingBag,
  Trash2,
  RefreshCw
} from "lucide-react";

import useCart from "../hooks/useCart";
import { formatPrice } from "../utils/formatPrice";
import { itemKey } from "../utils/cart";

import "../styles/cart.css";

export default function CartPage() {
  const navigate = useNavigate();
  const {
    cart,
    loading,
    disabled,
    error,
    notice,
    update,
    remove,
    refresh
  } = useCart();

  const totalMrp = cart.items.reduce(
    (total, item) => total + (
      item.available
        ? (item.mrp || item.unitPrice) * item.quantity
        : 0
    ),
    0
  );

  return (
    <section className="shopping-cart-page">
      <div className="cart-page-heading">
        <div>
          <h1>Shopping bag</h1>
          <p>{cart.itemCount} {cart.itemCount === 1 ? "item" : "items"} in your bag</p>
        </div>

        <button
          type="button"
          className="cart-refresh"
          disabled={loading}
          onClick={refresh}
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      {error && (
        <p role="alert" className="cart-error">
          {error}
        </p>
      )}

      {notice && (
        <p role="status" className="cart-notice">
          {notice}
        </p>
      )}

      {loading ? (
        <p role="status">Loading your shopping bag...</p>
      ) : cart.items.length === 0 ? (
        <div className="cart-empty">
          <ShoppingBag size={52} strokeWidth={1.2} />
          <h2>Your bag is empty</h2>
          <p>Discover products from our collection.</p>
          <Link className="cart-primary" to="/products">
            Continue shopping
          </Link>
        </div>
      ) : (
        <div className="cart-layout">
          <div className="cart-items">
            {cart.items.map(item => (
              <article
                className="cart-item"
                key={itemKey(item)}
              >
                <CartThumbnail
                  key={item.image?.url || itemKey(item)}
                  image={item.image}
                  name={item.name}
                />

                <div className="cart-item-info">
                  <small>{item.brandName}</small>

                  <h2>
                    {item.slug ? (
                      <Link to={`/products/${item.slug}`}>
                        {item.name}
                      </Link>
                    ) : item.name}
                  </h2>

                  {item.options?.map(option => (
                    <p key={option.name}>
                      {option.name}: {option.value}
                    </p>
                  ))}

                  {item.netQuantity && (
                    <p>{item.netQuantity}</p>
                  )}

                  {item.unitPrice !== null && (
                    <strong>{formatPrice(item.unitPrice)}</strong>
                  )}

                  {!item.available && (
                    <p className="cart-error">
                      Product or requested quantity unavailable.
                    </p>
                  )}

                  <div className="cart-item-actions">
                    <div className="cart-quantity">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        disabled={disabled || item.quantity <= 1}
                        onClick={() =>
                          update(item, item.quantity - 1)
                        }
                      >
                        −
                      </button>

                      <output>{item.quantity}</output>

                      <button
                        type="button"
                        aria-label="Increase quantity"
                        disabled={
                          disabled ||
                          !item.available ||
                          item.quantity >= 10
                        }
                        onClick={() =>
                          update(item, item.quantity + 1)
                        }
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      className="cart-remove"
                      disabled={disabled}
                      onClick={() => remove(item)}
                    >
                      <Trash2 size={16} />
                      Remove
                    </button>
                  </div>
                </div>

                <strong className="cart-line-total">
                  {item.available
                    ? formatPrice(item.lineTotal)
                    : "Unavailable"}
                </strong>
              </article>
            ))}

            <Link to="/products">Continue shopping</Link>
          </div>

          <aside className="cart-summary">
            <h2>Order summary</h2>

            <div>
              <span>Total MRP</span>
              <span>{formatPrice(totalMrp)}</span>
            </div>

            <div>
              <span>Product discount</span>
              <span className="cart-discount">
                −{formatPrice(
                  Math.max(0, totalMrp - cart.subtotal)
                )}
              </span>
            </div>

            <div>
              <span>Delivery</span>
              <span>At checkout</span>
            </div>

            <div className="cart-summary-total">
              <strong>Subtotal</strong>
              <strong>{formatPrice(cart.subtotal)}</strong>
            </div>

            <p>Inclusive of applicable taxes.</p>

            {!cart.canCheckout && (
              <p className="cart-error">
                Remove unavailable items or adjust quantities.
              </p>
            )}

            <button
              className="cart-primary"
              type="button"
              disabled={disabled || !cart.canCheckout}
              onClick={() => navigate("/checkout")}
            >
              Proceed to checkout
            </button>
          </aside>
        </div>
      )}
    </section>
  );
}
