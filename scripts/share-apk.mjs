// Shares MaxChat.apk with phones on the same Wi-Fi. Serves one page and that one file, nothing else.
import http from 'node:http';
import os from 'node:os';
import { createReadStream, statSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url), apk = fileURLToPath(new URL('MaxChat.apk', root)), port = Number(process.argv[3]) || 8090;
const ip = process.argv[2] || Object.entries(os.networkInterfaces()).filter(([n]) => /wi-?fi|wlan/i.test(n)).flatMap(([, a]) => a).find((a) => a.family === 'IPv4')?.address;
if (!ip) { console.error('No Wi-Fi address found. Connect to Wi-Fi and try again.'); process.exit(1); }
const icon = readFileSync(new URL('android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png', root)).toString('base64');
const page = () => `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Get MaxChat</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(120% 70% at 50% 0,#5a2a14,#170f10 70%);color:#fff;font:16px/1.5 system-ui,sans-serif}main{width:min(340px,calc(100% - 48px));text-align:center;padding:32px 0}img{width:112px;border-radius:28px}h1{margin:16px 0 4px;font-size:30px}p{margin:0 0 24px;color:#e2cfc8}a{display:block;padding:16px;border-radius:999px;background:#c2410c;color:#fff;font-weight:650;text-decoration:none}ol{text-align:left;margin:28px 0 0;padding-left:20px;color:#e2cfc8}li{margin:8px 0}</style>
<main><img src="data:image/png;base64,${icon}" alt=""><h1>MaxChat</h1><p>Version 3.1, ${(statSync(apk).size / 1048576).toFixed(1)} MB</p><a href="/MaxChat.apk">Download for Android</a>
<ol><li>Already on version 2? Keep it, this installs over it. Only the very first MaxChat has to be uninstalled.</li><li>Open the downloaded file and allow installs from your browser when Android asks.</li><li>Tap Install.</li></ol></main></html>`;
http.createServer((q, r) => {
  const path = q.url.split('?')[0]; if (!['GET', 'HEAD'].includes(q.method)) { r.writeHead(405).end(); return; }
  if (path === '/') { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(page()); return; }
  if (path === '/MaxChat.apk') {
    r.writeHead(200, { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Length': statSync(apk).size, 'Content-Disposition': 'attachment; filename="MaxChat.apk"', 'Cache-Control': 'no-store' });
    if (q.method === 'HEAD') r.end(); else createReadStream(apk).pipe(r); console.log(new Date().toLocaleTimeString(), 'download from', q.socket.remoteAddress); return;
  }
  r.writeHead(404).end('Not found');
}).listen(port, ip, () => console.log(`http://${ip}:${port}`));
