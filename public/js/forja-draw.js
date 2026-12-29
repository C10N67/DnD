/* La forja de mapas: dibujar el plano.

   Hay dos maneras de pintarlo. Los estilos realistas (st.real) usan
   materiales fotográficos, objetos de modelos 3D, muros con grosor, sombras
   y luz: las piezas están en forja-real.js. Los de tinta (pergamino, tinta,
   plano azul) son un plano dibujado: rayado de roca, trazos y símbolos. Los
   símbolos sirven además en los realistas mientras llega la imagen. */

import { solve, shownItems, styleOf, rng, smoothPath, polyOf, itemLoops, boundsOf, fxOf, floorAt } from "./forja-core.js";
import { matPattern, planPattern, hasMat, loadMats } from "./forja-mats.js";
import { drawSprite, loadSprites, loadPictures, picture, recolor, plainTint, hashId, SPRITES } from "./forja-sprites.js";
import { DECOR } from "./forja-props.js";
import { imgURL } from "./util.js";
import * as real from "./forja-real.js";
import { drawFx, MAX_MASK } from "./mapfx.js";
import { movingBox } from "./mapmotion.js";

/* ---------- Objetos a tinta: cada uno se dibuja en una casilla de -0.5 a 0.5 ---------- */
const P = (ctx, f) => { ctx.beginPath(); f(); };
/* Un color más claro (k > 0) o más oscuro (k < 0) */
function shadeHex(hex, k) {
  const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
function outline(ctx, ink, w = 0.05) { ctx.lineWidth = w; ctx.strokeStyle = ink; ctx.stroke(); }
/* Los más sencillos: una caja o un círculo con su nombre */
const box = (name, w, h, fill, more) => ({ name, draw(ctx, ink, c) { P(ctx, () => ctx.rect(-w / 2, -h / 2, w, h)); ctx.fillStyle = c || fill; ctx.fill(); outline(ctx, ink, 0.04); if (more) more(ctx, ink, c); } });
const disc = (name, r, fill, more) => ({ name, draw(ctx, ink, c) { P(ctx, () => ctx.arc(0, 0, r, 0, Math.PI * 2)); ctx.fillStyle = c || fill; ctx.fill(); outline(ctx, ink, 0.04); if (more) more(ctx, ink, c); } });
const lines = (ctx, ink, list, w = 0.025) => { P(ctx, () => { for (const [x0, y0, x1, y1] of list) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); } }); outline(ctx, ink, w); };
const ring = (ctx, ink, r, w = 0.025) => { P(ctx, () => ctx.arc(0, 0, r, 0, Math.PI * 2)); outline(ctx, ink, w); };
/* Hojas que salen del centro: helechos y matas */
const leaves = (name, n, len, col) => ({ name, draw(ctx, ink, c, seed) { const R = rng(seed || 3); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + R() * 0.4, l = len * (0.7 + R() * 0.3); P(ctx, () => { ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * l, Math.sin(a) * l); }); outline(ctx, c || col, 0.05); } } });

