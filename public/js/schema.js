/* Forma de los datos. Lo usan el servidor y el navegador, así que aquí no
   puede haber nada que dependa del DOM. */

import { artSetOK } from "./conjuntos.js";
import { CATALOG, CATALOG_BY_ID, isStockAvatar } from "./catalog.js";
import { normalizeFx } from "./mapfx.js";
import { normalizeAtmos } from "./atmos-core.js";
import { readEffects, normalizeEffects, normalizeCondInfo } from "./ataques-core.js";
import { cleanDice } from "./dice.js";

export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
export const modOf = s => Math.floor((num(s, 10) - 10) / 2);
export const cellKey = (x, y) => x + "," + y;
export const edgeKey = (x, y, d) => x + "," + y + "," + d;

export function uid() {
  const c = globalThis.crypto;
  if (c && c.randomUUID) return c.randomUUID().slice(0, 18);
  return "id" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/* Identificadores y rutas de imagen que acaban en atributos HTML o en url(...)
   sin escapar: la ruta sale codificada por segmentos, conservando los %XX que
   ya traiga, para que un retrato local con acentos, espacios o ! ' ( ) * no se
   pierda. Un segmento de uno o dos puntos, venga como venga codificado, sube
   de carpeta al normalizar la URL: fuera. El tope deja sitio al nombre local
   más largo que se acepta (120 caracteres, hasta 9 codificados cada uno si son
   de tres bytes en UTF-8) tras «fotos/», y sigue acotando el abuso. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_REF = 1100;
export const safeId = (v, fallback = uid()) => {
  const s = String(v ?? "");
  return SAFE_ID.test(s) ? s : fallback;
};
export const safeRef = v => {
  const s = String(v ?? "");
  if (!s || s.length > MAX_REF || /["<>`\\:\u0000-\u001f\u007f]/.test(s)) return "";
  const out = [];
  for (const seg of s.split("/")) {
    if (!seg || /^(?:\.|%2e){1,2}$/i.test(seg)) return "";
    try {
      out.push(seg.split(/(%[0-9A-Fa-f]{2})/g).map(part =>
        /^%[0-9A-Fa-f]{2}$/.test(part) ? part
          : encodeURIComponent(part).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase())
      ).join(""));
    } catch { return ""; }
  }
  const ref = out.join("/");
  return ref.length <= MAX_REF ? ref : "";
};

/* ---------- Estados ---------- */
export const CONDITIONS = [
  /* Los estados de las reglas de 2024, resumidos */
  { id: "agarrado", name: "Agarrado", hint: "Velocidad 0. Desventaja al atacar a cualquiera que no sea quien le agarra. Quien le agarra puede moverlo." },
  { id: "apresado", name: "Apresado", hint: "Velocidad 0. Sus ataques con desventaja y los que recibe con ventaja. Desventaja en las salvaciones de DES." },
  { id: "asustado", name: "Asustado", hint: "Desventaja en pruebas y ataques mientras vea la fuente del miedo. No puede acercarse a ella por voluntad propia." },
  { id: "aturdido", name: "Aturdido", hint: "Incapacitado. Falla las salvaciones de FUE y DES. Los ataques contra él tienen ventaja." },
  { id: "cegado", name: "Cegado", hint: "No ve: falla lo que exija vista. Sus ataques con desventaja y los que recibe con ventaja." },
  { id: "derribado", name: "Derribado", hint: "Se arrastra o se levanta gastando la mitad de su velocidad. Desventaja al atacar. Contra él, ventaja a 5 pies y desventaja más lejos." },
  { id: "encantado", name: "Encantado", hint: "No puede atacar ni dañar a quien le encanta, que tiene ventaja en las pruebas sociales con él." },
  { id: "en_llamas", name: "En llamas", hint: "Al empezar cada uno de sus turnos recibe 1d4 de fuego. Con una acción se apaga tirándose al suelo (queda derribado); también si lo mojan, se sumerge o se ahoga el fuego." },
  { id: "ensordecido", name: "Ensordecido", hint: "No oye y falla lo que exija oído." },
  { id: "envenenado", name: "Envenenado", hint: "Desventaja en las tiradas de ataque y en las pruebas de característica." },
  { id: "incapacitado", name: "Incapacitado", hint: "Sin acciones, acciones adicionales ni reacciones. No se concentra ni habla. Iniciativa con desventaja." },
  { id: "invisible", name: "Invisible", hint: "Ventaja en la iniciativa. Sus ataques con ventaja y los que recibe con desventaja, salvo que le vean." },
  { id: "paralizado", name: "Paralizado", hint: "Incapacitado y velocidad 0. Falla las salvaciones de FUE y DES. Ataques con ventaja; a 5 pies, críticos." },
  { id: "petrificado", name: "Petrificado", hint: "Convertido en piedra: incapacitado, velocidad 0, falla FUE y DES, resiste todo el daño e inmune a envenenado. Ataques con ventaja." },
  { id: "inconsciente", name: "Inconsciente", hint: "Incapacitado, derribado y velocidad 0; suelta lo que lleve. Falla FUE y DES. Ataques con ventaja; a 5 pies, críticos." },
  { id: "agotamiento", name: "Agotamiento", hint: "Acumulativo: −2 a las pruebas de d20 y −5 pies de velocidad por nivel. Con 6, muere. El descanso largo quita uno." },
  { id: "concentrado", name: "Concentrado", hint: "Al recibir daño, salvación de CON: CD 10 o la mitad del daño (hasta 30). Se pierde si queda incapacitado." }
];
export const conditionName = id => (CONDITIONS.find(c => c.id === id) || { name: id }).name;

/* ---------- Personajes y criaturas ---------- */
export const SKILLS = [
  ["acrobacias", "Acrobacias", "dex"], ["arcanos", "Arcanos", "int"], ["atletismo", "Atletismo", "str"],
  ["enganio", "Engaño", "cha"], ["historia", "Historia", "int"], ["interpretacion", "Interpretación", "cha"],
  ["intimidacion", "Intimidación", "cha"], ["investigacion", "Investigación", "int"],
  ["juego_de_manos", "Juego de manos", "dex"], ["medicina", "Medicina", "wis"],
  ["naturaleza", "Naturaleza", "int"], ["percepcion", "Percepción", "wis"],
  ["perspicacia", "Perspicacia", "wis"], ["persuasion", "Persuasión", "cha"],
  ["religion", "Religión", "int"], ["sigilo", "Sigilo", "dex"],
  ["supervivencia", "Supervivencia", "wis"], ["trato_con_animales", "Trato con animales", "wis"]
];
export const ABILITIES = [["str", "FUE"], ["dex", "DES"], ["con", "CON"], ["int", "INT"], ["wis", "SAB"], ["cha", "CAR"]];

const CHAR_DEFAULTS = {
  id: "", kind: "pc", name: "", claimedBy: "",
  className: "", race: "", level: 1, background: "", alignment: "", player: "",
  color: "#c89b4a", avatarId: "",
  hp: 10, maxHp: 10, tempHp: 0, ac: 10, tempAc: 0, initiative: 0, speed: 30, proficiency: 2,
  str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10,
  saves: [], skills: [], expertise: [], passivePerception: 0,
  conditions: [], exhaustion: 0, concentration: "", inspiration: false,
  hitDice: "", hitDiceUsed: 0, deathOk: 0, deathFail: 0,
  slots: [0, 0, 0, 0, 0, 0, 0, 0, 0], slotsUsed: [0, 0, 0, 0, 0, 0, 0, 0, 0],
  resources: [],
  weapons: "", spells: "", inventory: "", notes: "",   // texto de antes: se pasa a las listas
  items: [],            // equipo: { name, qty, weight, equipped, note }
  features: [],         // rasgos y aptitudes: { name, source, text }
  monsterKey: "", size: "Mediano", sizeType: "", cr: "", xp: 0,
  senses: "", languages: "", resistances: "", traits: "", actions: "",
  /* La ficha de criatura de 2024: iniciativa propia (null = la de Destreza),
     habilidades y equipo en texto, defensas por separado, velocidades de más
     y las secciones de acciones adicionales, reacciones y legendarias */
  init: null, skillsText: "", gear: "", vulnerabilities: "", immunities: "", speedText: "",
  bonus: "", reactions: "", legendary: "", edition: "",
  hidden: false, discovered: false, lastSeen: null, mapId: "", mx: null, my: null,
  /* Nuevo en 2.1 */
  vision: 0,            // visión en la oscuridad, en casillas (0 = solo ve lo iluminado)
  light: 0,             // luz que lleva encima, en casillas (antorcha = 4)
  attacks: [],          // ataques listos para tirar
  condMeta: {},         // estado -> rondas que le quedan
  condInfo: {},         // estado -> quién lo puso, cuándo se cuenta y qué lo corta
  used: { action: false, bonus: false, reaction: false, move: 0 },
  reach: 1,             // alcance cuerpo a cuerpo, en casillas
  buffs: [],            // efectos que se suman a las tiradas: Bendición, Furia…
  /* Conjuros */
  spellbook: [],        // conjuros que conoce, ya listos para lanzar
  castAbility: "",      // característica de lanzamiento (int, wis, cha)
  spellDC: 0,           // CD fija (0 = 8 + competencia + característica)
  spellAtk: 0,          // ataque fijo (0 = competencia + característica)
  /* La hoja de 2024: lo que trae la hoja oficial y Mesa no tenía */
  subclass: "",
  shieldOn: false,      // lleva escudo (el rombo de la CA)
  armorTraining: [],    // light, medium, heavy, shields
  weaponProf: "", toolProf: "",
  appearance: "", backstory: "",
  attune: ["", "", ""], // objetos mágicos sintonizados
  coins: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 }
};
export const ARMOR_TRAINING = [["light", "Ligeras"], ["medium", "Medias"], ["heavy", "Pesadas"], ["shields", "Escudos"]];
export const COINS = [["cp", "PC", "cobre"], ["sp", "PP", "plata"], ["ep", "PE", "electro"], ["gp", "PO", "oro"], ["pp", "PPT", "platino"]];
/* Competencia por nivel (2024): +2 hasta el 4, +3 hasta el 8… */
/* Lo que se suma a una prueba de habilidad: la competencia, doble con Pericia */
export const skillMod = (c, id) => modOf(c[SKILLS.find(s => s[0] === id)[2]])
  + (c.skills.includes(id) ? c.proficiency * ((c.expertise || []).includes(id) ? 2 : 1) : 0);
