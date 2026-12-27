/* Los golpes y los conjuros, en el tablero.

   Cada ataque que resuelve el motor lleva apuntado en el registro quién lo
   hace, a quién, con qué clase de daño y si entra (entrada.fx). Aquí eso se
   convierte en lo que se ve: la embestida y el tajo, la flecha que cruza el
   mapa, la bola de fuego, el rayo, la escarcha… Cada clase de daño tiene su
   dibujo, un crítico pega más fuerte y un fallo pasa de largo.

   Todo es función del tiempo: ninguna partícula guarda estado, así que un
   fotograma perdido no descuadra nada y al acabar no queda nada vivo. Las
   luces salen de una mancha difuminada pintada una sola vez por color. */

const TAU = Math.PI * 2;
const clamp01 = x => Math.max(0, Math.min(1, x));
const out = x => 1 - Math.pow(1 - clamp01(x), 3);          // sale rápido y frena
const h = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/* ---------- Primero caen los dados ----------
   Donde los dados ruedan en 3D (la tele y el DM), el golpe no se ve hasta que
   se paran: si no, el tablero contaría el resultado antes que ellos. */
let rolls = () => false;
const pending = new Map();
export function setRoller(fn) { rolls = fn; }
export function waitsForDice(entry) {
  if (!entry || !rolls(entry) || (pending.has(entry.id) && !pending.get(entry.id))) return false;
  if (!pending.has(entry.id)) { pending.set(entry.id, []); setTimeout(() => diceDown(entry.id), 9000); }
  return true;
}
export const whenDown = (id, run) => { const list = pending.get(id); list ? list.push(run) : run(); };
export function diceDown(id) {
  const list = pending.get(id);
  pending.set(id, null);
  if (pending.size > 60) pending.delete(pending.keys().next().value);
  (list || []).forEach(run => run());
}

/* ---------- De la palabra al dibujo ---------- */
const WORDS = [
  ["fuego", /fuego|fire|ígne/i], ["frio", /fr[ií]o|cold|hielo/i], ["rayo", /rel[aá]mpago|lightning|el[eé]ctric|rayo/i],
  ["trueno", /trueno|thunder/i], ["acido", /[aá]cid/i], ["veneno", /veneno|poison/i], ["necrotico", /necr[oó]t/i],
  ["radiante", /radiant/i], ["psiquico", /ps[ií]qui|psychic/i], ["fuerza", /fuerza|force/i],
  ["tajo", /cortante|slashing/i], ["punta", /perforante|piercing/i], ["golpe", /contundente|bludgeoning/i]
];
export function elementOf(type = "") {
  const hit = WORDS.find(([, re]) => re.test(type));
  return hit ? hit[0] : "tajo";
}
/* Claro, medio y hondo de cada clase */
const INK = {
  fuego: ["#fff1b8", "#ff9a2e", "#d8380f"], frio: ["#f2fdff", "#8fdcff", "#3b8fe0"], rayo: ["#ffffff", "#bfe0ff", "#6f8dff"],
  trueno: ["#f4f1ff", "#b9c4e8", "#7d87b8"], acido: ["#f3ffb0", "#b6ec3a", "#5c9a12"], veneno: ["#e4ffc0", "#7ed957", "#2f7d32"],
  necrotico: ["#d9c2ff", "#8a55c8", "#2a123c"], radiante: ["#fffbe6", "#ffe08a", "#f0b03c"], psiquico: ["#ffe0fb", "#f06bd0", "#8a2fb0"],
  fuerza: ["#f1e8ff", "#a98bff", "#5b46d8"], tajo: ["#ffffff", "#f4ead6", "#c9a96b"], punta: ["#ffffff", "#f4ead6", "#c9a96b"], golpe: ["#fff8ea", "#e8d4ae", "#a98a5a"],
  cura: ["#f4ffe9", "#8ff0a0", "#3fae5c"], temporal: ["#eef7ff", "#6fb6ff", "#2f6fd0"], sueno: ["#f2eaff", "#b59cf0", "#5f4aa8"], animo: ["#fff6dc", "#f0cf8c", "#c89b4a"]
};
const WEAPON = ["tajo", "punta", "golpe"];
const LIFE = 760;           // lo que dura un impacto
const TAIL = { heal: 1200, temp: 1200, sleep: 1500, buff: 1200 };

