/* Trazos: de lo que hace la mano a lo que se quería dibujar. Lo comparten el
   mapa y la forja, siempre en casillas con decimales.

   - gridPath: un arrastre se vuelve una línea por la cuadrícula. Decide mirando
     el trazo entero, no el borde más cercano a cada paso: así el temblor de la
     mano no deja paredes a los lados.
   - FreeStroke: un trazo a mano que, si se deja quieto el puntero, se convierte
     en la forma que se estaba dibujando (recta, círculo, rectángulo…). */

import { edgeKey } from "./schema.js";

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const total = pts => pts.reduce((s, p, i) => (i ? s + dist(pts[i - 1], p) : 0), 0);

export function segDist(px, py, a, b) {
  const vx = b[0] - a[0], vy = b[1] - a[1];
  const len = vx * vx + vy * vy;
  const t = len ? Math.max(0, Math.min(1, ((px - a[0]) * vx + (py - a[1]) * vy) / len)) : 0;
  return Math.hypot(px - (a[0] + vx * t), py - (a[1] + vy * t));
}

/* Ramer-Douglas-Peucker: un trazo de 300 puntos se queda en 30 sin cambiar
   de forma, que es lo que viaja por la red y se guarda */
export function simplify(points, eps) {
  if (points.length < 3) return points;
  let idx = 0, max = 0;
  const a = points[0], b = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = segDist(points[i][0], points[i][1], a, b);
    if (d > max) { max = d; idx = i; }
  }
  if (max <= eps) return [a, b];
  return [...simplify(points.slice(0, idx + 1), eps).slice(0, -1), ...simplify(points.slice(idx), eps)];
}

/* Puntos a pasos iguales, para que dé igual lo deprisa que fuera la mano */
function resample(pts, step) {
  const out = [pts[0]];
  let left = step;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = dist(a, b);
    while (left <= L) {
      out.push([a[0] + (b[0] - a[0]) * left / L, a[1] + (b[1] - a[1]) * left / L]);
      left += step;
    }
    left -= L;
  }
  const end = pts[pts.length - 1];
  if (dist(out[out.length - 1], end) > 1e-6) out.push(end);
  return out;
}

/* ---------- Por la cuadrícula ---------- */

const STEP = 0.1;
/* Una casilla cuenta si el trazo cubre al menos este trozo de ella: empezar un
   pelo antes de la esquina no añade una pared de más */
const COVER = 0.4;
const startAt = (v, dir) => (dir > 0 ? Math.floor(v + COVER) : Math.ceil(v - COVER));
const endAt = (v, dir) => (dir > 0 ? Math.floor(v + 1 - COVER) : Math.ceil(v - 1 + COVER));

/* El arrastre, como esquinas de la cuadrícula: una recta, varias en ángulo o
   una diagonal de 45°. null si aún no hay arrastre (es un clic).

   El trazo se queda en su línea aunque la mano se desvíe. Solo dobla cuando se
   aparta más de «turn» casillas moviéndose casi en perpendicular: desviarse
   poco a poco no es doblar. */
