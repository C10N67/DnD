/* El ambiente de la escena, pintado con la tarjeta gráfica (WebGL).

   Encima del plano y debajo de la niebla de guerra se pintan tres capas:

   1. Luz (se multiplica con el plano): la luz del día, del atardecer o de
      la noche, lo que alumbran las antorchas y los braseros (que titilan),
      el resplandor de un incendio o de la lava, los relámpagos y el suelo
      mojado por la lluvia.
   2. Brillo (se suma): el halo de cada fuego y su llama, las pavesas, la
      lava al rojo y el fogonazo del relámpago.
   3. Encima: el agua de verdad (oleaje según el mar, reflejos del cielo y
      del sol, espuma en la orilla que sube y baja con la marea, ríos que
      corren), charcos y salpicaduras, niebla que se mueve, humo, nieve,
      ceniza y la lluvia que cae.

   Todo sale de la lista de efectos del plano (mapfx.js: el agua, los ríos,
   la lava, los fuegos, las zonas de niebla) y del ambiente elegido
   (atmos-core.js). Es solo para la vista. Si el aparato no tiene WebGL, se
   queda el dibujo de siempre (mapfx.js). */

import { atmosParams, lerpParams } from "./atmos-core.js";

const MAX_LIGHTS = 48, MAX_ZONES = 12;
/* Cuántas luces y zonas caben en el aparato: los móviles más justos solo
   dan 64 vectores uniformes al sombreador (unos 30 se van en lo demás) */
export function capacity(vectors) {
  const free = Math.max(0, (vectors || 16) - 32);
  const zones = Math.max(2, Math.min(MAX_ZONES, Math.floor(free / 8)));
  const lights = Math.max(4, Math.min(MAX_LIGHTS, Math.floor((free - zones * 2) / 2)));
  return { lights, zones };
}

