/* Proponer los muros, las puertas y las ventanas de un plano.

   1. readWalls: el plano se pone a escala (16 píxeles por casilla, por eso
      hace falta la cuadrícula) y una red (mapnet.js) dice, de cada octavo de
      casilla, si ahí hay muro, puerta o ventana.
   2. traceWalls: esa mancha se adelgaza hasta su eje, se sigue como un grafo
      de trazos y cada trazo recto que cae sobre la cuadrícula pasa a sus
      bordes de casilla. Lo que no (cuevas, torres, casas giradas) queda como
      muro libre, donde está dibujado.

   Lo primero tarda y no depende de la sensibilidad; lo segundo es
   instantáneo. No usa el navegador: se puede probar con Node. */

import { runModel, resample } from "./mapnet.js";

const IN = 16, OUT = 8;          // píxeles por casilla a la entrada y a la salida de la red
const MARGIN = 1;                // casillas que se miran más allá del tablero
const WALL = 1, DOOR = 2, WINDOW = 3;
const TYPES = [, "wall", "door", "window"];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/* grid: { x, y, w, h, cols, rows } en píxeles de la imagen. Devuelve el
   campo: cuatro planos (nada, muro, puerta, ventana) con su probabilidad. */
export function readWalls(model, data, W, H, grid, channels = 4) {
  const even = n => Math.ceil((n + 2 * MARGIN) * IN / 32) * 32;
  const w = even(grid.cols), h = even(grid.rows);
  const x = resample(data, W, H, channels, grid.x - MARGIN * grid.w, grid.y - MARGIN * grid.h, grid.w / IN, grid.h / IN, w, h);
  const out = runModel(model, x, w, h), n = out.W * out.H, p = out.data;
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let c = 0; c < 4; c++) sum += p[c * n + i] = Math.exp(p[c * n + i]);
    for (let c = 0; c < 4; c++) p[c * n + i] /= sum;
  }
  return { p, w: out.W, h: out.H, cols: grid.cols, rows: grid.rows };
}

/* ---------- De mancha a trazo ---------- */

/* Dónde hay algo: lo seguro, y lo dudoso que lo toca. Los agujeritos se tapan
   para que el eje no dé vueltas a su alrededor. */
function barrier({ p, w, h }, sure) {
  const n = w * h, on = new Uint8Array(n), stack = [], weak = 1 - sure * 0.6;
  for (let i = 0; i < n; i++) if (p[i] < 1 - sure) { on[i] = 1; stack.push(i); }
  while (stack.length) {
    const i = stack.pop(), x = i % w, y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const X = x + dx, Y = y + dy, j = Y * w + X;
      if (X < 0 || Y < 0 || X >= w || Y >= h || on[j] || p[j] >= weak) continue;
      on[j] = 1; stack.push(j);
    }
  }
  const seen = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (on[i] || seen[i]) continue;
    const hole = [i]; seen[i] = 1;
    for (let q = 0; q < hole.length; q++) {
      const j = hole[q], x = j % w;
      for (const k of [x ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (k >= 0 && k < n && !on[k] && !seen[k]) { seen[k] = 1; hole.push(k); }
    }
    if (hole.length < 8) for (const j of hole) on[j] = 1;
  }
  return on;
}

/* Adelgazar a un píxel (Zhang y Suen) */
function thin(on, w, h) {
  for (let x = 0; x < w; x++) on[x] = on[(h - 1) * w + x] = 0;
  for (let y = 0; y < h; y++) on[y * w] = on[y * w + w - 1] = 0;
  let live = [];
  for (let i = 0; i < on.length; i++) if (on[i]) live.push(i);
  const ring = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1];
  for (let changed = true; changed;) {
    changed = false;
    for (const pass of [0, 1]) {
      const gone = [];
      for (const i of live) {
        let around = 0, turns = 0;
        for (let k = 0; k < 8; k++) { const a = on[i + ring[k]]; around += a; if (!a && on[i + ring[(k + 1) % 8]]) turns++; }
        if (around < 2 || around > 6 || turns !== 1) continue;
        const N = on[i - w], E = on[i + 1], S = on[i + w], O = on[i - 1];
        if (pass ? N && O && (E || S) : E && S && (N || O)) continue;
        gone.push(i);
      }
      for (const i of gone) on[i] = 0;
      if (gone.length) { changed = true; live = live.filter(i => on[i]); }
    }
  }
  return live;
}

