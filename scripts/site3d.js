// The moving part of the download page: one phone in front of an eclipse. Scrolling turns the phone, changes its screen and moves the moon.
import { AmbientLight, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, DataTexture, DirectionalLight, ExtrudeGeometry, Group, LinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, PointsMaterial, RepeatWrapping, Scene, ShaderMaterial, Shape, ShapeGeometry, SRGBColorSpace, TextureLoader, Vector2, WebGLRenderer, AdditiveBlending } from 'three';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, secs = [...document.querySelectorAll('[data-shot]')], TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, ease = (k) => k * k * k * (k * (k * 6 - 15) + 10), bump = (x) => ease(clamp(1 - Math.abs(x) * 2.1));
const rect = (w, h, r) => { const s = new Shape(), x = w / 2, y = h / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return s; };
const flat = (w, h, r) => { const g = new ShapeGeometry(rect(w, h, r), 14), p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / w + 0.5; uv[i * 2 + 1] = p.getY(i) / h + 0.5; } g.setAttribute('uv', new BufferAttribute(uv, 2)); return g; };

// Soft noise that repeats, drawn once: the glow reads it instead of working it out for every dot on the screen.
function fog() {
  const N = 256, G = 32, grid = Array.from({ length: G * G }, () => Math.random()), px = new Uint8Array(N * N * 4), s = (k) => k * k * (3 - 2 * k);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x * G / N, v = y * G / N, i = u | 0, j = v | 0, a = s(u - i), b = s(v - j), g = (m, n) => grid[((j + n) % G) * G + (i + m) % G], k = (y * N + x) * 4; px[k] = px[k + 1] = px[k + 2] = 255 * mix(mix(g(0, 0), g(1, 0), a), mix(g(0, 1), g(1, 1), a), b); px[k + 3] = 255; }
  const t = new DataTexture(px, N, N); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; return t;
}

