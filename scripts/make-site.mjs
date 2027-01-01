// Builds the download page into site/: node scripts/make-site.mjs
// The app itself is a GitHub release, so this page doesn't change with each new version.
import { readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
const at = (p) => new URL('../' + p, import.meta.url), URL_ = 'https://ghmaxx5.github.io/maxchat/', APK = 'https://github.com/ghmaxx5/maxchat/releases/latest/download/MaxChat.apk';
const size = (() => { try { return (statSync(at('MaxChat.apk')).size / 1048576).toFixed(1); } catch { return '3.2'; } })();
writeFileSync(at('site/index.html'), readFileSync(new URL('site.html', import.meta.url), 'utf8').replaceAll('{{URL}}', URL_).replaceAll('{{APK}}', APK).replaceAll('{{SIZE}}', size));
await build({ entryPoints: ['scripts/site3d.js'], bundle: true, minify: true, format: 'iife', target: 'es2020', outfile: 'site/app.js', legalComments: 'none', absWorkingDir: at('.').pathname.replace(/^\/([A-Za-z]:)/, '$1') });
console.log(`site/ is ready. The 3D part is ${(statSync(at('site/app.js')).size / 1024).toFixed(0)} KB.`);
