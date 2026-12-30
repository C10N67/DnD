/* Encontrar la cuadrícula de un plano: cuánto mide una casilla y dónde empieza.

   Si está dibujada (líneas finas, paralelas y a la misma distancia) deja una
   huella muy clara al sumar por columnas y por filas los bordes finos de la
   imagen: un pico cada tantos píxeles (lineProfile, refineAxis). Si no lo
   está, quedan los muros rectos, que van por sus líneas (wallFit), y lo que
   cuentan el nombre, la proporción y los píxeles del archivo. findGrid lo
   junta todo.

   No depende del navegador: trabaja sobre los píxeles en un array, así que
   se puede probar con Node. */

import { readWalls, straightWalls } from "./wallfind.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* Luminancia de un RGBA (ImageData.data) o de un RGB */
function toGray(data, w, h, channels = 4) {
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += channels)
    g[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
  return g;
}

/* Perfil de líneas finas. axis 0: líneas verticales (perfil a lo ancho);
   axis 1: líneas horizontales (perfil a lo alto). La segunda derivada va
   suavizada: una imagen ampliada o reducida deja un rizado de un píxel que,
   sin suavizar, parece otra cuadrícula. Hay dos grados: el estrecho ve
   casillas de pocos píxeles; el ancho no distingue si una línea cae justo en
   un píxel o entre dos (con casillas de 52,5 px, una sí y otra no), y es el
   que decide si partir o juntar casillas cuando son grandes. */
function lineProfile(g, w, h, axis, wide = false) {
  const n = axis === 0 ? w : h, m = axis === 0 ? h : w;
  /* Estrecho: [1 2 −6 2 1], segunda derivada tras suavizar una vez con [1 2 1].
     Ancho: [1 2 −1 −4 −1 2 1], tras suavizar dos veces. */
  /* Umbral de recorte: percentil 90 de la respuesta, estimado con una muestra */
  const sample = [];
  const step = Math.max(1, Math.floor((n * m) / 40000));
  const span = n - 6;
  if (axis === 0) {
    if (wide) {
      for (let s = 0; s < n * m; s += step) {
        const i = 3 + (s % span), row = (Math.floor(s / n) % m) * w;
        sample.push(Math.abs(g[row + i - 3] + g[row + i + 3] + 2 * (g[row + i - 2] + g[row + i + 2])
          - (g[row + i - 1] + g[row + i + 1]) - 4 * g[row + i]) * 0.25);
      }
    } else {
      for (let s = 0; s < n * m; s += step) {
        const i = 3 + (s % span), row = (Math.floor(s / n) % m) * w;
        sample.push(Math.abs(g[row + i - 2] + g[row + i + 2] + 2 * (g[row + i - 1] + g[row + i + 1])
          - 6 * g[row + i]) * 0.25);
      }
    }
  } else {
    const w2 = w * 2, w3 = w * 3;
    if (wide) {
      for (let s = 0; s < n * m; s += step) {
        const idx = (3 + (s % span)) * w + (Math.floor(s / n) % m);
        sample.push(Math.abs(g[idx - w3] + g[idx + w3] + 2 * (g[idx - w2] + g[idx + w2])
          - (g[idx - w] + g[idx + w]) - 4 * g[idx]) * 0.25);
      }
    } else {
      for (let s = 0; s < n * m; s += step) {
        const idx = (3 + (s % span)) * w + (Math.floor(s / n) % m);
        sample.push(Math.abs(g[idx - w2] + g[idx + w2] + 2 * (g[idx - w] + g[idx + w])
          - 6 * g[idx]) * 0.25);
      }
    }
  }
  sample.sort((a, b) => a - b);
  const cap = Math.max(1, sample[Math.floor(sample.length * 0.9)] || 1);
  const cap4 = cap * 4;
  const p = new Float64Array(n);
  if (axis === 0) {
    const xEnd = w - 3;
    if (wide) {
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 3; x < xEnd; x++) {
          const idx = row + x;
          let r = g[idx - 3] + g[idx + 3] + 2 * (g[idx - 2] + g[idx + 2]) - (g[idx - 1] + g[idx + 1]) - 4 * g[idx];
          if (r < 0) r = -r;
          p[x] += r < cap4 ? r : cap4;
        }
      }
    } else {
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 3; x < xEnd; x++) {
          const idx = row + x;
          let r = g[idx - 2] + g[idx + 2] + 2 * (g[idx - 1] + g[idx + 1]) - 6 * g[idx];
          if (r < 0) r = -r;
          p[x] += r < cap4 ? r : cap4;
        }
      }
    }
    const scale = 0.25 / m;
    for (let x = 3; x < xEnd; x++) p[x] *= scale;
  } else {
    /* Recorrido por filas para no saltar de columna en columna en memoria */
    const yEnd = h - 3, w2 = w * 2, w3 = w * 3, scale = 0.25 / m;
    if (wide) {
      for (let y = 3; y < yEnd; y++) {
        const row = y * w;
        let acc = 0;
        for (let x = 0; x < w; x++) {
          const idx = row + x;
          let r = g[idx - w3] + g[idx + w3] + 2 * (g[idx - w2] + g[idx + w2]) - (g[idx - w] + g[idx + w]) - 4 * g[idx];
          if (r < 0) r = -r;
          acc += r < cap4 ? r : cap4;
        }
        p[y] = acc * scale;
      }
    } else {
      for (let y = 3; y < yEnd; y++) {
        const row = y * w;
        let acc = 0;
        for (let x = 0; x < w; x++) {
          const idx = row + x;
          let r = g[idx - w2] + g[idx + w2] + 2 * (g[idx - w] + g[idx + w]) - 6 * g[idx];
          if (r < 0) r = -r;
          acc += r < cap4 ? r : cap4;
        }
        p[y] = acc * scale;
      }
    }
  }
  p[0] = p[1] = p[2] = p[3]; p[n - 1] = p[n - 2] = p[n - 3] = p[n - 4];
  return p;
}

