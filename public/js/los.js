/* Muros, luz, línea de visión y distancias. El servidor lo usa para decidir
   qué se manda a cada jugador: lo que no se ve no viaja por la red. */

import { cellKey, edgeKey, footprint } from "./schema.js";

/* Qué corta la vista y qué corta el paso. Solo la ventana los distingue: se ve
   a través, pero no se cruza andando. */
export const BLOCKS = { wall: true, door: true, doorOpen: false, window: false };
const SOLID = { ...BLOCKS, window: true };

/* ---------- Muros en diagonal ----------
   Además de los bordes, un muro puede cruzar una casilla de esquina a
   esquina: "x,y,d" va de arriba a la izquierda a abajo a la derecha (\) y
   "x,y,a" de arriba a la derecha a abajo a la izquierda (/). Sirven para salas
   en diagonal o redondas. La visión se corta con geometría de verdad: un rayo
   que cruza el muro no pasa. La casilla que atraviesa queda como pared: se
   ve, pero no se pisa. */
export const isDiagonal = key => /,(d|a)$/.test(key);

/* Además, los muros libres (map.walls): trazos con puntos en casillas que
   cortan la vista y el paso con la misma geometría, sin dejar casillas sin
   suelo. Los tramos se reparten en cubos de 4×4 casillas para no comprobar
   cada rayo contra todos los muros de un plano grande. */
const BUCKET = 4;
const sightCache = new WeakMap(), moveCache = new WeakMap(), roomWallCache = new WeakMap();
const ALL_WALLS = { wall: true, door: true, doorOpen: true, window: true };
const bucketKey = (bx, by) => (by + 32768) * 65536 + (bx + 32768);
function diagonals(map, table = BLOCKS) {
  const edges = map.edges || {};
  const free = map.walls || [];
  const diagCache = table === SOLID ? moveCache : table === ALL_WALLS ? roomWallCache : sightCache;
  let hit = diagCache.get(edges);
  if (hit && hit.free === free) return hit;
  const segs = [], cells = new Set();
  const add = (x1, y1, x2, y2) => segs.push({
    x1, y1, x2, y2,
    minx: Math.min(x1, x2), maxx: Math.max(x1, x2), miny: Math.min(y1, y2), maxy: Math.max(y1, y2)
  });
  if (table !== ALL_WALLS) {
    for (const [key, type] of Object.entries(edges)) {
      if (!table[type]) continue;
      const c1 = key.indexOf(","), c2 = key.indexOf(",", c1 + 1);
      const dir = key.slice(c2 + 1);
      if (dir !== "d" && dir !== "a") continue;
      const x = +key.slice(0, c1), y = +key.slice(c1 + 1, c2);
      if (dir === "d") add(x, y, x + 1, y + 1); else add(x + 1, y, x, y + 1);
      cells.add(cellKey(x, y));
    }
  }
  for (const w of free) {
    if (!table[w.type || "wall"]) continue;
    for (let i = 1; i < w.points.length; i++) add(w.points[i - 1][0], w.points[i - 1][1], w.points[i][0], w.points[i][1]);
  }
  const buckets = new Map();
  segs.forEach((w, i) => {
    for (let by = Math.floor(w.miny / BUCKET); by <= Math.floor(w.maxy / BUCKET); by++)
      for (let bx = Math.floor(w.minx / BUCKET); bx <= Math.floor(w.maxx / BUCKET); bx++) {
        const k = bucketKey(bx, by);
        let list = buckets.get(k);
        if (!list) buckets.set(k, list = []);
        list.push(i);
      }
  });
  hit = { segs, cells, buckets, free, stamp: new Uint32Array(segs.length), tick: 0 };
  diagCache.set(edges, hit);
  return hit;
}

const sightEdgeCache = new WeakMap(), moveEdgeCache = new WeakMap(), cellGridCache = new WeakMap();
const EMPTY_OBJ = {};
function edgeGrid(map, table = BLOCKS) {
  const edges = map.edges || EMPTY_OBJ;
  const cols = map.cols || 0, rows = map.rows || 0;
  const cache = table === SOLID ? moveEdgeCache : sightEdgeCache;
  let hit = cache.get(edges);
  if (hit && hit.cols === cols && hit.rows === rows) return hit;
  const vStride = cols + 1;
  const v = new Uint8Array(vStride * rows);
  const h = new Uint8Array(cols * (rows + 1));
  let count = 0;
  for (const [key, type] of Object.entries(edges)) {
    if (!table[type]) continue;
    const c1 = key.indexOf(","), c2 = key.indexOf(",", c1 + 1);
    const dir = key.slice(c2 + 1);
    if (dir !== "v" && dir !== "h") continue;
    const x = +key.slice(0, c1), y = +key.slice(c1 + 1, c2);
    if (dir === "v") {
      if (x >= 0 && x <= cols && y >= 0 && y < rows) { v[y * vStride + x] = 1; count++; }
    } else {
      if (x >= 0 && x < cols && y >= 0 && y <= rows) { h[y * cols + x] = 1; count++; }
    }
  }
  hit = { cols, rows, vStride, v, h, has: count > 0 };
  cache.set(edges, hit);
  return hit;
}

