/* Auras de los estados: lo que se ve alrededor de una ficha mientras tiene un
   estado puesto. En llamas arde, envenenada suelta calaveras verdes y
   moradas, encantada echa corazones, aturdida ve estrellitas…

   Cada estado tiene dos capas: «back», un halo que va debajo de la ficha, y
   «front», las partículas que van por encima. Las partículas no guardan
   estado: su sitio sale del reloj y de su número, así que el bucle es
   continuo y no hay nada que limpiar al quitar el estado. Con «reducir
   movimiento» solo se pinta el halo, quieto.

   Se pintan como mucho tres auras por ficha (las tres primeras de la lista):
   con más, no se distingue ninguna. */

const TAU = Math.PI * 2;
/* Un número fijo entre 0 y 1 para cada partícula */
const h = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/* Fase de 0 a 1 que se repite cada «period» ms, desfasada por partícula */
const phase = (t, period, i, salt = 0) => ((t / period) + h(i + salt * 31)) % 1;
/* Sube y baja la opacidad al nacer y al morir */
const life = q => Math.min(1, q * 5) * Math.min(1, (1 - q) * 3);

const glows = new Map();
function glowSprite(rgb, ratio) {
  const key = rgb + "|" + ratio;
  let cv = glows.get(key);
  if (cv) return cv;
  cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const c = cv.getContext("2d"), g = c.createRadialGradient(32, 32, ratio * 3.2, 32, 32, 32);
  g.addColorStop(0, `rgba(${rgb},1)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  if (glows.size > 48) glows.delete(glows.keys().next().value);
  glows.set(key, cv);
  return cv;
}
function glow(ctx, cx, cy, r0, r1, rgb, a) {
  if (r1 <= 0 || a <= 0.005) return;
  const ratio = Math.max(0, Math.min(9, Math.round((r0 / r1) * 10)));
  const prev = ctx.globalAlpha;
  ctx.globalAlpha = prev * Math.min(1, a);
  ctx.drawImage(glowSprite(rgb, ratio), cx - r1, cy - r1, r1 * 2, r1 * 2);
  ctx.globalAlpha = prev;
}

/* Una lengua de fuego ya pintada, por color: crear un degradado por cada una
   y por fotograma (26 por ficha) se notaba en una tableta */
const flames = new Map();
function flame(hot) {
  let cv = flames.get(hot);
  if (cv) return cv;
  cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const c = cv.getContext("2d"), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, `rgba(${hot},1)`);
  g.addColorStop(1, "rgba(255,90,20,0)");
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  flames.set(hot, cv);
  return cv;
}
function heart(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.8);
  ctx.bezierCurveTo(x - s * 1.4, y - s * 0.2, x - s * 0.4, y - s * 1.1, x, y - s * 0.3);
  ctx.bezierCurveTo(x + s * 0.4, y - s * 1.1, x + s * 1.4, y - s * 0.2, x, y + s * 0.8);
  ctx.fill();
}
function skull(ctx, x, y, s, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y - s * 0.15, s * 0.62, 0, TAU); ctx.fill();
  ctx.fillRect(x - s * 0.36, y + s * 0.2, s * 0.72, s * 0.42);
  ctx.fillStyle = "rgba(12,10,16,.9)";
  ctx.beginPath(); ctx.arc(x - s * 0.24, y - s * 0.12, s * 0.17, 0, TAU); ctx.arc(x + s * 0.24, y - s * 0.12, s * 0.17, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, y + s * 0.06); ctx.lineTo(x - s * 0.08, y + s * 0.2); ctx.lineTo(x + s * 0.08, y + s * 0.2); ctx.fill();
  ctx.fillRect(x - s * 0.02, y + s * 0.34, s * 0.04, s * 0.28);
  ctx.fillRect(x - s * 0.2, y + s * 0.34, s * 0.04, s * 0.28);
  ctx.fillRect(x + s * 0.16, y + s * 0.34, s * 0.04, s * 0.28);
}
function star(ctx, x, y, s, rot) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + i * Math.PI / 5 - Math.PI / 2, d = i % 2 ? s * 0.45 : s;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath(); ctx.fill();
}
function drop(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.bezierCurveTo(x + s * 0.8, y, x + s * 0.6, y + s * 0.8, x, y + s * 0.8);
  ctx.bezierCurveTo(x - s * 0.6, y + s * 0.8, x - s * 0.8, y, x, y - s);
  ctx.fill();
}

/* Cada aura: back(ctx, cx, cy, r, t) y front(ctx, cx, cy, r, t, cell) */
const AURAS = {
  en_llamas: {
    back: (ctx, cx, cy, r, t) => {
      const flick = 0.75 + 0.15 * Math.sin(t / 90) + 0.1 * Math.sin(t / 37);
      glow(ctx, cx, cy, r * 0.7, r * 1.75, "255,120,30", 0.5 * flick);
    },
    front: (ctx, cx, cy, r, t) => {
      ctx.globalCompositeOperation = "lighter";
      /* Lenguas de fuego que nacen en el borde de la ficha y suben por los
         lados y por encima */
      for (let i = 0; i < 26; i++) {
        const q = phase(t, 650 + h(i) * 450, i);
        const ang = Math.PI * (0.15 + 0.7 * h(i + 3)) * (i % 2 ? 1 : -1) + Math.PI / 2;   // de abajo a los lados
        const bx = cx + Math.cos(ang) * r * 0.98;
        const by = cy + Math.sin(ang) * r * 0.98;
        const x = bx + Math.sin(q * 7 + i) * r * 0.08 + (bx - cx) * q * 0.15;
        const y = by - q * r * (1.3 + h(i + 9) * 0.7);
        const s = r * (0.3 + 0.16 * h(i + 5)) * (1 - q * 0.75);
        ctx.globalAlpha = 0.8 * life(q);
        ctx.drawImage(flame(q < 0.3 ? "255,240,170" : q < 0.6 ? "255,155,40" : "225,65,20"), x - s * 0.6, y - s, s * 1.2, s * 2);
      }
      ctx.globalAlpha = 1;
      /* Ascuas que saltan */
      for (let i = 0; i < 6; i++) {
        const q = phase(t, 1300, i, 4);
        const x = cx + (h(i + 40) - 0.5) * r * 1.6 + Math.sin(q * 9 + i) * r * 0.1;
        const y = cy + r * 0.3 - q * r * 1.9;
        ctx.fillStyle = `rgba(255,${180 + (i % 3) * 25},90,${0.9 * life(q)})`;
        ctx.beginPath(); ctx.arc(x, y, Math.max(1, r * 0.035), 0, TAU); ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    }
  },

  envenenado: {
    back: (ctx, cx, cy, r, t) => glow(ctx, cx, cy, r * 0.75, r * 1.6, "90,200,60", 0.35 + 0.1 * Math.sin(t / 500)),
    front: (ctx, cx, cy, r, t) => {
      for (let i = 0; i < 4; i++) {
        const q = phase(t, 2400, i, 1);
        const a = h(i + 2) * TAU;
        const x = cx + Math.cos(a) * r * 0.75 + Math.sin(q * 5 + i) * r * 0.12;
        const y = cy + Math.sin(a) * r * 0.4 - q * r * 1.3;
        ctx.globalAlpha = 0.9 * life(q);
        skull(ctx, x, y, r * (0.28 + 0.08 * q), i % 2 ? "#9be36a" : "#b88bf0");
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 7; i++) {
        const q = phase(t, 1600, i, 2);
        const x = cx + (h(i + 20) - 0.5) * r * 1.8;
        const y = cy + r * 0.6 - q * r * 1.2;
        ctx.strokeStyle = `rgba(150,230,110,${0.8 * life(q)})`;
        ctx.lineWidth = Math.max(1, r * 0.03);
        ctx.beginPath(); ctx.arc(x, y, r * 0.05 * (0.6 + h(i)), 0, TAU); ctx.stroke();
      }
    }
  },

  encantado: {
    back: (ctx, cx, cy, r, t) => glow(ctx, cx, cy, r * 0.75, r * 1.55, "255,110,170", 0.3 + 0.1 * Math.sin(t / 400)),
    front: (ctx, cx, cy, r, t) => {
      for (let i = 0; i < 6; i++) {
        const q = phase(t, 2000, i, 3);
        const a = h(i + 11) * TAU;
        const x = cx + Math.cos(a) * r * 0.8 + Math.sin(q * 6 + i) * r * 0.15;
        const y = cy + Math.sin(a) * r * 0.5 - q * r * 1.2;
        const s = r * (0.18 + 0.05 * Math.sin(t / 180 + i));
        ctx.fillStyle = i % 3 === 0 ? `rgba(255,160,205,${life(q)})` : `rgba(240,70,130,${life(q)})`;
        heart(ctx, x, y, s);
      }
    }
  },

  asustado: {
    back: (ctx, cx, cy, r, t) => glow(ctx, cx, cy, r * 0.8, r * 1.6, "70,30,110", 0.55 + 0.1 * Math.sin(t / 260)),
    front: (ctx, cx, cy, r, t) => {
      /* Humo morado que sube temblando */
      for (let i = 0; i < 9; i++) {
        const q = phase(t, 1800, i, 5);
        const a = h(i + 13) * TAU;
        const x = cx + Math.cos(a) * r * 0.9 + Math.sin(q * 11 + i) * r * 0.08;
        const y = cy + Math.sin(a) * r * 0.9 - q * r * 0.8;
        glow(ctx, x, y, 0, r * (0.26 + q * 0.28), "100,40,160", 0.7 * life(q));
      }
      /* Gotas de sudor */
      for (let i = 0; i < 2; i++) {
        const q = phase(t, 1100, i, 6);
        ctx.fillStyle = `rgba(150,200,255,${0.9 * life(q)})`;
        drop(ctx, cx + (i ? 1 : -1) * r * 0.8, cy - r * 0.55 + q * r * 0.5, r * 0.15);
      }
    }
  },

  aturdido: {
    back: (ctx, cx, cy, r, t) => glow(ctx, cx, cy - r * 0.9, 0, r * 0.9, "255,220,90", 0.18),
    front: (ctx, cx, cy, r, t) => {
      const oy = cy - r * 0.95;
      for (let i = 0; i < 4; i++) {
        const a = t / 520 + i * TAU / 4;
        const x = cx + Math.cos(a) * r * 0.62, y = oy + Math.sin(a) * r * 0.18;
        const front = Math.sin(a) > 0;
        ctx.fillStyle = front ? "#ffe066" : "rgba(255,224,102,.55)";
        star(ctx, x, y, r * (front ? 0.22 : 0.16), t / 300 + i);
      }
    }
  },

  paralizado: {
    back: (ctx, cx, cy, r, t) => glow(ctx, cx, cy, r * 0.8, r * 1.5, "120,210,255", 0.3 + 0.2 * (Math.floor(t / 90) % 2)),
    front: (ctx, cx, cy, r, t) => {
      const tick = Math.floor(t / 110);
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (let i = 0; i < 3; i++) {
        if (h(tick * 7 + i) < 0.25) continue;
        const a0 = h(tick * 3 + i) * TAU, len = 0.6 + h(tick + i * 5) * 0.6;
        const pts = [];
        for (let k = 0; k <= 6; k++) {
          const a = a0 + (len * k) / 6;
          const d = r * (1.02 + (k % 2 ? 0.12 : -0.04) * (0.6 + h(tick + k + i)));
          pts.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d]);
        }
        /* El brillo, con el sprite ya pintado y dos pasadas finas y suaves:
           el shadowBlur de antes salía caro en una tableta */
        const mid = pts[3];
        glow(ctx, mid[0], mid[1], 0, r * 0.55, "160,220,255", 0.35);
        const path = () => { ctx.beginPath(); for (const [x, y] of pts) ctx.lineTo(x, y); };
        ctx.strokeStyle = "rgba(160,220,255,.08)";
        ctx.lineWidth = Math.max(3.5, r * 0.2);
        path(); ctx.stroke();
        ctx.strokeStyle = "rgba(160,220,255,.16)";
        ctx.lineWidth = Math.max(2, r * 0.11);
        path(); ctx.stroke();
        ctx.strokeStyle = i % 2 ? "rgba(255,245,160,.95)" : "rgba(170,230,255,.95)";
        ctx.lineWidth = Math.max(1.2, r * 0.05);
        path(); ctx.stroke();
      }
    }
  },

  petrificado: {
    back: (ctx, cx, cy, r) => glow(ctx, cx, cy, r * 0.8, r * 1.3, "150,150,140", 0.3),
    front: (ctx, cx, cy, r, t) => {
      /* La ficha se vuelve piedra: un velo gris con grietas */
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
      ctx.fillStyle = "rgba(150,148,140,.55)";
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      ctx.strokeStyle = "rgba(40,38,34,.7)"; ctx.lineWidth = Math.max(1, r * 0.035);
      for (let i = 0; i < 3; i++) {
        let x = cx + (h(i + 60) - 0.5) * r, y = cy - r;
        ctx.beginPath(); ctx.moveTo(x, y);
        for (let k = 0; k < 5; k++) { x += (h(i * 9 + k) - 0.5) * r * 0.5; y += r * 0.42; ctx.lineTo(x, y); }
        ctx.stroke();
      }
      ctx.restore();
      /* Polvo de piedra que cae */
      for (let i = 0; i < 6; i++) {
        const q = phase(t, 1700, i, 7);
        ctx.fillStyle = `rgba(190,186,176,${0.8 * life(q)})`;
        ctx.beginPath(); ctx.arc(cx + (h(i + 70) - 0.5) * r * 1.6, cy + r * 0.2 + q * r * 0.9, Math.max(1, r * 0.03), 0, TAU); ctx.fill();
      }
    }
  },

  inconsciente: {
    back: (ctx, cx, cy, r) => glow(ctx, cx, cy, r * 0.8, r * 1.4, "60,70,120", 0.35),
    front: (ctx, cx, cy, r, t) => {
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (let i = 0; i < 3; i++) {
        const q = phase(t, 2400, 0) + i / 3;
        const k = q % 1;
        const x = cx + r * (0.45 + k * 0.6), y = cy - r * (0.6 + k * 0.9);
        ctx.font = `700 ${Math.round(r * (0.22 + k * 0.3))}px Roboto, system-ui, sans-serif`;
        ctx.fillStyle = `rgba(210,220,255,${life(k)})`;
        ctx.strokeStyle = `rgba(20,24,40,${0.8 * life(k)})`; ctx.lineWidth = Math.max(1, r * 0.04);
        ctx.strokeText("Z", x, y); ctx.fillText("Z", x, y);
      }
    }
  },

  cegado: {
    back: (ctx, cx, cy, r) => glow(ctx, cx, cy, r * 0.6, r * 1.4, "10,10,14", 0.45),
    front: (ctx, cx, cy, r, t) => {
      /* Una venda oscura sobre los ojos, con las puntas ondeando */
      const y = cy - r * 0.28, w = r * 0.32;
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, r * 1.02, 0, TAU); ctx.clip();
      ctx.fillStyle = "rgba(18,16,22,.92)";
      ctx.fillRect(cx - r * 1.1, y - w / 2, r * 2.2, w);
      ctx.restore();
      ctx.fillStyle = "rgba(18,16,22,.92)";
      for (let k = 0; k < 2; k++) {
        const wave = Math.sin(t / 220 + k * 1.7) * r * 0.12;
        ctx.beginPath();
        ctx.moveTo(cx + r * 0.95, y - w * 0.3);
        ctx.quadraticCurveTo(cx + r * 1.3, y + wave, cx + r * (1.55 + k * 0.1), y + r * (0.15 + k * 0.25) + wave);
        ctx.lineTo(cx + r * (1.45 + k * 0.1), y + r * (0.3 + k * 0.25) + wave);
        ctx.quadraticCurveTo(cx + r * 1.2, y + w * 0.6 + wave * 0.5, cx + r * 0.95, y + w * 0.35);
        ctx.fill();
      }
    }
  },

  ensordecido: {
    back: () => {},
    front: (ctx, cx, cy, r, t) => {
      ctx.lineWidth = Math.max(1.2, r * 0.05); ctx.lineCap = "round";
      for (let i = 0; i < 3; i++) {
        const q = (t / 1500 + i / 3) % 1;
        const R = r * (1.05 + q * 0.7);
        ctx.strokeStyle = `rgba(200,200,210,${0.7 * (1 - q)})`;
        ctx.beginPath(); ctx.arc(cx, cy, R, -0.5, 0.5); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, R, Math.PI - 0.5, Math.PI + 0.5); ctx.stroke();
      }
      ctx.strokeStyle = "rgba(220,80,80,.85)"; ctx.lineWidth = Math.max(1.5, r * 0.07);
      ctx.beginPath(); ctx.moveTo(cx + r * 1.1, cy - r * 0.45); ctx.lineTo(cx + r * 1.45, cy + r * 0.45); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - r * 1.1, cy - r * 0.45); ctx.lineTo(cx - r * 1.45, cy + r * 0.45); ctx.stroke();
    }
  },

  apresado: {
    back: (ctx, cx, cy, r) => glow(ctx, cx, cy, r * 0.85, r * 1.35, "60,110,40", 0.3),
    front: (ctx, cx, cy, r, t) => {
      /* Enredaderas que lo envuelven y aprietan */
      const squeeze = 1 + 0.03 * Math.sin(t / 300);
      ctx.lineCap = "round";
      for (let i = 0; i < 3; i++) {
        const a0 = t / 2600 + i * TAU / 3;
        ctx.strokeStyle = "#5f8f3a"; ctx.lineWidth = Math.max(2, r * 0.1);
        ctx.beginPath();
        for (let k = 0; k <= 20; k++) {
          const a = a0 + k * 0.09;
          const d = r * squeeze * (1.02 + 0.08 * Math.sin(k * 1.3 + i));
          ctx.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.95);
        }
        ctx.stroke();
        for (let k = 2; k < 20; k += 5) {
          const a = a0 + k * 0.09, d = r * squeeze * 1.08;
          ctx.fillStyle = "#8cc05a";
          ctx.beginPath(); ctx.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * 0.09, r * 0.05, a, 0, TAU); ctx.fill();
        }
      }
    }
  },

  agarrado: {
    back: () => {},
    front: (ctx, cx, cy, r, t) => {
      /* Una cuerda que se tensa alrededor */
      const k = 0.5 + 0.5 * Math.sin(t / 350);
      ctx.save();
      ctx.strokeStyle = "rgba(196,150,90,.95)"; ctx.lineWidth = Math.max(2, r * 0.09);
      ctx.setLineDash([r * 0.22, r * 0.1]); ctx.lineDashOffset = -t / 40;
      ctx.beginPath(); ctx.arc(cx, cy, r * (1.12 - 0.05 * k), 0, TAU); ctx.stroke();
      ctx.restore();
    }
  },

  derribado: {
    back: () => {},
    front: (ctx, cx, cy, r, t) => {
      for (let i = 0; i < 6; i++) {
        const q = phase(t, 1400, i, 8);
        const side = i % 2 ? 1 : -1;
        const x = cx + side * r * (0.4 + q * 0.8), y = cy + r * (0.85 - q * 0.25);
        glow(ctx, x, y, 0, r * (0.2 + q * 0.32), "190,170,135", 0.85 * life(q));
      }
    }
  },

  incapacitado: {
    back: () => {},
    front: (ctx, cx, cy, r, t) => {
      /* Una espiral que gira sobre la cabeza */
      const ox = cx, oy = cy - r * 1.05;
      ctx.strokeStyle = "rgba(200,200,215,.9)"; ctx.lineWidth = Math.max(1.2, r * 0.05); ctx.lineCap = "round";
      ctx.beginPath();
      for (let k = 0; k < 40; k++) {
        const a = -t / 300 + k * 0.32, d = r * 0.012 * k;
        ctx.lineTo(ox + Math.cos(a) * d, oy + Math.sin(a) * d * 0.55);
      }
      ctx.stroke();
    }
  },

  invisible: {
    back: () => {},
    front: (ctx, cx, cy, r, t) => {
      /* Un brillo que recorre la ficha y chispitas */
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
      const sweep = ((t / 1600) % 1) * r * 4 - r * 2;
      const g = ctx.createLinearGradient(cx + sweep - r * 0.4, cy - r, cx + sweep + r * 0.4, cy + r);
      g.addColorStop(0, "rgba(220,240,255,0)"); g.addColorStop(0.5, "rgba(220,240,255,.45)"); g.addColorStop(1, "rgba(220,240,255,0)");
      ctx.fillStyle = g; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      ctx.restore();
      for (let i = 0; i < 6; i++) {
        const q = phase(t, 1500, i, 9);
        const a = h(i + 90) * TAU;
        ctx.fillStyle = `rgba(230,245,255,${life(q)})`;
        star(ctx, cx + Math.cos(a) * r * 1.1, cy + Math.sin(a) * r * 1.1, r * 0.07 * life(q), 0);
      }
    }
  },

  agotamiento: {
    back: () => {},
    front: (ctx, cx, cy, r, t) => {
      for (let i = 0; i < 4; i++) {
        const q = phase(t, 1300, i, 10);
        const side = i % 2 ? 1 : -1;
        ctx.fillStyle = `rgba(130,190,255,${0.95 * life(q)})`;
        drop(ctx, cx + side * r * (0.6 + h(i + 50) * 0.35), cy - r * 0.7 + q * r * 1.1, r * 0.15);
      }
    }
  },

  concentrado: {
    back: (ctx, cx, cy, r, t) => glow(ctx, cx, cy, r * 0.9, r * 1.4, "110,140,255", 0.22 + 0.06 * Math.sin(t / 600)),
    front: (ctx, cx, cy, r, t) => {
      /* Runas que giran despacio, con su brillo de sprite ya pintado */
      for (let i = 0; i < 6; i++) {
        const a = t / 2200 + i * TAU / 6;
        const x = cx + Math.cos(a) * r * 1.2, y = cy + Math.sin(a) * r * 1.2;
        glow(ctx, x, y, 0, r * 0.3, "120,150,255", 0.45);
        ctx.save();
        ctx.translate(x, y); ctx.rotate(a);
        ctx.strokeStyle = "rgba(160,180,255,.9)"; ctx.lineWidth = Math.max(1, r * 0.035);
        const s = r * 0.09;
        ctx.beginPath();
        if (i % 3 === 0) { ctx.moveTo(-s, s); ctx.lineTo(0, -s); ctx.lineTo(s, s); }
        else if (i % 3 === 1) { ctx.moveTo(-s, -s); ctx.lineTo(s, s); ctx.moveTo(s, -s); ctx.lineTo(-s, s); }
        else { ctx.arc(0, 0, s * 0.8, 0, TAU); ctx.moveTo(0, -s); ctx.lineTo(0, s); }
        ctx.stroke();
        ctx.restore();
      }
    }
  }
};

export const AURA_IDS = Object.keys(AURAS);
const shown = conds => conds.filter(c => AURAS[c]).slice(0, 3);

/* Lo que va debajo de la ficha. Devuelve si ha pintado algo. */
export function auraBack(ctx, conds, cx, cy, r, t) {
  const list = shown(conds);
  if (!list.length) return false;
  ctx.save();
  for (const id of list) AURAS[id].back(ctx, cx, cy, r, t);
  ctx.restore();
  return true;
}
/* Lo que va por encima. Devuelve si ha pintado algo que se mueve. */
export function auraFront(ctx, conds, cx, cy, r, t) {
  const list = shown(conds);
  if (!list.length) return false;
  for (const id of list) { ctx.save(); AURAS[id].front(ctx, cx, cy, r, t); ctx.restore(); }
  return true;
}
