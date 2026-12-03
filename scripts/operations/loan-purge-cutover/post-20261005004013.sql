DO $private$ DECLARE fn regprocedure:='economy_private.submit_business_loan_application_v1(uuid,uuid,text,text,numeric,text,text)'::regprocedure; BEGIN
 IF has_function_privilege('anon',fn,'EXECUTE') OR has_function_privilege('authenticated',fn,'EXECUTE') OR has_function_privilege('service_role',fn,'EXECUTE') OR to_regclass('public.loan_applications_business_request_unique_v1') IS NULL
 THEN RAISE EXCEPTION 'Business Loan helper postcondition failed'; END IF;
END $private$;
