import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';

// Public homepage is crawlable without JS. Other application routes use an
// unrendered, noindex shell; the signed-in application still runs client-side.
const catalog = await readFile('public/ai-catalog.json', 'utf8');
await mkdir('dist/.well-known', { recursive: true });
await writeFile('dist/.well-known/ard.json', catalog);
await writeFile('dist/.well-known/ai-catalog.json', catalog);
const html = await readFile('dist/index.html', 'utf8');
let app = html.replace(/<link rel="canonical"[^>]*\/>/, '').replace(/<meta property="og:[^>]*\/>/g, '');
app = app.replace('</head>', '<meta name="robots" content="noindex, follow" /></head>');
await writeFile('dist/app.html', app);
const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { default: LandingView } = await server.ssrLoadModule('/src/views/LandingView.tsx');
  const markup = renderToString(React.createElement(LandingView));
  const words = markup.replace(/<svg\b[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[^;]+;/g, ' ').split(/\s+/).filter(Boolean).length;
  if ((markup.match(/<h1\b/g) ?? []).length !== 1) throw new Error('La portada debe tener exactamente un H1.');
  if (words < 500) throw new Error(`Contenido insuficiente: ${words} palabras.`);
  await writeFile('dist/index.html', html.replace('<div id="root"></div>', `<div id="root">${markup}</div>`));
  console.log(`Portada prerenderizada: ${words} palabras; un H1. Aplicación conservada en app.html.`);
} finally {
  await server.close();
}