/* Las imágenes JPEG traen un dibujo de bloques de 8×8 píxeles que también se
   repite. Se quita del perfil todo lo que tenga periodo exacto de 8. */
function removeBlockPattern(p) {
  const sum = new Float64Array(8), cnt = new Float64Array(8);
  let all = 0;
  for (let i = 0; i < p.length; i++) { sum[i & 7] += p[i]; cnt[i & 7]++; all += p[i]; }
  all /= p.length;
  const q = Float64Array.from(p);
  for (let i = 0; i < p.length; i++) q[i] -= sum[i & 7] / cnt[i & 7] - all;
  return q;
}

/* Restar la media móvil (deja picos y quita la iluminación general) */
function highPass(p, win) {
  const n = p.length, half = Math.max(1, Math.floor(win / 2));
  const c = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) c[i + 1] = c[i] + p[i];
  const q = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - half), b = Math.min(n, i + half + 1);
    q[i] = p[i] - (c[b] - c[a]) / (b - a);
  }
  return q;
}

function smooth(p) {
  const n = p.length, q = new Float64Array(n);
  for (let i = 0; i < n; i++) q[i] = (p[Math.max(0, i - 1)] + 2 * p[i] + p[Math.min(n - 1, i + 1)]) / 4;
  return q;
}

/* Valor del perfil en una posición con decimales */
function sampleAt(p, x) {
  if (x <= 0) return p[0];
  if (x >= p.length - 1) return p[p.length - 1];
  const i = Math.floor(x), f = x - i;
  return p[i] * (1 - f) + p[i + 1] * f;
}

function phaseAt(p, f) {
  let re = 0, im = 0;
  for (let i = 0; i < p.length; i++) {
    re += p[i] * Math.cos(2 * Math.PI * f * i);
    im -= p[i] * Math.sin(2 * Math.PI * f * i);
  }
  return Math.atan2(im, re);
}