const VERT = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const fragSource = (MAX_LIGHTS, MAX_ZONES) => `
precision highp float;
uniform vec2 uRes, uView, uSpan, uGrid;
uniform sampler2D uMask, uAux, uKind, uVis, uWave, uLavaTex;
uniform float uT;
uniform int uPass;
uniform float uBase;
uniform vec3 uAmb, uSky, uFogColor, uWater;
uniform float uMinLight, uSat, uLights, uSunAmt, uGlow, uRain, uWet, uWind, uFlash, uFog, uSnow, uAsh, uEmbers, uFire, uSmoke, uSea, uLava, uNight, uHasWater;
uniform vec2 uSun, uWindDir;
uniform vec4 uL[${MAX_LIGHTS}];                  // x, y, radio, clase + 10 si es de una sala + 100 por su casilla en uVis
uniform vec4 uLC[${MAX_LIGHTS}];
uniform int uNL;
uniform vec4 uZ[${MAX_ZONES}];
uniform vec4 uZP[${MAX_ZONES}];
uniform int uNZ;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash2(vec2 p) { float n = hash(p); return vec2(n, hash(p + n + 17.7)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = r * p * 2.03 + 11.3; a *= 0.5; }
  return v;
}
float fbm3(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 3; i++) { v += a * noise(p); p = r * p * 2.07 + 5.1; a *= 0.5; }
  return v;
}
vec4 over(vec4 dst, vec3 c, float a) { a = clamp(a, 0.0, 1.0); return vec4(c * a + dst.rgb * (1.0 - a), a + dst.a * (1.0 - a)); }

/* El oleaje: la pendiente (xy) y la espuma (z) de un mar de verdad, en capas
   a tres tamaños que se cruzan con el viento; en un río, dos fases que se
   alternan para que la corriente avance sin estirarse. */
vec3 waves(vec2 p, vec2 flow, float t) {
  if (length(flow) > 0.05) {
    float ph = fract(t * 0.3), ph2 = fract(t * 0.3 + 0.5);
    vec2 f = flow * 0.42;
    vec3 a = texture2D(uWave, p / 3.6 - f * ph).rgb, b = texture2D(uWave, p / 3.6 - f * ph2 + 0.37).rgb;
    vec3 w = mix(a, b, abs(ph - 0.5) * 2.0);
    return vec3((w.xy - 0.5) * 1.5, w.z);
  }
  vec2 d = uWindDir * t * mix(0.018, 0.05, uSea);
  vec3 a = texture2D(uWave, p / 6.0 - d).rgb;
  vec3 b = texture2D(uWave, vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8) / 3.7 + d.yx * 1.3 + 0.4).rgb;
  vec3 e = texture2D(uWave, vec2(p.x * 0.6 + p.y * 0.8, p.y * 0.6 - p.x * 0.8) / 15.0 - d * 0.6 + 0.7).rgb;
  return vec3((a.xy + b.xy * 0.7 + e.xy - 1.35) * mix(0.55, 1.5, uSea), a.z * 0.6 + b.z * 0.5);
}

/* Cuánto llega de una luz a este punto: la paran los muros. Cada luz tiene su
   casilla en un mosaico de siluetas (uVis); las que no traen silueta se
   quedan en su sala. */
float reach(vec4 L, vec2 dv, float indoor) {
  float tile = floor(L.w / 100.0), masked = step(10.0, L.w - tile * 100.0);
  if (tile > 0.5) {
    vec2 q = clamp(dv / L.z * 0.5 + 0.5, 0.012, 0.988);
    vec2 cell = vec2(mod(tile - 1.0, 8.0), floor((tile - 1.0) / 8.0));
    return texture2D(uVis, (cell + q) / vec2(8.0, 6.0)).r;
  }
  return masked > 0.5 ? smoothstep(0.3, 0.7, indoor) : 1.0;
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x, uRes.y - (gl_FragCoord.y - uBase)) / uRes;
  vec2 c = uView + uv * uSpan;                    // en casillas
  vec2 tuv = c / uGrid;
  bool inside = tuv.x >= 0.0 && tuv.y >= 0.0 && tuv.x <= 1.0 && tuv.y <= 1.0;
  if (!inside) {
    gl_FragColor = uPass == 0 ? vec4(1.0) : vec4(0.0, 0.0, 0.0, uPass == 1 ? 1.0 : 0.0);
    return;
  }
  vec4 m = texture2D(uMask, tuv);                  // agua, hondura, dentro de una sala, lava
  vec4 aux = texture2D(uAux, tuv);                 // corriente x, y; resplandor de la lava; sala difuminada
  float water = m.r, depth = m.g, indoor = m.b, lava = m.a;
  float room = aux.a;
  vec2 flow = (aux.rg - 0.5) * 2.0;
  float outdoor = 1.0 - smoothstep(0.35, 0.65, room);
  float t = uT;

  if (uPass == 0) {
    /* ---------- Luz ---------- */
    vec3 col = uAmb;
    /* Un poco más oscuro por los bordes de noche y con tormenta */
    vec2 q = uv - 0.5;
    col *= 1.0 - dot(q, q) * 0.9 * uNight;
    vec3 add = vec3(0.0);
    for (int i = 0; i < ${MAX_LIGHTS}; i++) {
      if (i >= uNL) break;
      vec4 L = uL[i];
      vec2 dv = c - L.xy;
      float d2 = dot(dv, dv) / (L.z * L.z);
      if (d2 > 1.0) continue;
      float kind = mod(L.w, 10.0);
      float att = (1.0 - d2) * (1.0 - d2);
      float fl = kind < 1.5 ? 0.82 + 0.18 * noise(vec2(t * 7.0 + float(i) * 3.7, float(i))) + 0.06 * sin(t * 23.0 + float(i)) : kind < 2.5 ? 0.75 + 0.25 * sin(t * 1.8 + float(i)) : 0.95;
      add += uLC[i].rgb * att * fl * reach(L, dv, indoor);
    }
    col += add * uLights;
    /* Relámpago */
    col += uFlash * vec3(0.75, 0.82, 1.0) * mix(0.25, 1.0, outdoor);
    /* Suelo mojado: más oscuro */
    col *= 1.0 - 0.2 * uWet * outdoor * (1.0 - water);
    /* El resplandor de un incendio y de la lava */
    col += vec3(1.0, 0.42, 0.15) * uFire * 0.22 * (0.75 + 0.25 * noise(vec2(t * 2.0, 1.0))) * outdoor;
    col += vec3(1.0, 0.38, 0.1) * aux.b * uLava * 0.9;
    /* La lava ilumina, pero su costra es negra */
    col = mix(col, col * 0.55, lava * 0.6);
    /* El DM ve siempre lo bastante para llevar la partida */
    col = max(col, vec3(uMinLight));
    /* Si se pasa de blanco se baja entera: recortar cada color por su lado
       volvía verdosa la luz de las antorchas */
    gl_FragColor = vec4(col / max(1.0, max(col.r, max(col.g, col.b))), 1.0);
    return;
  }

  if (uPass == 1) {
    /* ---------- Brillo ---------- */
    vec3 col = vec3(0.0);
    for (int i = 0; i < ${MAX_LIGHTS}; i++) {
      if (i >= uNL) break;
      vec4 L = uL[i];
      vec2 dv = c - L.xy;
      float d2 = dot(dv, dv);
      float lim = L.z * 0.7 + 1.0;
      if (d2 > lim * lim) continue;
      float kind = mod(L.w, 10.0);
      float inRoom = reach(L, dv, indoor);
      float fl = kind < 1.5 ? 0.8 + 0.2 * noise(vec2(t * 9.0 + float(i) * 5.1, 3.0)) : kind < 2.5 ? 0.6 + 0.4 * sin(t * 1.8 + float(i)) : 0.9;
      /* Halo, más fuerte con niebla o de noche */
      float halo = exp(-d2 / (L.z * L.z * 0.06)) * (0.18 + 0.4 * uFog) * uGlow;
      col += uLC[i].rgb * halo * fl * inRoom;
      /* La llama: una lágrima que baila, hecha de ruido */
      float s = uLC[i].a;
      if (s > 0.01) {
        vec2 fp = vec2(dv.x, dv.y) / (s * 0.42);
        fp.x += (noise(vec2(t * 4.0, float(i))) - 0.5) * 0.35 * (-fp.y + 0.5);
        float shape = 1.0 - length(vec2(fp.x * 1.5, (fp.y + 0.25) * (fp.y < -0.25 ? 0.55 : 1.0)));
        float n = fbm3(vec2(fp.x * 2.5, fp.y * 2.0 + t * 3.5) + float(i));
        float flame = clamp(shape * 1.6 + (n - 0.5) * 1.1, 0.0, 1.0);
        vec3 fc = mix(vec3(0.9, 0.18, 0.02), vec3(1.0, 0.85, 0.45), flame * flame);
        col += fc * flame * 1.25;
      }
    }
    /* La lava al rojo: las mismas grietas del plano, que laten y por las que
       corre el calor en el sentido de la colada */
    if (lava > 0.01) {
      vec2 wob = vec2(noise(c * 1.7 + t * 0.35), noise(c * 1.7 - t * 0.3 + 9.0)) - 0.5;
      vec3 hot = texture2D(uLavaTex, (c + wob * 0.06) / 6.0).rgb;
      float beat = 0.45 + 0.9 * smoothstep(0.3, 0.75, fbm3(c * 0.55 - flow * t * 0.35 + t * 0.06));
      col += hot * hot.r * lava * beat * uLava * 0.85;
    }
    col += vec3(1.0, 0.4, 0.1) * aux.b * 0.18 * uLava;
    /* Incendio: manchas de fuego que avanzan por el exterior */
    if (uFire > 0.01) {
      float patchN = fbm3(c * 0.22 + vec2(t * 0.02, -t * 0.015));
      float burning = smoothstep(0.6, 0.72, patchN) * outdoor * (1.0 - water);
      float fl = fbm(vec2(c.x * 1.8, c.y * 1.8 + t * 1.6));
      col += mix(vec3(0.9, 0.2, 0.02), vec3(1.0, 0.75, 0.3), fl) * burning * smoothstep(0.35, 0.8, fl) * 1.3 * uFire;
    }
    /* Pavesas que suben y se las lleva el viento */
    if (uEmbers > 0.01) {
      vec2 ep = c * 1.6 + uWindDir * t * 1.2 * uWind + vec2(0.0, t * 0.6);
      vec2 cell = floor(ep), f = fract(ep);
      vec2 h = hash2(cell);
      float life = fract(t * (0.3 + h.x * 0.5) + h.y);
      vec2 pos = vec2(0.2 + 0.6 * h.x, 0.2 + 0.6 * h.y);
      float e = smoothstep(0.08, 0.0, length(f - pos)) * step(0.72, hash(cell + 3.1)) * sin(life * 3.14159);
      col += vec3(1.0, 0.55, 0.15) * e * 1.5 * uEmbers;
    }
    col += uFlash * vec3(0.35, 0.38, 0.45) * mix(0.3, 1.0, outdoor);
    gl_FragColor = vec4(col, 1.0);
    return;
  }

  /* ---------- Encima ---------- */
  vec4 o = vec4(0.0);

  /* El agua */
  if (water > 0.01 && uHasWater > 0.5) {
    vec4 wk = texture2D(uKind, tuv);                 // mar, pantano
    float seaK = wk.r, swampK = wk.g;
    vec3 w = waves(c, flow, t);
    w.xy *= 1.0 - 0.75 * swampK;
    vec3 n = normalize(vec3(-w.xy * 1.5, 1.0));
    bool river = length(flow) > 0.05;
    float deep = river ? smoothstep(0.1, 0.9, depth) : smoothstep(0.15, 0.95, depth);
    vec3 shallow = mix(uWater * 1.25, vec3(0.3, 0.46, 0.42), 0.35);
    vec3 dcol = uWater * mix(0.55, 0.42, uSea) + vec3(0.0, 0.015, 0.025);
    vec3 wc = mix(shallow, dcol, deep);
    /* Luz del cielo y brillo del sol (o de la luna) en la cara de cada ola */
    vec3 L = normalize(vec3(uSun, 0.9));
    float diff = clamp(dot(n, L), 0.0, 1.0);
    float spec = pow(clamp(dot(n, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0, 1.0), 220.0) * uSunAmt;
    float fres = clamp((1.0 - n.z) * 1.7, 0.0, 0.5);
    wc = mix(wc, uSky * 0.85, fres) * (0.55 + 0.6 * diff);
    wc += spec * 0.7 * mix(vec3(1.0, 0.96, 0.88), vec3(0.7, 0.8, 1.0), uNight);
    /* En lo somero, la red de luz que dibuja el sol en el fondo */
    wc += vec3(0.75, 0.9, 0.8) * w.z * w.z * (1.0 - deep) * 0.28 * uSunAmt * (1.0 - swampK);
    /* Espuma. En la playa, las olas llegan en filas, se rompen y se deshacen
       en encaje; mar adentro, borregos solo si hay oleaje. */
    float foam = 0.0;
    if (!river) {
      float bend = noise(c * 0.45) * 0.55 + noise(c * 1.6) * 0.14;
      float row = 1.0 - fract(depth * 1.7 + t * mix(0.09, 0.17, uSea) + bend);
      float crest = smoothstep(0.62, 0.97, row) * smoothstep(1.0, 0.985, row), wake = smoothstep(0.0, 0.62, row);
      float surf = (crest * 0.95 + wake * w.z * 0.6) * smoothstep(0.75, 0.1, depth);
      surf = max(surf, smoothstep(0.16, 0.03, depth) * (0.35 + 0.65 * w.z));
      foam = surf * (0.6 + 0.4 * uSea) * seaK;
      float cap = smoothstep(0.45, 1.05, length(w.xy)) * smoothstep(0.35, 0.8, fbm3(c * 0.5 - uWindDir * t * 0.25));
      foam += cap * w.z * smoothstep(0.35, 1.0, uSea) * 1.3 * seaK;
    } else foam = w.z * (smoothstep(0.55, 0.1, depth) * 0.45 + smoothstep(0.5, 1.0, length(w.xy)) * 0.35);
    wc *= 1.0 - 0.22 * smoothstep(0.5, 1.0, uSea);
    /* El pantano: agua turbia, verdosa y quieta */
    wc = mix(wc, vec3(0.075, 0.09, 0.05) + uSky * 0.14 * (0.4 + diff) + spec * 0.35, swampK * 0.92);
    foam *= 1.0 - swampK;
    /* La lluvia en el agua: anillos */
    if (uRain > 0.01) {
      vec2 rp = c * 2.5; vec2 cid = floor(rp); vec2 rf = fract(rp);
      float cyc = floor(t * 1.4 + hash(cid)), ph = fract(t * 1.4 + hash(cid));
      float live = step(1.0 - uRain * 0.28, hash(cid + cyc * 1.37));
      float ring = abs(length(rf - hash2(cid + cyc) * 0.6 - 0.2) - ph * 0.3);
      foam += smoothstep(0.025, 0.0, ring) * (1.0 - ph) * live * 0.4;
    }
    wc = mix(wc, vec3(0.92, 0.95, 0.97), clamp(foam, 0.0, 1.0));
    /* Cerca de la orilla deja ver el fondo que ya está pintado en el plano */
    float wa = water * smoothstep(0.0, 0.12, depth) * max(mix(0.38, river ? 0.72 : 0.84, deep), clamp(foam, 0.0, 0.92));
    wa = mix(wa, water * mix(0.5, 0.85, deep), swampK);
    o = over(o, wc, wa);
  }

  /* Charcos y salpicaduras de lluvia en el suelo de fuera */
  if (uWet > 0.01) {
    float g = outdoor * (1.0 - water) * (1.0 - lava);
    float pn = fbm3(c * 0.4 + 2.0);
    float pud = smoothstep(0.6, 0.67, pn) * uWet * g;
    /* El charco refleja el cielo, un poco, y su borde queda más oscuro */
    o = over(o, uSky * 0.42 + vec3(0.02), pud * 0.4);
    o = over(o, vec3(0.05), (smoothstep(0.56, 0.6, pn) - smoothstep(0.6, 0.64, pn)) * uWet * g * 0.18);
    if (uRain > 0.01) {
      vec2 rp = c * 3.0 + 1.7; vec2 cid = floor(rp); vec2 rf = fract(rp);
      float cyc = floor(t * 1.8 + hash(cid)), ph = fract(t * 1.8 + hash(cid));
      float live = step(1.0 - uRain * (0.15 + 0.6 * step(0.5, pud)), hash(cid + cyc * 2.11));
      float ring = abs(length(rf - hash2(cid + cyc) * 0.6 - 0.2) - ph * 0.3);
      o = over(o, vec3(0.85, 0.9, 0.95), smoothstep(0.03, 0.0, ring) * (1.0 - ph) * live * g * 0.45);
    }
  }
  /* Nieve y ceniza que cubren el suelo */
  if (uSnow > 0.01) o = over(o, vec3(0.93, 0.95, 0.98), uSnow * outdoor * (1.0 - water) * (0.25 + 0.35 * fbm3(c * 0.7)));
  if (uAsh > 0.01) o = over(o, vec3(0.32, 0.3, 0.29), uAsh * outdoor * (1.0 - lava) * (0.12 + 0.2 * fbm3(c * 0.8 + 4.0)));

  /* Humo de incendio o de volcán, arrastrado por el viento */
  if (uSmoke > 0.01) {
    vec2 sp = c * 0.18 - uWindDir * t * 0.06 * (0.5 + uWind);
    float w = fbm(sp + fbm3(sp * 1.7 + t * 0.02) * 1.5);
    o = over(o, mix(vec3(0.16, 0.14, 0.13), vec3(0.42, 0.38, 0.35), w), smoothstep(0.45, 0.85, w) * uSmoke * 0.75);
  }
  /* Zonas de niebla, bruma y humo del plano */
  for (int i = 0; i < ${MAX_ZONES}; i++) {
    if (i >= uNZ) break;
    vec4 Z = uZ[i], P = uZP[i];
    vec2 lc = (c - Z.xy) / Z.zw;
    float edge = P.w > 0.5 ? 1.0 - length(lc * 2.0 - 1.0) : min(min(lc.x, 1.0 - lc.x), min(lc.y, 1.0 - lc.y)) * 2.0;
    if (edge <= 0.0) continue;
    edge = smoothstep(0.0, 0.5, edge);
    float kind = P.x;
    vec2 zp = c * (kind > 1.5 ? 0.6 : 0.35);
    if (kind > 1.5) zp += vec2(0.0, t * 0.25 * P.z);          // el humo sube
    else zp += uWindDir * t * 0.05 * P.z * (kind > 0.5 ? 0.6 : 1.0);
    float w = fbm(zp + fbm3(zp * 1.3 - t * 0.03) * 1.2);
    vec3 zc = kind > 1.5 ? vec3(0.27, 0.25, 0.24) : kind > 0.5 ? mix(uFogColor, vec3(0.78, 0.84, 0.9), 0.4) : uFogColor;
    o = over(o, zc, smoothstep(0.3, 0.8, w) * edge * P.y * (kind > 1.5 ? 0.85 : 0.7));
  }
  /* Niebla del tiempo: bancos que se desplazan despacio */
  if (uFog > 0.01) {
    vec2 fp = c * 0.12 + uWindDir * t * 0.025;
    float w = fbm(fp + fbm3(fp * 2.0 + t * 0.01) * 1.4);
    float a = uFog * (0.35 + 0.65 * smoothstep(0.25, 0.8, w));
    o = over(o, uFogColor * mix(0.6, 1.0, 1.0 - uNight * 0.5), a * mix(1.0, 0.75, indoor));
  }
  /* Copos de nieve y de ceniza, a tamaño de pantalla */
  float fall = max(uSnow, uAsh);
  if (fall > 0.01) {
    vec3 fc = uSnow >= uAsh ? vec3(0.97, 0.98, 1.0) : vec3(0.3, 0.28, 0.27);
    float ashy = uSnow >= uAsh ? 1.0 : 0.6;
    vec2 sp = uv * uRes;
    for (int l = 0; l < 3; l++) {
      float fl = float(l);
      float size = 34.0 + fl * 20.0;
      vec2 mv = (uWindDir * (0.6 + uWind * 2.0) + vec2(0.3, 0.9)) * t * (40.0 + fl * 25.0);
      vec2 p = (sp - mv) / size + fl * 7.1;
      vec2 cell = floor(p), f = fract(p);
      vec2 h = hash2(cell);
      vec2 pos = 0.5 + 0.35 * vec2(sin(t * 1.3 + h.x * 6.28), cos(t * 1.1 + h.y * 6.28));
      float r = (1.2 + fl * 0.9) * ashy / size;
      float d = length(f - pos);
      float a = smoothstep(r * 1.6, r * 0.4, d) * step(1.0 - fall * 0.85 * ashy, h.x);
      o = over(o, fc, a * (0.55 + 0.25 * fl));
    }
  }
  /* La lluvia que cae: trazos finos, inclinados por el viento */
  if (uRain > 0.01) {
    vec2 sp = uv * uRes;
    vec2 dir = normalize(vec2(uWindDir.x * (0.25 + uWind), 1.0));
    for (int l = 0; l < 3; l++) {
      float fl = float(l);
      float size = 11.0 + fl * 7.0;
      vec2 ax = vec2(dir.y, -dir.x);
      vec2 rp = vec2(dot(sp, ax), dot(sp, dir));
      rp.y -= t * (1100.0 + fl * 420.0);
      vec2 g = vec2(rp.x / size, rp.y / (size * 3.2)) + fl * 3.7;
      vec2 cell = floor(g), f = fract(g);
      float h = hash(cell);
      float on = step(1.0 - uRain * (0.34 - fl * 0.07), h);
      float x = abs(f.x - 0.2 - 0.6 * hash(cell + 1.3));
      float y0 = hash(cell + 4.1) * 0.5, len = 0.35 + 0.4 * hash(cell + 2.7);
      float streak = smoothstep(0.045, 0.0, x) * smoothstep(y0, y0 + 0.1, f.y) * smoothstep(y0 + len, y0 + len - 0.25, f.y);
      o = over(o, vec3(0.82, 0.86, 0.92), streak * on * (0.12 + 0.07 * fl));
    }
  }
  /* La lluvia vela un poco el aire */
  o = over(o, uSky * 0.8, uRain * 0.07);
  /* Con poco color (lluvia, tormenta, noche) todo se apaga un poco */
  o = over(o, mix(uSky, vec3(0.5), 0.5) * 0.6, (1.0 - uSat) * 0.18);
  gl_FragColor = vec4(o.rgb, o.a);
}`;

