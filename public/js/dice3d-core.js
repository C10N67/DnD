/* Dados 3D, la parte sin dibujo: la forma de cada dado, la física que lo
   hace rodar y cómo se numera para que caiga en el resultado. Sin
   navegador, para poder probarla. */

/* ---------- Geometría ----------
   Cada poliedro: sus vértices y sus caras como listas de vértices en orden.
   Las caras de los platónicos salen de su dual: la cara i son los vértices
   que más miran hacia la dirección i. */
const PHI = (1 + Math.sqrt(5)) / 2;
export const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const signs = n => Array.from({ length: 1 << n }, (_, i) => Array.from({ length: n }, (_, k) => (i >> k) & 1 ? -1 : 1));

const CUBE = signs(3);
const OCTA = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const ICOSA = [...signs(2).map(([a, b]) => [0, a, b * PHI]), ...signs(2).map(([a, b]) => [a, b * PHI, 0]), ...signs(2).map(([a, b]) => [a * PHI, 0, b])];
const DODECA = [...CUBE, ...signs(2).map(([a, b]) => [0, a * PHI, b / PHI]), ...signs(2).map(([a, b]) => [a * PHI, b / PHI, 0]), ...signs(2).map(([a, b]) => [a / PHI, 0, b * PHI])];
const TETRA = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]];

function facesFromDual(verts, dirs) {
  return dirs.map(d => {
    const dn = norm(d);
    const dots = verts.map(v => dot(norm(v), dn));
    const max = Math.max(...dots);
    const idx = dots.map((x, i) => [x, i]).filter(([x]) => x > max - 1e-6).map(([, i]) => i);
    /* En orden alrededor del centro de la cara, hacia fuera */
    const c = idx.reduce((s, i) => s.map((x, k) => x + verts[i][k] / idx.length), [0, 0, 0]);
    const u = norm(sub(verts[idx[0]], c)), w = cross(dn, u);
    return idx.map(i => { const r = sub(verts[i], c); return [Math.atan2(dot(r, w), dot(r, u)), i]; }).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  });
}
/* El d10: dos vértices en los polos y diez en zigzag alrededor */
function d10Shape() {
  const verts = [[0, 1, 0], [0, -1, 0]];
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5;
    /* Con esta altura cada cara (una cometa) es plana */
    verts.push([Math.cos(a), (i % 2 ? -1 : 1) * 0.1055728, Math.sin(a)]);
  }
  const ring = i => 2 + ((i % 10) + 10) % 10;
  const faces = [];
  for (let k = 0; k < 5; k++) {
    faces.push([0, ring(2 * k + 2), ring(2 * k + 1), ring(2 * k)]);
    faces.push([1, ring(2 * k + 1), ring(2 * k + 2), ring(2 * k + 3)]);
  }
  return { verts, faces };
}
const SHAPES = {
  4: () => ({ verts: TETRA, faces: facesFromDual(TETRA, TETRA.map(v => v.map(x => -x))) }),
  6: () => ({ verts: CUBE, faces: facesFromDual(CUBE, OCTA) }),
  8: () => ({ verts: OCTA, faces: facesFromDual(OCTA, CUBE) }),
  10: d10Shape,
  12: () => ({ verts: DODECA, faces: facesFromDual(DODECA, ICOSA) }),
  20: () => ({ verts: ICOSA, faces: facesFromDual(ICOSA, DODECA) })
};
/* Tamaño a ojo para que todos parezcan del mismo juego */
const SCALE = { 4: 1.25, 6: 0.86, 8: 1.12, 10: 1.08, 12: 1.12, 20: 1.16 };