/* Afinar tamaño y fase de un eje: se busca cada línea cerca de donde debería
   estar y se ajusta una recta posición = fase + índice × tamaño. */
function refineAxis(q, period, phase) {
  const n = q.length;
  let P = period, phi = phase;
  let lines = [];
  for (let round = 0; round < 4; round++) {
    const reach = round < 2 ? P * 0.3 : Math.min(P * 0.2, 2.5);
    lines = [];
    const first = Math.ceil((0 - phi) / P), last = Math.floor((n - 1 - phi) / P);
    for (let k = first; k <= last; k++) {
      const c = phi + k * P;
      const a = Math.max(1, Math.round(c - reach)), b = Math.min(n - 2, Math.round(c + reach));
      let bi = -1, bv = -Infinity;
      for (let i = a; i <= b; i++) if (q[i] > bv) { bv = q[i]; bi = i; }
      if (bi < 0 || bv <= 0) continue;
      /* Posición con decimales: parábola por el pico */
      const l = q[bi - 1], r = q[bi + 1], d = l - 2 * bv + r;
      const off = d < 0 ? clamp((l - r) / (2 * d), -0.5, 0.5) : 0;
      lines.push({ k, x: bi + off, v: bv });
    }
    if (lines.length < 3) break;
    /* Regresión ponderada por la fuerza de cada línea. Un muro gordo pesa
       como mucho el doble que una línea normal: si no, la recta se iría hacia
       el borde del muro. */
    const vs = lines.map(L => L.v).sort((x, y) => x - y), capW = 2 * vs[Math.floor(vs.length / 2)];
    let sw = 0, sk = 0, sx = 0, skk = 0, skx = 0;
    for (const L of lines) {
      const wgt = Math.min(L.v, capW);
      sw += wgt; sk += wgt * L.k; sx += wgt * L.x; skk += wgt * L.k * L.k; skx += wgt * L.k * L.x;
    }
    const den = sw * skk - sk * sk;
    if (Math.abs(den) < 1e-9) break;
    const newP = (sw * skx - sk * sx) / den;
    const newPhi = (sx - newP * sk) / sw;
    if (!(newP > 1) || Math.abs(newP - P) > P * 0.05) break;
    P = newP; phi = newPhi;
  }
  phi = ((phi % P) + P) % P;
  return { period: P, phase: phi, lines };
}

/* Cuánto destaca cada «familia» de líneas al partir un periodo en k:
   contraste entre la posición de la línea y el centro de las casillas de al
   lado. Para cada resto (0…k-1) devuelve la mediana del contraste (la línea
   típica: unos pocos muros gordos no la mueven), lo seguro que es (t: media
   entre su error típico) y lo constante que es de una línea a otra (d: media
   entre dispersión). */
function classContrast(q, P, phi, k) {
  const sub = P / k, n = q.length;
  const vals = Array.from({ length: k }, () => []);
  const peak = x => Math.max(sampleAt(q, x - 0.7), sampleAt(q, x), sampleAt(q, x + 0.7));
  const first = Math.ceil((sub / 2 + 1 - phi) / sub), last = Math.floor((n - 2 - sub / 2 - phi) / sub);
  for (let j = first; j <= last; j++) {
    const x = phi + j * sub;
    vals[((j % k) + k) % k].push(peak(x) - (sampleAt(q, x - sub / 2) + sampleAt(q, x + sub / 2)) / 2);
  }
  return vals.map(v => {
    if (v.length < 2) return { median: 0, t: 0, d: 0 };
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (v.length - 1)) || 1e-9;
    const sorted = [...v].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    return { median, t: mean / (sd / Math.sqrt(v.length)), d: mean / sd };
  });
}