/* ---------- Máscaras del plano: agua, hondura, salas, lava, corriente ---------- */
function blur(src, W, H, r) {
  /* Desenfoque de caja en tres pasadas (casi gaussiano) */
  const a = Float32Array.from(src), b = new Float32Array(W * H), colSum = new Float64Array(W);
  r = Math.max(1, Math.round(r));
  const span = 2 * r + 1, w1 = W - 1, h1 = H - 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < H; y++) {
      const row = y * W;
      let s = a[row] * (r + 1);
      for (let x = 1; x <= r; x++) s += a[row + (x < W ? x : w1)];
      for (let x = 0; x < W; x++) {
        b[row + x] = s / span;
        s += a[row + (x + r + 1 < W ? x + r + 1 : w1)] - a[row + (x - r > 0 ? x - r : 0)];
      }
    }
    for (let x = 0; x < W; x++) colSum[x] = b[x] * (r + 1);
    for (let y = 1; y <= r; y++) {
      const rOff = (y < H ? y : h1) * W;
      for (let x = 0; x < W; x++) colSum[x] += b[rOff + x];
    }
    for (let y = 0; y < H; y++) {
      const row = y * W;
      const addRow = (y + r + 1 < H ? y + r + 1 : h1) * W;
      const subRow = (y - r > 0 ? y - r : 0) * W;
      for (let x = 0; x < W; x++) {
        a[row + x] = colSum[x] / span;
        colSum[x] += b[addRow + x] - b[subRow + x];
      }
    }
  }
  return a;
}
function smoothLine(points, steps = 6) {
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

export function buildMasks(fx, cols, rows) {
  let hasWater = false, hasRiver = false, hasSea = false, hasSwamp = false, hasIndoor = false, hasLava = false, hasCover = false;
  let color = null, riverColor = null;
  for (const f of fx) {
    if (f.k === "water") {
      hasWater = true; color = color || f.color;
      if (f.mode === "sea") hasSea = true;
      if (f.mode === "swamp") hasSwamp = true;
    } else if (f.k === "river") { hasWater = true; hasRiver = true; riverColor = riverColor || f.color; }
    else if (f.k === "mask") hasIndoor = true;
    else if (f.k === "lava") hasLava = true;
    else if (f.k === "cover") hasCover = true;
  }
  const waterColor = color || riverColor || "#3f7f95";
  /* Sin agua, lava ni salas pintadas las tres texturas son constantes: 1×1
     evita reservar seis lienzos y desenfocar cientos de miles de ceros */
  if (!hasWater && !hasIndoor && !hasLava) {
    return {
      W: 1, H: 1,
      mask: new Uint8Array(4),
      aux: new Uint8Array([128, 128, 0, 0]),
      kind: new Uint8Array([0, 0, 0, 255]),
      hasWater: false, hasLava: false, waterColor
    };
  }
  const S = Math.max(4, Math.min(12, Math.floor(2048 / Math.max(cols, rows))));
  const W = cols * S, H = rows * S, N = W * H;
  const cv = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d", { willReadFrequently: true }); x.setTransform(S, 0, 0, S, 0, 0); return x; };
  const loops = (x, ls, close = true) => { x.beginPath(); for (const l of ls) { l.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); if (close) x.closePath(); } };
  const wx = hasWater ? cv() : null, ix = hasIndoor ? cv() : null, lx = hasLava ? cv() : null;
  const fxc = hasRiver ? cv() : null, sx = hasSea ? cv() : null, px = hasSwamp ? cv() : null;
  if (wx) wx.fillStyle = "#fff";
  if (ix) ix.fillStyle = "#fff";
  if (lx) lx.fillStyle = "#fff";
  if (sx) sx.fillStyle = "#fff";
  if (px) px.fillStyle = "#fff";
  if (fxc) { fxc.fillStyle = "rgb(128,128,0)"; fxc.fillRect(0, 0, cols, rows); }
  for (const f of fx) {
    if (f.k === "water") {
      loops(wx, f.loops); wx.fill("evenodd");
      if (f.mode === "sea") { loops(sx, f.loops); sx.fill("evenodd"); }
      if (f.mode === "swamp") { loops(px, f.loops); px.fill("evenodd"); }
    } else if (f.k === "mask") { loops(ix, f.loops); ix.fill("evenodd"); }
    else if (f.k === "lava") { loops(lx, f.loops); lx.fill("evenodd"); }
  }
  if (hasRiver) {
    wx.strokeStyle = "#fff"; wx.lineCap = "round"; wx.lineJoin = "round";
    fxc.lineCap = "round";
    for (const f of fx) {
      if (f.k !== "river") continue;
      const line = smoothLine(f.points);
      wx.lineWidth = f.w;
      loops(wx, [line], false); wx.stroke();
      fxc.lineWidth = f.w + 0.6;
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], b = line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        fxc.strokeStyle = `rgb(${Math.round(128 + 127 * (b[0] - a[0]) / L)},${Math.round(128 + 127 * (b[1] - a[1]) / L)},0)`;
        fxc.beginPath(); fxc.moveTo(a[0], a[1]); fxc.lineTo(b[0], b[1]); fxc.stroke();
      }
    }
  }
  if (wx && hasCover) {
    wx.globalCompositeOperation = "destination-out";
    for (const f of fx) if (f.k === "cover") { loops(wx, f.loops); wx.fill(); }
  }
  const grab = x => { const d = x.getImageData(0, 0, W, H).data, out = new Float32Array(N); for (let i = 0; i < N; i++) out[i] = d[i * 4] / 255; return out; };
  const water = wx ? grab(wx) : null, indoor = ix ? grab(ix) : null, lava = lx ? grab(lx) : null;
  const sea = sx ? grab(sx) : null, swamp = px ? grab(px) : null;
  const kind = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) {
    const o = i * 4;
    if (sea) kind[o] = sea[i] * 255;
    if (swamp) kind[o + 1] = swamp[i] * 255;
    kind[o + 3] = 255;
  }
  const flowD = fxc ? fxc.getImageData(0, 0, W, H).data : null;
  /* La hondura: lejos de la orilla, más hondo (el borde del plano no es orilla) */
  const depth = water ? blur(water, W, H, S * 1.3) : null;
  const glow = lava ? blur(lava, W, H, S * 1.6) : null;
  const room = indoor ? blur(indoor, W, H, S * 0.25) : null;
  const m = new Uint8Array(N * 4), a = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) {
    const o = i * 4;
    if (water) {
      const wv = water[i];
      m[o] = wv * 255;
      m[o + 1] = Math.min(255, Math.max(0, (depth[i] - 0.5) * 2 * 255)) * wv;
    }
    if (indoor) { m[o + 2] = indoor[i] * 255; a[o + 3] = room[i] * 255; }
    if (lava) { m[o + 3] = lava[i] * 255; a[o + 2] = Math.min(255, glow[i] * 1.6 * 255); }
    if (flowD) { a[o] = flowD[o]; a[o + 1] = flowD[o + 1]; }
    else { a[o] = 128; a[o + 1] = 128; }
  }
  return { W, H, mask: m, aux: a, kind, hasWater, hasLava, waterColor };
}

