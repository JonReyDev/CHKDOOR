do $$ begin
 execute 'set local role authenticated';
 begin perform public.configure_attendance_scheduler('https://abcdefghijklmnopqrst.supabase.co','sb_secret_not_real'); raise exception 'TEST FAILED: client configured scheduler'; exception when insufficient_privilege then null; end;
 begin perform public.dispatch_attendance_maintenance(); raise exception 'TEST FAILED: client dispatched maintenance'; exception when insufficient_privilege then null; end;
 begin perform public.attendance_scheduler_health(); raise exception 'TEST FAILED: client read scheduler'; exception when insufficient_privilege then null; end;
 execute 'reset role';
 if public.attendance_scheduler_health()->'dispatches'<>'[]'::jsonb then raise exception 'TEST FAILED: new scheduler has unexpected history'; end if;
end $$;
