/* Efectos animados del plano: agua que riela, ríos que corren, la marea en
   la orilla, el fuego que titila (y su luz), la niebla y el humo que se
   mueven. Solo se ven: no cambian lo que ve una ficha ni por dónde pasa.

   Un efecto es una pieza sencilla en casillas (con decimales):

     water  { k, loops, mode, color }   superficie de agua (lazos con la regla
                                        par-impar: el mar con islas dentro)
     tide   { k, loops, color }         orilla donde rompe la marea (trazos
                                        abiertos: sin el borde del plano)
     river  { k, points, w, color }     río que corre en el sentido de sus puntos
     fire   { k, x, y, r, color, s }    luz que titila; s > 0 dibuja la llama
     pulse  { k, x, y, r, color }       brillo que late (magia)
     lamp   { k, x, y, r, color }       luz fija
                                        (b: 1, ya alumbra en la foto: solo titila)
                                        las tres llevan p, el polígono hasta
                                        donde llega la luz (la paran los muros)
     fog | mist | smoke
            { k, shape, x, y, w, h, color, d, v }   nube en un rectángulo u óvalo
     mask   { k, loops }                el suelo de las salas: la luz de un
                                        fuego con m: 1 no sale de ahí
     cover  { k, loops }                lo que tapa el agua (un puente, un
                                        embarcadero): ahí el agua no se mueve
     lava   { k, loops }                lava al rojo (zonas y ríos de lava)
     motion { k, m }                    qué parte de la foto se mueve: una
                                        imagen pequeña con el agua en rojo, el
                                        follaje en verde y la lava en azul
                                        (la mueve mapmotion.js)

   Los saca la forja del plano (fxOf en forja-core.js) y se guardan en el
   mapa (map.fx). Lo dibuja MapView entre el plano y la niebla de guerra, así
   lo que la party no ha visto no se mueve. Nada de esto se calcula en el
   servidor: aquí solo se deja en forma (normalizeFx) y se pinta. */

export const FX_KINDS = ["water", "tide", "river", "fire", "pulse", "lamp", "fog", "mist", "smoke", "mask", "cover", "lava", "motion"];
/* Lo que no se mueve: con solo esto no hace falta repintar sin parar */
export const STILL_FX = new Set(["lamp", "mask", "cover"]);
const CLOUDS = ["fog", "mist", "smoke"];
const MAX_LIGHT_POLY = 96;
export const MAX_MASK = 90000;                 // letras de la máscara de movimiento
const MAX_FX = 300, MAX_POINTS = 30000, MAX_LOOP = 4000;

const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
const color = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v || "")) ? v : d);
const r2 = v => Math.round(v * 100) / 100;
/* Un trazo con demasiados puntos se aclara (uno de cada n) en vez de
   cortarse: un lazo cortado se cerraría con una recta que no existe */
const thin = (list, max) => { const a = Array.isArray(list) ? list : []; if (a.length <= max) return a; const n = Math.ceil(a.length / Math.max(1, max)); return a.filter((_, i) => i % n === 0); };
const pts = (list, max) => thin(list, max)
  .filter(p => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1]))
  .map(p => [r2(+p[0]), r2(+p[1])]);

