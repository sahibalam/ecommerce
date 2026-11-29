import {
  formatPrice
} from "../../utils/formatPrice";

import {
  itemKey
} from "../../utils/cart";

import CartThumbnail from "../cart/CartThumbnail";

export default function CheckoutSummary({ cart }) {
  const mrp = cart.items.reduce(
    (sum, item) => sum + (
      item.available
        ? item.mrp * item.quantity
        : 0
    ),
    0
  );

  return (
    <aside className="checkout-panel checkout-summary">
      <h2>Order summary</h2>

      {cart.items.map(item => (
        <article
          key={itemKey(item)}
          className="checkout-product"
        >
          <CartThumbnail
            image={item.image}
            name={item.name}
          />

          <div>
            <strong>{item.name}</strong>

            {item.options?.map(option => (
              <small key={option.name}>
                {option.name}: {option.value}
              </small>
            ))}

            <small>Quantity: {item.quantity}</small>

            <strong>
              {item.available
                ? formatPrice(item.lineTotal)
                : "Unavailable"}
            </strong>
          </div>
        </article>
      ))}

      <div className="checkout-totals">
        <div>
          <span>Total MRP</span>
          <span>{formatPrice(mrp)}</span>
        </div>

        <div>
          <span>Product discount</span>
          <span>
            −{formatPrice(Math.max(0, mrp - cart.subtotal))}
          </span>
        </div>

        <div>
          <span>Shipping</span>
          <span>Not calculated yet</span>
        </div>

        <div className="checkout-subtotal">
          <strong>Subtotal</strong>
          <strong>{formatPrice(cart.subtotal)}</strong>
        </div>
      </div>

      <small>Inclusive of applicable product taxes.</small>
    </aside>
  );
}