function cellGrid(map) {
  const cells = map.cells || EMPTY_OBJ;
  const cols = map.cols || 0, rows = map.rows || 0;
  let hit = cellGridCache.get(cells);
  if (hit && hit.cols === cols && hit.rows === rows) return hit;
  const g = new Uint8Array(cols * rows);
  const lit = [];
  let hasObscure = false;
  for (const [key, kind] of Object.entries(cells)) {
    if (kind === "lit") {
      lit.push(key);
      const c = key.indexOf(","), x = +key.slice(0, c), y = +key.slice(c + 1);
      if (x >= 0 && y >= 0 && x < cols && y < rows) g[y * cols + x] = 3;
    } else if (kind === "fog" || kind === "dark") {
      const c = key.indexOf(","), x = +key.slice(0, c), y = +key.slice(c + 1);
      if (x >= 0 && y >= 0 && x < cols && y < rows) { g[y * cols + x] = kind === "dark" ? 2 : 1; hasObscure = true; }
    }
  }
  hit = { cols, rows, g, lit, hasObscure };
  cellGridCache.set(cells, hit);
  return hit;
}

/* Casillas que un muro diagonal deja sin suelo */
export const wallCell = (map, x, y) => diagonals(map, SOLID).cells.has(cellKey(x, y));

/* ¿El segmento entre dos centros de casilla cruza algún muro diagonal?
   Tocarlo en su extremo cuenta como cruzarlo (así no se cuela la vista por la
   junta de dos tramos); que el rayo empiece o acabe sobre el muro, no. */
export function crossesDiagonal(map, x0, y0, x1, y1, table = BLOCKS) {
  const D = diagonals(map, table);
  if (!D.segs.length) return false;
  const ax = x0 + 0.5, ay = y0 + 0.5, bx = x1 + 0.5, by = y1 + 0.5;
  const lx = ax < bx ? ax : bx, hx = ax > bx ? ax : bx;
  const ly = ay < by ? ay : by, hy = ay > by ? ay : by;
  const rx = bx - ax, ry = by - ay;
  const tick = ++D.tick;
  const qy0 = Math.floor(ly / BUCKET), qy1 = Math.floor(hy / BUCKET);
  const qx0 = Math.floor(lx / BUCKET), qx1 = Math.floor(hx / BUCKET);
  for (let qy = qy0; qy <= qy1; qy++)
    for (let qx = qx0; qx <= qx1; qx++) {
      const list = D.buckets.get(bucketKey(qx, qy));
      if (!list) continue;
      for (let li = 0; li < list.length; li++) {
        const i = list[li];
        if (D.stamp[i] === tick) continue;
        D.stamp[i] = tick;
        const w = D.segs[i];
        if (w.maxx < lx || w.minx > hx || w.maxy < ly || w.miny > hy) continue;
        const sx = w.x2 - w.x1, sy = w.y2 - w.y1;
        const den = rx * sy - ry * sx;
        if (Math.abs(den) < 1e-9) continue;                  // paralelos
        const px = w.x1 - ax, py = w.y1 - ay;
        const t = (px * sy - py * sx) / den;                 // a lo largo del rayo
        const u = (px * ry - py * rx) / den;                 // a lo largo del muro
        if (t > 1e-6 && t < 1 - 1e-6 && u >= -1e-6 && u <= 1 + 1e-6) return true;
      }
    }
  return false;
}

/* Un muro vive en el borde de una casilla: "x,y,v" es su lado izquierdo y
   "x,y,h" el de arriba, así las paredes quedan entre casillas. */
export function blocksBetween(map, x1, y1, x2, y2, table = BLOCKS) {
  let key = null;
  if (y1 === y2 && x2 === x1 + 1) key = edgeKey(x2, y1, "v");
  else if (y1 === y2 && x2 === x1 - 1) key = edgeKey(x1, y1, "v");
  else if (x1 === x2 && y2 === y1 + 1) key = edgeKey(x1, y2, "h");
  else if (x1 === x2 && y2 === y1 - 1) key = edgeKey(x1, y1, "h");
  return key ? !!table[map.edges[key]] : false;
}

function blocksGrid(eg, x1, y1, x2, y2) {
  if (!eg.has) return false;
  if (y1 === y2) {
    const x = x2 > x1 ? x2 : x1;
    return x >= 0 && x <= eg.cols && y1 >= 0 && y1 < eg.rows ? eg.v[y1 * eg.vStride + x] === 1 : false;
  }
  const y = y2 > y1 ? y2 : y1;
  return x1 >= 0 && x1 < eg.cols && y >= 0 && y <= eg.rows ? eg.h[y * eg.cols + x1] === 1 : false;
}

/* Se recorre el segmento entre dos casillas y se comprueba cada borde que
   cruza. En diagonal basta con que uno de los dos rodeos esté libre, para que
   una esquina no corte la vista de forma antinatural. */
function hasSightGrid(map, eg, hasDiag, x0, y0, x1, y1) {
  if (x0 === x1 && y0 === y1) return true;
  if (hasDiag && crossesDiagonal(map, x0, y0, x1, y1)) return false;
  if (!eg.has) return true;
  const dx = x1 - x0, dy = y1 - y0;
  const steps = (Math.abs(dx) + Math.abs(dy)) * 4 + 4;
  const ox = x0 + 0.5, oy = y0 + 0.5;
  let cx = x0, cy = y0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const nx = Math.floor(ox + dx * t);
    const ny = Math.floor(oy + dy * t);
    if (nx === cx && ny === cy) continue;
    if (nx !== cx && ny !== cy) {
      const viaX = !blocksGrid(eg, cx, cy, nx, cy) && !blocksGrid(eg, nx, cy, nx, ny);
      const viaY = !blocksGrid(eg, cx, cy, cx, ny) && !blocksGrid(eg, cx, ny, nx, ny);
      if (!viaX && !viaY) return false;
    } else if (blocksGrid(eg, cx, cy, nx, ny)) return false;
    cx = nx; cy = ny;
  }
  return true;
}

