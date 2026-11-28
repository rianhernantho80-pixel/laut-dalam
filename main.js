import * as THREE from './lib/three.module.js';
import * as T from './toon.js';
import * as P from './paint.js';
import { SHOTS, TOTAL, shotAt, camAt, dofAt, LIGHTS, lightFor, actorsAt, worldAt, fxAt } from './story.js';

const W = 1080, H = 1920;
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, W / H, 0.08, 1500);
const rx = (a) => a * Math.PI / 180;

// ---------- materials ----------
const grad = (() => { const d = new Uint8Array([90, 90, 90, 255, 255, 255, 255, 255]); const t = new THREE.DataTexture(d, 2, 1); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })();
const toon = (opts) => new THREE.MeshToonMaterial({ gradientMap: grad, ...opts });
const texM = (c, rx_ = 1, ry_ = 1, color = '#ffffff') => toon({ map: P.tex(c, rx_, ry_), color });
const M = {
  plank: texM(P.planks(1), 1, 6), beam: texM(P.beam(2), 1, 2), beamDark: texM(P.beam(3, [28, 36, 30]), 1, 2),
  rot: texM(P.rotten(4), 1, 1), rotB: texM(P.rotten(14), 1, 1),
  stone: texM(P.stone(4), 1, 1), stoneMoss: texM(P.mossy(P.stone(4), 5, 1.2), 1, 1),
  grass: texM(P.grass(6), 40, 40), dirt: texM(P.dirt(7), 6, 30), plaster: texM(P.plaster(8), 1, 1), plaster2: texM(P.plaster(18, 28), 1, 1),
  roof: texM(P.roof(9), 2, 2), marble: texM(P.marble(10), 1, 1), marbleTop: toon({ color: '#ece2cf' }),
  trunk: toon({ color: '#6a4a32' }), cypress: toon({ color: '#3f6b36' }), pine: toon({ color: '#5c8a3c' }), bush: toon({ color: '#6c9a42' }),
  hill: toon({ color: '#7aa64c' }), hillFar: toon({ color: '#86ad60' }), mount: toon({ color: '#8fa7b8' }), snow: toon({ color: '#f4f6fa' }),
  iron: toon({ color: '#5c5a57' }), bronze: toon({ color: '#b08a4a' }), wood: toon({ color: '#7a5434' }), door: toon({ color: '#5a3a24' }),
  window: toon({ color: '#2b2430' }), red: toon({ color: '#b8282b' }),
};
M.banner = new THREE.MeshToonMaterial({ gradientMap: grad, map: P.tex(P.banner()), alphaTest: 0.5, side: THREE.DoubleSide });
// helmet
const helmetIn = P.tex(P.helmetInside()); helmetIn.wrapS = helmetIn.wrapT = THREE.ClampToEdgeWrapping;
M.helmIn = new THREE.MeshToonMaterial({ gradientMap: grad, map: helmetIn, side: THREE.BackSide });
M.helmOut = toon({ color: '#8f8a7e' });

// ---------- ink / normal-depth contract ----------
const NOINK = 'noink'; // userData flag: never outlined (cards, fx, water handled specially)
const ndMat = new THREE.ShaderMaterial({
  vertexShader: `varying vec3 vN; varying float vD; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vD = -mv.z; gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `varying vec3 vN; varying float vD; void main(){ vec3 n = normalize(vN); if(!gl_FrontFacing) n = -n; gl_FragColor = vec4(n*.5+.5, vD); }`,
  side: THREE.DoubleSide,
});
const cardNd = (map) => new THREE.ShaderMaterial({
  uniforms: { map: { value: map } },
  vertexShader: `varying vec2 vUv; varying float vD; void main(){ vUv=uv; vec4 mv = modelViewMatrix*vec4(position,1.); vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying float vD; void main(){ if(texture2D(map,vUv).a<.5) discard; gl_FragColor=vec4(0.,0.,0.,vD); }`,
  side: THREE.DoubleSide,
});
const waterNd = new THREE.ShaderMaterial({
  vertexShader: `varying float vD; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `varying float vD; void main(){ gl_FragColor=vec4(.5,1.,.5,vD); }`,
});

// ---------- helpers ----------
const add = (geo, mat, x = 0, y = 0, z = 0, parent = scene, opts = {}) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = opts.cast ?? true; m.receiveShadow = true; parent.add(m); return m;
};
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const uvScale = (geo, su, sv) => { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return geo; };
/** box with world-scaled UVs per face (texel density 1 tile per `t` metres) */
const tbox = (w, h, d, t = 2) => {
  const g = box(w, h, d), uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / t, uv.getY(i) * dims[f][1] / t); }
  return g;
};

