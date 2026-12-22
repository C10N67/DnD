/* Objetos mágicos del SRD 5.2.1 para el libro «Objetos y dotes».

   Lee el paquete @opencharacter/5e-srd-5.2 (el SRD 5.2.1 de Wizards of the
   Coast por campos, CC BY 4.0): de cada objeto, su categoría, rareza y si
   requiere sintonización (content/magic-items/*.yaml) y su texto en inglés
   (dist/i18n/en.json). Lo junta con el nombre y el resumen en castellano de
   tools/objetos-es.json y escribe public/js/libros/objetos-datos.js.

   Uso: node tools/objetos-srd.mjs ruta/al/paquete
   (npm pack @opencharacter/5e-srd-5.2 y descomprimirlo) */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = process.argv[2];
if (!PKG) { console.error("Uso: node tools/objetos-srd.mjs ruta/al/paquete"); process.exit(1); }
const EN = JSON.parse(fs.readFileSync(path.join(PKG, "dist", "i18n", "en.json"), "utf8"));
const ES = JSON.parse(fs.readFileSync(path.join(HERE, "objetos-es.json"), "utf8"));
const DIR = path.join(PKG, "content", "magic-items");

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/* El texto del SRD viene en markdown sencillo: párrafos, ***negrita.***,
   *cursiva* y tablas con barras */
function inline(s) {
  return esc(s).replace(/\*\*\*(.+?)\*\*\*/g, "<b>$1</b>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>");
}
function md(text) {
  const out = [];
  for (const block of String(text || "").split(/\n{2,}/)) {
    const lines = block.split("\n").filter(l => l.trim());
    if (!lines.length) continue;
    if (lines.every(l => l.trim().startsWith("|"))) {
      const rows = lines.filter(l => !/^\|\s*:?-{2,}/.test(l.trim())).map(l => l.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim()));
      out.push(`<table class="tome-table"><thead><tr>${rows[0].map(c => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>` +
        rows.slice(1).map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join("")}</tr>`).join("") + "</tbody></table>");
    } else out.push(`<p>${lines.map(inline).join("<br>")}</p>`);
  }
  return out.join("");
}

/* Qué es cada objeto: la categoría del paquete o, en las plantillas (+1,
   de resistencia…), el tipo de objeto al que se aplican */
function kindOf(id, y) {
  if (/^staff-/.test(id)) return "baston";
  const cat = (y.match(/^\s*category: ([\w-]+)/m) || [])[1];
  if (cat === "wondrous-item") return "maravilloso";
  if (cat === "potion") return "pocion";
  if (cat === "ring") return "anillo";
  if (cat === "rod") return "vara";
  if (cat === "scroll") return "pergamino";
  if (cat === "wand") return "varita";
  const applies = (y.match(/appliesTo:[\s\S]*?type: (\w+)/) || [])[1] || "";
  if (/shield/.test(id)) return "escudo";
  if (cat === "armor" || applies === "armor") return "armadura";
  if (applies === "gear" || /ammunition/.test(id)) return "municion";
  return "arma";
}

const items = [];
for (const f of fs.readdirSync(DIR).sort()) {
  const id = f.replace(/\.yaml$/, "");
  const es = ES[id];
  if (!es) continue;   // stored-spell: una pieza interna, sin texto
  const y = fs.readFileSync(path.join(DIR, f), "utf8");
  /* Las plantillas dicen «{base}»: el objeto al que se aplican */
  const base = /sword/.test(id) ? "Sword" : /-axe$/.test(id) ? "Axe" : /-bow$/.test(id) ? "Bow" : /shield/.test(id) ? "Shield"
    : /armor|plate|chain|mail|leather/.test(id) ? "Armor" : /ammunition/.test(id) ? "Ammunition" : "Weapon";
  /* Las armas con nombre propio no llevan el tipo detrás («Flame Tongue») */
  const raw = String(EN[`magic-items.${id}.name`] || id);
  const enName = /^(Defender|Dragon Slayer|Flame Tongue|Frost Brand|Giant Slayer|Holy Avenger|Luck Blade|Nine Lives Stealer) \{base\}$/.test(raw)
    ? raw.replace(" {base}", "") : raw.replace("{base}", base);
  items.push({
    id, name: es[0], en: enName, kind: kindOf(id, y),
    rarity: (y.match(/rarity: ([\w-]+)/) || [])[1] || "",
    attune: /requiresAttunement: true/.test(y),
    es: es[1],
    html: md(EN[`magic-items.${id}.description`] || "")
  });
}

const header = `/* Objetos mágicos del SRD 5.2.1 (Wizards of the Coast LLC, CC BY 4.0,
   https://creativecommons.org/licenses/by/4.0/legalcode). Lo escribe
   tools/objetos-srd.mjs: no se toca a mano. «es» es un resumen en castellano
   escrito para Mesa; «html», el texto completo del SRD en inglés. */
export const OBJETOS = [
`;
/* Y el texto original de las dotes, para el libro en inglés */
const feats = {};
for (const f of fs.readdirSync(path.join(PKG, "content", "feats")).sort()) {
  const id = f.replace(/\.yaml$/, "");
  feats[EN[`feats.${id}.name`]] = md(EN[`feats.${id}.description`] || "");
}
fs.writeFileSync(path.join(HERE, "..", "public", "js", "libros", "objetos-datos.js"),
  header + items.map(i => JSON.stringify(i)).join(",\n") + "\n];\n\nexport const DOTES_EN = " + JSON.stringify(feats, null, 0) + ";\n");
console.log(items.length, "objetos");
