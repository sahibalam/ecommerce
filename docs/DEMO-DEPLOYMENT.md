# Beauty E-commerce Demo Deployment

## Live URLs

- Storefront: https://myecommerce.de5.net
- Admin: https://admin.myecommerce.de5.net
- API: https://api.myecommerce.de5.net/api/v1

## Backend

- AWS Lambda using Serverless Framework
- ZIP-based deployment
- Runtime: Node.js 22
- Region: ap-south-1
- Function: beauty-ecommerce-production-api
- Timeout: 28 seconds
- API Gateway HTTP API
- DEMO_MODE=true
- NODE_ENV=production
- RAZORPAY_ENABLED=false
- No ECR, ECS or EC2 required

## Database and Product Storage

- Existing MongoDB Atlas database
- Database: beauty_ecommerce_dev
- Existing development S3 product images reused
- Demo and local environment share database records
- Existing product image access is read-only for Lambda

## Frontend Hosting

Storefront:
- React and Vite
- S3: beauty-ecommerce-storefront-631292869783
- CloudFront: E12TOXK84SSJDY
- CloudFront domain: d1p4nyda3f8sje.cloudfront.net
- CloudFront Free plan

Admin:
- React and Vite
- S3: beauty-ecommerce-admin-631292869783
- CloudFront: E1G5XNKCG0LQ97
- CloudFront domain: d3tie06qfdq03l.cloudfront.net
- CloudFront Free plan

## Frontend Migration Preference

The project owner prefers free frontend hosting.

Both frontend applications must remain independently
deployable and portable to another hosting provider.

Changing frontend hosting must not require changing
the backend, MongoDB database or product storage.

Production frontend builds must use:

VITE_API_BASE_URL=https://api.myecommerce.de5.net/api/v1

Preserve custom domains, HTTPS, SPA routing, CORS
and secure cookie authentication during migration.

Keep existing frontend hosting active until the
replacement has been successfully validated.

CloudFront Free plan does not guarantee that all
associated AWS services are free.

## Validation Completed

- Storefront and admin HTTPS
- Lambda API and MongoDB connectivity
- Existing S3 product images
- Customer login and My Orders
- Admin login and dashboard
- Product and order management pages
- Internal page refresh without Access Denied

## Security and Limitations

- Demo deployment only, not a real commercial launch
- Live payments disabled
- Do not expose real customer data
- Database mutations affect the shared development database
- Product image upload and deletion require additional permissions
- Never commit environment secrets or deployment artifacts
- Resolved Serverless templates may contain secrets
- Keep ACM validation DNS records for certificate renewal

## CloudFront Canonical Domain Redirect

Configured on 2026-11-30.

Function: beauty-ecommerce-domain-redirect
Runtime: cloudfront-js-2.0
Event: Viewer request
Cache behavior: Default (*)

Redirect mappings:

- d1p4nyda3f8sje.cloudfront.net
  -> https://myecommerce.de5.net

- d3tie06qfdq03l.cloudfront.net
  -> https://admin.myecommerce.de5.net

Both default domains return HTTP 301.
Both custom domains return HTTP 200.
Query parameter preservation verified with source=test.

Backend CORS allowlist remains unchanged.
Do not add default CloudFront domains to the CORS
allowlist or weaken secure cookie authentication.

During future frontend hosting migration, preserve
canonical domain redirects and API origin security.
