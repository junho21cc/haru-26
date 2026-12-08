-- Run once as the schema owner in the intended Neon database.
CREATE TABLE IF NOT EXISTS public.haru26_records (
  owner_id text PRIMARY KEY,
  revision integer NOT NULL CHECK (revision > 0),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.haru26_records FROM PUBLIC;