/* Fuegos, luces y zonas de niebla, en el formato del sombreador */
const hex3 = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
export function sceneLists(fx, extra = []) {
  const lights = [];
  for (const f of fx) {
    if (f.k === "fire") lights.push({ x: f.x, y: f.y, r: Math.max(1, f.r * 1.15), kind: 1, m: !!f.m, c: hex3(f.color), s: f.s || 0 });
    if (f.k === "pulse") lights.push({ x: f.x, y: f.y, r: f.r, kind: 2, m: !!f.m, c: hex3(f.color), s: 0 });
    if (f.k === "lamp") lights.push({ x: f.x, y: f.y, r: f.r, kind: 3, m: !!f.m, c: hex3(f.color), s: 0 });
    if (f.b) { const l = lights[lights.length - 1]; l.c = l.c.map(v => v * 0.45); }
    if (f.p) lights[lights.length - 1].p = f.p;
  }
  for (const l of extra) lights.push(l);
  const zones = fx.filter(f => f.k === "fog" || f.k === "mist" || f.k === "smoke").map(f => ({ x: f.x, y: f.y, w: f.w, h: f.h, kind: f.k === "fog" ? 0 : f.k === "mist" ? 1 : 2, d: f.d, v: f.v, ell: f.shape === "ellipse" }));
  return { lights, zones };
}