const shapeCache = {};
export function shapeOf(f) {
  if (shapeCache[f]) return shapeCache[f];
  const { verts, faces } = SHAPES[f]();
  const s = SCALE[f];
  const V = verts.map(v => norm(v).map(x => x * s));
  /* Que cada cara mire hacia fuera */
  const F = faces.map(face => {
    const c = face.reduce((a, i) => a.map((x, k) => x + V[i][k] / face.length), [0, 0, 0]);
    const n = cross(sub(V[face[1]], V[face[0]]), sub(V[face[2]], V[face[0]]));
    return dot(n, c) < 0 ? face.slice().reverse() : face;
  });
  /* La normal de verdad de cada cara (en las cometas del d10 no apunta al centro) */
  const normals = F.map(face => norm(cross(sub(V[face[1]], V[face[0]]), sub(V[face[2]], V[face[0]]))));
  return (shapeCache[f] = { V, F, normals, radius: s });
}

/* ---------- Física ----------
   Un sólido rígido por dado: posición, velocidad, orientación (cuaternión)
   y giro. Choca por sus vértices contra el suelo (y = 0) y las cuatro
   paredes de la pantalla, y entre dados como si fueran esferas. */
const qMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qRot = (q, v) => {
  const [x, y, z, w] = q;
  const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
};
const qNorm = q => { const l = Math.hypot(...q) || 1; return q.map(x => x / l); };
const randQ = R => { const u = R(), v = R(), w = R(); return [Math.sqrt(1 - u) * Math.sin(2 * Math.PI * v), Math.sqrt(1 - u) * Math.cos(2 * Math.PI * v), Math.sqrt(u) * Math.sin(2 * Math.PI * w), Math.sqrt(u) * Math.cos(2 * Math.PI * w)]; };
/* El giro más corto que lleva a hasta b (vectores unitarios) */
function qBetween(a, b) {
  const c = cross(a, b), d = dot(a, b);
  if (d < -0.9999) { const ax = Math.abs(a[0]) < 0.9 ? norm(cross(a, [1, 0, 0])) : norm(cross(a, [0, 1, 0])); return [...ax, 0]; }
  return qNorm([c[0], c[1], c[2], 1 + d]);
}
const slerp = (a, b, t) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const bb = d < 0 ? b.map(x => -x) : b; d = Math.abs(d);
  if (d > 0.9995) return qNorm(a.map((x, i) => x + (bb[i] - x) * t));
  const th = Math.acos(d), s = Math.sin(th);
  return a.map((x, i) => (x * Math.sin((1 - t) * th) + bb[i] * Math.sin(t * th)) / s);
};

const DT = 1 / 120, G = -38, REST = 0.32, FRICTION = 0.42;