export const profForLevel = lv => 2 + Math.floor((clamp(Math.trunc(+lv || 1), 1, 20) - 1) / 4);

/* Cuántas casillas ocupa cada tamaño, como en el manual: lo diminuto y lo
   pequeño comparten casilla con lo mediano, y de ahí para arriba el cuadrado
   crece. Un gargantuesco son 4×4. */
export const SIZE_CELLS = {
  "Diminuto": 1, "Pequeño": 1, "Mediano": 1, "Grande": 2, "Enorme": 3, "Gargantuesco": 4
};
export const SIZE_NAMES = Object.keys(SIZE_CELLS);

/* El bestiario escribe el tamaño dentro de una frase ("Gigante grande"), así
   que también se lee de ahí cuando no viene aparte. */
export function sizeFromText(text) {
  const t = String(text || "").toLowerCase();
  if (/gargantuesc|gargantuan/.test(t)) return "Gargantuesco";
  if (/enorme|huge/.test(t)) return "Enorme";
  if (/grande|large/.test(t)) return "Grande";
  if (/diminut|tiny/.test(t)) return "Diminuto";
  if (/pequeñ|small/.test(t)) return "Pequeño";
  if (/median|medium/.test(t)) return "Mediano";
  return "";
}

export const footprint = c =>
  SIZE_CELLS[sizeFromText(c.size) || sizeFromText(c.sizeType) || "Mediano"] || 1;

const asArray = (v, n, fill = 0) => {
  const out = Array.isArray(v) ? v.slice(0, n).map(x => num(x, fill)) : [];
  while (out.length < n) out.push(fill);
  return out;
};

/* La CA que cuenta: la de la ficha más la temporal (Escudo, cobertura…) */
export const acOf = c => (+c.ac || 0) + (+c.tempAc || 0);
/* La CA para enseñar: el total, y la parte temporal aparte para que se vea */
export function acParts(c) {
  const base = +c.ac || 0, extra = +c.tempAc || 0;
  return { total: base + extra, base, extra, title: extra ? `Clase de armadura: ${base} de base ${extra > 0 ? "+" : "−"} ${Math.abs(extra)} temporal` : "Clase de armadura" };
}

/* Reparte los personajes de la lista por los sitios que ya ocupan entre
   ellos: quien no va en la lista (un monstruo, uno recién llegado) no se mueve. */
export function reorderChars(chars, ids) {
  const rank = new Map(ids.map((id, i) => [id, i]));
  const moved = chars.filter(c => rank.has(c.id)).sort((a, b) => rank.get(a.id) - rank.get(b.id));
  return chars.map(c => rank.has(c.id) ? moved.shift() : c);
}

