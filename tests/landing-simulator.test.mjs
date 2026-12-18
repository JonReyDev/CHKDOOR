import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const landing = readFileSync(new URL('../src/views/LandingView.tsx', import.meta.url), 'utf8');
const pricing = readFileSync(new URL('../src/components/PricingSection.tsx', import.meta.url), 'utf8');

test('landing muestra precio oficial y demo por WhatsApp', () => {
  assert.match(landing, /\$249 MXN al mes/);
  assert.match(landing, /\$29 MXN al mes/);
  assert.match(pricing, />249</);
  assert.match(landing, /https:\/\/wa\.me\/525540189739/);
  assert.match(landing, /Pedir demo por WhatsApp/);
});

test('landing sin ubicación ni GPS (sin ubi)', () => {
  assert.doesNotMatch(landing.toLowerCase(), /ubicaci|gps|geolocal/);
});

test('simulador cubre entrada, comida, regreso, MIS REGISTROS y salida', () => {
  for (const cmd of ['ENTRADA', 'COMIDA', 'REGRESO', 'MIS REGISTROS', 'SALIDA']) {
    assert.match(landing, new RegExp(`send: '${cmd}'`));
  }
  assert.match(landing, /Ver como jefe/);
  assert.match(landing, /CSV, JSON y PDF/);
  assert.match(landing, /DATOS FICTICIOS/);
  assert.match(landing, /NO GUARDA DATOS/);
});

test('lenguaje legal honesto, sin prometer cumplimiento cerrado', () => {
  assert.match(landing, /Preparado para lo que piden/);
  assert.match(landing, /11 o más colaboradores/);
  assert.doesNotMatch(landing, /cumple la norma|100% conforme|garantiza el cumplimiento/i);
});