function start() {
  const canvas = document.getElementById('stage'), gl = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const scene = new Scene(), cam = new PerspectiveCamera(26, 1, 0.1, 80), SH = 10; cam.position.z = SH / 2 / Math.tan(13 * Math.PI / 180);
  let dpr = Math.min(devicePixelRatio || 1, 1.75), W = 1, H = 1, wide = false, vw = 10;

  // ---- the eclipse
  const sky = new ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { asp: { value: 1 }, c: { value: new Vector2() }, r: { value: 0.3 }, moon: { value: new Vector2() }, t: { value: 0 }, dim: { value: 1 }, fog: { value: fog() } },
    vertexShader: 'varying vec2 v; void main(){ v = position.xy; gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: `precision highp float; varying vec2 v; uniform sampler2D fog; uniform float asp, r, t, dim; uniform vec2 c, moon;
      float h(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){ vec2 p = vec2(v.x * asp, v.y) - c; float d = length(p), q = d / r; vec2 e = p / max(d, 1e-4);
        float a = atan(e.y, e.x) / 6.2831853, ray = texture2D(fog, vec2(a, t * .006)).r * .6 + texture2D(fog, vec2(a * 2., .37 + t * .009 + q * .02)).r * .4;
        float m = length(p - moon * r) / (r * 1.015), open = clamp(length(moon) * 1.1, 0., 1.);
        float corona = pow(1. / max(q, .92), mix(5.2, 2.5, ray)) * (.35 + .75 * ray);
        float px = 1.6 / (r * 420.), sun = 1. - smoothstep(1. - px, 1. + px, q), dark = 1. - smoothstep(1. - px, 1. + px, m);
        vec3 col = vec3(.052, .024, .019) + vec3(.07, .026, .012) * exp(-d * 1.1);
        col += vec3(1., .40, .13) * corona * mix(.62, .8, open) * smoothstep(.9, 1., q) + vec3(1., .70, .42) * pow(1. / max(q, 1.), 9.) * .55 * smoothstep(.96, 1., q);
        col = mix(col, vec3(1., .80, .56) + .2 * ray, sun); col += vec3(1., .5, .2) * .25 * open * exp(-q * 1.6);
        // The moon covers the sun and everything right in front of it.
        vec3 night = vec3(.022, .012, .012) + vec3(.55, .2, .07) * pow(clamp(m, 0., 1.), 16.) * .35; col = mix(col, night, dark);
        // The last bead of sunlight.
        vec2 bead = c * 0. - normalize(moon + vec2(1e-3, 0.)) * r; float b = length(p - bead) / r; col += vec3(1., .86, .68) * .02 / (b * b + .012) * smoothstep(.34, .06, length(moon)) * smoothstep(.0, .05, length(moon));
        col *= dim; gl_FragColor = vec4(pow(col / (1. + col * .28), vec3(.92)) + (h(vec3(gl_FragCoord.xy, 1.)) - .5) / 255., 1.); }` });
  const back = new Mesh(new PlaneGeometry(2, 2), sky); back.frustumCulled = false; back.renderOrder = -10; scene.add(back);

  // ---- light: a warm sun behind, a soft window in front, and something for the metal to reflect
  const room = new Scene(), lamp = (c, k, w, h, x, y, z) => { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: c, side: 2 })); m.material.color.multiplyScalar(k); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  lamp('#ff7a35', 9, 5, 9, -7, 2, -3); lamp('#ffd0a8', 6, 3, 9, 7, 1, 2); lamp('#ffffff', 3.2, 8, 2, 0, 8, 3); lamp('#a33a12', 2, 12, 6, 0, -8, 0);
  scene.environment = new PMREMGenerator(gl).fromScene(room, 0.03).texture; scene.add(new AmbientLight('#ffe3d0', 0.6)); const key = new DirectionalLight('#fff1e4', 1.6); key.position.set(3, 5, 9); scene.add(key);

  // ---- the phone. Its screen is 1 wide and 2.25 high.
  const phone = new Group(), spin = new Group(); phone.add(spin); scene.add(phone); const PH = 1621 / 720;
  const metal = new MeshStandardMaterial({ color: '#4a342b', metalness: 1, roughness: 0.27 }), glass = new MeshStandardMaterial({ color: '#150d0b', metalness: 0.55, roughness: 0.2 });
  const body = new ExtrudeGeometry(rect(1.05, PH + 0.05, 0.15), { depth: 0.066, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.018, bevelSegments: 5, curveSegments: 18 }); body.translate(0, 0, -0.033); spin.add(new Mesh(body, metal));
  const put = (geo, mat, x, y, z, ry = 0) => { const m = new Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; spin.add(m); return m; };
  put(flat(1.052, PH + 0.052, 0.15), new MeshBasicMaterial({ color: '#050303' }), 0, 0, 0.0515);
  const lit = new MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), screen = put(flat(1, PH, 0.125), lit, 0, 0, 0.0525);
  put(flat(1.05, PH + 0.05, 0.15), glass, 0, 0, -0.0515, Math.PI);
  put(new BoxGeometry(0.014, 0.2, 0.03), metal, 0.547, 0.42, 0); put(new BoxGeometry(0.014, 0.36, 0.03), metal, 0.547, 0.78, 0);
  for (const y of [0.9, 0.66]) { const rim = put(new CylinderGeometry(0.1, 0.105, 0.035, 36), metal, 0.34, y, -0.062), eye = put(new CylinderGeometry(0.07, 0.07, 0.037, 36), glass, 0.34, y, -0.064); rim.rotation.x = eye.rotation.x = Math.PI / 2; }
  const load = new TextureLoader(), tex = (u, then) => load.load(u, (t) => { t.colorSpace = SRGBColorSpace; t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy()); then?.(t); dirty = true; });
  const shots = []; secs.forEach((s, i) => { const u = s.dataset.shot; if (u) shots[i] = tex(u, () => { if (i === 0) document.body.classList.add('on'); }); });
  const logo = new MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false }); tex('ring.webp', (t) => { logo.map = t; logo.needsUpdate = true; }); put(new PlaneGeometry(0.66, 0.66), logo, 0, -0.12, -0.053, Math.PI);

  // ---- chat bubbles, solid enough to cast a shape when they turn
  const bubbles = [];
  const bubble = (at, text, me, pos, tilt) => {
    const c = document.createElement('canvas'), x = c.getContext('2d'), F = '600 64px Jakarta, system-ui, sans-serif'; x.font = F; const w = Math.ceil(x.measureText(text).width) + 104, h = 144; c.width = w; c.height = h; x.font = F; x.textBaseline = 'middle'; x.fillStyle = me ? '#fff' : '#231512'; x.fillText(text, 52, h / 2 + 4);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; const k = 0.62 / h, bw = w * k, bh = h * k, g = new Group();
    const ge = new ExtrudeGeometry(rect(bw, bh, bh * 0.44), { depth: 0.09, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 4, curveSegments: 12 }); ge.translate(0, 0, -0.045);
    g.add(new Mesh(ge, new MeshStandardMaterial({ color: me ? '#d8460f' : '#fff4ec', roughness: 0.42, metalness: 0.05, envMapIntensity: 0.55 })));
    const face = new Mesh(new PlaneGeometry(bw, bh), new MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false })); face.position.z = 0.078; g.add(face); scene.add(g); bubbles.push({ g, at, pos, tilt, w: bw, seed: bubbles.length * 1.7 });
  };
  const talk = () => { bubble(0, 'Goa kab chalein?', false, [-0.66, 0.24, 1.2], 0.25); bubble(0, 'Next month pakka 😂', true, [0.6, -0.2, 1.5], -0.2); bubble(1, 'Beach jeet gaya! 🌴', false, [-0.5, 0.36, 1.3], 0.22); bubble(2, 'Number nahi, MID le.', true, [0.5, -0.16, 1.4], -0.22); bubble(3, 'Arre, tujhe yaad tha?', false, [-0.55, 0.3, 1.3], 0.24); bubble(4, 'Camera toh on kar!', true, [0.5, 0.3, 1.3], -0.24); dirty = true; };
  (document.fonts?.load('600 64px Jakarta') || Promise.resolve()).then(talk, talk);

  // ---- embers
  const N = 170, pts = new Float32Array(N * 3); for (let i = 0; i < N; i++) { pts[i * 3] = (Math.random() - 0.5) * 24; pts[i * 3 + 1] = (Math.random() - 0.5) * 16; pts[i * 3 + 2] = Math.random() * 12 - 8; }
  const dust = new BufferGeometry(); dust.setAttribute('position', new BufferAttribute(pts, 3)); const embers = new Points(dust, new PointsMaterial({ color: '#ffae78', size: 0.045, transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false })); scene.add(embers);

  // ---- where everything stands at each section. ry is in turns, so the phone always shows its back while the screen changes.
  const last = secs.length - 1, pose = (i) => { const s = i % 2 ? -1 : 1, t = calm ? 0 : Math.min(i, last) + (i >= last ? -0.5 : 0);
    if (i > last) return { x: wide ? 5 : 0, y: 12, k: wide ? 3 : 2.4, rx: 0.3, ry: (calm ? 0.5 : last + 0.5) * TAU, rz: 0.2 };
    return { x: wide ? s * vw * 0.2 : 0, y: wide ? 0 : SH * 0.145, k: wide ? 3.35 : Math.min(2.5, vw * 0.52), rx: -0.06, ry: (i === last && calm ? Math.PI : t * TAU) - s * (i === last ? 0.25 : 0.42), rz: s * (wide ? -0.05 : -0.035) }; };
  const moons = [[0.62, 0.34], [0.46, 0.2], [0.32, 0.1], [0.2, 0.05], [0.1, 0.02], [0, 0], [-0.1, 0.1]];
  let tp = 0, p = 0, dirty = true, px = 0, py = 0, qx = 0, qy = 0, turn = 0, vturn = 0;
  const read = () => { const y = scrollY + H / 2; let i = 0; const mids = secs.map((s) => s.offsetTop + s.offsetHeight / 2); while (i < last && y > mids[i + 1]) i++; const a = mids[i], b = i < last ? mids[i + 1] : secs[last].offsetTop + secs[last].offsetHeight + H * 0.5; tp = clamp(i + clamp((y - a) / (b - a)), 0, last + 1); dirty = true; };
  const size = () => { W = canvas.clientWidth; H = canvas.clientHeight; wide = W > 820; cam.aspect = W / H; cam.updateProjectionMatrix(); vw = SH * cam.aspect; gl.setPixelRatio(dpr); gl.setSize(W, H, false); sky.uniforms.asp.value = W / H; read(); };
  addEventListener('resize', size); addEventListener('scroll', read, { passive: true }); new ResizeObserver(read).observe(document.body);
  addEventListener('pointermove', (e) => { px = e.clientX / W - 0.5; py = e.clientY / H - 0.5; if (grab !== null) { vturn = (e.clientX - grab) * 0.011; turn += vturn; grab = e.clientX; } });
  // Drag the phone to turn it. Scrolling up and down stays the page's.
  let grab = null; const hit = document.getElementById('grab'); hit?.addEventListener('pointerdown', (e) => { grab = e.clientX; hit.setPointerCapture?.(e.pointerId); }); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { grab = null; });

  let was = performance.now(), slow = 0, seen = 0, cut = 0, kept = false; const sharp = dpr;
  const frame = (now) => {
    requestAnimationFrame(frame); if (document.hidden) { was = now; return; } const dt = Math.min(0.05, (now - was) / 1000), raw = now - was; was = now; if (calm && !dirty && Math.abs(tp - p) < 1e-4) return; dirty = false;
    // A phone that can't keep up gets a softer picture instead of a jerky one.
    if (!kept && ++seen > 30 && raw < 200) {
      slow = slow * 0.95 + raw * 0.05;
      // Softer but no faster means the screen itself is the limit, so go back to sharp and stay there.
      if (cut && seen > 110) { if (slow > cut * 0.88) { dpr = sharp; kept = true; size(); } cut = 0; }
      else if (!cut && slow > 24 && dpr > 0.9) { cut = slow; dpr = Math.max(0.9, dpr * 0.75); seen = 0; size(); }
    }
    p += (tp - p) * (calm ? 1 : 1 - Math.exp(-dt * 7)); qx += (px - qx) * 0.06; qy += (py - qy) * 0.06; if (grab === null) { vturn *= 0.94; turn += vturn; turn *= 0.955; }
    const i = Math.floor(Math.min(p, last + 0.999)), f = p - i, a = pose(i), b = pose(i + 1), e = ease(clamp((f - 0.14) / 0.72)), t = calm ? 0 : now / 1000, near = f < 0.5 ? i : Math.min(last, i + 1);
    phone.position.set(mix(a.x, b.x, e), mix(a.y, b.y, e) + Math.sin(t * 0.9) * 0.07, 0); phone.scale.setScalar(mix(a.k, b.k, e) * (1 - 0.1 * Math.sin(Math.PI * e)));
    spin.rotation.set(mix(a.rx, b.rx, e) + qy * 0.25, mix(a.ry, b.ry, e) + qx * 0.4 + turn + Math.sin(t * 0.6) * 0.05, mix(a.rz, b.rz, e));
    const s = shots[near]; if (s?.image && lit.map !== s) { const first = !lit.map; lit.map = s; if (first) lit.needsUpdate = true; } screen.visible = !!lit.map;
    const m0 = moons[Math.min(i, moons.length - 1)], m1 = moons[Math.min(i + 1, moons.length - 1)], u = sky.uniforms; u.moon.value.set(mix(m0[0], m1[0], f), mix(m0[1], m1[1], f)); u.t.value = t;
    u.c.value.set(wide ? phone.position.x / SH * 2 * (p > last ? 1 - e : 1) : 0, wide ? 0.05 : 0.29); u.r.value = wide ? 0.62 : Math.min(0.62, W / H * 0.86); u.dim.value = p > last ? 1 - 0.62 * e : 1;
    for (const o of bubbles) { const k = bump(p - o.at); o.g.visible = k > 0.002; if (!o.g.visible) continue; const sc = (wide ? 1 : Math.min(0.8, vw * 0.165)) * k, room2 = vw / 2 - o.w * sc / 2 - 0.25, sp = wide ? 2.9 : 9, way = p - o.at;
      o.g.position.set(clamp(phone.position.x * (wide ? 1 : 0) + o.pos[0] * sp, -room2, room2), phone.position.y + o.pos[1] * phone.scale.x * 2 + Math.sin(t * 1.1 + o.seed) * 0.1 - way * 3.4, o.pos[2]); o.g.rotation.set(qy * 0.3 - way * 0.8, o.tilt + qx * 0.5 + Math.sin(t * 0.7 + o.seed) * 0.07, 0); o.g.scale.setScalar(sc); }
    embers.position.y = (p * 1.7 + t * 0.08) % 3; embers.rotation.y = qx * 0.12; gl.render(scene, cam);
  };
  size(); p = tp; requestAnimationFrame(frame);
  canvas.addEventListener('webglcontextlost', () => document.body.classList.remove('on', 'three'));
}
try { const c = document.createElement('canvas'); if (!(c.getContext('webgl2'))) throw 0; document.body.classList.add('three'); start(); } catch (e) { document.body.classList.remove('three'); console.warn('3D is off', e); }
