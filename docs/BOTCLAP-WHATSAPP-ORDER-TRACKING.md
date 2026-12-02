# BotClap WhatsApp Order Tracking

## Overview

Beauty E-commerce integrates with BotClap to allow
eligible registered customers to retrieve their order
status and recent order history through WhatsApp.

The integration reuses BotClap's existing messaging,
auto-reply and WhatsApp Cloud API infrastructure.

## Supported customer requests

Latest order:

- Track Order
- Order Status
- Where is my order
- Track My Order

Recent orders:

- My Orders
- Order History
- Recent Orders
- My Order History

Keywords are configurable in BotClap Auto Replies.

Order history is limited to the ten newest eligible
orders. The order details API is implemented but is
not exposed as a separate WhatsApp keyword action.

## Customer eligibility

- Active registered customer account.
- Verified customer phone number.
- WhatsApp sender must match the verified phone.
- Order must belong to the authenticated customer.
- Delivery phone must match the verified phone.
- Ambiguous customer identities are rejected.
- Guest orders are excluded.

## Owner authorization

The Beauty E-commerce owner controls tracking through:

Admin Panel > Integrations > WhatsApp Order Tracking

Tracking permission is saved separately from other
BotClap notification preferences.

Authorization is bound to the integration identity,
credential fingerprint and authorization revision.

Disconnecting or replacing the integration credential
revokes existing tracking authorization.

## Tracking API

POST /api/v1/integrations/botclap/tracking/latest

POST /api/v1/integrations/botclap/tracking/orders

POST /api/v1/integrations/botclap/tracking/details

Requests require the configured shared secret and
matching integration, client and WABA identities.

Only approved order information is returned.

## Security safeguards

- Meta webhook signature verification for tracking.
- Shared-secret authentication.
- Tenant identity validation.
- Verified customer phone validation.
- Customer and order ownership checks.
- Owner authorization and credential binding.
- Authorization rechecks before disclosure.
- Persistent webhook replay protection in BotClap.
- Distributed tracking rate limits.
- Strict JSON request validation.
- Maximum request size of 8 KB.
- HTTPS tracking URL host allowlist.
- Generic failure responses.
- Auto-reply keyword conflict protection.

Authorization rechecks reduce revocation races but
do not constitute an atomic cross-platform transaction.

## Configuration

Tracking-specific environment variables include:

- BOTCLAP_TRACKING_ENABLED
- BOTCLAP_TRACKING_AUTHORIZATION_MODE
- BOTCLAP_TRACKING_TEST_MODE
- BOTCLAP_TRACKING_TEST_RECIPIENT
- BOTCLAP_TRACKING_SHARED_SECRET
- BOTCLAP_TRACKING_INTEGRATION_ID
- BOTCLAP_TRACKING_CLIENT_ID
- BOTCLAP_TRACKING_WABA_ID
- BOTCLAP_TRACKING_ALLOWED_HOSTS

BotClap additionally requires its tracking API
endpoint, allowed API host and phone number identity.

Owner-based authorization uses owner_v1.

Actual credentials and deployment-specific values
must never be committed to the repository.

Tracking test mode is independent of automatic
order notification test mode.

## Database infrastructure

Beauty E-commerce:

- botclap_tracking_rate_limits
- TTL index on expiresAt

BotClap:

- ecommerce_tracking_replays
- TTL index on expiresAt
- Unique WABA ID index for auto-reply configurations

Database infrastructure must be validated before
activating tracking in another environment.

## Production deployment

Beauty E-commerce backend:

- AWS Lambda
- Node.js 22 runtime
- API Gateway

Beauty E-commerce admin and storefront:

- Vite production builds
- S3 and CloudFront hosting

BotClap:

- AWS EC2
- PM2-managed Node.js application

Frontend hosting remains portable for a future
migration to a free hosting provider.

## Operational controls

Tracking can be disabled through owner permission
or the tracking-specific environment feature flag.

Restricted testing can be restored using the
tracking-specific test mode on both platforms.

Automatic order notifications, CRM consent and
marketing permissions remain separate.

WhatsApp usage charges are handled directly through
the business's Meta billing account. No BotClap
wallet deduction or messaging usage invoice is
implemented by this integration.

## Validation checkpoint

December 2, 2026:

- Beauty E-commerce backend: 1452 tests passed.
- Admin panel: 678 tests passed.
- BotClap: 288 tests passed.
- Admin production build passed.
- Storefront production build passed.
- Live WhatsApp tracking and order history verified.
- Owner permission revocation and restoration tested.

## Deferred validation and maintenance

- Live isolation testing with two eligible customers.
- Additional isolated MongoDB customer isolation test.
- Historical push token security review.
- Desktop push notification troubleshooting.
- Live billing callback verification after the
  Meta application secret correction.
- Node.js runtime maintenance for BotClap.

These deferred items must not be represented as
completed production security verification.

## Credential handling

Never store real shared secrets, API keys, access
tokens, Firebase private keys or database credentials
in documentation, Git commits or deployment logs.

Keep production backups outside the repository.
