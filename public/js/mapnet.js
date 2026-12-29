/* Una red neuronal pequeña, en JavaScript a secas: la que mira un plano y
   dice dónde hay muros, puertas y ventanas, y cuánto mide una casilla.

   El modelo (public/modelos/*.bin) es una lista de pasos y sus pesos en un
   byte cada uno. Se entrena con tools/planos/, no aquí. Trabaja sobre
   arrays, sin navegador, así que se puede probar con Node. */

/* bin: largo de la cabecera (4 bytes), cabecera JSON { ops, scales, … } y los
   pesos. Cada convolución trae, por canal de salida, su escala y su sesgo. */
export function readModel(buffer) {
  const size = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  let at = 4 + size;
  for (const op of head.ops) {
    if (op.t !== "conv") continue;
    const n = (op.dw ? op.b : op.a * op.b) * op.k * op.k, per = n / op.b;
    const raw = new Int8Array(buffer, at, n);
    op.w = new Float32Array(n);
    for (let i = 0; i < n; i++) op.w[i] = raw[i] * op.s[Math.floor(i / per)];
    at += n;
  }
  return head;
}

/* Punto a punto: mezcla canales. De cuatro en cuatro, que es donde se va casi
   todo el tiempo. */
function point(x, op, n) {
  const { a, b, w, z } = op, out = new Float32Array(b * n);
  for (let o = 0; o < b; o++) {
    const y = out.subarray(o * n, o * n + n);
    y.fill(z[o]);
    let i = 0;
    for (; i + 3 < a; i += 4) {
      const p = o * a + i, w0 = w[p], w1 = w[p + 1], w2 = w[p + 2], w3 = w[p + 3];
      const x0 = x.subarray(i * n, i * n + n), x1 = x.subarray(i * n + n, i * n + 2 * n), x2 = x.subarray(i * n + 2 * n, i * n + 3 * n), x3 = x.subarray(i * n + 3 * n, i * n + 4 * n);
      for (let j = 0; j < n; j++) y[j] += w0 * x0[j] + w1 * x1[j] + w2 * x2[j] + w3 * x3[j];
    }
    for (; i < a; i++) {
      const w0 = w[o * a + i], x0 = x.subarray(i * n, i * n + n);
      for (let j = 0; j < n; j++) y[j] += w0 * x0[j];
    }
  }
  return out;
}

/* Con vecinos: fuera de la imagen hay ceros */
function spatial(x, op, W, H, w2, h2) {
  const { a, b, k, st, d, dw, w, z } = op, out = new Float32Array(b * w2 * h2), pad = (k >> 1) * d;
  for (let o = 0; o < b; o++) {
    const y = out.subarray(o * w2 * h2, (o + 1) * w2 * h2);
    y.fill(z[o]);
    for (let i = dw ? o : 0; i < (dw ? o + 1 : a); i++) {
      const base = dw ? o * k * k : (o * a + i) * k * k, plane = i * W * H;
      for (let ky = 0; ky < k; ky++) for (let kx = 0; kx < k; kx++) {
        const v = w[base + ky * k + kx], dx = kx * d - pad, dy = ky * d - pad;
        if (!v) continue;
        const from = Math.max(0, Math.ceil(-dx / st)), to = Math.min(w2, Math.floor((W - 1 - dx) / st) + 1);
        for (let r = 0; r < h2; r++) {
          const sy = r * st + dy;
          if (sy < 0 || sy >= H) continue;
          let p = plane + sy * W + from * st + dx;
          for (let q = r * w2 + from, end = r * w2 + to; q < end; q++, p += st) y[q] += v * x[p];
        }
      }
    }
  }
  return out;
}

/* x: tres planos (rojo, verde, azul) de 0 a 255, de W × H. Devuelve
   { data, W, H, channels } con lo que dice la última capa, sin normalizar. */
export function runModel(model, x, W, H) {
  let c = 3, cur = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) cur[i] = x[i] / 127.5 - 1;
  const kept = [];
  for (const op of model.ops) {
    if (op.t === "keep") kept.push({ data: cur, W, H });
    else if (op.t === "add") { const { data } = kept.pop(), sum = new Float32Array(cur.length); for (let i = 0; i < sum.length; i++) sum[i] = data[i] + cur[i]; cur = sum; }
    else if (op.t === "up") {
      const to = kept[kept.length - 1], big = new Float32Array(c * to.W * to.H);
      for (let o = 0, q = 0; o < c; o++) for (let r = 0; r < to.H; r++) for (let s = 0; s < to.W; s++) big[q++] = cur[o * W * H + (r >> 1) * W + (s >> 1)];
      cur = big; W = to.W; H = to.H;
    } else {
      const w2 = Math.ceil(W / op.st), h2 = Math.ceil(H / op.st);
      cur = op.k === 1 ? point(cur, op, W * H) : spatial(cur, op, W, H, w2, h2);
      if (op.relu) for (let i = 0; i < cur.length; i++) if (cur[i] < 0) cur[i] = 0;
      W = w2; H = h2; c = op.b;
    }
  }
  return { data: cur, W, H, channels: c };
}

/* Un trozo de la imagen a otra escala: tres planos de w × h, donde el píxel
   (i, j) cubre desde (x0 + i·sx, y0 + j·sy). Al reducir promedia todo lo que
   cubre; al ampliar, interpola. Fuera de la imagen sigue el color del borde. */
export function resample(data, W, H, channels, x0, y0, sx, sy, w, h) {
  const weights = (o0, s, n, N) => Array.from({ length: n }, (_, i) => {
    const mid = o0 + (i + 0.5) * s, half = Math.max(1, s) / 2, out = [];
    const a = mid - half, b = mid + half;
    for (let p = Math.floor(a); p < b; p++) {
      const cover = Math.min(b, p + 1) - Math.max(a, p);
      if (cover > 1e-6) out.push([Math.max(0, Math.min(N - 1, p)), cover / (2 * half)]);
    }
    return out;
  });
  const wx = weights(x0, sx, w, W), wy = weights(y0, sy, h, H), out = new Float32Array(3 * w * h), rows = new Map();
  const row = r => {
    if (rows.has(r)) return rows.get(r);
    const line = new Float32Array(3 * w);
    for (let i = 0; i < w; i++) for (const [p, v] of wx[i]) { const q = (r * W + p) * channels; for (let c = 0; c < 3; c++) line[c * w + i] += data[q + c] * v; }
    rows.set(r, line);
    return line;
  };
  for (let j = 0; j < h; j++) {
    const need = wy[j];
    for (const [r, v] of need) { const line = row(r); for (let c = 0; c < 3; c++) for (let i = 0, q = c * w * h + j * w; i < w; i++) out[q + i] += line[c * w + i] * v; }
    for (const r of rows.keys()) if (r < need[0][0]) rows.delete(r);
  }
  return out;
}
