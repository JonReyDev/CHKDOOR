import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

// Limpieza aprobada por Jony (18 dic 2026): fuera lo que sobra según la
// auditoría, el correo diario y el SPEI manual. Sin borrar datos ni
// tablas; lo que pide la ley se queda.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const app = read('src/App.tsx');
const records = read('src/views/RecordsView.tsx');
const reports = read('src/views/ReportsView.tsx');
const form = read('src/views/EmployeeForm.tsx');
const employees = read('src/views/EmployeesView.tsx');
const settings = read('src/views/CompanySettingsView.tsx');
const catalog = read('src/lib/incident-catalog.ts');
const billing = read('src/components/BillingPanel.tsx');
const platform = read('src/views/PlatformAdminView.tsx');
const config = read('supabase/config.toml');

test('menu goes from 11 screens to 7', () => {
  for (const label of ['Resumen', 'Registros', 'Incidencias', 'Horarios', 'Reportes', 'Empleados', 'Configuración']) {
    assert.match(app, new RegExp(`label: "${label}"`), label);
  }
  for (const label of ['Registros irregulares', 'Ausencias', 'Horas extras', 'Aclaraciones']) {
    assert.doesNotMatch(app, new RegExp(`label: "${label}"`), label);
  }
  assert.doesNotMatch(app, /AbsencesView|CompanyAudit/);
});

test('removed screens and functions are gone from the repo', () => {
  for (const path of [
    'src/views/AbsencesView.tsx',
    'src/views/WhatsAppSetupView.tsx',
    'src/components/ManualBillingAdmin.tsx',
    'supabase/functions/daily-report-email/index.ts',
    'src/views/CompanyAudit.tsx',
    'src/components/WhatsAppDeliveryStatus.tsx',
  ]) {
    assert.equal(existsSync(new URL(`../${path}`, import.meta.url)), false, path);
  }
  assert.doesNotMatch(config, /daily-report-email/);
});

test('irregular records and overtime live as filters in their parent screen', () => {
  assert.match(records, /Solo registros irregulares/);
  assert.match(records, /irregularIds/);
  assert.match(reports, /setShowOvertime/);
  assert.match(reports, /'Horas extras'/);
});

test('worker clarification panel stays in Records', () => {
  assert.match(records, /WorkerRecordRequestsPanel/);
});

test('simulations mode is gone from Records', () => {
  assert.doesNotMatch(records, /simulaciones históricas/);
  assert.match(records, /\.eq\('is_demo',false\)/);
});

test('employee form no longer asks PIN, Jornada or Modalidad', () => {
  assert.doesNotMatch(form, /label="PIN de checador"/);
  assert.doesNotMatch(form, /label="Jornada"/);
  assert.doesNotMatch(form, /label="Modalidad"/);
  // CURP y activos se quedan; el PIN guardado no se borra.
  assert.match(form, /label="CURP"/);
  assert.match(form, /"Activos asignados"/);
  assert.match(form, /pin: employee\?\.pin \?\? "0000"/);
  assert.doesNotMatch(employees, /Nombre,Puesto,WhatsApp,PIN,Estado/);
});

test('settings keeps company code, drops delivery diagnostic, company history, Meta guide and daily email', () => {
  assert.match(settings, /CompanyWhatsAppCode/);
  assert.doesNotMatch(settings, /WhatsAppDeliveryStatus|Mensajes que no pudieron entregarse|Actualizar diagnóstico/);
  assert.doesNotMatch(settings, /CompanyAudit|Historial de cambios de la empresa/);
  assert.doesNotMatch(settings, /WhatsAppSetupView/);
  assert.doesNotMatch(settings, /daily_report_email_settings/);
  assert.doesNotMatch(settings, /Resumen diario por correo/);
  // Festivos rescatados de Ausencias, cortitos en Configuración.
  assert.match(settings, /organization_holidays/);
  assert.match(settings, /Días festivos/);
  // Datos del patrón se quedan.
  assert.match(settings, /Razón social/);
  assert.match(settings, /Registro patronal ante el IMSS/);
});

test('incident catalog drops HE1-HE5 and CAST, keeps the rest', () => {
  assert.doesNotMatch(catalog, /"HE[1-5]"/);
  assert.doesNotMatch(catalog, /"CAST"/);
  assert.match(catalog, /"VAC"/);
  assert.match(catalog, /"FINJ"/);
});

test('manual SPEI is gone, Mercado Pago checkout stays', () => {
  assert.doesNotMatch(billing, /spei/i);
  assert.doesNotMatch(platform, /ManualBillingAdmin|SpeiBankSettings|SpeiPaymentForm|SpeiRequestsAdmin/);
  assert.match(billing, /billing-checkout/);
  assert.match(billing, /data\?\.url/);
});

test('formal register exports stay', () => {
  assert.match(reports, /Exportar registro por centro CSV/);
  assert.match(reports, /Exportar registro por centro JSON/);
  assert.match(reports, /Exportar registro por centro PDF/);
});
