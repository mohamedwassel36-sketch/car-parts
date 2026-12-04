# Car Parts App

Backend starter for the Car Parts marketplace.

## Stack

- Node.js, Express, TypeScript
- Supabase PostgreSQL through `pg`
- Custom registration and login with Argon2 password hashing
- JWT access tokens with `jose`
- Zod input validation

## Backend setup

1. Open the `server` folder.
2. Install dependencies: `npm install`
3. Copy `.env.example` to `.env`.
4. Set `DATABASE_URL`, `JWT_SECRET`, and `FRONTEND_URL` in `.env`.
5. Start development mode: `npm run dev`

The API listens on port 5000 by default.

## Initial routes

- `GET /api/health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`

Registration currently supports `customer` and `seller`. Customer-service accounts must be provisioned through a trusted administrative process, not public registration.

## Database expectations

This backend expects the existing Supabase tables:

- `users` with `id`, `email`, `password_hash`, `role`, `created_at`
- `customer` with `user_id`, `full_name`, `email`, `phone`
- `seller` with `user_id`, `full_name`, `email`, `phone`

Run the previously prepared SQL update script in Supabase before testing registration.

## Security notes

- Never commit `.env` or real credentials.
- Only Argon2 password hashes are stored.
- Password hashes are never returned by the API.
- JWT access tokens expire after 15 minutes.
- Keep the database connection string and JWT secret on the backend only.
- Configure `FRONTEND_URL` to the exact production frontend origin when deploying.
