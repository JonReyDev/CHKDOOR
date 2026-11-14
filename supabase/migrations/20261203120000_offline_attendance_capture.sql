begin;

alter table public.clock_entries
  add column if not exists offline_client_id uuid;

create unique index if not exists clock_entries_offline_client_id_uidx
  on public.clock_entries (offline_client_id)
  where offline_client_id is not null;

notify pgrst, 'reload schema';
commit;