export function gridPath(points, { click = 0.4, turn = 1 } = {}) {
  const pts = resample(points, STEP), p0 = pts[0];
  if (!pts.some(p => dist(p0, p) >= click)) return null;
  const found = pts.findIndex(p => dist(p0, p) >= 1.5), first = found < 0 ? pts.length - 1 : found, q = pts[first];
  const dx = q[0] - p0[0], dy = q[1] - p0[1], lean = Math.atan2(Math.abs(dy), Math.abs(dx)) / DEG;
  if (lean > 28 && lean < 62 && pts.slice(0, first).every(p => segDist(p[0], p[1], p0, q) < 0.25)) return diagonal(p0, pts[pts.length - 1], Math.sign(dx), Math.sign(dy));

  /* Un primer lado corto antes de doblar se nota en cómo arranca */
  const early = pts[Math.min(first, 7)];
  let along = Math.abs(early[0] - p0[0]) >= Math.abs(early[1] - p0[1]) ? 0 : 1;
  const segs = [{ along, line: Math.round(p0[1 - along]), from: null }];
  for (let i = 1; i < pts.length; i++) {
    const cur = segs[segs.length - 1], a = cur.along, off = pts[i][1 - a] - cur.line, side = Math.sign(off);
    if (Math.abs(off) < turn) continue;
    let j = i, lo = pts[i][a], hi = lo;
    while (j > 0 && (pts[i][1 - a] - pts[j][1 - a]) * side < 0.8) {
      j--;
      lo = Math.min(lo, pts[j][a]); hi = Math.max(hi, pts[j][a]);
      if (hi - lo > 0.4) break;
    }
    if (hi - lo > 0.4 || (pts[i][1 - a] - pts[j][1 - a]) * side < 0.8) continue;
    const corner = Math.round((lo + hi) / 2), before = segs[segs.length - 2];
    if (cur.from === corner && before && before.line === corner) { segs.pop(); continue; }   // vuelve por donde vino
    if (cur.from === null) cur.from = startAt(p0[a], Math.sign(corner - p0[a]) || 1);
    cur.to = corner;
    if (cur.from === corner) segs.pop();
    segs.push({ along: 1 - a, line: corner, from: cur.line });
  }
  const cur = segs[segs.length - 1], a = cur.along, end = pts[pts.length - 1][a];
  if (cur.from === null) {
    const dir = Math.sign(end - p0[a]) || 1;
    cur.from = startAt(p0[a], dir); cur.to = endAt(end, dir);
    if ((cur.to - cur.from) * dir < 1) { cur.from = dir > 0 ? Math.floor(p0[a]) : Math.ceil(p0[a]); cur.to = cur.from + dir; }
  } else {
    const dir = Math.sign(end - cur.from) || 1;
    cur.to = endAt(end, dir);
    if ((cur.to - cur.from) * dir < 0) cur.to = cur.from;
  }
  const at = (s, v) => (s.along ? [s.line, v] : [v, s.line]);
  const out = [at(segs[0], segs[0].from)];
  for (const s of segs) if (s.to !== s.from) out.push(at(s, s.to));
  return out.length > 1 ? out : null;
}

function diagonal(p0, end, ux, uy) {
  const x = Math.floor(p0[0] + ux * 0.35), y = Math.floor(p0[1] + uy * 0.35);
  const a = [ux > 0 ? x : x + 1, uy > 0 ? y : y + 1];
  const n = Math.max(1, endAt(((end[0] - a[0]) * ux + (end[1] - a[1]) * uy) / 2, 1));
  return [a, [a[0] + ux * n, a[1] + uy * n]];
}

/* Los trozos de una casilla de un camino, en orden: [[x1, y1], [x2, y2]] */
export function unitSteps(path) {
  const out = [];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]], n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    const ux = Math.sign(b[0] - a[0]), uy = Math.sign(b[1] - a[1]);
    for (let k = 0; k < n; k++) out.push([[a[0] + ux * k, a[1] + uy * k], [a[0] + ux * (k + 1), a[1] + uy * (k + 1)]]);
  }
  return out;
}

/* Las claves de borde de un camino, dentro de un mapa de cols × rows */
export function pathEdges(path, cols, rows) {
  const keys = new Set();
  for (const [a, b] of unitSteps(path)) {
    const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]);
    const dir = a[0] === b[0] ? "v" : a[1] === b[1] ? "h" : (b[0] - a[0]) * (b[1] - a[1]) > 0 ? "d" : "a";
    if (x < 0 || y < 0 || x > cols - (dir === "v" ? 0 : 1) || y > rows - (dir === "h" ? 0 : 1)) continue;
    keys.add(edgeKey(x, y, dir));
  }
  return [...keys];
}

/* ---------- Reconocer la forma ---------- */

const rms = list => Math.sqrt(list.reduce((s, v) => s + v * v, 0) / list.length);
const mean = list => list.reduce((s, v) => s + v, 0) / list.length;
const box = pts => { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)); };
/* El ángulo se endereza si le falta poco para un múltiplo de «every» grados */
const straighten = (ang, every, tol) => { const s = Math.round(ang / (every * DEG)) * every * DEG; return Math.abs(ang - s) <= tol * DEG ? s : ang; };

