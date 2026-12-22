/* Objetos y dotes: los 322 objetos mágicos y las 17 dotes del SRD 5.2.1
   (Wizards of the Coast LLC, CC BY 4.0).

   Las dotes van traducidas enteras (creador-datos.js, que también las usa el
   creador de personajes). Los objetos llevan un resumen en castellano escrito
   para Mesa y, debajo, el texto completo del SRD en inglés. En inglés, el
   libro sale entero en inglés. */

import { OBJETOS, DOTES_EN } from "./objetos-datos.js";
import { SRD_FEATS } from "../creador-datos.js";
import { esc } from "../util.js";
import { currentLang } from "../i18n.js";

/* [tipo, título, título en inglés, uno en castellano, uno en inglés, entrada] */
const KINDS = [
  ["armadura", "Armaduras", "Armor", "Armadura", "Armor", "Armaduras con poderes, de la +1 a la de invulnerabilidad."],
  ["escudo", "Escudos", "Shields", "Escudo", "Shield", "Escudos que protegen más o de otra manera."],
  ["arma", "Armas", "Weapons", "Arma", "Weapon", "Espadas, mazas, arcos y demás armas mágicas."],
  ["municion", "Munición", "Ammunition", "Munición", "Ammunition", "Flechas, virotes y balas que pierden la magia al impactar."],
  ["pocion", "Pociones", "Potions", "Poción", "Potion", "Se beben con una acción adicional (o se dan a otro con una acción) y su efecto es inmediato."],
  ["pergamino", "Pergaminos", "Scrolls", "Pergamino", "Scroll", "Un conjuro escrito que se lanza leyéndolo, y el pergamino se deshace."],
  ["anillo", "Anillos", "Rings", "Anillo", "Ring", "Se llevan en el dedo; muchos piden sintonización."],
  ["vara", "Varas", "Rods", "Vara", "Rod", "Cetros de metal o madera con poderes variados."],
  ["baston", "Bastones", "Staffs", "Bastón", "Staff", "Casi todos tienen cargas para lanzar conjuros, y muchos sirven también como bastón de combate."],
  ["varita", "Varitas", "Wands", "Varita", "Wand", "Cargas para lanzar conjuros; recuperan algunas cada amanecer."],
  ["maravilloso", "Objetos maravillosos", "Wondrous items", "Objeto maravilloso", "Wondrous item", "Todo lo demás: botas, capas, amuletos, bolsas, figurillas…"]
];
const RARITY = {
  common: ["común", "common"], uncommon: ["poco común", "uncommon"], rare: ["raro", "rare"],
  "very-rare": ["muy raro", "very rare"], legendary: ["legendario", "legendary"], artifact: ["artefacto", "artifact"]
};
const RARITY_ORDER = ["common", "uncommon", "rare", "very-rare", "legendary", "artifact"];
const FEAT_CATS = [
  ["origen", "Dote de origen", "Origin feat", "Las da el trasfondo a nivel 1."],
  ["general", "Dote general", "General feat", "Se eligen desde el nivel 4 en lugar de una mejora de característica."],
  ["estilo", "Estilo de combate", "Fighting style", "Las dan los rasgos de estilo de combate de guerreros, paladines y exploradores."],
  ["don", "Don épico", "Epic boon", "Desde el nivel 19, en lugar de una mejora de característica."]
];

export function itemsBook() {
  const en = currentLang() === "en";
  const name = o => en ? o.en : o.name;
  const meta = (o, kindName) => {
    const r = RARITY[o.rarity] || ["", ""];
    return en ? `${kindName} · ${r[1]}${o.attune ? " · requires attunement" : ""}`
      : `${kindName} · ${r[0]}${o.attune ? " · requiere sintonización" : ""}`;
  };
  const card = (o, kindName) => ({
    id: "obj-" + o.id, title: name(o), meta: meta(o, kindName),
    html: en ? o.html
      : `<p>${esc(o.es)}</p><details class="tome-srd"><summary>Texto del SRD (inglés)</summary>${o.html}</details>`
  });

  const sections = [];
  /* Las dotes primero: son pocas y se consultan al subir de nivel */
  sections.push({
    id: "dotes", title: en ? "Feats" : "Dotes",
    intro: en ? "<p>The 17 feats of the SRD 5.2.1. General feats and epic boons can be picked in the character creator instead of an Ability Score Improvement.</p>"
      : "<p>Las 17 dotes del SRD 5.2.1. Las generales y los dones épicos se pueden elegir en el creador de personajes en lugar de una mejora de característica.</p>",
    entries: FEAT_CATS.flatMap(([cat, es, eng, intro]) => SRD_FEATS.filter(f => f.cat === cat).map(f => ({
      id: "dote-" + f.id, title: en ? f.en : f.name,
      meta: (en ? eng : es) + (f.level ? (en ? ` · level ${f.level}+` : ` · nivel ${f.level}+`) : "") + (f.req && !en ? ` · ${f.req}` : ""),
      html: en ? (DOTES_EN[f.en] || "") : `<p>${esc(f.text)}</p><p class="tome-note">${esc(intro)}</p>`
    })))
  });
  for (const [kind, es, eng, one, oneEn, intro] of KINDS) {
    const list = OBJETOS.filter(o => o.kind === kind)
      .sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity) || name(a).localeCompare(name(b), en ? "en" : "es"));
    if (!list.length) continue;
    const kindName = en ? oneEn : one;
    sections.push({ id: "k-" + kind, title: en ? eng : es, intro: en ? "" : `<p>${esc(intro)}</p>`, entries: list.map(o => card(o, kindName)) });
  }
  /* Un índice por rareza, para repartir tesoros a la medida */
  sections.push({
    id: "por-rareza", title: en ? "By rarity" : "Por rareza",
    intro: en ? "<p>Every item by rarity.</p>" : "<p>Todos los objetos por rareza, para repartir tesoros a la medida del grupo.</p>",
    entries: RARITY_ORDER.map(r => ({
      id: "rar-" + r, title: en ? RARITY[r][1][0].toUpperCase() + RARITY[r][1].slice(1) : RARITY[r][0][0].toUpperCase() + RARITY[r][0].slice(1),
      html: `<ul class="tome-cols">${OBJETOS.filter(o => o.rarity === r).sort((a, b) => name(a).localeCompare(name(b), en ? "en" : "es"))
        .map(o => `<li><b>${esc(name(o))}</b>${o.attune ? ` <small>${en ? "attunement" : "sintonización"}</small>` : ""}</li>`).join("")}</ul>`
    }))
  });
  sections.push({ id: "licencia", title: en ? "Credits" : "Créditos", entries: [{ id: "lic", title: "", html: en
    ? "<p>Magic items and feats from the <i>System Reference Document 5.2.1</i> by Wizards of the Coast LLC, licensed under Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/legalcode), via the @opencharacter/5e-srd-5.2 package.</p>"
    : "<p>Objetos mágicos y dotes del <i>System Reference Document 5.2.1</i> de Wizards of the Coast LLC, con licencia Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/legalcode), tomados del paquete @opencharacter/5e-srd-5.2. Las dotes están traducidas; los objetos, resumidos en castellano para Mesa, con el texto original en inglés debajo.</p>" }] });
  return { sections };
}