export function hasSight(map, x0, y0, x1, y1) {
  if (x0 === x1 && y0 === y1) return true;
  return hasSightGrid(map, edgeGrid(map, BLOCKS), diagonals(map, BLOCKS).segs.length > 0, x0, y0, x1, y1);
}

export const onMap = (c, map) =>
  !!map && c.mx !== null && c.mapId === map.id && c.mx < map.cols && c.my < map.rows;

/* Las casillas que ocupa una ficha: un ogro grande llena 2×2. */
export function occupied(c) {
  const n = footprint(c);
  const out = [];
  for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) out.push([c.mx + dx, c.my + dy]);
  return out;
}

/* ¿Cabe aquí? Una criatura grande ocupa un cuadrado de casillas, así que tiene
   que entrar en el mapa, no puede quedarse a caballo de un muro y no puede
   meterse encima de otra. Un ogro de 2×2 no pasa por una puerta de una casilla,
   que es justo lo que queremos que se note en la mesa. */
export function fits(map, chars, who, x, y) {
  const n = footprint(who);
  if (x < 0 || y < 0 || x + n > map.cols || y + n > map.rows) return "No cabe dentro del mapa";
  for (let dy = 0; dy < n; dy++) {
    for (let dx = 0; dx < n; dx++) {
      const cx = x + dx, cy = y + dy;
      if (wallCell(map, cx, cy)) return "Hay un muro por medio";
      if (dx && blocksBetween(map, cx - 1, cy, cx, cy, SOLID)) return "Hay un muro por medio";
      if (dy && blocksBetween(map, cx, cy - 1, cx, cy, SOLID)) return "Hay un muro por medio";
    }
  }
  const mine = new Set();
  for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) mine.add(cellKey(x + dx, y + dy));
  for (const other of chars) {
    if (other.id === who.id || other.mx === null || other.mapId !== map.id) continue;
    for (const [ox, oy] of occupied(other)) {
      if (mine.has(cellKey(ox, oy))) return `Ahí está ${other.name}`;
    }
  }
  return null;
}

/* ---------- Distancias ---------- */
/* Regla del manual básico: cada casilla en diagonal cuenta como una. Con la
   variante "alt" la segunda diagonal cuesta el doble (5-10-5). */
export function gridDistance(ax, ay, bx, by, mode = "5e") {
  const dx = Math.abs(bx - ax), dy = Math.abs(by - ay);
  const diag = Math.min(dx, dy), straight = Math.max(dx, dy) - diag;
  return mode === "alt" ? straight + diag + Math.floor(diag / 2) : straight + diag;
}
export const feetBetween = (map, ax, ay, bx, by) =>
  gridDistance(ax, ay, bx, by, map.diagonals) * (map.feet || 5);

/* Distancia entre dos fichas, contando el tamaño de cada una. */
export function feetChars(map, a, b) {
  let best = Infinity;
  for (const [ax, ay] of occupied(a)) for (const [bx, by] of occupied(b)) {
    best = Math.min(best, gridDistance(ax, ay, bx, by, map.diagonals));
  }
  return best * (map.feet || 5);
}

/* Pies entre dos fichas, o null si no están las dos en el mismo mapa */
export function feetApart(maps, a, b) {
  const map = (maps || []).find(m => m.id === a.mapId);
  return map && onMap(a, map) && onMap(b, map) ? feetChars(map, a, b) : null;
}

/* ---------- Alcance de movimiento ----------
   Hasta dónde llega una ficha con lo que le queda de velocidad, respetando
   muros (rectos y diagonales) y el terreno difícil, que cuesta el doble: cada
   casilla difícil en la que se entra gasta dos. Las diagonales cuentan como
   manda el mapa (5e o la variante 5-10-5). Como los costes ya no son todos
   iguales, se reparte por cubos de coste (Dijkstra con enteros pequeños). */
export const roughCell = (map, x, y) => !!(map.rough && map.rough[cellKey(x, y)]);

function canStep(map, x0, y0, x1, y1) {
  if (x1 < 0 || y1 < 0 || x1 >= map.cols || y1 >= map.rows) return false;
  if (wallCell(map, x1, y1)) return false;
  const dx = x1 - x0, dy = y1 - y0;
  const stop = (ax, ay, bx, by) => blocksBetween(map, ax, ay, bx, by, SOLID);
  if (dx && dy) {
    const viaX = !stop(x0, y0, x1, y0) && !stop(x1, y0, x1, y1);
    const viaY = !stop(x0, y0, x0, y1) && !stop(x0, y1, x1, y1);
    if (!viaX && !viaY) return false;
  } else if (stop(x0, y0, x1, y1)) return false;
  return !crossesDiagonal(map, x0, y0, x1, y1, SOLID);
}

