-- Converge Loan Review's business status predicate and personal-account posting label.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '120s';
set local search_path = pg_catalog, public, pg_temp;

do $repair$
declare
  signature constant text := 'public.review_player_loan_application_v1(uuid,uuid,text,text,text,text)';
  legacy_predicate constant text := $old$select 1 from public.business_entities where id=v_application.business_id and game_session_id=p_game_session_id and owner_player_id=v_application.player_id and status in ('active','restructuring')$old$;
  qualified_predicate constant text := $qualified$select 1 from public.business_entities as business_row where id=v_application.business_id and game_session_id=p_game_session_id and owner_player_id=v_application.player_id and business_row.status in ('active','restructuring')$qualified$;
  cash_label constant text := $cash$v_account text:='cash';$cash$;
  checking_label constant text := $checking$v_account text:='checking';$checking$;
  corrected_definition constant text := 'cc22dae1b8a7fce81d167988ddca637a25101bdd26ced1d63b0f63d3f757f5ca';
  corrected_body constant text := '9a8cc83c380df5dfb7849924b2592e82067b8173c7d1ebccdd60a28f3ccb9c5b';
  prior pg_proc%rowtype;
  installed pg_proc%rowtype;
  prior_comment text;
  definition text;
  definition_hash text;
  body_hash text;
  original_text text;
  replacement_text text;
  expected_body text;
begin
  select p.* into prior from pg_proc p where p.oid = to_regprocedure(signature);
  if prior.oid is null or
     (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname = 'review_player_loan_application_v1') <> 1 then
    raise exception 'LOAN_REVIEW_TARGET_DRIFT';
  end if;

  if pg_get_userbyid(prior.proowner) <> 'postgres' or not prior.prosecdef or prior.prokind <> 'f'
     or not has_function_privilege('service_role', prior.oid, 'EXECUTE')
     or has_function_privilege('anon', prior.oid, 'EXECUTE')
     or has_function_privilege('authenticated', prior.oid, 'EXECUTE')
     or not (select count(*) = 2 and count(distinct a.grantee) = 2
             and bool_and(a.grantor = prior.proowner and a.privilege_type = 'EXECUTE'
                          and not a.is_grantable and a.grantee in (prior.proowner, 'service_role'::regrole))
             from aclexplode(coalesce(prior.proacl, acldefault('f', prior.proowner))) a) then
    raise exception 'LOAN_REVIEW_AUTHORITY_DRIFT';
  end if;

  prior_comment := obj_description(prior.oid, 'pg_proc');
  definition := pg_get_functiondef(prior.oid);
  definition_hash := encode(sha256(convert_to(definition, 'UTF8')), 'hex');
  body_hash := encode(sha256(convert_to(prior.prosrc, 'UTF8')), 'hex');

  if definition_hash = '6cdafd466ffd6bafaf2c88d7199f48f372ce6817b1cc336ef3f1f6420f043c81'
     and body_hash = '1f4d5dc1c577f2b443ed6b5e11312fc600e02db6cc43b01e2fa923fd66e9690b' then
    -- Existing canonical checking account, ambiguous business status.
    original_text := legacy_predicate;
    replacement_text := qualified_predicate;
  elsif definition_hash = '6a84068879397b27b918fc89e39721f1816c5384c7dbacd74d8599c976a002e5'
        and body_hash = 'fc0895148da2917af93f51a2a5daed25be277651e53388e569e5f0be15d9ebbf' then
    -- Clean replay of the immutable earlier migration has the qualified predicate.
    original_text := cash_label;
    replacement_text := checking_label;
  elsif definition_hash = corrected_definition and body_hash = corrected_body then
    return;
  else
    raise exception 'LOAN_REVIEW_DEFINITION_DRIFT';
  end if;

  if cardinality(string_to_array(prior.prosrc, original_text)) <> 2
     or strpos(prior.prosrc, replacement_text) <> 0
     or cardinality(string_to_array(definition, original_text)) <> 2 then
    raise exception 'LOAN_REVIEW_REPLACEMENT_DRIFT';
  end if;
  definition := replace(definition, original_text, replacement_text);
  expected_body := replace(prior.prosrc, original_text, replacement_text);
  if encode(sha256(convert_to(definition, 'UTF8')), 'hex') <> corrected_definition
     or encode(sha256(convert_to(expected_body, 'UTF8')), 'hex') <> corrected_body then
    raise exception 'LOAN_REVIEW_PROJECTION_DRIFT';
  end if;
  execute definition;

  select p.* into installed from pg_proc p where p.oid = to_regprocedure(signature);
  if installed.oid is distinct from prior.oid
     or (to_jsonb(installed) - 'prosrc') is distinct from (to_jsonb(prior) - 'prosrc')
     or installed.prosrc is distinct from expected_body
     or pg_get_functiondef(installed.oid) is distinct from definition
     or obj_description(installed.oid, 'pg_proc') is distinct from prior_comment then
    raise exception 'LOAN_REVIEW_POSTCONDITION_FAILED';
  end if;
end;
$repair$;
commit;