/* El grafo de trazos: { a, b, pts }, con pts en casillas y a, b los nudos de
   sus puntas (cruces y finales). Un trazo cerrado empieza y acaba en el mismo. */
function strokes(on, live, w, field) {
  const links = i => {
    const out = [];
    for (const d of [-w, 1, w, -1]) if (on[i + d]) out.push(i + d);
    for (const [d, s, t] of [[-w + 1, -w, 1], [w + 1, w, 1], [w - 1, w, -1], [-w - 1, -w, -1]]) if (on[i + d] && !on[i + s] && !on[i + t]) out.push(i + d);
    return out;
  };
  const at = i => [((i % w) + 0.5) / OUT - MARGIN, (Math.floor(i / w) + 0.5) / OUT - MARGIN];
  const next = new Map(live.map(i => [i, links(i)])), node = new Map(), nodes = [];
  for (const i of live) {
    if (next.get(i).length === 2 || node.has(i)) continue;
    const id = nodes.length, group = [i];
    node.set(i, id);
    if (next.get(i).length > 2) for (let q = 0; q < group.length; q++) for (const j of next.get(group[q])) if (!node.has(j) && next.get(j).length > 2) { node.set(j, id); group.push(j); }
    const mid = group.map(at).reduce((s, q) => [s[0] + q[0] / group.length, s[1] + q[1] / group.length], [0, 0]);
    nodes.push(mid);
  }
  const chains = [], used = new Set();
  const walk = (from, first) => {
    const pts = [from], start = node.get(from);
    let prev = from, i = first;
    while (!node.has(i) && !used.has(i)) {
      used.add(i); pts.push(i);
      const go = next.get(i).find(j => j !== prev && (!used.has(j) || j === from));
      if (go === undefined) break;
      prev = i; i = go;
    }
    if (node.has(i)) pts.push(i);
    const end = node.get(i), line = pts.map(at);
    line[0] = nodes[start];
    if (end !== undefined) line[line.length - 1] = nodes[end];
    return { a: start, b: end === undefined ? start : end, pts: line };
  };
  for (const i of node.keys()) for (const j of next.get(i)) {
    if (node.has(j)) { if (node.get(j) !== node.get(i) && i < j) chains.push({ a: node.get(i), b: node.get(j), pts: [nodes[node.get(i)], nodes[node.get(j)]] }); }
    else if (!used.has(j)) chains.push(walk(i, j));
  }
  for (const i of live) {
    if (used.has(i) || node.has(i)) continue;
    node.set(i, nodes.length); nodes.push(at(i));
    chains.push(walk(i, next.get(i)[0]));
  }
  return { nodes, chains };
}

const lengthOf = pts => pts.reduce((s, q, i) => (i ? s + dist(pts[i - 1], q) : 0), 0);

/* Limpiar el grafo: fuera rebabas, cruces partidos en dos y nudos de paso */
function tidy(g) {
  const degree = () => { const d = new Map(); for (const c of g.chains) for (const k of [c.a, c.b]) d.set(k, (d.get(k) || 0) + 1); return d; };
  let deg = degree();
  g.chains = g.chains.filter(c => c.a === c.b || deg.get(c.a) === 1 && deg.get(c.b) === 1 || Math.min(deg.get(c.a), deg.get(c.b)) > 1 || lengthOf(c.pts) >= 0.45);
  deg = degree();
  for (const c of [...g.chains]) {
    if (c.a === c.b || deg.get(c.a) < 3 || deg.get(c.b) < 3 || lengthOf(c.pts) > 0.35) continue;
    const { a, b } = c, mid = [(g.nodes[a][0] + g.nodes[b][0]) / 2, (g.nodes[a][1] + g.nodes[b][1]) / 2];
    g.nodes[a] = mid;
    g.chains = g.chains.filter(o => o !== c);
    for (const o of g.chains) { if (o.a === b) o.a = a; if (o.b === b) o.b = a; if (o.a === a) o.pts[0] = mid; if (o.b === a) o.pts[o.pts.length - 1] = mid; }
  }
  joinThrough(g);
}
function joinThrough(g) {
  const at = new Map();
  for (const c of g.chains) for (const k of [c.a, c.b]) at.set(k, [...(at.get(k) || []), c]);
  for (const [k, list] of at) {
    if (list.length !== 2 || list[0] === list[1]) continue;
    const [c, o] = list;
    if (c.a === k) { c.pts.reverse(); [c.a, c.b] = [c.b, c.a]; }
    if (o.b === k) { o.pts.reverse(); [o.a, o.b] = [o.b, o.a]; }
    c.pts = [...c.pts, ...o.pts.slice(1)];
    c.b = o.b;
    g.chains.splice(g.chains.indexOf(o), 1);
    at.set(c.b, at.get(c.b).map(v => (v === o ? c : v)));
  }
}

