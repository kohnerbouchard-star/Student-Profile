begin;

create index story_cash_adjustments_chronicle_event_idx
  on public.story_cash_adjustments (game_session_id, player_id, storyline_event_id, ledger_entry_id);

create function public.read_story_cash_chronicle_v1(
  p_game_session_id uuid,
  p_player_id uuid,
  p_delivery_ref text,
  p_limit integer,
  p_before_posted_at timestamptz,
  p_before_receipt_ref text
)
returns table (
  receipt_id text,
  signed_amount text,
  currency_code text,
  posted_at text
)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
begin
  if p_game_session_id is null or p_player_id is null
      or p_delivery_ref is null or p_delivery_ref !~ '^ndl_[a-f0-9]{32}$'
      or p_limit is null or p_limit not between 1 and 51
      or num_nonnulls(p_before_posted_at, p_before_receipt_ref) not in (0, 2)
      or (p_before_posted_at is not null and (
        not isfinite(p_before_posted_at) or p_before_receipt_ref !~ '^schc_[a-f0-9]{32}$'
      )) then
    raise exception 'STORY_CASH_CHRONICLE_REQUEST_INVALID' using errcode = '22023';
  end if;

  return query
    with delivery_origin as (
      select
        delivery.game_session_id,
        delivery.player_id,
        case when notification.source_id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
          then notification.source_id::uuid
        end as storyline_event_id
      from public.notification_deliveries as delivery
      join public.notifications as notification
        on notification.game_session_id = delivery.game_session_id
        and notification.id = delivery.notification_id
      where delivery.game_session_id = p_game_session_id
        and delivery.player_id = p_player_id
        and delivery.public_delivery_id = p_delivery_ref
        and notification.notification_type = 'story_cutscene'
        and notification.source_type = 'storyline_event'
    ),
    posted_cash as (
      -- One journal line is one posted movement, even if duplicate receipts reference it.
      select distinct
        'schc_' || left(encode(sha256(convert_to(
          'econovaria:story-chronicle:cash-receipt:v1:' ||
          ledger.game_session_id::text || ':' || ledger.player_id::text || ':' || ledger.id::text,
          'UTF8'
        )), 'hex'), 32) as public_receipt,
        ledger.amount::numeric(38, 4)::text as amount,
        ledger.currency_code,
        ledger.created_at
      from delivery_origin as origin
      join public.story_cash_adjustments as adjustment
        on adjustment.game_session_id = origin.game_session_id
        and adjustment.player_id = origin.player_id
        and adjustment.storyline_event_id = origin.storyline_event_id
      join public.ledger_entries as ledger
        on ledger.id = adjustment.ledger_entry_id
        and ledger.game_session_id = adjustment.game_session_id
        and ledger.player_id = adjustment.player_id
        and ledger.source_domain = 'storylines'
        and ledger.source_action = adjustment.effect_type
        and ledger.source_id = adjustment.storyline_event_id
        and ledger.entry_type = case adjustment.effect_type when 'cash_credit' then 'credit' when 'cash_debit' then 'debit' end
        and ledger.currency_code = adjustment.currency_code
        and ledger.account_type = 'checking'
        and ledger.created_by_type = 'system'
        and ledger.created_by_id is null
        and isfinite(ledger.created_at)
      join public.bank_transactions as posting
        on posting.id = ledger.bank_transaction_id
        and posting.game_session_id = ledger.game_session_id
        and posting.status = 'posted'
        and posting.source_domain = ledger.source_domain
        and posting.source_action = ledger.source_action
        and posting.source_id = ledger.source_id
        and posting.posted_at = ledger.created_at
      join public.bank_accounts as account
        on account.id = ledger.bank_account_id
        and account.game_session_id = ledger.game_session_id
        and account.account_kind = 'checking'
        and account.currency_code = ledger.currency_code
      join public.economic_parties as party
        on party.id = account.party_id
        and party.game_session_id = ledger.game_session_id
        and party.party_kind = 'player'
        and party.player_id = ledger.player_id
      where ledger.amount = adjustment.signed_amount
        -- Historical one-sided rows may have been written to the original numeric(14, 2) ledger.
        or (
          posting.posting_version = 'legacy_v1'
          and abs(ledger.amount) < 1000000000000
          and ledger.amount = round(adjustment.signed_amount, 2)
        )
    )
    select
      cash.public_receipt,
      cash.amount,
      cash.currency_code,
      to_char(cash.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
    from posted_cash as cash
    where p_before_posted_at is null
      or (cash.created_at, cash.public_receipt) < (p_before_posted_at, p_before_receipt_ref)
    order by cash.created_at desc, cash.public_receipt desc
    limit p_limit;
end;
$function$;

revoke all on function public.read_story_cash_chronicle_v1(uuid, uuid, text, integer, timestamptz, text)
  from public, anon, authenticated, service_role;
grant execute on function public.read_story_cash_chronicle_v1(uuid, uuid, text, integer, timestamptz, text)
  to service_role;

commit;
