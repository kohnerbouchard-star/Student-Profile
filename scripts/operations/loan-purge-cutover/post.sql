DO $post$ BEGIN
 IF NOT EXISTS(SELECT FROM public.get_game_data_purge_fk_graph_digest_v1() WHERE edge_count=460 AND fk_graph_sha256='0c932d6e620cec801b527e81f3e4d3e91bd8d70fd4fb45d6e1a72166ff0c7a82')
 OR position('0c932d6e620cec801b527e81f3e4d3e91bd8d70fd4fb45d6e1a72166ff0c7a82' in pg_get_functiondef('public.execute_game_data_purge_db_batch_v2(uuid,integer)'::regprocedure))=0
 OR position('0c932d6e620cec801b527e81f3e4d3e91bd8d70fd4fb45d6e1a72166ff0c7a82' in pg_get_functiondef('public.finalize_game_data_purge_v1(uuid)'::regprocedure))=0
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.loan_applications'::regclass AND conname='loan_applications_business_liability_disabled_v1' AND convalidated)
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.player_loans'::regclass AND conname='player_loans_business_liability_disabled_v1' AND convalidated)
 THEN RAISE EXCEPTION 'Loan/purge postconditions failed'; END IF;
END $post$;