function moments(pts) {
  const cx = mean(pts.map(p => p[0])), cy = mean(pts.map(p => p[1]));
  let xx = 0, yy = 0, xy = 0;
  for (const [x, y] of pts) { xx += (x - cx) ** 2; yy += (y - cy) ** 2; xy += (x - cx) * (y - cy); }
  return { cx, cy, ang: Math.atan2(2 * xy, xx - yy) / 2 };
}

/* Curva → tramos rectos: los justos para que no se note (los muros se paran a
   mirar tramo a tramo al calcular la vista) */
const pieces = (r, sweep = TAU) => Math.max(sweep === TAU ? 24 : 8, Math.min(72, Math.ceil(sweep / (2 * Math.acos(1 - Math.min(0.5, 0.012 / r))))));

function asLine(pts, D) {
  const a = pts[0], b = pts[pts.length - 1];
  return { kind: "line", cost: 0, err: rms(pts.map(p => segDist(p[0], p[1], a, b))) / D, points: levelled(a, b) };
}
function levelled(a, b) {
  const L = dist(a, b), t = straighten(Math.atan2(b[1] - a[1], b[0] - a[0]), 45, 5);
  return [a, [a[0] + Math.cos(t) * L, a[1] + Math.sin(t) * L]];
}

function asArc(pts, D) {
  /* Círculo por mínimos cuadrados (Kåsa) */
  const { cx: mx, cy: my } = moments(pts);
  let uu = 0, vv = 0, uv = 0, uz = 0, vz = 0;
  for (const [x, y] of pts) { const u = x - mx, v = y - my, z = u * u + v * v; uu += u * u; vv += v * v; uv += u * v; uz += u * z; vz += v * z; }
  const det = uu * vv - uv * uv;
  if (Math.abs(det) < 1e-9) return null;
  const ox = (uz * vv - vz * uv) / det / 2, oy = (vz * uu - uz * uv) / det / 2, c = [mx + ox, my + oy];
  const r = mean(pts.map(p => dist(p, c)));
  if (r > D * 4) return null;
  let sweep = 0;
  const a0 = Math.atan2(pts[0][1] - c[1], pts[0][0] - c[0]);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i];
    sweep += Math.atan2((p[0] - c[0]) * (q[1] - c[1]) - (p[1] - c[1]) * (q[0] - c[0]), (p[0] - c[0]) * (q[0] - c[0]) + (p[1] - c[1]) * (q[1] - c[1]));
  }
  if (Math.abs(sweep) > TAU) return null;
  const n = pieces(r, Math.abs(sweep));
  return { kind: "arc", cost: 0.01, err: rms(pts.map(p => dist(p, c) - r)) / D,
    points: Array.from({ length: n + 1 }, (_, i) => [c[0] + Math.cos(a0 + sweep * i / n) * r, c[1] + Math.sin(a0 + sweep * i / n) * r]) };
}

function asEllipse(pts, D) {
  let { cx, cy, ang } = moments(pts);
  /* Semiejes: con puntos a pasos iguales, los extremos los da la caja girada */
  const turned = pts.map(([x, y]) => [(x - cx) * Math.cos(ang) + (y - cy) * Math.sin(ang), (y - cy) * Math.cos(ang) - (x - cx) * Math.sin(ang)]);
  const span = k => { const v = turned.map(p => p[k]).sort((a, b) => a - b), t = Math.floor(v.length * 0.02); return [v[t], v[v.length - 1 - t]]; };
  const [x0, x1] = span(0), [y0, y1] = span(1), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  let a = (x1 - x0) / 2, b = (y1 - y0) / 2;
  if (!(a > 0 && b > 0)) return null;
  const round = Math.min(a, b) / Math.max(a, b) > 0.8;
  const err = rms(turned.map(([x, y]) => { const h = Math.hypot((x - mx) / a, (y - my) / b); return Math.hypot(x - mx, y - my) * (1 - 1 / (h || 1)); })) / D;
  cx += mx * Math.cos(ang) - my * Math.sin(ang); cy += mx * Math.sin(ang) + my * Math.cos(ang);
  if (round) { a = b = (a + b) / 2; ang = 0; } else ang = straighten(ang, 90, 12);
  const n = pieces(Math.max(a, b));
  const points = Array.from({ length: n }, (_, i) => { const t = i / n * TAU, u = Math.cos(t) * a, v = Math.sin(t) * b; return [cx + u * Math.cos(ang) - v * Math.sin(ang), cy + u * Math.sin(ang) + v * Math.cos(ang)]; });
  return { kind: round ? "circle" : "ellipse", cost: round ? 0 : 0.004, err, points: [...points, points[0]] };
}

