import axios from "axios";
import env from "../config/env";
import customerClient from "../api/customerApiClient";

const guestClient = axios.create({
  baseURL: env.API_BASE_URL,
  timeout: 30000,
  withCredentials: false,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json"
  }
});

let sdkPromise;

function loadRazorpay() {
  if (window.Razorpay) {
    return Promise.resolve(window.Razorpay);
  }

  if (!sdkPromise) {
    sdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");

      script.src =
        "https://checkout.razorpay.com/v1/checkout.js";

      script.async = true;

      script.onload = () => {
        if (typeof window.Razorpay === "function") {
          resolve(window.Razorpay);
        } else {
          script.remove();
          reject(new Error("Payment SDK unavailable."));
        }
      };

      script.onerror = () => {
        script.remove();
        reject(new Error("Unable to load payment gateway."));
      };

      document.head.appendChild(script);
    }).catch(error => {
      sdkPromise = null;
      throw error;
    });
  }

  return sdkPromise;
}

async function request(customer, path, input, field) {
  const client = customer ? customerClient : guestClient;

  const base = customer
    ? "/customer/checkout/payment"
    : "/guest/checkout/payment";

  const response = await client.post(
    base + path,
    input
  );

  const value = response.data?.data?.[field];

  if (response.data?.success !== true || !value) {
    throw new Error("Invalid payment response.");
  }

  return value;
}

export async function recoverPayment(customer, token) {
  return request(
    customer,
    "/recover",
    { token },
    "payment"
  );
}

export async function startRazorpayPayment({
  customer,
  checkout,
  email,
  address,
  resume = false
}) {
  if (
    import.meta.env.VITE_RAZORPAY_ENABLED !== "true"
  ) {
    throw new Error("Online payment is disabled.");
  }

  const Razorpay = await loadRazorpay();

  const payment = await request(
    customer,
    "",
    { token: checkout.token },
    "payment"
  );

  if (
    payment.mode !== "test" ||
    payment.status !== "created" ||
    !/^rzp_test_[a-zA-Z0-9]+$/.test(payment.keyId) ||
    !/^order_[a-zA-Z0-9]+$/.test(payment.orderId) ||
    !Number.isSafeInteger(payment.amount) ||
    payment.amount < 100 ||
    (!resume && payment.amount !== checkout.totalPayable) ||
    payment.currency !== "INR" ||
    !Number.isFinite(Date.parse(payment.expiresAt)) ||
    Date.parse(payment.expiresAt) <= Date.now()
  ) {
    throw new Error(
      "Payment details changed. Review your checkout."
    );
  }

  return new Promise((resolve, reject) => {
    let verifying = false;

    const instance = new Razorpay({
      key: payment.keyId,
      order_id: payment.orderId,
      amount: payment.amount,
      currency: payment.currency,

      name: import.meta.env.VITE_BRAND_NAME ||
        "Beauty Commerce",

      description: "Online purchase — Test mode",

      prefill: {
        name: address?.recipientName || "",
        email,
        contact: address?.phoneNumber || ""
      },

      theme: {
        color: "#405C48"
      },

      handler: async response => {
        verifying = true;

        try {
          const order = await request(
            customer,
            "/verify",
            {
              token: checkout.token,
              razorpay_order_id:
                response.razorpay_order_id,
              razorpay_payment_id:
                response.razorpay_payment_id,
              razorpay_signature:
                response.razorpay_signature
            },
            "order"
          );

          resolve({ status: "confirmed", order });

        } catch {
          resolve({
            status: "verification_pending"
          });
        }
      },

      modal: {
        confirm_close: true,

        ondismiss: () => {
          if (!verifying) {
            resolve({ status: "dismissed" });
          }
        }
      }
    });

    try {
      instance.open();
    } catch (error) {
      reject(error);
    }
  });
}