export function simulate(dice, bounds, R = Math.random) {
  const n = dice.length;
  const bodies = dice.map((d, i) => {
    const sh = shapeOf(d.shape);
    /* Entran desde un lado, a la altura de la mano, lanzados hacia el centro */
    const side = R() < 0.5 ? -1 : 1;
    const p = [side * (bounds.x - 1.5 - R() * 1.5), 5 + R() * 3 + (i % 3), (R() - 0.5) * bounds.z * 1.2];
    const target = [(R() - 0.5) * bounds.x * 0.6, 0, (R() - 0.5) * bounds.z * 0.6];
    const speed = 14 + R() * 8;
    const dir = norm(sub(target, p));
    return { sh, p, v: [dir[0] * speed, 2 + R() * 3, dir[2] * speed], q: randQ(R),
      w: [(R() - 0.5) * 34, (R() - 0.5) * 34, (R() - 0.5) * 34], still: 0, r: sh.radius, inertia: 0.4 * sh.radius * sh.radius };
  });
  const frames = [];
  const maxSteps = 4 * 120;
  const planes = [
    [0, 1, 0, 0],
    [1, 0, 0, -bounds.x],
    [-1, 0, 0, -bounds.x],
    [0, 0, 1, -bounds.z],
    [0, 0, -1, -bounds.z * (bounds.low ?? 1)]
  ];
  for (let step = 0; step < maxSteps; step++) {
    for (let bi = 0; bi < n; bi++) {
      const b = bodies[bi];
      if (b.still > 24) continue;
      const p = b.p, v = b.v, q = b.q, w = b.w;
      const invI = 1 / b.inertia;
      v[1] += G * DT;
      p[0] += v[0] * DT; p[1] += v[1] * DT; p[2] += v[2] * DT;
      const wx = w[0] * (DT * 0.5), wy = w[1] * (DT * 0.5), wz = w[2] * (DT * 0.5);
      const qx0 = q[0], qy0 = q[1], qz0 = q[2], qw0 = q[3];
      let nqx = qx0 + (wx * qw0 + wy * qz0 - wz * qy0);
      let nqy = qy0 + (-wx * qz0 + wy * qw0 + wz * qx0);
      let nqz = qz0 + (wx * qy0 - wy * qx0 + wz * qw0);
      let nqw = qw0 + (-wx * qx0 - wy * qy0 - wz * qz0);
      const ql = Math.hypot(nqx, nqy, nqz, nqw) || 1;
      const qx = q[0] = nqx / ql, qy = q[1] = nqy / ql, qz = q[2] = nqz / ql, qw = q[3] = nqw / ql;
      const verts = b.sh.V, vLen = verts.length;
      let grounded = false;
      for (let pi = 0; pi < 5; pi++) {
        const pl = planes[pi];
        const nx = pl[0], ny = pl[1], nz = pl[2], off = pl[3];
        let deepest = 0;
        for (let vi = 0; vi < vLen; vi++) {
          const lv = verts[vi];
          const lx = lv[0], ly = lv[1], lz = lv[2];
          const ix = qw * lx + qy * lz - qz * ly;
          const iy = qw * ly + qz * lx - qx * lz;
          const iz = qw * lz + qx * ly - qy * lx;
          const iw = -qx * lx - qy * ly - qz * lz;
          const rx = ix * qw - iw * qx - iy * qz + iz * qy;
          const ry = iy * qw - iw * qy - iz * qx + ix * qz;
          const rz = iz * qw - iw * qz - ix * qy + iy * qx;
          const depth = off - ((p[0] + rx) * nx + (p[1] + ry) * ny + (p[2] + rz) * nz);
          if (depth <= 0) continue;
          if (depth > deepest) deepest = depth;
          const vpx = v[0] + w[1] * rz - w[2] * ry;
          const vpy = v[1] + w[2] * rx - w[0] * rz;
          const vpz = v[2] + w[0] * ry - w[1] * rx;
          const vn = vpx * nx + vpy * ny + vpz * nz;
          if (vn >= 0) continue;
          const rnx = ry * nz - rz * ny, rny = rz * nx - rx * nz, rnz = rx * ny - ry * nx;
          const jn = -(1 + REST) * vn / (1 + (rnx * rnx + rny * rny + rnz * rnz) * invI);
          const vtx = vpx - nx * vn, vty = vpy - ny * vn, vtz = vpz - nz * vn;
          const vtl = Math.hypot(vtx, vty, vtz);
          let tx = 0, ty = 0, tz = 0;
          if (vtl > 1e-6) { const inv = -1 / vtl; tx = vtx * inv; ty = vty * inv; tz = vtz * inv; }
          const rtx = ry * tz - rz * ty, rty = rz * tx - rx * tz, rtz = rx * ty - ry * tx;
          const jt = Math.min(FRICTION * jn, vtl / (1 + (rtx * rtx + rty * rty + rtz * rtz) * invI));
          const jx = nx * jn + tx * jt, jy = ny * jn + ty * jt, jz = nz * jn + tz * jt;
          v[0] += jx; v[1] += jy; v[2] += jz;
          w[0] += (ry * jz - rz * jy) * invI;
          w[1] += (rz * jx - rx * jz) * invI;
          w[2] += (rx * jy - ry * jx) * invI;
        }
        if (deepest > 0) {
          const push = deepest * 0.9;
          p[0] += nx * push; p[1] += ny * push; p[2] += nz * push;
          if (ny === 1) grounded = true;
        }
      }
      /* Rodando por el suelo pierde fuerza (resistencia a la rodadura) */
      const wd = grounded ? 0.982 : 0.997, vd = grounded ? 0.988 : 0.999;
      w[0] *= wd; w[1] *= wd; w[2] *= wd;
      v[0] *= vd; v[2] *= vd;
      const calm = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) < 0.1225
        && (w[0] * w[0] + w[1] * w[1] + w[2] * w[2]) < 0.81
        && p[1] < b.r * 1.1;
      b.still = calm ? b.still + 1 : 0;
    }
    /* Entre dados: se apartan como si fueran esferas */
    for (let i = 0; i < n; i++) {
      const a = bodies[i], ap = a.p, av = a.v;
      for (let j = i + 1; j < n; j++) {
        const c = bodies[j], cp = c.p, cv = c.v;
        const dx = cp[0] - ap[0], dy = cp[1] - ap[1], dz = cp[2] - ap[2];
        const min = (a.r + c.r) * 0.82;
        const dist2 = dx * dx + dy * dy + dz * dz;
        if (dist2 >= min * min || dist2 < 1e-12) continue;
        const dist = Math.sqrt(dist2), inv = 1 / dist;
        const nnx = dx * inv, nny = dy * inv, nnz = dz * inv, push = (min - dist) * 0.5;
        ap[0] -= nnx * push; ap[1] -= nny * push; ap[2] -= nnz * push;
        cp[0] += nnx * push; cp[1] += nny * push; cp[2] += nnz * push;
        const rel = (cv[0] - av[0]) * nnx + (cv[1] - av[1]) * nny + (cv[2] - av[2]) * nnz;
        if (rel < 0) {
          const jj = -(1 + REST) * rel * 0.5;
          av[0] -= nnx * jj; av[1] -= nny * jj; av[2] -= nnz * jj;
          cv[0] += nnx * jj; cv[1] += nny * jj; cv[2] += nnz * jj;
          a.still = c.still = 0;
        }
      }
    }
    if (step % 2 === 0) frames.push(bodies.map(b => ({ p: [b.p[0], b.p[1], b.p[2]], q: [b.q[0], b.q[1], b.q[2], b.q[3]] })));
    let allStill = true;
    for (let bi = 0; bi < n; bi++) if (bodies[bi].still <= 24) { allStill = false; break; }
    if (allStill) break;
  }
  /* Al final, cada dado bien apoyado sobre la cara que tiene arriba: los
     últimos fotogramas lo asientan, sin que se note */
  /* El d4 no tiene cara arriba sino una punta: se asienta sobre la cara de
     abajo y su «top» es esa cara (el número se lee en el vértice de arriba) */
  const top = bodies.map(b => {
    const sign = b.sh.F.length === 4 ? -1 : 1;
    let best = 0, bestY = -2;
    b.sh.normals.forEach((nv, i) => { const y = sign * qRot(b.q, nv)[1]; if (y > bestY) { bestY = y; best = i; } });
    return best;
  });
  const settle = Math.min(14, frames.length - 1);
  const finals = bodies.map((b, i) => {
    const n = qRot(b.q, b.sh.normals[top[i]]);
    const want = b.sh.F.length === 4 ? [0, -1, 0] : [0, 1, 0];
    return { q: qNorm(qMul(qBetween(n, want), b.q)), y: restHeight(b.sh, top[i]) };
  });
  for (let k = 0; k < settle; k++) {
    const t = (k + 1) / settle, f = frames[frames.length - settle + k];
    f.forEach((s, i) => { s.q = slerp(s.q, finals[i].q, t); s.p[1] += (finals[i].y - s.p[1]) * t; });
  }
  return { frames, top };
}
/* Altura del centro cuando el dado se apoya con esa cara hacia arriba (o,
   en el d4, hacia abajo): la distancia del centro al plano de la cara */