function phaseFor(q, P) {
  const ang = phaseAt(q, 1 / P);
  return ((-ang / (2 * Math.PI)) * P % P + P) % P;
}

/* Columnas o filas que caben, y dónde empieza la primera.
   Un trozo de casilla en el borde cuenta si tiene al menos `keep` de casilla. */
export function fitCount(length, period, phase, keep = 0.5) {
  const tol = Math.min(1.5, period * 0.1);
  let origin = phase;
  if (origin > period - tol) origin -= period;            // la línea cae justo en el borde
  if (origin >= keep * period) origin -= period;          // trozo grande a la izquierda: se queda
  const span = length - origin;
  let count = Math.floor((span + tol) / period);
  const rest = span - count * period;
  if (rest >= keep * period) count++;
  return { origin, count: Math.max(1, count) };
}

/* ---------- Tamaño de casilla ----------
   Tres pistas, que se suman:
   - lo que mide una casilla a ojo: una red (mapnet.js) que ha visto miles de
     planos y se fija en puertas, pasillos, muebles y árboles. Nunca clava el
     número, pero no propone un pasillo de ocho casillas;
   - las líneas dibujadas, si las hay: clavan el número, pero solas confunden
     la casilla con sus múltiplos y con las tablas del suelo;
   - que quepa un número entero de casillas cuadradas a lo ancho y a lo alto,
     como sale de casi cualquier editor de mapas. */

/* Los bloques de la compresión y algunas texturas también son regulares, pero
   tenues: por debajo de este contraste la regularidad es solo un indicio, y en
   casillas del tamaño de esos bloques, ni eso. */
const FAINT = 1.5, DIM = 0.4, BLOCKS = 28;

/* Los perfiles de líneas de la imagen, listos para probar tamaños */
function lineProbe(gray, W, H, maxCell) {
  const peaks = p => smooth(highPass(removeBlockPattern(p), Math.max(9, Math.round(maxCell * 0.75) | 1)));
  const narrow = [0, 1].map(a => peaks(lineProfile(gray, W, H, a))), wide = [0, 1].map(a => peaks(lineProfile(gray, W, H, a, true)));
  const prof = (i, period) => (period >= 10 ? wide : narrow)[i];
  /* Las líneas que mejor siguen este tamaño y lo constantes que son: d ronda
     0,5 en una textura cualquiera y pasa de 1 en una cuadrícula */
  return period => {
    const axes = [0, 1].map(i => { const q = prof(i, period); return refineAxis(q, period, phaseFor(q, period)); });
    const seen = axes.map((a, i) => classContrast(prof(i, a.period), a.period, a.phase, 1)[0]), faint = seen.some(c => c.median < FAINT);
    const no = seen.some(c => !(c.median > 0)) || (faint && axes.some(a => a.period < BLOCKS)) || Math.abs(axes[0].period / axes[1].period - 1) > 0.03;
    return { axes, faint, steady: no ? 0 : Math.min(...seen.map(c => c.d)) };
  };
}

/* Los muros rectos van por las líneas de la cuadrícula, se vea dibujada o no.
   Se leen con dos tamaños de tanteo, y así se puede medir cuánto encaja en
   ellos cada tamaño de casilla. Si los muros caen en cuartos o mitades de una
   casilla, también caen en sus líneas las casillas más pequeñas; por eso el
   margen va en píxeles (MISS): lo mismo de exacto es más mérito cuanto mayor
   es la casilla, y gana la mayor que encaja. */
const LOOKS = [22, 34];                // casillas del lado largo con que se tantea
const MISS = 0.12;                     // cuánto se desvía un muro bien leído, en casillas de tanteo

const logBessel = k => {               // logaritmo de I0: lo que normaliza el coseno
  if (k > 12) return k - Math.log(2 * Math.PI * k) / 2;
  let sum = 1, t = 1;
  for (let i = 1; i < 30; i++) sum += t *= (k / 2 / i) ** 2;
  return Math.log(sum);
};