/* Deja la lista en forma, venga de donde venga (el servidor la guarda tal cual) */
export function normalizeFx(list) {
  const out = [];
  let budget = MAX_POINTS;
  for (const raw of (Array.isArray(list) ? list : []).slice(0, MAX_FX)) {
    if (!raw || !FX_KINDS.includes(raw.k)) continue;
    const k = raw.k;
    if (k === "water" || k === "tide" || k === "mask" || k === "cover" || k === "lava") {
      const loops = [];
      for (const l of Array.isArray(raw.loops) ? raw.loops.slice(0, 200) : []) {
        if (budget < 3) break;
        const p = pts(l, Math.min(MAX_LOOP, budget));
        if (p.length < (k === "tide" ? 2 : 3)) continue;
        budget -= p.length;
        loops.push(p);
      }
      if (!loops.length) continue;
      out.push(k === "water" ? { k, loops, mode: ["still", "sea", "swamp"].includes(raw.mode) ? raw.mode : "still", color: color(raw.color, "#4a7f95") }
        : k === "tide" ? { k, loops, color: color(raw.color, "#ffffff"), a: clampN(num(raw.a, 1), 0.1, 1) }
        : { k, loops });
    } else if (k === "motion") {
      if (typeof raw.m === "string" && raw.m.length <= MAX_MASK && /^data:image\/(webp|png);base64,[A-Za-z0-9+/=]+$/.test(raw.m)) out.push({ k, m: raw.m });
    } else if (k === "river") {
      const p = pts(raw.points, Math.min(600, Math.max(2, budget)));
      if (p.length < 2) continue;
      budget -= p.length;
      out.push({ k, points: p, w: clampN(num(raw.w, 1.5), 0.2, 8), color: color(raw.color, "#4a7f95") });
    } else if (k === "fire" || k === "pulse" || k === "lamp") {
      const p = budget >= 3 ? pts(raw.p, Math.min(MAX_LIGHT_POLY, budget)) : [];
      if (p.length > 2) budget -= p.length;
      out.push({ k, x: r2(num(raw.x)), y: r2(num(raw.y)), r: clampN(num(raw.r, 3), 0.3, 30), color: color(raw.color, k === "pulse" ? "#8fb8ff" : "#ffb057"),
        ...(k === "fire" ? { s: clampN(num(raw.s, 0), 0, 3) } : {}), ...(raw.m ? { m: 1 } : {}), ...(raw.b ? { b: 1 } : {}), ...(p.length > 2 ? { p } : {}) });
    } else {
      out.push({ k, shape: raw.shape === "ellipse" ? "ellipse" : "rect",
        x: r2(num(raw.x)), y: r2(num(raw.y)), w: clampN(num(raw.w, 4), 0.5, 150), h: clampN(num(raw.h, 4), 0.5, 150),
        color: color(raw.color, k === "smoke" ? "#6f6a66" : k === "mist" ? "#c9d6e3" : "#dfe4ea"),
        d: clampN(num(raw.d, 0.6), 0.05, 1), v: clampN(num(raw.v, 1), 0, 4) });
    }
    /* Sin presupuesto se dejan de lado solo los trazos: los fuegos, las luces
       y las zonas de niebla no pesan y siguen entrando */
  }
  return out;
}

/* La foto que se mueve la pinta otro (mapmotion.js): se separa del resto. La
   misma lista da siempre el mismo resultado, para que el ambiente no rehaga
   sus máscaras a cada fotograma. */
const NO_FX = { fx: [], motion: null }, splits = new WeakMap();
export function splitFx(list) {
  if (!list || !list.length) return NO_FX;
  if (!splits.has(list)) splits.set(list, { fx: list.filter(f => f.k !== "motion"), motion: list.find(f => f.k === "motion") || null });
  return splits.get(list);
}

/* ---------- Dibujo (solo en el navegador) ---------- */

/* Ruido suave en una dimensión: tres senos que no se repiten a la vista */
const wobble = (t, s) => (Math.sin(t * 1.7 + s) + Math.sin(t * 2.9 + s * 1.3) * 0.6 + Math.sin(t * 5.3 + s * 0.7) * 0.3) / 1.9;
const hash = (i, s = 0) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

