DO $guard$
BEGIN
  IF (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname LIKE 'system_recovery_%') <> 15
    OR EXISTS (SELECT FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'system_recovery_%'
      AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE')
        OR EXISTS (SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE')))
    OR EXISTS (SELECT FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('system_recovery_begin_v1','system_recovery_operator_state_v1','system_recovery_advance_v1',
        'system_recovery_restart_v1','system_recovery_delivery_v1','system_recovery_notice_v1')
      AND has_function_privilege('service_role',p.oid,'EXECUTE'))
    OR has_function_privilege('service_role','public.system_recovery_operator_v2(jsonb,text,text,jsonb)','EXECUTE') IS DISTINCT FROM true
    OR (SELECT count(*) FROM pg_class WHERE relnamespace = 'recovery_private'::regnamespace AND relkind = 'r' AND relrowsecurity) <> 6
    OR EXISTS (SELECT FROM pg_class c CROSS JOIN (VALUES ('anon'),('authenticated'),('service_role')) AS r(role_name)
      WHERE c.relnamespace = 'recovery_private'::regnamespace AND c.relkind = 'r'
        AND has_table_privilege(r.role_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
    OR EXISTS (SELECT FROM recovery_private.target)
    OR EXISTS (SELECT FROM recovery_private.attempts)
    OR EXISTS (SELECT FROM recovery_private.operations)
    OR EXISTS (SELECT FROM recovery_private.outbox)
    OR EXISTS (SELECT FROM recovery_private.audit)
    OR EXISTS (SELECT FROM recovery_private.delivery)
  THEN RAISE EXCEPTION 'Recovery would not remain empty, unbound and restricted'; END IF;
END
$guard$;