export function normalizeChar(raw = {}) {
  const c = { ...CHAR_DEFAULTS, ...raw };
  c.id = safeId(raw.id);
  c.kind = c.kind === "monster" ? "monster" : "pc";
  c.avatarId = safeRef(c.avatarId);
  ["level", "hp", "maxHp", "tempHp", "ac", "tempAc", "initiative", "speed", "proficiency",
    "str", "dex", "con", "int", "wis", "cha", "deathOk", "deathFail", "xp", "exhaustion", "hitDiceUsed"]
    .forEach(k => { c[k] = num(c[k], CHAR_DEFAULTS[k]); });
  c.maxHp = Math.max(1, c.maxHp);
  c.tempAc = clamp(Math.trunc(c.tempAc), -20, 30);
  c.level = clamp(c.level, 1, 20);
  c.hp = clamp(c.hp, 0, Math.max(c.maxHp, c.hp));
  c.deathOk = clamp(c.deathOk, 0, 3);
  c.deathFail = clamp(c.deathFail, 0, 3);
  c.exhaustion = clamp(c.exhaustion, 0, 6);
  c.slots = asArray(c.slots, 9);
  c.slotsUsed = asArray(c.slotsUsed, 9).map((v, i) => clamp(v, 0, c.slots[i]));
  c.conditions = Array.isArray(c.conditions)
    ? c.conditions.filter(x => typeof x === "string")
    : String(c.conditions || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  c.saves = Array.isArray(c.saves) ? c.saves.filter(k => ABILITY_KEYS.includes(k)) : [];
  c.init = c.init === null || c.init === "" || c.init === undefined || !Number.isFinite(+c.init) ? null : clamp(Math.trunc(+c.init), -10, 30);
  c.skills = Array.isArray(c.skills) ? c.skills : [];
  c.expertise = Array.isArray(c.expertise) ? c.expertise.filter(k => c.skills.includes(k)) : [];
  c.resources = Array.isArray(c.resources)
    ? c.resources.map(r => ({ name: String(r.name || ""), uses: num(r.uses), max: num(r.max) })).filter(r => r.name)
    : [];
  c.inspiration = !!c.inspiration;
  c.hidden = !!c.hidden;
  c.discovered = !!c.discovered;
  c.size = sizeFromText(raw.size) || sizeFromText(c.sizeType) || "Mediano";
  c.vision = clamp(Math.trunc(num(c.vision)), 0, 40);
  c.light = clamp(Math.trunc(num(c.light)), 0, 40);
  c.reach = clamp(Math.trunc(num(c.reach, 1)), 1, 6);
  c.attacks = Array.isArray(c.attacks) ? c.attacks.map(normalizeAttack).filter(a => a.name) : [];
  c.spellbook = Array.isArray(c.spellbook) ? c.spellbook.map(normalizeSpell).map(sp => upgradeSpell(sp)).slice(0, 80) : [];
  c.items = Array.isArray(c.items) ? c.items.map(normalizeItem).filter(x => x.name).slice(0, 200) : [];
  c.features = Array.isArray(c.features) ? c.features.map(normalizeFeature).filter(x => x.name).slice(0, 100) : [];
  c.buffs = Array.isArray(c.buffs) ? c.buffs.map(normalizeBuff).filter(x => x.name).slice(0, 12) : [];
  fromText(c);
  c.castAbility = ["int", "wis", "cha"].includes(c.castAbility) ? c.castAbility : "";
  c.shieldOn = !!c.shieldOn;
  c.armorTraining = Array.isArray(c.armorTraining) ? c.armorTraining.filter(k => ARMOR_TRAINING.some(([id]) => id === k)) : [];
  for (const k of ["subclass", "weaponProf", "toolProf", "appearance", "backstory", "languages", "alignment"]) c[k] = String(c[k] ?? "").slice(0, k === "backstory" || k === "appearance" ? 4000 : 400);
  c.attune = [0, 1, 2].map(i => String((Array.isArray(c.attune) ? c.attune[i] : "") || "").slice(0, 80));
  const coins = c.coins && typeof c.coins === "object" ? c.coins : {};
  c.coins = Object.fromEntries(COINS.map(([k]) => [k, clamp(Math.trunc(num(coins[k])), 0, 9999999)]));
  c.spellDC = clamp(Math.trunc(num(c.spellDC)), 0, 30);
  c.spellAtk = clamp(Math.trunc(num(c.spellAtk)), 0, 20);
  c.condMeta = c.condMeta && typeof c.condMeta === "object" && !Array.isArray(c.condMeta) ? { ...c.condMeta } : {};
  c.condInfo = normalizeCondInfo(c.condInfo, c.conditions);
  c.used = { action: false, bonus: false, reaction: false, move: 0, ...(c.used || {}) };
  c.mx = c.mx === null || c.mx === "" || !Number.isFinite(Number(c.mx)) ? null : Math.trunc(Number(c.mx));
  c.my = c.my === null || c.my === "" || !Number.isFinite(Number(c.my)) ? null : Math.trunc(Number(c.my));
  if (c.mx === null || c.my === null) { c.mx = null; c.my = null; c.mapId = ""; }
  return c;
}

/* ---------- Efectos activos ----------
   Lo que se suma solo a las tiradas mientras dura, como en Beyond20: Bendición
   pone 1d4 al ataque y a las salvaciones, Furia +2 al daño. Cada efecto tiene
   una fórmula por tipo de tirada; vacía, no la toca. Se encienden y apagan
   desde la ficha sin borrarlos. */
export const BUFF_KINDS = ["attack", "damage", "save", "check"];
const BUFF_TERM = /^[+-]?\s*(?:\d{0,2}d\d{1,3}|\d{1,2})(?:\s*[+-]\s*(?:\d{0,2}d\d{1,3}|\d{1,2}))*$/i;
const buffFormula = v => {
  const f = String(v ?? "").replace(/−/g, "-").replace(/\s+/g, "").toLowerCase().slice(0, 24);
  return f && BUFF_TERM.test(f) ? f : "";
};
export function normalizeBuff(raw = {}) {
  const b = { name: String(raw.name || "").trim().slice(0, 40), on: raw.on !== false };
  for (const k of BUFF_KINDS) b[k] = buffFormula(raw[k]);
  return b;
}
/* Los habituales del SRD, para no tener que escribirlos */
export const BUFF_PRESETS = [
  { name: "Bendición", attack: "1d4", save: "1d4" },
  { name: "Perdición", attack: "-1d4", save: "-1d4" },
  { name: "Guía", check: "1d4" },
  { name: "Resistencia", save: "1d4" },
  { name: "Furia", damage: "2" },
  { name: "Marca del cazador", damage: "1d6" },
  { name: "Maleficio", damage: "1d6" },
  { name: "Arma mágica +1", attack: "1", damage: "1" },
  { name: "Favor divino", damage: "1d4" }
];
/* Lo que suman los efectos encendidos a un tipo de tirada: "+1d4+2" y quiénes */
export function buffsFor(c, kind) {
  const on = ((c && c.buffs) || []).filter(b => b.on && b[kind]);
  /* Agotamiento (2024): −2 por nivel a todas las pruebas de d20 */
  const ex = c && ["attack", "save", "check"].includes(kind) ? clamp(Math.trunc(+c.exhaustion || 0), 0, 6) : 0;
  return {
    add: on.map(b => (/^[+-]/.test(b[kind]) ? "" : "+") + b[kind]).join("") + (ex ? `-${2 * ex}` : ""),
    names: [...on.map(b => b.name), ...(ex ? [`Agotamiento ${ex}`] : [])]
  };
}
/* Una fórmula con sus efectos y la etiqueta con sus nombres */
export function withBuffs(c, kind, formula, label = "") {
  const { add, names } = buffsFor(c, kind);
  return { formula: formula + add, label: names.length && label ? `${label} · ${names.join(", ")}` : label, names };
}

/* ---------- Daño extra al impactar ----------
   Ataque furtivo (pícaro) y Castigo divino (paladín). Lo calcula el servidor
   a partir de la ficha: el navegador solo dice si lo quiere usar. */
const hasFeature = (c, re) => re.test(c.className || "") || (c.features || []).some(f => re.test(f.name));
export const canSneak = c => hasFeature(c, /p[ií]car|rogue|ataque furtivo|sneak attack/i);
export const canSmite = c => hasFeature(c, /palad[ií]n|paladin|castigo divino|divine smite/i);
export const sneakDice = c => `${Math.ceil(clamp(c.level || 1, 1, 20) / 2)}d6`;
/* 2d8 con un espacio de nivel 1, uno más por nivel por encima (en 2024, sin
   tope); y uno más contra muertos vivientes e infernales */
export const smiteDice = (slot, foe = false) => `${1 + clamp(slot, 1, 9) + (foe ? 1 : 0)}d8`;
export const smiteFoe = t => !!t && /muerto viviente|infernal|undead|fiend/i.test(`${t.sizeType || ""} ${t.type || ""}`);

/* ---------- Listas de la ficha ----------
   Como en D&D Beyond: el equipo y los rasgos son listas, no párrafos. */
export const FEATURE_SOURCES = ["Clase", "Especie", "Trasfondo", "Dote", "Otro"];

export function normalizeItem(raw = {}) {
  return {
    name: String(raw.name || "").trim().slice(0, 60),
    qty: clamp(Math.trunc(num(raw.qty, 1)), 0, 9999),
    weight: clamp(num(raw.weight), 0, 9999),        // libras por unidad
    equipped: !!raw.equipped,
    note: String(raw.note || "").slice(0, 120)
  };
}

export function normalizeFeature(raw = {}) {
  return {
    name: String(raw.name || "").trim().slice(0, 60),
    source: FEATURE_SOURCES.includes(raw.source) ? raw.source : "Otro",
    text: String(raw.text || "").slice(0, 600)
  };
}

/* Las fichas de antes guardaban ataques, conjuros y equipo como texto. La
   primera vez que se cargan se pasan a sus listas, línea a línea, y el texto
   se vacía: así esto solo ocurre una vez y nada se pierde.
   - Armas: lo que lleva tirada va a los ataques; lo demás, al equipo.
   - Equipo: «2 antorchas» o «antorchas x2» se leen como cantidad.
   - Conjuros: si el nombre está en la biblioteca, entra con su mecánica;
     si no, entra como conjuro sin tirada, con el resto de la línea de nota. */
const textLines = t => String(t || "").split("\n").map(x => x.trim()).filter(Boolean);
const splitName = line => {
  const m = line.match(/^(.{1,60}?)\s*(?:\s[—–-]\s|:|\.\s)\s*(.*)$/);
  return m ? [m[1].trim(), m[2].trim()] : [line.slice(0, 60), ""];
};
const capFirst = t => t.charAt(0).toUpperCase() + t.slice(1);
function itemFromLine(line) {
  let m = line.match(/^(\d+)\s*[x×]?\s+(.+)$/i);
  if (m) return normalizeItem({ name: capFirst(m[2]), qty: +m[1] });
  m = line.match(/^(.+?)\s*[x×]\s*(\d+)$/i);
  if (m) return normalizeItem({ name: capFirst(m[1]), qty: +m[2] });
  const [name, note] = splitName(line);
  return normalizeItem({ name: capFirst(name), note });
}

/* La biblioteca de conjuros vive en spells.js, que a su vez usa este módulo:
   se apunta aquí cuando carga, en vez de importarla y crear un ciclo. */
const SPELL_LIB = [];
let SPELL_WAS = {};
export function registerSpellLibrary(list, oldNames = {}) { SPELL_LIB.push(...list); SPELL_WAS = oldNames; }
/* spells.js apunta aquí cómo pasar una copia de 2014 a la de 2024 */
let upgradeSpell = sp => sp;
export function registerSpellUpgrade(fn) { upgradeSpell = fn; }
const fold = t => String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

function fromText(c) {
  if (c.weapons) {
    const known = new Set(c.attacks.map(a => a.name.toLowerCase()));
    for (const line of textLines(c.weapons)) {
      const a = parseAttackLine(line);
      if (a && a.name) { if (!known.has(a.name.toLowerCase())) { c.attacks.push(a); known.add(a.name.toLowerCase()); } }
      else c.items.push(normalizeItem({ ...itemFromLine(line), equipped: true }));
    }
    c.weapons = "";
  }
  if (c.inventory) {
    c.items.push(...textLines(c.inventory).map(itemFromLine).filter(x => x.name));
    c.inventory = "";
  }
  if (c.spells) {
    const have = new Set(c.spellbook.map(sp => fold(sp.name)));
    for (const line of textLines(c.spells)) {
      const [name, rest] = splitName(line);
      if (have.has(fold(name))) continue;
      const lib = SPELL_LIB.find(sp => [sp.name, SPELL_WAS[sp.name]].some(n => n && fold(n) === fold(name)));
      c.spellbook.push(lib ? normalizeSpell({ ...lib, id: uid() }) : normalizeSpell({ name, desc: rest }));
      have.add(fold(name));
    }
    c.spells = "";
  }
}

/* Una línea de texto -> un ataque, o null si ahí no hay ninguno. El
   bestiario del manual escribe las acciones en prosa ("Cimitarra. Ataque con
   arma cuerpo a cuerpo: +4 al ataque, alcance 5 pies. Impacto: 5 (1d6+2) de
   daño cortante") y de ahí se saca el bonificador, el daño y el tipo. */
const DAMAGE_WORDS = [
  "contundente", "cortante", "perforante", "acido", "ácido", "frio", "frío", "fuego", "fuerza",
  "relampago", "relámpago", "necrotico", "necrótico", "veneno", "psiquico", "psíquico",
  "radiante", "trueno", "magico", "mágico"
];
const ABILITY_WORDS = {
  fuerza: "str", destreza: "dex", constitucion: "con", constitución: "con",
  inteligencia: "int", sabiduria: "wis", sabiduría: "wis", carisma: "cha"
};

export function parseAttackLine(line) {
  const text = String(line || "").trim();
  if (!text) return null;
  /* «1d6+2» o «d8»; no «D20», que en el texto es «prueba de D20» y no una tirada */
  const save = text.match(/CD\s*(\d+)\s*(?:de\s+)?(fuerza|destreza|constituci[oó]n|inteligencia|sabidur[ií]a|carisma)/i);
  /* En una salvación, el daño es la fórmula que lleva su tipo detrás («Fallo:
     13d10 fuego»); «resta 1d10 a sus tiradas de daño» es un penalizador */
  const typed = save && text.match(new RegExp(`(\\d+[dD]\\d+(?:\\s*[+-]\\s*\\d+)?)\\s+(?:de\\s+)?(?:${DAMAGE_WORDS.join("|")})\\b`, "i"));
  const anyDice = text.match(/(\d+[dD]\d+(?:\s*[+-]\s*\d+)?|\bd\d+(?:\s*[+-]\s*\d+)?)/);
  /* Lo que escribe la gente a mano («CD 13 Destreza, 3d6») no siempre lleva el tipo */
  const dice = save ? (typed || (/\s—\s/.test(text) ? null : anyDice)) : anyDice;
  const hit = text.match(/([+-]\s*\d+)\s*(?:al ataque|to hit)/i)
    || text.match(/^[^.:]{2,40}[.:]\s*([+-]\s*\d+)/);
  if (!dice && !save) return null;
  /* En el formato del bestiario («Tragar — … 3d6 de ácido por turno») una línea
     sin bonificador ni CD describe un efecto, no un ataque que tirar. */
  if (!hit && !save && /\s—\s/.test(text)) return null;

  /* «Cimitarra. Ataque…» o, como escribe el bestiario, «Cimitarra — +4 al ataque — …» */
  const name = (text.split(/\s[—–]\s|[.:]/)[0] || "Ataque").trim().slice(0, 48);
  const type = DAMAGE_WORDS.find(w => new RegExp("\\b" + w + "\\b", "i").test(text)) || "";
  const range = (text.match(/(alcance[^,.;]*|distancia[^,.;]*|reach[^,.;]*|range[^,.;]*)/i)
    || text.match(/\d+\/\d+ pies/) || [""])[0].trim();
  /* Lo que se ve en sus indicadores: el estado que puede poner y el área */
  const effects = readEffects(text, { save: !!save });
  const area = text.match(/\b(cono|l[ií]nea|esfera|emanaci[oó]n|cubo|cilindro) de (\d+) pies(?: de radio)?/i);
  /* Hasta dónde coge una salvación: «que vea a 60 pies o menos» y su área */
  const aim = save ? text.split(/\b(?:primer )?fallo:/i)[0] : "";
  const within = aim.match(/\ba (\d+) pies o menos/i);
  const max = save ? (within ? +within[1] : 0) + (area && !(within && /cono|l[ií]nea|emana/i.test(area[1])) ? +area[2] : 0) : 0;

  return normalizeAttack({
    name,
    atk: hit ? Number(hit[1].replace(/\s+/g, "")) : 0,
    /* Una salvación sin daño (dormir, ralentizar) no tira daño: «0», no el 1d6 por defecto */
    damage: dice ? dice[1].replace(/\s+/g, "") : save ? "0" : "",
    type: dice ? type : "",   // sin daño no hay tipo (la «Fuerza» de la CD no es daño de fuerza)
    range: range.slice(0, 40),
    save: save ? `${ABILITY_WORDS[save[2].toLowerCase()] || "dex"} ${save[1]}` : "",
    cond: effects.length ? effects[0].id : "",
    effects, max,
    /* «Fallo: …» sin un «la mitad» detrás: si la supera, no recibe nada */
    half: !(save && /fallo:/i.test(text) && !/la mitad/i.test(text)),
    area: area ? area[0] : ""
  });
}
export const SHAPE_KINDS = ["circle", "cone", "line", "square", "ring", "rect", "poly"];

export function normalizeAttack(raw = {}) {
  return {
    name: String(raw.name || "").slice(0, 48),
    atk: num(raw.atk),                       // bonificador al ataque
    damage: String(raw.damage || "1d6"),     // fórmula
    type: String(raw.type || ""),            // cortante, fuego...
    range: String(raw.range || ""),          // "alcance 5 pies", "alcance 80/320"
    save: String(raw.save || ""),            // "dex 13" -> salvación en vez de ataque
    note: String(raw.note || ""),
    cond: String(raw.cond || "").slice(0, 24),   // estado que puede poner (para sus indicadores)
    /* Los efectos con su duración y lo que los corta (ataques-core.js) */
    effects: raw.effects === undefined && raw.cond ? normalizeEffects([{ id: raw.cond }]) : normalizeEffects(raw.effects),
    max: clamp(num(raw.max), 0, 1000),           // tope en pies de una salvación
    half: raw.half !== false,                    // con la salvación superada, la mitad del daño
    area: String(raw.area || "").slice(0, 40),   // «cono de 15 pies», si lo dice el texto
    /* Conjuros: qué espacio gasta y qué forma tiene su área */
    level: clamp(Math.trunc(num(raw.level)), 0, 9),   // 0 = no es un conjuro con espacio
    shape: SHAPE_KINDS.includes(raw.shape) ? raw.shape : "",
    size: clamp(num(raw.size, 20), 0, 300),  // radio o longitud, en pies
    width: clamp(num(raw.width, 5), 1, 60)   // ancho de la línea, en pies
  };
}

/* ---------- Conjuros ----------
   Un conjuro sabe qué hace, no solo cómo se llama:

   mode    attack  tirada de ataque de conjuro contra la CA (rays: varios rayos)
           save    salvación de cada objetivo (half: mitad de daño si la supera)
           auto    impacta siempre (proyectil mágico: darts dardos)
           heal    cura (healMod: suma la característica de lanzamiento)
           sleep   reparte una reserva de puntos de vida, de menos a más
           none    sin tirada: se anuncia, gasta el espacio y concentra
   damage  dados a nivel base; upcast: lo que suma por cada nivel de más
   scale   truco que crece a los niveles 5, 11 y 17 (scaleRays: en rayos)
   cond    estado que pone si falla la salvación o recibe el ataque
   shape   área para colocar en el mapa (circle, cone, line, square) */
/* hit: daño que entra sin tirar (los castigos, que se lanzan tras impactar),
   con una salvación opcional para el estado; temp: vida temporal */
export const SPELL_MODES = ["attack", "save", "auto", "heal", "sleep", "hit", "temp", "none"];
export const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];
export function normalizeSpell(raw = {}) {
  const str = (v, n = 80) => String(v || "").slice(0, n);
  return {
    id: safeId(raw.id),
    name: str(raw.name, 48) || "Conjuro",
    level: clamp(Math.trunc(num(raw.level)), 0, 9),
    school: str(raw.school, 24), time: str(raw.time, 80), range: str(raw.range, 40),
    duration: str(raw.duration, 48), conc: !!raw.conc, desc: str(raw.desc, 900),
    components: str(raw.components, 100),
    mode: SPELL_MODES.includes(raw.mode) ? raw.mode : "none",
    save: ABILITY_KEYS.includes(raw.save) ? raw.save : "",
    half: !!raw.half,
    damage: str(raw.damage, 40), type: str(raw.type, 32), upcast: str(raw.upcast, 20),
    scale: !!raw.scale, scaleRays: !!raw.scaleRays,
    rays: clamp(Math.trunc(num(raw.rays, 1)), 1, 10), raysUp: clamp(Math.trunc(num(raw.raysUp)), 0, 3),
    darts: clamp(Math.trunc(num(raw.darts)), 0, 12),
    heal: str(raw.heal, 20), healMod: !!raw.healMod, temp: str(raw.temp, 20),
    dmgMod: !!raw.dmgMod,                  // suma la característica de lanzamiento al daño (Arma espiritual)
    summon: !!raw.summon,                  // crea o invoca algo que se queda en el tablero
    cond: str(raw.cond, 24), condRounds: clamp(Math.trunc(num(raw.condRounds)), 0, 1000),
    failText: str(raw.failText, 160),
    targets: clamp(Math.trunc(num(raw.targets, 1)), 1, 20), targetsUp: clamp(Math.trunc(num(raw.targetsUp)), 0, 3),
    shape: SHAPE_KINDS.includes(raw.shape) ? raw.shape : "",
    size: clamp(num(raw.size, 0), 0, 300), width: clamp(num(raw.width, 5), 1, 60),
    melee: !!raw.melee
  };
}