/* Prepara un efecto: cuándo sale, cuándo llega a cada uno y cuándo acaba.
   «pos» da el centro de cada ficha en casillas. */
export function startFx(rawFx, pos, t) {
  const fx = rawFx && typeof rawFx === "object" ? rawFx : {};
  const el = fx.k === "heal" ? "cura" : fx.k === "temp" ? "temporal" : fx.k === "sleep" ? "sueno" : fx.k === "buff" ? "animo" : elementOf(fx.t);
  const from = pos(fx.from);
  const to = (Array.isArray(fx.to) ? fx.to : []).filter(x => x && typeof x === "object")
    .slice(0, 20).map((x, i) => ({ ...x, i }));
  let fly = 0, cx = 0, cy = 0, n = 0;
  if (fx.k === "area") {
    for (const x of to) { const p = pos(x.id); if (p) { cx += p.x; cy += p.y; n++; } }
    if (n) { cx /= n; cy /= n; }
    fly = from && n && !fx.wave ? Math.min(420, 90 + Math.hypot(cx - from.x, cy - from.y) * 26) : 60;
  }
  for (const x of to) {
    const p = pos(x.id), d = p && from ? Math.hypot(p.x - from.x, p.y - from.y) : 0;
    x.at = fx.k === "melee" ? 130 + x.i * 130
      : fx.k === "shot" ? (el === "rayo" || el === "radiante" ? 90 : 150 + Math.min(d, 16) * 27) + x.i * 110
      : fx.k === "area" ? (fx.wave ? 120 + d * 34 : fly + (p ? Math.hypot(p.x - cx, p.y - cy) * 34 : 0))
      : 120 + x.i * 70;
    x.d = d;
  }
  const end = Math.max(TAIL[fx.k] || 0, ...to.map(x => x.at + LIFE), fly + LIFE);
  return { ...fx, el, to, fly, t0: t, end, c: n ? { x: cx, y: cy } : null, seed: (String(fx.from).charCodeAt(0) || 7) + (t % 97) };
}
/* Cuándo le llega el golpe a una ficha, en milisegundos desde ahora */
export function impactOf(run, id) {
  let at = -1;
  for (const x of run.to) if (x.id === id && x.hit !== false) at = Math.max(at, x.at);
  return at < 0 ? 0 : at;
}
/* Quien pega cuerpo a cuerpo se echa encima y vuelve: hacia dónde, y cuánto (0 a 1) */
export function lungeOf(run, t) {
  if (run.k !== "melee" || !run.to.length) return null;
  const a = t - run.t0, x = run.to.find(q => a < q.at + 190) || run.to[run.to.length - 1], k = a - (x.at - 130);
  if (k < 0 || k > 320) return null;
  return { id: x.id, k: k < 130 ? out(k / 130) : 1 - out((k - 130) / 190) };
}