// ---------- sky ----------
const skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, sunSize: { value: 0 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), new THREE.ShaderMaterial({
  uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform vec3 top, hor, sunDir, sunCol; uniform float sunSize; varying vec3 vP;
    void main(){ float h = clamp(vP.y,0.,1.); vec3 c = mix(hor, top, pow(h, .55)); if(vP.y<0.) c = hor;
      float s = dot(normalize(vP), normalize(sunDir)); c += sunCol * (smoothstep(1.-sunSize, 1.-sunSize*.6, s) + .35*pow(max(s,0.), 24.)*step(.001,sunSize));
      gl_FragColor = vec4(c,1.); }`,
}));
sky.userData.sky = true; scene.add(sky);

// ---------- lights ----------
const hemi = new THREE.HemisphereLight('#ffffff', '#ffffff', 1); scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffffff', 2); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2;
scene.add(sun); scene.add(sun.target);
scene.fog = new THREE.Fog('#ffffff', 40, 600);

// ---------- world: deep sea ----------
const DECK = 0;
const waterU = { t: { value: 0 }, deep: { value: new THREE.Color('#2f6f8f') }, shal: { value: new THREE.Color('#5fa8bf') }, glint: { value: new THREE.Color('#e9f6ff') } }; // kept for applyLight()
const world = new THREE.Group(); scene.add(world);
const A = new THREE.Group(); world.add(A);            // open water + deep-floor patch, units = metres, y = -depth
const B = new THREE.Group(); B.position.x = 20000; world.add(B); // Mariana trench diorama, 1 unit = 100 m (parked far away)
const FLOOR = -10935;
const clouds = [];
const skip = (m) => { m.userData.ndSkip = true; return m; };
const radialTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const glowMat = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, fog: false, ...o });

// sea surface seen from below + god rays
const surf = skip(new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshBasicMaterial({ color: '#dffcff', side: THREE.DoubleSide, fog: true }))); surf.rotation.x = Math.PI / 2; A.add(surf);
const rays = [];
{ const r = P.rng(12);
  for (let i = 0; i < 10; i++) {
    const m = skip(new THREE.Mesh(new THREE.PlaneGeometry(2.4 + r() * 4, 190), new THREE.MeshBasicMaterial({ color: '#c8f6ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })));
    m.position.set((r() - 0.5) * 70, -95, (r() - 0.5) * 70); m.rotation.set(0, r() * Math.PI, 0.16); A.add(m); rays.push(m);
  } }

// the submersible
const sub = new THREE.Group(); A.add(sub);
const subM = { hull: toon({ color: '#f2c230' }), white: toon({ color: '#f4f1ea' }), dark: toon({ color: '#2b3340' }), skin: toon({ color: '#e2b27c' }),
  glass: new THREE.MeshToonMaterial({ gradientMap: grad, color: '#9fd6f0', transparent: true, opacity: 0.38 }) };
add(new THREE.SphereGeometry(1.5, 28, 20), subM.hull, 0, 0, 0, sub).scale.set(1.3, 1, 1);
add(new THREE.SphereGeometry(0.62, 20, 14), subM.glass, 1.45, 0.2, 0, sub);
add(new THREE.SphereGeometry(0.27, 14, 10), subM.skin, 1.36, 0.14, 0, sub);
for (const z of [-0.1, 0.1]) add(new THREE.SphereGeometry(0.05, 8, 6), subM.dark, 1.6, 0.2, z, sub);
add(new THREE.TorusGeometry(0.64, 0.07, 8, 26), subM.white, 1.5, 0.2, 0, sub).rotation.y = Math.PI / 2;
for (const z of [-0.85, 0.85]) {
  add(new THREE.CylinderGeometry(0.1, 0.1, 3.6, 10), subM.white, 0, -1.5, z, sub).rotation.z = Math.PI / 2;
  for (const x of [-0.9, 0.9]) add(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 6), subM.white, x, -1.25, z * 0.9, sub);
}
const prop = new THREE.Group(); prop.position.set(-2.0, 0, 0); sub.add(prop);
add(new THREE.SphereGeometry(0.16, 8, 6), subM.dark, 0, 0, 0, prop);
for (let i = 0; i < 3; i++) { const bl = add(box(0.05, 0.75, 0.16), subM.dark, 0, 0, 0, prop); const pv = new THREE.Group(); pv.rotation.x = i * Math.PI * 2 / 3; prop.add(pv); pv.add(bl); bl.position.y = 0.4; }
add(new THREE.TorusGeometry(0.58, 0.07, 8, 22), subM.white, -1.95, 0, 0, sub).rotation.y = Math.PI / 2;
add(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 5), subM.dark, -0.3, 1.45, 0, sub);
const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), glowMat('#ff4a3a')); beacon.position.set(-0.3, 1.98, 0); sub.add(beacon);
const lampGlow = [];
for (const z of [-0.55, 0.55]) {
  add(new THREE.CylinderGeometry(0.13, 0.16, 0.24, 10), subM.dark, 1.28, -0.55, z, sub).rotation.z = Math.PI / 2;
  const g = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), glowMat('#fff6c0', { transparent: true, opacity: 0 })); g.position.set(1.42, -0.55, z); sub.add(g); lampGlow.push(g);
}
const lamp = new THREE.SpotLight('#e2f0ff', 0, 70, 0.6, 0.7, 1); lamp.position.set(1.5, -0.5, 0); lamp.target.position.set(14, -3.5, 0); sub.add(lamp); sub.add(lamp.target);
const coneGeo = new THREE.ConeGeometry(5.5, 18, 28, 1, true); coneGeo.translate(0, -9, 0); coneGeo.rotateZ(Math.PI / 2);
const lampCone = skip(new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: '#cfe6ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })));
lampCone.position.set(1.5, -0.5, 0); lampCone.rotation.z = -0.2; sub.add(lampCone);

// marine snow and bioluminescent plankton: world-fixed lattices that wrap around the camera
const mkField = (n, R, seed, size, colors) => {
  const r = P.rng(seed), a = new Float32Array(n * 3), pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = r() * R; a[i * 3 + 1] = r() * R; a[i * 3 + 2] = r() * R; const c = new THREE.Color(colors[(r() * colors.length) | 0]); col.set([c.r, c.g, c.b], i * 3); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: radialTex, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, sizeAttenuation: true, fog: false, blending: THREE.AdditiveBlending }));
  pts.userData.ndSkip = true; pts.frustumCulled = false; A.add(pts); return { pts, a, pos, R, n };
};
const wrap = (v, R) => ((((v + R / 2) % R) + R) % R) - R / 2;
const snow = mkField(700, 26, 3, 0.22, ['#dfeeff', '#c4dcff']);
const plank = mkField(420, 34, 8, 0.55, ['#5ff3ff', '#7dffb0', '#9a8bff', '#4cc8ff']);
const updField = (F, cam, drift, f) => { const R = F.R, p = F.pos, a = F.a; for (let i = 0; i < F.n; i++) { p[i * 3] = cam.x + wrap(a[i * 3] - cam.x, R); p[i * 3 + 1] = cam.y + wrap(a[i * 3 + 1] + drift * f - cam.y, R); p[i * 3 + 2] = cam.z + wrap(a[i * 3 + 2] - cam.z, R); } F.pts.geometry.attributes.position.needsUpdate = true; };

// creatures (all primitives; faces +x)
const cr = {};
const sph = (r, mat, x, y, z, parent, sx = 1, sy = 1, sz = 1) => { const m = add(new THREE.SphereGeometry(r, 20, 14), mat, x, y, z, parent); m.scale.set(sx, sy, sz); return m; };
const eye = (parent, x, y, z, r = 0.16) => { sph(r, toon({ color: '#f4f4ee' }), x, y, z, parent); sph(r * 0.55, toon({ color: '#0b0b10' }), x + r * 0.55, y, z, parent); };
{ // anglerfish
  const g = new THREE.Group(); A.add(g); cr.angler = g;
  const skin = toon({ color: '#3a2f2c' }), skin2 = toon({ color: '#2a2220' }), tooth = toon({ color: '#f4f1e6' });
  sph(1, skin, 0, 0, 0, g, 1.5, 1.05, 1.0); sph(0.9, skin2, 0.8, -0.55, 0, g, 1.25, 0.5, 0.95);
  for (let k = 0; k < 9; k++) { const a = -0.95 + k * 0.24, x = 1.55 + Math.cos(a) * 0.3, z = Math.sin(a) * 0.82; add(new THREE.ConeGeometry(0.06, 0.34, 6), tooth, x, -0.3, z, g); const t2 = add(new THREE.ConeGeometry(0.06, 0.3, 6), tooth, x, -0.05, z, g); t2.rotation.z = Math.PI; }
  eye(g, 0.95, 0.5, 0.55); eye(g, 0.95, 0.5, -0.55);
  add(new THREE.ConeGeometry(0.7, 1.6, 10), skin, -2.0, 0, 0, g).rotation.z = Math.PI / 2 * -1 + Math.PI;
  add(new THREE.CylinderGeometry(0.035, 0.05, 1.5, 6), skin2, 0.9, 1.35, 0, g).rotation.z = -0.9;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), glowMat('#aaffff')); g.add(bulb);
  const lite = new THREE.PointLight('#7fe8ff', 0, 16, 1); g.add(lite);
  g.userData.anim = (f, c) => { const w = Math.sin(f * 0.18) * 0.12; g.rotation.z = (c.rz || 0) + w * 0.3; bulb.position.set(1.52 + w * 0.2, 1.95 + Math.sin(f * 0.2) * 0.08, 0); lite.position.copy(bulb.position); lite.intensity = (c.glow ?? 0) * 9; bulb.visible = (c.glow ?? 0) > 0.02; };
}
{ // jellyfish
  const g = new THREE.Group(); A.add(g); cr.jelly = g;
  const dm = new THREE.MeshToonMaterial({ gradientMap: grad, color: '#8fd0ff', transparent: true, opacity: 0.55, side: THREE.DoubleSide });
  const dome = add(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), dm, 0, 0, 0, g);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), glowMat('#d8f6ff', { transparent: true, opacity: 0.85 })); core.position.y = 0.35; g.add(core);
  add(new THREE.TorusGeometry(1, 0.06, 8, 32), toon({ color: '#b4e4ff' }), 0, 0, 0, g).rotation.x = Math.PI / 2;
  const tents = [];
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, pv = new THREE.Group(); pv.position.set(Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9); g.add(pv); add(new THREE.CylinderGeometry(0.035, 0.015, 2.4, 5), toon({ color: '#b8e6ff' }), 0, -1.2, 0, pv, { cast: false }); tents.push(pv); }
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4, pv = new THREE.Group(); pv.position.set(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3); g.add(pv); add(new THREE.CylinderGeometry(0.1, 0.03, 2.8, 6), toon({ color: '#cfeeff' }), 0, -1.4, 0, pv, { cast: false }); tents.push(pv); }
  const lite = new THREE.PointLight('#9fdcff', 0, 14, 1); lite.position.y = 0.3; g.add(lite);
  g.userData.anim = (f, c) => { const p = Math.sin(f * 0.13 + (c.ph || 0)); dome.scale.set(1 + 0.07 * p, 1 - 0.14 * p, 1 + 0.07 * p); tents.forEach((t, i) => { t.rotation.z = Math.sin(f * 0.1 + i) * 0.16; t.rotation.x = Math.cos(f * 0.09 + i * 1.7) * 0.16; }); core.material.opacity = 0.6 + 0.3 * Math.sin(f * 0.07); lite.intensity = (c.glow ?? 0) * 7; };
}
{ // dumbo octopus
  const g = new THREE.Group(); A.add(g); cr.dumbo = g;
  const body = toon({ color: '#f0b9c4' }), fin = toon({ color: '#f6d2da' }), web = toon({ color: '#e8a9b6' });
  sph(1, body, 0, 0, 0, g, 1.0, 0.92, 1.15); 
  const ears = [];
  for (const s of [-1, 1]) { const pv = new THREE.Group(); pv.position.set(-0.1, 0.45, s * 0.95); g.add(pv); sph(0.8, fin, 0, 0, s * 0.55, pv, 0.7, 0.1, 0.55); ears.push({ pv, s }); }
  eye(g, 0.8, 0.28, 0.5, 0.13); eye(g, 0.8, 0.28, -0.5, 0.13);
  add(new THREE.ConeGeometry(0.95, 0.9, 12, 1, true), web, -0.1, -0.85, 0, g).rotation.z = 0;
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const t = add(new THREE.CylinderGeometry(0.05, 0.1, 0.9, 6), web, Math.cos(a) * 0.55 - 0.1, -1.1, Math.sin(a) * 0.55, g); t.rotation.z = Math.cos(a) * 0.3; t.rotation.x = -Math.sin(a) * 0.3; }
  g.userData.anim = (f, c) => { ears.forEach((e) => { e.pv.rotation.x = e.s * Math.sin(f * 0.32) * 0.55; }); g.position.y += Math.sin(f * 0.16) * 0.04; };
}
const snailMk = (hue) => {
  const g = new THREE.Group(); A.add(g);
  const sk = toon({ color: hue }), dk = toon({ color: '#c9aeb6' });
  sph(0.7, sk, 0, 0, 0, g, 1.6, 0.8, 0.85); sph(0.55, sk, 0.85, 0.1, 0, g, 1.0, 0.85, 0.85);
  add(new THREE.ConeGeometry(0.4, 1.4, 8), sk, -1.5, 0, 0, g).rotation.z = Math.PI / 2 * -1 + Math.PI;
  add(box(1.4, 0.35, 0.06), dk, -0.2, 0.62, 0, g);
  eye(g, 1.25, 0.28, 0.32, 0.1); eye(g, 1.25, 0.28, -0.32, 0.1);
  g.userData.anim = (f) => { g.rotation.z = Math.sin(f * 0.12) * 0.05; };
  return g;
};
cr.snail1 = snailMk('#ecd6dc'); cr.snail2 = snailMk('#e4cfd8');
{ // sea cucumber
  const g = new THREE.Group(); A.add(g); cr.cuke = g;
  const sk = toon({ color: '#e07a8a' });
  sph(0.8, sk, 0, 0.3, 0, g, 1.5, 0.75, 0.75);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.05, 0.08, 0.5, 5), sk, -0.9 + i * 0.45, -0.05, s * 0.5, g);
  for (let i = 0; i < 6; i++) add(new THREE.ConeGeometry(0.07, 0.3, 5), sk, -0.8 + i * 0.32, 0.85, 0, g);
  g.userData.anim = (f) => { g.rotation.z = Math.sin(f * 0.08) * 0.02; };
}
{ // something very large, watching: just a pair of eyes
  const g = new THREE.Group(); A.add(g); cr.eyes = g; const es = [];
  for (const z of [-5.5, 5.5]) { const e = new THREE.Group(); e.position.z = z; g.add(e); const ball = new THREE.Mesh(new THREE.SphereGeometry(2.4, 24, 16), glowMat('#ffcf5a')); e.add(ball); const pu = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), glowMat('#140800')); pu.scale.set(0.35, 1.5, 0.35); pu.position.x = 2.1; e.add(pu); es.push(e); }
  g.userData.anim = (f, c) => { es.forEach((e) => { e.scale.set(1, Math.max(0.02, c.open ?? 0), 1); }); };
}

// deep floor patch + props
const floorG = new THREE.Group(); floorG.position.y = FLOOR; A.add(floorG);
add(new THREE.PlaneGeometry(900, 900), toon({ color: '#4d4a4c' }), 0, 0, 0, floorG, { cast: false }).rotation.x = -Math.PI / 2;
{ const r = P.rng(31); for (let i = 0; i < 80; i++) { const m = add(new THREE.DodecahedronGeometry(0.4 + r() * 1.6, 0), toon({ color: i % 3 ? '#3b3a40' : '#524e52' }), (r() - 0.3) * 120, 0.2, (r() - 0.5) * 90, floorG); m.scale.y = 0.55; m.rotation.set(r() * 3, r() * 3, r() * 3); } }
for (let i = 0; i < 30; i++) { const m = add(new THREE.TorusGeometry(2 + i * 0.4, 0.05, 4, 24), toon({ color: '#454246' }), 6 + (i % 5) * 7, 0.05, (i - 15) * 3, floorG, { cast: false }); m.rotation.x = Math.PI / 2; }

// the cup (pressure demo)
const cup = new THREE.Group(); A.add(cup);
{ const cm = new THREE.MeshToonMaterial({ gradientMap: grad, color: '#f4f0e6', side: THREE.DoubleSide });
  add(new THREE.CylinderGeometry(0.55, 0.38, 0.9, 28, 1, true), cm, 0, 0, 0, cup, { cast: false });
  add(new THREE.CircleGeometry(0.38, 24), cm, 0, -0.45, 0, cup, { cast: false }).rotation.x = Math.PI / 2;
  add(new THREE.TorusGeometry(0.55, 0.035, 6, 28), cm, 0, 0.45, 0, cup, { cast: false }).rotation.x = Math.PI / 2; }

// Mariana trench diorama (B): displaced terrain, Everest, sea surface
const tH = (x, z) => {
  const ax = Math.abs(x), u = Math.min(1, Math.max(0, (380 - ax) / 335)), s = u * u * (3 - 2 * u);
  const ridge = 4 * Math.sin(x * 0.031 + z * 0.017) + 3 * Math.sin(z * 0.043 + 1.3) + 2 * Math.sin(x * 0.09 + z * 0.06);
  return -42 - 68 * s + ridge * (1 - s * 0.85);
};
{ const N = 170, geo = new THREE.PlaneGeometry(2000, 2000, N, N); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const h = tH(p.getX(i), p.getZ(i)); p.setY(i, h); const t = Math.min(1, Math.max(0, (h + 110) / 70)); c.set('#2a303a').lerp(new THREE.Color('#5a6676'), t); col.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  add(geo, new THREE.MeshToonMaterial({ gradientMap: grad, vertexColors: true }), 0, 0, 0, B, { cast: false }); }
const everest = new THREE.Group(); B.add(everest);
add(new THREE.ConeGeometry(50, 88.5, 28), toon({ color: '#6b6f78' }), 0, 44.25, 0, everest);
add(new THREE.ConeGeometry(12.6, 22.3, 28), M.snow, 0, 88.5 - 11.15, 0, everest);
add(new THREE.CylinderGeometry(52, 52, 0.3, 28), toon({ color: '#444a54' }), 0, 0.1, 0, everest, { cast: false });
const surfB = skip(new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshBasicMaterial({ color: '#e6fdff', side: THREE.DoubleSide, fog: true }))); surfB.rotation.x = Math.PI / 2; B.add(surfB);
{ const geo = new THREE.CylinderGeometry(0.7, 0.7, 21.4, 8), m = skip(new THREE.Mesh(geo, glowMat('#ffe36a', { transparent: true, opacity: 0.9 }))); m.position.set(0, -10.7, 0); B.add(m); B.userData.gap = m; } // marks summit-to-surface gap

// HUD (depth counter): drawn on a plane that rides in front of the camera
const hudC = document.createElement('canvas'); hudC.width = 1024; hudC.height = 320; const hudG = hudC.getContext('2d');
const hudTex = new THREE.CanvasTexture(hudC); hudTex.colorSpace = THREE.SRGBColorSpace;
const hud = skip(new THREE.Mesh(new THREE.PlaneGeometry(1, 0.3125), new THREE.MeshBasicMaterial({ map: hudTex, transparent: true, depthTest: false, depthWrite: false, fog: false })));
hud.renderOrder = 999; scene.add(hud); let hudKey = '';
function hudState(h, cam) {
  hud.visible = !!h; if (!h) return;
  const key = h.big + '|' + h.small + '|' + (h.col || ''); 
  if (key !== hudKey) {
    hudKey = key; hudG.clearRect(0, 0, 1024, 320); hudG.textAlign = 'center'; hudG.lineJoin = 'round';
    hudG.font = "600 54px 'DejaVu Sans', Arial, sans-serif"; hudG.lineWidth = 10; hudG.strokeStyle = 'rgba(0,10,25,.85)'; hudG.strokeText(h.small.toUpperCase(), 512, 70); hudG.fillStyle = '#cfe9ff'; hudG.fillText(h.small.toUpperCase(), 512, 70);
    hudG.font = "bold 150px 'DejaVu Sans Mono', 'Courier New', monospace"; hudG.lineWidth = 16; hudG.strokeText(h.big, 512, 235); hudG.fillStyle = h.col || '#ffffff'; hudG.fillText(h.big, 512, 235);
    hudTex.needsUpdate = true;
  }
  hud.material.opacity = h.a ?? 1;
  const hh = Math.tan(cam.fov * Math.PI / 360), ww = hh * cam.aspect, wf = 0.86 * 2 * ww;
  tmpV.set(0, 0, -1).applyQuaternion(cam.quaternion); hud.position.copy(cam.position).addScaledVector(tmpV, 1);
  tmpV.set(0, 1, 0).applyQuaternion(cam.quaternion); hud.position.addScaledVector(tmpV, -0.74 * hh);
  hud.quaternion.copy(cam.quaternion); hud.scale.set(wf, wf, 1);
}

// ---------- helmet prop (3D) ----------
const helmet = new THREE.Group(); scene.add(helmet); helmet.visible = false;
{
  const inGeo = new THREE.SphereGeometry(0.98, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
  const uv = inGeo.attributes.uv, pos = inGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 - pos.getX(i) / 2.1, 0.5 - pos.getZ(i) / 2.1);
  add(inGeo, M.helmIn, 0, 0, 0, helmet);
  add(new THREE.SphereGeometry(1.0, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), M.helmOut, 0, 0, 0, helmet);
  const band = add(new THREE.TorusGeometry(1.0, 0.07, 8, 48), toon({ color: '#a88a4a' }), 0, 0.02, 0, helmet); band.rotation.x = Math.PI / 2;
  const crest = add(new THREE.CylinderGeometry(1.3, 1.3, 0.22, 32, 1, false, 0, Math.PI), toon({ color: '#8d4b3f' }), 0, 0.95, 0, helmet);
  crest.rotation.z = Math.PI / 2; crest.rotation.y = Math.PI / 2; crest.scale.set(1, 1, 0.6);
}

// ---------- cards ----------
const CW = 1200, CH = 2000, CM = 2.25; // canvas px, card height in metres (design 600x1000 -> 2.25 m)
const cardGeo = new THREE.PlaneGeometry(CM * 0.6, CM); cardGeo.translate(0, CM / 2 - CM * 0.025, 0);
const blobTex = P.tex(P.radial('20,14,30', 0.6));
class Card {
  constructor(scale = 1) {
    [this.c, this.g] = (() => { const c = document.createElement('canvas'); c.width = CW; c.height = CH; return [c, c.getContext('2d')]; })();
    this.t = new THREE.CanvasTexture(this.c); this.t.colorSpace = THREE.SRGBColorSpace; this.t.anisotropy = 4;
    this.mat = new THREE.MeshBasicMaterial({ map: this.t, transparent: true, alphaTest: 0.02, side: THREE.DoubleSide, fog: true });
    this.mesh = new THREE.Mesh(cardGeo, this.mat); this.mesh.userData.nd = cardNd(this.t); this.mesh.castShadow = true;
    this.mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.t, alphaTest: 0.5 });
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, fog: true }));
    this.blob.rotation.x = -Math.PI / 2; this.blob.userData.ndSkip = true; this.blob.renderOrder = 1;
    scene.add(this.mesh); scene.add(this.blob); this.key = ''; this.mesh.visible = this.blob.visible = false;
  }
  draw(key, fn) {
    if (key === this.key) return; this.key = key;
    const g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, CW, CH); g.setTransform(CW / 600, 0, 0, CH / 1000, 0, 0);
    const p = new T.Pen(g); fn(p); this.t.needsUpdate = true;
  }
}
const cards = []; const getCard = (i) => cards[i] || (cards[i] = new Card());

// ---------- render targets & post ----------
const rtColor = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType });
const rtNd = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
const rtInk = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType });
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsGeo = new THREE.PlaneGeometry(2, 2);
const fs = (mat) => { const s = new THREE.Scene(); s.add(new THREE.Mesh(fsGeo, mat)); return s; };
const inkU = { col: { value: rtColor.texture }, nd: { value: rtNd.texture }, res: { value: new THREE.Vector2(W, H) }, px: { value: 1.6 }, fogCol: { value: new THREE.Color() },
  sat: { value: 1.08 }, lift: { value: new THREE.Color(0, 0, 0) }, gain: { value: new THREE.Color(1, 1, 1) }, vig: { value: 0.22 }, flash: { value: 0 } };
const inkScene = fs(new THREE.ShaderMaterial({ uniforms: inkU, vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
  fragmentShader: `uniform sampler2D col, nd; uniform vec2 res; uniform float px, sat, vig, flash; uniform vec3 fogCol, lift, gain; varying vec2 vUv;
  float edgeAt(vec2 uv, float r){
    vec4 c = texture2D(nd, uv); if (dot(c.rgb,c.rgb) < .01) return 0.; float d = c.a; vec3 n = c.rgb*2.-1.;
    float e = 0.; float rr = r * clamp(7./d, .62, 1.25);
    for (int i=0;i<16;i++){ float a = float(i)*.785398 + (i>7 ? .39 : 0.); float k = i>7 ? .5 : 1.;
      vec2 o = vec2(cos(a), sin(a))*rr*k/res; vec4 s = texture2D(nd, uv+o);
      float ds = s.a; bool card = dot(s.rgb,s.rgb) < .01;
      if (card && ds > 0.) continue;            // character cards: never outlined by the world ink
      if (card) ds = 1e4;                        // sky
      vec3 ns = s.rgb*2.-1.;
      e = max(e, smoothstep(.006, .02, (ds - d)/d));                           // depth jump, near side only
      if (!card && abs(ds-d)/d < .06) e = max(e, smoothstep(.88, .72, dot(n, ns)) * .9); // crease
    }
    return e * (1. - smoothstep(140., 520., d)*.8);
  }
  void main(){
    vec3 c = texture2D(col, vUv).rgb;
    float e = edgeAt(vUv, px);
    c = mix(c, vec3(.012,.01,.014), e);
    if (flash < -0.5) c = vec3(e);
    float l = dot(c, vec3(.299,.587,.114)); c = mix(vec3(l), c, sat);
    c = c*gain + lift;
    vec2 q = vUv-.5; c *= 1. - vig*dot(q*vec2(1.,.75), q*vec2(1.,.75))*2.2;
    c = mix(c, vec3(1.), flash);
    gl_FragColor = vec4(c,1.); }` }));
const dofU = { src: { value: rtInk.texture }, nd: { value: rtNd.texture }, res: { value: new THREE.Vector2(W, H) }, focus: { value: 5 }, cinf: { value: 0 }, near: { value: 1 } };
const dofScene = fs(new THREE.ShaderMaterial({ uniforms: dofU, vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
  fragmentShader: `uniform sampler2D src, nd; uniform vec2 res; uniform float focus, cinf, near; varying vec2 vUv;
  float coc(vec2 uv){ float d = texture2D(nd, uv).a; if (d <= 0.) d = 2000.; float k = 1. - focus/d; return k > 0. ? cinf*k : min(-k*cinf*near, cinf*1.4); }
  void main(){
    float c0 = coc(vUv);
    if (cinf < .5 || c0 < .6) { gl_FragColor = linearToOutputTexel(vec4(texture2D(src, vUv).rgb, 1.)); return; }
    vec3 acc = vec3(0.); float wsum = 0.;
    for (int i=0;i<48;i++){ float fi = float(i); float r = sqrt((fi+.5)/48.); float a = fi*2.39996;
      vec2 o = vec2(cos(a), sin(a))*r*c0/res; float cs = coc(vUv+o);
      float w = smoothstep(r*c0-1.5, r*c0+.5, cs + .5);
      acc += texture2D(src, vUv+o).rgb*w; wsum += w; }
    gl_FragColor = linearToOutputTexel(vec4(acc/max(wsum,1e-3), 1.)); }` }));
// final copy with sRGB handled by the renderer output (we render to screen with linear->sRGB in the shader chunk)
dofScene.children[0].material.toneMapped = false;

// ---------- per-frame state ----------
const tmpV = new THREE.Vector3();
function applyLight(L, f) {
  hemi.color.set(L.sky); hemi.groundColor.set(L.ground); hemi.intensity = L.hemi;
  sun.color.set(L.sun); sun.intensity = L.sunI;
  scene.fog.color.set(L.fog); scene.fog.near = L.fogNear; scene.fog.far = L.fogFar;
  skyU.top.value.set(L.skyTop); skyU.hor.value.set(L.skyHor); skyU.sunCol.value.set(L.sunDisc || '#000'); skyU.sunSize.value = L.sunSize || 0;
  inkU.sat.value = L.sat; inkU.gain.value.set(L.gain || '#ffffff'); inkU.lift.value.set(L.lift || '#000000');
  waterU.deep.value.set(L.waterDeep); waterU.shal.value.set(L.waterShal); waterU.glint.value.set(L.glint);
}
function placeSun(L, focus) {
  // sun direction from azimuth/elevation in world space
  const az = rx(L.az), el = rx(L.el); tmpV.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
  skyU.sunDir.value.copy(tmpV);
  sun.position.copy(focus).addScaledVector(tmpV, 80); sun.target.position.copy(focus);
  const ext = L.shadowExt || 30, sc = sun.shadow.camera; sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = 200; sc.updateProjectionMatrix();
}

function worldState(S, f) {
  A.visible = S.region === 'A'; B.visible = S.region === 'B';
  waterU.t.value = f / 30;
  if (S.region === 'B') {
    everest.position.y = S.everestY; B.userData.gap.visible = !!S.gap; B.userData.gap.material.opacity = 0.55 + 0.4 * Math.sin(f * 0.25);
    lamp.intensity = 0; return;
  }
  surf.visible = !!S.surf; rays.forEach((m, i) => { m.visible = S.rays > 0.01; m.material.opacity = S.rays * 0.085; m.rotation.y += 0.0007 * (i % 3 + 1); });
  const s = S.sub; sub.position.set(s.x, s.y, s.z); sub.rotation.set(0, s.yaw || 0, s.pitch || 0);
  prop.rotation.x = f * 0.7; beacon.visible = (f % 30) < 8;
  lamp.intensity = S.lamp * 22; lampCone.visible = S.lamp > 0.01; lampCone.material.opacity = S.lamp * 0.13; lampGlow.forEach((g) => { g.material.opacity = Math.min(1, S.lamp * 1.2); });
  snow.pts.visible = S.snow > 0.01; snow.pts.material.opacity = S.snow; if (snow.pts.visible) updField(snow, camera.position, -0.02, f);
  plank.pts.visible = S.glow.n > 0; if (plank.pts.visible) { plank.pts.geometry.setDrawRange(0, Math.floor(S.glow.n)); plank.pts.material.opacity = S.glow.a * (0.75 + 0.25 * Math.sin(f * 0.37)); updField(plank, camera.position, 0.004, f); }
  floorG.visible = !!S.floor;
  for (const k in cr) { const c = S.cr[k], g = cr[k]; g.visible = !!c; if (!c) continue; g.position.set(c.x, c.y, c.z); g.rotation.set(0, c.ry || 0, c.rz || 0); g.scale.setScalar(c.s || 1); g.userData.anim?.(f, c); }
  const cu = S.cup; cup.visible = !!cu; if (cu) { cup.position.set(cu.x, cu.y, cu.z); cup.scale.set(cu.k, cu.k * (0.82 + 0.18 * cu.k), cu.k); cup.rotation.set(0.3 * (1 - cu.k), f * 0.01, 0.25 * (1 - cu.k)); }
}

function drawActors(list, cam) {
  cards.forEach((c) => { c.mesh.visible = c.blob.visible = false; });
  list.forEach((a, i) => {
    const c = getCard(i);
    c.draw(a.key, a.draw);
    c.mesh.visible = true; c.mesh.position.set(a.x, a.y, a.z);
    const s = a.s || 1; c.mesh.scale.set(s * (a.flip ? -1 : 1), s, s);
    c.mesh.rotation.set(0, Math.atan2(cam.position.x - a.x, cam.position.z - a.z) + (a.yaw || 0), a.roll || 0);
    c.mat.color.set(a.tint || '#ffffff'); c.mat.opacity = a.alpha ?? 1;
    c.mesh.castShadow = a.shadow !== false;
    c.mesh.renderOrder = a.order || 2;
    if (a.blob !== false) { c.blob.visible = true; c.blob.position.set(a.x, (a.ground ?? a.y) + 0.02, a.z); c.blob.scale.set(0.95 * s, 0.6 * s, 1); }
  });
}

const helmetState = (h) => {
  helmet.visible = !!h; if (!h) return;
  helmet.position.set(h.x, h.y, h.z); helmet.rotation.set(h.rx || 0, h.ry || 0, h.rz || 0); helmet.scale.setScalar(h.s || 0.17);
};

const swapForNd = (on) => {
  scene.traverse((o) => {
    if (!o.isMesh && !o.isPoints) return;
    if (on) {
      o.userData.mat0 = o.material;
      if (o.userData.ndSkip) { o.userData.vis0 = o.visible; o.visible = false; return; }
      if (o === sky || o.userData.sky) { o.userData.vis0 = o.visible; o.visible = false; return; }
      o.material = o.userData.nd || ndMat;
    } else {
      o.material = o.userData.mat0; if (o.userData.vis0 !== undefined) { o.visible = o.userData.vis0; delete o.userData.vis0; }
    }
  });
};

window.renderFrame = (f) => {
  const S = shotAt(f), L = lightFor(S, f), C = camAt(f);
  applyLight(L, f);
  camera.position.set(...C.pos); camera.up.set(0, 1, 0); camera.lookAt(...C.look); camera.rotateZ(rx(C.roll || 0));
  camera.fov = C.fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const W_ = worldAt(f); worldState(W_, f);
  placeSun(L, new THREE.Vector3(...(C.shadowAt || C.look)));
  drawActors([...actorsAt(f, T), ...fxAt(f, T)], camera);
  helmetState(W_.helmet);
  hudState(W_.hud, camera);
  sky.position.copy(camera.position);
  for (const c of clouds) c.quaternion.copy(camera.quaternion);
  // pass A: colour
  renderer.setRenderTarget(rtColor); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera);
  // pass B: normal + depth
  const fog = scene.fog; scene.fog = null; const sm = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false; renderer.shadowMap.autoUpdate = false;
  swapForNd(true); renderer.setRenderTarget(rtNd); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera); swapForNd(false);
  scene.fog = fog; renderer.shadowMap.enabled = sm; renderer.shadowMap.autoUpdate = true;
  if (window.DEBUG_ND) { const dm = new THREE.MeshBasicMaterial({ map: rtNd.texture }); const ds = fs(dm); renderer.setRenderTarget(null); renderer.render(ds, fsCam); return true; }
  // ink + grade
  const D = dofAt(f);
  inkU.px.value = 2.5; inkU.flash.value = window.DEBUG_E ? -1 : (C.flash || 0); inkU.vig.value = L.vig ?? 0.22;
  renderer.setRenderTarget(rtInk); renderer.render(inkScene, fsCam);
  // lens
  dofU.focus.value = D.focus; dofU.cinf.value = D.cinf; dofU.near.value = D.near ?? 1;
  renderer.setRenderTarget(null); renderer.render(dofScene, fsCam);
  return true;
};
window.TOTAL = TOTAL;
window.ready = true;
