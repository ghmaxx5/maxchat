// Loads firestore.rules into the running local emulator.
import { readFileSync } from 'node:fs';
const r = await fetch('http://127.0.0.1:8080/emulator/v1/projects/your-project-id:securityRules', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'security.rules', content: readFileSync('firestore.rules', 'utf8') }] } }) });
console.log(r.ok ? 'Rules loaded' : await r.text());