/* ---------- Pinceles ---------- */
const blobs = new Map();
function blob(color) {
  let c = blobs.get(color);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d"), q = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  q.addColorStop(0, color); q.addColorStop(.35, color + "a6"); q.addColorStop(1, color + "00");
  g.fillStyle = q; g.fillRect(0, 0, 64, 64);
  blobs.set(color, c);
  return c;
}
function glow(g, x, y, r, color, a = 1) {
  if (r <= .3 || a <= .01) return;
  g.globalAlpha = Math.min(1, a);
  g.drawImage(blob(color), x - r, y - r, r * 2, r * 2);
}
function ring(g, x, y, r, w, color, a) {
  if (a <= .01 || w <= .1 || r <= 0) return;
  g.globalAlpha = Math.min(1, a); g.strokeStyle = color; g.lineWidth = w;
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
}
/* Un rayo quebrado de un punto a otro */
function bolt(g, x0, y0, x1, y1, amp, seed, w, ink, a) {
  const n = Math.max(4, Math.round(Math.hypot(x1 - x0, y1 - y0) / Math.max(6, amp * 1.3))), nx = -(y1 - y0), ny = x1 - x0, l = Math.hypot(nx, ny) || 1;
  g.beginPath(); g.moveTo(x0, y0);
  for (let i = 1; i < n; i++) { const k = i / n, j = (h(seed, i) - .5) * 2 * amp * Math.sin(k * Math.PI); g.lineTo(x0 + (x1 - x0) * k + nx / l * j, y0 + (y1 - y0) * k + ny / l * j); }
  g.lineTo(x1, y1); g.lineJoin = "round"; g.lineCap = "round";
  g.globalAlpha = a * .35; g.strokeStyle = ink[2]; g.lineWidth = w * 4.5; g.stroke();
  g.globalAlpha = a * .8; g.strokeStyle = ink[1]; g.lineWidth = w * 2; g.stroke();
  g.globalAlpha = a; g.strokeStyle = ink[0]; g.lineWidth = w * .8; g.stroke();
}
/* La media luna de un tajo, que se abre y se cierra */
function crescent(g, x, y, r, rot, k, ink, a) {
  const sweep = 2.7 * out(k * 2.2), tail = 2.7 * out((k - .34) * 1.5);
  if (sweep - tail < .02) return;
  const a0 = rot - 1.35 + tail, a1 = rot - 1.35 + sweep;
  for (const [w, c, al] of [[.42, ink[2], .45], [.26, ink[1], .9], [.12, "#ffffff", 1]]) {
    g.globalAlpha = a * al; g.fillStyle = c;
    g.beginPath(); g.arc(x, y, r, a0, a1);
    const m = (a0 + a1) / 2, ix = x - Math.cos(m) * r * w, iy = y - Math.sin(m) * r * w;
    g.quadraticCurveTo(ix + Math.cos(m) * r * (1.6 - w * 2), iy + Math.sin(m) * r * (1.6 - w * 2), x + Math.cos(a0) * r, y + Math.sin(a0) * r);
    g.fill();
  }
}

/* ---------- El impacto, según la clase de daño ----------
   a: milisegundos desde que llega. R: radio de la ficha. */