export const PROPS = {
  barrel: { name: "Barril", draw(ctx, ink, c) {
    P(ctx, () => ctx.arc(0, 0, 0.36, 0, Math.PI * 2)); ctx.fillStyle = c || "#9a6a3c"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => ctx.arc(0, 0, 0.24, 0, Math.PI * 2)); outline(ctx, ink, 0.03);
    P(ctx, () => { ctx.moveTo(-0.08, -0.08); ctx.lineTo(0.08, 0.08); }); outline(ctx, ink, 0.03);
  } },
  crate: { name: "Caja", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.36, -0.36, 0.72, 0.72)); ctx.fillStyle = c || "#b48850"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => { ctx.moveTo(-0.36, -0.36); ctx.lineTo(0.36, 0.36); ctx.moveTo(0.36, -0.36); ctx.lineTo(-0.36, 0.36); }); outline(ctx, ink, 0.03);
  } },
  chest: { name: "Cofre", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.38, -0.24, 0.76, 0.48)); ctx.fillStyle = c || "#8a5a2b"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => { ctx.moveTo(-0.38, -0.06); ctx.lineTo(0.38, -0.06); }); outline(ctx, ink, 0.03);
    P(ctx, () => ctx.rect(-0.06, -0.12, 0.12, 0.14)); ctx.fillStyle = "#e0bd76"; ctx.fill(); outline(ctx, ink, 0.025);
  } },
  table: { name: "Mesa sencilla", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.45, -0.3, 0.9, 0.6)); ctx.fillStyle = c || "#a77b4c"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => { ctx.moveTo(-0.45, 0); ctx.lineTo(0.45, 0); }); outline(ctx, ink, 0.02);
  } },
  roundTable: { name: "Mesa redonda", draw(ctx, ink, c) {
    P(ctx, () => ctx.arc(0, 0, 0.42, 0, Math.PI * 2)); ctx.fillStyle = c || "#a77b4c"; ctx.fill(); outline(ctx, ink);
  } },
  chair: { name: "Silla", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.2, -0.2, 0.4, 0.4)); ctx.fillStyle = c || "#8a6a45"; ctx.fill(); outline(ctx, ink, 0.04);
    P(ctx, () => ctx.rect(-0.2, -0.28, 0.4, 0.1)); ctx.fill(); outline(ctx, ink, 0.04);
  } },
  bed: { name: "Cama", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.32, -0.46, 0.64, 0.92)); ctx.fillStyle = "#e9e1cf"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => ctx.rect(-0.32, -0.08, 0.64, 0.54)); ctx.fillStyle = c || "#7a3b3b"; ctx.fill(); outline(ctx, ink, 0.03);
    P(ctx, () => ctx.rect(-0.22, -0.4, 0.44, 0.18)); ctx.fillStyle = "#ffffff"; ctx.fill(); outline(ctx, ink, 0.025);
  } },
  bookshelf: { name: "Estantería", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.46, -0.18, 0.92, 0.36)); ctx.fillStyle = c || "#6b4a2b"; ctx.fill(); outline(ctx, ink);
    const cols = ["#7a3b3b", "#3b5a7a", "#4a6a3b", "#8a6a2b", "#5b3b7a"];
    for (let i = 0; i < 9; i++) { P(ctx, () => ctx.rect(-0.42 + i * 0.094, -0.12, 0.07, 0.24)); ctx.fillStyle = cols[i % 5]; ctx.fill(); }
  } },
  statue: { name: "Estatua", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.38, -0.38, 0.76, 0.76)); ctx.fillStyle = "#b9b4aa"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => ctx.arc(0, -0.05, 0.16, 0, Math.PI * 2)); ctx.fillStyle = c || "#d8d3c8"; ctx.fill(); outline(ctx, ink, 0.03);
    P(ctx, () => ctx.ellipse(0, 0.16, 0.24, 0.12, 0, 0, Math.PI * 2)); ctx.fill(); outline(ctx, ink, 0.03);
  } },
  pillar: { name: "Columna", draw(ctx, ink, c) {
    P(ctx, () => ctx.arc(0, 0, 0.34, 0, Math.PI * 2)); ctx.fillStyle = c || "#c8c2b4"; ctx.fill(); outline(ctx, ink, 0.06);
    P(ctx, () => ctx.arc(0, 0, 0.22, 0, Math.PI * 2)); outline(ctx, ink, 0.025);
  } },
  squarePillar: { name: "Pilar cuadrado", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.36, -0.36, 0.72, 0.72)); ctx.fillStyle = c || "#3b3833"; ctx.fill(); outline(ctx, ink, 0.06);
  } },
  altar: { name: "Altar", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.44, -0.26, 0.88, 0.52)); ctx.fillStyle = c || "#d8d0bd"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => { ctx.moveTo(0, -0.18); ctx.lineTo(0, 0.18); ctx.moveTo(-0.12, -0.04); ctx.lineTo(0.12, -0.04); }); outline(ctx, ink, 0.04);
  } },
  well: { name: "Pozo", draw(ctx, ink, c) {
    P(ctx, () => ctx.arc(0, 0, 0.44, 0, Math.PI * 2)); ctx.fillStyle = c || "#9a9488"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => ctx.arc(0, 0, 0.28, 0, Math.PI * 2)); ctx.fillStyle = "#1d2a33"; ctx.fill(); outline(ctx, ink, 0.03);
  } },
  fountain: { name: "Fuente", draw(ctx, ink, c) {
    P(ctx, () => ctx.arc(0, 0, 0.46, 0, Math.PI * 2)); ctx.fillStyle = "#b9b4aa"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => ctx.arc(0, 0, 0.36, 0, Math.PI * 2)); ctx.fillStyle = c || "#7fb6d0"; ctx.fill();
    P(ctx, () => ctx.arc(0, 0, 0.1, 0, Math.PI * 2)); ctx.fillStyle = "#b9b4aa"; ctx.fill(); outline(ctx, ink, 0.03);
  } },
  brazier: { name: "Brasero", draw(ctx, ink, c) {
    P(ctx, () => ctx.arc(0, 0, 0.3, 0, Math.PI * 2)); ctx.fillStyle = "#3b3833"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => ctx.arc(0, 0, 0.2, 0, Math.PI * 2)); ctx.fillStyle = c || "#f08a2b"; ctx.fill();
    P(ctx, () => ctx.arc(0, 0, 0.09, 0, Math.PI * 2)); ctx.fillStyle = "#ffe08a"; ctx.fill();
  } },
  campfire: { name: "Hoguera", draw(ctx, ink, c) {
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; P(ctx, () => ctx.arc(Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0.09, 0, Math.PI * 2)); ctx.fillStyle = "#8a847a"; ctx.fill(); outline(ctx, ink, 0.025); }
    P(ctx, () => { for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 - Math.PI / 2; ctx.lineTo(Math.cos(a) * 0.2, Math.sin(a) * 0.2); ctx.lineTo(Math.cos(a + 0.6) * 0.08, Math.sin(a + 0.6) * 0.08); } ctx.closePath(); });
    ctx.fillStyle = c || "#f08a2b"; ctx.fill();
  } },
  torch: { name: "Antorcha de pared", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.05, 0.05, 0.1, 0.35)); ctx.fillStyle = "#6b4a2b"; ctx.fill(); outline(ctx, ink, 0.025);
    P(ctx, () => { ctx.moveTo(0, -0.3); ctx.quadraticCurveTo(0.16, -0.05, 0, 0.06); ctx.quadraticCurveTo(-0.16, -0.05, 0, -0.3); });
    ctx.fillStyle = c || "#f5a33a"; ctx.fill();
  } },
  stairsDown: { name: "Escaleras abajo", draw(ctx, ink) {
    for (let i = 0; i < 6; i++) { P(ctx, () => ctx.rect(-0.45, -0.45 + i * 0.15, 0.9, 0.15)); ctx.fillStyle = `rgba(0,0,0,${0.04 + i * 0.07})`; ctx.fill(); outline(ctx, ink, 0.025); }
    P(ctx, () => { ctx.moveTo(0, -0.3); ctx.lineTo(0, 0.28); ctx.moveTo(-0.1, 0.16); ctx.lineTo(0, 0.28); ctx.lineTo(0.1, 0.16); }); outline(ctx, ink, 0.04);
  } },
  stairsUp: { name: "Escaleras arriba", draw(ctx, ink) {
    for (let i = 0; i < 6; i++) { P(ctx, () => ctx.rect(-0.45, -0.45 + i * 0.15, 0.9, 0.15)); ctx.fillStyle = `rgba(255,255,255,${0.5 - i * 0.07})`; ctx.fill(); outline(ctx, ink, 0.025); }
    P(ctx, () => { ctx.moveTo(0, 0.3); ctx.lineTo(0, -0.28); ctx.moveTo(-0.1, -0.16); ctx.lineTo(0, -0.28); ctx.lineTo(0.1, -0.16); }); outline(ctx, ink, 0.04);
  } },
  spiralStairs: { name: "Escalera de caracol", draw(ctx, ink) {
    P(ctx, () => ctx.arc(0, 0, 0.45, 0, Math.PI * 2)); ctx.fillStyle = "rgba(0,0,0,.06)"; ctx.fill(); outline(ctx, ink);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; P(ctx, () => { ctx.moveTo(Math.cos(a) * 0.1, Math.sin(a) * 0.1); ctx.lineTo(Math.cos(a) * 0.45, Math.sin(a) * 0.45); }); outline(ctx, ink, 0.025); }
    P(ctx, () => ctx.arc(0, 0, 0.1, 0, Math.PI * 2)); ctx.fillStyle = ink; ctx.fill();
  } },
  ladder: { name: "Escalera de mano", draw(ctx, ink) {
    P(ctx, () => { ctx.moveTo(-0.18, -0.45); ctx.lineTo(-0.18, 0.45); ctx.moveTo(0.18, -0.45); ctx.lineTo(0.18, 0.45); for (let i = -3; i <= 3; i++) { ctx.moveTo(-0.18, i * 0.13); ctx.lineTo(0.18, i * 0.13); } });
    outline(ctx, ink, 0.05);
  } },
  trapdoor: { name: "Trampilla", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.38, -0.38, 0.76, 0.76)); ctx.fillStyle = c || "#8a6a45"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => { for (let i = -2; i <= 2; i++) { ctx.moveTo(i * 0.15, -0.38); ctx.lineTo(i * 0.15, 0.38); } }); outline(ctx, ink, 0.02);
    P(ctx, () => ctx.arc(0.22, 0, 0.05, 0, Math.PI * 2)); ctx.fillStyle = ink; ctx.fill();
  } },
  pit: { name: "Foso", draw(ctx, ink) {
    P(ctx, () => ctx.rect(-0.45, -0.45, 0.9, 0.9)); ctx.fillStyle = "#0b0b0d"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => ctx.rect(-0.3, -0.3, 0.6, 0.6)); ctx.fillStyle = "#000"; ctx.fill();
  } },
  coffin: { name: "Ataúd", draw(ctx, ink, c) {
    P(ctx, () => { ctx.moveTo(-0.12, -0.46); ctx.lineTo(0.12, -0.46); ctx.lineTo(0.24, -0.2); ctx.lineTo(0.16, 0.46); ctx.lineTo(-0.16, 0.46); ctx.lineTo(-0.24, -0.2); ctx.closePath(); });
    ctx.fillStyle = c || "#4a3322"; ctx.fill(); outline(ctx, ink);
  } },
  sarcophagus: { name: "Sarcófago", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.28, -0.46, 0.56, 0.92)); ctx.fillStyle = c || "#b9b4aa"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => ctx.rect(-0.18, -0.36, 0.36, 0.72)); outline(ctx, ink, 0.025);
  } },
  throne: { name: "Trono", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.34, -0.4, 0.68, 0.8)); ctx.fillStyle = "#d4a83a"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => ctx.rect(-0.24, -0.16, 0.48, 0.5)); ctx.fillStyle = c || "#7a2b2b"; ctx.fill(); outline(ctx, ink, 0.03);
  } },
  rug: { name: "Alfombra", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.46, -0.32, 0.92, 0.64)); ctx.fillStyle = c || "#7a2b2b"; ctx.fill(); outline(ctx, ink, 0.03);
    P(ctx, () => ctx.rect(-0.38, -0.24, 0.76, 0.48)); ctx.strokeStyle = "#e0bd76"; ctx.lineWidth = 0.03; ctx.stroke();
  } },
  rubble: { name: "Escombros", draw(ctx, ink, c, seed) {
    const R = rng(seed || 3);
    for (let i = 0; i < 8; i++) {
      const x = (R() - 0.5) * 0.7, y = (R() - 0.5) * 0.7, r = 0.05 + R() * 0.09;
      P(ctx, () => { for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + R(); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.closePath(); });
      ctx.fillStyle = c || "#9a948a"; ctx.fill(); outline(ctx, ink, 0.025);
    }
  } },
  rock: { name: "Roca", draw(ctx, ink, c, seed) {
    const R = rng(seed || 5);
    P(ctx, () => { for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, r = 0.32 + R() * 0.12; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); });
    ctx.fillStyle = c || "#8a847a"; ctx.fill(); outline(ctx, ink);
  } },
  bones: { name: "Huesos", draw(ctx, ink) {
    P(ctx, () => ctx.arc(-0.12, -0.08, 0.13, 0, Math.PI * 2)); ctx.fillStyle = "#efe8d6"; ctx.fill(); outline(ctx, ink, 0.03);
    P(ctx, () => { ctx.moveTo(0, 0.05); ctx.lineTo(0.34, 0.3); ctx.moveTo(-0.3, 0.3); ctx.lineTo(0.1, 0.2); }); outline(ctx, ink, 0.06);
  } },
  web: { name: "Telaraña", draw(ctx, ink) {
    ctx.globalAlpha *= 0.8;
    P(ctx, () => { for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 0.48, Math.sin(a) * 0.48); }
      for (const r of [0.14, 0.28, 0.42]) { for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI * 2; ctx[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r); } } });
    outline(ctx, "#d8d8d8", 0.02);
  } },
  tree: { name: "Árbol", draw(ctx, ink, c, seed) {
    const R = rng(seed || 9), col = c || "#4f7a3a";
    const blob = (cx, cy, r, n = 12) => P(ctx, () => { for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, rr = r * (0.82 + R() * 0.22); ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } ctx.closePath(); });
    /* Sombra en el suelo, copa con su volumen y la luz por arriba a la izquierda */
    blob(0.06, 0.08, 0.46); ctx.fillStyle = "rgba(0,0,0,.28)"; ctx.fill();
    blob(0, 0, 0.44, 14); ctx.fillStyle = shadeHex(col, -0.18); ctx.fill(); outline(ctx, ink, 0.035);
    for (let i = 0; i < 5; i++) { const a = R() * Math.PI * 2, d = 0.12 + R() * 0.12; blob(Math.cos(a) * d, Math.sin(a) * d, 0.18 + R() * 0.06, 9); ctx.fillStyle = col; ctx.fill(); }
    blob(-0.1, -0.1, 0.2, 9); ctx.fillStyle = shadeHex(col, 0.18); ctx.fill();
    blob(-0.14, -0.15, 0.09, 7); ctx.fillStyle = shadeHex(col, 0.32); ctx.fill();
  } },
  bush: { name: "Arbusto", draw(ctx, ink, c) {
    const col = c || "#5f8a45";
    for (const [x, y, r] of [[-0.14, 0, 0.2], [0.14, -0.06, 0.2], [0.04, 0.14, 0.18]]) { P(ctx, () => ctx.arc(x + 0.04, y + 0.05, r, 0, Math.PI * 2)); ctx.fillStyle = "rgba(0,0,0,.22)"; ctx.fill(); }
    for (const [x, y, r] of [[-0.14, 0, 0.2], [0.14, -0.06, 0.2], [0.04, 0.14, 0.18]]) {
      P(ctx, () => ctx.arc(x, y, r, 0, Math.PI * 2)); ctx.fillStyle = col; ctx.fill(); outline(ctx, ink, 0.025);
      P(ctx, () => ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.45, 0, Math.PI * 2)); ctx.fillStyle = shadeHex(col, 0.2); ctx.fill();
    }
  } },
  anvil: { name: "Yunque", draw(ctx, ink, c) {
    P(ctx, () => { ctx.moveTo(-0.4, -0.12); ctx.lineTo(0.3, -0.12); ctx.lineTo(0.44, -0.04); ctx.lineTo(0.3, 0.12); ctx.lineTo(-0.4, 0.12); ctx.closePath(); });
    ctx.fillStyle = c || "#4a4a50"; ctx.fill(); outline(ctx, ink);
  } },
  cauldron: { name: "Caldero", draw(ctx, ink, c) {
    P(ctx, () => ctx.arc(0, 0, 0.36, 0, Math.PI * 2)); ctx.fillStyle = "#2b2b2f"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => ctx.arc(0, 0, 0.26, 0, Math.PI * 2)); ctx.fillStyle = c || "#5fae5a"; ctx.fill();
  } },
  cage: { name: "Jaula", draw(ctx, ink) {
    P(ctx, () => ctx.rect(-0.4, -0.4, 0.8, 0.8)); outline(ctx, ink, 0.05);
    P(ctx, () => { for (let i = -3; i <= 3; i++) { ctx.moveTo(i * 0.1, -0.4); ctx.lineTo(i * 0.1, 0.4); } }); outline(ctx, ink, 0.025);
  } },
  weaponRack: { name: "Armero", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.46, -0.1, 0.92, 0.2)); ctx.fillStyle = c || "#6b4a2b"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => { for (let i = -2; i <= 2; i++) { ctx.moveTo(i * 0.18, -0.3); ctx.lineTo(i * 0.18, 0.3); } }); outline(ctx, "#9aa0a8", 0.04);
  } },
  banner: { name: "Estandarte", draw(ctx, ink, c) {
    P(ctx, () => { ctx.moveTo(-0.3, -0.35); ctx.lineTo(0.3, -0.35); ctx.lineTo(0.3, 0.3); ctx.lineTo(0, 0.15); ctx.lineTo(-0.3, 0.3); ctx.closePath(); });
    ctx.fillStyle = c || "#7a2b2b"; ctx.fill(); outline(ctx, ink);
  } },
  chandelier: { name: "Lámpara", draw(ctx, ink, c) {
    P(ctx, () => ctx.arc(0, 0, 0.36, 0, Math.PI * 2)); outline(ctx, ink, 0.04);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; P(ctx, () => ctx.arc(Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.06, 0, Math.PI * 2)); ctx.fillStyle = c || "#ffd27a"; ctx.fill(); }
  } },
  boat: { name: "Barca", draw(ctx, ink, c) {
    P(ctx, () => { ctx.moveTo(0, -0.48); ctx.quadraticCurveTo(0.3, -0.1, 0.18, 0.46); ctx.lineTo(-0.18, 0.46); ctx.quadraticCurveTo(-0.3, -0.1, 0, -0.48); });
    ctx.fillStyle = c || "#8a5a2b"; ctx.fill(); outline(ctx, ink);
  } },
  grave: { name: "Tumba", draw(ctx, ink, c) {
    P(ctx, () => { ctx.moveTo(-0.24, 0.4); ctx.lineTo(-0.24, -0.2); ctx.arc(0, -0.2, 0.24, Math.PI, 0); ctx.lineTo(0.24, 0.4); ctx.closePath(); });
    ctx.fillStyle = c || "#b9b4aa"; ctx.fill(); outline(ctx, ink);
  } },
  fireplace: { name: "Chimenea", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.48, -0.3, 0.96, 0.6)); ctx.fillStyle = c || "#6f6a62"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => ctx.rect(-0.3, -0.12, 0.6, 0.42)); ctx.fillStyle = "#1c1612"; ctx.fill(); outline(ctx, ink, 0.03);
    for (let i = -1; i <= 1; i++) { P(ctx, () => ctx.rect(-0.46 + (i + 1) * 0.31, -0.3, 0.3, 0.1)); outline(ctx, ink, 0.02); }
    P(ctx, () => { ctx.moveTo(-0.16, 0.24); ctx.quadraticCurveTo(-0.1, 0.02, 0, -0.04); ctx.quadraticCurveTo(0.1, 0.02, 0.16, 0.24); ctx.closePath(); }); ctx.fillStyle = "#f08a2b"; ctx.fill();
  } },
  counter: { name: "Barra", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.5, -0.22, 1, 0.44)); ctx.fillStyle = c || "#6b4a2b"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => { ctx.moveTo(-0.5, -0.08); ctx.lineTo(0.5, -0.08); }); outline(ctx, ink, 0.02);
    for (const x of [-0.3, 0.05, 0.32]) { P(ctx, () => ctx.arc(x, 0.06, 0.06, 0, Math.PI * 2)); ctx.fillStyle = "#d8c08a"; ctx.fill(); outline(ctx, ink, 0.02); }
  } },
  cannon: { name: "Cañón", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.3, -0.24, 0.42, 0.48)); ctx.fillStyle = "#6b4a2b"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => { ctx.moveTo(-0.22, -0.12); ctx.lineTo(0.48, -0.08); ctx.lineTo(0.48, 0.08); ctx.lineTo(-0.22, 0.12); ctx.closePath(); }); ctx.fillStyle = c || "#2f3236"; ctx.fill(); outline(ctx, ink, 0.03);
  } },
  helm: { name: "Timón", draw(ctx, ink, c) {
    P(ctx, () => { for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 0.44, Math.sin(a) * 0.44); } }); outline(ctx, c || "#6b4a2b", 0.07);
    P(ctx, () => ctx.arc(0, 0, 0.32, 0, Math.PI * 2)); outline(ctx, c || "#6b4a2b", 0.08);
    P(ctx, () => ctx.arc(0, 0, 0.08, 0, Math.PI * 2)); ctx.fillStyle = "#c79a5e"; ctx.fill(); outline(ctx, ink, 0.02);
  } },
  mast: { name: "Mástil", draw(ctx, ink, c) {
    P(ctx, () => { ctx.moveTo(-0.5, 0); ctx.lineTo(0.5, 0); }); outline(ctx, "#5a3b22", 0.1);
    P(ctx, () => ctx.arc(0, 0, 0.2, 0, Math.PI * 2)); ctx.fillStyle = c || "#8a5a32"; ctx.fill(); outline(ctx, ink, 0.04);
    P(ctx, () => ctx.arc(0, 0, 0.1, 0, Math.PI * 2)); outline(ctx, ink, 0.02);
  } },
  palm: { name: "Palmera", draw(ctx, ink, c) {
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; P(ctx, () => { ctx.moveTo(0, 0); ctx.quadraticCurveTo(Math.cos(a + 0.4) * 0.3, Math.sin(a + 0.4) * 0.3, Math.cos(a) * 0.5, Math.sin(a) * 0.5); ctx.quadraticCurveTo(Math.cos(a - 0.3) * 0.25, Math.sin(a - 0.3) * 0.25, 0, 0); }); ctx.fillStyle = c || "#5f9a3a"; ctx.fill(); outline(ctx, ink, 0.02); }
    P(ctx, () => ctx.arc(0, 0, 0.08, 0, Math.PI * 2)); ctx.fillStyle = "#7a5a32"; ctx.fill();
  } },
  deadTree: { name: "Árbol seco", draw(ctx, ink, c, seed) {
    const R = rng(seed || 4);
    P(ctx, () => { for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + R(); ctx.moveTo(0, 0); const mx = Math.cos(a) * 0.25, my = Math.sin(a) * 0.25; ctx.lineTo(mx, my); ctx.lineTo(mx + Math.cos(a + 0.5) * 0.2, my + Math.sin(a + 0.5) * 0.2); ctx.moveTo(mx, my); ctx.lineTo(mx + Math.cos(a - 0.5) * 0.18, my + Math.sin(a - 0.5) * 0.18); } });
    outline(ctx, c || "#4a3a28", 0.06);
    P(ctx, () => ctx.arc(0, 0, 0.1, 0, Math.PI * 2)); ctx.fillStyle = c || "#4a3a28"; ctx.fill();
  } },
  reeds: { name: "Juncos", draw(ctx, ink, c, seed) {
    const R = rng(seed || 6);
    for (let i = 0; i < 12; i++) { const x = (R() - 0.5) * 0.7, y = (R() - 0.5) * 0.7, a = R() * 6; P(ctx, () => { ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 0.18, y + Math.sin(a) * 0.18); }); outline(ctx, c || "#7a8a3a", 0.04); P(ctx, () => ctx.ellipse(x + Math.cos(a) * 0.18, y + Math.sin(a) * 0.18, 0.04, 0.02, a, 0, Math.PI * 2)); ctx.fillStyle = "#5a3b22"; ctx.fill(); }
  } },
  flowers: { name: "Flores", draw(ctx, ink, c, seed) {
    const R = rng(seed || 8);
    for (let i = 0; i < 9; i++) { const x = (R() - 0.5) * 0.7, y = (R() - 0.5) * 0.7; P(ctx, () => ctx.arc(x, y, 0.06, 0, Math.PI * 2)); ctx.fillStyle = c || ["#f2e27a", "#e86a8a", "#ffffff", "#b07ae8"][i % 4]; ctx.fill(); }
  } },
  log: { name: "Tronco caído", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.46, -0.13, 0.92, 0.26)); ctx.fillStyle = c || "#6b4a2b"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => ctx.ellipse(0.46, 0, 0.05, 0.13, 0, 0, Math.PI * 2)); ctx.fillStyle = "#c79a5e"; ctx.fill(); outline(ctx, ink, 0.02);
  } },
  stalagmite: { name: "Estalagmita", draw(ctx, ink, c) {
    P(ctx, () => ctx.arc(0, 0, 0.3, 0, Math.PI * 2)); ctx.fillStyle = c || "#8a7a62"; ctx.fill(); outline(ctx, ink);
    P(ctx, () => ctx.arc(-0.04, -0.04, 0.16, 0, Math.PI * 2)); ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fill();
    P(ctx, () => ctx.arc(-0.06, -0.06, 0.05, 0, Math.PI * 2)); ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.fill();
  } },
  lantern: { name: "Farol", draw(ctx, ink, c) {
    P(ctx, () => ctx.rect(-0.14, -0.14, 0.28, 0.28)); ctx.fillStyle = "#2b2b2f"; ctx.fill(); outline(ctx, ink, 0.03);
    P(ctx, () => ctx.arc(0, 0, 0.08, 0, Math.PI * 2)); ctx.fillStyle = c || "#ffd27a"; ctx.fill();
  } },
  stool: disc("Taburete", 0.2, "#8a6a45", (ctx, ink) => ring(ctx, ink, 0.12)),
  bench: box("Banco", 0.94, 0.36, "#8a6a45", (ctx, ink) => lines(ctx, ink, [[-0.47, 0, 0.47, 0]])),
  cabinet: box("Armario", 0.86, 0.5, "#6b4a2b", (ctx, ink) => lines(ctx, ink, [[0, -0.25, 0, 0.25]], 0.03)),
  spinningWheel: disc("Rueca", 0.3, "rgba(0,0,0,0)", (ctx, ink) => lines(ctx, ink, [[-0.3, 0, 0.3, 0], [0, -0.3, 0, 0.45]], 0.04)),
  bucket: disc("Balde", 0.18, "#8a6a45", (ctx, ink) => ring(ctx, ink, 0.12)),
  basket: box("Cesta", 0.44, 0.34, "#b48850", (ctx, ink) => lines(ctx, ink, [[-0.22, -0.06, 0.22, -0.06], [-0.22, 0.06, 0.22, 0.06]])),
  pot: disc("Olla", 0.2, "#a8743a", (ctx, ink) => ring(ctx, ink, 0.05)),
  shield: disc("Escudo", 0.26, "#7a3b3b", (ctx, ink) => lines(ctx, ink, [[0, -0.26, 0, 0.26], [-0.26, 0, 0.26, 0]], 0.04)),
  books: box("Libros", 0.34, 0.26, "#7a3b3b", (ctx, ink) => lines(ctx, ink, [[-0.08, -0.13, -0.08, 0.13], [0.06, -0.13, 0.06, 0.13]])),
  sacks: { name: "Sacos", draw(ctx, ink, c) { for (const [x, y] of [[-0.18, 0.1], [0.18, 0.1], [0, -0.16]]) { P(ctx, () => ctx.arc(x, y, 0.2, 0, Math.PI * 2)); ctx.fillStyle = c || "#c2a878"; ctx.fill(); outline(ctx, ink, 0.03); } } },
  hayBale: box("Bala de heno", 0.86, 0.56, "#d6b85a", (ctx, ink) => lines(ctx, ink, [[-0.2, -0.28, -0.2, 0.28], [0.2, -0.28, 0.2, 0.28]])),
  cart: box("Carro", 0.7, 0.5, "#8a6a45", (ctx, ink) => lines(ctx, ink, [[-0.22, -0.34, 0.1, -0.34], [-0.22, 0.34, 0.1, 0.34], [0.35, -0.16, 0.5, -0.16], [0.35, 0.16, 0.5, 0.16]], 0.05)),
  bust: disc("Busto", 0.2, "#d8d3c8", (ctx, ink) => ring(ctx, ink, 0.1)),
  candelabra: disc("Candelabro", 0.08, "#c79a3a", (ctx, ink, c) => { lines(ctx, ink, [[-0.22, 0, 0.22, 0]], 0.03); for (const x of [-0.22, 0, 0.22]) { P(ctx, () => ctx.arc(x, 0, 0.05, 0, Math.PI * 2)); ctx.fillStyle = c || "#ffd27a"; ctx.fill(); } }),
  fern: leaves("Helecho", 9, 0.42, "#4f7a3a"),
  grassTuft: leaves("Mata de hierba", 14, 0.3, "#7a9440"),
  mushrooms: { name: "Setas", draw(ctx, ink, c) { for (const [x, y, r] of [[-0.12, 0.04, 0.12], [0.12, -0.06, 0.09], [0.08, 0.16, 0.07]]) { P(ctx, () => ctx.arc(x, y, r, 0, Math.PI * 2)); ctx.fillStyle = c || "#b0673a"; ctx.fill(); outline(ctx, ink, 0.025); } } },
  ropeCoil: disc("Cabo enrollado", 0.28, "#b48850", (ctx, ink) => { ring(ctx, ink, 0.2); ring(ctx, ink, 0.12); }),
  x: { name: "Marca (X)", draw(ctx, ink, c) {
    P(ctx, () => { ctx.moveTo(-0.3, -0.3); ctx.lineTo(0.3, 0.3); ctx.moveTo(0.3, -0.3); ctx.lineTo(-0.3, 0.3); }); outline(ctx, c || "#a32020", 0.1);
  } }
};
/* Los del catálogo por entorno solo tienen imagen: en un plano a tinta se
   pinta igual, sin color */
