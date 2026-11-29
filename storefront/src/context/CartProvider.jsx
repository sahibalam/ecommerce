import {
  prepareGuestMerge,
  completeGuestMerge,
  hasPendingGuestMerge
} from "../utils/guestCartMerge";

import {
  useEffect,
  useRef,
  useState
} from "react";

import CartContext from "./CartContext";
import useCustomerAuth from "../hooks/useCustomerAuth";

import {
  addItem,
  cartItems,
  itemKey,
  readGuestCart,
  saveGuestCart,
  cartError
} from "../utils/cart";

import {
  quoteCart,
  getCustomerCart,
  updateCustomerCart,
  mergeCustomerCart
} from "../services/cartService";

const EMPTY = {
  items: [],
  itemCount: 0,
  subtotal: 0,
  canCheckout: false,
  currency: "INR"
};

let queue = Promise.resolve();

function serialize(operation) {
  const result = queue.then(operation);
  queue = result.catch(() => {});
  return result;
}

export default function CartProvider({ children }) {
  const auth = useCustomerAuth();

  const owner = auth.loading || auth.sessionError
    ? "pending"
    : auth.customer?.id || "guest";

  return (
    <CartSession
      key={owner}
      owner={owner}
      authBusy={auth.busy}
    >
      {children}
    </CartSession>
  );
}

function CartSession({ owner, authBusy, children }) {
  const [cart, setCart] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const active = useRef(false);
  const locked = useRef(false);
  const current = useRef(EMPTY);

  function apply(result) {
    current.current = result;

    if (active.current) {
      setCart(result);
    }
  }

  async function load() {
    if (owner === "pending") return EMPTY;

    const guest = readGuestCart(localStorage);

    if (owner === "guest") {
      return quoteCart(guest);
    }

    const pending = prepareGuestMerge(
      localStorage,
      owner
    );

    if (!pending) return getCustomerCart();

    if (!active.current) {
      throw new Error("Cart session changed.");
    }

    const saved = await mergeCustomerCart(pending);

    completeGuestMerge(localStorage, pending);

    return saved;
  }

  useEffect(() => {
    active.current = true;
    let cancelled = false;

    serialize(async () => {
      if (cancelled) return;

      const result = await load();

      if (!cancelled) {
        apply(result);
      }
    }).catch(error => {
      if (!cancelled) {
        setError(cartError(error));
      }
    }).finally(() => {
      if (!cancelled) {
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      active.current = false;
    };
  }, [owner]);

  async function refresh() {
    if (locked.current || owner === "pending") return;

    locked.current = true;
    setLoading(true);
    setError("");

    try {
      apply(await serialize(load));
    } catch (error) {
      if (active.current) setError(cartError(error));
    } finally {
      locked.current = false;

      if (active.current) setLoading(false);
    }
  }

  async function mutate(transform, message, checkKey = null) {
    if (
      locked.current ||
      loading ||
      authBusy ||
      error ||
      owner === "pending"
    ) {
      return false;
    }

    locked.current = true;
    setBusy(true);
    setNotice("");

    try {
      await serialize(async () => {
        if (!active.current) {
          throw new Error("Cart session changed.");
        }

        const before = current.current;
        const next = cartItems(transform(before.items));

        const quote = await quoteCart(next);

        if (checkKey) {
          const line = quote.items.find(
            item => itemKey(item) === checkKey
          );

          if (!line?.available) {
            throw new Error(
              "Requested quantity is currently unavailable."
            );
          }
        }

        if (!active.current) {
          throw new Error("Cart session changed.");
        }

        let result;

        if (owner === "guest") {
          if (hasPendingGuestMerge(localStorage)) {
            throw new Error(
              "Sign in to finish your pending cart merge."
            );
          }

          saveGuestCart(localStorage, next);
          result = quote;
        } else {
          result = await updateCustomerCart(
            next,
            before.revision
          );
        }

        apply(result);
      });

      if (active.current) setNotice(message);

      return active.current;
    } catch (error) {
      if (active.current) {
        if (error.response || error.request) {
          setError(cartError(error));
        } else {
          setNotice(cartError(error));
        }
      }

      return false;
    } finally {
      locked.current = false;

      if (active.current) setBusy(false);
    }
  }

  function add(item) {
    return mutate(
      items => addItem(items, item),
      "Product added to your bag.",
      itemKey(item)
    );
  }

  function update(item, quantity) {
    return mutate(
      items => items.map(entry =>
        itemKey(entry) === itemKey(item)
          ? { ...entry, quantity }
          : entry
      ),
      "Quantity updated.",
      quantity > item.quantity ? itemKey(item) : null
    );
  }

  function remove(item) {
    return mutate(
      items => items.filter(entry =>
        itemKey(entry) !== itemKey(item)
      ),
      "Product removed from your bag."
    );
  }

  return (
    <CartContext.Provider value={{
      cart,
      loading,
      busy,
      error,
      notice,
      disabled:
        loading ||
        busy ||
        authBusy ||
        owner === "pending" ||
        Boolean(error),
      add,
      update,
      remove,
      refresh
    }}>
      {children}
    </CartContext.Provider>
  );
}
