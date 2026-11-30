import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";

import client from "../../api/customerApiClient";

import useCustomerAuth from "../../hooks/useCustomerAuth";

const ENDPOINT = "/customer/profile/consent";

function unwrap(response) {
  const consent = response.data?.data?.consent;

  if (
    response.data?.success !== true ||
    typeof consent?.crmConsent !== "boolean" ||
    typeof consent?.marketingConsent !== "boolean"
  ) {
    throw new Error("Invalid preferences response");
  }

  return consent;
}

export default function CommunicationPreferences() {
  const auth = useCustomerAuth();

  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");
    setForm(null);

    client.get(ENDPOINT)
      .then(response => {
        if (!active) return;

        const consent = unwrap(response);

        setForm(consent);
        setSaved(consent);
      })
      .catch(() => {
        if (active) {
          setError("Unable to load communication preferences.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };

  }, [auth.customer?.id, reload]);

  function changeCrm(value) {
    setForm(previous => ({
      ...previous,
      crmConsent: value,
      marketingConsent: value
        ? previous.marketingConsent
        : false
    }));

    setNotice("");
    setError("");
  }

  async function submit(event) {
    event.preventDefault();

    if (busy || !form) return;

    setBusy(true);
    setNotice("");
    setError("");

    try {
      const consent = unwrap(
        await client.patch(ENDPOINT, {
          crmConsent: form.crmConsent,
          marketingConsent:
            form.crmConsent && form.marketingConsent
        })
      );

      setForm(consent);
      setSaved(consent);

      setNotice("Your store preferences have been saved.");

    } catch (failure) {
      setError(
        failure.response?.data?.message ||
        "Unable to save preferences. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  const dirty = Boolean(
    form && saved &&
    (
      form.crmConsent !== saved.crmConsent ||
      form.marketingConsent !== saved.marketingConsent
    )
  );

  return (
    <article className="customer-account-card">
      <MessageCircle size={26} aria-hidden="true" />

      <h2>Communication preferences</h2>

      <p>
        Manage how your information may be used
        for customer support and promotional communication.
      </p>

      {error && (
        <p className="customer-error" role="alert">
          {error}
        </p>
      )}

      {notice && (
        <p className="customer-notice" role="status">
          {notice}
        </p>
      )}

      {loading ? (
        <p role="status">Loading preferences...</p>
      ) : !form ? (
        <button
          type="button"
          className="customer-outline-button"
          onClick={() => setReload(value => value + 1)}
        >
          Retry
        </button>
      ) : (
        <form onSubmit={submit}>
          <fieldset
            disabled={busy || auth.busy}
            style={{
              border: 0,
              padding: 0,
              margin: "16px 0",
              display: "grid",
              gap: "16px"
            }}
          >
            <legend className="customer-help">
              Optional permissions
            </legend>

            <label style={{
              display: "flex",
              gap: "10px",
              alignItems: "flex-start"
            }}>
              <input
                type="checkbox"
                checked={form.crmConsent}
                onChange={event =>
                  changeCrm(event.target.checked)
                }
              />

              <span>
                <strong>Customer support & CRM</strong>
                <br />
                Allow sharing of eligible contact and
                purchase information with BotClap.
              </span>
            </label>

            <label style={{
              display: "flex",
              gap: "10px",
              alignItems: "flex-start"
            }}>
              <input
                type="checkbox"
                checked={form.marketingConsent}
                disabled={!form.crmConsent}
                onChange={event => {
                  setForm(previous => ({
                    ...previous,
                    marketingConsent: event.target.checked
                  }));

                  setNotice("");
                  setError("");
                }}
              />

              <span>
                <strong>WhatsApp marketing</strong>
                <br />
                Allow promotional offers and product updates.
              </span>
            </label>
          </fieldset>

          <p className="customer-help">
            These permissions are optional and do not
            affect your ability to shop or view orders.
          </p>

          <button
            type="submit"
            className="customer-outline-button"
            disabled={busy || auth.busy || !dirty}
          >
            {busy ? "Saving..." : "Save preferences"}
          </button>
        </form>
      )}
    </article>
  );
}
