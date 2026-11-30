import {
  useEffect,
  useRef,
  useState
} from "react";

import {
  Smartphone,
  ShieldCheck
} from "lucide-react";

import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut
} from "firebase/auth";

import { getPhoneAuth } from "../../config/firebasePhone";

import customerApiClient from "../../api/customerApiClient";

const enabled =
  import.meta.env.VITE_PHONE_VERIFICATION_ENABLED === "true";

function errorMessage(error) {
  const messages = {
    "auth/invalid-phone-number": "Invalid mobile number.",
    "auth/invalid-verification-code": "Incorrect OTP.",
    "auth/code-expired": "OTP expired. Please request a new OTP.",
    "auth/too-many-requests": "Too many attempts. Please try again later.",
    "auth/quota-exceeded": "SMS quota exceeded. Please try again later.",
    "auth/billing-not-enabled": "SMS verification is currently unavailable.",
    "auth/operation-not-allowed": "Phone verification is unavailable.",
    "auth/captcha-check-failed": "Security check failed. Please try again."
  };

  return messages[error.code] ||
    error.response?.data?.message ||
    "Unable to complete verification. Please try again.";
}

export default function MobileVerification() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const captchaContainer = useRef(null);
  const verifier = useRef(null);
  const confirmation = useRef(null);
  const firebaseAuth = useRef(null);
  const requestLock = useRef(false);

  function clearCaptcha() {
    if (verifier.current) {
      try {
        verifier.current.clear();
      } catch {
        // Widget may already have been removed.
      }
      verifier.current = null;
    }
  }

  useEffect(() => {
    let active = true;

    customerApiClient.get("/customer/profile/phone/status")
      .then(response => {
        if (active) {
          setStatus(response.data.data.phone);
        }
      })
      .catch(() => {
        if (active) {
          setError("Unable to load mobile verification status.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      clearCaptcha();
      confirmation.current = null;

      if (firebaseAuth.current) {
        signOut(firebaseAuth.current).catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;

    const timer = setTimeout(() => {
      setCooldown(value => Math.max(0, value - 1));
    }, 1000);

    return () => clearTimeout(timer);
  }, [cooldown]);

  async function sendOtp() {
    if (
      !enabled ||
      requestLock.current ||
      cooldown > 0 ||
      !status?.phoneNumber ||
      status.phoneVerified
    ) return;

    if (!/^\+[1-9]\d{7,14}$/.test(status.phoneNumber)) {
      setError("Please save your mobile number with country code.");
      return;
    }

    requestLock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    setSent(false);
    setOtp("");
    confirmation.current = null;

    try {
      clearCaptcha();

      const auth = await getPhoneAuth();
      firebaseAuth.current = auth;

      await signOut(auth);

      verifier.current = new RecaptchaVerifier(
        auth,
        captchaContainer.current,
        { size: "invisible" }
      );

      confirmation.current = await signInWithPhoneNumber(
        auth,
        status.phoneNumber,
        verifier.current
      );

      setSent(true);
      setCooldown(60);
      setNotice("OTP sent successfully.");

    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      clearCaptcha();
      requestLock.current = false;
      setBusy(false);
    }
  }

  async function verifyOtp(event) {
    event.preventDefault();

    if (
      !enabled ||
      requestLock.current ||
      !confirmation.current ||
      !/^\d{6}$/.test(otp)
    ) return;

    requestLock.current = true;
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const result = await confirmation.current.confirm(otp);
      const idToken = await result.user.getIdToken(true);

      const response = await customerApiClient.post(
        "/customer/profile/phone/verify",
        { idToken }
      );

      setStatus(response.data.data.phone);
      setNotice("Mobile number verified successfully.");
      setSent(false);
      setOtp("");
      confirmation.current = null;

    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      if (firebaseAuth.current?.currentUser) {
        await signOut(firebaseAuth.current).catch(() => {});
        confirmation.current = null;
        setSent(false);
      }

      requestLock.current = false;
      setBusy(false);
    }
  }

  return (
    <article className="customer-account-card">
      <Smartphone size={26} aria-hidden="true" />
      <h2>Mobile verification</h2>

      {loading && <p>Checking verification status...</p>}

      {!loading && status && (
        <>
          <p>
            <strong>
              {status.phoneNumber || "No mobile number provided"}
            </strong>
          </p>

          {status.phoneVerified ? (
            <p className="customer-notice"
              style={{ color: "#15803d" }}>
              <ShieldCheck size={18} aria-hidden="true" />
              {" "}Verified mobile number
            </p>
          ) : (
            <>
              <p style={{ color: "#b45309" }}>
                Mobile number not verified
              </p>

              {!status.phoneNumber && (
                <p>Add your mobile number using Edit profile.</p>
              )}

              {!enabled && (
                <p>Mobile verification is currently unavailable.</p>
              )}

              {enabled && status.phoneNumber && (
                <>
                  {sent && (
                    <form onSubmit={verifyOtp}>
                      <label htmlFor="mobile-verification-otp">
                        Enter 6-digit OTP
                      </label>

                      <input
                        id="mobile-verification-otp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={otp}
                        disabled={busy}
                        onChange={event => setOtp(
                          event.target.value.replace(/\D/g, "")
                        )}
                        style={{
                          width: "100%",
                          padding: "12px",
                          margin: "10px 0",
                          border: "1px solid #d1d5db",
                          borderRadius: "6px",
                          letterSpacing: "6px",
                          fontSize: "20px"
                        }}
                      />

                      <button
                        className="button"
                        type="submit"
                        disabled={busy || otp.length !== 6}
                      >
                        {busy ? "Please wait..." : "Verify OTP"}
                      </button>
                    </form>
                  )}

                  <button
                    type="button"
                    className="customer-outline-button"
                    disabled={busy || cooldown > 0}
                    onClick={sendOtp}
                    style={{ marginTop: "12px" }}
                  >
                    {busy ? "Please wait..." :
                      cooldown > 0 ? `Resend OTP in ${cooldown}s` :
                      sent ? "Resend OTP" : "Send OTP"}
                  </button>
                </>
              )}
            </>
          )}
        </>
      )}

      {error && (
        <p className="customer-error" role="alert">{error}</p>
      )}

      {notice && (
        <p className="customer-notice" role="status">{notice}</p>
      )}

      <div ref={captchaContainer} />
    </article>
  );
}
