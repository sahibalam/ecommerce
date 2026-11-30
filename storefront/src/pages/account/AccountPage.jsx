import MobileVerification from
  "../../components/account/MobileVerification";

import { useState } from "react";

import CommunicationPreferences from
  "../../components/account/CommunicationPreferences";
import { Link } from "react-router-dom";

import {
  UserRound,
  ShieldCheck,
  Package,
  MapPin,
  LogOut
} from "lucide-react";

import useCustomerAuth from "../../hooks/useCustomerAuth";

import CustomerProfileEditor from "../../components/auth/CustomerProfileEditor";

import {
  customerAuthError
} from "../../utils/customerAuthValidation";

export default function AccountPage() {
  const auth = useCustomerAuth();
  const customer = auth.customer;
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [profileNotice, setProfileNotice] = useState("");

  async function logout() {
    setError("");

    try {
      await auth.logout();
    } catch (failure) {
      setError(customerAuthError(failure));
    }
  }

  return (
    <section className="container customer-account-section">
      <div className="customer-account-heading">
        <div className="customer-avatar">
          <UserRound size={32} aria-hidden="true" />
        </div>

        <span className="section-eyebrow">YOUR ACCOUNT</span>
        <h1>Hello, {customer.firstName}</h1>
        <p>Manage your personal beauty account.</p>
      </div>

      {error && (
        <p className="customer-error" role="alert">{error}</p>
      )}

      <div className="customer-account-grid">
        <article className="customer-account-card">
          <UserRound size={26} aria-hidden="true" />
          <h2>My profile</h2>

          {profileNotice && (
            <p className="customer-notice" role="status">
              {profileNotice}
            </p>
          )}

          {editing ? (
            <CustomerProfileEditor
              onCancel={() => setEditing(false)}
              onSaved={() => {
                setEditing(false);
                setProfileNotice("Profile updated successfully.");
              }}
            />
          ) : (
            <>
          <dl className="customer-profile-details">
            <dt>Name</dt>
            <dd>
              {customer.firstName} {customer.lastName}
            </dd>

            <dt>Username</dt>
            <dd>{customer.username}</dd>

            <dt>Email address</dt>
            <dd>{customer.email}</dd>

            <dt>Email verification</dt>
            <dd>
              {customer.emailVerified ? "Verified" : "Not verified"}
            </dd>

            <dt>Phone number</dt>
            <dd>{customer.phoneNumber || "Not provided"}</dd>
          </dl>

          <button
            type="button"
            className="customer-outline-button"
            disabled={auth.busy}
            onClick={() => {
              setProfileNotice("");
              setEditing(true);
            }}
          >
            Edit profile
          </button>
            </>
          )}
        </article>

        <article className="customer-account-card">
          <ShieldCheck size={26} aria-hidden="true" />
          <h2>Account security</h2>
          <p>Manage your password and active sessions.</p>

          <Link className="customer-text-link" to="/account/security">
            Manage security
          </Link>
        </article>

        <article className="customer-account-card">
          <Package size={26} aria-hidden="true" />
          <h2>My orders</h2>
          <p>View your order history and track your deliveries.</p>

          <Link
            className="customer-text-link"
            to="/account/orders"
          >
            View orders
          </Link>
        </article>

        <article className="customer-account-card">
          <MapPin size={26} aria-hidden="true" />
          <h2>Saved addresses</h2>
          <p>Manage your saved delivery addresses.</p>

          <Link
            className="customer-text-link"
            to="/account/addresses"
          >
            Manage addresses
          </Link>
        </article>
      </div>

      <div className="customer-account-grid"
        style={{ marginTop: "20px" }}>
        <MobileVerification
          key={`${customer.id}:${customer.phoneNumber || ""}`}
        />
        <CommunicationPreferences key={customer.id} />
      </div>

      <div className="customer-account-actions">
        <Link className="button" to="/products">
          Continue shopping
        </Link>

        <button
          type="button"
          className="customer-outline-button"
          disabled={auth.busy}
          onClick={logout}
        >
          <LogOut size={18} aria-hidden="true" />
          {auth.busy ? "Signing out..." : "Sign out"}
        </button>
      </div>
    </section>
  );
}