/* Dados de más: "8d6" con dos niveles de más y "1d6" por nivel → "10d6" */
export function addDice(base, extra, times) {
  if (!extra || times <= 0) return base;
  const m = /^(\d*)d(\d+)$/i.exec(extra.trim());
  const b = /^(\d*)d(\d+)(.*)$/i.exec(String(base).trim());
  if (m && b && m[2] === b[2]) return `${(+(b[1] || 1)) + (+(m[1] || 1)) * times}d${b[2]}${b[3]}`;
  return Array.from({ length: times }, () => extra).reduce((f, e) => `${f}+${e}`, base);
}
/* Los trucos suben a los niveles 5, 11 y 17 */
export const cantripTier = level => level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;
export const scaleDice = (formula, times) => String(formula).replace(/^(\d*)d(\d+)/i, (m, n, f) => `${(+(n || 1)) * times}d${f}`);

export const SHAPE_NAMES = [
  ["", "Sin área"], ["circle", "Esfera o ráfaga"], ["cone", "Cono"],
  ["line", "Línea"], ["square", "Cubo"], ["ring", "Anillo"], ["rect", "Rectángulo"]
];

/* ---------- Bestiario ---------- */
const BEAST_DEFAULTS = {
  id: "", name: "", sizeType: "", alignment: "", cr: "1", xp: 0, pb: 0, ac: 12, init: null, hpAvg: 10, hpDice: "",
  speed: 30, speedText: "", str: 10, dex: 14, con: 10, int: 6, wis: 10, cha: 6, saves: [],
  skills: "", gear: "", vulnerabilities: "", immunities: "",
  senses: "", languages: "", resistances: "", traits: "", actions: "", bonus: "", reactions: "", legendary: "",
  edition: "", srd: "", color: "#8a5a3b", custom: false, avatarId: "", size: "Mediano"
};
/* Bonificador por competencia según el valor de desafío (reglas de 2024) */
export function pbForCR(cr) {
  const s = String(cr || "0");
  const v = s.includes("/") ? 0 : Number(s) || 0;
  return v >= 29 ? 9 : v >= 25 ? 8 : v >= 21 ? 7 : v >= 17 ? 6 : v >= 13 ? 5 : v >= 9 ? 4 : v >= 5 ? 3 : 2;
}
/* Iniciativa: las criaturas de 2024 traen la suya (con competencia si la
   tienen); el resto, la de Destreza. */