/* Un muro que se corta poco antes de llegar a otro casi siempre llega: por
   una rendija se ve toda la sala. Hasta media casilla se cierra sin más;
   hasta casilla y cuarto, si la red sospecha algo por el camino. */
function bridge(g, field) {
  const { p, w, h } = field;
  const hint = (a, b) => {
    let s = 0;
    for (let i = 3; i < 6; i++) {           // el centro del hueco: las puntas ya son muro
      const x = Math.round((a[0] + (b[0] - a[0]) * i / 8 + MARGIN) * OUT - 0.5), y = Math.round((a[1] + (b[1] - a[1]) * i / 8 + MARGIN) * OUT - 0.5);
      if (x >= 0 && y >= 0 && x < w && y < h) s += 1 - p[y * w + x];
    }
    return s / 3;
  };
  const deg = new Map();
  for (const c of g.chains) for (const k of [c.a, c.b]) deg.set(k, (deg.get(k) || 0) + 1);
  for (const [k, d] of [...deg]) {
    if (d !== 1 || deg.get(k) !== 1) continue;
    const own = g.chains.find(c => c.a === k || c.b === k), line = own.a === k ? own.pts : [...own.pts].reverse(), end = line[0];
    const back = line.find(q => dist(q, end) > 0.6) || line[line.length - 1], L = dist(back, end) || 1, dir = [(end[0] - back[0]) / L, (end[1] - back[1]) / L];
    let best = null;
    for (const c of g.chains) c.pts.forEach((q, i) => {
      const far = dist(end, q);
      if (far > 1.25 || far < 0.05 || c === own && Math.abs((own.a === k ? i : c.pts.length - 1 - i) / OUT) < 2 * far + 0.5) return;
      const ahead = ((q[0] - end[0]) * dir[0] + (q[1] - end[1]) * dir[1]) / far;
      if (ahead < (far < 0.3 ? 0 : 0.8) || far > 0.5 && hint(end, q) < 0.12) return;
      const cost = far * (2 - ahead);
      if (!best || cost < best.cost) best = { cost, c, i, q };
    });
    if (!best) continue;
    const { c, i, q } = best;
    let to = i === 0 ? c.a : i === c.pts.length - 1 ? c.b : -1;
    if (to < 0) {
      to = g.nodes.push(q) - 1;
      g.chains.push({ a: to, b: c.b, pts: c.pts.slice(i) });
      c.pts = c.pts.slice(0, i + 1); c.b = to;
      deg.set(to, 2);
    }
    g.chains.push({ a: k, b: to, pts: [end, q] });
    deg.set(k, 2); deg.set(to, deg.get(to) + 1);
  }
  joinThrough(g);
}

