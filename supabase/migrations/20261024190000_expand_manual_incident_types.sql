alter table public.attendance_incidents
  drop constraint if exists attendance_incidents_incident_type_check;
alter table public.attendance_incidents
  add constraint attendance_incidents_incident_type_check
  check (incident_type in (
    'late_arrival', 'missing_check_in', 'missing_check_out',
    'early_departure', 'forgotten_record', 'permission', 'vacation',
    'sick_leave', 'other'
  ));
;