function impact(g, el, x, y, R, a, dir, crit, seed) {
  const k = clamp01(a / LIFE), ink = INK[el], P = crit ? 1.45 : 1, add = () => { g.globalCompositeOperation = "lighter"; }, plain = () => { g.globalCompositeOperation = "source-over"; };
  add();
  /* El fogonazo es común: dice «aquí» antes de que se lea el resto */
  glow(g, x, y, R * (1.1 + out(k * 3) * 1.1) * P, ink[1], 1.1 * (1 - k * 2.6));
  glow(g, x, y, R * .9 * P, ink[0], 1 - k * 5);
  const n = crit ? 1.5 : 1;
  switch (el) {
    case "fuego":
      for (let i = 0; i < 20 * n; i++) { const w = h(i, seed) * .22, q = clamp01((k - w) / (1 - w)); if (!q) continue; const A = h(i, 3) * TAU, d = R * (.2 + 1.35 * h(i, 5)) * out(q * 1.6) * P;
        const s = R * (.55 - .4 * q) * (.6 + h(i, 7)); glow(g, x + Math.cos(A) * d, y + Math.sin(A) * d * .8 - q * q * R * 1.5, s, q < .3 ? ink[0] : q < .62 ? ink[1] : ink[2], (1 - q) * .95); }
      break;
    case "frio":
      plain();
      for (let i = 0; i < 11 * n; i++) { const A = i / (11 * n) * TAU + h(i, seed) * .4, d = R * (.35 + out(k * 2) * (.8 + h(i, 2) * .8)) * P, s = R * (.34 + h(i, 4) * .3) * (1 - k * k); g.globalAlpha = (1 - k) * .95;
        const px = x + Math.cos(A) * d, py = y + Math.sin(A) * d, ux = Math.cos(A), uy = Math.sin(A); g.fillStyle = i % 2 ? ink[1] : ink[0];
        g.beginPath(); g.moveTo(px + ux * s, py + uy * s); g.lineTo(px - uy * s * .22, py + ux * s * .22); g.lineTo(px - ux * s * .5, py - uy * s * .5); g.lineTo(px + uy * s * .22, py - ux * s * .22); g.fill(); }
      add(); ring(g, x, y, R * (.8 + out(k) * 1.1) * P, R * .16 * (1 - k), ink[1], (1 - k) * .8);
      break;
    case "rayo":
      if (k < .62) for (let i = 0; i < 6 * n; i++) { const f = Math.floor(a / 55), A = h(i, f + seed) * TAU, d = R * (1 + h(i, f) * 1.1) * P; if (h(i, f + 9) > .3) bolt(g, x, y, x + Math.cos(A) * d, y + Math.sin(A) * d, R * .22, i * 7 + f, Math.max(1, R * .05), ink, 1 - k * 1.5); }
      break;
    case "trueno": case "psiquico":
      for (let i = 0; i < 4; i++) { const q = clamp01(k * 1.5 - i * .14); if (!q || q === 1) continue; const r = R * (.5 + out(q) * 2.1) * P;
        if (el === "trueno") ring(g, x, y, r, R * .2 * (1 - q), i % 2 ? ink[1] : ink[0], (1 - q) * .8);
        else { g.globalAlpha = (1 - q) * .95; g.strokeStyle = i % 2 ? ink[1] : ink[0]; g.lineWidth = R * .11 * (1 - q * .5); g.beginPath(); for (let j = 0; j <= 48; j++) { const A = j / 48 * TAU, w = r * (1 + .09 * Math.sin(A * 7 + a / 60 + i * 2)); j ? g.lineTo(x + Math.cos(A) * w, y + Math.sin(A) * w) : g.moveTo(x + Math.cos(A) * w, y + Math.sin(A) * w); } g.stroke(); } }
      break;
    case "acido": case "veneno":
      for (let i = 0; i < 16 * n; i++) { const A = h(i, seed) * TAU, v = R * (.5 + h(i, 2) * 1.2) * P, up = el === "veneno"; const px = x + Math.cos(A) * v * out(k * 1.7), py = up ? y + Math.sin(A) * v * .6 * out(k * 2) - k * R * (1 + h(i, 4)) : y + Math.sin(A) * v * out(k * 1.7) + k * k * R * 1.5, s = R * (.1 + h(i, 6) * .17) * (up ? .6 + k : 1 - k * .6);
        glow(g, px, py, s * 2.4, ink[1], (1 - k) * .7); plain(); g.globalAlpha = (1 - k) * .95; g.fillStyle = g.strokeStyle = i % 3 ? ink[1] : ink[0]; g.lineWidth = Math.max(1, R * .04); g.beginPath(); g.arc(px, py, s, 0, TAU); up ? g.stroke() : g.fill(); add(); }
      break;
    case "necrotico":
      plain(); glow(g, x, y, R * 1.7 * P, "#120618", Math.sin(k * Math.PI) * .85);
      for (let i = 0; i < 18 * n; i++) { const q = clamp01(k * 1.35 - h(i, seed) * .3); if (!q || q === 1) continue; const A = i * 2.4 + q * 2.6, d = R * 2 * (1 - out(q * .9)) * P; glow(g, x + Math.cos(A) * d, y + Math.sin(A) * d, R * .3, i % 3 ? ink[1] : ink[0], Math.sin(q * Math.PI)); }
      break;
    case "radiante": {
      const w = R * (.95 - k * .7) * P, top = y - R * 7, q = g.createLinearGradient(0, top, 0, y + R);
      q.addColorStop(0, "rgba(255,240,190,0)"); q.addColorStop(.75, "rgba(255,226,140,.75)"); q.addColorStop(1, "rgba(255,250,225,.95)");
      g.globalAlpha = Math.max(0, 1 - k * 1.25); g.fillStyle = q; g.beginPath(); g.moveTo(x - w * .45, top); g.lineTo(x + w * .45, top); g.lineTo(x + w, y + R * .5); g.quadraticCurveTo(x, y + R, x - w, y + R * .5); g.fill();
      for (let i = 0; i < 10 * n; i++) { const A = i / (10 * n) * TAU + .3, r0 = R * (.8 + out(k) * .9) * P; g.globalAlpha = (1 - k) * .9; g.strokeStyle = ink[0]; g.lineWidth = R * .07 * (1 - k); g.beginPath(); g.moveTo(x + Math.cos(A) * r0, y + Math.sin(A) * r0); g.lineTo(x + Math.cos(A) * r0 * 1.45, y + Math.sin(A) * r0 * 1.45); g.stroke(); }
      break; }
    case "fuerza":
      for (let i = 0; i < 2; i++) { const q = clamp01(k * 1.3 - i * .18), r = R * (.7 + out(q) * 1.3) * P; g.globalAlpha = (1 - q); g.strokeStyle = i ? ink[0] : ink[1]; g.lineWidth = R * .14 * (1 - q); g.beginPath(); for (let j = 0; j <= 6; j++) { const A = j / 6 * TAU + k * (i ? -1.4 : 1.4); j ? g.lineTo(x + Math.cos(A) * r, y + Math.sin(A) * r) : g.moveTo(x + Math.cos(A) * r, y + Math.sin(A) * r); } g.stroke(); }
      sparks(g, x, y, R * P, k, ink, 12 * n, seed, null);
      break;
    case "punta": {
      const L = R * 2.5 * P, q = out(k * 3), w = R * .17 * (1 - k * 1.5); if (w > 0) { g.globalAlpha = 1 - k * 1.4; g.fillStyle = "#fff"; g.save(); g.translate(x, y); g.rotate(dir); g.beginPath(); g.moveTo(-L * .5 * q, 0); g.lineTo(0, -w); g.lineTo(L * .75 * q, 0); g.lineTo(0, w); g.fill(); g.restore(); }
      sparks(g, x, y, R * P, k, ink, 12 * n, seed, dir);
      break; }
    case "golpe":
      ring(g, x, y, R * (.5 + out(k * 1.5) * 1.35) * P, R * .26 * (1 - k), ink[1], 1 - k);
      if (k < .4) { g.globalAlpha = 1 - k * 2.5; g.fillStyle = "#fff"; g.beginPath(); for (let j = 0; j < 16; j++) { const A = j / 16 * TAU + seed, r = R * (j % 2 ? .4 : 1.1 + h(j, seed) * .35) * (.6 + out(k * 4) * .5) * P; g.lineTo(x + Math.cos(A) * r, y + Math.sin(A) * r); } g.fill(); }
      plain(); for (let i = 0; i < 9 * n; i++) { const A = h(i, seed) * TAU, d = R * (.7 + h(i, 2)) * out(k * 1.6) * P; glow(g, x + Math.cos(A) * d, y + Math.sin(A) * d * .7 + R * .4, R * (.2 + k * .25), "#b8a27c", (1 - k) * .55); }
      break;
    default:
      plain(); crescent(g, x, y, R * 1.7 * P, dir - .5, k * 1.5, ink, 1);
      if (crit) crescent(g, x, y, R * 1.7 * P, dir + 1.7, (a - 110) / LIFE * 1.5, ink, 1);
      add(); sparks(g, x, y, R * P, k, ink, 10 * n, seed, dir + 1.1);
  }
  if (crit) { add(); ring(g, x, y, R * (.9 + out(k * 1.2) * 2.4), R * .12 * (1 - k), "#ffd27f", (1 - k) * .95); sparks(g, x, y, R * 1.7, k, ["#fff6dc", "#ffd27f", "#e0a840"], 18, seed + 5, null); }
  plain();
}
/* Chispas como trazos: siguen su camino y caen un poco */
function sparks(g, x, y, R, k, ink, n, seed, dir) {
  g.lineCap = "round";
  for (let i = 0; i < n; i++) { const A = dir === null ? h(i, seed) * TAU : dir + (h(i, seed) - .5) * 1.5, v = R * (.8 + h(i, 2) * 1.6), q = out(k * 1.3), b = out(Math.max(0, k - .09) * 1.3), px = x + Math.cos(A), al = 1 - k * 1.25; if (al <= 0) return;
    g.globalAlpha = al; g.strokeStyle = i % 3 ? ink[1] : ink[0]; g.lineWidth = Math.max(1, R * .06 * (1 - k));
    g.beginPath(); g.moveTo(px * 1 + Math.cos(A) * v * b, y + Math.sin(A) * v * b + k * k * R); g.lineTo(px + Math.cos(A) * v * q, y + Math.sin(A) * v * q + k * k * R); g.stroke(); }
}