for (const g of Object.values(DECOR)) for (const [k, [name, , size]] of Object.entries(g)) PROPS[k] = { name, size };
PROPS.img = { name: "Imagen propia", size: 2 };

export const PROP_GROUPS = [
  ["Mobiliario", ["table", "roundTable", "chair", "stool", "bench", "bed", "bookshelf", "cabinet", "rug", "throne", "counter", "fireplace", "banner"]],
  ["Enseres y almacén", ["barrel", "crate", "chest", "sacks", "basket", "bucket", "pot", "books", "shield", "weaponRack", "anvil", "cauldron", "spinningWheel", "cage", "hayBale", "cart"]],
  ["Templo y cripta", ["altar", "statue", "bust", "pillar", "squarePillar", "coffin", "sarcophagus", "grave", "bones", "fountain", "well"]],
  ["Paso", ["stairsDown", "stairsUp", "spiralStairs", "ladder", "trapdoor", "pit"]],
  ["Luz y fuego", ["brazier", "campfire", "torch", "lantern", "candelabra", "chandelier"]],
  ["Naturaleza", ["tree", "palm", "deadTree", "bush", "fern", "grassTuft", "flowers", "reeds", "mushrooms", "log", "rock", "stalagmite", "rubble", "web"]],
  ["Barco y puerto", ["mast", "helm", "cannon", "boat", "ropeCoil"]],
  ["Marcas", ["x"]],
  ...Object.entries(DECOR).map(([g, list]) => [g, Object.keys(list)])
];

