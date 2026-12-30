import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const landing = readFileSync(new URL('../src/views/LandingView.tsx', import.meta.url), 'utf8');
const landingCss = readFileSync(new URL('../src/views/landing.css', import.meta.url), 'utf8');

test('botón flotante abre el chatbot en pestaña nueva', () => {
  assert.match(landing, /chkdor-chatbot-button/);
  assert.match(landing, /Pregúntale a CHKDor/);
  assert.match(landing, /https:\/\/muse\.ai\/s\/chatbot-chkdor-xjz75x08kxw2sr\/0e-TPJtYNxV0tpFgLuWsPZL8cU3UCyhqCVI5zZAP85U/);
  assert.match(landing, /target="_blank" rel="noopener noreferrer"/);
  assert.match(landingCss, /\.chkdor-chatbot-button \{ position:fixed;/);
});

test('la landing conserva login y demo por WhatsApp', () => {
  assert.match(landing, /href="\/login">Iniciar sesión/);
  assert.match(landing, /https:\/\/wa\.me\/525540189739/);
});