/* El mosaico de siluetas: hasta dónde llega cada luz antes de topar con un
   muro, en blanco sobre negro. 8 × 6 casillas; la penumbra sale de estirarlo. */
const VIS = 96;
const EMPTY_VIS = new Uint8Array([0, 0, 0, 255]);
function visAtlas(lights) {
  if (!lights.some(l => l.p)) return null;
  const c = document.createElement("canvas"); c.width = VIS * 8; c.height = VIS * 6;
  const x = c.getContext("2d");
  x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height);
  let n = 0;
  for (const l of lights) {
    if (!l.p || n >= MAX_LIGHTS) continue;
    const ox = (n % 8) * VIS, oy = Math.floor(n / 8) * VIS, k = VIS / 2 / l.r;
    l.tile = ++n;
    x.save();
    x.beginPath(); x.rect(ox, oy, VIS, VIS); x.clip();
    x.translate(ox + VIS / 2, oy + VIS / 2); x.scale(k, k); x.translate(-l.x, -l.y);
    x.beginPath(); l.p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath();
    x.fillStyle = x.strokeStyle = "#fff"; x.fill();
    /* Un poco más allá del polígono: que coja el lomo del muro */
    x.lineJoin = "round"; x.lineWidth = 0.3; x.stroke();
    x.restore();
  }
  return c;
}