/* Los vértices que bastan para seguir el trazo (Douglas y Peucker): devuelve índices */
function corners(pts, eps) {
  const keep = new Set([0, pts.length - 1]), todo = [[0, pts.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop(), A = pts[a], B = pts[b], L = dist(A, B);
    let far = eps, k = -1;
    for (let i = a + 1; i < b; i++) {
      const d = L > 1e-6 ? Math.abs((B[0] - A[0]) * (A[1] - pts[i][1]) - (A[0] - pts[i][0]) * (B[1] - A[1])) / L : dist(A, pts[i]);
      if (d > far) { far = d; k = i; }
    }
    if (k > 0) { keep.add(k); todo.push([a, k], [k, b]); }
  }
  return [...keep].sort((a, b) => a - b);
}

/* ---------- De trazo a muros de Mesa ---------- */

/* Qué es cada tramo del trazo: puertas y ventanas de más de media casilla, y solo si la red lo ve claro */
function openings(pts, { p, w, h }) {
  const n = w * h, s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + dist(pts[i - 1], pts[i]));
  const kind = pts.map(q => {
    const x = clamp(Math.round((q[0] + MARGIN) * OUT - 0.5), 1, w - 2), y = clamp(Math.round((q[1] + MARGIN) * OUT - 0.5), 1, h - 2), sum = [0, 0, 0, 0];
    for (let c = 1; c < 4; c++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum[c] += p[c * n + (y + dy) * w + x + dx];
    return sum[DOOR] > sum[WALL] * 1.5 && sum[DOOR] >= sum[WINDOW] ? DOOR : sum[WINDOW] > sum[WALL] ? WINDOW : WALL;
  });
  const runs = [];
  for (let i = 0; i < pts.length; i++) {
    if (kind[i] === WALL) continue;
    const last = runs[runs.length - 1];
    if (last && last.kind === kind[i] && s[i] - last.to < 0.3) last.to = s[i];
    else runs.push({ kind: kind[i], from: s[i], to: s[i] });
  }
  return { s, runs: runs.filter(r => r.to - r.from >= 0.55 && r.to - r.from < 4).map(r => ({ ...r, from: Math.max(0, r.from - 0.1), to: Math.min(s[s.length - 1], r.to + 0.1) })) };
}

/* Por dónde pasan los muros rectos: { axis, at, length } en casillas, con axis 0
   para los verticales (at es su x). Con esto gridfind.js afina el tamaño. */
export function straightWalls(field) {
  const on = barrier(field, 0.5), g = strokes(on, thin(on, field.w, field.h), field.w), out = [];
  tidy(g);
  for (const { pts } of g.chains) {
    const at = corners(pts, 0.12);
    for (let i = 1; i < at.length; i++) {
      const A = pts[at[i - 1]], B = pts[at[i]], dx = Math.abs(B[0] - A[0]), dy = Math.abs(B[1] - A[1]), axis = dx > dy ? 1 : 0, length = Math.max(dx, dy);
      if (length < 1.2 || Math.min(dx, dy) > length * 0.05) continue;
      const along = pts.slice(at[i - 1], at[i] + 1);
      out.push({ axis, at: along.reduce((s, q) => s + q[axis], 0) / along.length, length });
    }
  }
  return out;
}

/* sensitivity: 0 (solo lo muy claro) a 1 (cualquier sospecha) */
export function traceWalls(field, { sensitivity = 0.6 } = {}) {
  const { w, cols, rows } = field, edges = {}, walls = [];
  const on = barrier(field, 0.85 - 0.7 * sensitivity), g = strokes(on, thin(on, w, field.h), w);
  tidy(g);
  bridge(g, field);

  /* Fuera lo suelto y diminuto: motas, no muros. Y lo corto, si la red duda */
  const group = new Map(), root = k => { while (group.has(k) && group.get(k) !== k) k = group.get(k); return k; };
  for (const c of g.chains) group.set(root(c.a), root(c.b));
  const size = new Map(), sureAt = q => 1 - field.p[clamp(Math.round((q[1] + MARGIN) * OUT - 0.5), 0, field.h - 1) * w + clamp(Math.round((q[0] + MARGIN) * OUT - 0.5), 0, w - 1)];
  for (const c of g.chains) {
    const L = lengthOf(c.pts), t = size.get(root(c.a)) || [0, 0];
    size.set(root(c.a), [t[0] + L, t[1] + L * c.pts.reduce((s, q) => s + sureAt(q), 0) / c.pts.length]);
  }
  g.chains = g.chains.filter(c => { const [L, S] = size.get(root(c.a)); return L >= 1.2 && (L >= 4 || S / L >= 1.05 - 0.7 * sensitivity); });

  /* Qué tramos rectos caen en la cuadrícula. Los de una curva no: si no, una
     torre redonda acabaría con cuatro lados cuadrados. */
  const fixed = new Map(), snap = (k, axis, line) => { const f = fixed.get(k) || [null, null]; if (f[axis] === null) f[axis] = line; fixed.set(k, f); };
  const joins = new Map();
  for (const c of g.chains) for (const k of [c.a, c.b]) joins.set(k, (joins.get(k) || 0) + 1);
  const lines = g.chains.map((c, ci) => {
    const loop = c.a === c.b && joins.get(c.a) === 2;
    let pts = c.pts;
    if (loop) {       // cerrado y sin cruces: que empiece en una esquina
      const at = corners([...pts.slice(0, -1)], 0.12), mid = at[Math.floor(at.length / 2)] || 0;
      const turned = [...pts.slice(mid, -1), ...pts.slice(0, mid + 1)], sharp = corners(turned, 0.12)[1] || 0;
      pts = [...turned.slice(sharp, -1), ...turned.slice(0, sharp + 1)];
    }
    /* Una esquina en chaflán de menos de un tercio de casilla es una esquina */
    const at = corners(pts, 0.12).filter((e, i, all) => !i || i === all.length - 1 || dist(pts[all[i - 1]], pts[e]) > 0.3 && (i < all.length - 2 || dist(pts[e], pts[all[i + 1]]) > 0.3));
    const key = i => (i === 0 ? "n" + c.a : i === at.length - 1 ? "n" + c.b : ci + ":" + i);
    const turn = i => { const [A, B, C] = [pts[at[i ? i - 1 : at.length - 2]], pts[at[i]], pts[at[i < at.length - 1 ? i + 1 : 1]]]; const a = Math.atan2(C[1] - B[1], C[0] - B[0]) - Math.atan2(B[1] - A[1], B[0] - A[0]); return Math.atan2(Math.sin(a), Math.cos(a)) * 180 / Math.PI; };
    const segs = at.slice(1).map((e, i) => {
      const A = pts[at[i]], B = pts[e], dx = Math.abs(B[0] - A[0]), dy = Math.abs(B[1] - A[1]), L = Math.hypot(dx, dy);
      const axis = dx > dy ? 1 : 0, along = pts.slice(at[i], e + 1);          // axis: la coordenada que no cambia
      const mean = along.length > 4 ? along.slice(1, -1).reduce((s, q) => s + q[axis], 0) / (along.length - 2) : (A[axis] + B[axis]) / 2;
      const line = Math.round(mean), t0 = i || loop ? turn(i) : 90, t1 = i < at.length - 2 || loop ? turn(i + 1) : 90;
      const bends = t => Math.abs(t) > 8 && Math.abs(t) < 62;
      const ok = L >= 0.7 && Math.min(dx, dy) <= Math.max(0.2, L * 0.07) && Math.abs(mean - line) <= 0.3 && !(L < 4 && bends(t0) && bends(t1) && t0 * t1 > 0);
      if (ok) { snap(key(i), axis, line); snap(key(i + 1), axis, line); }
      return { ok, axis, line, L };
    });
    return { c, pts, at, key, segs };
  });

  const put = (x, y, dir, kind) => {
    if (x < 0 || y < 0 || x > cols - (dir === "h" ? 1 : 0) || y > rows - (dir === "v" ? 1 : 0)) return;
    const k = `${x},${y},${dir}`, rank = [0, 1, 3, 2];
    if (!edges[k] || rank[TYPES.indexOf(edges[k])] < rank[kind]) edges[k] = TYPES[kind];
  };
  const inside = ([x, y]) => x >= -0.05 && y >= -0.05 && x <= cols + 0.05 && y <= rows + 0.05;
  const free = (line, kind) => {
    const out = [];
    for (const q of line) {
      if (!inside(q)) { if (out.length > 1) walls.push({ type: TYPES[kind], points: out.splice(0) }); out.length = 0; continue; }
      const r = q.map(v => Math.round(v * 100) / 100), last = out[out.length - 1];
      if (!last || last[0] !== r[0] || last[1] !== r[1]) out.push(r);
    }
    if (out.length > 1) walls.push({ type: TYPES[kind], points: out });
  };

  for (const { c, pts, at, key, segs } of lines) {
    const { s, runs } = openings(pts, field);
    const place = at.map((e, i) => { const f = fixed.get(key(i)); return f ? pts[e].map((v, a) => (f[a] === null ? v : f[a])) : pts[e]; });
    const here = d => { let i = 1; while (i < at.length - 1 && s[at[i]] < d) i++; const a = s[at[i - 1]], b = s[at[i]], t = b > a ? clamp((d - a) / (b - a), 0, 1) : 0; return [0, 1].map(v => place[i - 1][v] + (place[i][v] - place[i - 1][v]) * t); };
    let loose = null;
    const flush = () => {
      if (loose) {
        /* Fuera de la cuadrícula se sigue la curva: el trazo, alisado, con más vértices que para buscar esquinas */
        const { from, to } = loose, soft = pts.map((q, i) => { const k = Math.min(3, i, pts.length - 1 - i), near = pts.slice(i - k, i + k + 1); return [0, 1].map(a => near.reduce((t, o) => t + o[a], 0) / near.length); });
        const held = at.map((e, i) => [s[e], place[i]]).filter(([d], i) => d > from + 1e-6 && d < to - 1e-6 && fixed.has(key(i)));
        const inner = [...held, ...corners(soft, 0.06).map(i => [s[i], soft[i]]).filter(([d]) => d > from + 0.25 && d < to - 0.25 && held.every(([e]) => Math.abs(e - d) > 0.25))].sort((a, b) => a[0] - b[0]);
        let d0 = from;
        const piece = (d1, kind) => { if (d1 > d0 + 1e-3) free([here(d0), ...inner.filter(([d]) => d > d0 && d < d1).map(v => v[1]), here(d1)], kind); d0 = d1; };
        for (const r of runs) if (r.to > from && r.from < to) { piece(Math.max(from, r.from), WALL); piece(Math.min(to, r.to), r.kind); }
        piece(to, WALL);
      }
      loose = null;
    };
    segs.forEach((seg, i) => {
      const s0 = s[at[i]], s1 = s[at[i + 1]];
      if (!seg.ok) { loose = { from: loose ? loose.from : s0, to: s1 }; return; }
      flush();
      const v = 1 - seg.axis, A = place[i][v], B = place[i + 1][v], lo = Math.min(A, B), hi = Math.max(A, B), kinds = new Map();
      for (let k = Math.floor(lo); k < hi; k++) if (Math.min(hi, k + 1) - Math.max(lo, k) >= 0.5) kinds.set(k, WALL);
      const line = (a, b) => free([[a, b].map(() => 0), [0, 0]].map((_, j) => { const q = [0, 0]; q[v] = j ? b : a; q[seg.axis] = seg.line; return q; }), WALL);
      /* Lo que falta hasta la esquina, si es menos de media casilla */
      const ks = [...kinds.keys()], more = q => (joins.get(q) || 2) > 1;
      const endLo = A < B ? i : i + 1, endHi = A < B ? i + 1 : i, tie = j => j > 0 && j < at.length - 1 || more(j ? c.b : c.a);
      if (!ks.length) line(lo, hi);
      else { if (lo < ks[0] - 0.05 && tie(endLo)) line(lo, ks[0]); if (hi > ks[ks.length - 1] + 1.05 && tie(endHi)) line(ks[ks.length - 1] + 1, hi); }
      for (const r of runs) {
        const a = Math.max(r.from, s0), b = Math.min(r.to, s1);
        if (b - a < 0.35) continue;
        const u0 = A + (B - A) * (a - s0) / (s1 - s0), u1 = A + (B - A) * (b - s0) / (s1 - s0), from = Math.min(u0, u1), len = Math.abs(u1 - u0), many = Math.max(1, Math.round(len - 0.3)), first = Math.round((from + len / 2) - many / 2);
        for (let k = first; k < first + many; k++) if (kinds.has(k)) kinds.set(k, r.kind);
      }
      for (const [k, kind] of kinds) seg.axis ? put(k, seg.line, "h", kind) : put(seg.line, k, "v", kind);
    });
    flush();
  }

  const count = t => Object.values(edges).filter(v => v === t).length + walls.filter(q => q.type === t).length;
  return { edges, walls, stats: { walls: count("wall"), doors: count("door"), windows: count("window"), free: walls.length } };
}