function wallFit(model, data, W, H, channels) {
  const looks = LOOKS.map(n => {
    const px = Math.max(W, H) / n, lines = [[], []];
    const field = readWalls(model, data, W, H, { x: 0, y: 0, w: px, h: px, cols: Math.ceil(W / px), rows: Math.ceil(H / px) }, channels);
    for (const r of straightWalls(field).sort((a, b) => a.at - b.at)) {
      const own = lines[r.axis], last = own[own.length - 1], x = r.at * px;
      if (last && x - last.x < 0.25 * px) { last.x = (last.x * last.w + x * r.length) / (last.w + r.length); last.w += r.length; }
      else own.push({ x, w: r.length });
    }
    return { lines, miss: MISS * px };
  });
  const angle = (x, period) => 2 * Math.PI * x / period;
  return axes => looks.reduce((all, { lines, miss }) => all + lines.reduce((sum, own, i) => {
    const { period } = axes[i];
    let { phase } = axes[i];
    if (phase === undefined) phase = Math.atan2(own.reduce((s, l) => s + Math.sin(angle(l.x, period)), 0), own.reduce((s, l) => s + Math.cos(angle(l.x, period)), 0)) / (2 * Math.PI) * period;
    if (axes[i].phase === undefined) axes[i].phase = (phase + period) % period;
    const k = Math.min(60, 1 / angle(miss, period) ** 2), floor = logBessel(k);
    return sum + own.reduce((s, l) => s + Math.min(1, l.w / 4) * Math.max(-1, k * Math.cos(angle(l.x - phase, period)) - floor), 0);
  }, 0), 0) / looks.length;
}

/* Lo que cuenta el archivo: muchos planos llevan su tamaño en el nombre
   («taberna 22x30.jpg») y casi todos se dibujan a un número redondo de píxeles
   por casilla, que solo se ve en la imagen antes de encogerla. */
const NONE = { steady: 0, faint: false };
const NATIVE = [50, 64, 70, 72, 75, 100, 128, 140, 150, 200, 256, 300];

export function namedSize(name, W, H) {
  for (const [, a, b] of String(name || "").matchAll(/(?<!\d)(\d{1,3})\s*[x×]\s*(\d{1,3})(?!\d)/gi)) {
    for (const [cols, rows] of [[+a, +b], [+b, +a]]) if (cols >= 5 && rows >= 5 && cols <= 150 && rows <= 150 && Math.abs((W / cols) / (H / rows) - 1) < 0.012) return { cols, rows };
  }
  return null;
}

/* data: los píxeles; model: la red que ve los muros (muros.bin); file: nombre
   y medidas originales de la imagen { name, w, h }, si se conocen. Devuelve
   { options, sure }: las propuestas { x, y, w, h, cols, rows }, la mejor
   primero, y en qué se basa: "name" (el nombre del archivo), "lines" (líneas
   dibujadas), "walls" (muros alineados) o "guess" (el tamaño habitual de un plano, a falta de más). */
