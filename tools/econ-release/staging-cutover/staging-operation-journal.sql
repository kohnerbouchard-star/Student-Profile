-- Staging cutover journal source. Install only from the protected staging run
-- after verifying the target, source, and native approval. This is not a
-- migration file, writer grant, external drain assertion, or recovery action.
begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
set local statement_timeout = '15s';

do $$ begin
  if current_database() <> 'postgres' or current_user <> 'postgres'
     or session_user <> current_user or pg_is_in_recovery()
  then raise exception 'CUTOVER_JOURNAL_WRONG_OPERATOR'; end if;
end $$;

create schema staging_cutover_journal;
revoke all on schema staging_cutover_journal from public, anon, authenticated, service_role;
create table staging_cutover_journal.attempt (
  request_digest text primary key check(request_digest ~ '^[0-9a-f]{64}$'),
  batch_digest text not null
    check(batch_digest='2cc38d29b36772f41416c9be02dea1b010846b89ad1305d47ffdb0696c6fb602'),
  source_commit text not null check(source_commit='f04d410fe6566e66920316ae0600f808fe4569f2'),
  review_run bigint not null unique check(review_run>0),
  review_job bigint not null unique check(review_job>0),
  expires_at timestamptz not null,
  phase text not null check(phase in ('reserved','applying','committed','aborted')),
  writer_xid xid8,
  check ((phase in ('applying','committed')) = (writer_xid is not null))
);
create unique index cutover_one_active_or_committed on staging_cutover_journal.attempt (batch_digest)
where phase<>'aborted';

create function staging_cutover_journal.require_baseline() returns void
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  lock table supabase_migrations.schema_migrations in share mode;
  if (select count(*) from supabase_migrations.schema_migrations)<>468
     or exists(select from supabase_migrations.schema_migrations where version>'20260921044500')
     or (select encode(sha256(convert_to(jsonb_agg(to_jsonb(m) order by version collate "C")::text,'UTF8')),'hex')
         from supabase_migrations.schema_migrations m)
          is distinct from 'abe640a61ab112cafeeae89dd93c27e93796b7122680b94c1661ef092c7bc312'
  then raise exception 'CUTOVER_JOURNAL_BASELINE_MISMATCH'; end if;
end $$;

create function staging_cutover_journal.reserve(p_request text,p_source text,p_run bigint,p_job bigint,p_expiry timestamptz)
returns void language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if p_expiry is null or p_expiry<=clock_timestamp()
     or p_expiry>clock_timestamp()+interval '30 minutes'
  then raise exception 'CUTOVER_JOURNAL_WINDOW'; end if;
  perform staging_cutover_journal.require_baseline();
  insert into staging_cutover_journal.attempt(request_digest,batch_digest,source_commit,review_run,review_job,expires_at,phase)
  values(p_request,'2cc38d29b36772f41416c9be02dea1b010846b89ad1305d47ffdb0696c6fb602',
     p_source,p_run,p_job,p_expiry,'reserved');
end $$;

-- Run only inside the guarded SQL transaction, after its exclusive ledger
-- lock and independent live writer/admission checks. No workflow input is a
-- substitute for those checks. This journal does not create those interfaces.
create function staging_cutover_journal.begin_apply(p_request text,p_run bigint,p_job bigint,
  p_admission uuid,p_writer uuid) returns void
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if p_admission is null or p_writer is null then raise exception 'CUTOVER_JOURNAL_WRITER_REQUIRED'; end if;
  perform staging_cutover_journal.require_baseline();
  update staging_cutover_journal.attempt set phase='applying',writer_xid=pg_current_xact_id()
    where request_digest=p_request and review_run=p_run and review_job=p_job
      and phase='reserved' and expires_at>clock_timestamp();
  if not found then raise exception 'CUTOVER_JOURNAL_REQUEST_NOT_RESERVED'; end if;
  perform staging_writer_admission.require_drained(p_admission);
  perform staging_writer_hold.require_apply_hold(p_writer);
end $$;

-- The caller runs the reviewed exact SQL and per-migration postconditions
-- first. The marker is committed with the ledger, never on another session.
create function staging_cutover_journal.seal_commit(p_request text) returns void
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if (select count(*) from supabase_migrations.schema_migrations)<>483
     or (select count(*) from supabase_migrations.schema_migrations where version>'20260921044500')<>15
  then raise exception 'CUTOVER_JOURNAL_POSTCHECK'; end if;
  update staging_cutover_journal.attempt set phase='committed'
    where request_digest=p_request and phase='applying' and writer_xid=pg_current_xact_id() and expires_at>clock_timestamp();
  if not found then raise exception 'CUTOVER_JOURNAL_WRONG_TRANSACTION'; end if;
end $$;

-- Only the explicit recovery path may record a verified abort. The ledger
-- lock and row transition serialize relative to the original apply. Recording
-- an abort does not remove Campaign holds, reopen resets, or rearm cleanup.
create function staging_cutover_journal.record_abort(p_request text,p_run bigint,p_job bigint)
returns void language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  perform staging_cutover_journal.require_baseline();
  update staging_cutover_journal.attempt set phase='aborted'
    where request_digest=p_request and review_run=p_run and review_job=p_job and phase='reserved';
  if not found then raise exception 'CUTOVER_JOURNAL_NOT_ABORTABLE'; end if;
end $$;

create function staging_cutover_journal.reject_unsealed_apply() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if exists(select from staging_cutover_journal.attempt where request_digest=new.request_digest and phase='applying')
  then raise exception 'CUTOVER_JOURNAL_UNSEALED_APPLY'; end if;
  return null;
end $$;

create constraint trigger cutover_attempt_requires_seal
after insert or update on staging_cutover_journal.attempt
deferrable initially deferred for each row execute function staging_cutover_journal.reject_unsealed_apply();

revoke all on all tables in schema staging_cutover_journal from public, anon, authenticated, service_role;
revoke all on all functions in schema staging_cutover_journal from public, anon, authenticated, service_role;
commit;
