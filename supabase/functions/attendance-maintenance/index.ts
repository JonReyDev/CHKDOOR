import { withSupabase } from 'npm:@supabase/server@1';
import { detectIncidents, type IncidentSnapshot } from '../../../src/lib/incidents.ts';
import { sendAttendanceMessage } from '../_shared/whatsapp-template.ts';

function logDatabaseFailure(stage: string, error: { code?: string; message?: string } | null) {
  console.error('attendance_maintenance_database_failure', JSON.stringify({
    stage,
    code: error?.code ?? 'unknown',
    message: error?.message ?? 'No se recibió detalle del error.',
  }));
}

/** Called by a scheduler with a server secret key, never from the browser. */
export default {
  fetch: withSupabase({ auth: 'secret:*' }, async (request, ctx) => {
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    const db = ctx.supabaseAdmin;
    const failures: string[] = [];
    let processed = 0;
    for (let offset = 0; ; offset += 100) {
      const { data: organizations, error } = await db.from('organizations').select('id').order('id').range(offset, offset + 99);
      if (error) {
        logDatabaseFailure('list_organizations', error);
        return Response.json({ error: 'No se pudieron consultar las empresas.', stage: 'list_organizations', code: error.code ?? null }, { status: 503 });
      }
      for (const org of organizations ?? []) {
        try {
          const { data: access, error: accessError } = await db.rpc('billing_entitlement', { target_org: org.id });
          if (accessError) throw new Error('billing');
          if (!access?.premium) continue;
          const { data, error: snapshotError } = await db.rpc('attendance_snapshot', { target_org: org.id });
          if (snapshotError || !data) throw new Error('snapshot');
          const snapshot = data as IncidentSnapshot;
          const { desired, covered } = detectIncidents(snapshot);
          const { error: syncError } = await db.rpc('sync_attendance_incidents', { target_org: org.id, expected_revision: snapshot.revision, desired, covered });
          if (syncError) throw new Error('sync');
          processed++;
        } catch { failures.push(org.id); }
      }
      if (!organizations || organizations.length < 100) break;
    }
    // Claims are committed before contacting Meta. Ambiguous sends are never
    // retried automatically: admins can inspect delivery and retry explicitly.
    const { data: jobs, error: claimError } = await db.rpc('claim_incident_notifications', { batch_size: 20 });
    if (claimError) {
      logDatabaseFailure('claim_incident_notifications', claimError);
      return Response.json({ processed, error: 'No se pudo reclamar la cola de avisos.', stage: 'claim_incident_notifications', code: claimError.code ?? null }, { status: 503 });
    }
    let sent = 0;
    let failedNotifications = 0;
    const queue = (jobs ?? []) as Array<{ incident_id: string; organization_id: string }>;
    for (let start = 0; start < queue.length; start += 4) {
      await Promise.all(queue.slice(start, start + 4).map(async (job) => {
        let state = 'failed'; let messageId: string | null = null;
        try {
          const response = await sendAttendanceMessage({ supabase: db, supabaseAdmin: db }, { organizationId: job.organization_id, incidentId: job.incident_id }, 'incident');
          const result = await response.json();
          if (response.ok && result.sent === true && typeof result.messageId === 'string') { state = 'sent'; messageId = result.messageId; sent++; }
        } catch { /* A timeout may mean Meta accepted the request; do not resend. */ }
        if (state === 'failed') failedNotifications++;
        const { error } = await db.from('incident_notification_jobs').update({ state, message_id: messageId, error: state === 'failed' ? 'No se confirmó el envío. Revisa el estado antes de reintentar manualmente.' : null }).eq('incident_id', job.incident_id).eq('state', 'sending');
        if (error) {
          logDatabaseFailure('persist_incident_notification', error);
          failures.push(job.organization_id);
        }
      }));
    }
    const { data: reminders, error: reminderClaimError } = await db.rpc('claim_check_in_reminders', { batch_size: 50 });
    if (reminderClaimError) {
      logDatabaseFailure('claim_check_in_reminders', reminderClaimError);
      return Response.json({ processed, sent, failedNotifications, error: 'No se pudieron reclamar los recordatorios de entrada.', stage: 'claim_check_in_reminders', code: reminderClaimError.code ?? null }, { status: 503 });
    }
    let remindersSent = 0;
    let failedReminders = 0;
    const reminderQueue = (reminders ?? []) as Array<{ id: number; organization_id: string; employee_id: string; scheduled_at: string }>;
    for (let start = 0; start < reminderQueue.length; start += 4) {
      await Promise.all(reminderQueue.slice(start, start + 4).map(async (job) => {
        let state = 'failed'; let messageId: string | null = null;
        try {
          const response = await sendAttendanceMessage(
            { supabase: db, supabaseAdmin: db },
            { organizationId: job.organization_id, employeeId: job.employee_id, scheduledAt: job.scheduled_at },
            'check_in_reminder',
          );
          const result = await response.json();
          if (response.ok && result.sent === true && typeof result.messageId === 'string') { state = 'sent'; messageId = result.messageId; remindersSent++; }
        } catch { /* A timeout may mean Meta accepted the request; do not resend. */ }
        if (state === 'failed') failedReminders++;
        const { error } = await db.from('check_in_reminder_jobs').update({
          state,
          message_id: messageId,
          error: state === 'failed' ? 'No se confirmó el envío. Revisa el estado antes de reintentar manualmente.' : null,
        }).eq('id', job.id).eq('state', 'sending');
        if (error) {
          logDatabaseFailure('persist_check_in_reminder', error);
          failures.push(job.organization_id);
        }
      }));
    }
    return Response.json({ processed, sent, failedNotifications, remindersSent, failedReminders, failedOrganizations: [...new Set(failures)] }, { status: failures.length ? 503 : 200 });
  }),
};