/* Las esquinas del trazo, de más a menos: cada paso quita la que menos se nota.
   En uno cerrado da igual dónde se empezó. */
function cornerSets(pts, closed, D) {
  let loop = pts, far = 0;
  if (closed) {
    const { cx, cy } = moments(pts);
    pts.forEach((p, i) => { if (dist(p, [cx, cy]) > dist(pts[far], [cx, cy])) far = i; });
    loop = [...pts.slice(far), ...pts.slice(0, far), [...pts[far]]];
  }
  let at = simplify(loop, D * 0.03).map(p => loop.indexOf(p));
  if (closed) at.pop();
  const sets = [];
  while (at.length >= 3) {
    if (at.length <= 9) sets.push(at.map(i => (i + far) % pts.length).sort((x, y) => x - y));
    let drop = -1, low = Infinity;
    at.forEach((k, i) => {
      if (!closed && (!i || i === at.length - 1)) return;
      const d = segDist(...loop[k], loop[at[(i - 1 + at.length) % at.length]], loop[at[(i + 1) % at.length]]);
      if (d < low) { low = d; drop = i; }
    });
    at = at.filter((_, i) => i !== drop);
  }
  return sets;
}

/* La recta que mejor pasa por un lado, sin las puntas (que la mano redondea) */
function sideOf(pts) {
  const cut = Math.floor(pts.length * 0.15), m = moments(pts.length > 6 ? pts.slice(cut, pts.length - cut) : pts);
  return { p: [m.cx, m.cy], u: [Math.cos(m.ang), Math.sin(m.ang)] };
}
const cross = (s, t) => {
  const d = s.u[0] * t.u[1] - s.u[1] * t.u[0];
  if (Math.abs(d) < 0.2) return null;
  const k = ((t.p[0] - s.p[0]) * t.u[1] - (t.p[1] - s.p[1]) * t.u[0]) / d;
  return [s.p[0] + s.u[0] * k, s.p[1] + s.u[1] * k];
};

/* Lo que hay que creerse para ver cada forma: entre dos que encajan parecido
   gana la más sencilla. */
function polygons(pts, closed, D) {
  const out = [];
  for (const at of cornerSets(pts, closed, D)) {
    const n = at.length, sides = closed ? n : n - 1;
    const runs = Array.from({ length: sides }, (_, i) => {
      const a = at[i], b = at[(i + 1) % n];
      return b > a ? pts.slice(a, b + 1) : [...pts.slice(a), ...pts.slice(0, b + 1)];
    });
    if (runs.some(r => total(r) < D * 0.12)) continue;
    const free = runs.map(sideOf), square = squared(free, runs);
    for (const lines of square ? [free, square] : [free]) {
      const v = at.map((k, i) => {
        if (!closed && !i) return onto(lines[0], pts[k]);
        if (!closed && i === n - 1) return onto(lines[sides - 1], pts[k]);
        return cross(lines[(i - 1 + sides) % sides], lines[i % sides]);
      });
      if (v.some((c, i) => !c || dist(c, pts[at[i]]) > D * 0.2)) continue;
      const add = (kind, cost, w) => {
        const loop = closed ? [...w, w[0]] : w;
        out.push({ kind, cost, points: loop, err: rms(pts.map(p => { let d = Infinity; for (let i = 1; i < loop.length; i++) d = Math.min(d, segDist(p[0], p[1], loop[i - 1], loop[i])); return d; })) / D });
      };
      const right = lines === square;
      if (!closed) add("polyline", 0.01 + sides * (right ? 0.002 : 0.0035), v);
      else if (n === 4 && right) add("rect", 0.004, evened(v));
      else {
        const even = !right && n < 7 && regular(v);
        if (even) add(n === 3 ? "triangle" : "polygon", n === 3 ? 0.005 : 0.009, even);
        add(n === 3 ? "triangle" : "polygon", right ? n * 0.0025 : 0.004 + n * 0.0025, v);
      }
    }
  }
  return out;
}
const onto = (s, p) => { const k = (p[0] - s.p[0]) * s.u[0] + (p[1] - s.p[1]) * s.u[1]; return [s.p[0] + s.u[0] * k, s.p[1] + s.u[1] * k]; };

