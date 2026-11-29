-- GitHub Actions heartbeat: INSERT + DELETE via PostgREST RPC (anon key only).
-- Table has RLS enabled with no anon policies; writes run inside SECURITY DEFINER function.

CREATE TABLE IF NOT EXISTS public.infrastructure_heartbeat (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    pinged_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT infrastructure_heartbeat_pkey PRIMARY KEY (id)
);

ALTER TABLE public.infrastructure_heartbeat ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.infrastructure_heartbeat_touch()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    row_id uuid;
BEGIN
    INSERT INTO public.infrastructure_heartbeat DEFAULT VALUES
    RETURNING id INTO row_id;

    DELETE FROM public.infrastructure_heartbeat WHERE id = row_id;

    DELETE FROM public.infrastructure_heartbeat
    WHERE pinged_at < CURRENT_TIMESTAMP - INTERVAL '7 days';
END;
$$;

REVOKE ALL ON TABLE public.infrastructure_heartbeat FROM PUBLIC;
REVOKE ALL ON FUNCTION public.infrastructure_heartbeat_touch() FROM PUBLIC;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE public.infrastructure_heartbeat FROM anon;
        GRANT EXECUTE ON FUNCTION public.infrastructure_heartbeat_touch() TO anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE public.infrastructure_heartbeat FROM authenticated;
        GRANT EXECUTE ON FUNCTION public.infrastructure_heartbeat_touch() TO authenticated;
    END IF;
END
$$;