export function reachableCells(map, from, feet, { blocked = null, budgetSquares = null } = {}) {
  const step = map.feet || 5;
  const budget = budgetSquares !== null ? budgetSquares : Math.max(0, Math.floor(feet / step));
  const out = new Map([[cellKey(from.x, from.y), 0]]);
  if (!budget) return out;
  const alt = map.diagonals === "alt";
  /* Estado: casilla y, con la variante 5-10-5, si la próxima diagonal es
     de las caras. Se guarda el mejor coste de cada estado. */
  const best = new Map([[cellKey(from.x, from.y) + "|0", 0]]);
  const buckets = [[{ x: from.x, y: from.y, par: 0 }]];
  for (let cost = 0; cost <= budget; cost++) {
    const list = buckets[cost];
    if (!list) continue;
    for (const cur of list) {
      if (best.get(cellKey(cur.x, cur.y) + "|" + cur.par) !== cost) continue;   // ya mejorado
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = cur.x + dx, y = cur.y + dy;
        if (blocked && blocked(x, y)) continue;
        if (!canStep(map, cur.x, cur.y, x, y)) continue;
        let c = cost + (roughCell(map, x, y) ? 2 : 1), par = cur.par;
        if (dx && dy && alt) { if (par) c++; par = par ? 0 : 1; }
        if (c > budget) continue;
        const sk = cellKey(x, y) + "|" + par;
        if (best.has(sk) && best.get(sk) <= c) continue;
        best.set(sk, c);
        (buckets[c] = buckets[c] || []).push({ x, y, par });
        const k = cellKey(x, y);
        if (!out.has(k) || out.get(k) > c) out.set(k, c);
      }
    }
  }
  return out;   // casilla -> casillas gastadas
}

/* Lo que cuesta de verdad ir de una casilla a otra (en casillas), por el
   camino más barato. Si no hay camino (un teletransporte del DM), la
   distancia en línea recta. */
export function pathCost(map, from, to, opts = {}) {
  if (from.x === to.x && from.y === to.y) return 0;
  const reach = reachableCells(map, from, 0, { ...opts, budgetSquares: (map.cols + map.rows) * 4 });
  const c = reach.get(cellKey(to.x, to.y));
  return c === undefined ? gridDistance(from.x, from.y, to.x, to.y, map.diagonals) : c;
}

/* ---------- Plantillas de área ---------- */
const normalizeAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

/* Qué casillas cubre un cono, un círculo, una línea o un cuadrado. Se mide
   desde el centro de cada casilla, que es como se resuelve en la mesa. */
export function shapeCells(map, shape) {
  const step = map.feet || 5;
  const set = new Set();
  const poly = shapeOutline(shape, step);
  if (poly.length < 3) return set;
  const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
  const inner = shape.kind === "ring" ? Math.max(0, Math.min(shape.inner || 0, shape.size - 1)) / step : 0;
  for (let y = Math.floor(shape.y + Math.min(...ys)) - 1; y <= Math.ceil(shape.y + Math.max(...ys)) + 1; y++) {
    for (let x = Math.floor(shape.x + Math.min(...xs)) - 1; x <= Math.ceil(shape.x + Math.max(...xs)) + 1; x++) {
      if (x < 0 || y < 0 || x >= map.cols || y >= map.rows) continue;
      const dx = x + 0.5 - shape.x, dy = y + 0.5 - shape.y;
      if (!inPoly(poly, dx, dy)) continue;
      if (inner && Math.hypot(dx, dy) < inner) continue;
      set.add(cellKey(x, y));
    }
  }
  return set;
}

/* El contorno de una plantilla, en casillas respecto a su origen. Lo usan el
   tablero (para dibujarla) y shapeCells (para saber a quién coge): así lo que
   se ve y lo que cuenta son lo mismo. */
