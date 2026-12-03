DO $private$ DECLARE fn regprocedure:='economy_private.guard_business_loan_identity_v1()'::regprocedure; BEGIN
 IF has_function_privilege('anon',fn,'EXECUTE') OR has_function_privilege('authenticated',fn,'EXECUTE') OR has_function_privilege('service_role',fn,'EXECUTE') OR (SELECT count(*) FROM pg_trigger WHERE tgname='a_business_loan_identity' AND tgrelid IN ('public.loan_applications'::regclass,'public.player_loans'::regclass) AND tgenabled='O')<>2
 THEN RAISE EXCEPTION 'Business Loan helper postcondition failed'; END IF;
END $private$;