/* Si los lados van todos a escuadra, o casi, se ponen a escuadra de verdad. Se
   promedia el ángulo por cuatro: ahí los cuatro lados dicen lo mismo. */
function squared(lines, runs) {
  const sum = lines.reduce((t, s, i) => { const a = Math.atan2(s.u[1], s.u[0]) * 4, w = total(runs[i]); return [t[0] + Math.cos(a) * w, t[1] + Math.sin(a) * w]; }, [0, 0]);
  const real = Math.atan2(sum[1], sum[0]) / 4, ang = straighten(straighten(real, 90, 10), 45, 6);
  const out = lines.map(s => {
    const a = Math.atan2(s.u[1], s.u[0]), t = ang + Math.round((a - ang) / (90 * DEG)) * 90 * DEG;
    return Math.abs(a - t) <= 20 * DEG ? { p: s.p, u: [Math.cos(t), Math.sin(t)] } : null;
  });
  return out.every(Boolean) ? out : null;
}

/* Un rectángulo casi cuadrado era un cuadrado */
function evened(v) {
  const c = [mean(v.map(p => p[0])), mean(v.map(p => p[1]))], w = dist(v[0], v[1]), h = dist(v[1], v[2]);
  if (Math.min(w, h) / Math.max(w, h) < 0.87) return v;
  const u = [(v[1][0] - v[0][0]) / w, (v[1][1] - v[0][1]) / w], t = [(v[2][0] - v[1][0]) / h, (v[2][1] - v[1][1]) / h], m = (w + h) / 4;
  return [[-m, -m], [m, -m], [m, m], [-m, m]].map(([x, y]) => [c[0] + u[0] * x + t[0] * y, c[1] + u[1] * x + t[1] * y]);
}

function regular(v) {
  const n = v.length, c = [mean(v.map(p => p[0])), mean(v.map(p => p[1]))], rs = v.map(p => dist(p, c)), r = mean(rs);
  const way = Math.sign(v.reduce((s, p, i) => { const q = v[(i + 1) % n]; return s + (p[0] - c[0]) * (q[1] - c[1]) - (p[1] - c[1]) * (q[0] - c[0]); }, 0));
  const turns = v.map((p, i) => Math.atan2(p[1] - c[1], p[0] - c[0]) - way * i * TAU / n);
  const t0 = Math.atan2(mean(turns.map(Math.sin)), mean(turns.map(Math.cos)));
    if (rs.some(x => Math.abs(x - r) > r * 0.15) || turns.some(t => Math.abs(Math.atan2(Math.sin(t - t0), Math.cos(t - t0))) > 14 * DEG)) return null;
  /* Derecho: con un lado en horizontal o en vertical */
  const lean = t0 + way * Math.PI / n, a = straighten(lean, 90, 9) - way * Math.PI / n;
  return v.map((_, i) => [c[0] + Math.cos(a + way * i * TAU / n) * r, c[1] + Math.sin(a + way * i * TAU / n) * r]);
}

/* La forma que se ha dibujado: { kind, closed, points } o null si no se
   parece a ninguna (una pared de cueva se queda como está) */
