import { useEffect, useRef, useState } from "react";

import {
  Plug, Eye, EyeOff, ShieldCheck,
  RefreshCw, MessageCircle, CheckCircle2
} from "lucide-react";

import {
  getBotclapSettings,
  saveBotclapSettings,
  saveBotclapTrackingPermission,
  testBotclapConnection
} from "../../services/botclapIntegrationService";

import {
  navigationRegistry
} from "../../utils/navigationRegistry";

import "../../styles/settings.css";
import "../../styles/integrations.css";

const notificationFeatures = [
  ["orderConfirmation", "Order Confirmation",
    "Send order confirmation notifications."],
  ["paymentConfirmation", "Payment Confirmation",
    "Notify customers about successful payments."],
  ["shipmentUpdates", "Shipment Updates",
    "Share courier and tracking information."],
  ["deliveryConfirmation", "Delivery Confirmation",
    "Notify customers when orders are delivered."]
];

const notificationDefaults = data =>
  Object.fromEntries(
    notificationFeatures.map(([key]) => [
      key, Boolean(data?.automations?.[key])
    ])
  );

const upcoming = [
  ["Abandoned Cart Recovery", "Recover eligible abandoned shopping carts."],
  ["Review & Feedback", "Request feedback after delivery."],
  ["Repeat Purchase Reminder", "Send product replenishment reminders."]
];

const validKey = value =>
  value.length === 97 &&
  /^bc_live_[a-f0-9]{24}\.[a-f0-9]{64}$/.test(value);

const connectionErrors = {
  INVALID_API_KEY: "Invalid, expired or revoked API key.",
  ACCESS_DENIED: "BotClap access denied. Check your subscription.",
  RATE_LIMITED: "Too many requests. Please try again later.",
  BOTCLAP_UNAVAILABLE: "BotClap is currently unavailable.",
  INVALID_RESPONSE: "BotClap returned an unexpected response."
};

function errorMessage(error) {
  const code = error.response?.data?.code;

  const messages = {
    INTEGRATION_VERSION_CONFLICT:
      "Settings changed. Reload before saving again.",
    ENCRYPTION_UNAVAILABLE:
      "Server credential encryption is not configured.",
    CREDENTIAL_UNAVAILABLE:
      "Unable to access the saved API key.",
    CREDENTIAL_REQUIRED:
      "Enter your BotClap API key.",
    BOTCLAP_CONNECTION_FAILED:
      "Connection verification failed. Check your API key.",
    INTEGRATION_ACCESS_DENIED:
      "Only the store owner can manage integrations."
  };

  return messages[code] ||
    "Unable to complete the request. Please try again.";
}

