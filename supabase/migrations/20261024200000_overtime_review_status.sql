alter table public.overtime_approvals add column if not exists status text not null default 'approved' check (status in ('approved', 'rejected'));
;
