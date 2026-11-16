ALTER TABLE public.user_quota
  ADD COLUMN quota_month date NOT NULL DEFAULT (date_trunc('month', CURRENT_DATE)::date);

CREATE OR REPLACE FUNCTION public.consume_quota()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.user_quota;
  current_month date := date_trunc('month', CURRENT_DATE)::date;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  INSERT INTO public.user_quota(user_id) VALUES (auth.uid()) ON CONFLICT DO NOTHING;
  UPDATE public.user_quota
    SET used = CASE WHEN quota_month = current_month THEN used + 1 ELSE 1 END,
        quota_month = current_month,
        updated_at = now()
    WHERE user_id = auth.uid()
      AND (quota_month < current_month OR used < max_quota)
    RETURNING * INTO r;
  IF NOT FOUND THEN RETURN -1; END IF;
  RETURN r.max_quota - r.used;
END $$;

CREATE OR REPLACE FUNCTION public.refund_quota()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.user_quota
    SET used = greatest(used - 1, 0), updated_at = now()
    WHERE user_id = auth.uid()
      AND quota_month = date_trunc('month', CURRENT_DATE)::date;
$$;

CREATE OR REPLACE FUNCTION public.get_quota()
RETURNS TABLE(used integer, max_quota integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE current_month date := date_trunc('month', CURRENT_DATE)::date;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  INSERT INTO public.user_quota(user_id) VALUES (auth.uid()) ON CONFLICT DO NOTHING;
  UPDATE public.user_quota
    SET used = 0, quota_month = current_month, updated_at = now()
    WHERE user_id = auth.uid() AND quota_month < current_month;
  RETURN QUERY
    SELECT q.used, q.max_quota FROM public.user_quota q WHERE q.user_id = auth.uid();
END $$;

REVOKE ALL ON FUNCTION public.consume_quota() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.refund_quota() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_quota() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_quota() TO authenticated;
GRANT EXECUTE ON FUNCTION public.refund_quota() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_quota() TO authenticated;