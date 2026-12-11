-- Reserve the same scoped key used by the canonical Banking writer. A posting
-- and a cancellation contend on one unique constraint and only one can win.
create function public.cancel_staff_banking_correction_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_staff_user_id uuid,
  p_idempotency_key text,
  p_account_type text,
  p_currency_code text
)
returns void
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if p_game_session_id is null
    or p_player_id is null
    or p_staff_user_id is null
    or coalesce(p_idempotency_key, '') !~ '^bci_[0-9a-f]{64}$'
    or coalesce(p_account_type, '') not in ('checking', 'savings')
    or coalesce(p_currency_code, '') !~ '^[A-Z0-9]{3,16}$'
  then
    raise exception 'BANKING_CORRECTION_CANCELLATION_INVALID';
  end if;

  insert into public.mutation_idempotency_keys (
    game_session_id, player_id, route_key, idempotency_key, request_hash,
    status, result_type, response_body, expires_at
  )
  select p_game_session_id, p_player_id, 'admin.banking.ledger_adjustment',
    p_idempotency_key, 'banking_correction_cancelled:' || p_idempotency_key,
    'FAILED', 'banking_correction_cancelled_v1',
    jsonb_build_object(
      'staffUserId', p_staff_user_id,
      'accountType', p_account_type,
      'currencyCode', p_currency_code
    ),
    'infinity'::timestamptz
  where exists (
    select 1 from public.account_balances
    where game_session_id = p_game_session_id
      and player_id = p_player_id
      and account_type = p_account_type
      and currency_code = p_currency_code
  )
  on conflict on constraint mutation_idempotency_keys_scope_unique do nothing;
end;
$$;

revoke all on function public.cancel_staff_banking_correction_v1(uuid, uuid, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.cancel_staff_banking_correction_v1(uuid, uuid, uuid, text, text, text)
  to service_role;
