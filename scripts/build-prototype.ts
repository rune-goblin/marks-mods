// Bundles each folder of prototype/ into one self-contained page, so its feature can be previewed in
// a browser without Foundry. Writes a full document for opening locally and a bare fragment for
// publishing as an Artifact (the host adds the document skeleton). Run with `npm run prototype`.
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Rollup } from 'vite';

const repo = fileURLToPath(new URL('..', import.meta.url));
const out = join(repo, 'prototype/dist');
mkdirSync(out, { recursive: true });

for (const name of ['xp', 'influence']) {
  const source = join(repo, 'prototype', name);
  const result = (await build({
    configFile: false,
    logLevel: 'warn',
    plugins: [svelte({ configFile: join(repo, 'svelte.config.ts') })],
    resolve: { alias: { '@': join(repo, 'src') } },
    build: {
      write: false,
      minify: true,
      target: 'es2022',
      lib: { entry: join(source, 'main.ts'), formats: ['iife'], name: 'Prototype', cssFileName: 'style' },
    },
  })) as Rollup.RollupOutput | Rollup.RollupOutput[];

  const outputs = (Array.isArray(result) ? result : [result]).flatMap((o) => o.output);
  const chunk = outputs.find((file): file is Rollup.OutputChunk => file.type === 'chunk');
  if (!chunk) throw new Error(`build-prototype: no JS chunk produced for ${name}`);
  const css = outputs.flatMap((file) => (file.type === 'asset' && file.fileName.endsWith('.css') ? [String(file.source)] : [])).join('\n');

  // A literal `</script>` inside the bundle would close the inline tag early.
  const code = chunk.code.replaceAll('</script', '<\\/script');
  const page = readFileSync(join(source, 'page.html'), 'utf8')
    .replace('/*CSS*/', () => css)
    .replace('/*APP*/', () => code);

  writeFileSync(join(out, `${name}-artifact.html`), page);
  writeFileSync(
    join(out, `${name}.html`),
    `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<style>body{margin:0}[hidden]{display:none!important}</style>\n</head>\n<body>\n${page}\n</body>\n</html>\n`,
  );
  console.log(`build-prototype: wrote ${join('prototype/dist', `${name}.html`)} (${Math.round(page.length / 1024)} KB)`);
}