export function shapeOutline(s, step = 5) {
  const r = (s.size || 0) / step, a = s.angle || 0;
  const ca = Math.cos(a), sa = Math.sin(a);
  const rot = (u, v) => [u * ca - v * sa, u * sa + v * ca];
  const arc = (rad, from, to, n) => Array.from({ length: n + 1 }, (_, i) => { const t = from + (to - from) * i / n; return [Math.cos(t) * rad, Math.sin(t) * rad]; });
  switch (s.kind) {
    case "circle": case "ring": return arc(r + 0.001, 0, Math.PI * 2, 48).slice(0, -1);
    case "square": return [[-r, -r], [r, -r], [r, r], [-r, r]];
    case "cone": {
      const half = Math.min(Math.PI, ((s.coneAngle || 60) * Math.PI / 180) / 2) + 0.001;
      if (half >= Math.PI) return arc(r + 0.001, 0, Math.PI * 2, 48).slice(0, -1);
      return [[0, 0], ...arc(r + 0.001, a - half, a + half, 24)];
    }
    case "line": {
      const w = (s.width || 5) / step / 2;
      return [rot(-0.5, -w), rot(r, -w), rot(r, w), rot(-0.5, w)];
    }
    case "rect": {
      const w = (s.width || 5) / step / 2;
      return [rot(-r / 2, -w), rot(r / 2, -w), rot(r / 2, w), rot(-r / 2, w)];
    }
    case "poly": return (s.points || []).map(p => [p[0], p[1]]);
  }
  return [];
}
function inPoly(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/* ---------- Luz y visión ----------

   Tres niveles, de menos a más:

   visión verdadera   Se ve la casilla entera, pase lo que pase con el terreno.
                      La dan la visión en la oscuridad del personaje, la luz que
                      lleva encima y las casillas marcadas como luz fija.
   vista normal       El alcance del mapa, cortado por muros.
   terreno            Encima de lo anterior: la niebla deja pasar la vista a
                      medias y la oscuridad casi nada.

   La niebla no se resuelve con un sí o un no, sino con un degradado: cerca se
   ve todo, lejos solo algunas casillas sueltas, como cuando miras dentro de un
   banco de niebla de verdad. El sorteo es estable para una posición dada, de
   modo que el mapa no parpadea mientras nadie se mueve. */

export const DARK_SIGHT = 1;      // dentro de la oscuridad se ve la casilla de al lado
export const FOG_CLEAR = 2;       // dentro de la niebla se ve seguro hasta aquí
export const FOG_LIMIT = 7;       // y más allá de aquí ya no se ve nada

/* Sorteo repetible: depende solo de la casilla y de quién mira. */
function jitter(ox, oy, x, y) {
  let h = (ox * 73856093) ^ (oy * 19349663) ^ (x * 83492791) ^ (y * 2654435761);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const cellKind = (map, x, y) => (map.cells || {})[cellKey(x, y)];

/* Recorre el segmento y cuenta lo que estorba. Solo los muros cortan el
   camino: la niebla y la oscuridad se apuntan y las decide quien mira, porque
   la visión verdadera pasa por encima de ellas y la vista normal no. */
function trace(map, x0, y0, x1, y1) {
  if (x0 === x1 && y0 === y1) return { steps: 0, fog: 0, darkThrough: 0, dark: false };
  const hasDiag = diagonals(map, BLOCKS).segs.length > 0;
  if (hasDiag && crossesDiagonal(map, x0, y0, x1, y1)) return null;
  const eg = edgeGrid(map, BLOCKS), cg = cellGrid(map);
  const cols = cg.cols, rows = cg.rows, g = cg.g;
  const dx = x1 - x0, dy = y1 - y0;
  const steps = (Math.abs(dx) + Math.abs(dy)) * 4 + 4;
  const ox = x0 + 0.5, oy = y0 + 0.5;
  let cx = x0, cy = y0, hops = 0, fog = 0, darkThrough = 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const nx = Math.floor(ox + dx * t);
    const ny = Math.floor(oy + dy * t);
    if (nx === cx && ny === cy) continue;
    if (eg.has) {
      if (nx !== cx && ny !== cy) {
        const viaX = !blocksGrid(eg, cx, cy, nx, cy) && !blocksGrid(eg, nx, cy, nx, ny);
        const viaY = !blocksGrid(eg, cx, cy, cx, ny) && !blocksGrid(eg, cx, ny, nx, ny);
        if (!viaX && !viaY) return null;
      } else if (blocksGrid(eg, cx, cy, nx, ny)) return null;
    }
    cx = nx; cy = ny;
    hops++;
    const code = (cx >= 0 && cy >= 0 && cx < cols && cy < rows) ? g[cy * cols + cx] : 0;
    if (cx === x1 && cy === y1) {
      return { steps: hops, fog, darkThrough, dark: code === 2, fogHere: code === 1 };
    }
    if (code === 2) darkThrough++;
    else if (code === 1) fog++;
  }
  return { steps: hops, fog, darkThrough, dark: false };
}

/* ¿Se ve esta casilla desde ahí? Sin asignar objetos intermedios. */
function visibleFast(map, eg, cg, hasDiag, ox, oy, x, y, trueSight, range) {
  if (ox === x && oy === y) return true;
  if (hasDiag && crossesDiagonal(map, ox, oy, x, y)) return false;
  const dx = x - ox, dy = y - oy;
  const steps = (Math.abs(dx) + Math.abs(dy)) * 4 + 4;
  const fx0 = ox + 0.5, fy0 = oy + 0.5;
  const cols = cg.cols, g = cg.g, hasObs = cg.hasObscure, hasEdges = eg.has;
  let cx = ox, cy = oy, hops = 0, fog = 0, darkThrough = 0, codeEnd = 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const nx = Math.floor(fx0 + dx * t);
    const ny = Math.floor(fy0 + dy * t);
    if (nx === cx && ny === cy) continue;
    if (hasEdges) {
      if (nx !== cx && ny !== cy) {
        const viaX = !blocksGrid(eg, cx, cy, nx, cy) && !blocksGrid(eg, nx, cy, nx, ny);
        const viaY = !blocksGrid(eg, cx, cy, cx, ny) && !blocksGrid(eg, cx, ny, nx, ny);
        if (!viaX && !viaY) return false;
      } else if (blocksGrid(eg, cx, cy, nx, ny)) return false;
    }
    cx = nx; cy = ny;
    hops++;
    if (cx === x && cy === y) {
      codeEnd = hasObs ? g[cy * cols + cx] : 0;
      break;
    }
    if (hasObs) {
      const code = g[cy * cols + cx];
      if (code === 2) darkThrough++;
      else if (code === 1) fog++;
    }
  }
  if (hops <= trueSight) return true;
  const cheb = Math.max(Math.abs(dx), Math.abs(dy));
  if (cheb <= DARK_SIGHT) return true;
  if (darkThrough) return false;
  if (hops > range) return false;
  if (codeEnd === 2) return false;
  if (fog || codeEnd === 1) {
    if (hops <= FOG_CLEAR) return true;
    if (hops >= FOG_LIMIT) return false;
    const p = 1 - (hops - FOG_CLEAR) / (FOG_LIMIT - FOG_CLEAR);
    return jitter(ox, oy, x, y) < p;
  }
  return true;
}

/* Compatibilidad: sigue habiendo quien solo pregunta si hay pared de por medio */
export const sightPath = (map, x0, y0, x1, y1) => {
  const p = trace(map, x0, y0, x1, y1);
  return p ? p.steps + p.fog * 2 : null;
};