function canvas(w, h) {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

/* Destellos del agua: trazos claros y curvos en un azulejo que se repite.
   Dos capas que se mueven en sentidos distintos dan el rielar. */
let glints = null;
function glintTile() {
  if (glints) return glints;
  const S = 256, c = canvas(S, S), x = c.getContext("2d");
  x.lineCap = "round";
  for (let i = 0; i < 70; i++) {
    const px = hash(i, 1) * S, py = hash(i, 2) * S, w = 10 + hash(i, 3) * 26, a = 0.25 + hash(i, 4) * 0.55;
    x.strokeStyle = `rgba(255,255,255,${a})`; x.lineWidth = 1 + hash(i, 5) * 1.6;
    for (const [ox, oy] of [[0, 0], [-S, 0], [0, -S], [-S, -S]]) {
      x.beginPath(); x.moveTo(px + ox, py + oy); x.quadraticCurveTo(px + ox + w / 2, py + oy - 3 - hash(i, 6) * 4, px + ox + w, py + oy); x.stroke();
    }
  }
  glints = c;
  return c;
}

/* Una bocanada de niebla: varias manchas suaves juntas, para que no sea un
   círculo perfecto. Una por color. */
const puffs = new Map();
function puff(hex) {
  if (puffs.has(hex)) return puffs.get(hex);
  const S = 96, c = canvas(S, S), x = c.getContext("2d");
  for (let i = 0; i < 6; i++) {
    const cx = S / 2 + (hash(i, 9) - 0.5) * S * 0.36, cy = S / 2 + (hash(i, 10) - 0.5) * S * 0.3, r = S * (0.22 + hash(i, 11) * 0.16);
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, rgba(hex, 0.42)); g.addColorStop(0.6, rgba(hex, 0.16)); g.addColorStop(1, rgba(hex, 0));
    x.fillStyle = g; x.fillRect(0, 0, S, S);
  }
  puffs.set(hex, c);
  if (puffs.size > 12) puffs.delete(puffs.keys().next().value);
  return c;
}