export function findGrid(model, data, W, H, channels = 4, file = null) {
  const named = file && namedSize(file.name, W, H);
  const long = Math.max(W, H), lo = Math.max(5, long / 130), hi = Math.min(W, H) / 4, list = [];
  const probe = lineProbe(toGray(data, W, H, channels), W, H, hi), walls = wallFit(model, data, W, H, channels);
  const usual = px => -((Math.log2(long / px / 30) / 0.6) ** 2) / 2;       // unas 30 casillas de largo, y raro que sean 10 o 100
  const add = (axes, { steady, faint }, bonus, isNamed = false) => {
    const fit = walls(axes), [w, h] = axes.map(a => a.period), px = Math.sqrt(w * h);
    if (px < lo || px > hi * 1.3) return;
    const fx = fitCount(W, w, axes[0].phase), fy = fitCount(H, h, axes[1].phase), drawn = clamp(steady - 0.5, 0, 1.2) * (faint ? DIM : 1);
    list.push({ score: usual(px) + 5 * drawn + 0.6 * fit + bonus, drawn, faint, fit, named: isNamed, grid: { x: fx.origin, y: fy.origin, w, h, cols: fx.count, rows: fy.count } });
  };
  /* Tableros justos: n casillas de ancho y un número entero de alto */
  for (let cols = Math.ceil(W / hi); cols <= W / lo; cols++) {
    const w = W / cols, rows = Math.round(H / w), h = H / rows;
    if (rows < 3 || Math.abs(h / w - 1) > 0.012) continue;
    const q = probe(w), near = q.axes.every(a => Math.abs(a.period / w - 1) < 0.01 && Math.min(a.phase, a.period - a.phase) < Math.max(2, w * 0.06));
    /* Que las casillas salgan cuadradas al píxel es casualidad tanto menos probable cuanto mayores son */
    const isNamed = !!named && named.cols === cols && named.rows === rows, native = file && NATIVE.some(px => file.w === cols * px && file.h === rows * px);
    const bonus = (Math.abs(H - rows * w) <= 1 ? Math.log(w / 2) / 2 : -1) + (native ? 3 : 0) + (isNamed ? 8 : 0);
    add([{ period: w, phase: 0 }, { period: h, phase: 0 }], near ? q : NONE, bonus, isNamed);
  }
  /* Planos recortados, que no empiezan en una línea: por la cuadrícula dibujada, o por los muros */
  for (let px = lo; px <= hi; px *= 1.012) {
    const q = probe(px);
    if (q.steady > 0.75 && Math.abs(q.axes[0].period / px - 1) < 0.02) add(q.axes, q, 0);
  }
  for (let px = lo; px <= hi; px *= 1.004) add([{ period: px }, { period: px }], NONE, -3);
  list.sort((a, b) => b.score - a.score);
  const options = [];
  for (const o of list) if (!options.some(p => Math.abs(Math.log(o.grid.w / p.grid.w)) < 0.12)) { options.push(o); if (options.length === 3) break; }
  const best = options[0];
  return { options: options.map(o => o.grid), sure: best.named ? "name" : best.drawn > 0.3 && (!best.faint || best.fit > 3) ? "lines" : best.fit > 3 ? "walls" : "guess" };
}

/* La cuadrícula a partir de una casilla que marca el DM: { x, y, size }. Si
   hay líneas dibujadas o un tablero justo cerca de esa medida, se ajusta. */
export function gridFromBox(data, W, H, box, channels = 4) {
  const place = (w, h, x, y) => { const fx = fitCount(W, w, ((x % w) + w) % w), fy = fitCount(H, h, ((y % h) + h) % h); return { x: fx.origin, y: fy.origin, w, h, cols: fx.count, rows: fy.count }; };
  const off = (v, s) => Math.abs(v / s - Math.round(v / s)), probe = lineProbe(toGray(data, W, H, channels), W, H, Math.min(W, H) / 4);
  let best = null;
  for (let k = 0.88; k <= 1.12; k += 0.01) {
    const q = probe(box.size * k);
    if (q.steady > 0.9 && (!best || q.steady > best.steady) && q.axes.every((a, i) => off([box.x, box.y][i] - a.phase, a.period) < 0.2)) best = q;
  }
  if (best) return place(best.axes[0].period, best.axes[1].period, best.axes[0].phase, best.axes[1].phase);
  const cols = Math.round(W / box.size), w = W / cols, rows = Math.round(H / w), h = H / rows;
  if (Math.abs(w / box.size - 1) < 0.08 && Math.abs(h / w - 1) < 0.012 && off(box.x, w) < 0.2 && off(box.y, h) < 0.2) return place(w, h, 0, 0);
  return place(box.size, box.size, box.x, box.y);
}
