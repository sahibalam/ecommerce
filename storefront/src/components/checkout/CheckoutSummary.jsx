import {
  formatPrice
} from "../../utils/formatPrice";

import {
  itemKey
} from "../../utils/cart";

import CartThumbnail from "../cart/CartThumbnail";

export default function CheckoutSummary({
  cart,
  checkout
}) {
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
          <span>
            {checkout
              ? checkout.shippingCharge === 0
                ? "FREE"
                : formatPrice(checkout.shippingCharge)
              : "Calculated at review"}
          </span>
        </div>

        <div className="checkout-subtotal">
          <strong>Subtotal</strong>
          <strong>{formatPrice(cart.subtotal)}</strong>
        </div>
      </div>

      {checkout && (
        <>
          <div className="checkout-subtotal checkout-payable">
            <strong>Total payable</strong>
            <strong>
              {formatPrice(checkout.totalPayable)}
            </strong>
          </div>

          {checkout.remainingForFreeShipping > 0 &&
            checkout.shippingCharge > 0 && (
              <p className="checkout-notice">
                Add {formatPrice(
                  checkout.remainingForFreeShipping
                )} more for free shipping.
              </p>
            )}

          <p className="checkout-session-note">
            Order review is valid for up to 15 minutes.
            Final pricing will be checked again before payment.
          </p>
        </>
      )}

      <small>Inclusive of applicable product taxes.</small>
    </aside>
  );
}
