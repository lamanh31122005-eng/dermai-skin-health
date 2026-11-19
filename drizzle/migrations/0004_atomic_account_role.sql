CREATE OR REPLACE FUNCTION public.replace_account_role(target_user_id uuid, new_role public.app_role, new_specialty text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
  IF target_user_id = auth.uid() AND new_role <> 'admin' THEN RAISE EXCEPTION 'Cannot remove your own admin role'; END IF;
  PERFORM 1 FROM public.profiles WHERE user_id = target_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account not found'; END IF;
  DELETE FROM public.user_roles WHERE user_id = target_user_id;
  INSERT INTO public.user_roles(user_id, role) VALUES (target_user_id, new_role);
  UPDATE public.profiles SET specialty = CASE WHEN new_role = 'doctor' THEN nullif(new_specialty, '') ELSE NULL END WHERE user_id = target_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.replace_account_role(uuid, public.app_role, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_account_role(uuid, public.app_role, text) TO authenticated;