begin;

alter table public.story_decision_definitions
  add column presentation_salt uuid not null default gen_random_uuid();

alter table public.player_story_decisions
  add column reviewed_presentation jsonb
  check (reviewed_presentation is null or jsonb_typeof(reviewed_presentation) = 'object');

comment on column public.story_decision_definitions.presentation_salt is
  'Private per-definition salt for the externally visible reviewed Story version.';
comment on column public.player_story_decisions.reviewed_presentation is
  'Public presentation bound at the original Story decision. Null for decisions captured before presentation versions.';

create function private.story_decision_public_text_v1(p_value jsonb)
returns text
language sql
immutable
strict
set search_path = ''
as $function$
  select case
    when jsonb_typeof(p_value) = 'string'
      and char_length(btrim(p_value #>> '{}')) between 1 and 4000
      and btrim(p_value #>> '{}') !~* '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}'
    then btrim(p_value #>> '{}')
  end;
$function$;

create function private.project_story_decision_presentation_v1(p_definition public.story_decision_definitions)
returns jsonb
language plpgsql
immutable
strict
set search_path = ''
as $function$
declare
  v_title text;
  v_speaker text;
  v_question text;
  v_raw_option jsonb;
  v_option_key text;
  v_label text;
  v_detail text;
  v_reaction text;
  v_rationale_prompt text;
  v_options jsonb := '[]'::jsonb;
  v_mechanics jsonb := '{}'::jsonb;
  v_mechanical_option jsonb;
  v_public_presentation jsonb;
begin
  if not p_definition.is_active
      or p_definition.decision_key !~ '^[a-z0-9_]{2,80}$'
      or jsonb_typeof(p_definition.public_prompt -> 'options') is distinct from 'array' then
    return null;
  end if;
  if jsonb_array_length(p_definition.public_prompt -> 'options') not between 2 and 8 then
    return null;
  end if;

  v_title := private.story_decision_public_text_v1(p_definition.public_prompt -> 'sceneTitle');
  v_speaker := case
    when p_definition.public_prompt ? 'speakerRole'
      then private.story_decision_public_text_v1(p_definition.public_prompt -> 'speakerRole')
    when p_definition.relationship_role = 'sponsor' then 'Sponsor'
    else 'Your contact'
  end;
  v_question := private.story_decision_public_text_v1(p_definition.public_prompt -> 'question');
  if v_title is null or v_speaker is null or v_question is null then
    return null;
  end if;

  for v_raw_option in
    select element.value
    from jsonb_array_elements(p_definition.public_prompt -> 'options') with ordinality as element(value, position)
    order by element.position
  loop
    v_option_key := private.story_decision_public_text_v1(v_raw_option -> 'optionKey');
    v_label := private.story_decision_public_text_v1(v_raw_option -> 'label');
    v_detail := private.story_decision_public_text_v1(v_raw_option -> 'detail');
    v_reaction := private.story_decision_public_text_v1(v_raw_option -> 'characterReaction');
    v_rationale_prompt := private.story_decision_public_text_v1(v_raw_option -> 'rationalePrompt');
    v_mechanical_option := p_definition.mechanical_options -> v_option_key;
    if v_option_key is null or v_option_key !~ '^[a-z0-9_]{2,80}$'
        or v_label is null or v_detail is null or v_reaction is null or v_rationale_prompt is null
        or jsonb_typeof(v_mechanical_option) is distinct from 'object'
        or (v_mechanical_option ? 'semanticTags' and jsonb_typeof(v_mechanical_option -> 'semanticTags') <> 'array')
        or (v_mechanical_option ? 'dimensions' and jsonb_typeof(v_mechanical_option -> 'dimensions') <> 'object')
        or v_mechanics ? v_option_key then
      return null;
    end if;
    v_options := v_options || jsonb_build_array(jsonb_build_object(
      'optionKey', v_option_key,
      'label', v_label,
      'detail', v_detail,
      'characterReaction', v_reaction,
      'rationalePrompt', v_rationale_prompt
    ));
    v_mechanics := v_mechanics || jsonb_build_object(v_option_key, v_mechanical_option);
  end loop;

  v_public_presentation := jsonb_build_object(
    'decisionKey', p_definition.decision_key,
    'sceneTitle', v_title,
    'speakerRole', v_speaker,
    'question', v_question,
    'options', v_options
  );
  return v_public_presentation || jsonb_build_object(
    'presentationVersion',
    'stp_' || encode(sha256(convert_to(jsonb_build_array(
      'story-decision-presentation-v1',
      p_definition.presentation_salt,
      p_definition.contract_key,
      v_public_presentation,
      v_mechanics,
      p_definition.relationship_role,
      p_definition.story_stage,
      p_definition.trust_delta
    )::text, 'UTF8')), 'hex')
  );
end;
$function$;

revoke all on function private.story_decision_public_text_v1(jsonb) from public, anon, authenticated, service_role;
revoke all on function private.project_story_decision_presentation_v1(public.story_decision_definitions) from public, anon, authenticated, service_role;
grant execute on function private.story_decision_public_text_v1(jsonb) to service_role;
grant execute on function private.project_story_decision_presentation_v1(public.story_decision_definitions) to service_role;

create function public.read_story_decision_presentations_v1(p_contract_keys text[])
returns table (contract_key text, presentation jsonb)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
begin
  if p_contract_keys is null or cardinality(p_contract_keys) > 100 or exists (
    select 1 from unnest(p_contract_keys) as requested(key)
    where requested.key is null or char_length(requested.key) not between 1 and 128
  ) then
    raise exception 'STORY_PRESENTATION_REQUEST_INVALID' using errcode = '22023';
  end if;
  return query
    select definition.contract_key, current_presentation.value
    from public.story_decision_definitions as definition
    cross join lateral private.project_story_decision_presentation_v1(definition) as current_presentation(value)
    where definition.is_active
      and definition.contract_key = any(p_contract_keys)
      and current_presentation.value is not null
    order by definition.contract_key;
end;
$function$;

revoke all on function public.read_story_decision_presentations_v1(text[]) from public, anon, authenticated, service_role;
grant execute on function public.read_story_decision_presentations_v1(text[]) to service_role;

create or replace function public.capture_player_story_decision_v1()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_contract_key text;
  v_definition public.story_decision_definitions%rowtype;
  v_option_key text;
  v_rationale text;
  v_reviewed_version jsonb;
  v_option jsonb;
  v_presentation jsonb;
  v_existing public.player_story_decisions%rowtype;
  v_decision_id uuid;
  v_character_key text;
  v_tags text[] := '{}';
  v_adjustment_id uuid;
begin
  if new.status <> 'submitted' then
    return new;
  end if;

  select contract_row.contract_key
  into v_contract_key
  from public.game_session_contracts as contract_row
  where contract_row.id = new.contract_id
    and contract_row.game_session_id = new.game_session_id;

  -- The progress row serializes submits. Revisions refer to the original decision,
  -- including decisions whose current presentation has changed or retired.
  select * into v_existing
  from public.player_story_decisions as decision_row
  where decision_row.game_session_id = new.game_session_id
    and decision_row.player_id = new.player_id
    and decision_row.contract_id = new.contract_id
    and decision_row.progress_id = new.id
    and decision_row.version = 1;

  if v_existing.id is null then
    select * into v_definition
    from public.story_decision_definitions as definition_row
    where definition_row.contract_key = v_contract_key
    for share;
    if not found then
      if v_contract_key in (
        'contract.meridian.compare-financing-governance.v1',
        'contract.meridian.belonging-long-term-status-decision.v1'
      ) then
        raise exception 'STORY_PRESENTATION_CHANGED' using errcode = '22023';
      end if;
      return new;
    end if;
  end if;

  v_option_key := nullif(btrim(new.evidence_payload #>> '{storyDecision,optionKey}'), '');
  v_rationale := nullif(btrim(new.evidence_payload #>> '{storyDecision,rationale}'), '');
  v_reviewed_version := new.evidence_payload #> '{storyDecision,presentationVersion}';

  if v_option_key is null then
    raise exception 'STORY_DECISION_OPTION_REQUIRED' using errcode = '22023';
  end if;
  if v_rationale is null or char_length(v_rationale) < 20 or char_length(v_rationale) > 4000 then
    raise exception 'STORY_DECISION_RATIONALE_INVALID' using errcode = '22023';
  end if;

  if v_existing.id is not null then
    if v_existing.option_key <> v_option_key then
      raise exception 'STORY_DECISION_ALREADY_COMMITTED' using errcode = '23505';
    end if;
    if v_reviewed_version is not null and
        v_reviewed_version is distinct from (v_existing.reviewed_presentation -> 'presentationVersion') then
      raise exception 'STORY_PRESENTATION_CHANGED' using errcode = '22023';
    end if;

    if v_existing.rationale <> v_rationale then
      update public.player_story_decisions
      set rationale = v_rationale,
          updated_at = now()
      where id = v_existing.id;
    end if;

    return new;
  end if;

  v_presentation := private.project_story_decision_presentation_v1(v_definition);
  if v_presentation is null or
      v_reviewed_version is distinct from (v_presentation -> 'presentationVersion') then
    raise exception 'STORY_PRESENTATION_CHANGED' using errcode = '22023';
  end if;

  if not exists (
    select 1 from jsonb_array_elements(v_presentation -> 'options') as reviewed(option)
    where reviewed.option ->> 'optionKey' = v_option_key
  ) then
    raise exception 'STORY_DECISION_OPTION_INVALID' using errcode = '22023';
  end if;
  v_option := v_definition.mechanical_options -> v_option_key;

  select relationship_row.character_key
  into v_character_key
  from public.player_story_relationships as relationship_row
  where relationship_row.game_session_id = new.game_session_id
    and relationship_row.player_id = new.player_id
    and relationship_row.relationship_role = v_definition.relationship_role
  order by relationship_row.updated_at desc
  limit 1;

  select coalesce(array_agg(tag_value order by tag_value), '{}'::text[])
  into v_tags
  from jsonb_array_elements_text(coalesce(v_option -> 'semanticTags', '[]'::jsonb))
    as tag_row(tag_value);

  insert into public.player_story_decisions (
    game_session_id, player_id, decision_key, contract_key, contract_id,
    progress_id, option_key, rationale, semantic_tags, dimensions,
    relationship_character_key, decided_at, version, reviewed_presentation
  ) values (
    new.game_session_id, new.player_id, v_definition.decision_key, v_contract_key,
    new.contract_id, new.id, v_option_key, v_rationale, v_tags,
    coalesce(v_option -> 'dimensions', '{}'::jsonb), v_character_key,
    coalesce(new.submitted_at, now()), 1, v_presentation
  ) returning id into v_decision_id;

  if v_character_key is not null and v_definition.trust_delta <> 0 then
    insert into public.player_story_relationship_adjustments (
      game_session_id, player_id, character_key, source_type, source_id, trust_delta
    ) values (
      new.game_session_id, new.player_id, v_character_key, 'story_decision',
      v_decision_id, v_definition.trust_delta
    )
    on conflict do nothing
    returning id into v_adjustment_id;

    if v_adjustment_id is not null then
      update public.player_story_relationships as relationship_row
      set trust_score = greatest(-100, least(100, relationship_row.trust_score + v_definition.trust_delta)),
          stage = case
            when relationship_row.stage = 'broken' then relationship_row.stage
            when relationship_row.trust_score + v_definition.trust_delta >= 20 then 'trusted'
            when relationship_row.stage = 'contacted' then 'engaged'
            else relationship_row.stage
          end,
          memory = coalesce(relationship_row.memory, '{}'::jsonb) || jsonb_build_object(
            'lastStoryDecisionKey', v_definition.decision_key,
            'lastStoryDecisionOption', v_option_key,
            'lastStoryDecisionAt', coalesce(new.submitted_at, now()),
            'storyDecisions', coalesce(relationship_row.memory -> 'storyDecisions', '{}'::jsonb) || jsonb_build_object(v_definition.decision_key, v_option_key)
          ),
          updated_at = now()
      where relationship_row.game_session_id = new.game_session_id
        and relationship_row.player_id = new.player_id
        and relationship_row.character_key = v_character_key;
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function public.capture_player_story_decision_v1() from public, anon, authenticated, service_role;

commit;
