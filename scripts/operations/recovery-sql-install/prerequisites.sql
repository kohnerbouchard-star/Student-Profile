DO $guard$
BEGIN
  IF current_user <> 'postgres'
    OR to_regnamespace('recovery_private') IS NOT NULL
    OR to_regclass('auth.users') IS NULL
    OR to_regclass('auth.sessions') IS NULL
    OR to_regclass('auth.mfa_factors') IS NULL
    OR to_regclass('public.staff_users') IS NULL
    OR to_regprocedure('public.complete_staff_password_reset_security_v2(uuid)') IS NULL
    OR EXISTS (SELECT FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname LIKE 'system_recovery_%')
    OR EXISTS (SELECT FROM supabase_migrations.schema_migrations WHERE version IN ('20261005212732','20261007221252'))
  THEN RAISE EXCEPTION 'Unexpected production recovery baseline'; END IF;
END
$guard$;
