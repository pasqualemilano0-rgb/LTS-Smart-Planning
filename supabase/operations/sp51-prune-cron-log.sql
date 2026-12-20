-- Potatura dei soli log Cron del job V5.1 (30 giorni). Eseguire da operatore autorizzato, ad esempio ogni settimana.
delete from cron.job_run_details
where jobid in (select jobid from cron.job where jobname = 'smart-planning-v51')
  and end_time < now() - interval '30 days';