export const initBonus = c => Number.isFinite(c && c.init) && c.init !== null ? c.init : modOf((c && c.dex) || 10);
/* Salvación de una característica, con la competencia si la tiene */
export const saveBonus = (c, k) => modOf(c[k]) + ((c.saves || []).includes(k) ? (c.proficiency || c.pb || 2) : 0);
export function normalizeBeast(raw = {}) {
  const { en, ...rest } = raw;   // la traducción vive en el catálogo, no en la partida
  const b = { ...BEAST_DEFAULTS, ...rest };
  b.id = safeId(raw.id);
  b.avatarId = safeRef(b.avatarId);
  b.size = sizeFromText(raw.size) || sizeFromText(b.sizeType) || "Mediano";
  ["xp", "ac", "hpAvg", "speed", "str", "dex", "con", "int", "wis", "cha"].forEach(k => { b[k] = num(b[k]); });
  b.hpAvg = Math.max(1, b.hpAvg);
  b.pb = num(b.pb) || pbForCR(b.cr);
  b.init = b.init === null || b.init === "" || b.init === undefined || !Number.isFinite(+b.init) ? null : Math.trunc(+b.init);
  b.saves = Array.isArray(b.saves) ? b.saves.filter(k => ABILITY_KEYS.includes(k)) : [];
  b.custom = !!b.custom;
  return b;
}

/* La partida solo guarda las criaturas del DM: las que se ha inventado y las
   de serie que ha retocado (con el mismo id). Las de serie viven en
   catalog.js y no viajan con cada cambio: son más de cien fichas. */
const BASE = CATALOG.map(normalizeBeast);

/* Caras de serie: las fotos de la carpeta «fotos» del ordenador donde corre
   Mesa (id de la criatura -> archivo). El servidor la lee al arrancar y el
   navegador la pide al entrar; sin carpeta, todas llevan su icono. Valen para
   todas las partidas y no viajan con ninguna. */
let FACES = {};
let bestiaryCache = null;
export function setBaseFaces(map) {
  FACES = {};
  bestiaryCache = null;
  for (const [id, file] of Object.entries(map || {})) {
    if (typeof id === "string" && typeof file === "string" && /^[^/\\]{1,120}\.(png|jpe?g|webp|gif)$/i.test(file)) FACES[id] = file;
  }
}
export const baseFace = id => FACES[id] ? "fotos/" + encodeURIComponent(FACES[id]).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase()) : "";

/* Foto o icono: el DM elige para todo el bestiario («faceMode») y, si
   quiere, distinto para alguna criatura («faceChoice»). Las fotos no se
   borran: el icono solo las tapa. */
export const FACE_MODES = ["photo", "icon"];
export function normalizeFaceChoice(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw).slice(0, 2000)) if (typeof id === "string" && id.length <= 80 && FACE_MODES.includes(v)) out[id] = v;
  return out;
}
export const faceWanted = (doc, id) => ((doc && doc.faceChoice) || {})[id] || (doc && doc.faceMode === "icon" ? "icon" : "photo");

export function bestiaryOf(doc) {
  const bestiary = doc && doc.bestiary;
  const portraits = doc && doc.portraits;
  const faceMode = doc && doc.faceMode;
  const faceChoice = doc && doc.faceChoice;
  if (bestiaryCache && bestiaryCache.bestiary === bestiary && bestiaryCache.portraits === portraits
    && bestiaryCache.faceMode === faceMode && bestiaryCache.faceChoice === faceChoice) {
    return bestiaryCache.list;
  }
  const own = new Map((bestiary || []).map(b => [b.id, b]));
  const list = [...BASE.map(b => own.get(b.id) || b), ...[...own.values()].filter(b => !CATALOG_BY_ID.has(b.id))];
  /* Las fotos que pone el DM en la partida mandan; si no, la de la carpeta
     local y luego la de serie (no una imagen que el DM haya puesto al editar
     la ficha). «hasPhoto» dice si hay foto aunque se enseñe el icono. */
  const photos = portraits || {};
  const out = list.map(b => {
    const base = CATALOG_BY_ID.get(b.id);
    const face = baseFace(b.id);
    const stock = isStockAvatar(b.avatarId);
    const shown = photos[b.id] ? { ...b, avatarId: photos[b.id], photo: true }
      : face && stock ? { ...b, avatarId: face, photo: true } : b;
    const hasPhoto = !!(shown.photo || (shown.avatarId && !String(shown.avatarId).startsWith("bestiario/")));
    if (hasPhoto && faceWanted(doc, b.id) === "icon" && base && base.iconId && (photos[b.id] || stock)) {
      return { ...shown, avatarId: base.iconId, photo: false, hasPhoto: true };
    }
    return { ...shown, hasPhoto };
  });
  bestiaryCache = { bestiary, portraits, faceMode, faceChoice, list: out };
  return out;
}

/* Fotos de las criaturas: id de la criatura -> imagen subida. Viven en la
   partida (las imágenes, en la carpeta de datos del DM) y nunca viajan a los
   jugadores: ven la cara del monstruo en el mapa, no el bestiario. */
export function normalizePortraits(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, img] of Object.entries(raw).slice(0, 2000)) {
    if (typeof id === "string" && id.length <= 80 && typeof img === "string" && /^[\w.-]{1,80}$/.test(img)) out[id] = img;
  }
  return out;
}
export const isBaseBeast = id => CATALOG_BY_ID.has(id);

/* Las copias de antes guardaban el catálogo entero. Lo que está igual que de
   serie se quita (ya lo pone bestiaryOf, y en su versión nueva); lo retocado
   se queda, con el retrato de serie si no tenía otro. */