/* Lo que no cambia de un fotograma a otro: los trazados y las líneas del río */
const prepared = new WeakMap();
function prep(fx) {
  let p = prepared.get(fx);
  if (p) return p;
  if (fx.k === "water" || fx.k === "tide" || fx.k === "mask" || fx.k === "cover" || fx.k === "lava") {
    const path = new Path2D();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const l of fx.loops) {
      l.forEach(([x, y], i) => { i ? path.lineTo(x, y) : path.moveTo(x, y); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
      if (fx.k !== "tide") path.closePath();
    }
    p = { path, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
  } else if (fx.k === "river") {
    const line = smooth(fx.points);
    const lanes = [];
    for (let i = 0; i < 7; i++) {
      const off = (hash(i, 21) - 0.5) * fx.w * 0.78;
      const path = new Path2D();
      offsetLine(line, off).forEach(([x, y], j) => (j ? path.lineTo(x, y) : path.moveTo(x, y)));
      lanes.push({ path, dash: [0.25 + hash(i, 22) * 0.6, 0.5 + hash(i, 23) * 1.4], speed: 0.9 + hash(i, 24) * 0.8, phase: hash(i, 25) * 10, a: 0.18 + hash(i, 26) * 0.25 });
    }
    p = { lanes };
  } else if (fx.p) {
    const path = new Path2D();
    fx.p.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
    path.closePath();
    p = { path };
  } else p = {};
  prepared.set(fx, p);
  return p;
}

/* Catmull-Rom abierto, para que el río no vaya a quiebros */
function smooth(points, steps = 6) {
  if (points.length < 3) return points;
  const out = [], n = points.length, P = i => points[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(k => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  out.push(points[n - 1]);
  return out;
}
/* La misma línea, desplazada d casillas a su izquierda */
function offsetLine(line, d) {
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    return [p[0] - (dy / L) * d, p[1] + (dx / L) * d];
  });
}

/* Pinta todos los efectos. ctx ya está en casillas (escalado a una casilla
   = 1 unidad); cell son los píxeles de una casilla en pantalla, para saber
   cuánto detalle merece la pena; t, segundos. */
export function drawFx(ctx, list, t, cell = 40) {
  if (!list || !list.length) return;
  const { mask, cover } = shared(list);
  /* El agua, menos donde la tapa un puente */
  ctx.save();
  if (cover) ctx.clip(cover, "evenodd");
  for (const fx of list) if (fx.k === "tide") drawTide(ctx, fx, t);
  for (const fx of list) if (fx.k === "water") drawWaterFx(ctx, fx, t);
  for (const fx of list) if (fx.k === "river") drawRiver(ctx, fx, t);
  ctx.restore();
  for (const fx of list) if (fx.k === "fog" || fx.k === "mist" || fx.k === "smoke") drawCloud(ctx, fx, t, cell);
  /* La luz se para en los muros: por su polígono o, si no lo trae (un plano
     de antes), por el contorno de las salas */
  for (const fx of list) {
    const draw = LIGHTS[fx.k];
    if (!draw) continue;
    const clip = fx.p ? prep(fx).path : fx.m ? mask : null;
    ctx.save();
    if (clip) ctx.clip(clip);
    draw(ctx, fx, t, cell);
    ctx.restore();
  }
}
const LIGHTS = { fire: drawFire, pulse: drawPulse, lamp: drawLamp };
/* Las máscaras de toda la lista, juntas y guardadas */
const sharedCache = new WeakMap();
function shared(list) {
  let s = sharedCache.get(list);
  if (s) return s;
  s = { mask: null, cover: null };
  const masks = list.filter(f => f.k === "mask"), covers = list.filter(f => f.k === "cover");
  if (masks.length) { s.mask = new Path2D(); for (const m of masks) s.mask.addPath(prep(m).path); }
  if (covers.length) {
    s.cover = new Path2D();
    s.cover.rect(-1000, -1000, 3000, 3000);
    for (const c of covers) s.cover.addPath(prep(c).path);
  }
  sharedCache.set(list, s);
  return s;
}

const waterPatterns = new WeakMap();
function drawWaterFx(ctx, fx, t) {
  const { path, box } = prep(fx);
  const tile = glintTile(), TILE = 4;                 // el azulejo mide 4 casillas
  let pat = waterPatterns.get(ctx);
  if (!pat) waterPatterns.set(ctx, pat = ctx.createPattern(tile, "repeat"));
  ctx.save();
  ctx.clip(path, "evenodd");
  const speed = fx.mode === "sea" ? 0.35 : fx.mode === "swamp" ? 0.06 : 0.14;
  const layers = fx.mode === "swamp" ? [[0.6, 0.2, 0.12]] : [[1, 0.35, 0.3], [-0.7, 0.55, 0.22]];
  for (const [dir, drift, a] of layers) {
    /* El brillo sube y baja despacio, no solo se desplaza */
    ctx.globalAlpha = a * (0.75 + 0.25 * Math.sin(t * 0.9 + dir * 2));
    ctx.save();
    const ox = ((t * speed * dir) % TILE + TILE) % TILE, oy = ((t * speed * drift) % TILE + TILE) % TILE;
    ctx.translate(box.x - TILE + ox, box.y - TILE + oy);
    ctx.scale(TILE / tile.width, TILE / tile.height);
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, (box.w + TILE * 2) * tile.width / TILE, (box.h + TILE * 2) * tile.height / TILE);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  /* El mar, además, sube y baja de color con el oleaje */
  if (fx.mode === "sea") {
    ctx.fillStyle = `rgba(255,255,255,${0.03 + 0.03 * Math.sin(t * 0.6)})`;
    ctx.fillRect(box.x, box.y, box.w, box.h);
  }
  ctx.restore();
}

/* La marea: el agua avanza sobre la arena y se retira, con su línea de
   espuma por delante. Es un trazo del contorno de la orilla cuyo grosor va
   y viene; lo que cae del lado del agua no se nota. */
function drawTide(ctx, fx, t) {
  const { path } = prep(fx);
  const k = (Math.sin(t * 0.55) + 1) / 2, k2 = (Math.sin(t * 0.55 - 0.9) + 1) / 2;
  const amp = fx.a || 1, reach = (0.1 + k * 0.42) * amp;
  ctx.save();
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  /* Arena mojada que deja la ola al irse */
  ctx.strokeStyle = "rgba(60,48,30,.12)"; ctx.lineWidth = ((0.1 + k2 * 0.42) * amp) * 2 + 0.2;
  ctx.stroke(path);
  /* Espuma y agua */
  ctx.strokeStyle = rgba(fx.color, (0.35 + 0.25 * (1 - k)) * (0.5 + amp / 2)); ctx.lineWidth = reach * 2 + 0.12;
  ctx.setLineDash([0.5, 0.18, 0.9, 0.12]); ctx.lineDashOffset = t * 0.08;
  ctx.stroke(path);
  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(90,150,175,.5)"; ctx.lineWidth = reach * 2;
  ctx.stroke(path);
  ctx.strokeStyle = "rgba(255,255,255,.16)"; ctx.lineWidth = reach * 1.2;
  ctx.setLineDash([0.3, 0.35]); ctx.lineDashOffset = -t * 0.2;
  ctx.stroke(path);
  ctx.restore();
}

/* El río: trazos claros a rayas que avanzan por su cauce */
function drawRiver(ctx, fx, t) {
  const { lanes } = prep(fx);
  ctx.save();
  ctx.lineCap = "round";
  for (const L of lanes) {
    ctx.strokeStyle = `rgba(255,255,255,${L.a})`;
    ctx.lineWidth = 0.05 + fx.w * 0.02;
    ctx.setLineDash(L.dash);
    ctx.lineDashOffset = -(t * L.speed + L.phase);
    ctx.stroke(L.path);
  }
  ctx.restore();
}

/* El fuego: la luz titila (crece y mengua un poco, sube y baja de fuerza),
   la llama baila y suben unas pavesas que se apagan. */
function drawFire(ctx, fx, t, cell) {
  const seed = fx.x * 13.1 + fx.y * 7.7;
  const f = wobble(t * 2.2, seed);                     // -1..1
  const r = fx.r * (0.94 + 0.06 * f);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(fx.x, fx.y, 0, fx.x, fx.y, r);
  const a = 0.13 + 0.07 * f;
  g.addColorStop(0, rgba(fx.color, a + 0.08)); g.addColorStop(0.45, rgba(fx.color, a * 0.6)); g.addColorStop(1, rgba(fx.color, 0));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2); ctx.fill();
  if (fx.s > 0 && cell * fx.s > 10) {
    /* Bocanadas de fuego que suben y se encogen: blancas abajo, rojas arriba */
    for (let i = 0; i < 9; i++) {
      const ph = (t * (1.1 + hash(i, seed) * 0.7) + hash(i, seed + 5)) % 1, s = fx.s * 0.24 * (1 - ph * 0.75);
      const px = fx.x + (hash(i, seed + 6) - 0.5) * fx.s * 0.22 * (1 - ph) + wobble(t * 4, seed + i) * fx.s * 0.05 * ph, py = fx.y + fx.s * (0.08 - ph * 0.42);
      const f = ctx.createRadialGradient(px, py, 0, px, py, s);
      f.addColorStop(0, `rgba(255,${Math.round(225 - 130 * ph)},${Math.round(130 * (1 - ph))},${0.6 * (1 - ph)})`); f.addColorStop(1, "rgba(200,40,0,0)");
      ctx.fillStyle = f; ctx.fillRect(px - s, py - s, s * 2, s * 2);
    }
    /* Pavesas */
    for (let i = 0; i < 7; i++) {
      const ph = (t * (0.35 + hash(i, seed) * 0.3) + hash(i, seed + 1)) % 1;
      const ex = fx.x + Math.sin(ph * 6 + i * 2) * fx.s * 0.22 + (hash(i, seed + 2) - 0.5) * fx.s * 0.3;
      const ey = fx.y - ph * fx.s * 1.4;
      ctx.fillStyle = `rgba(255,${150 + Math.round(80 * (1 - ph))},60,${(1 - ph) * 0.9})`;
      ctx.beginPath(); ctx.arc(ex, ey, 0.025 + 0.02 * (1 - ph), 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawPulse(ctx, fx, t) {
  const k = (Math.sin(t * 1.6 + fx.x) + 1) / 2;
  const r = fx.r * (0.85 + 0.15 * k);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(fx.x, fx.y, 0, fx.x, fx.y, r);
  g.addColorStop(0, rgba(fx.color, 0.12 + 0.16 * k)); g.addColorStop(1, rgba(fx.color, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawLamp(ctx, fx) {
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(fx.x, fx.y, 0, fx.x, fx.y, fx.r);
  g.addColorStop(0, rgba(fx.color, 0.2)); g.addColorStop(0.5, rgba(fx.color, 0.08)); g.addColorStop(1, rgba(fx.color, 0));
  ctx.fillStyle = g; ctx.fillRect(fx.x - fx.r, fx.y - fx.r, fx.r * 2, fx.r * 2);
}

/* Niebla, bruma y humo: bocanadas que se desplazan dentro de su zona y se
   desvanecen al llegar al borde, así no hay saltos al dar la vuelta. */
function drawCloud(ctx, fx, t, cell) {
  const img = puff(fx.color);
  const area = fx.w * fx.h;
  const n = Math.round(clampN(area * fx.d * (fx.k === "smoke" ? 0.9 : 0.55), 3, cell < 14 ? 40 : 110));
  const seed = fx.x * 3.1 + fx.y * 5.3;
  ctx.save();
  for (let i = 0; i < n; i++) {
    const u = hash(i, seed), v = hash(i, seed + 1), z = hash(i, seed + 2);
    let px, py, size, a;
    if (fx.k === "smoke") {
      /* Sube desde abajo, se abre y se desvanece */
      const ph = (t * 0.06 * (0.6 + z) * (fx.v || 0.3) * 4 / Math.max(1, fx.h) + u) % 1;
      px = fx.x + fx.w * (0.5 + (v - 0.5) * (0.3 + ph * 0.7)) + Math.sin(t * 0.7 + i) * 0.25 * ph;
      py = fx.y + fx.h * (1 - ph);
      size = 0.9 + ph * 2.2 + z;
      a = Math.sin(Math.PI * ph) * fx.d * 0.85;
    } else {
      const sp = (fx.k === "mist" ? 0.05 : 0.09) * (fx.v || 0.2) * (0.6 + z * 0.8);
      const fu = (u + t * sp / Math.max(1, fx.w) * 4) % 1;
      px = fx.x + fu * fx.w;
      py = fx.y + v * fx.h + Math.sin(t * 0.3 + i * 1.7) * 0.35;
      size = (fx.k === "mist" ? 2.2 : 1.6) + z * 2.2;
      a = Math.sin(Math.PI * fu) * Math.sin(Math.PI * clampN(v, 0.02, 0.98)) * fx.d * (fx.k === "mist" ? 0.75 : 1);
      a *= 0.85 + 0.15 * Math.sin(t * 0.8 + i);
    }
    if (fx.shape === "ellipse") {
      const dx = (px - (fx.x + fx.w / 2)) / (fx.w / 2), dy = (py - (fx.y + fx.h / 2)) / (fx.h / 2);
      a *= clampN(1.15 - Math.hypot(dx, dy), 0, 1);
    }
    if (a <= 0.01) continue;
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(img, px - size / 2, py - size / 2, size, size);
  }
  ctx.restore();
}

/* La niebla que pinta el DM casilla a casilla (la que estorba la vista):
   encima del velo gris de siempre, unas bocanadas que se mecen. */
export function drawCellMist(ctx, keys, t) {
  if (!keys.length) return;
  const img = puff("#e3e8ef");
  const step = keys.length > 900 ? 2 : 1;
  ctx.save();
  for (let i = 0; i < keys.length; i += step) {
    const [x, y] = keys[i];
    const s = x * 7.3 + y * 3.9;
    const px = x + 0.5 + Math.sin(t * 0.35 + s) * 0.35, py = y + 0.5 + Math.cos(t * 0.27 + s * 1.3) * 0.3;
    const size = 1.9 + 0.4 * Math.sin(t * 0.5 + s);
    ctx.globalAlpha = 0.32 + 0.12 * Math.sin(t * 0.6 + s * 0.5);
    ctx.drawImage(img, px - size / 2, py - size / 2, size, size);
  }
  ctx.restore();
}
