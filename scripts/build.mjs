// Build script using esbuild.
//   node scripts/build.mjs          -> production build into dist/
//   node scripts/build.mjs --serve  -> dev server with live rebuild on http://localhost:5173
//
// dist/index.html loads app.js + app.css.
// dist/standalone.html has everything inlined in one file (easy to share or host anywhere).
import * as esbuild from 'esbuild';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const serve = process.argv.includes('--serve');

const options = {
  entryPoints: { app: 'src/main.tsx' },
  bundle: true,
  outdir: 'dist',
  format: 'esm',
  target: 'es2020',
  jsx: 'automatic',
  minify: !serve,
  sourcemap: serve,
  define: { 'process.env.NODE_ENV': serve ? '"development"' : '"production"' },
  logLevel: 'info',
};

await mkdir('dist', { recursive: true });
await copyFile('index.html', 'dist/index.html');

if (serve) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: 'dist', port: 5173 });
  console.log(`Dev server: http://localhost:${port}`);
} else {
  await esbuild.build(options);
  const [html, js, css] = await Promise.all([
    readFile('index.html', 'utf8'),
    readFile('dist/app.js', 'utf8'),
    readFile('dist/app.css', 'utf8'),
  ]);
  const standalone = html
    .replace('<link rel="stylesheet" href="./app.css" />', () => `<style>\n${css}\n</style>`)
    .replace('<script type="module" src="./app.js"></script>', () => `<script type="module">\n${js}\n</script>`);
  await writeFile('dist/standalone.html', standalone);
  console.log('Wrote dist/index.html, dist/app.js, dist/app.css, dist/standalone.html');
}
