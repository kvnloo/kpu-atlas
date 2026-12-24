// Builds dist/ for GitHub Pages / static hosting:
//   dist/index.html
//   dist/app.js
//   dist/app.css
//   dist/assets/{loom.glb, scene.json, activity.json, trace-data.json, kb.json}
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadKnowledge } from './content.mjs';

const root = new URL('..', import.meta.url);
const distDir = new URL('dist/', root);
const distAssets = new URL('dist/assets/', root);

const { items, edges, errors } = loadKnowledge(root);
if (errors.length) {
  console.error('Knowledge validation failed:\n' + errors.join('\n'));
  process.exit(1);
}

mkdirSync(distAssets, { recursive: true });

// Write curated public knowledge graph JSON
writeFileSync(
  new URL('kb.json', distAssets),
  JSON.stringify({ items, edges }),
  'utf8',
);

// Copy real kpu-sim static assets
for (const asset of ['loom.glb', 'scene.json', 'activity.json', 'trace-data.json']) {
  copyFileSync(new URL(`assets/${asset}`, root), new URL(asset, distAssets));
}

// Bundle JS (ESM) and CSS
await build({
  entryPoints: [new URL('src/main.js', root).pathname],
  outfile: new URL('app.js', distDir).pathname,
  bundle: true,
  minify: true,
  sourcemap: false,
  format: 'esm',
  target: 'es2022',
  logLevel: 'warning',
});

await build({
  entryPoints: [new URL('src/styles/app.css', root).pathname],
  outfile: new URL('app.css', distDir).pathname,
  bundle: true,
  minify: true,
  sourcemap: false,
  logLevel: 'warning',
});

// Copy index.html + .nojekyll for GitHub Pages
writeFileSync(
  new URL('index.html', distDir),
  readFileSync(new URL('src/index.html', root), 'utf8'),
  'utf8',
);
writeFileSync(new URL('.nojekyll', distDir), '', 'utf8');

console.log(
  `Built kpu-atlas -> dist/ (${items.length} knowledge items, ${edges.length} wikilinks)`,
);