/* Las casillas de luz fija: se ven siempre, sin más condición. */
export function litCells(doc, map) {
  return new Set(cellGrid(map).lit);
}

/* ---------- Salas ----------
   El DM pinta salas sobre el plano y cada casilla lleva el número de la suya.
   No deciden nada de lo que se ve: sirven para que la cámara las encuadre,
   para el sonido «en la sala» y para proponer quién entra en combate. Para
   eso, los muros y las puertas (rectos o en diagonal) las parten en trozos.

   Un muro diagonal parte su casilla en dos triángulos, y cada uno solo toca
   dos lados: el de arriba a la derecha de un «\» toca el norte y el este.
   Por eso el recorrido va por mitades de casilla y no por casillas: así un
   muro diagonal corta la sala igual que uno recto. */
const N = 0, E = 1, S = 2, W = 3;
const STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const roomCache = new WeakMap();

function diagOf(map, x, y) {
  const edges = map.edges || {};
  return { d: !!edges[edgeKey(x, y, "d")], a: !!edges[edgeKey(x, y, "a")] };
}
/* Trozo de la casilla que da a un lado */
function partFacing(map, x, y, dir) {
  const { d, a } = diagOf(map, x, y);
  if (d && a) return String(dir);
  if (d) return dir === N || dir === E ? "0" : "1";
  if (a) return dir === N || dir === W ? "0" : "1";
  return "";
}
/* Lados que toca un trozo */
function partSides(map, x, y, part) {
  const { d, a } = diagOf(map, x, y);
  if (d && a) return [Number(part)];
  if (d) return part === "0" ? [N, E] : [S, W];
  if (a) return part === "0" ? [N, W] : [S, E];
  return [N, E, S, W];
}
function cellParts(map, x, y) {
  const { d, a } = diagOf(map, x, y);
  if (d && a) return ["0", "1", "2", "3"];
  return d || a ? ["0", "1"] : [""];
}

export function roomsOf(map) {
  const painted = map.rooms || {};
  let hit = roomCache.get(painted);
  if (hit && hit.edges === map.edges && hit.walls === map.walls) return hit.rooms;
  const of = new Map();      // casilla -> salas que la tocan
  const rooms = [];
  const seen = new Set();    // "x,y#trozo"
  for (const start of Object.keys(painted)) {
    const [sx, sy] = start.split(",").map(Number);
    for (const sp of cellParts(map, sx, sy)) {
      if (seen.has(start + "#" + sp)) continue;
      const idx = rooms.length, cells = new Set();
      const id = String(painted[start]);
      const stack = [[sx, sy, sp]];
      seen.add(start + "#" + sp);
      while (stack.length) {
        const [x, y, part] = stack.pop();
        cells.add(cellKey(x, y));
        for (const dir of partSides(map, x, y, part)) {
          const nx = x + STEP[dir][0], ny = y + STEP[dir][1];
          const nk = cellKey(nx, ny);
          if (!painted[nk] || String(painted[nk]) !== id) continue;     // otra sala, u otra cosa
          if (edgeBetween(map, x, y, nx, ny)) continue;                   // un muro o una puerta la parte
          if (freeBetween(map, x, y, nx, ny)) continue;                   // también un muro libre, de cualquier tipo
          const np = partFacing(map, nx, ny, (dir + 2) % 4);
          if (seen.has(nk + "#" + np)) continue;
          seen.add(nk + "#" + np);
          stack.push([nx, ny, np]);
        }
      }
      for (const k of cells) (of.get(k) || of.set(k, []).get(k)).push(idx);
      rooms.push([...cells]);
    }
  }
  hit = { edges: map.edges, walls: map.walls, rooms: { of, list: rooms } };
  roomCache.set(painted, hit);
  return hit.rooms;
}
/* ¿Algún muro libre, abierto o cerrado, entre los centros de dos casillas? */
function freeBetween(map, x0, y0, x1, y1) {
  const D = diagonals(map, ALL_WALLS);
  if (!D.segs.length) return false;
  const ax = x0 + 0.5, ay = y0 + 0.5, bx = x1 + 0.5, by = y1 + 0.5;
  const lx = ax < bx ? ax : bx, hx = ax > bx ? ax : bx;
  const ly = ay < by ? ay : by, hy = ay > by ? ay : by;
  const tick = ++D.tick;
  for (let qy = Math.floor(ly / BUCKET); qy <= Math.floor(hy / BUCKET); qy++)
    for (let qx = Math.floor(lx / BUCKET); qx <= Math.floor(hx / BUCKET); qx++) {
      const list = D.buckets.get(bucketKey(qx, qy));
      if (!list) continue;
      for (let li = 0; li < list.length; li++) {
        const i = list[li];
        if (D.stamp[i] === tick) continue;
        D.stamp[i] = tick;
        const w = D.segs[i];
        if (w.maxx < lx || w.minx > hx || w.maxy < ly || w.miny > hy) continue;
        const px = w.x1, py = w.y1, qxw = w.x2, qyw = w.y2;
        const d1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax), d2 = (bx - ax) * (qyw - ay) - (by - ay) * (qxw - ax);
        const d3 = (qxw - px) * (ay - py) - (qyw - py) * (ax - px), d4 = (qxw - px) * (by - py) - (qyw - py) * (bx - px);
        if (d1 * d2 <= 0 && d3 * d4 < 0) return true;
      }
    }
  return false;
}

