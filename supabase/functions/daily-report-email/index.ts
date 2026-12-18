import { withSupabase } from 'npm:@supabase/server@1';
import { calculateJourneys, dateAt, offsetDate, type Assignment, type Punch, type Schedule } from '../../../src/lib/jornada.ts';
import { zonedDateTime } from '../../../src/lib/utils.ts';

type Setting = { organization_id: string; recipient_email: string; send_hour: number };
type Incident = { incident_type: string; status: string };
type ScheduleVersion = { snapshot: Schedule; effective_from: string; captured_at: string };

const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const localHour = (instant: Date, zone: string) => Number(new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(instant));

export default {
  fetch: withSupabase({ auth: 'secret' }, async (request, ctx) => {
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    const resendKey = Deno.env.get('RESEND_API_KEY');
    const from = Deno.env.get('DAILY_REPORT_FROM');
    if (!resendKey || !from) return Response.json({ error: 'Email provider is not configured.' }, { status: 503 });

    const db = ctx.supabaseAdmin;
    const { data: settings, error: settingsError } = await db.from('daily_report_email_settings')
      .select('organization_id,recipient_email,send_hour').eq('enabled', true);
    if (settingsError) return Response.json({ error: 'No se pudo consultar la configuración de correos.' }, { status: 503 });
    const result = { sent: 0, skipped: 0, failed: 0 };

    for (const setting of (settings ?? []) as Setting[]) {
      try {
        const { data: organization, error: orgError } = await db.from('organizations').select('name,time_zone,legal_name,rfc,imss_employer_registration').eq('id', setting.organization_id).single();
        if (orgError || !organization) throw new Error('Empresa no disponible.');
        const now = new Date();
        if (localHour(now, organization.time_zone) < setting.send_hour) { result.skipped += 1; continue; }
        const reportDate = dateAt(now, organization.time_zone);
        const existing = await db.from('daily_report_email_deliveries').select('id,status,created_at').eq('organization_id', setting.organization_id).eq('report_date', reportDate).maybeSingle();
        if (existing.error) throw new Error('No se pudo validar el envío del día.');
        if (existing.data?.status === 'sent') { result.skipped += 1; continue; }
        const staleSending = existing.data?.status === 'sending' && Date.now() - Date.parse(existing.data.created_at) > 30 * 60 * 1000;
        if (existing.data?.status === 'sending' && !staleSending) { result.skipped += 1; continue; }
        if (existing.data?.status === 'failed' || staleSending) {
          const { error: retryError } = await db.from('daily_report_email_deliveries').update({ status: 'sending', error_message: null, recipient_email: setting.recipient_email, created_at: new Date().toISOString() }).eq('id', existing.data!.id);
          if (retryError) throw new Error('No se pudo reintentar el envío diario.');
        } else {
          const { error: claimError } = await db.from('daily_report_email_deliveries').insert({
            organization_id: setting.organization_id, report_date: reportDate, recipient_email: setting.recipient_email, status: 'sending',
          });
          if (claimError) { if (claimError.code === '23505') { result.skipped += 1; continue; } throw new Error('No se pudo reclamar el envío diario.'); }
        }

        const fromDate = zonedDateTime(offsetDate(reportDate, -1), '00:00', organization.time_zone).toISOString();
        const toDate = zonedDateTime(offsetDate(reportDate, 1), '00:00', organization.time_zone).toISOString();
        const [{ data: people, error: peopleError }, { data: entries, error: entriesError }, { data: incidents, error: incidentsError }, { data: versions, error: versionsError }, { data: assignments, error: assignmentsError }] = await Promise.all([
          db.from('employees').select('id,name').eq('organization_id', setting.organization_id).eq('active', true).order('name'),
          db.from('effective_clock_entries').select('*').eq('organization_id', setting.organization_id).eq('is_demo', false).gte('timestamp', fromDate).lt('timestamp', toDate).order('timestamp'),
          db.from('attendance_incidents').select('incident_type,status').eq('organization_id', setting.organization_id).eq('incident_date', reportDate),
          db.from('schedule_versions').select('snapshot,effective_from,captured_at').eq('organization_id', setting.organization_id).lte('effective_from', reportDate),
          db.from('employee_schedule_assignments').select('employee_id,schedule_name,starts_on,ends_on').eq('organization_id', setting.organization_id).lte('starts_on', reportDate),
        ]);
        if (peopleError || entriesError || incidentsError || versionsError || assignmentsError) throw new Error('No se pudieron calcular los datos del reporte.');

        const schedules = ((versions ?? []) as ScheduleVersion[]).map((version) => ({ ...version.snapshot, effective_from: version.effective_from, captured_at: version.captured_at }));
        const journeys = calculateJourneys((entries ?? []) as Punch[], schedules, (assignments ?? []) as Assignment[], organization.time_zone);
        const peopleRows = (people ?? []) as Array<{ id: string; name: string }>;
        const details = peopleRows.map((person) => {
          const rows = journeys.filter((journey) => journey.employeeId === person.id && (journey.date === reportDate || journey.segments.some((segment) => segment.date === reportDate)));
          const worked = rows.reduce((total, journey) => total + (journey.segments.find((segment) => segment.date === reportDate)?.hours ?? (journey.date === reportDate ? journey.worked ?? 0 : 0)), 0);
          const overtime = rows.reduce((total, journey) => total + journey.allocations.filter((allocation) => allocation.date === reportDate).reduce((sum, allocation) => sum + allocation.overtime, 0), 0);
          const incomplete = rows.some((journey) => journey.worked === null);
          return `<tr><td>${escapeHtml(person.name)}</td><td>${rows.length ? `${worked.toFixed(2)} h` : 'Sin checada'}</td><td>${overtime.toFixed(2)} h</td><td>${incomplete ? 'Incompleta' : '—'}</td></tr>`;
        }).join('');
        const incidentRows = (incidents ?? []) as Incident[];
        const incidentSummary = new Map<string, number>();
        for (const incident of incidentRows) incidentSummary.set(incident.incident_type, (incidentSummary.get(incident.incident_type) ?? 0) + 1);
        const incidentText = [...incidentSummary].map(([type, count]) => `${escapeHtml(type)}: ${count}`).join(' · ') || 'Sin incidencias';
        // Datos de la empresa bajo el título, solo si están capturados:
        // el correo diario no se bloquea si faltan.
        const companyLine = [
          organization.legal_name?.trim(),
          organization.rfc?.trim() ? `RFC ${organization.rfc.trim()}` : '',
          organization.imss_employer_registration?.trim() ? `Registro patronal ${organization.imss_employer_registration.trim()}` : '',
        ].filter(Boolean).join(' · ');
        const subject = `Asistencia diaria · ${organization.name} · ${reportDate}`;
        const html = `<div style="font-family:Arial,sans-serif;color:#18359a"><h1 style="font-size:22px">${escapeHtml(organization.name)}</h1>${companyLine ? `<p>${escapeHtml(companyLine)}</p>` : ''}<p>Resumen diario de asistencia · ${escapeHtml(reportDate)}</p><p>${peopleRows.length} colaboradores activos · ${peopleRows.filter((person) => journeys.some((journey) => journey.employeeId === person.id && journey.date === reportDate)).length} con movimientos</p><p>Incidencias: ${incidentText}</p><table style="width:100%;border-collapse:collapse"><thead><tr><th align="left">Colaborador</th><th align="left">Tiempo</th><th align="left">Horas extra</th><th align="left">Estado</th></tr></thead><tbody>${details}</tbody></table><p style="font-size:12px;color:#40577c">Reporte informativo de CHKDor. Verifica jornadas incompletas antes de tomar decisiones de nómina.</p></div>`;
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST', headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `daily-report/${setting.organization_id}/${reportDate}` },
          body: JSON.stringify({ from, to: [setting.recipient_email], subject, html }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error('El proveedor rechazó el correo.');
        await db.from('daily_report_email_deliveries').update({ status: 'sent', provider_id: payload.id ?? null }).eq('organization_id', setting.organization_id).eq('report_date', reportDate);
        result.sent += 1;
      } catch (error) {
        result.failed += 1;
        const message = error instanceof Error ? error.message : 'Fallo de envío.';
        const now = new Date();
        const { data: org } = await db.from('organizations').select('time_zone').eq('id', setting.organization_id).maybeSingle();
        const date = org?.time_zone ? dateAt(now, org.time_zone) : now.toISOString().slice(0, 10);
        await db.from('daily_report_email_deliveries').update({ status: 'failed', error_message: message.slice(0, 300) }).eq('organization_id', setting.organization_id).eq('report_date', date);
      }
    }
    return Response.json(result);
  }),
};