function ownBeasts(list) {
  return (Array.isArray(list) ? list : [])
    .filter(b => b && (b.custom || !CATALOG_BY_ID.has(b.id)))
    .map(b => {
      const base = CATALOG_BY_ID.get(b.id);
      return normalizeBeast(base && !b.avatarId ? { ...b, avatarId: base.avatarId } : b);
    });
}

/* ---------- Mapas ---------- */
/* Tope de casillas. Un plano bajado de internet con su cuadrícula fina puede
   pasar de cien casillas por lado. */
export const MAX_COLS = 150, MAX_ROWS = 150;

const MAP_DEFAULTS = {
  id: "", name: "Mazmorra", imageId: "", imageW: 0, imageH: 0,
  lockRatio: true, cols: 28, rows: 18, grid: true,
  radius: 5, remember: true,
  camera: "follow", followSpan: 18, partyZoom: 1,
  roomCamera: true,     // al entrar la party en una sala, la cámara la encuadra entera
  explored: [], edges: {}, notes: "",
  /* Nuevo en 2.1 */
  dark: false,          // si está a oscuras, solo se ve lo que alumbran las antorchas
  diagonals: "5e",      // "5e" (cada diagonal 5 pies) o "alt" (5-10-5)
  feet: 5,              // pies por casilla
  cells: {},            // casillas pintadas: niebla, oscuridad o luz fija
  shapes: [],           // plantillas de área puestas en el tablero
  pins: [],             // chinchetas con nota
  sounds: [],           // sonido ambiente: ver normalizeSound
  portals: [],          // accesos a otros mapas
  playerZoom: true,     // dejar que los jugadores se acerquen
  /* Dónde cae la cuadrícula dibujada en la imagen, en píxeles de la imagen:
     la casilla (0,0) empieza en (x, y) y mide w × h. Sin esto (null), la
     imagen se estira para llenar columnas × filas, como siempre. */
  imgGrid: null,
  /* Muros libres: trazos que no siguen la cuadrícula (una sala redonda, una
     cueva, un edificio girado). Puntos en casillas, con decimales, y el mismo
     tipo que un borde: muro, puerta, puerta abierta o ventana. Se comportan
     igual que los muros de la cuadrícula. */
  walls: [],
  /* Lo que se mueve en el plano (agua, marea, fuego, niebla, humo), sacado
     de la forja. Solo se ve: no cuenta para la vista ni para moverse. */
  fx: [],
  animate: true,        // el DM puede pararlo para todos
  /* La hora y el tiempo de la escena (día, noche, lluvia, tormenta, niebla,
     nieve, incendio, volcán; el mar en calma o en temporal). Solo se ve. */
  atmos: null
};
export function normalizeMap(raw = {}) {
  const m = { ...MAP_DEFAULTS, ...raw };
  m.id = safeId(raw.id);
  m.name = String(m.name || "Mazmorra");
  m.imageId = safeRef(m.imageId);
  m.cols = clamp(Math.trunc(num(m.cols, 28)), 5, MAX_COLS);
  m.rows = clamp(Math.trunc(num(m.rows, 18)), 5, MAX_ROWS);
  m.radius = clamp(Math.trunc(num(m.radius, 5)), 1, 40);
  m.followSpan = clamp(Math.trunc(num(m.followSpan, 18)), 4, 60);
  m.partyZoom = clamp(num(m.partyZoom, 1), 1, 8);
  m.imageW = Math.max(0, Math.trunc(num(m.imageW)));
  m.imageH = Math.max(0, Math.trunc(num(m.imageH)));
  m.lockRatio = m.lockRatio !== false;
  m.imgGrid = normalizeImgGrid(m.imgGrid);
  m.walls = Array.isArray(m.walls) ? m.walls.map(normalizeWall).filter(w => w.points.length > 1).slice(0, MAX_WALLS) : [];
  m.fx = normalizeFx(m.fx);
  m.animate = m.animate !== false;
  m.atmos = normalizeAtmos(m.atmos);
  m.grid = m.grid !== false;
  m.remember = m.remember !== false;
  m.camera = m.camera === "follow" ? "follow" : "full";
  m.roomCamera = !!m.roomCamera;
  m.explored = Array.isArray(m.explored) ? m.explored.filter(k => typeof k === "string") : [];
  m.dark = !!m.dark;
  m.playerZoom = m.playerZoom !== false;
  m.feet = clamp(Math.trunc(num(m.feet, 5)), 1, 100);
  m.diagonals = m.diagonals === "alt" ? "alt" : "5e";
  m.cells = m.cells && typeof m.cells === "object" && !Array.isArray(m.cells) ? { ...m.cells } : {};
  m.shapes = Array.isArray(m.shapes) ? m.shapes.map(normalizeShape).slice(0, 40) : [];
  m.pins = Array.isArray(m.pins) ? m.pins.map(normalizePin).slice(0, 60) : [];
  m.sounds = Array.isArray(m.sounds) ? m.sounds.map(normalizeSound).slice(0, 40) : [];
  m.portals = Array.isArray(m.portals) ? m.portals.map(normalizePortal).slice(0, 40) : [];
  m.edges = m.edges && typeof m.edges === "object" && !Array.isArray(m.edges) ? { ...m.edges } : {};
  /* Capas por casilla que pinta el DM:
     rough  terreno difícil (cuesta el doble de movimiento)
     rooms  salas que se revelan enteras al entrar
     vis    «show» se ve siempre, «hide» no se ve nunca */
  const layer = v => v && typeof v === "object" && !Array.isArray(v) ? { ...v } : {};
  m.rough = layer(m.rough);
  m.rooms = layer(m.rooms);
  m.vis = layer(m.vis);
  m.drawings = Array.isArray(m.drawings) ? m.drawings.map(normalizeDrawing).filter(d => d.points.length > 1).slice(-150) : [];
  return m;
}

export const MAX_WALLS = 800;
export function normalizeWall(raw = {}) {
  const pts = Array.isArray(raw.points) ? raw.points : [];
  return {
    id: raw.id || uid(),
    type: ["wall", "door", "doorOpen", "window"].includes(raw.type) ? raw.type : "wall",
    points: pts.slice(0, 400)
      .filter(p => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1]))
      .map(p => [Math.round(+p[0] * 100) / 100, Math.round(+p[1] * 100) / 100])
  };
}

export function normalizeImgGrid(g) {
  if (!g || typeof g !== "object") return null;
  const w = num(g.w), h = num(g.h);
  if (!(w >= 2 && h >= 2)) return null;
  const r = v => Math.round(num(v) * 1000) / 1000;
  return { x: r(g.x), y: r(g.y), w: r(w), h: r(h) };
}

/* Un trazo a mano alzada sobre el plano. Los puntos van en casillas (con
   decimales), así el dibujo sigue en su sitio aunque cambie el zoom. */
export function normalizeDrawing(raw = {}) {
  const pts = Array.isArray(raw.points) ? raw.points : [];
  return {
    id: raw.id || uid(),
    points: pts.slice(0, 800)
      .filter(p => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1]))
      .map(p => [Math.round(+p[0] * 100) / 100, Math.round(+p[1] * 100) / 100]),
    color: /^#[0-9a-f]{3,8}$/i.test(String(raw.color || "")) ? raw.color : "#e0bd76",
    width: clamp(num(raw.width, 0.08), 0.02, 0.6),        // grosor, en casillas
    party: raw.party !== false,
    by: String(raw.by || "").slice(0, 24),
    byId: String(raw.byId || "")
  };
}

/* Lo que se puede pintar sobre una casilla y qué le hace a la vista:

   niebla     estorba: ver a través de ella cuesta el triple, así que el alcance
              de la vista se desploma dentro de un banco de niebla o de humo.
   oscuridad  tapa: no se ve a través, solo la casilla de al lado. Sirve para
              humo denso, una zarza cerrada o un conjuro de oscuridad.
   luz        alumbra siempre: un brasero o una antorcha de pared, que se ve
              aunque el mapa esté a oscuras y nadie lleve fuego encima. */
export const CELL_KINDS = [
  ["fog", "Niebla", "Ver a través cuesta el triple"],
  ["dark", "Oscuridad", "No se ve a través"],
  ["lit", "Luz fija", "Alumbrada siempre"]
];
export const SIGHT_COST = { fog: 3, dark: Infinity, lit: 1 };

