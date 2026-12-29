/* Dados en 3D que ruedan por encima de la pantalla y se paran en el
   resultado de verdad.

   Cómo se consigue que caigan en el número que salió (la tirada la hace el
   servidor o el panel, no la física): primero se simula la caída entera en
   silencio, con gravedad, rebotes contra el suelo y los bordes de la
   pantalla y rozamiento; se mira qué cara queda arriba y se numera el dado
   para que esa cara lleve el resultado; y entonces se reproduce la caída
   ya grabada. El dado rueda de verdad y el número es el bueno.

   Los hay de 4, 6, 8, 10, 12 y 20 caras; el d100 son dos d10 (decenas y
   unidades). Cada uno lleva el color de quien tira. Se dibuja con three.js
   (public/vendor/three, MIT), que solo se carga la primera vez. */

import { store, onState } from "./net.js";
import { shapeOf, simulate, labelsFor, expand, shouldShowRoll, norm, dot, sub, cross, DICE_QUALITY, dicePacer } from "./dice3d-core.js";
import { burstFrom, edgeFlash } from "./efectos.js";
import { overlayHost } from "./util.js";
import { setRoller, diceDown } from "./combatefx.js";

let THREE = null;
const loadThree = async () => THREE || (THREE = await import("../vendor/three/three.module.min.js"));
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- Caras con número ---------- */
/* Se guardan las texturas y las geometrías: tirar 8d6 otra vez no vuelve a
   pintar ni a subir 48 lienzos a la tarjeta gráfica. */
const texCache = new Map(), matCache = new Map(), geoCache = new Map();
const MAX_TEX = 256;
const faceKey = (label, color, ink, opt = {}) => opt.corners
  ? `4|${color}|${ink}|${opt.corners.map(c => c[0]).join(",")}`
  : `${label}|${color}|${ink}|${opt.room || 1}|${opt.cy || 64}`;