/* Un objeto en su sitio: su imagen si el estilo es realista y ya ha llegado;
   si no, su símbolo */
export function drawProp(ctx, it, ppc, st) {
  const def = PROPS[it.kind];
  if (!def) return;
  ctx.save();
  ctx.globalAlpha *= it.alpha;
  ctx.translate(it.x * ppc, it.y * ppc);
  ctx.rotate((it.rot || 0) * Math.PI / 180);
  if (it.flip) ctx.scale(-1, 1);
  ctx.scale(ppc * it.scale, ppc * it.scale);
  ctx.imageSmoothingQuality = "high";
  if (!def.draw) drawSprite(ctx, st.real ? it : { ...it, sat: 0 });
  else if (!(st.real && drawSprite(ctx, it))) {
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    def.draw(ctx, st.wall, it.color, hashId(it.id));
  }
  ctx.restore();
}

/* Las imágenes que pide un plano. Se resuelve con true si ha llegado alguna
   nueva y conviene repintar. */
const sceneFile = (id, end) => new URL(`../escenas/${id}${end}.webp`, import.meta.url).href;
const baseURL = b => (b.scene ? sceneFile(b.scene, "") : imgURL(b.img));
const BEDS = { sea: "sand", swamp: "mud", still: "cave" }, WALLS = { stone: ["wallstone", "capstone"], wood: ["wallwood", "capwood"], rock: ["wallrock"] };
export async function loadAssets(design) {
  const st = styleOf(design), items = design.layers.flatMap(l => l.items);
  const mats = [st.ground, st.floorMat, ...items.map(it => it.mat)];
  if (st.real) {
    mats.push(...(WALLS[st.wallMat] || []));
    if (items.some(it => it.type === "door")) mats.push("capwood", "capstone");
    if (items.some(it => it.mat === "planks" && it.type === "path")) mats.push("capwood");
    if (st.ground === "water" || items.some(it => it.type === "water" || it.mat === "river")) mats.push(BEDS[st.waterMotion] || "cave", "oleaje");
  }
  const got = await Promise.all([loadMats(mats.filter(Boolean)), loadSprites(items.filter(it => it.type === "prop" && (st.real || !PROPS[it.kind] || !PROPS[it.kind].draw)).map(it => it.kind)),
    loadPictures([...(design.base ? [baseURL(design.base), ...(design.base.scene ? [sceneFile(design.base.scene, "-m")] : [])] : []), ...items.filter(it => it.kind === "img" && it.img).map(it => imgURL(it.img))])]);
  return got.some(Boolean);
}