export function recognize(raw) {
  if (raw.length < 2) return null;
  const L = total(raw), size = box(raw);
  if (size < 0.5) return null;
  let pts = resample(raw, L / 120);
  /* ¿Se cierra? Las puntas pueden quedarse cortas o cruzarse un poco */
  let best = { d: Infinity };
  const reach = Math.floor(pts.length * 0.15);
  for (let i = 0; i <= reach; i++) for (let j = pts.length - 1 - reach; j < pts.length; j++) {
    const d = dist(pts[i], pts[j]) + (i + pts.length - 1 - j) * L / 120 * 0.15;
    if (d < best.d) best = { d, i, j };
  }
  const closed = best.d < Math.max(L * 0.1, Math.min(0.5, L * 0.15));
  if (closed) pts = resample([...pts.slice(best.i, best.j + 1), pts[best.i]], L / 120).slice(0, -1);
  const D = box(pts);
  const guesses = [...(closed ? [asEllipse(pts, D)] : [asLine(pts, D), asArc(pts, D)]), ...polygons(pts, closed, D)].filter(Boolean);
  const top = guesses.reduce((a, g) => (g.err + g.cost < a.err + a.cost ? g : a));
  return top.err + top.cost < 0.04 ? { kind: top.kind, closed, points: top.points } : null;
}

/* ---------- El trazo a mano ---------- */

const HOLD = 800;   // ms con el puntero quieto; más corto, saltaba al pararse a pensar
const QUIET = 6;    // px que puede temblar sin dejar de estar quieto

export class FreeStroke {
  /* «at» es el punto en casillas y «px» el mismo en pantalla */
  constructor(at, px, { straight = false, onShape = () => {} } = {}) {
    Object.assign(this, { points: [at], straight, onShape, shape: null, still: px });
    this.wait();
  }

  wait() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const shape = this.shape || this.straight ? null : recognize(this.points);
      if (!shape) return;
      this.shape = this.base = shape;
      this.grip = this.points[this.points.length - 1];
      this.onShape(shape);
    }, HOLD);
  }

  move(at, px, straight = false) {
    if (Math.hypot(px[0] - this.still[0], px[1] - this.still[1]) > QUIET) { this.still = px; this.wait(); this.loose = !!this.base; }
    if (this.base) { if (this.loose) this.adjust(at); return; }
    if (straight) this.straight = true;
    const last = this.points[this.points.length - 1];
    if (this.straight) this.points = [this.points[0], at];
    else if (dist(at, last) > 0.05) this.points.push(at);
  }

  /* Ya con forma, seguir moviendo la ajusta: una cerrada crece o encoge desde
     su centro; una abierta gira y se estira desde donde empezó */
  adjust(at) {
    const { points, closed, kind } = this.base, n = points.length;
    if (closed) {
      const own = points.slice(0, -1), c = [mean(own.map(p => p[0])), mean(own.map(p => p[1]))];
      const k = Math.max(0.1, dist(at, c) / Math.max(0.1, dist(this.grip, c)));
      this.shape = { ...this.base, points: points.map(p => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]) };
      return;
    }
    const a = points[0], e = points[n - 1];
    if (dist(a, at) < 0.2) return;
    if (kind === "line") { this.shape = { ...this.base, points: levelled(a, at) }; return; }
    const k = dist(a, at) / Math.max(0.1, dist(a, e)), t = Math.atan2(at[1] - a[1], at[0] - a[0]) - Math.atan2(e[1] - a[1], e[0] - a[0]);
    this.shape = { ...this.base, points: points.map(([x, y]) => [a[0] + ((x - a[0]) * Math.cos(t) - (y - a[1]) * Math.sin(t)) * k, a[1] + ((x - a[0]) * Math.sin(t) + (y - a[1]) * Math.cos(t)) * k]) };
  }

  get path() { return this.shape ? this.shape.points : this.points; }

  cancel() { clearTimeout(this.timer); }

  /* Al soltar: los puntos que se guardan, o null si no hay trazo */
  end() {
    this.cancel();
    const pts = this.shape ? this.shape.points : simplify(this.points, 0.05).slice(0, 400);
    return pts.length > 1 && total(pts) > 0.3 ? pts.map(p => p.map(v => Math.round(v * 100) / 100)) : null;
  }
}
