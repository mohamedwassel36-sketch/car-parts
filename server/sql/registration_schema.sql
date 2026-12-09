-- Run this script once in Supabase SQL Editor before registering users.
-- It is safe to run again if the tables/columns/indexes already exist.

CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar(255) NOT NULL,
  password_hash text NOT NULL,
  role varchar(32) NOT NULL
    CHECK (role IN ('customer', 'seller', 'customer_service')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_unique
  ON public.users (lower(email));

ALTER TABLE public.customer
  ADD COLUMN IF NOT EXISTS user_id uuid;

ALTER TABLE public.seller
  ADD COLUMN IF NOT EXISTS user_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'customer_user_id_fkey'
      AND conrelid = 'public.customer'::regclass
  ) THEN
    ALTER TABLE public.customer
      ADD CONSTRAINT customer_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'seller_user_id_fkey'
      AND conrelid = 'public.seller'::regclass
  ) THEN
    ALTER TABLE public.seller
      ADD CONSTRAINT seller_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS customer_user_id_unique
  ON public.customer (user_id)
  WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS seller_user_id_unique
  ON public.seller (user_id)
  WHERE user_id IS NOT NULL;

ALTER TABLE public.shop
  ADD COLUMN IF NOT EXISTS phone varchar(20);