/* ---------- El vuelo ---------- */
function flight(g, el, A, B, k, cell, a, seed) {
  const ink = INK[el], dir = Math.atan2(B.cy - A.cy, B.cx - A.cx), d = Math.hypot(B.cx - A.cx, B.cy - A.cy), at = q => { const lift = WEAPON.includes(el) ? Math.sin(q * Math.PI) * Math.min(d * .07, cell * .5) : 0; return [A.cx + (B.cx - A.cx) * q, A.cy + (B.cy - A.cy) * q - lift]; };
  if (WEAPON.includes(el)) {
    /* Una flecha con su estela; el arco del vuelo le da altura */
    const [x, y] = at(k), [x2, y2] = at(Math.min(1, k + .03)), an = Math.atan2(y2 - y, x2 - x) || dir, L = Math.max(14, cell * .62);
    g.globalCompositeOperation = "source-over"; g.lineCap = "round";
    for (let i = 1; i < 7; i++) { const [px, py] = at(Math.max(0, k - i * .035)), [qx, qy] = at(Math.max(0, k - (i + 1) * .035)); g.globalAlpha = .4 * (1 - i / 7); g.strokeStyle = "#fff"; g.lineWidth = Math.max(1, cell * .05); g.beginPath(); g.moveTo(px, py); g.lineTo(qx, qy); g.stroke(); }
    g.save(); g.translate(x, y); g.rotate(an); g.globalAlpha = 1; g.lineWidth = Math.max(2.5, cell * .085); g.strokeStyle = "rgba(10,8,6,.75)"; g.beginPath(); g.moveTo(-L, 0); g.lineTo(0, 0); g.stroke(); g.lineWidth = Math.max(1.3, cell * .04); g.strokeStyle = "#e2c08a"; g.stroke();
    g.fillStyle = "#f4f7fa"; g.beginPath(); g.moveTo(cell * .17, 0); g.lineTo(-cell * .06, -cell * .075); g.lineTo(-cell * .06, cell * .075); g.fill(); g.fillStyle = "#d24040"; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(-L, 0); g.lineTo(-L * 1.12, s * cell * .09); g.lineTo(-L * .82, s * cell * .07); g.lineTo(-L * .74, 0); g.fill(); } g.restore();
    return;
  }
  g.globalCompositeOperation = el === "necrotico" ? "source-over" : "lighter";
  if (el === "necrotico") { const [x, y] = at(k); glow(g, x, y, cell * .5, "#120618", .8); }
  for (let i = 0; i < 16; i++) { const q = k - i * .022; if (q < 0) break; const [x, y] = at(q), j = (h(i, Math.floor(a / 40) + seed) - .5) * cell * .16 * (i / 8); glow(g, x - Math.sin(dir) * j, y + Math.cos(dir) * j, cell * (.34 - i * .017), i < 2 ? ink[0] : i < 8 ? ink[1] : ink[2], .95 - i * .055); }
  if (el === "frio" || el === "fuerza") { const [x, y] = at(k); g.save(); g.translate(x, y); g.rotate(dir); g.globalAlpha = 1; g.fillStyle = "#fff"; g.beginPath(); g.moveTo(cell * .3, 0); g.lineTo(-cell * .08, -cell * .09); g.lineTo(-cell * .2, 0); g.lineTo(-cell * .08, cell * .09); g.fill(); g.restore(); }
}