/* ---------- El fondo fotográfico ---------- */
let toned = { key: "", canvas: null };
function placeBase(ctx, b, img, ppc) {
  ctx.save();
  ctx.translate((b.x + (b.flipX ? b.w : 0)) * ppc, (b.y + (b.flipY ? b.h : 0)) * ppc);
  ctx.scale(b.flipX ? -1 : 1, b.flipY ? -1 : 1);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, b.w * ppc, b.h * ppc);
  ctx.restore();
}
function drawBase(ctx, design, ppc) {
  const b = design.base, img = b && picture(baseURL(b));
  if (!img) return;
  let src = img;
  if (!plainTint(b)) {
    const k = Math.min(1, b.w * ppc / img.width), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
    const key = [img.src, w, h, b.hue, b.sat, b.bri, b.con].join("|");
    if (toned.key !== key) toned = { key, canvas: recolor(img, w, h, b) };
    src = toned.canvas;
  }
  withAlpha(ctx, b.alpha, () => placeBase(ctx, b, src, ppc));
}

/* Lo que se mueve en la imagen: la máscara de la foto (rojo agua, verde
   follaje, azul lava), menos lo que se le ha puesto encima, más el follaje de
   los árboles y plantas colocados. null si no hay nada. */
const LEAFY = new Set(["tree", "palm", "bush", "fern", "flowers", "grassTuft", "reeds", "banner", ...Object.keys(DECOR["Árboles y plantas"]).slice(0, 10), "junglePalm", "bigLeaves", "tropicalPlant", "anthurium", "pachira", "crops", "kelp", "anemone", "plantPot", "plantPot2"]);
export function motionMask(design, S = 8) {
  const items = shownItems(design), props = items.filter(it => it.type === "prop"), b = design.base;
  const photo = b && b.scene ? picture(sceneFile(b.scene, "-m")) : null, green = props.filter(it => LEAFY.has(it.kind));
  if (!photo && !green.length) return null;
  S = Math.max(3, Math.min(S, Math.floor(400 / Math.max(design.cols, design.rows))));
  const make = () => { const c = document.createElement("canvas"); c.width = design.cols * S; c.height = design.rows * S; return c; };
  const c = make(), x = c.getContext("2d", { willReadFrequently: true }), s = solve(design), st = { ...styleOf(design), real: true };
  x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height);
  if (photo) placeBase(x, b, photo, S);
  x.fillStyle = x.strokeStyle = "#000"; x.lineJoin = x.lineCap = "round";
  for (const loops of [s.floorLoops, s.waterLoops, s.landLoops, ...items.filter(it => it.type === "area" && it.op !== "cut").map(it => itemLoops(it, design.cols, design.rows))]) x.fill(loopsPath(loops, S), "evenodd");
  for (const it of items) if (it.type === "path" && it.points.length > 1) { x.lineWidth = it.width * S; x.stroke(linePath(lineOf(it), S)); }
  const stamp = make(), y = stamp.getContext("2d");
  /* Agrupar rachas consecutivas del mismo tipo (follaje o quieto) evita limpiar
     y componer el lienzo entero una vez por cada objeto */
  let wroteGreen = !!photo;
  for (let i = 0; i < props.length; ) {
    const leafy = LEAFY.has(props[i].kind);
    let end = i + 1;
    while (end < props.length && LEAFY.has(props[end].kind) === leafy) end++;
    if (leafy || wroteGreen) {
      y.globalCompositeOperation = "source-over"; y.clearRect(0, 0, stamp.width, stamp.height);
      for (let k = i; k < end; k++) drawProp(y, { ...props[k], alpha: 1, color: "", tone: 0, ...PLAIN }, S, st);
      y.globalCompositeOperation = "source-in"; y.fillStyle = leafy ? "#0c0" : "#000"; y.fillRect(0, 0, stamp.width, stamp.height);
      x.drawImage(stamp, 0, 0);
      if (leafy) wroteGreen = true;
    }
    i = end;
  }
  return movingBox(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height) ? c : null;
}
/* Lo que puede cambiar la máscara de movimiento: todo menos lo puramente
   visual (colores, tintes, opacidad o material). */
const VISUAL = new Set(["color", "tone", "hue", "sat", "bri", "con", "alpha", "opacity", "label", "note", "stroke", "fill", "mat", "style", "dashed", "anim", "name", "text", "bold", "shadow", "font", "align", "dim"]);
const motionItem = it => {
  const o = {};
  for (const k of Object.keys(it).sort()) if (!VISUAL.has(k)) o[k] = it[k];
  return o;
};
export function motionSignature(design) {
  return JSON.stringify([
    design.cols, design.rows,
    design.base && [design.base.scene, design.base.img, design.base.x, design.base.y, design.base.w, design.base.h, design.base.flipX, design.base.flipY],
    styleOf(design).ground,
    shownItems(design).map(motionItem)
  ]);
}
/* La máscara para guardarla con el mapa. Safari no sabe escribir WebP y el PNG
   puede pasarse del tope: entonces, a la mitad de detalle. */
export function motionData(design) {
  for (const S of [8, 4, 3]) {
    const c = motionMask(design, S), m = c && c.toDataURL("image/webp", 0.6);
    if (!m || m.length <= MAX_MASK) return m;
  }
  return null;
}
const PLAIN = { hue: 0, sat: 1, bri: 1, con: 1 };

/* ---------- El plano entero ---------- */
const FONTS = { serif: "Georgia, 'Palatino Linotype', serif", sans: "system-ui, sans-serif", mono: "'Courier New', monospace", hand: "'Segoe Print', 'Comic Sans MS', cursive" };

function loopsPath(loops, ppc) {
  const p = new Path2D();
  for (const l of loops) {
    l.forEach(([x, y], i) => (i ? p.lineTo(x * ppc, y * ppc) : p.moveTo(x * ppc, y * ppc)));
    p.closePath();
  }
  return p;
}
function linePath(points, ppc) {
  const p = new Path2D();
  points.forEach(([x, y], i) => (i ? p.lineTo(x * ppc, y * ppc) : p.moveTo(x * ppc, y * ppc)));
  return p;
}

