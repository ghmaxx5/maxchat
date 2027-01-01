// Fills site/ with the current app and version: node scripts/make-site.mjs
import { copyFileSync, readFileSync, statSync, writeFileSync } from 'node:fs';
const at = (p) => new URL('../' + p, import.meta.url), version = readFileSync(at('android/app/build.gradle'), 'utf8').match(/versionName\s+"([^"]+)"/)[1];
copyFileSync(at('MaxChat.apk'), at('site/MaxChat.apk'));
writeFileSync(at('site/index.html'), readFileSync(new URL('site.html', import.meta.url), 'utf8').replace('{{VERSION}}', version).replace('{{SIZE}}', (statSync(at('MaxChat.apk')).size / 1048576).toFixed(1)));
console.log(`site/ is ready with version ${version}`);