/* Cualquier borde dibujado, abierto o cerrado: separa salas */
function edgeBetween(map, x1, y1, x2, y2) {
  let key = null;
  if (y1 === y2) key = edgeKey(Math.max(x1, x2), y1, "v");
  else key = edgeKey(x1, Math.max(y1, y2), "h");
  return !!(map.edges || {})[key];
}

/* La sala en la que está la party, como rectángulo de casillas, para que la
   cámara la encuadre. Es todo lo que el DM pintó con ese número, aunque los
   muros la partan: encuadrar no revela nada. Manda el personaje al que sigue
   la cámara; si no sigue a nadie, la sala donde esté la mayoría de los personajes en pie. Si están repartidos,
   ninguna: así la cámara no salta de una sala a otra. */
export function partyRoomFrame(doc, map, focusId = "") {
  const painted = map.rooms || {};
  const roomAt = c => { for (const [x, y] of occupied(c)) { const id = painted[cellKey(x, y)]; if (id) return String(id); } return ""; };
  const focus = doc.chars.find(c => c.id === focusId && onMap(c, map));
  let room = "";
  if (focus) room = roomAt(focus);
  else {
    const pcs = doc.chars.filter(c => c.kind === "pc" && c.hp > 0 && onMap(c, map));
    const count = new Map();
    for (const c of pcs) { const r = roomAt(c); if (r) count.set(r, (count.get(r) || 0) + 1); }
    for (const [r, n] of count) if (n * 2 > pcs.length) room = r;
  }
  if (!room) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [k, v] of Object.entries(painted)) {
    if (String(v) !== room) continue;
    const [x, y] = k.split(",").map(Number);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/* Número para una sala nueva: uno más que el mayor que haya */
export function nextRoomId(map) {
  let max = 0;
  for (const v of Object.values(map.rooms || {})) max = Math.max(max, Number(v) || 0);
  return max + 1;
}

/* Casillas que la party alcanza a ver ahora mismo. */
/* Los enemigos que la party tiene delante ahora mismo, con la misma regla con
   la que se les enseñan a los jugadores: en el mapa que ven, sin ocultar y con
   alguna de sus casillas a la vista. Los recordados y las sombras no cuentan. */
export function foesInSight(doc) {
  const s = doc.session, map = doc.maps.find(m => m.id === s.activeMapId);
  if (!map || !s.showMapToParty) return new Set();
  const out = doc.chars.filter(c => c.kind === "monster" && !c.hidden && c.mx !== null && c.mapId === map.id);
  if (!out.length || s.revealAll) return new Set(out.map(c => c.id));
  const seen = visibleCells(doc, map);
  return new Set(out.filter(c => occupied(c).some(([x, y]) => seen.has(cellKey(x, y)))).map(c => c.id));
}

export function visibleCells(doc, map) {
  const set = sightCells(doc, map);
  if (!map) return set;

  /* Lo que el DM decide a mano manda sobre todo lo demás */
  for (const [k, v] of Object.entries(map.vis || {})) {
    if (v === "show") set.add(k);
    else if (v === "hide") set.delete(k);
  }
  return set;
}

/* Lo que se ve por línea de visión, luz y terreno */
function sightCells(doc, map) {
  const set = new Set();
  if (!map) return set;

  const cols = map.cols, rows = map.rows;
  const eg = edgeGrid(map, BLOCKS), cg = cellGrid(map);
  const hasDiag = diagonals(map, BLOCKS).segs.length > 0;
  const seenBits = new Uint8Array(cols * rows);

  /* La luz fija se ve siempre: es una antorcha de pared, y está encendida. */
  for (const k of cg.lit) {
    set.add(k);
    const c = k.indexOf(","), x = +k.slice(0, c), y = +k.slice(c + 1);
    if (x >= 0 && y >= 0 && x < cols && y < rows) seenBits[y * cols + x] = 1;
  }

  for (const c of doc.chars) {
    if (c.kind !== "pc" || c.hp <= 0 || !onMap(c, map)) continue;
    const trueSight = Math.min(40, Math.max(c.vision || 0, c.light || 0));
    const range = Math.min(60, map.dark ? trueSight : Math.max(map.radius, trueSight));
    const reach = Math.max(trueSight, range);
    if (!reach) continue;
    const lim = reach * reach + reach * 0.6;
    const y0 = Math.max(0, c.my - reach), y1 = Math.min(rows - 1, c.my + reach);
    const x0 = Math.max(0, c.mx - reach), x1 = Math.min(cols - 1, c.mx + reach);
    for (let y = y0; y <= y1; y++) {
      const dy = y - c.my, dy2 = dy * dy, rowOff = y * cols;
      for (let x = x0; x <= x1; x++) {
        const dx = x - c.mx;
        if (dx * dx + dy2 > lim) continue;
        const idx = rowOff + x;
        if (seenBits[idx]) continue;
        if (visibleFast(map, eg, cg, hasDiag, c.mx, c.my, x, y, trueSight, range)) {
          seenBits[idx] = 1;
          set.add(x + "," + y);
        }
      }
    }
  }
  return set;
}

function cellUnion(seen, explored) {
  if (!explored) return seen instanceof Set ? seen : new Set(seen || []);
  const cells = new Set(seen || []);
  for (const k of explored) cells.add(k);
  return cells;
}

/* Los muros libres que pasan por lo que ya se ha visto (se mira cada media
   casilla a lo largo del trazo, y a los dos lados si cae justo en una línea) */
export function wallsNear(map, seen, explored = [], combined = null) {
  const walls = map.walls;
  if (!walls || !walls.length) return [];
  const cells = combined || cellUnion(seen, explored);
  if (!cells.size) return [];
  const near = (x, y) => cells.has(cellKey(Math.floor(x - 0.05), Math.floor(y - 0.05)))
    || cells.has(cellKey(Math.floor(x + 0.05), Math.floor(y + 0.05)));
  return walls.filter(w => w.points.some((p, i) => {
    if (near(p[0], p[1])) return true;
    if (!i) return false;
    const q = w.points[i - 1], n = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) * 2);
    for (let k = 1; k < n; k++) if (near(q[0] + (p[0] - q[0]) * k / n, q[1] + (p[1] - q[1]) * k / n)) return true;
    return false;
  }));
}