export default function IntegrationsPage() {
  const [saved, setSaved] = useState(null);
  const [enabled, setEnabled] = useState(false);
  const [chatEnabled, setChatEnabled] = useState(false);
  const [customerSyncEnabled, setCustomerSyncEnabled] =
    useState(false);
  const [notifications, setNotifications] =
    useState(() => notificationDefaults());

  const [trackingEnabled, setTrackingEnabled] =
    useState(false);

  const trackingDirty = Boolean(
    saved &&
    trackingEnabled !==
      Boolean(saved.orderTrackingAuthorization?.enabled)
  );

  const [apiKey, setApiKey] = useState("");
  const [visible, setVisible] = useState(false);
  const [connection, setConnection] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadRequired, setReloadRequired] = useState(false);
  const [reloadVersion, setReloadVersion] = useState(0);

  const locked = useRef(false);

  const dirty = Boolean(saved && (
    enabled !== saved.enabled ||
    chatEnabled !== saved.storefrontChatEnabled ||
    customerSyncEnabled !==
      Boolean(saved.automations?.customerSync) ||
    notificationFeatures.some(([key]) =>
      Boolean(notifications[key]) !==
      Boolean(saved.automations?.[key])
    ) ||
    apiKey.length > 0
  ));

  useEffect(() => {
    return navigationRegistry.register(
      "botclap-integration",
      () => ({
        dirty: dirty || trackingDirty,
        busy: Boolean(busy),
        uncertain: reloadRequired
      })
    );
  }, [dirty, trackingDirty, busy, reloadRequired]);

  useEffect(() => {
    const controller = new AbortController();

    getBotclapSettings(controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;

        setSaved(data);
        setTrackingEnabled(
          Boolean(data.orderTrackingAuthorization?.enabled)
        );
        setNotifications(notificationDefaults(data));
        setEnabled(data.enabled);
        setChatEnabled(data.storefrontChatEnabled);
        setCustomerSyncEnabled(
          Boolean(data.automations?.customerSync)
        );
        setApiKey("");
        setVisible(false);
        setConnection(null);
        setReloadRequired(false);
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setError(errorMessage(err));
          setReloadRequired(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [reloadVersion]);

  function reload() {
    if (locked.current) return;

    if (
      (dirty || trackingDirty) &&
      !window.confirm("Discard unsaved changes?")
    ) {
      return;
    }

    setApiKey("");
    setVisible(false);
    setLoading(true);
    setError("");
    setNotice("");
    setConnection(null);
    setReloadVersion(value => value + 1);
  }

  function changeKey(value) {
    setApiKey(value.trim());

    setTrackingEnabled(
      Boolean(saved?.orderTrackingAuthorization?.enabled)
    );
    setNotifications(notificationDefaults());
    setCustomerSyncEnabled(false);
    setConnection(null);
    setError("");
    setNotice("");
  }

  function checkKey() {
    if (apiKey && !validKey(apiKey)) {
      setError("Enter a valid BotClap Integration API key.");
      return false;
    }

    return true;
  }

  async function testConnection() {
    if (locked.current || reloadRequired || !checkKey()) {
      return;
    }

    if (!apiKey && !saved?.credentialConfigured) {
      setError("Enter your BotClap API key.");
      return;
    }

    locked.current = true;
    setBusy("testing");
    setError("");
    setNotice("");
    setConnection(null);
    setVisible(false);

    try {
      const result = await testBotclapConnection(
        apiKey ? { apiKey } : {}
      );

      setConnection(result);

      if (result.connected) {
        setNotice("Connection verified. Save settings to apply.");
      } else {
        setError(
          connectionErrors[result.code] ||
          "Connection could not be verified."
        );
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      locked.current = false;
      setBusy("");
    }
  }

  async function save(removeCredential = false) {
    if (
      locked.current ||
      reloadRequired ||
      !saved ||
      (!removeCredential && !checkKey())
    ) return;

    if (
      !removeCredential &&
      enabled &&
      !apiKey &&
      !saved.credentialConfigured
    ) {
      setError("Connect BotClap before enabling integration.");
      return;
    }

    if (
      removeCredential &&
      !window.confirm(
        "Remove the saved API key and disable BotClap integration?"
      )
    ) return;

    locked.current = true;
    setBusy("saving");
    setError("");
    setNotice("");
    setVisible(false);

    const payload = {
      revision: saved.revision,
      enabled: removeCredential ? false : enabled,
      storefrontChatEnabled:
        removeCredential ? false : chatEnabled,

      customerSyncEnabled:
        !removeCredential &&
        enabled &&
        !apiKey &&
        customerSyncEnabled
    };

    for (const [key] of notificationFeatures) {
      payload[key + "Enabled"] = Boolean(
        !removeCredential &&
        enabled &&
        !apiKey &&
        notifications[key]
      );
    }

    if (removeCredential) {
      payload.removeCredential = true;
    } else if (apiKey) {
      payload.apiKey = apiKey;
    }

    try {
      const result = await saveBotclapSettings(payload);

      setSaved(result);

      setTrackingEnabled(
        Boolean(result.orderTrackingAuthorization?.enabled)
      );

      setNotifications(notificationDefaults(result));
      setEnabled(result.enabled);
      setChatEnabled(result.storefrontChatEnabled);
      setCustomerSyncEnabled(
        Boolean(result.automations?.customerSync)
      );
      setApiKey("");
      setConnection(null);

      setNotice(
        removeCredential
          ? "Credential removed successfully."
          : "Integration settings saved successfully."
      );

    } catch (err) {
      const status = err.response?.status;

      if (!status || status >= 500 || status === 409) {
        setReloadRequired(true);
        setError(
          errorMessage(err) +
          " Reload settings before retrying."
        );
      } else {
        setError(errorMessage(err));
      }

    } finally {
      locked.current = false;
      setBusy("");
    }
  }

  async function saveTrackingPermission() {
    if (
      locked.current ||
      reloadRequired ||
      !saved ||
      !trackingDirty ||
      dirty
    ) return;

    if (
      trackingEnabled &&
      (
        !saved.enabled ||
        !saved.credentialConfigured ||
        saved.connectionStatus !== "connected"
      )
    ) {
      setError(
        "Connect and verify BotClap before enabling tracking."
      );
      return;
    }

    if (
      trackingEnabled &&
      !window.confirm(
        "Authorize BotClap to retrieve limited order information " +
        "when verified customers request order tracking?"
      )
    ) return;

    locked.current = true;
    setBusy("saving-tracking");
    setError("");
    setNotice("");

    try {
      const result = await saveBotclapTrackingPermission({
        enabled: trackingEnabled,
        settingsRevision: saved.revision,
        revision:
          saved.orderTrackingAuthorization?.revision ?? 0
      });

      setSaved(result);

      setTrackingEnabled(
        result.orderTrackingAuthorization.enabled
      );

      setNotifications(notificationDefaults(result));
      setEnabled(result.enabled);
      setChatEnabled(result.storefrontChatEnabled);

      setCustomerSyncEnabled(
        Boolean(result.automations?.customerSync)
      );

      setNotice(
        result.orderTrackingAuthorization.enabled
          ? "WhatsApp order tracking permission enabled."
          : "WhatsApp order tracking permission disabled."
      );

    } catch (err) {
      const status = err.response?.status;

      if (!status || status >= 500 || status === 409) {
        setReloadRequired(true);

        setError(
          errorMessage(err) +
          " Reload settings before retrying."
        );
      } else {
        setError(errorMessage(err));
      }

    } finally {
      locked.current = false;
      setBusy("");
    }
  }

  const display = connection?.connected
    ? connection
    : apiKey || connection
      ? {}
      : saved || {};

  const disabled = Boolean(busy) || reloadRequired;

  return (
    <div className="settings-page">
      <div className="page-heading">
        <h1>Integrations</h1>
        <p>Connect your store with external business services.</p>
      </div>

      {error && (
        <p className="settings-error" role="alert">{error}</p>
      )}

      {notice && (
        <p className="integration-success" role="status">
          <CheckCircle2 size={18} />
          {notice}
        </p>
      )}

      <div className="integration-toolbar">
        <button
          type="button"
          className="settings-secondary-button"
          disabled={Boolean(busy) || loading}
          onClick={reload}
        >
          <RefreshCw size={16} />
          Reload settings
        </button>
      </div>

      {loading ? (
        <p role="status">Loading integrations...</p>
      ) : saved && (
        <div className="integration-layout">
          <section className="admin-card settings-card">
            <div className="integration-brand">
              <div className="integration-logo">B</div>
              <div>
                <h2>BotClap</h2>
                <p>WhatsApp Marketing & Automation</p>
              </div>
              <span className={
                saved.connectionStatus === "connected"
                  ? "integration-status connected"
                  : "integration-status"
              }>
                {saved.connectionStatus === "connected"
                  ? "Previously verified"
                  : "Not connected"}
              </span>
            </div>

            <form onSubmit={event => {
              event.preventDefault();
              save();
            }}>
              <fieldset
                className="integration-fieldset"
                disabled={disabled}
              >
                <div className="settings-field">
                  <span className="settings-label">BotClap API URL</span>
                  <div className="settings-readonly">
                    {saved.apiBaseUrl}
                  </div>
                </div>

                <div className="settings-field">
                  <label htmlFor="botclap-key">
                    Integration API Key
                  </label>

                  <div className="settings-password-input">
                    <input
                      id="botclap-key"
                      type={visible ? "text" : "password"}
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={97}
                      value={apiKey}
                      placeholder={
                        saved.credentialConfigured
                          ? saved.keyPrefix + "••••••••"
                          : "Enter your BotClap API key"
                      }
                      onChange={event => changeKey(event.target.value)}
                    />

                    <button
                      type="button"
                      aria-label={visible ? "Hide API key" : "Show API key"}
                      aria-pressed={visible}
                      onClick={() => setVisible(value => !value)}
                    >
                      {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>

                  <p className="settings-help">
                    Generate an E-commerce API key from your BotClap
                    dashboard. Your saved key cannot be displayed.
                  </p>
                </div>

                <button
                  type="button"
                  className="settings-secondary-button"
                  disabled={!apiKey && !saved.credentialConfigured}
                  onClick={testConnection}
                >
                  <Plug size={17} />
                  {busy === "testing" ? "Testing..." : "Test Connection"}
                </button>

                <div className="integration-business">
                  <div className="settings-field">
                    <span className="settings-label">Business Name</span>
                    <div className="settings-readonly">
                      {display.businessName || "Not verified"}
                    </div>
                  </div>

                  <div className="settings-field">
                    <span className="settings-label">
                      WhatsApp Business Number
                    </span>
                    <div className="settings-readonly">
                      {display.whatsappNumber
                        ? "+" + display.whatsappNumber
                        : "Not verified"}
                    </div>
                  </div>
                </div>

                {saved.lastTestedAt && (
                  <p className="settings-help">
                    Last saved verification: {
                      new Date(saved.lastTestedAt).toLocaleString()
                    }
                  </p>
                )}

                <label className="integration-toggle">
                  <span>
                    <strong>Enable BotClap Integration</strong>
                    <small>Master control for this integration.</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={event => {
                      setEnabled(event.target.checked);

                      if (!event.target.checked) {
                        setNotifications(notificationDefaults());
                        setCustomerSyncEnabled(false);
                      }
                      setNotice("");
                    }}
                  />
                </label>

                <label className="integration-toggle">
                  <span>
                    <strong>Storefront WhatsApp Chat</strong>
                    <small>Show WhatsApp links on your website.</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={chatEnabled}
                    disabled={!enabled}
                    onChange={event => {
                      setChatEnabled(event.target.checked);
                      setNotice("");
                    }}
                  />
                </label>

                <label className="integration-toggle">
                  <span>
                    <strong>Customer CRM Sync</strong>
                    <small>
                      Allow eligible, consenting customers
                      to synchronize with BotClap.
                    </small>
                  </span>

                  <input
                    type="checkbox"
                    checked={customerSyncEnabled}
                    disabled={
                      !enabled ||
                      Boolean(apiKey) ||
                      !saved.credentialConfigured ||
                      saved.connectionStatus !== "connected"
                    }
                    onChange={event => {
                      setCustomerSyncEnabled(
                        event.target.checked
                      );
                      setNotice("");
                    }}
                  />
                </label>

                <p className="settings-help">
                  Requires contacts:write permission and
                  server-side CRM activation. This setting
                  does not send WhatsApp messages.
                </p>

                <div className="integration-actions">
                  <button
                    type="submit"
                    className="settings-primary-button"
                    disabled={!dirty}
                  >
                    {busy === "saving" ? "Saving..." : "Save Settings"}
                  </button>

                  {saved.credentialConfigured && (
                    <button
                      type="button"
                      className="settings-danger-button"
                      onClick={() => save(true)}
                    >
                      Remove API Key
                    </button>
                  )}
                </div>
              </fieldset>
            </form>

            <div className="integration-security">
              <ShieldCheck size={20} />
              <span>
                Credentials are encrypted on the server.
                No Meta access token is required here.
              </span>
            </div>
          </section>

          <section className="admin-card settings-card">
            <div className="settings-section-heading">
              <MessageCircle size={22} />
              <h2>WhatsApp Automations</h2>
            </div>

            <p className="settings-help">
              Configure your approved templates in BotClap.
              Save Settings to apply notification preferences.
              Actual delivery requires server-side activation.
            </p>

            {notificationFeatures.map(([key, name, description]) => (
              <label className="integration-toggle" key={key}>
                <span>
                  <strong>{name}</strong>
                  <small>{description}</small>
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(notifications[key])}
                  disabled={
                    disabled ||
                    !enabled ||
                    Boolean(apiKey) ||
                    !saved.credentialConfigured ||
                    saved.connectionStatus !== "connected"
                  }
                  onChange={event => {
                    const checked = event.target.checked;
                    setNotifications(previous => ({
                      ...previous,
                      [key]: checked
                    }));
                    setNotice("");
                  }}
                />
              </label>
            ))}

            <button
              type="button"
              className="settings-primary-button"
              disabled={disabled || !dirty}
              onClick={() => save()}
            >
              {busy === "saving" ? "Saving..." : "Save Settings"}
            </button>

            <div className="integration-tracking-section">
              <label className="integration-toggle">
                <span>
                  <strong>WhatsApp Order Tracking</strong>
                  <small>
                    Allow verified customers to retrieve
                    their own order status through WhatsApp.
                  </small>
                </span>

                <input
                  type="checkbox"
                  checked={trackingEnabled}
                  disabled={
                    disabled ||
                    dirty ||
                    (
                      !saved.orderTrackingAuthorization?.enabled &&
                      (
                        !saved.enabled ||
                        !saved.credentialConfigured ||
                        saved.connectionStatus !== "connected"
                      )
                    )
                  }
                  onChange={event => {
                    setTrackingEnabled(event.target.checked);
                    setNotice("");
                  }}
                />
              </label>

              <p className="settings-help">
                Enabling this permission authorizes BotClap
                to retrieve limited order information when
                verified customers request tracking.
                Actual replies require server-side activation.
              </p>

              {dirty && (
                <p className="settings-help">
                  Save existing integration changes before
                  changing the tracking permission.
                </p>
              )}

              <button
                type="button"
                className="settings-primary-button"
                disabled={
                  disabled || dirty || !trackingDirty
                }
                onClick={saveTrackingPermission}
              >
                {busy === "saving-tracking"
                  ? "Saving..."
                  : "Save Tracking Permission"}
              </button>
            </div>

            <p className="settings-help">
              Upcoming automations
            </p>

            {upcoming.map(([name, description]) => (
              <div className="integration-feature" key={name}>
                <div>
                  <strong>{name}</strong>
                  <p>{description}</p>
                </div>
                <span>Coming soon</span>
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