export function normalizeShape(raw = {}) {
  return {
    id: raw.id || uid(),
    kind: SHAPE_KINDS.includes(raw.kind) ? raw.kind : "circle",
    x: num(raw.x), y: num(raw.y),           // origen, en casillas (con decimales)
    size: clamp(num(raw.size, 20), 1, 300),  // radio o longitud en pies
    width: clamp(num(raw.width, 5), 1, 60),  // ancho de la línea, en pies
    angle: num(raw.angle),                   // dirección en radianes
    color: /^#[0-9a-f]{6}$/i.test(String(raw.color || "")) ? String(raw.color) : "#8878d8",
    label: String(raw.label || "").slice(0, 40),
    party: raw.party !== false,              // ¿la ve la party?
    /* Formas a medida */
    coneAngle: clamp(num(raw.coneAngle, 60), 10, 360),   // abertura del cono, en grados
    inner: clamp(num(raw.inner, 0), 0, 300),             // radio de dentro del anillo, en pies
    points: (Array.isArray(raw.points) ? raw.points : []).slice(0, 40)   // polígono: casillas respecto al origen
      .filter(p => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1]))
      .map(p => [Math.round(+p[0] * 100) / 100, Math.round(+p[1] * 100) / 100])
  };
}
/* Sonido ambiente en el mapa (sound-core.js explica cómo se oye) */
export const SOUND_MODES = ["point", "room", "map"];
export function normalizeSound(raw = {}) {
  return {
    id: raw.id || uid(),
    x: Math.trunc(num(raw.x)), y: Math.trunc(num(raw.y)),
    name: String(raw.name || "").slice(0, 60),
    audioId: /^[\w.-]{1,64}$/.test(String(raw.audioId || "")) ? String(raw.audioId) : "",
    lib: /^[a-z0-9-]{1,40}$/.test(String(raw.lib || "")) ? String(raw.lib) : "",   // uno de la biblioteca de Mesa
    fileName: String(raw.fileName || "").slice(0, 80),
    volume: clamp(num(raw.volume, 0.7), 0, 1),
    radius: clamp(num(raw.radius, 6), 1, 60),            // alcance, en casillas
    mode: SOUND_MODES.includes(raw.mode) ? raw.mode : "point",
    falloff: raw.falloff !== false,                       // más fuerte al acercarse
    walls: raw.walls !== false,                           // las paredes lo apagan
    on: raw.on !== false
  };
}

export const PIN_KINDS = [
  ["nota", "Nota"], ["peligro", "Peligro"], ["tesoro", "Tesoro"], ["pregunta", "Algo raro"]
];
export function normalizePin(raw = {}) {
  const kind = PIN_KINDS.some(([k]) => k === raw.kind) ? raw.kind : "nota";
  return {
    id: raw.id || uid(),
    x: Math.trunc(num(raw.x)), y: Math.trunc(num(raw.y)),
    text: String(raw.text || "").slice(0, 400),
    kind,
    party: !!raw.party,                      // por defecto solo la ve el DM
    discovered: !!raw.discovered,            // la party ya la ha tenido a la vista
    seen: !!raw.seen                         // ya la ha pisado alguien
  };
}
export function normalizePortal(raw = {}) {
  return {
    id: raw.id || uid(),
    x: Math.trunc(num(raw.x)), y: Math.trunc(num(raw.y)),
    toMap: String(raw.toMap || ""),
    toX: raw.toX === null || raw.toX === undefined ? null : Math.trunc(num(raw.toX)),
    toY: raw.toY === null || raw.toY === undefined ? null : Math.trunc(num(raw.toY)),
    label: String(raw.label || "Escalera").slice(0, 40),
    auto: raw.auto !== false,                // llevar al pisarlo
    ask: raw.ask !== false                   // y preguntar antes quién cruza
  };
}

/* ---------- Sesión ---------- */
const SESSION_DEFAULTS = {
  title: "Campaña sin nombre",
  locked: false,
  activeMapId: "", focusId: "",
  combat: { on: false, round: 1, index: 0, order: [] },
  showMapToParty: true, revealAll: false, allowPlayerMove: false, showPartyHP: true,
  notes: "",
  /* Nuevo en 2.1 */
  ping: null,           // señal efímera en el mapa
  handoutId: "",        // imagen que el DM enseña a todos
  handoutText: "",
  joinQR: "",           // el QR para entrar, en la tele: "" | "wifi" | "internet"
  requests: [],         // tiradas pedidas a los jugadores
  showFoeHP: false,     // ¿enseñar a la party la vida de los enemigos?
  showMoveRange: true,  // pintar el alcance al arrastrar
  allowPlayerDraw: false,  // ¿los jugadores pueden dibujar en el mapa?
  showWallsToParty: false, // ¿la party ve los muros y las puertas dibujados?
  autoSkipDown: true,   // saltar en la iniciativa a los que están fuera de combate
  /* Nuevo en 2.20 */
  aims: [],             // quién apunta a quién (efímero): { from, to, src, secret }
  showAims: true,       // ¿la party y la tele ven a quién se apunta?
  /* Nuevo en 2.21 */
  artSet: "",           // otro conjunto de imágenes (conjuntos.js); "" son las de siempre
  creatorArt: {}        // imágenes del creador subidas por el DM: { "clase/barbaro": idDeImagen }
};

export function emptyDoc() {
  const map = normalizeMap({ name: "Mazmorra" });
  return {
    version: 7,
    chars: [],
    bestiary: [],
    portraits: {},
    faceMode: "photo",
    faceChoice: {},
    maps: [map],
    session: { ...SESSION_DEFAULTS, combat: { ...SESSION_DEFAULTS.combat, order: [] }, activeMapId: map.id },
    log: [],
    library: [],
    openBooks: [...OPEN_BOOKS],
    spellLib: []          // conjuros de la biblioteca retocados o creados por el DM
  };
}

/* ---------- Biblioteca del DM ----------
   Lo que el DM sube o escribe: un PDF (con su texto aparte, para buscar), un
   texto o Markdown, una imagen o un cuaderno que escribe él mismo. Los
   archivos viven en la carpeta de imágenes; aquí solo va la ficha del libro
   y, en los cuadernos, sus secciones. A los jugadores solo les llega lo que
   el DM les abre (openBooks, con los ids de esos libros y de los de serie). */
export const LIBRARY_KINDS = ["pdf", "text", "image", "notebook"];
export const MAX_LIBRARY = 60;
const fileRef = v => /^[\w.-]{1,80}$/.test(String(v || "")) ? String(v) : "";
export function normalizeLibraryItem(raw = {}) {
  const kind = LIBRARY_KINDS.includes(raw.kind) ? raw.kind : "notebook";
  return {
    id: /^[\w-]{1,40}$/.test(String(raw.id || "")) ? String(raw.id) : uid(),
    title: String(raw.title || "Sin título").trim().slice(0, 80) || "Sin título",
    kind,
    fileId: fileRef(raw.fileId),
    textId: fileRef(raw.textId),
    fileName: String(raw.fileName || "").slice(0, 120),
    pages: clamp(Math.trunc(num(raw.pages)), 0, 5000),
    color: /^#[0-9a-f]{6}$/i.test(String(raw.color || "")) ? raw.color : "#6b3a2a",
    addedAt: num(raw.addedAt, Date.now()),
    sections: kind === "notebook" && Array.isArray(raw.sections)
      ? raw.sections.slice(0, 80).map(x => ({
          id: /^[\w-]{1,40}$/.test(String(x && x.id || "")) ? String(x.id) : uid(),
          title: String((x && x.title) || "Sección").slice(0, 80),
          text: String((x && x.text) || "").slice(0, 20000)
        }))
      : []
  };
}

/* De entrada, el SRD oficial y nada más */
export const OPEN_BOOKS = ["b-srd"];
export const bookId = v => /^[\w-]{1,40}$/.test(String(v || "")) ? String(v) : "";
const normalizeOpenBooks = raw => Array.isArray(raw) ? [...new Set(raw.map(bookId).filter(Boolean))].slice(0, 100) : [...OPEN_BOOKS];

/* La primera aparición conserva el id: las referencias ya apuntan a ella. */
function dedupeIds(list) {
  const seen = new Set();
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    if (typeof item.id !== "string" || !item.id || seen.has(item.id)) {
      let id = uid();
      while (seen.has(id)) id = uid();
      item.id = id;
    }
    seen.add(item.id);
  }
  return list;
}

/* El registro guardado de antes (o importado) puede traer entradas que la
   mesa de hoy ya no produce: sin esto, una sola entrada rara rompe el pintado
   en cada repintado. Se conserva lo que la interfaz lee y nada más. */
