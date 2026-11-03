CREATE OR REPLACE FUNCTION public.is_manager_or_admin(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role::text IN ('admin','manager','director')) $$;

CREATE OR REPLACE FUNCTION public.admin_delete_user(_user_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF _user_id = auth.uid() THEN RAISE EXCEPTION 'Không thể tự xóa tài khoản của mình'; END IF;
  UPDATE public.employees SET user_id=NULL WHERE user_id=_user_id;
  DELETE FROM public.user_roles WHERE user_id=_user_id;
  DELETE FROM auth.users WHERE id=_user_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_delete_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(uuid) TO authenticated;