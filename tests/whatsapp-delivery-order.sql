do $$
declare mid text:='test-order-'||gen_random_uuid(); row public.whatsapp_outbound_messages;
begin
 insert into public.whatsapp_outbound_messages(message_id,status,status_at,provider_status_at) values(mid,'read','2026-11-14T10:02Z','2026-11-14T10:02Z');
 insert into public.whatsapp_outbound_messages(message_id,status,status_at,provider_status_at) values(mid,'sent','2026-11-14T10:01Z','2026-11-14T10:01Z') on conflict(message_id) do update set status=excluded.status,status_at=excluded.status_at,provider_status_at=excluded.provider_status_at;
 select * into row from public.whatsapp_outbound_messages where message_id=mid;
 if row.status<>'read' or row.provider_status_at<>'2026-11-14T10:02Z' then raise exception 'TEST FAILED: delayed sent erased read'; end if;
 update public.whatsapp_outbound_messages set status='accepted',accepted_at=now(),action='in' where message_id=mid;
 select * into row from public.whatsapp_outbound_messages where message_id=mid;
 if row.status<>'read' or row.accepted_at is null or row.action<>'in' then raise exception 'TEST FAILED: acceptance race lost delivery or tracking'; end if;
 update public.whatsapp_outbound_messages set status='failed',errors='[{"code":131037}]',provider_status_at='2026-11-14T10:03Z' where message_id=mid;
 if (select status from public.whatsapp_outbound_messages where message_id=mid)<>'read' then raise exception 'TEST FAILED: failed erased delivered evidence'; end if;
 update public.whatsapp_outbound_messages set status='sent',provider_status_at=null where message_id=mid;
 if (select status from public.whatsapp_outbound_messages where message_id=mid)<>'read' then raise exception 'TEST FAILED: missing timestamp erased read'; end if;
 mid:=mid||'-retry';
 insert into public.whatsapp_outbound_messages(message_id,status,provider_status_at,errors) values(mid,'failed','2026-11-14T10:01Z','[{"code":1}]');
 update public.whatsapp_outbound_messages set status='delivered',provider_status_at='2026-11-14T10:00Z' where message_id=mid;
 if (select status from public.whatsapp_outbound_messages where message_id=mid)<>'failed' then raise exception 'TEST FAILED: stale provider event accepted'; end if;
 update public.whatsapp_outbound_messages set status='delivered',provider_status_at='2026-11-14T10:02Z' where message_id=mid;
 select * into row from public.whatsapp_outbound_messages where message_id=mid;
 if row.status<>'delivered' or row.errors is not null then raise exception 'TEST FAILED: later success did not clear errors'; end if;
end $$;