/* Un círculo de runas que gira debajo de alguien */
function rune(g, x, y, R, k, ink, a) {
  const al = Math.sin(clamp01(k) * Math.PI) * a; if (al <= .01) return;
  g.globalCompositeOperation = "lighter"; const r = R * (1.1 + out(k * 1.6) * .45);
  glow(g, x, y, r * 1.35, ink[2], al * .55); ring(g, x, y, r, R * .06, ink[1], al); ring(g, x, y, r * .8, R * .03, ink[0], al * .8);
  g.save(); g.translate(x, y); g.rotate(k * 1.7); g.globalAlpha = al * .4; g.strokeStyle = ink[0]; g.lineWidth = R * .045;
  for (let i = 0; i < 2; i++) { g.beginPath(); for (let j = 0; j <= 3; j++) { const A = j / 3 * TAU + i * Math.PI; g.lineTo(Math.cos(A) * r * .8, Math.sin(A) * r * .8); } g.stroke(); }
  g.globalAlpha = al;
  for (let i = 0; i < 12; i++) { const A = i / 12 * TAU; g.beginPath(); g.moveTo(Math.cos(A) * r * 1.05, Math.sin(A) * r * 1.05); g.lineTo(Math.cos(A) * r * (i % 3 ? 1.13 : 1.24), Math.sin(A) * r * (i % 3 ? 1.13 : 1.24)); g.stroke(); }
  g.restore();
}

