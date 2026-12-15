alter table public.attendance_incidents
  drop constraint if exists attendance_incidents_incident_type_check;

alter table public.attendance_incidents
  add constraint attendance_incidents_incident_type_check
  check (incident_type in (
    'late_arrival', 'missing_check_in', 'missing_check_out',
    'early_departure', 'forgotten_record', 'permission', 'vacation',
    'sick_leave', 'other',
    'HE1', 'HE2', 'HE3', 'HE4', 'HE5', 'TRAB', 'PCS', 'PSS',
    'ATRB', 'ATRY', 'ENFG', 'INC', 'MAT', 'VAC', 'FINJ', 'CAST',
    'RET', 'L140', 'DFT'
  ));

alter table public.attendance_incidents
  add column if not exists quantity numeric(8,2) not null default 1
  check (quantity > 0);