function restHeight(sh, face) {
  const n = sh.normals[face];
  return Math.max(...sh.V.map(v => dot(v, n)));
}

/* Números de cada dado: el que salió, en la cara (o el vértice) que queda
   arriba; el resto, repartidos */
export function labelsFor(die, topFace, finalQ) {
  const { V, F } = shapeOf(die.shape);
  if (die.shape === 4) {
    /* El vértice más alto lleva el resultado */
    let hi = 0, hy = -9;
    V.forEach((v, i) => { const y = qRot(finalQ, v)[1]; if (y > hy) { hy = y; hi = i; } });
    const rest = [1, 2, 3, 4].filter(x => x !== die.v);
    return V.map((_, i) => String(i === hi ? die.v : rest.shift()));
  }
  const all = Array.from({ length: F.length }, (_, i) => i);
  const vals = die.labels || all.map(i => String(i + 1));
  const out = vals.slice();
  const want = String(die.face);
  const at = out.indexOf(want);
  if (at >= 0) { out[at] = out[topFace]; out[topFace] = want; }
  return out;
}

/* d100 = decenas (00-90) + unidades (0-9); el resto, un dado de sus caras */
export function expand(list) {
  const out = [];
  for (const d of list) {
    if (d.f === 100) {
      const v = d.v % 100, tens = Math.floor(v / 10) * 10, units = v % 10;
      out.push({ shape: 10, face: String(tens).padStart(2, "0"), labels: Array.from({ length: 10 }, (_, i) => String(i * 10).padStart(2, "0")), x: d.x });
      out.push({ shape: 10, face: String(units), labels: Array.from({ length: 10 }, (_, i) => String(i)), x: d.x });
    } else out.push({ shape: d.f, v: d.v, face: String(d.v), x: d.x });
  }
  return out.slice(0, 24);
}