/* El rayado de roca: trazos cortos en grupos de tres, cada grupo girado al
   azar, como lo haría una plumilla. Se pinta una vez por estilo y tamaño. */
const hatchCache = new Map();
function hatchCanvas(W, H, ppc, color, seed = 11) {
  const key = [W, H, ppc, color, seed].join("|");
  if (hatchCache.has(key)) return hatchCache.get(key);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const x = c.getContext("2d");
  const R = rng(seed), step = ppc * 0.42;
  x.strokeStyle = color; x.lineWidth = Math.max(1, ppc * 0.025); x.lineCap = "round";
  for (let gy = -step; gy < H + step; gy += step) {
    for (let gx = -step; gx < W + step; gx += step) {
      const a = R() * Math.PI, cx = gx + R() * step * 0.5, cy = gy + R() * step * 0.5, len = step * (0.7 + R() * 0.4);
      const nx = Math.cos(a + Math.PI / 2) * step * 0.22, ny = Math.sin(a + Math.PI / 2) * step * 0.22;
      x.beginPath();
      for (let k = -1; k <= 1; k++) {
        x.moveTo(cx + k * nx - Math.cos(a) * len / 2, cy + k * ny - Math.sin(a) * len / 2);
        x.lineTo(cx + k * nx + Math.cos(a) * len / 2, cy + k * ny + Math.sin(a) * len / 2);
      }
      x.stroke();
    }
  }
  if (hatchCache.size > 6) hatchCache.delete(hatchCache.keys().next().value);
  hatchCache.set(key, c);
  return c;
}

/* Puntitos y vetas del suelo, para que no parezca plano */
function texture(ctx, W, H, ppc, amount, seed = 3) {
  if (!amount) return;
  const R = rng(seed);
  const n = Math.round((W * H) / (ppc * ppc) * 10 * amount);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = R() < 0.5 ? `rgba(0,0,0,${0.04 + R() * 0.08})` : `rgba(255,255,255,${0.03 + R() * 0.05})`;
    const r = ppc * (0.02 + R() * 0.05);
    ctx.fillRect(R() * W, R() * H, r, r);
  }
}

/* opts: ppc (píxeles por casilla), grid (forzar o quitar), hideLayer (id),
   live (los efectos animados los pinta otro encima: aquí no van la niebla
   ni el humo, que en una imagen quieta se dibujan parados) */
export function renderDesign(ctx, design, opts = {}) {
  const ppc = opts.ppc || 70, st = styleOf(design);
  const items = [];
  for (const layer of design.layers) {
    if (!layer.visible || layer.id === opts.hideLayer) continue;
    for (const it of layer.items) if (!it.hidden && !it.ghost) items.push([layer, it]);
  }
  ctx.save();
  (st.real ? renderReal : renderInk)(ctx, design, st, items, ppc, opts);
  /* Niebla y humo, quietos (en el editor y en Mesa se mueven) */
  if (!opts.live && items.some(([, it]) => it.type === "fx")) {
    const clouds = fxOf({ ...design, layers: design.layers.filter(l => l.id !== opts.hideLayer) }).filter(f => f.k === "fog" || f.k === "mist" || f.k === "smoke");
    ctx.save(); ctx.scale(ppc, ppc); drawFx(ctx, clouds, 11.3, ppc); ctx.restore();
  }
  for (const [layer, it] of items) if (it.type === "text") withAlpha(ctx, layer.opacity, () => drawText(ctx, it, ppc, st));
  ctx.restore();
}

const lineOf = it => (it.smooth ? smoothPath(it.points, false, 6) : it.points);

/* La caja que cubre toda el agua de una vez, para no pintar y desenfocar el
   plano entero cuando el agua es un estanque o un río pequeño */
function waterBounds(loops, rivers) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y, pad = 0) => { x0 = Math.min(x0, x - pad); y0 = Math.min(y0, y - pad); x1 = Math.max(x1, x + pad); y1 = Math.max(y1, y + pad); };
  for (const l of loops) for (const [x, y] of l) add(x, y);
  for (const it of rivers) { const h = it.width / 2; for (const [x, y] of lineOf(it)) add(x, y, h); }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
function pathBounds(it) {
  const h = it.width / 2;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of lineOf(it)) { x0 = Math.min(x0, x - h); y0 = Math.min(y0, y - h); x1 = Math.max(x1, x + h); y1 = Math.max(y1, y + h); }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 };
}

function renderReal(ctx, design, st, items, ppc, { grid, live }) {
  const W = design.cols * ppc, H = design.rows * ppc, s = solve(design);
  const floorP = loopsPath(s.floorLoops, ppc), all = items.map(([, it]) => it);
  const paths = all.filter(it => it.type === "path" && it.points.length > 1);
  const fillLoops = (x, loops) => { x.fill(loopsPath(loops, 1), "evenodd"); };
  const strokeLine = it => x => { x.lineWidth = it.width; x.stroke(linePath(lineOf(it), 1)); };

  /* El terreno de fondo */
  ctx.fillStyle = st.ground === "water" ? st.water : hasMat(st.ground) ? planPattern(ctx, st.ground, ppc, W, H) : st.bg;
  ctx.fillRect(0, 0, W, H);
  if (st.ground === "water" && !design.base) {
    /* El mar llena todo menos la tierra firme. Llega más allá del borde del
       plano, para que allí no parezca haber orilla. */
    real.water(ctx, design, ppc, st, x => {
      x.fillRect(-5, -5, design.cols + 10, design.rows + 10);
      x.globalCompositeOperation = "destination-out"; fillLoops(x, s.landLoops);
    });
  }
  if (design.base) drawBase(ctx, design, ppc);
  for (const [layer, it] of items) {
    if (it.type !== "area" || it.op === "cut") continue;
    withAlpha(ctx, layer.opacity, () => real.blend(ctx, design, ppc, it.mat, x => fillLoops(x, itemLoops(it, design.cols, design.rows)),
      { box: boundsOf(it), soft: it.mat === "lava" ? 0.12 : 0.34, ragged: it.mat === "lava" ? 0.25 : 0.55 }));
  }
  if (st.depths && !design.base) real.depthsShade(ctx, design, ppc, s.floorLoops);
  else if (st.shadow) real.buildingShadow(ctx, design, ppc, s.floorLoops, st);

  /* El suelo, y las salas con el suyo (una cocina de baldosas en una casa) */
  ctx.fillStyle = hasMat(st.floorMat) ? planPattern(ctx, st.floorMat, ppc, W, H) : st.floor;
  ctx.fill(floorP, "evenodd");
  ctx.save();
  ctx.clip(floorP, "evenodd");
  for (const [layer, it] of items) {
    if (it.type !== "floor" || it.op === "cut" || !hasMat(it.mat) || it.mat === st.floorMat) continue;
    withAlpha(ctx, layer.opacity, () => { ctx.fillStyle = planPattern(ctx, it.mat, ppc, W, H); ctx.fill(loopsPath(itemLoops(it, design.cols, design.rows), ppc), "evenodd"); });
  }
  ctx.restore();

  /* Toda el agua de una vez, luego los caminos y por fin los puentes */
  const rivers = paths.filter(it => it.mat === "river");
  if (s.waterLoops.length || rivers.length) {
    real.water(ctx, design, ppc, st, x => {
      if (s.waterLoops.length) fillLoops(x, s.waterLoops);
      for (const it of rivers) strokeLine(it)(x);
    }, { reach: rivers.length && !s.waterLoops.length ? 0.6 : 0.9, box: waterBounds(s.waterLoops, rivers) });
  }
  for (const [layer, it] of items) {
    if (it.type !== "path" || it.points.length < 2 || it.mat === "river") continue;
    withAlpha(ctx, layer.opacity, () => {
      if (it.mat === "planks") real.plankWalk(ctx, lineOf(it), it.width, ppc, hashId(it.id));
      else if (hasMat(it.mat)) real.blend(ctx, design, ppc, it.mat, strokeLine(it), { box: pathBounds(it), soft: it.mat === "cobble" ? 0.12 : 0.24, ragged: it.mat === "lava" ? 0.3 : 0.6 });
      else drawPath(ctx, it, ppc);
    });
  }
  const walls = real.wallLines(all);
  if (st.shadow && (s.floorLoops.length || walls.length)) {
    ctx.save();
    if (s.floorLoops.length) ctx.clip(floorP, "evenodd");
    real.wallShade(ctx, design, ppc, s.floorLoops, walls, st);
    ctx.restore();
  }
  if (grid !== false && st.grid !== "none") {
    ctx.save();
    if (st.grid === "floor") ctx.clip(floorP, "evenodd");
    drawGrid(ctx, design, ppc, st);
    ctx.restore();
  }

  const props = all.filter(it => it.type === "prop");
  if (st.shadow) real.propShadows(ctx, design, ppc, props, it => s.floorLoops.length > 0 && floorAt(design, it.x, it.y));
  real.drawWalls(ctx, ppc, s.floorLoops, walls, st, floorP);
  for (const [layer, it] of items) {
    withAlpha(ctx, layer.opacity, () => {
      if (it.type === "wall" && it.kind === "window") for (let k = 1; k < it.points.length; k++) realDoorOf(ctx, it.points[k - 1], it.points[k], "window", ppc, st);
      else if (it.type === "door") real.realDoor(ctx, it, ppc, st);
      else if (it.type === "prop") drawProp(ctx, it, ppc, st);
    });
  }
  /* En vivo la luz la pone el ambiente (atmos.js); aquí queda un rastro */
  for (const [layer, it] of items) if (it.type === "light") withAlpha(ctx, layer.opacity, () => real.realLight(ctx, design, it, ppc, live ? 0.35 : 0.8));
}
const realDoorOf = (ctx, a, b, kind, ppc, st) => real.realDoor(ctx, { kind, x1: a[0], y1: a[1], x2: b[0], y2: b[1] }, ppc, st);

