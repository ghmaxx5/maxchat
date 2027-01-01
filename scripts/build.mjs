// Builds src/ into one self-contained page: www/index.html (used by the APK)
// and MaxChat.html (the double-click desktop copy).
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const test = process.env.MC_TEST === '1';
const js = await build({
  define: { __TEST_BUILD__: String(test) },
  entryPoints: ['src/js/main.js'], bundle: true, minify: true, write: false,
  format: 'iife', target: ['es2021', 'chrome87'], loader: { '.svg': 'text', '.webp': 'dataurl' }, legalComments: 'none',
});
const css = await build({
  entryPoints: ['src/styles.css'], bundle: true, minify: true, write: false,
  loader: { '.woff2': 'dataurl' }, target: ['chrome87'],
});
const html = (await readFile('src/index.html', 'utf8'))
  .replace('/*CSS*/', () => css.outputFiles[0].text)
  .replace('/*JS*/', () => js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));
if (test) { // goes straight into the separate test app, never into www/
  await mkdir('android/app/src/debug/assets/public', { recursive: true }); await writeFile('android/app/src/debug/assets/public/index.html', html);
  console.log('Built the test copy for the debug app'); process.exit();
}
await mkdir('www', { recursive: true });
await Promise.all([writeFile('www/index.html', html), writeFile('MaxChat.html', html)]);
console.log(`Built www/index.html and MaxChat.html (${Math.round(html.length / 1024)} KB)`);
