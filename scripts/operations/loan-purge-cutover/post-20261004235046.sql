DO $private$ DECLARE fn regprocedure:='economy_private.assess_business_loan_application_v1(uuid,uuid,uuid,numeric,timestamptz)'::regprocedure; BEGIN
 IF has_function_privilege('anon',fn,'EXECUTE') OR has_function_privilege('authenticated',fn,'EXECUTE') OR has_function_privilege('service_role',fn,'EXECUTE')
 THEN RAISE EXCEPTION 'Business Loan helper postcondition failed'; END IF;
END $private$;