/* Calidad de dibujo: se sale a la de siempre (también en una tableta potente)
   y solo se afloja un paso si los fotogramas van retrasados un rato, como
   hace el mapa con su nitidez. El antialiasing no entra: nace con el lienzo
   y no se puede cambiar sin rehacerlo. */
export const DICE_QUALITY = [
  { ratio: 2, shadow: 1024 },
  { ratio: 1.5, shadow: 1024 },
  { ratio: 1.5, shadow: 512 },
  { ratio: 1.25, shadow: 512 },
  { ratio: 1, shadow: 512 }
];
export function dicePacer() {
  let lag = 1, cutAt = -Infinity, seen = 0;
  const bins = new Array(101).fill(0);
  const recent = [];
  return (now, dt) => {
    if (!(dt > 0) || dt > 600) return false;
    seen++;
    const bin = Math.min(100, Math.round(dt));
    bins[bin]++;
    recent.push(bin);
    if (recent.length > 30) bins[recent.shift()]--;
    /* Los primeros fotogramas solo miden la pantalla: su intervalo es el
       percentil bajo de los últimos 30 fotogramas, no el más corto suelto
       ni el de toda la sesión, para que cambiar a una pantalla de 30 Hz
       deje de parecer perder fotogramas en cuanto salen de la ventana los
       de la anterior. La referencia se acota entre 17 y 21 ms: más rápido
       que 60 Hz no se persigue (la simulación va a 60) y una pantalla de
       30 Hz, con sus 33 ms siempre, no va retrasada, pero 40 ms seguidos
       sí afloja aunque nunca se haya visto un fotograma rápido. */
    if (seen < 30) return false;
    let acc = 0, base = 100;
    for (let ms = 0; ms < bins.length; ms++) {
      acc += bins[ms];
      if (acc >= recent.length * 0.05) { base = ms; break; }
    }
    const ref = Math.min(21, Math.max(17, base));
    lag = lag * 0.9 + Math.min(4, dt / ref) * 0.1;
    if (lag < 1.7 || now - cutAt < 900) return false;
    cutAt = now;
    lag = 1.2;
    return true;
  };
}

/* Qué aparato anima cada tirada: la tele todas las que recibe, el DM las suyas
   y las de los jugadores salvo que las silencie, y cada jugador solo las suyas
   si tiene los dados 3D encendidos en su pantalla. */
export function shouldShowRoll(entry, { role, sessionId = "", quiet = false, enabled = true } = {}) {
  if (!entry || !Array.isArray(entry.dice) || !entry.dice.length) return false;
  if (role === "screen") return true;
  if (role === "dm") return !(entry.by !== "dm" && quiet);
  if (role === "player") return !!enabled && !!sessionId && entry.byClient === sessionId;
  return false;
}