/* El relámpago: de vez en cuando, un fogonazo doble que se apaga deprisa */
export function flashAt(t, amount) {
  if (amount <= 0) return 0;
  const seg = Math.floor(t / 6), h = Math.abs(Math.sin(seg * 91.7 + 3.3) * 43758.5) % 1;
  if (h > amount * 0.85) return 0;
  const t0 = seg * 6 + h * 4, d = t - t0;
  if (d < 0 || d > 1.2) return 0;
  return (Math.exp(-d * 9) + (d > 0.18 ? Math.exp(-(d - 0.18) * 7) * 0.7 : 0)) * 0.9;
}

export class Atmos {
  constructor() {
    this.canvas = document.createElement("canvas");
    const opts = { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, alpha: true };
    const gl = this.gl = this.canvas.getContext("webgl", opts) || this.canvas.getContext("experimental-webgl", opts);
    this.ok = !!gl && this.init();
    this.cur = null; this.from = null; this.to = null; this.t0 = 0;
    this.scene = null;
    /* Calidad que se ajusta sola: si un fotograma tarda, se pinta a menos
       resolución (el efecto es suave y no se nota); si va sobrado, a más */
    this.maxPixels = 0.8e6;
    this.cost = 0;
  }
  init() {
    const gl = this.gl;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; } return s; };
    const cap = capacity(gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS));
    this.nl = cap.lights; this.nz = cap.zones;
    const v = sh(gl.VERTEX_SHADER, VERT), f = sh(gl.FRAGMENT_SHADER, fragSource(this.nl, this.nz));
    if (!v || !f) return false;
    const p = this.prog = gl.createProgram();
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(p)); return false; }
    gl.useProgram(p);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, "p");
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); const name = info.name.replace(/\[0\]$/, ""); this.u[name] = gl.getUniformLocation(p, info.name); }
    this.tex = Array.from({ length: 6 }, () => gl.createTexture());
    this.tex.forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    });
    ["uMask", "uAux", "uKind", "uVis", "uWave", "uLavaTex"].forEach((name, i) => gl.uniform1i(this.u[name], i));
    /* Hasta que lleguen, agua lisa y lava sin brillo */
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[4]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 0, 255]));
    this._L = new Float32Array(this.nl * 4);
    this._LC = new Float32Array(this.nl * 4);
    this._Z = new Float32Array(this.nz * 4);
    this._ZP = new Float32Array(this.nz * 4);
    this._sceneRev = 0;
    this.ready = Promise.all([this.photo(4, "oleaje"), this.photo(5, "lava")]);
    return true;
  }
  /* Una foto que se repite (de lado potencia de dos, que lo pide WebGL) */
  photo(unit, name) {
    const img = new Image(), gl = this.gl;
    let tries = 0;
    return new Promise(done => { img.onerror = () => { done(); if (tries++ < 3) setTimeout(() => { img.src = img.src; }, 2000 * tries); }; img.onload = () => {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, this.tex[unit]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      this._sceneRev++;
      this._view = null; done();
    };
    img.src = new URL(`../tex/${name}.webp`, import.meta.url).href; });
  }
  /* El plano cambia: se rehacen las máscaras (solo si cambia la lista) */
  setScene(fx, cols, rows) {
    if (!this.ok) return;
    if (this.scene && this.scene.fx === fx && this.scene.cols === cols && this.scene.rows === rows) return;
    /* Una copia nueva de la misma lista (llega cada vez que el mapa se
       reenvía) no rehace las máscaras: solo si cambia lo que dice */
    const sig = cols + "x" + rows + ":" + JSON.stringify(fx || []);
    if (this.scene && this.scene.sig === sig) { this.scene.fx = fx; return; }
    const gl = this.gl, mk = buildMasks(fx || [], cols, rows);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex[0]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, mk.W, mk.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, mk.mask);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tex[1]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, mk.W, mk.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, mk.aux);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.tex[2]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, mk.W, mk.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, mk.kind);
    const lists = sceneLists(fx || []);
    const atlas = visAtlas(lists.lights);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.tex[3]);
    if (atlas) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, atlas);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, EMPTY_VIS);
    const hasFlames = lists.lights.some(l => l.s > 0.01);
    this.scene = { fx, sig, cols, rows, ...lists, hasFlames, hasWater: mk.hasWater, hasLava: mk.hasLava, water: hex3(mk.waterColor) };
    this._sceneRev++;
    this._view = null;
  }
  /* El ambiente cambia: se pasa de uno a otro en dos segundos y medio */
  setAtmos(atmos, now = performance.now()) {
    const key = JSON.stringify(atmos || {});
    if (this.key === key) return;
    this.key = key;
    this._view = null;
    const next = atmosParams(atmos);
    if (!this.cur) { this.cur = next; this.to = next; return; }
    this.from = this.cur; this.to = next; this.t0 = now;
  }
  params(now) {
    if (this.from && this.to) {
      const k = Math.min(1, (now - this.t0) / 2500);
      this.cur = lerpParams(this.from, this.to, k * k * (3 - 2 * k));
      if (k >= 1) this.from = null;
    }
    return this.cur || this.to;
  }
  get moving() { return !!this.from; }

  /* Pinta en ctx (en píxeles CSS) el tablero de (x, y), con cell píxeles por
     casilla, recortado a lo que se ve (vw × vh). extra: luces de las fichas. */
  render(ctx, { x, y, cell, cols, rows, vw, vh, dpr = 1, minLight = 0 }, t, extra = []) {
    if (!this.ok || !this.scene) return false;
    const now = performance.now(), P = this.params(now);
    const vx0 = Math.max(0, x), vy0 = Math.max(0, y), vx1 = Math.min(vw, x + cols * cell), vy1 = Math.min(vh, y + rows * cell);
    const w = vx1 - vx0, h = vy1 - vy0;
    if (w < 2 || h < 2) return false;
    /* Con el mapa en movimiento (rush) se afloja un poco más: no se distingue */
    const s = Math.min(dpr, Math.sqrt(this.maxPixels * (this.rush ? 0.5 : 1) / (w * h)), 4092 / 3 / h);
    const rw = Math.max(2, Math.round(w * s)), rh = Math.max(2, Math.round(h * s));
    /* Dos filas vacías entre pasada y pasada: pegadas, el suavizado de la copia
       mezclaba la de al lado y dejaba una raya clara en el borde del plano */
    const step = rh + 2, tall = rh * 3 + 4;
    const cv = this.canvas, gl = this.gl;
    /* Las tres pasadas van en el mismo lienzo, una encima de otra: la tarjeta
       trabaja una sola vez y al tablero se copia solo lo que aporta algo. Y si
       la vista no ha cambiado y acaba de pintarse (o el ambiente está quieto),
       vale lo último (una ficha que se desliza pide 60 fps; la lluvia no). */
    const flash = flashAt(t, P.lightning);
    const totalLights = this.scene.lights.length + extra.length;
    const night = Math.max(0, 1 - (P.amb[0] + P.amb[1] + P.amb[2]) / 2.4);
    const need0 = night > 0.001 || P.amb[0] < 0.999 || P.amb[1] < 0.999 || P.amb[2] < 0.999
      || totalLights > 0 || flash > 0.001 || P.wet > 0.001 || P.fire > 0.001 || (this.scene.hasLava && P.lava > 0.001);
    const need1 = (totalLights > 0 && (P.glow > 0.001 || this.scene.hasFlames))
      || (this.scene.hasLava && P.lava > 0.001) || P.fire > 0.001 || P.embers > 0.001 || flash > 0.001;
    const need2 = this.scene.hasWater || P.wet > 0.001 || P.rain > 0.001 || P.snow > 0.001
      || P.ash > 0.001 || P.smoke > 0.001 || P.fog > 0.001 || this.scene.zones.length > 0 || P.sat < 0.999;
    const passes = (need0 ? 1 : 0) | (need1 ? 2 : 0) | (need2 ? 4 : 0);
    if (!passes) return true;

    const view = `${rw}|${rh}|${vx0 - x}|${vy0 - y}|${cell}|${minLight}|${this._sceneRev}|${passes}`;
    let extraSig = "";
    for (let i = 0; i < extra.length; i++) extraSig += `${extra[i].x},${extra[i].y},${extra[i].r};`;
    const paint = (mask = passes) => {
      if (mask & 1) { ctx.save(); ctx.globalCompositeOperation = "multiply"; ctx.imageSmoothingEnabled = true; ctx.drawImage(cv, 0, cv.height - rh, rw, rh, vx0, vy0, w, h); ctx.restore(); }
      if (mask & 2) { ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.imageSmoothingEnabled = true; ctx.drawImage(cv, 0, cv.height - step - rh, rw, rh, vx0, vy0, w, h); ctx.restore(); }
      if (mask & 4) { ctx.save(); ctx.globalCompositeOperation = "source-over"; ctx.imageSmoothingEnabled = true; ctx.drawImage(cv, 0, cv.height - 2 * step - rh, rw, rh, vx0, vy0, w, h); ctx.restore(); }
    };
    const sameFrame = this._view === view && this._ctx === ctx && this._extraSig === extraSig;
    const frozen = sameFrame && !this.from && this._lastT === t && this._lastKey === this.key;
    if (frozen || (sameFrame && now - this._at < (this.lite ? 36 : 24))) { paint(); return true; }
    this._view = view; this._ctx = ctx; this._at = now; this._extraSig = extraSig; this._lastT = t; this._lastKey = this.key;
    /* El lienzo solo crece (o se rehace si sobra mucho): cambiarlo de tamaño a
       cada paso del zoom obligaba a pedir memoria nueva cada vez */
    if (cv.width < rw || cv.height < tall || cv.width * cv.height > rw * rh * 3 * 4) { cv.width = Math.ceil(rw / 64) * 64; cv.height = Math.min(4096, Math.max(tall, Math.ceil(tall / 64) * 64)); }
    gl.useProgram(this.prog);
    const u = this.u;
    gl.uniform2f(u.uRes, rw, rh);
    gl.uniform2f(u.uView, (vx0 - x) / cell, (vy0 - y) / cell);
    gl.uniform2f(u.uSpan, w / cell, h / cell);
    gl.uniform2f(u.uGrid, cols, rows);
    gl.uniform1f(u.uT, t);
    gl.uniform3fv(u.uAmb, P.amb); gl.uniform3fv(u.uSky, P.sky); gl.uniform3fv(u.uFogColor, P.fogColor); gl.uniform3fv(u.uWater, this.scene.water);
    const f1 = (n, v) => u[n] && gl.uniform1f(u[n], v);
    f1("uMinLight", minLight); f1("uSat", P.sat); f1("uLights", P.lights); f1("uSunAmt", P.sunAmt); f1("uGlow", P.glow); f1("uRain", P.rain); f1("uWet", P.wet); f1("uWind", P.wind);
    f1("uFlash", flash); f1("uFog", P.fog); f1("uSnow", P.snow); f1("uAsh", P.ash); f1("uEmbers", P.embers); f1("uFire", P.fire);
    f1("uSmoke", P.smoke); f1("uSea", P.sea); f1("uLava", P.lava); f1("uHasWater", this.scene.hasWater ? 1 : 0);
    f1("uNight", night);
    gl.uniform2fv(u.uSun, P.sun); gl.uniform2fv(u.uWindDir, P.windDir);
    /* Las luces más cercanas al centro de lo que se ve */
    let lights = extra.length ? [...this.scene.lights, ...extra] : this.scene.lights;
    if (lights.length > this.nl) {
      const cx = (vx0 + w / 2 - x) / cell, cy = (vy0 + h / 2 - y) / cell;
      lights = lights.slice().sort((a, b) => ((a.x - cx) ** 2 + (a.y - cy) ** 2) - ((b.x - cx) ** 2 + (b.y - cy) ** 2)).slice(0, this.nl);
    }
    const L = this._L, LC = this._LC;
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i], o = i * 4;
      L[o] = l.x; L[o + 1] = l.y; L[o + 2] = l.r; L[o + 3] = l.kind + (l.m ? 10 : 0) + (l.tile || 0) * 100;
      LC[o] = l.c[0]; LC[o + 1] = l.c[1]; LC[o + 2] = l.c[2]; LC[o + 3] = l.s || 0;
    }
    gl.uniform4fv(u.uL, L); gl.uniform4fv(u.uLC, LC); gl.uniform1i(u.uNL, lights.length);
    const Z = this._Z, ZP = this._ZP, zones = this.scene.zones;
    const nz = Math.min(zones.length, this.nz);
    for (let i = 0; i < nz; i++) {
      const z = zones[i], o = i * 4;
      Z[o] = z.x; Z[o + 1] = z.y; Z[o + 2] = z.w; Z[o + 3] = z.h;
      ZP[o] = z.kind; ZP[o + 1] = z.d; ZP[o + 2] = z.v || 1; ZP[o + 3] = z.ell ? 1 : 0;
    }
    gl.uniform4fv(u.uZ, Z); gl.uniform4fv(u.uZP, ZP); gl.uniform1i(u.uNZ, nz);
    const t0 = performance.now();
    gl.viewport(0, 0, cv.width, cv.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    for (let n = 0; n < 3; n++) {
      if (!(passes & (1 << n))) continue;
      gl.viewport(0, n * step, rw, rh);
      gl.uniform1f(u.uBase, n * step);
      gl.uniform1i(u.uPass, n);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    paint();
    const ms = performance.now() - t0;
    this.cost = this.cost ? this.cost * 0.85 + ms * 0.15 : ms;
    const top = Math.min(this.ceil || 1.4e6, this.lite ? 0.6e6 : 1.4e6);
    if (ms > 90) { this.maxPixels = Math.max(0.1e6, this.maxPixels * 0.35); this.cost = 18; }
    else if (this.cost > 28) { this.maxPixels = Math.max(0.1e6, this.maxPixels * 0.8); this.cost = 18; }
    else if (this.cost < 9) this.maxPixels = this.maxPixels * 1.05;
    this.maxPixels = Math.min(top, this.maxPixels);
    return true;
  }
  /* El tablero avisa de que el aparato no llega: menos resolución, y ese pasa
     a ser el techo. Devuelve si aún quedaba algo que aflojar. */
  ease() {
    if (this.maxPixels <= 0.13e6) return false;
    this.ceil = this.maxPixels = Math.max(0.12e6, this.maxPixels * 0.6);
    return true;
  }
}

const pool = new Map();
/* Uno por quien lo usa (el tablero, la forja): cada uno con sus máscaras */
export function getAtmos(name = "map") {
  if (!pool.has(name)) { let a; try { a = new Atmos(); } catch { a = { ok: false }; } pool.set(name, a); }
  const a = pool.get(name);
  /* Los móviles retiran la tarjeta a las pestañas de fondo: se empieza de nuevo */
  if (a.ok && a.gl.isContextLost()) { pool.delete(name); return getAtmos(name); }
  return a.ok ? a : null;
}