function faceTexture(label, color, ink, opt = {}) {
  const key = faceKey(label, color, ink, opt);
  const hit = texCache.get(key);
  if (hit) { texCache.delete(key); texCache.set(key, hit); return hit; }
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = color; g.fillRect(0, 0, 128, 128);
  /* Un brillo suave para que no parezca plástico plano */
  const grad = g.createRadialGradient(46, 40, 6, 64, 64, 90);
  grad.addColorStop(0, "rgba(255,255,255,.22)"); grad.addColorStop(1, "rgba(0,0,0,.18)");
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle";
  if (opt.corners) {
    /* d4: cada número junto a su vértice y con la cabeza hacia él, como en
       los de verdad: con esa punta arriba, los tres se leen derechos */
    g.font = "700 36px Roboto, system-ui, sans-serif";
    for (const [txt, u, v] of opt.corners) {
      const x = u * 128, y = (1 - v) * 128;
      g.save(); g.translate(x, y); g.rotate(Math.atan2(x - 64, opt.cy - y)); g.fillText(txt, 0, 0); g.restore();
    }
  } else {
    const txt = String(label);
    /* Las caras triangulares (d8, d20) y las cometas del d10 son más
       estrechas: número más pequeño */
    const room = opt.room || 1;
    const big = Math.round((txt.length > 2 ? 46 : txt.length > 1 ? 58 : 74) * room);
    const cy = opt.cy || 64;
    g.font = `700 ${big}px Roboto, system-ui, sans-serif`;
    g.fillText(txt, 64, cy);
    /* 6 y 9 (y 60 y 90) se distinguen con una raya debajo */
    if (/^(6|9|60|90)$/.test(txt)) {
      const w = Math.min(g.measureText(txt).width * 0.8, 46), h = Math.max(4, Math.round(big / 13));
      g.fillRect(64 - w / 2, cy + big * 0.42, w, h);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (texCache.size >= MAX_TEX) {
    const oldest = texCache.keys().next().value;
    texCache.get(oldest).dispose();
    texCache.delete(oldest);
    const oldMat = matCache.get(oldest);
    if (oldMat) { oldMat.dispose(); matCache.delete(oldest); }
  }
  texCache.set(key, t);
  return t;
}
function faceMaterial(label, color, ink, opt = {}) {
  const key = faceKey(label, color, ink, opt);
  let mat = matCache.get(key);
  if (mat) { mat.opacity = 1; matCache.delete(key); matCache.set(key, mat); return mat; }
  mat = new THREE.MeshStandardMaterial({ map: faceTexture(label, color, ink, opt), roughness: 0.38, metalness: 0.08, transparent: true, opacity: 1 });
  if (matCache.size >= MAX_TEX) {
    const oldest = matCache.keys().next().value;
    matCache.get(oldest).dispose();
    matCache.delete(oldest);
  }
  matCache.set(key, mat);
  return mat;
}
function dieGeometry(f) {
  let hit = geoCache.get(f);
  if (hit) return hit;
  const { V, F } = shapeOf(f);
  const pos = [], uv = [], groups = [];
  const faceUV = [];
  F.forEach((face, fi) => {
    const pts = face.map(i => V[i]);
    const c = pts.reduce((a, p) => a.map((x, k) => x + p[k] / pts.length), [0, 0, 0]);
    const n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    /* El primer vértice de la cara, arriba en la textura */
    const up = norm(sub(pts[0], c)), right = cross(up, n);
    const span = Math.max(...pts.map(p => Math.hypot(dot(sub(p, c), right), dot(sub(p, c), up)))) * (f === 4 ? 1.05 : f === 20 || f === 8 ? 0.9 : 1.02);
    const toUV = p => { const r = sub(p, c); return [0.5 + dot(r, right) / (2 * span), 0.5 + dot(r, up) / (2 * span) - (f === 4 ? 0.06 : 0)]; };
    const uvs = pts.map(toUV);
    faceUV.push(uvs);
    const start = pos.length / 3;
    for (let k = 1; k < pts.length - 1; k++) {
      for (const idx of [0, k, k + 1]) { pos.push(...pts[idx]); uv.push(...uvs[idx]); }
    }
    groups.push([start, (pts.length - 2) * 3, fi]);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  groups.forEach(([s, cnt, mi]) => geo.addGroup(s, cnt, mi));
  geo.computeVertexNormals();
  hit = { geo, F, faceUV };
  geoCache.set(f, hit);
  return hit;
}
/* Geometría con un grupo (y una textura) por cara, y la cara proyectada en
   su cuadrado de textura */
function buildMesh(f, labels, color, ink) {
  const { geo, F, faceUV } = dieGeometry(f);
  const mats = F.map((face, fi) => {
    if (f === 4) {
      /* El d4 se lee por el vértice de arriba: cada esquina lleva el número de su vértice */
      const c = [0.5, 0.44];
      return faceMaterial("", color, ink, { cy: (1 - c[1]) * 128, corners: face.map((vi, k) => {
        const [u, v] = faceUV[fi][k];
        return [labels[vi], c[0] + (u - c[0]) * 0.6, c[1] + (v - c[1]) * 0.6];
      }) });
    }
    return faceMaterial(labels[fi], color, ink, F[fi].length === 3 ? { room: 0.74, cy: 70 } : F[fi].length === 4 ? { room: 0.66, cy: 70 } : {});
  });
  const mesh = new THREE.Mesh(geo, mats);
  mesh.castShadow = true;
  return mesh;
}

/* ---------- La escena ---------- */
let scene = null;
async function stage() {
  if (scene) return scene;
  await loadThree();
  const canvas = document.createElement("canvas");
  canvas.className = "dice3d";
  canvas.setAttribute("aria-hidden", "true");
  const label = document.createElement("div");
  label.className = "dice3d-result";
  label.setAttribute("role", "status");
  overlayHost().append(canvas, label);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, DICE_QUALITY[0].ratio));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const sc = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  camera.position.set(0, 27, 4);
  camera.lookAt(0, 0, 0);
  sc.add(new THREE.HemisphereLight(0xfff4e0, 0x202830, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-8, 30, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(DICE_QUALITY[0].shadow, DICE_QUALITY[0].shadow);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 80 });
  sc.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.38 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  sc.add(floor);
  let compact = false;
  let quality = 0;
  const resize = () => {
    const w = compact ? Math.min(260, innerWidth * 0.68) : innerWidth;
    const h = compact ? Math.min(170, innerHeight * 0.26) : innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, DICE_QUALITY[quality].ratio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  addEventListener("resize", resize);
  resize();
  /* Solo se afloja si el aparato no llega (ver dicePacer): una tableta
     potente se queda con la calidad de siempre, y la que no llega baja un
     paso cada vez y se queda ahí para las siguientes tiradas. */
  const pacer = dicePacer();
  const ease = () => {
    if (quality >= DICE_QUALITY.length - 1) return;
    const q = DICE_QUALITY[++quality];
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q.ratio));
    if (sun.shadow.mapSize.x !== q.shadow) {
      sun.shadow.mapSize.set(q.shadow, q.shadow);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    resize();
  };
  /* Lo que se ve del suelo a la altura de los dados, para poner las paredes */
  const bounds = () => {
    const vFov = camera.fov * Math.PI / 180, dist = camera.position.length();
    const halfH = Math.tan(vFov / 2) * dist, halfW = halfH * camera.aspect;
    return compact
      ? { x: Math.max(3.6, halfW * 0.84 - 0.9), z: Math.max(2.8, halfH * 0.82 - 0.8), low: 0.85 }
      : { x: Math.max(6, halfW * 0.88 - 1), z: Math.max(5, halfH * 0.8 - 1), low: 0.45 };
  };
  return (scene = {
    renderer, sc, camera, canvas, label, bounds,
    pace: (now, dt) => { if (pacer(now, dt)) ease(); },
    setCompact(value) {
      compact = !!value;
      /* En móvil el rincón es pequeño: se acerca la cámara para que los números se lean bien */
      camera.position.set(0, compact ? 15.5 : 27, compact ? 2.4 : 4);
      camera.lookAt(0, 0, 0);
      resize();
    }
  });
}

/* ---------- Colores: los de quien tira ---------- */
const lum = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
function colorFor(entry) {
  const doc = store.doc || {};
  const chars = doc.chars || [];
  const mine = chars.find(c => c.kind === "pc" && (c.claimedBy === entry.actor || (entry.label || "").startsWith(c.name + " ·")));
  const raw = entry.by === "dm" && !mine ? "#8a1f2b" : (mine && /^#[0-9a-f]{6}$/i.test(mine.color) ? mine.color : "#c89b4a");
  return { color: raw, ink: lum(raw) > 0.55 ? "#1b1206" : "#fff8ec" };
}

/* ---------- Una tirada ---------- */
const queue = [];
let busy = false;
export function showRoll(entry, compact = false) {
  if (!entry || !Array.isArray(entry.dice) || !entry.dice.length) return;
  /* Con la pestaña escondida no se anima (el navegador para las animaciones
     y saltaría tarde, al volver): la tirada ya está en el registro */
  if (typeof document !== "undefined" && document.hidden) return diceDown(entry.id);
  if (queue.length >= 2) diceDown(queue.shift().entry.id);
  queue.push({ entry, compact });
  if (!busy) next();
}
async function next() {
  const item = queue.shift();
  if (!item) { busy = false; return; }
  const { entry, compact } = item;
  busy = true;
  try { await play(entry, compact); } catch (err) { console.warn("Dados 3D:", err && err.stack); }
  diceDown(entry.id);
  next();
}

async function play(entry, compact = false) {
  const st = await stage();
  const { renderer, sc, camera, canvas, label } = st;
  const parent = overlayHost();
  if (canvas.parentNode !== parent) parent.append(canvas, label);
  st.setCompact(compact);
  canvas.classList.toggle("compact", compact);
  label.classList.toggle("compact", compact);
  const dice = expand(entry.dice);
  const b = st.bounds();
  const sim = simulate(dice, b);
  const last = sim.frames[sim.frames.length - 1];
  const { color, ink } = colorFor(entry);
  const meshes = dice.map((d, i) => {
    const labels = labelsFor(d, sim.top[i], last[i].q);
    const m = buildMesh(d.shape, labels, color, ink);
    sc.add(m);
    return m;
  });
  const quick = reduced();
  canvas.classList.add("on");
  /* Reproducir lo grabado; con «reducir movimiento», solo el final */
  const frames = quick ? [last] : sim.frames;
  const t0 = performance.now(), fps = 60;
  let lastTick = null;
  await new Promise(done => {
    /* Si la pestaña se esconde a mitad, se acaba sin esperar */
    const bail = () => { if (document.hidden) { document.removeEventListener("visibilitychange", bail); done(); } };
    document.addEventListener("visibilitychange", bail);
    const tick = now => {
      if (document.hidden) return;
      /* Los primeros fotogramas compilan y suben texturas: no cuentan */
      if (lastTick !== null && now - t0 > 400) st.pace(now, now - lastTick);
      lastTick = now;
      /* El reloj de requestAnimationFrame puede ir un pelo por detrás de t0 */
      const k = Math.max(0, Math.min(frames.length - 1, Math.floor((now - t0) / 1000 * fps)));
      frames[k].forEach((s, i) => { meshes[i].position.set(...s.p); meshes[i].quaternion.set(...s.q); });
      renderer.render(sc, camera);
      if (k < frames.length - 1) requestAnimationFrame(tick); else { document.removeEventListener("visibilitychange", bail); done(); }
    };
    requestAnimationFrame(tick);
  });
  /* Los dados descartados (ventaja o desventaja) se apagan. Se clonan solo
     esos materiales para no atenuar los compartidos con los demás dados. */
  const faded = [];
  dice.forEach((d, i) => {
    if (!d.x) return;
    meshes[i].material = meshes[i].material.map(m => {
      const c = m.clone(); c.opacity = 0.35; faded.push(c); return c;
    });
  });
  renderer.render(sc, camera);
  showResult(label, entry, compact);
  diceDown(entry.id);
  await wait(3000);
  canvas.classList.remove("on");
  label.classList.remove("on");
  await wait(quick ? 150 : 420);
  for (const m of meshes) {
    sc.remove(m);
  }
  /* La geometría, las texturas y los materiales se reutilizan entre tiradas */
  for (const m of faded) m.dispose();
  renderer.render(sc, camera);
}
const wait = ms => new Promise(r => setTimeout(r, ms));

function showResult(label, e, compact = false) {
  const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const head = [e.actor, e.label || e.formula].filter(Boolean).join(" · ");
  const big = e.kind === "roll" ? String(e.total) : "";
  const line = e.kind === "roll" ? "" : String(e.text || "").split("\n")[0];
  label.className = "dice3d-result on" + (compact ? " compact" : "") + (e.crit ? " crit" : e.fumble ? " fumble" : "") + (big ? "" : " text");
  label.innerHTML = `<small>${esc(head)}</small>${big ? `<b class="tnum">${esc(big)}</b>` : `<span>${esc(line)}</span>`}${e.crit ? "<i>¡Crítico!</i>" : e.fumble ? "<i>Pifia</i>" : ""}`;
  /* El momento de la tirada: un crítico revienta en chispas doradas y
     verdes; una pifia apaga la pantalla en rojo */
  if (e.crit && !compact) {
    edgeFlash("crit");
    setTimeout(() => burstFrom(label, { colors: ["#fff4c9", "#ffd36b", "#8fe39a", "#c89b4a"], count: 40, power: 1.5, size: 7, life: 1400 }), 120);
  } else if (e.fumble && !compact) {
    edgeFlash("blood");
    setTimeout(() => burstFrom(label, { colors: ["#ff8a8a", "#d24040", "#5a1517"], count: 16, power: 0.6, size: 5 }), 120);
  }
}

/* ---------- Quién ve qué ----------
   La tele: todas las tiradas que le llegan. El DM: las suyas siempre (también
   las secretas) y las de los jugadores salvo que haya pedido no verlas. Un
   jugador solo anima las suyas en un rincón, si tiene el interruptor encendido. */
let started = false;
export function startDice3D({ role, quiet = () => false, enabled = () => true } = {}) {
  if (started || !["screen", "dm", "player"].includes(role)) return;
  started = true;
  /* three.js se trae en segundo plano en la tele y el DM; en un móvil solo al
     tirar, para no cargar 600 KB a quien no lo use */
  if (role !== "player") {
    setTimeout(() => { loadThree().catch(() => {}); }, 2500);
    setRoller(e => !document.hidden && shouldShowRoll(e, { role, quiet: quiet() }));
  }
  const seen = new Set();
  let ready = false;
  /* Lo que ya estaba en el registro al entrar no se tira otra vez */
  if (store.doc) { (store.doc.log || []).forEach(e => { if (e) seen.add(e.id); }); ready = true; }
  onState(() => {
    if (!store.doc) return;
    const log = store.doc.log || [];
    if (!ready) { log.forEach(e => { if (e) seen.add(e.id); }); ready = true; return; }
    for (const e of log) {
      if (!e || seen.has(e.id)) continue;
      seen.add(e.id);
      const ok = shouldShowRoll(e, { role, sessionId: store.session && store.session.id, quiet: quiet(), enabled: enabled() });
      if (ok) showRoll(e, role === "player");
    }
  });
}
