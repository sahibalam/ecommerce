# Frontend Hosting and Future Migration

## Project Objective

This project is currently intended for client demonstrations.

Prefer free frontend hosting wherever practical.
Avoid unnecessary recurring hosting charges.

The current AWS frontend hosting setup is not permanent.
Both frontend applications must remain hosting-provider independent.

## Current Architecture

Storefront:
- React + Vite
- Domain: https://myecommerce.de5.net
- Hosting: Amazon S3 + CloudFront
- S3 bucket: beauty-ecommerce-storefront-631292869783

Admin Panel:
- React + Vite
- Domain: https://admin.myecommerce.de5.net
- Hosting: Amazon S3 + CloudFront
- S3 bucket: beauty-ecommerce-admin-631292869783

Backend:
- AWS Lambda
- API Gateway
- Serverless Framework
- ZIP-based deployment
- Region: ap-south-1
- API: https://api.myecommerce.de5.net/api/v1

Database:
- Existing MongoDB Atlas database
- Database name: beauty_ecommerce_dev

Product Images:
- Existing Amazon S3 assets
- Independent of frontend hosting

Source Code:
- GitHub repository

## Future Free Hosting Options

Evaluate the following providers before migration:

1. Cloudflare Pages (preferred candidate)
2. Netlify
3. Vercel
4. Other suitable free static hosting providers

Check current pricing, commercial-use policies,
custom domain support and bandwidth limits.

GitHub Pages should not be used for transactional
e-commerce hosting due to its usage restrictions.

## Frontend Build Configuration

Both frontend applications use:

VITE_API_BASE_URL=https://api.myecommerce.de5.net/api/v1

Storefront:
- Root directory: storefront
- Install command: npm ci
- Build command: npm run build
- Output directory: dist
- VITE_SITE_URL=https://myecommerce.de5.net

Admin Panel:
- Root directory: admin-panel
- Install command: npm ci
- Build command: npm run build
- Output directory: dist
- VITE_SITE_URL=https://admin.myecommerce.de5.net

## Migration Requirements

- Preserve existing frontend custom domains.
- Preserve the backend API URL.
- Enable HTTPS.
- Support React SPA routing and page refresh.
- Preserve customer and admin authentication.
- Preserve secure HTTP-only cookies.
- Verify CORS configuration.
- Do not expose backend environment secrets.
- Do not modify existing MongoDB data.
- Do not migrate existing product images.
- Keep live payments disabled during demonstration.

## Migration Procedure

1. Select a suitable free hosting provider.
2. Connect the existing GitHub repository.
3. Configure separate storefront and admin projects.
4. Configure production environment variables.
5. Generate and deploy both frontend builds.
6. Configure SPA routing fallback.
7. Verify the new deployments.
8. Configure custom domains and SSL.
9. Update only frontend DNS records.
10. Verify customer and admin authentication.
11. Verify product images, cart and order pages.
12. Verify direct URL navigation and page refresh.
13. Disable old CloudFront distributions after verification.
14. Remove unused frontend hosting resources after
    successful migration and rollback review.

## Resources That Must Not Be Removed

- AWS Lambda backend
- API Gateway
- Backend custom domain
- Backend SSL certificate
- MongoDB Atlas database
- Existing product image S3 bucket
- Lambda deployment bucket
- Required IAM roles

## Cost Management

Prefer free frontend hosting with custom domain support.

Current CloudFront Free plan does not necessarily mean
all associated AWS resources are free.

Review S3 storage, requests, data transfer and other
AWS charges periodically.

Do not purchase a paid frontend hosting plan without
explicit project owner approval.

## Important

Frontend hosting migration should not require backend
redeployment when the existing domains and API URL
remain unchanged.

Do not introduce hosting-provider-specific dependencies
unless absolutely necessary.