/* La franja de penumbra: casillas justo más allá de lo que se ve (pegadas a
   una casilla vista), sin muro de por medio. No se ven, pero se intuyen: el
   jugador las ve tras una bruma y, si hay una criatura, sabe que algo hay
   ahí, no qué. */
export function fringeCells(doc, map, seen) {
  const out = new Set();
  if (!map || !seen || !seen.size) return out;
  const cols = map.cols, rows = map.rows;
  const seenBits = new Uint8Array(cols * rows);
  for (const k of seen) {
    const cut = k.indexOf(","), x = +k.slice(0, cut), y = +k.slice(cut + 1);
    if (x >= 0 && y >= 0 && x < cols && y < rows) seenBits[y * cols + x] = 1;
  }
  const skipBits = new Uint8Array(cols * rows);
  const vis = map.vis || EMPTY_OBJ;
  for (const [k, v] of Object.entries(vis)) {
    if (v !== "hide") continue;
    const cut = k.indexOf(","), x = +k.slice(0, cut), y = +k.slice(cut + 1);
    if (x >= 0 && y >= 0 && x < cols && y < rows) skipBits[y * cols + x] = 1;
  }
  const eg = edgeGrid(map, BLOCKS), cg = cellGrid(map);
  const g = cg.g, hasDiag = diagonals(map, BLOCKS).segs.length > 0;
  for (const c of doc.chars) {
    if (c.kind !== "pc" || c.hp <= 0 || !onMap(c, map)) continue;
    const trueSight = Math.min(40, Math.max(c.vision || 0, c.light || 0));
    const reach = Math.max(trueSight, Math.min(60, map.dark ? trueSight : Math.max(map.radius, trueSight)));
    if (!reach) continue;
    const outer = reach + 1.5, outer2 = outer * outer, n = Math.ceil(outer);
    const y0 = Math.max(0, c.my - n), y1 = Math.min(rows - 1, c.my + n);
    const x0 = Math.max(0, c.mx - n), x1 = Math.min(cols - 1, c.mx + n);
    for (let y = y0; y <= y1; y++) {
      const dy = y - c.my, dy2 = dy * dy, rowOff = y * cols;
      for (let x = x0; x <= x1; x++) {
        const dx = x - c.mx;
        if (dx * dx + dy2 > outer2) continue;
        const idx = rowOff + x;
        if (seenBits[idx] || skipBits[idx] || g[idx] === 2) continue;
        let touches = false;
        const ny0 = y > 0 ? y - 1 : 0, ny1 = y + 1 < rows ? y + 1 : rows - 1;
        const nx0 = x > 0 ? x - 1 : 0, nx1 = x + 1 < cols ? x + 1 : cols - 1;
        for (let ny = ny0; ny <= ny1 && !touches; ny++) {
          const rOff = ny * cols;
          for (let nx = nx0; nx <= nx1; nx++) {
            if ((nx !== x || ny !== y) && seenBits[rOff + nx]) { touches = true; break; }
          }
        }
        if (touches && hasSightGrid(map, eg, hasDiag, c.mx, c.my, x, y)) {
          skipBits[idx] = 1;
          out.add(x + "," + y);
        }
      }
    }
  }
  return out;
}

/* Solo se mandan los muros que tocan lo que ya se ha visto: el plano completo
   no sale del servidor mientras la party no lo haya explorado. */
export function edgesNear(map, seen, explored = [], combined = null) {
  const edges = map.edges;
  if (!edges) return {};
  const edgeEntries = Object.entries(edges);
  if (!edgeEntries.length) return {};
  const cells = combined || cellUnion(seen, explored);
  if (!cells.size) return {};
  const out = {};
  if (edgeEntries.length * 2 <= cells.size * 6) {
    for (let i = 0; i < edgeEntries.length; i++) {
      const key = edgeEntries[i][0];
      const c1 = key.indexOf(","), c2 = key.indexOf(",", c1 + 1);
      const x = +key.slice(0, c1), y = +key.slice(c1 + 1, c2), dir = key.slice(c2 + 1);
      if (cells.has(x + "," + y)
        || (dir === "v" && cells.has((x - 1) + "," + y))
        || (dir === "h" && cells.has(x + "," + (y - 1)))) {
        out[key] = edgeEntries[i][1];
      }
    }
    return out;
  }
  for (const key of cells) {
    const cut = key.indexOf(","), x = +key.slice(0, cut), y = +key.slice(cut + 1);
    for (const k of [edgeKey(x, y, "v"), edgeKey(x + 1, y, "v"), edgeKey(x, y, "h"), edgeKey(x, y + 1, "h"), edgeKey(x, y, "d"), edgeKey(x, y, "a")]) {
      if (edges[k]) out[k] = edges[k];
    }
  }
  return out;
}
