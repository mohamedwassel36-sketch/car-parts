# Car Parts API

Express + TypeScript API for the Car Parts marketplace.

## Setup

1. Copy `.env.example` to `.env`.
2. Set `DATABASE_URL` to your Supabase PostgreSQL connection string.
3. Set `JWT_SECRET` to a random secret of at least 32 characters.
4. Set `FRONTEND_URL` to your frontend origin.
5. Install dependencies and start the API:

```bash
npm install
npm run dev
```

## Routes

- `GET /api/health`
- `POST /api/auth/register` (customer or seller)
- `POST /api/auth/login`
- `GET /api/auth/me` (Bearer token required)

Registration inserts the user and the matching customer/seller profile in one database transaction. Passwords are stored as Argon2id hashes. Responses never contain the password hash.

## Database

Run the project's SQL update script in Supabase first. It must create the `users` table and nullable `user_id` columns with foreign keys on `customer` and `seller`.

## Security

- Never commit `.env` or expose `DATABASE_URL` / `JWT_SECRET` to the browser.
- Public registration cannot create customer-service accounts.
- Access tokens expire after 15 minutes.
- Use the Supabase connection string intended for a long-running backend and keep TLS certificate verification enabled.
- For production, consider secure HttpOnly cookies and a refresh-token/session design.
