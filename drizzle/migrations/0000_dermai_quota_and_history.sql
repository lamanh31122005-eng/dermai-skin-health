CREATE TABLE public.user_quota (
  user_id uuid PRIMARY KEY,
  used integer NOT NULL DEFAULT 0,
  max_quota integer NOT NULL DEFAULT 15,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.user_quota TO authenticated;
GRANT ALL ON public.user_quota TO service_role;
ALTER TABLE public.user_quota ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own quota read" ON public.user_quota FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE TABLE public.analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'image',
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.analyses TO authenticated;
GRANT ALL ON public.analyses TO service_role;
ALTER TABLE public.analyses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own analyses read" ON public.analyses FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Atomically consume one credit for the caller; returns remaining or -1 if exhausted
CREATE OR REPLACE FUNCTION public.consume_quota()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.user_quota;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  INSERT INTO public.user_quota(user_id) VALUES (auth.uid()) ON CONFLICT DO NOTHING;
  UPDATE public.user_quota SET used = used + 1, updated_at = now()
    WHERE user_id = auth.uid() AND used < max_quota RETURNING * INTO r;
  IF NOT FOUND THEN RETURN -1; END IF;
  RETURN r.max_quota - r.used;
END $$;

CREATE OR REPLACE FUNCTION public.refund_quota()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.user_quota SET used = greatest(used - 1, 0) WHERE user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.get_quota()
RETURNS TABLE(used integer, max_quota integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.user_quota(user_id) VALUES (auth.uid()) ON CONFLICT DO NOTHING;
  RETURN QUERY SELECT q.used, q.max_quota FROM public.user_quota q WHERE q.user_id = auth.uid();
END $$;

REVOKE ALL ON FUNCTION public.consume_quota() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.refund_quota() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_quota() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_quota() TO authenticated;
GRANT EXECUTE ON FUNCTION public.refund_quota() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_quota() TO authenticated;