/* ---------- Un fotograma ----------
   «drawn» dice dónde se ha pintado cada ficha que se ve: lo que no se ve
   tampoco enseña de dónde sale el golpe. Devuelve si queda algo por ver. */
export function drawCombat(g, run, drawn, cell, t, toPx) {
  const a = t - run.t0;
  if (a > run.end) return false;
  if (a < 0) return true;
  const A = drawn.get(run.from), ink = INK[run.el];
  g.save();
  const magic = !WEAPON.includes(run.el);
  /* Quien lanza un conjuro lo carga un instante */
  if (A && magic && run.m && run.k !== "buff") rune(g, A.cx, A.cy, A.r, a / 620, ink, .8);
  if (run.k === "area" && run.c) {
    const [cx, cy] = toPx(run.c.x, run.c.y), reach = Math.max(cell * 1.4, (run.z || 0) * cell, ...run.to.map(x => { const p = drawn.get(x.id); return p ? Math.hypot(p.cx - cx, p.cy - cy) + p.r : 0; }));
    if (A && !run.wave && a < run.fly) flight(g, magic ? run.el : "golpe", A, { cx, cy }, a / run.fly, cell * 1.3, a, run.seed);
    if (A && run.wave) {
      /* Un cono o una línea: la oleada sale de quien la lanza */
      const k = clamp01(a / 620); g.globalCompositeOperation = "lighter";
      const dir = Math.atan2(cy - A.cy, cx - A.cx), far = Math.max(cell * 2, (run.z || 3) * cell), sp = run.s === "line" ? .06 : .46;
      if (k < 1) for (let i = 0; i < 46; i++) { const q = clamp01(k * 1.35 - h(i, 1) * .3); if (!q || q === 1) continue; const an = dir + (h(i, run.seed) - .5) * 2 * sp, d = A.r + far * out(q); glow(g, A.cx + Math.cos(an) * d, A.cy + Math.sin(an) * d, cell * (.22 + q * .5) * (run.s === "line" ? .6 : 1), q < .25 ? ink[0] : q < .6 ? ink[1] : ink[2], (1 - q) * .85); }
    } else if (a >= run.fly) {
      const k = clamp01((a - run.fly) / 700), r = reach * out(k * 1.5); g.globalCompositeOperation = "lighter";
      glow(g, cx, cy, r * 1.25, ink[1], (1 - k) * .85); glow(g, cx, cy, r * .7, ink[0], 1 - k * 2.6); ring(g, cx, cy, r, cell * .2 * (1 - k), ink[0], (1 - k) * .9);
      for (let i = 0; i < 30; i++) { const an = h(i, run.seed) * TAU, d = reach * (.25 + h(i, 4) * .8) * out(k * 1.5); glow(g, cx + Math.cos(an) * d, cy + Math.sin(an) * d - (run.el === "fuego" ? k * k * cell : 0), cell * (.42 - k * .3) * (.5 + h(i, 6)), i % 2 ? ink[1] : ink[2], (1 - k) * .9); }
    }
  }
  for (const x of run.to) {
    const B = drawn.get(x.id);
    if (!B) continue;
    const dir = A && A !== B ? Math.atan2(B.cy - A.cy, B.cx - A.cx) : -.8, late = a - x.at, miss = x.hit === false;
    if (run.k === "shot" && A && A !== B) {
      const side = (h(x.i, run.seed) > .5 ? 1 : -1) * B.r * 1.5, go = miss ? { cx: B.cx + Math.cos(dir) * cell * 1.6 - Math.sin(dir) * side, cy: B.cy + Math.sin(dir) * cell * 1.6 + Math.cos(dir) * side } : B;
      if (run.el === "rayo" || run.el === "radiante") {
        const q = a - (x.at - 90); if (q > 0 && q < 330) { g.globalCompositeOperation = "lighter"; const al = q < 230 ? 1 : 1 - (q - 230) / 100;
          if (run.el === "rayo") for (let i = 0; i < 2; i++) bolt(g, A.cx, A.cy, go.cx, go.cy, cell * .3, Math.floor(q / 60) * 3 + i + run.seed, Math.max(1.2, cell * (i ? .025 : .055)), ink, al);
          else { g.lineCap = "round"; for (const [w, c, o] of [[.34, ink[2], .35], [.17, ink[1], .8], [.06, "#ffffff", 1]]) { g.globalAlpha = al * o; g.strokeStyle = c; g.lineWidth = cell * w; g.beginPath(); g.moveTo(A.cx, A.cy); g.lineTo(go.cx, go.cy); g.stroke(); } } }
      } else {
        const born = 40 + x.i * 110, len = (x.at - born) * (miss ? 1.28 : 1), k = (a - born) / len; if (k > 0 && k < 1) flight(g, run.el, A, go, k, cell, a, run.seed + x.i);
      }
    }
    if (miss) {
      if (run.k === "melee" && late > 0 && late < 420) { g.globalCompositeOperation = "source-over"; crescent(g, B.cx - Math.cos(dir) * B.r * .9, B.cy - Math.sin(dir) * B.r * .9, B.r, dir - .5, late / 330, ["#fff", "#c4cad0", "#6b757d"], .5); }
      continue;
    }
    if (run.k === "heal" || run.k === "temp" || run.k === "buff" || run.k === "sleep") {
      const k = late / 1000; if (k <= 0 || k >= 1) continue;
      rune(g, B.cx, B.cy, B.r, k, ink, 1);
      if (run.k === "sleep") { for (let i = 0; i < 7; i++) glow(g, B.cx + Math.cos(i * 2.2 + k * 2) * B.r * .9, B.cy + Math.sin(i * 1.7 + k) * B.r * .6, B.r * .8, ink[1], Math.sin(k * Math.PI) * .35); g.globalCompositeOperation = "source-over"; g.textAlign = "center"; for (let i = 0; i < 3; i++) { const q = clamp01(k * 1.5 - i * .22); if (!q || q === 1) continue; g.globalAlpha = Math.sin(q * Math.PI); g.fillStyle = ink[0]; g.font = `700 ${Math.round(B.r * (.75 + i * .25))}px "Grenze Gotisch", serif`; g.fillText("Z", B.cx + B.r * (.4 + q * .7 + Math.sin(q * 6) * .1), B.cy - B.r * (.5 + q * 1.5)); } }
      else for (let i = 0; i < 16; i++) { const q = clamp01(k * 1.5 - h(i, 2) * .5); if (!q || q === 1) continue; const an = i * 2.4 + q * 3.2; glow(g, B.cx + Math.cos(an) * B.r * (1.15 - q * .5), B.cy + B.r * .8 - q * B.r * 2.7 + Math.sin(an) * B.r * .3, B.r * .22 * (1 - q * .5), i % 2 ? ink[0] : ink[1], Math.sin(q * Math.PI)); }
      continue;
    }
    if (late > 0 && late < LIFE) impact(g, run.el, B.cx, B.cy, B.r, late, dir, !!x.crit, run.seed + x.i);
  }
  g.restore();
  return true;
}
