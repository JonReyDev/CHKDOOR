import { existsSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) throw new Error('Configura SUPABASE_URL y SUPABASE_SECRET_KEY en el entorno del servidor.');
const response = await fetch(`${url}/rest/v1/rpc/attendance_scheduler_health`, {
  method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(15000),
});
if (!response.ok) throw new Error(`No se pudo consultar el programador (${response.status}).`);
const health = await response.json();
console.log(JSON.stringify(health, null, 2));
const latest = health.dispatches?.[0];
if (!health.job?.active || !latest || Date.now() - Date.parse(latest.slot) > 10 * 60 * 1000 || latest.failed) process.exitCode = 1;
