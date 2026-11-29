import publicClient from "../api/apiClient";
import customerClient from "../api/customerApiClient";
import { cartItems } from "../utils/cart";

function unwrap(response, registered = false) {
  const cart = response.data?.data?.cart;

  if (
    response.data?.success !== true ||
    !cart ||
    !Array.isArray(cart.items) ||
    cart.currency !== "INR" ||
    !Number.isSafeInteger(cart.subtotal) ||
    cart.subtotal < 0 ||
    !Number.isSafeInteger(cart.itemCount) ||
    typeof cart.canCheckout !== "boolean" ||
    (
      registered &&
      (
        !Number.isSafeInteger(cart.revision) ||
        cart.revision < 0
      )
    )
  ) {
    throw new Error("Invalid cart response.");
  }

  cartItems(cart.items);

  return cart;
}

export async function quoteCart(items) {
  return unwrap(await publicClient.post(
    "/cart/quote",
    { items: cartItems(items) }
  ));
}

export async function getCustomerCart() {
  return unwrap(
    await customerClient.get("/customer/cart"),
    true
  );
}

export async function updateCustomerCart(items, revision) {
  return unwrap(
    await customerClient.put("/customer/cart", {
      items: cartItems(items),
      revision
    }),
    true
  );
}

export async function mergeCustomerCart(input) {
  return unwrap(
    await customerClient.post("/customer/cart/merge", {
      customerId: input.customerId,
      mergeId: input.mergeId,
      items: cartItems(input.items)
    }),
    true
  );
}
