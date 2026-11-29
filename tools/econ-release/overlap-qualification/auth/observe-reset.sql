-- Prototype additive RPC: requires the separate forward reset receipt schema.
-- Read-only; does not repair untracked histories or confer Staff access.
create function public.observe_staff_reset_commit_v1(p_id uuid,p_user uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,staff_bff_recovery as $$
  select jsonb_build_object('staff_user_id',s.id,'staff_role',s.role,
    'permission_version',s.permission_version,'security_version',s.security_version,'staff_status',s.status)
  from staff_bff_recovery.resets r
  join public.staff_users s on s.id=r.staff_id and s.supabase_auth_user_id=r.user_id
  where r.id=p_id and r.user_id=p_user and r.phase='committed'
    and r.after_state is not null and s.role='game_admin' and s.status='active'
    and staff_bff_recovery.state(s)=r.after_state
$$;
revoke all on function public.observe_staff_reset_commit_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.observe_staff_reset_commit_v1(uuid,uuid) to service_role;
