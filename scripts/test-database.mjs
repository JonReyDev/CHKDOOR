import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Always creates its own local cluster. Never reads the application's .env or
// connects to an existing database. POSTGRES_BIN may point to a PostgreSQL bin/.
const bin = process.env.POSTGRES_BIN ?? (existsSync('/opt/homebrew/opt/postgresql@17/bin/initdb') ? '/opt/homebrew/opt/postgresql@17/bin' : '');
const executable = (name) => bin ? join(bin, name) : name;
const directory = mkdtempSync('/tmp/chkdoor-db-');
const data = join(directory, 'data');
const run = (name, args) => {
  try { return execFileSync(executable(name), args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (error) { throw new Error(`${name} failed: ${error.stderr?.toString() ?? error.message}`); }
};
const psql = (args) => run('psql', ['-h', directory, '-p', '55439', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', ...args]);
let started = false;
try {
  run('initdb', ['-D', data, '-A', 'trust', '-U', 'postgres', '--encoding=UTF8', '--locale=C']);
  run('pg_ctl', ['-D', data, '-l', join(directory, 'server.log'), '-o', `-k ${directory} -p 55439 -c listen_addresses=''`, 'start']);
  started = true;
  const bootstrap = join(directory, 'bootstrap.sql');
  writeFileSync(bootstrap, `
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create schema extensions;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema public,auth to anon,authenticated,service_role;
    grant execute on function auth.uid() to anon,authenticated,service_role;
    alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
    alter default privileges in schema public grant all on sequences to anon,authenticated,service_role;
  `);
  psql(['-f', bootstrap]);
  const migrations = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort();
  const managedExtensionMigrations = new Set(['20261203130000_daily_report_emails.sql']);
  let replayed = 0;
  for (const file of migrations) {
    if (managedExtensionMigrations.has(file)) {
      console.log(`${file}: skipped (requires Supabase-managed pg_cron, pg_net, and Vault extensions).`);
      continue;
    }
    psql(['-f', join('supabase/migrations', file)]);
    replayed += 1;
  }
  console.log(`${replayed} migrations replayed from scratch.`);
  for (const file of ['journey-integrity.sql', 'company-lifecycle.sql', 'attendance-processing.sql', 'attendance-record-metadata.sql', 'formal-attendance-register.sql', 'billing.sql', 'platform-admin.sql', 'company-phone.sql', 'vacation-requests.sql', 'manual-spei.sql', 'whatsapp-delivery-order.sql', 'attendance-scheduler.sql']) {
    psql(['-c', 'BEGIN', '-f', join('tests', file), '-c', 'ROLLBACK']);
    console.log(`${file}: passed (rolled back).`);
  }
} finally {
  if (started) run('pg_ctl', ['-D', data, '-m', 'immediate', 'stop']);
  rmSync(directory, { recursive: true, force: true });
}
