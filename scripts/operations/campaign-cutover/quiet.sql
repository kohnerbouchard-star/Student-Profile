select case when (select count(*) from cron.job where jobname='econovaria-campaign-runtime-scheduler-v1' and not active)=1
  and not exists(select 1 from cron.job_run_details r join cron.job j on j.jobid=r.jobid
     where j.jobname='econovaria-campaign-runtime-scheduler-v1' and r.end_time is null)
  and not exists(select 1 from net.http_request_queue r
     where split_part(r.url,'?',1)='https://cgiukdjwicykrmtkhudh.supabase.co/functions/v1/campaign-orchestrator')
  then to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  else '' end;
