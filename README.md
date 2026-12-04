# Redline Parts — Car Parts Marketplace

Full-stack marketplace starter for customers and auto-parts sellers.

## Project structure

- `client/` — React + Vite responsive frontend
- `server/` — Express + TypeScript REST API
- Supabase PostgreSQL — existing project database

## Frontend pages

1. Home
2. Search Results
3. Price Comparison
4. Shop Details and contact
5. Login / Register
6. Seller Dashboard
7. Customer Service information

## Run locally

Requirements: Node.js 20+ and your Supabase PostgreSQL database.

### Backend

```bash
cd server
npm install
cp .env.example .env
```

Set these values in `server/.env`:

- `DATABASE_URL` — Supabase PostgreSQL connection string
- `JWT_SECRET` — random secret with at least 32 characters
- `FRONTEND_URL=http://localhost:5173`
- `PORT=5000`

Then run:

```bash
npm run dev
```

Health check: http://localhost:5000/api/health

### Frontend

In another terminal:

```bash
cd client
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:5173. Set `VITE_API_URL=http://localhost:5000` in `client/.env`.

## API routes

| Method | Route | Description |
|---|---|---|
| GET | `/api/health` | API health |
| POST | `/api/auth/register` | Register customer or seller |
| POST | `/api/auth/login` | Login and receive JWT |
| GET | `/api/auth/me` | Current account |
| GET | `/api/parts?q=` | Search car parts |
| GET | `/api/parts/:id` | Part details |
| GET | `/api/parts/:id/offers` | Compare shop prices |
| GET | `/api/shops/nearby?lat=&lng=&radiusKm=` | Nearby shops |
| GET | `/api/shops/:id` | Shop details |
| GET | `/api/inventory/shop/:shopId` | Public shop inventory |
| GET | `/api/seller/dashboard` | Seller's shop and inventory |
| POST | `/api/inventory` | Seller updates own shop inventory |
| GET | `/api/users/me/profile` | Current user profile |
| PATCH | `/api/users/me/profile` | Update current profile |

Authenticated routes require `Authorization: Bearer <token>`.

## Database prerequisites

Run the supplied original schema and update script in Supabase. The API expects:

- `users` with `id,email,password_hash,role,created_at`
- `customer.user_id` and `seller.user_id` foreign keys to `users.id`
- `shop.phone`
- Existing `shop`, `car_part`, and `shop_inventory` tables

A seller dashboard requires a seller profile linked to a shop. The seller inventory form expects an existing `car_part.id` UUID.

## Deploy to Vercel as multiple services

The repository includes a root `vercel.json` that deploys both applications in one Vercel project and one domain:

- **`client` service:** Vite frontend, public at `/` and all non-API paths. A service-scoped fallback serves `index.html` for React Router routes.
- **`server` service:** Express API, public at `/api/*`, with `server/src/app.ts` as its serverless entrypoint. Database pool creation is deferred until a database route is called, so `/api/health` can respond even if the database environment variable is missing.
- **Bindings:** none are required. The browser calls the API through same-origin `/api/*` URLs, and the API connects directly to Supabase.

In Vercel Project Settings, set the **Framework Preset** to **Services**. Keep the project connected to the repository root (the directory containing `vercel.json`); do not set the project root to `client` or `server`.

Add these environment variables in the Vercel project settings for the server service/runtime:

- `DATABASE_URL` — Supabase PostgreSQL connection string
- `JWT_SECRET` — random secret with at least 32 characters
- `FRONTEND_URL` — optional; only needed if you intentionally allow cross-origin browser requests

The frontend uses relative `/api/*` URLs in production, so it does not need `VITE_API_URL`. Remove any old `VITE_API_URL` value from Vercel project environment variables so it cannot override the same-origin routing. For local development, `client/.env.example` points to `http://localhost:5000`.

For local development, run the Express API with `cd server && npm install && npm run dev`, and the frontend with `cd client && npm install && npm run dev`. The Vercel Services local workflow can also be run with `vercel dev` from the repository root.

Keep all `.env` files out of GitHub. Never expose database credentials or JWT secrets in frontend variables.

## Security and scope notes

- New passwords are stored as salted scrypt hashes using Node.js built-in crypto, never plain text. Existing Argon2 hashes remain supported through lazy legacy verification.
- Public registration only allows customer and seller roles; customer-service accounts must be provisioned by an administrator.
- JWT access tokens expire after 15 minutes. This starter stores the token in sessionStorage for simplicity; for production, use secure HttpOnly cookies and a refresh-token/session design.
- SQL calls are parameterized and inputs are validated with Zod.
- Nearby-shop distance uses a Haversine SQL calculation.
- Customer Service is currently an informational page. A ticket submission API requires a support-ticket table, which is not in the supplied schema.
- The API has not been tested against your live Supabase instance because database credentials are not included in this repository.
