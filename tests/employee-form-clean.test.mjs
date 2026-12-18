import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Registro limpio aprobado por Jony (17 dic 2026): datos de la ley +
// lo necesario para checar + opcional + activos. Sin pestañas de
// emergencia ni campos personalizados, y sin borrar datos guardados.
const form = readFileSync(new URL('../src/views/EmployeeForm.tsx', import.meta.url), 'utf8');

test('employee form asks CURP exactly once and full name in one field', () => {
  assert.equal(form.match(/label="CURP"/g)?.length, 1);
  assert.match(form, /label="Nombre completo"/);
  assert.doesNotMatch(form, /label="Apellido paterno"/);
  assert.doesNotMatch(form, /label="Segundo nombre"/);
});

test('employee form keeps only Registro and Activos tabs', () => {
  assert.match(form, /"Registro",\s*\n\s*"Activos",/);
  assert.doesNotMatch(form, /"Contactos de emergencia",/);
  assert.doesNotMatch(form, /"Campos personalizados",/);
  assert.match(form, /"Activos asignados"/);
});

test('employee form no longer asks fields the law does not require', () => {
  for (const label of [
    'Perfil de LinkedIn', 'Estado civil', '¿Tiene hijos?', 'Género',
    'Fecha de nacimiento', 'Nombre preferido', 'Correo personal',
    'Jefe directo', 'Tipo de contrato', 'Correo laboral',
    'DEMO / QA — Colaborador sintético',
  ]) {
    assert.doesNotMatch(form, new RegExp(`label="${label}"`), label);
  }
});

test('saved details are preserved, not wiped, when saving', () => {
  // mergeDetails sigue cargando lo guardado y el guardado reescribe
  // el objeto details completo.
  assert.match(form, /contactosEmergencia: Array\.isArray\(saved\.contactosEmergencia\)/);
  assert.match(form, /camposPersonalizados: Array\.isArray\(saved\.camposPersonalizados\)/);
  assert.match(form, /details: \{ \.\.\.details, legalAcknowledgements \}/);
  // El valor DEMO/QA existente se conserva aunque ya no se muestre.
  assert.match(form, /is_demo: demoEmployee/);
});