/* A tinta: fondo, el rayado de roca alrededor de las paredes, la sombra, el
   suelo con su textura, la cuadrícula, el agua, las paredes y los objetos */
function renderInk(ctx, design, st, items, ppc, opts) {
  const W = design.cols * ppc, H = design.rows * ppc, s = solve(design);
  const floorP = loopsPath(s.floorLoops, ppc);
  const floorFill = hasMat(st.floorMat) ? planPattern(ctx, st.floorMat, ppc, W, H) : st.floor;
  ctx.fillStyle = hasMat(st.ground) ? planPattern(ctx, st.ground, ppc, W, H) : st.bg; ctx.fillRect(0, 0, W, H);
  if (st.ground === "water") drawWater(ctx, [[[0, 0], [design.cols, 0], [design.cols, design.rows], [0, design.rows]]], ppc, st, false);
  if (design.base) drawBase(ctx, design, ppc);

  for (const [layer, it] of items) {
    if (it.type !== "area" || it.op === "cut") continue;
    withAlpha(ctx, layer.opacity, () => real.blend(ctx, design, ppc, it.mat, x => x.fill(loopsPath(itemLoops(it, design.cols, design.rows), 1), "evenodd"), { box: boundsOf(it), ragged: 0.2 }));
  }

  if (st.hatch && s.floorLoops.length) {
    const band = document.createElement("canvas");
    band.width = W; band.height = H;
    const b = band.getContext("2d");
    b.drawImage(hatchCanvas(W, H, ppc, st.hatchColor), 0, 0);
    b.globalCompositeOperation = "destination-in";
    b.lineJoin = "round";
    b.lineWidth = st.hatchWidth * 2 * ppc;
    b.strokeStyle = "#000";
    b.stroke(floorP);
    ctx.drawImage(band, 0, 0);
  }

  /* Sombra y suelo */
  if (st.shadow && s.floorLoops.length) drawSoft(ctx, soft(W, H, ppc * 0.35, x => { x.fillStyle = "#000"; x.fill(floorP, "evenodd"); }), W, H, ppc * 0.06, ppc * 0.1, 0.45);
  ctx.fillStyle = floorFill; ctx.fill(floorP, "evenodd");
  ctx.save();
  ctx.clip(floorP, "evenodd");
  for (const [layer, it] of items) {
    if (it.type !== "floor" || it.op === "cut" || !hasMat(it.mat)) continue;
    withAlpha(ctx, layer.opacity, () => { ctx.fillStyle = planPattern(ctx, it.mat, ppc, W, H); ctx.fill(loopsPath(itemLoops(it, design.cols, design.rows), ppc), "evenodd"); });
  }
  if (!hasMat(st.floorMat)) texture(ctx, W, H, ppc, st.texture);
  if (s.waterLoops.length) drawWater(ctx, s.waterLoops, ppc, st);
  const gridMode = opts.grid === false ? "none" : st.grid;
  if (gridMode === "floor") drawGrid(ctx, design, ppc, st);
  ctx.restore();
  /* El agua fuera del suelo (un lago al aire libre) también se ve */
  if (s.waterLoops.length) {
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, H);
    for (const l of s.floorLoops) { l.forEach(([x, y], i) => (i ? ctx.lineTo(x * ppc, y * ppc) : ctx.moveTo(x * ppc, y * ppc))); ctx.closePath(); }
    ctx.clip("evenodd");
    drawWater(ctx, s.waterLoops, ppc, st);
    ctx.restore();
  }

  /* Caminos y ríos (por debajo de las paredes) */
  for (const [layer, it] of items) if (it.type === "path") withAlpha(ctx, layer.opacity, () => drawPath(ctx, it, ppc, st));
  if (gridMode === "all") drawGrid(ctx, design, ppc, st);

  /* Paredes: el borde del suelo y los muros sueltos */
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  const wallLine = p => { ctx.strokeStyle = st.wall; ctx.lineWidth = Math.max(1.5, st.wallWidth * ppc); ctx.stroke(p); };
  wallLine(floorP);
  for (const [layer, it] of items) {
    if (it.type !== "wall" || it.points.length < 2) continue;
    withAlpha(ctx, layer.opacity, () => {
      const p = linePath(lineOf(it), ppc);
      wallLine(p);
      if (it.kind === "window") { ctx.strokeStyle = "#cfe6f2"; ctx.lineWidth = Math.max(1, st.wallWidth * ppc * 0.45); ctx.stroke(p); }
    });
  }
  const stDoor = { ...st, floorFill };
  for (const [layer, it] of items) {
    withAlpha(ctx, layer.opacity, () => {
      if (it.type === "door") inkDoor(ctx, it, ppc, stDoor);
      else if (it.type === "prop") drawProp(ctx, it, ppc, st);
    });
  }
  /* La luz de dentro de una sala no se sale por las paredes */
  for (const [layer, it] of items) if (it.type === "light") withAlpha(ctx, layer.opacity, () => {
    const inside = s.floorLoops.length && floorAt(design, it.x, it.y);
    if (inside) { ctx.save(); ctx.clip(floorP, "evenodd"); }
    drawLight(ctx, it, ppc);
    if (inside) ctx.restore();
  });
}

/* Algo pintado a poca resolución y estirado: sale desenfocado, y cuesta
   mucho menos que una sombra del lienzo. blur: cuántos píxeles de difuminado. */
function soft(W, H, blur, draw) {
  const q = Math.min(1, 1 / Math.max(1, blur / 1.5));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(W * q)); c.height = Math.max(1, Math.ceil(H * q));
  const x = c.getContext("2d");
  x.scale(c.width / W, c.height / H);
  draw(x);
  return c;
}
function drawSoft(ctx, c, W, H, dx = 0, dy = 0, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(c, dx, dy, W, H);
  ctx.restore();
}

function withAlpha(ctx, a, f) {
  if (a >= 1) return f();
  ctx.save(); ctx.globalAlpha *= a; f(); ctx.restore();
}

function drawGrid(ctx, design, ppc, st) {
  ctx.save();
  ctx.globalAlpha = st.gridAlpha;
  ctx.strokeStyle = st.gridColor; ctx.lineWidth = Math.max(1, ppc * 0.018);
  ctx.beginPath();
  for (let x = 0; x <= design.cols; x++) { ctx.moveTo(x * ppc, 0); ctx.lineTo(x * ppc, design.rows * ppc); }
  for (let y = 0; y <= design.rows; y++) { ctx.moveTo(0, y * ppc); ctx.lineTo(design.cols * ppc, y * ppc); }
  ctx.stroke();
  ctx.restore();
}