const LOG_KINDS = ["roll", "chat", "event", "attack", "note"];
const FX_KINDS = ["melee", "shot", "area", "heal", "temp", "sleep", "buff"];
function normalizeLogFx(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !FX_KINDS.includes(raw.k)) return null;
  const str = (v, n) => typeof v === "string" ? v.slice(0, n)
    : typeof v === "number" && Number.isFinite(v) ? String(v).slice(0, n) : "";
  const fx = {
    k: raw.k,
    from: str(raw.from, 80),
    to: (Array.isArray(raw.to) ? raw.to : []).slice(0, 20)
      .filter(x => x && typeof x === "object" && !Array.isArray(x) && str(x.id, 80))
      .map(x => ({ id: str(x.id, 80),
        ...("hit" in x ? { hit: !!x.hit } : {}),
        ...("crit" in x ? { crit: !!x.crit } : {}) }))
  };
  if (typeof raw.t === "string" && raw.t) fx.t = raw.t.slice(0, 80);
  if (Number.isFinite(Number(raw.m)) && typeof raw.m === "number") fx.m = Math.trunc(raw.m);
  if (["circle", "cone", "line", "square"].includes(raw.s)) fx.s = raw.s;
  if (typeof raw.z === "number" && Number.isFinite(raw.z)) fx.z = clamp(Math.trunc(raw.z), 0, 60);
  if ("wave" in raw) fx.wave = !!raw.wave;
  return fx;
}
function normalizeLogEntry(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const str = (v, n) => typeof v === "string" ? v.slice(0, n)
    : typeof v === "number" && Number.isFinite(v) ? String(v).slice(0, n) : "";
  const list = (v, n, size) => (Array.isArray(v) ? v : v == null ? [] : [v])
    .map(x => str(x, size)).filter(Boolean).slice(0, n);
  const kind = LOG_KINDS.includes(raw.kind) ? raw.kind
    : str(raw.text, 1) ? "event"
    : raw.label || raw.formula || "total" in raw ? "roll" : "event";
  const ts = typeof raw.ts === "number" || typeof raw.ts === "string" ? Number(raw.ts) : NaN;
  const out = {
    id: str(raw.id, 80) || uid(),
    ts: Number.isFinite(ts) ? Math.trunc(ts) : 0,
    actor: str(raw.actor, 200),
    kind
  };
  for (const [k, n] of [["text", 4000], ["label", 400], ["formula", 200], ["detail", 2000]]) {
    const v = str(raw[k], n);
    if (v) out[k] = v;
  }
  if (["adv", "dis", "normal"].includes(raw.mode)) out.mode = raw.mode;
  if ("total" in raw) out.total = Number.isFinite(Number(raw.total)) && typeof raw.total !== "boolean"
    ? Math.trunc(Number(raw.total)) : 0;
  for (const k of ["crit", "fumble", "secret", "private"]) if (k in raw) out[k] = !!raw[k];
  if (["dm", "player", "screen"].includes(raw.by)) out.by = raw.by;
  for (const k of ["byClient", "from"]) { const v = str(raw[k], 80); if (v) out[k] = v; }
  if ("to" in raw || kind === "chat" || raw.private) out.to = list(raw.to, 12, 80);
  if ("names" in raw || kind === "chat" || raw.private) out.names = list(raw.names, 12, 200);
  const dice = cleanDice(raw.dice);
  if (dice.length) out.dice = dice;
  const fx = normalizeLogFx(raw.fx);
  if (fx) out.fx = fx;
  return out;
}
const normalizeLog = raw => dedupeIds(
  (Array.isArray(raw) ? raw.slice(-150) : []).map(normalizeLogEntry).filter(Boolean));

/* Acepta lo nuevo y también las copias de la versión anterior:
   { party, bestiary, maps, activeMapId } o directamente un array de fichas. */
export function migrate(raw) {
  const src = Array.isArray(raw) ? { party: raw } : (raw && typeof raw === "object" ? raw : {});
  const chars = (Array.isArray(src.chars) ? src.chars : Array.isArray(src.party) ? src.party : []).map(old => {
    const c = { ...old };
    if (old && old.hiddenFromParty !== undefined) c.hidden = old.hiddenFromParty;
    if (old && old.themeColor && !c.color) c.color = old.themeColor;
    if (old && (old.slots1 !== undefined || old.spellSlots1 !== undefined)) {
      c.slots = []; c.slotsUsed = [];
      for (let i = 1; i <= 9; i++) {
        c.slots.push(num(old["slots" + i] ?? old["spellSlots" + i]));
        c.slotsUsed.push(num(old["slotsUsed" + i]));
      }
    }
    if (old && old.resourceName) c.resources = [{ name: old.resourceName, uses: num(old.resourceUses), max: num(old.resourceMax || old.resourceUses) }];
    /* Los monstruos de serie ya en la mesa estrenan retrato */
    const base = old && old.kind === "monster" && CATALOG_BY_ID.get(old.monsterKey);
    /* …con la cara que el DM haya elegido para esa criatura: foto o icono */
    if (base && isStockAvatar(c.avatarId)) c.avatarId = faceWanted(src, base.id) === "icon" && base.iconId ? base.iconId : base.avatarId;
    return normalizeChar(c);
  });

  dedupeIds(chars);
  const maps = dedupeIds((Array.isArray(src.maps) && src.maps.length ? src.maps : [src.map || {}]).map(normalizeMap));
  const session = {
    ...SESSION_DEFAULTS,
    ...(src.session || {}),
    combat: { ...SESSION_DEFAULTS.combat, ...((src.session && src.session.combat) || src.combat || {}) }
  };
  session.combat = { on: false, round: 1, index: 0, order: [], ...session.combat };
  session.combat.order = Array.isArray(session.combat.order)
    ? [...new Set(session.combat.order)]
    : [];
  session.requests = Array.isArray(session.requests) ? session.requests : [];
  session.ping = null;
  session.handoutId = safeRef(session.handoutId);
  session.aims = [];
  session.creatorArt = Object.fromEntries(Object.entries(session.creatorArt && typeof session.creatorArt === "object" ? session.creatorArt : {})
    .filter(([k, v]) => /^(clase|especie|trasfondo)\/[a-z0-9_-]{1,40}$/.test(k) && typeof v === "string" && v.length < 200));
  session.artSet = artSetOK(session.artSet);
  if (!maps.some(m => m.id === session.activeMapId)) session.activeMapId = maps[0].id;
  if (src.activeMapId && maps.some(m => m.id === src.activeMapId)) session.activeMapId = src.activeMapId;
  chars.forEach(c => { if (c.mx !== null && !maps.some(m => m.id === c.mapId)) c.mapId = session.activeMapId; });

  return {
    version: 7,
    chars,
    bestiary: dedupeIds(ownBeasts(src.bestiary)),
    portraits: normalizePortraits(src.portraits),
    faceMode: src.faceMode === "icon" ? "icon" : "photo",
    faceChoice: normalizeFaceChoice(src.faceChoice),
    maps,
    session,
    log: normalizeLog(src.log),
    library: Array.isArray(src.library) ? dedupeIds(src.library.slice(0, MAX_LIBRARY).map(normalizeLibraryItem)) : [],
    openBooks: normalizeOpenBooks(src.openBooks),
    spellLib: Array.isArray(src.spellLib) ? dedupeIds(src.spellLib.slice(0, 400).map(normalizeSpell)) : []
  };
}

/* ---------- Utilidades de combate ---------- */
export const XP_BUDGET = {   // umbrales por personaje y nivel (fácil, media, difícil, mortal)
  1: [25, 50, 75, 100], 2: [50, 100, 150, 200], 3: [75, 150, 225, 400], 4: [125, 250, 375, 500],
  5: [250, 500, 750, 1100], 6: [300, 600, 900, 1400], 7: [350, 750, 1100, 1700], 8: [450, 900, 1400, 2100],
  9: [550, 1100, 1600, 2400], 10: [600, 1200, 1900, 2800], 11: [800, 1600, 2400, 3600], 12: [1000, 2000, 3000, 4500],
  13: [1100, 2200, 3400, 5100], 14: [1250, 2500, 3800, 5700], 15: [1400, 2800, 4300, 6400], 16: [1600, 3200, 4800, 7200],
  17: [2000, 3900, 5900, 8800], 18: [2100, 4200, 6300, 9500], 19: [2400, 4900, 7300, 10900], 20: [2800, 5700, 8500, 12700]
};
export const MULTIPLIERS = [[1, 1], [2, 1.5], [3, 2], [7, 2.5], [11, 3], [15, 4]];
export function encounterDifficulty(pcs, monsters) {
  const alive = monsters.filter(m => m.hp > 0);
  if (!alive.length || !pcs.length) return null;
  const raw = alive.reduce((s, m) => s + num(m.xp), 0);
  const mult = [...MULTIPLIERS].reverse().find(([n]) => alive.length >= n)[1];
  const adjusted = Math.round(raw * mult);
  const budget = pcs.reduce((acc, p) => {
    const t = XP_BUDGET[clamp(p.level, 1, 20)];
    return acc.map((v, i) => v + t[i]);
  }, [0, 0, 0, 0]);
  const labels = ["trivial", "fácil", "media", "difícil", "mortal"];
  let i = 0;
  while (i < 4 && adjusted >= budget[i]) i++;
  return { raw, adjusted, label: labels[i], budget };
}
