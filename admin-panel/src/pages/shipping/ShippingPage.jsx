import {
  useEffect,
  useRef,
  useState
} from "react";

import { Truck } from "lucide-react";

import {
  getShippingSettings,
  updateShippingSettings
} from "../../services/shippingService";

import {
  shippingFormValues,
  shippingPayload,
  rupeesToPaise
} from "../../utils/shippingForm";

import "../../styles/settings.css";
import "../../styles/shipping.css";

function money(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR"
  }).format(paise / 100);
}

export default function ShippingPage() {
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadRequired, setReloadRequired] = useState(false);
  const [preview, setPreview] = useState("499");
  const [revision, setRevision] = useState(0);

  const locked = useRef(false);

  useEffect(() => {
    const controller = new AbortController();

    getShippingSettings(controller.signal)
      .then(settings => {
        if (controller.signal.aborted) return;

        const values = shippingFormValues(settings);

        setForm(values);
        setSaved(values);
        setReloadRequired(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError("Unable to load shipping settings.");
          setReloadRequired(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [revision]);

  function reload() {
    if (locked.current) return;

    setLoading(true);
    setError("");
    setNotice("");
    setRevision(value => value + 1);
  }

  function update(key, value) {
    setForm(current => ({
      ...current,
      [key]: value
    }));

    setError("");
    setNotice("");
  }

  async function save(event) {
    event.preventDefault();

    if (locked.current || reloadRequired) return;

    let payload;

    try {
      payload = shippingPayload(form);
    } catch (error) {
      setError(error.message);
      return;
    }

    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const settings =
        await updateShippingSettings(payload);

      const values = shippingFormValues(settings);

      setForm(values);
      setSaved(values);

      setNotice("Shipping settings saved successfully.");
    } catch (error) {
      const status = error.response?.status;

      if (status === 409) {
        setError("Settings changed. Reload before saving.");
        setReloadRequired(true);
      } else if (status === 400) {
        setError("Please check the shipping settings.");
      } else {
        setError("Save could not be confirmed. Reload before retrying.");
        setReloadRequired(true);
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const dirty =
    JSON.stringify(form) !== JSON.stringify(saved);

  let calculation = null;

  if (form) {
    try {
      const settings = shippingPayload(form);
      const subtotal = rupeesToPaise(
        preview,
        1000000000
      );

      const charge =
        settings.freeShippingEnabled &&
        subtotal >= settings.freeShippingThreshold
          ? 0
          : settings.standardCharge;

      if (settings.enabled && subtotal > 0) {
        calculation = {
          subtotal,
          charge,
          total: subtotal + charge
        };
      }
    } catch {
      // Invalid preview input does not affect saved settings.
    }
  }

  return (
    <div className="settings-page">
      <div className="page-heading">
        <h1>Shipping Settings</h1>
        <p>Manage your store delivery policy.</p>
      </div>

      {error && (
        <p className="settings-error" role="alert">
          {error}
        </p>
      )}

      {notice && (
        <p role="status" className="shipping-success">
          {notice}
        </p>
      )}

      <button
        type="button"
        className="settings-secondary-button"
        disabled={busy || loading}
        onClick={() => {
          if (!dirty || window.confirm("Discard unsaved changes?")) {
            reload();
          }
        }}
      >
        Reload settings
      </button>

      {loading ? (
        <p role="status">Loading shipping settings...</p>
      ) : form && (
        <div className="shipping-layout">
          <section className="admin-card settings-card">
            <div className="settings-section-heading">
              <Truck size={24} />
              <h2>Delivery configuration</h2>
            </div>

            <form onSubmit={save}>
              <fieldset
                className="shipping-fieldset"
                disabled={busy || reloadRequired}
              >
                <label className="shipping-toggle">
                  <input
                    type="checkbox"
                    checked={form.enabled}
                    onChange={event =>
                      update("enabled", event.target.checked)
                    }
                  />
                  Accept delivery orders
                </label>

                <div className="shipping-field">
                  <label htmlFor="standardCharge">
                    Standard shipping charge (₹)
                  </label>

                  <input
                    id="standardCharge"
                    inputMode="decimal"
                    value={form.standardCharge}
                    required
                    onChange={event =>
                      update("standardCharge", event.target.value)
                    }
                  />
                </div>

                <label className="shipping-toggle">
                  <input
                    type="checkbox"
                    checked={form.freeShippingEnabled}
                    onChange={event =>
                      update(
                        "freeShippingEnabled",
                        event.target.checked
                      )
                    }
                  />
                  Enable free shipping
                </label>

                <div className="shipping-field">
                  <label htmlFor="freeShippingThreshold">
                    Free shipping threshold (₹)
                  </label>

                  <input
                    id="freeShippingThreshold"
                    inputMode="decimal"
                    value={form.freeShippingThreshold}
                    disabled={!form.freeShippingEnabled}
                    required
                    onChange={event =>
                      update(
                        "freeShippingThreshold",
                        event.target.value
                      )
                    }
                  />
                </div>

                <div className="settings-field">
                  <span className="settings-label">
                    Delivery country
                  </span>
                  <div className="settings-readonly">
                    India
                  </div>
                </div>

                <button
                  className="settings-primary-button"
                  type="submit"
                  disabled={!dirty || busy || reloadRequired}
                >
                  {busy ? "Saving..." : "Save shipping settings"}
                </button>
              </fieldset>
            </form>
          </section>

          <section className="admin-card settings-card">
            <h2>Calculation preview</h2>

            <div className="shipping-field">
              <label htmlFor="previewSubtotal">
                Product subtotal (₹)
              </label>

              <input
                id="previewSubtotal"
                inputMode="decimal"
                value={preview}
                onChange={event =>
                  setPreview(event.target.value)
                }
              />
            </div>

            {calculation ? (
              <div className="shipping-preview">
                <div>
                  <span>Subtotal</span>
                  <strong>{money(calculation.subtotal)}</strong>
                </div>

                <div>
                  <span>Shipping</span>
                  <strong>
                    {calculation.charge === 0
                      ? "FREE"
                      : money(calculation.charge)}
                  </strong>
                </div>

                <div>
                  <strong>Total payable</strong>
                  <strong>{money(calculation.total)}</strong>
                </div>
              </div>
            ) : (
              <p>
                {form.enabled
                  ? "Enter valid amounts to preview."
                  : "Delivery orders are disabled."}
              </p>
            )}

            <p className="settings-help">
              Preview uses the current form values.
              Save settings to apply the policy.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
