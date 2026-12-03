DO $baseline$
BEGIN
 IF (SELECT count(*) FROM cron.job WHERE jobname='econovaria-game-data-purge-scheduler-v1' AND active AND command LIKE '%https://cgiukdjwicykrmtkhudh.supabase.co/functions/v1/game-data-purger%')<>1
 OR (SELECT count(*) FROM cron.job WHERE command LIKE '%/functions/v1/game-data-purger%')<>1
 OR NOT EXISTS(SELECT FROM private.game_data_purge_control WHERE singleton AND environment_name='production' AND r2_bucket_name IS NOT NULL AND r2_bucket_name<>'econovaria-stock-history-staging' AND arm_id IS NULL AND armed_until IS NULL)
 OR EXISTS(SELECT FROM private.game_data_purge_requests WHERE status NOT IN ('completed','cancelled','failed'))
 OR EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version IN ('20261004145731','20261004202506','20261004221307','20261004235046','20261005004013'))
 OR NOT EXISTS(SELECT FROM public.get_game_data_purge_fk_graph_digest_v1() WHERE edge_count=456 AND fk_graph_sha256='fe88cafd56ca4c21ab3c1d34385e21f4c3d8be201eae44ee7f5539a34a98f329')
 OR encode(sha256(convert_to(pg_get_functiondef('public.execute_game_data_purge_db_batch_v2(uuid,integer)'::regprocedure),'UTF8')),'hex')<>'2f0af0ea1ecbd28c0502209ccba1ef2dbdb95aca22871ca52f2e1d563450123d'
 OR encode(sha256(convert_to(pg_get_functiondef('public.finalize_game_data_purge_v1(uuid)'::regprocedure),'UTF8')),'hex')<>'09e538800e081a43c083dffaf8754ce57d0c41923f41ced4002a0dd1b9f0a8fc'
 THEN RAISE EXCEPTION 'Production Loan/purge prerequisites changed'; END IF;
END $baseline$;