function drawWater(ctx, loops, ppc, st, edge = true) {
  const p = loopsPath(loops, ppc);
  ctx.save();
  /* Agua honda en medio y más clara (y verdosa) en la orilla */
  ctx.fillStyle = shadeHex(st.water, -0.35); ctx.fill(p, "evenodd");
  ctx.clip(p, "evenodd");
  if (edge && typeof document !== "undefined") {
    const W = ctx.canvas.width, H = ctx.canvas.height, m = ctx.getTransform ? ctx.getTransform() : null;
    if (m && m.a === 1 && m.d === 1 && !m.e && !m.f && W * H < 2.5e7) {
      drawSoft(ctx, soft(W, H, ppc * 0.9, x => { x.strokeStyle = shadeHex(st.water, 0.25); x.lineWidth = ppc * 1.6; x.lineJoin = "round"; x.stroke(p); }), W, H);
    } else { ctx.strokeStyle = shadeHex(st.water, 0.1); ctx.lineWidth = ppc * 0.5; ctx.stroke(p); }
  }
  /* Ondas suaves */
  ctx.strokeStyle = "rgba(255,255,255,.12)"; ctx.lineWidth = Math.max(1, ppc * 0.02);
  const R = rng(17);
  const xs = loops.flat().map(q => q[0] * ppc), ys = loops.flat().map(q => q[1] * ppc);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), bw = Math.max(...xs) - x0, bh = Math.max(...ys) - y0;
  const n = Math.min(3000, Math.round(bw * bh / (ppc * ppc) * 1.6));
  for (let i = 0; i < n; i++) {
    const x = x0 + R() * bw, y = y0 + R() * bh, w = ppc * (0.25 + R() * 0.3);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + w / 2, y - ppc * 0.06, x + w, y); ctx.stroke();
  }
  ctx.restore();
  if (!edge) return;
  ctx.save();
  ctx.strokeStyle = "rgba(0,0,0,.25)"; ctx.lineWidth = Math.max(1, ppc * 0.03); ctx.stroke(p);
  ctx.restore();
}

function drawPath(ctx, it, ppc, st = {}) {
  if (it.points.length < 2) return;
  const line = it.smooth ? smoothPath(it.points, false, 6) : it.points;
  const p = linePath(line, ppc);
  ctx.save();
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  if (it.mat === "river") {
    /* Orillas, agua y una franja más clara por el centro */
    ctx.strokeStyle = "rgba(70,55,30,.45)"; ctx.lineWidth = (it.width + 0.35) * ppc; ctx.stroke(p);
    ctx.strokeStyle = st.water || "#4a7f95"; ctx.lineWidth = it.width * ppc; ctx.stroke(p);
    ctx.strokeStyle = "rgba(0,0,0,.12)"; ctx.lineWidth = it.width * ppc * 0.5; ctx.stroke(p);
  } else if (it.mat === "planks") {
    real.plankWalk(ctx, line, it.width, ppc, hashId(it.id));
  } else if (hasMat(it.mat)) {
    ctx.strokeStyle = "rgba(0,0,0,.18)"; ctx.lineWidth = (it.width + 0.18) * ppc; ctx.stroke(p);
    ctx.strokeStyle = matPattern(ctx, it.mat, ppc); ctx.lineWidth = it.width * ppc; ctx.stroke(p);
  } else {
    ctx.strokeStyle = it.color; ctx.lineWidth = it.width * ppc;
    if (it.dashed) ctx.setLineDash([ppc * 0.3, ppc * 0.25]);
    ctx.stroke(p);
  }
  ctx.restore();
}

export const drawDoor = (ctx, it, ppc, st) => (st.real ? real.realDoor : inkDoor)(ctx, it, ppc, st);
function inkDoor(ctx, it, ppc, st) {
  const x1 = it.x1 * ppc, y1 = it.y1 * ppc, x2 = it.x2 * ppc, y2 = it.y2 * ppc;
  const len = Math.hypot(x2 - x1, y2 - y1), a = Math.atan2(y2 - y1, x2 - x1);
  const ww = Math.max(2, st.wallWidth * ppc);
  ctx.save();
  ctx.translate((x1 + x2) / 2, (y1 + y2) / 2);
  ctx.rotate(a);
  /* El hueco en la pared */
  ctx.fillStyle = st.floorFill || st.floor;
  ctx.fillRect(-len / 2 + ww * 0.3, -ww, len - ww * 0.6, ww * 2);
  ctx.strokeStyle = st.wall; ctx.fillStyle = st.floor; ctx.lineWidth = Math.max(1, ppc * 0.035);
  const d = len * 0.82, t = Math.max(ww * 1.4, ppc * 0.16);
  switch (it.kind) {
    case "door": case "double":
      ctx.fillStyle = "#c79a5e"; ctx.fillRect(-d / 2, -t / 2, d, t); ctx.strokeRect(-d / 2, -t / 2, d, t);
      if (it.kind === "double") { ctx.beginPath(); ctx.moveTo(0, -t / 2); ctx.lineTo(0, t / 2); ctx.stroke(); }
      break;
    case "open":
      ctx.fillStyle = "#c79a5e";
      ctx.save(); ctx.translate(-d / 2, 0); ctx.rotate(-Math.PI / 2.3); ctx.fillRect(0, -t / 2, d, t); ctx.strokeRect(0, -t / 2, d, t); ctx.restore();
      ctx.setLineDash([ppc * 0.05, ppc * 0.05]); ctx.beginPath(); ctx.arc(-d / 2, 0, d, -Math.PI / 2.3, 0); ctx.stroke();
      break;
    case "secret":
      ctx.strokeStyle = st.wall; ctx.lineWidth = ww; ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.lineTo(len / 2, 0); ctx.stroke();
      ctx.fillStyle = st.wall; ctx.font = `bold ${ppc * 0.42}px Georgia, serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("S", 0, -ppc * 0.32);
      break;
    case "portcullis":
      ctx.lineWidth = Math.max(1, ppc * 0.03);
      ctx.beginPath(); ctx.moveTo(-d / 2, 0); ctx.lineTo(d / 2, 0); for (let i = 0; i <= 5; i++) { const x = -d / 2 + i * d / 5; ctx.moveTo(x, -t / 2); ctx.lineTo(x, t / 2); } ctx.stroke();
      break;
    case "arch":
      ctx.fillStyle = st.wall;
      ctx.fillRect(-len / 2, -ww * 0.9, ww * 0.9, ww * 1.8); ctx.fillRect(len / 2 - ww * 0.9, -ww * 0.9, ww * 0.9, ww * 1.8);
      break;
    case "window":
      ctx.strokeStyle = st.wall; ctx.lineWidth = ww; ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.lineTo(len / 2, 0); ctx.stroke();
      ctx.strokeStyle = "#cfe6f2"; ctx.lineWidth = ww * 0.45; ctx.beginPath(); ctx.moveTo(-d / 2, 0); ctx.lineTo(d / 2, 0); ctx.stroke();
      break;
  }
  ctx.restore();
}

function drawLight(ctx, it, ppc) {
  const x = it.x * ppc, y = it.y * ppc, r = it.radius * ppc;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, hexA(it.color, 0.3)); g.addColorStop(0.55, hexA(it.color, 0.1)); g.addColorStop(1, hexA(it.color, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
const hexA = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

function drawText(ctx, it, ppc, st) {
  if (!it.text) return;
  ctx.save();
  ctx.translate(it.x * ppc, it.y * ppc);
  ctx.rotate((it.rot || 0) * Math.PI / 180);
  ctx.font = `${it.bold ? "bold " : ""}${Math.round(it.size * ppc)}px ${FONTS[it.font] || FONTS.serif}`;
  ctx.textAlign = it.align; ctx.textBaseline = "alphabetic";
  if (it.shadow) { ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = ppc * 0.12; ctx.shadowOffsetY = ppc * 0.03; }
  ctx.fillStyle = it.color || st.text;
  ctx.fillText(it.text, 0, 0);
  ctx.restore();
}

/* La silueta de una pieza de suelo mientras se dibuja o se elige */
export function itemOutline(it, ppc) {
  const p = new Path2D();
  if (it.type === "fx") {
    if (it.shape === "rect") p.rect(it.x * ppc, it.y * ppc, it.w * ppc, it.h * ppc);
    else p.ellipse((it.x + it.w / 2) * ppc, (it.y + it.h / 2) * ppc, it.w / 2 * ppc, it.h / 2 * ppc, 0, 0, Math.PI * 2);
    return p;
  }
  if (it.type === "floor" || it.type === "water" || it.type === "area") {
    if (it.shape === "rect") { if (p.roundRect) p.roundRect(it.x * ppc, it.y * ppc, it.w * ppc, it.h * ppc, Math.min(it.r, it.w / 2, it.h / 2) * ppc); else p.rect(it.x * ppc, it.y * ppc, it.w * ppc, it.h * ppc); }
    else if (it.shape === "ellipse") p.ellipse((it.x + it.w / 2) * ppc, (it.y + it.h / 2) * ppc, it.w / 2 * ppc, it.h / 2 * ppc, 0, 0, Math.PI * 2);
    else if (it.shape === "poly") { polyOf(it).forEach(([x, y], i) => (i ? p.lineTo(x * ppc, y * ppc) : p.moveTo(x * ppc, y * ppc))); p.closePath(); }
    else if (it.shape === "cave") { for (const [x, y] of it.points) { p.moveTo((x + it.radius) * ppc, y * ppc); p.arc(x * ppc, y * ppc, it.radius * ppc, 0, Math.PI * 2); } }
    else if (it.shape === "cells") for (const k of it.cells) { const [x, y] = k.split(",").map(Number); p.rect(x * ppc, y * ppc, ppc, ppc); }
  }
  return p;
}
