create role anon; create role authenticated; create role service_role;
create schema staff_bff_recovery;
revoke all on schema staff_bff_recovery from public,anon,authenticated,service_role;
create table public.staff_users(id uuid primary key,supabase_auth_user_id uuid not null,role text,status text,permission_version bigint,security_version bigint);
create table staff_bff_recovery.resets(id uuid primary key,user_id uuid not null,staff_id uuid not null,phase text,after_state jsonb);
create function staff_bff_recovery.state(public.staff_users) returns jsonb language sql stable as 'select to_jsonb($1)';
insert into public.staff_users values ('10000000-0000-4000-8000-000000000000','20000000-0000-4000-8000-000000000000','game_admin','active',17,42);
insert into staff_bff_recovery.resets select '30000000-0000-4000-8000-000000000000',supabase_auth_user_id,id,'committed',to_jsonb(s) from public.staff_users s;
