/* Creador de personajes paso a paso, como el de D&D Beyond: clase, especie,
   trasfondo, características, conjuros, equipo y ficha. Cada paso explica qué
   falta antes de dejar seguir, y al final la ficha sale completa: vida, CA,
   ataques, equipo, rasgos y conjuros de su nivel. Las reglas y las cuentas
   viven en creador-datos.js; aquí solo se elige. */

import { esc, toast, shrinkImage, imgURL, sceneHTML, restScene, initials, confirmBox, el, overlayHost, trapFocus } from "./util.js";
import { SKILLS, normalizeChar, modOf, uid } from "./schema.js";
import { SPELL_LIBRARY } from "./spells.js";
import { op, uploadImage, store } from "./net.js";
import { reachableCells, fits } from "./los.js";
import { icon, withIcon } from "./icons.js";
import { spellChips, chipsHTML } from "./chips.js";
import { loadCreatorArt, artSrc, uploadedArt, isCutout, cardFrame, probeCutout } from "./creador-arte.js";
import { translateLine } from "./i18n.js";
import { CLASSES, SPECIES, BACKGROUNDS, ORIGIN_FEATS, STANDARD_ARRAY, POINT_COST, POINTS, ALIGNMENTS,
  ABIL_KEYS, finalScores, armorClass, buildCharacter, randomChoice, randomName, bestBoost, kitOf,
  MAX_LEVEL, asiLevels, subclassOf, classFeaturesUpTo, speciesTraits, classOptions, pickedOptions, skillPicks, expertiseOf,
  speciesFeat, originFeatsOf, featSpells, featSpellOptions, speciesSkillPicks, fixedSpells, fillSpells, relevelSpells, spellFits, spellPicks, spellOptions, featsAtLevel, featOf } from "./creador-datos.js";

const ABIL = { str: "Fuerza", dex: "Destreza", con: "Constitución", int: "Inteligencia", wis: "Sabiduría", cha: "Carisma" };
const ABBR = { str: "FUE", dex: "DES", con: "CON", int: "INT", wis: "SAB", cha: "CAR" };
const skillName = id => (SKILLS.find(s => s[0] === id) || [id, id])[1];
const sign = n => (n >= 0 ? "+" : "") + n;
const listJoin = l => l.length > 1 ? l.slice(0, -1).join(", ") + " <span>y</span> " + l[l.length - 1] : l.join("");
const STEP_NAMES = { inicio: "Inicio", clase: "Clase", especie: "Especie", caracteristicas: "Características", trasfondo: "Trasfondo", conjuros: "Conjuros", equipo: "Equipo", ficha: "Resumen" };
const METHODS = [["estandar", "Serie estándar"], ["puntos", "Compra de puntos"], ["dados", "Tirar dados"], ["mano", "A mano"]];
/* La silueta va de máscara sobre un color vivo. La ruta, absoluta: dentro de una
   variable CSS, una relativa se resolvería desde la hoja de estilos */
const glyph = id => `<span class="bd-glyph" style="--glyph:url('${new URL(`art/creador/${id}.svg`, location.href).href}')"></span>`;
/* Clase, especie o trasfondo: en el código, «class», «species» y «bg»; sus
   imágenes van en carpetas con el nombre en castellano */
const KIND = { class: "clase", species: "especie", bg: "trasfondo" };
const LISTS = { class: CLASSES, species: SPECIES, bg: BACKGROUNDS };
/* Los trasfondos no traen color ni silueta: un tono y un icono para cada uno */
const BG_LOOK = { acolito: ["#c9a85a", "sparkle"], artesano: ["#b07a3a", "brush"], charlatan: ["#a04a7a", "wand"], criminal: ["#6f7a8c", "key"],
  animador: ["#c0603a", "music"], granjero: ["#7a9a4a", "drop"], guardia: ["#5a7a9a", "shield"], guia: ["#4f8a6a", "route"],
  ermitano: ["#8a7a4a", "moon"], mercader: ["#b0903a", "star"], noble: ["#a08a3a", "crown"], sabio: ["#5a7ec0", "book"],
  marinero: ["#3a7aa0", "globe"], escriba: ["#8a6a4a", "note"], soldado: ["#a0563c", "swords"], vagabundo: ["#7a6a8a", "boot"], propio: ["#8a7a5a", "pencil"] };
/* Especies sin silueta propia: la de una parecida, por si la foto no carga */
const GLYPH_ALIAS = { goliat: "semiorco", orco: "semiorco" };
/* Lo que enseña cada hueco de la portada mientras no se elige: una escena en
   3D (tools/creador) que se mueve al señalarla */
const sample = name => `<span class="bd-sample">${sceneHTML(name)}</span>`;
const toneOf = (kind, x) => x.tone || (BG_LOOK[x.id] || ["#8a7a5a"])[0];
const SOURCE = "Manual del Jugador";
/* El marco de la carta, para que coincida con el borde de la tarjeta (mesa.css) */
const frameVars = ([left, width]) => `--fl:${left.toFixed(4)};--fw:${width.toFixed(4)}`;
/* La imagen de una tarjeta: la foto si la hay; debajo, siempre, la
   ilustración de serie (sale si no hay foto o si no carga) */
const photo = (kind, x, extra = "") => {
  const src = artSrc(KIND[kind], x.id);
  const art = kind === "bg" ? `<span class="bd-art-icon">${icon((BG_LOOK[x.id] || [])[1] || "scroll", 56)}</span>` : glyph(GLYPH_ALIAS[x.id] || x.id);
  if (!src) return `<span class="bd-art bd-photo ${extra}" style="--tone:${toneOf(kind, x)}">${art}</span>`;
  /* El brillo va recortado con la propia imagen: en una figura sin fondo,
     solo reluce la figura. La ruta, absoluta (va dentro de una variable CSS) */
  const abs = new URL(src, location.href).href.replace(/['"()\\\s]/g, encodeURIComponent);
  const frame = cardFrame(src);
  return `<span class="bd-art bd-photo has-img ${isCutout(src) ? "cut" : ""} ${frame ? "framed" : ""} ${src.includes("/conjuntos/") ? "alt" : ""} ${extra}" style="--tone:${toneOf(kind, x)}${frame ? ";" + frameVars(frame) : ""}">${art}<img src="${esc(src)}" alt="" loading="lazy" decoding="async"><span class="bd-foil" style="--src:url('${abs}')"></span></span>`;
};
const fold = t => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/* Un hueco libre junto a la party en el mapa activo, para que el DM vea al
   personaje nuevo en la mesa nada más crearlo */
export function spotFor(c) {
  const doc = store.doc;
  const map = doc && doc.maps.find(m => m.id === doc.session.activeMapId);
  if (!map) return null;
  const party = doc.chars.filter(x => x.mapId === map.id && x.mx !== null && x.kind === "pc" && x.hp > 0);
  const start = party.length ? { x: party[0].mx, y: party[0].my } : { x: Math.floor(map.cols / 2), y: Math.floor(map.rows / 2) };
  const cells = [...reachableCells(map, start, 0, { budgetSquares: 14 }).entries()].sort((a, b) => a[1] - b[1]);
  for (const [k] of cells) {
    const [x, y] = k.split(",").map(Number);
    if (!fits(map, doc.chars, c, x, y)) return { mapId: map.id, mx: x, my: y };
  }
  return null;
}

/* Al azar y directo a la mesa (el DM, con su ficha ya en el mapa) */
export function quickRandom({ place = false } = {}) {
  const fresh = normalizeChar({ ...buildCharacter(randomChoice().choice), id: uid() });
  const spot = place && spotFor(fresh);
  op("char.add", { char: spot ? { ...fresh, ...spot } : fresh });
  toast(`${fresh.name} se sienta a la mesa`, "good");
  return fresh;
}

export function openBuilder({ onManual, onCreate, place = false } = {}) {
  if (document.querySelector(".builder-back")) return;   // ya hay uno abierto
  const st = {
    step: "inicio", seen: new Set(["inicio", "clase"]), pick: null, suggest: [],
    classId: "", classSkills: [], speciesId: "", extraSkills: [], feat: "", magic: {},
    /* Lo elegido a mano; vacío, lo recomendado: opts (orden divina, linaje,
       invocaciones…), boost (mejoras del trasfondo), expertise y kit */
    opts: {}, boost: null, expertise: null, kit: "",
    method: "estandar", assign: {}, points: Object.fromEntries(ABIL_KEYS.map(k => [k, 8])), rolls: [], manual: Object.fromEntries(ABIL_KEYS.map(k => [k, 10])),
    bgId: "", bgSkills: [], spells: [], spellsFor: "",
    level: 1, asi: [], subclass: "",
    name: "", alignment: "", color: "", avatarId: "", player: ""
  };
  /* Al hacerlo al azar, lo que no decide el azar vuelve a lo recomendado */
  const UNSET = { asi: [], subclass: "", boost: null, expertise: null, kit: "", feat: "", magic: {} };
  const cls = () => CLASSES.find(c => c.id === st.classId);
  const sp = () => SPECIES.find(s => s.id === st.speciesId);
  const bg = () => BACKGROUNDS.find(b => b.id === st.bgId);
  /* Lo que ya da la clase o la especie; si el trasfondo repite alguna, se
     elige otra a cambio, como manda el reglamento */
  const owned = () => [...st.classSkills, ...st.extraSkills, ...((sp() && sp().skills) || [])];
  const repeated = () => {
    const b = bg(), spSkills = (sp() && sp().skills) || [];
    return [...spSkills.filter(k => st.classSkills.includes(k)), ...(b ? b.skills.filter(k => owned().includes(k)) : [])];
  };
  const bgPicks = () => { const b = bg(); return b ? (b.free || 0) + repeated().length : 0; };
  const classPicks = () => skillPicks(cls(), st.level, st.subclass);
  const extraPicks = () => speciesSkillPicks(sp(), st.feat);
  const mySkills = () => [...new Set([...owned(), ...st.bgSkills, ...(bg() ? bg().skills : [])])];
  const steps = () => ["inicio", "clase", "especie", "trasfondo", "caracteristicas", ...(cls() && cls().caster ? ["conjuros"] : []), "equipo", "ficha"];

  /* Puntuaciones base según el método elegido */
  const base = () => {
    if (st.method === "puntos") return { ...st.points };
    if (st.method === "mano") return { ...st.manual };
    const pool = st.method === "dados" ? st.rolls : STANDARD_ARRAY;
    return Object.fromEntries(ABIL_KEYS.map(k => [k, st.assign[k] !== undefined ? pool[st.assign[k]] : undefined]));
  };
  const spent = () => ABIL_KEYS.reduce((s, k) => s + POINT_COST[st.points[k]], 0);
  const boost = () => st.boost || (bg() ? bestBoost(cls(), bg()) : []);
  const choice = () => ({ name: st.name, classId: st.classId, speciesId: st.speciesId, bgId: st.bgId, base: base(), boost: st.boost || undefined,
    skills: [...st.classSkills, ...st.bgSkills, ...st.extraSkills], spells: st.spells, alignment: st.alignment,
    color: st.color, avatarId: st.avatarId, player: st.player, level: st.level, asi: asiPairs(), subclass: st.subclass,
    opts: st.opts, expertise: st.expertise || undefined, kit: st.kit, feat: st.feat, magic: st.magic });
  /* Una mejora por cada nivel que la da: por defecto, a lo que más pide la clase */
  const asiPairs = () => { const c = cls(); return c ? asiLevels(c, st.level).map((_, i) => st.asi[i] || [c.primary[0], c.primary[0]]) : []; };
  const picks = () => { const c = cls(); return c ? spellPicks(c, st.level, st.opts) : 0; };
  const options = () => { const c = cls(); return c ? spellOptions(c, st.level, st.opts) : []; };
  const fixed = (level = st.level) => { const c = cls(); return c ? fixedSpells(c, sp(), level, { ...st, feats: originFeatsOf(sp(), bg(), st.feat) }) : []; };
  /* Al cambiar de clase, de nivel o de elecciones, los conjuros que ya no caben
     se quitan, y el que pasa a tenerse siempre deja su hueco a otro; con
     «fresh», se empieza de cero con los recomendados */
  const fitSpells = (fresh = false) => {
    const c = cls();
    if (!c || !c.caster) { st.spells = []; return; }
    const given = fixed(), full = fillSpells(c, st.level, { opts: st.opts, fixed: given, keep: fresh ? [] : st.spells });
    st.spells = fresh || st.spells.some(id => given.includes(id)) ? full : full.filter(id => st.spells.includes(id));
  };
  /* Otro nivel: lo que estaba completo sigue completo, sin tocar lo elegido */
  const setLevel = level => {
    const c = cls(), from = st.level, whole = c && st.classSkills.length >= classPicks();
    st.level = level;
    if (!c) return;
    st.classSkills = st.classSkills.slice(0, classPicks());
    if (whole) st.classSkills = [...st.classSkills, ...c.from.filter(k => !mySkills().includes(k))].slice(0, classPicks());
    st.spells = relevelSpells(c, st.spells, from, level, { opts: st.opts, fixed });
  };
  /* Tras tocar algo de lo que dependen otras elecciones */
  const refit = () => {
    if (cls()) st.classSkills = st.classSkills.slice(0, classPicks());
    if (sp()) st.extraSkills = st.extraSkills.slice(0, extraPicks());
    fitSpells(st.spells.length === 0);
  };

  /* Qué falta en cada paso (vacío: se puede seguir) */
  const missing = step => {
    const c = cls(), s = sp();
    if (step === "clase") {
      if (!c) return "Elige una clase";
      const n = classPicks() - st.classSkills.length;
      if (n > 0) return `Elige ${n} habilidad${n > 1 ? "es" : ""} más de tu clase`;
    }
    if (step === "especie") {
      if (!s) return "Elige una especie";
      const n = extraPicks() - st.extraSkills.length;
      if (n > 0) return `Elige ${n} habilidad${n > 1 ? "es" : ""} más de tu especie`;
    }
    if (step === "caracteristicas") {
      const b = base();
      if (st.method === "dados" && st.rolls.length < 6) return "Tira los dados para tener tus seis puntuaciones";
      if (st.method === "puntos" && spent() > POINTS) return `Te has pasado: ${spent()} de ${POINTS} puntos`;
      if (ABIL_KEYS.some(k => b[k] === undefined)) return "Asigna una puntuación a cada característica";
      if (st.method === "mano" && ABIL_KEYS.some(k => b[k] < 3 || b[k] > 18)) return "A mano, cada puntuación va de 3 a 18";
    }
    if (step === "trasfondo") {
      if (!bg()) return "Elige un trasfondo";
      const n = bgPicks() - st.bgSkills.length;
      if (n > 0) return `Elige ${n} habilidad${n > 1 ? "es" : ""} más de tu trasfondo`;
    }
    if (step === "conjuros" && c && c.caster && st.spells.length < 1) return "Elige al menos un conjuro";
    if (step === "ficha" && !st.name.trim()) return "Ponle nombre a tu personaje";
    return "";
  };

  /* ---------- Pasos ---------- */
  const skillChips = (list, chosen, max, attr, locked = []) => `<div class="bd-chips">${list.map(id => {
    const on = chosen.includes(id), lock = locked.includes(id);
    return `<button type="button" class="bd-chip ${on || lock ? "on" : ""}" data-${attr}="${id}" aria-pressed="${on || lock}" ${lock || (!on && chosen.length >= max) ? "disabled" : ""}
      title="${lock ? "Ya la tienes por otro lado" : ""}">${esc(skillName(id))}</button>`;
  }).join("")}</div>`;

  /* Una elección de la clase o de la especie: chips. Lo que hace cada una sale
     debajo, entre los rasgos */
  const optionBlock = o => `<h4 class="bd-sub"><span>${esc(o.feature)}</span>${o.multi ? ` <span class="bd-count">${o.picks.length}/${o.n}</span>` : ""}</h4>
    <div class="bd-chips">${o.list.map(([id, name, text]) => {
      const on = o.picks.some(p => p[0] === id);
      return `<button type="button" class="bd-chip ${on ? "on" : ""}" data-opt="${o.id}" data-v="${id}" aria-pressed="${on}" title="${esc(text)}"
        ${!on && o.n > 1 && o.picks.length >= o.n ? "disabled" : ""}>${esc(name)}</button>`;
    }).join("")}</div>`;
  const optionBlocks = list => list.filter(o => o.list.length > 1).map(optionBlock).join("");

  const cards = (list, picked, attr) => `<div class="bd-cards" data-kind="${attr}">${list.map(x => `
    <button type="button" class="bd-card" data-${attr}="${x.id}" aria-pressed="${x.id === picked}" style="--tone:${toneOf(attr, x)}">
      ${photo(attr, x)}
      <span class="bd-card-text"><b>${esc(x.name)}</b><small>${esc(x.pitch)}</small></span>
    </button>`).join("")}</div>`;

  const hero = (kind, x, sub) => `<div class="bd-hero" style="--tone:${toneOf(kind, x)}">${photo(kind, x)}
      <div><h3>${esc(x.name)}</h3><p>${esc(x.pitch)}</p>${sub ? `<p class="bd-hero-sub">${sub}</p>` : ""}</div></div>`;

  /* ---------- La portada, como el creador rápido de D&D Beyond ----------
     El retrato, el nombre y el nivel, y tres huecos (clase, especie y trasfondo)
     que se eligen de una rejilla con imágenes. Abajo, «Crear personaje» completa
     el resto con lo más sensato y «Personalizar paso a paso» abre el creador entero. */
  const chosen = kind => kind === "class" ? cls() : kind === "species" ? sp() : bg();
  const hubWhy = () => !cls() ? "Elige una clase" : !sp() ? "Elige una especie" : !bg() ? "Elige un trasfondo" : !st.name.trim() ? "Ponle nombre a tu personaje" : "";
  const SLOT = {
    class: ["Clase", "Elegir clase", "¿Cuál es tu vocación? ¿Qué talentos tienes y cómo luchas?", "Tu vocación y tu forma de luchar"],
    species: ["Especie", "Elegir especie", "¿Quiénes son tus antepasados? ¿Qué idiomas hablan?", "Tu linaje y tus idiomas"],
    bg: ["Trasfondo", "Elegir trasfondo", "¿Cómo pasaste los años antes de lanzarte a la aventura?", "Tu vida antes de la aventura"]
  };
  const slot = kind => {
    const x = chosen(kind), [label, empty, q, brief] = SLOT[kind];   // brief: la pregunta, en el móvil
    return x ? `<button type="button" class="bd-slot filled" data-pick="${kind}" style="--tone:${toneOf(kind, x)}" aria-label="${esc(label)}: ${esc(x.name)}. Cambiar">
        ${photo(kind, x)}<span class="bd-slot-text"><small>${label}</small><b>${esc(x.name)}</b><em class="bd-source">${SOURCE}</em></span>
        <span class="bd-slot-change">${icon("pencil", 14)}<span>Cambiar</span></span></button>`
      : `<button type="button" class="bd-slot" data-pick="${kind}">${sample(KIND[kind])}<span class="bd-slot-plus">${icon("plus", 18)}</span>
        <span class="bd-slot-text"><b>${empty}</b><small>${q}</small><small class="brief">${brief}</small></span></button>`;
  };
  const levelBox = () => `<div class="bd-level bd-hub-level">
      <span class="bd-level-label"><b>Nivel inicial</b><small>Del 1 al 20.</small></span>
      <div class="bd-stepper"><button type="button" data-lv="-1" aria-label="Bajar de nivel" ${st.level <= 1 ? "disabled" : ""}>−</button>
        <b class="tnum">${st.level}</b><button type="button" data-lv="1" aria-label="Subir de nivel" ${st.level >= MAX_LEVEL ? "disabled" : ""}>+</button></div></div>`;
  const hub = () => `<div class="bd-hub">
      <div class="bd-hub-head"><h3>Prepárate. Empieza tu historia.</h3><button type="button" class="btn sm bd-random" data-random title="Un personaje entero al azar: luego puedes cambiar lo que quieras">${withIcon("dice", "Al azar", 15)}</button><p>Tu personaje es una combinación de una clase, un trasfondo y una especie.</p></div>
      <div class="bd-hub-row">
        <div class="bd-hub-portrait">
          <button type="button" class="bd-portrait" data-portrait aria-label="${st.avatarId ? "Cambiar retrato" : "Elegir retrato"}">
            ${st.avatarId ? `<img src="${imgURL(st.avatarId)}" alt="">` : cls() && artSrc("clase", cls().id) ? `<img src="${esc(artSrc("clase", cls().id))}" alt="" class="from-class">` : `${sample("retrato")}`}
            <span>${st.avatarId ? "Cambiar retrato" : "Elegir retrato"}</span></button>
          <input type="file" accept="image/*" hidden data-portrait-file>
        </div>
        <div class="bd-hub-name">
          <label class="field"><span>Elige un nombre</span><input data-f="name" value="${esc(st.name)}" placeholder="Cómo se llama tu personaje" maxlength="40"></label>
          <div class="bd-name-tools"><button type="button" class="btn sm" data-suggest>${withIcon("sparkle", "Nombres sugeridos", 15)}</button>
            ${st.suggest.map(n => `<button type="button" class="bd-chip" data-name="${esc(n)}">${esc(n)}</button>`).join("")}</div>
          ${levelBox()}
        </div>
      </div>
      <div class="bd-slots">${slot("class")}${slot("species")}${slot("bg")}</div>
    </div>`;

  /* El selector: la rejilla con buscador y, al tocar una, su ficha de detalle */
  const FACTS = {
    class: c => [["Dado de golpe", "d" + c.die], ["Característica principal", c.primary.map(k => `<span>${ABIL[k]}</span>`).join(" <span>o</span> ")],
      ["Salvaciones", c.saves.map(k => `<span>${ABIL[k]}</span>`).join(" <span>y</span> ")], ["Armaduras", esc(c.armor)],
      ["Habilidades", `Elige ${c.choose}: ${c.from.map(k => `<span>${esc(skillName(k))}</span>`).join(", ")}`]],
    species: s => [["Velocidad", s.speed + " pies"], ["Tamaño", `<span class="bd-size">${esc(s.size.toLowerCase())}</span>`], ["Visión en la oscuridad", s.vision ? `${s.vision * 5} pies` : "No"]],
    bg: b => [["Mejora de características", b.abil.map(k => `<span>${ABIL[k]}</span>`).join(", ")], ["Habilidades", b.skills.length ? b.skills.map(k => `<span>${esc(skillName(k))}</span>`).join(" <span>y</span> ") : `Eliges ${b.free}`],
      ...(b.feat ? [["Dote de origen", `<span>${esc(b.feat)}</span>`]] : []), ...(b.tool ? [["Herramienta", `<span>${esc(b.tool)}</span>`]] : [])]
  };
  const NOUN = { class: ["clase", "Elige una clase", "Buscar clase"], species: ["especie", "Elige una especie", "Buscar especie"], bg: ["trasfondo", "Elige un trasfondo", "Buscar trasfondo"] };
  const grid = () => {
    const { kind, q } = st.pick;
    /* Busca en español y en el idioma que se vea: «Wiz» encuentra al mago */
    const has = (txt, needle) => fold(txt).includes(needle) || fold(translateLine(txt)).includes(needle);
    const list = LISTS[kind].filter(x => !q || has(x.name, fold(q)) || has(x.pitch, fold(q)));
    const now = chosen(kind);
    return list.map((x, i) => `<button type="button" class="bd-card bd-pick-card" data-preview="${x.id}" aria-pressed="${!!now && now.id === x.id}" style="--tone:${toneOf(kind, x)};--i:${i}">
        ${photo(kind, x)}<span class="bd-card-text"><b>${esc(x.name)}</b><em class="bd-source">${SOURCE}</em><small>${esc(x.pitch)}</small></span></button>`).join("")
      || `<p class="bd-note">Nada con ese nombre.</p>`;
  };
  const detail = (kind, x) => {
    const isDM = store.session && store.session.role === "dm";
    const rows = l => l.map(f => [f.name, f.text]);
    const list = kind === "class" ? rows(classFeaturesUpTo(x, 1)) : kind === "species" ? rows(speciesTraits(x)) : x.feat ? [[x.feat, ORIGIN_FEATS[x.feat] || ""]] : [];
    return `<div class="bd-detail-page${kind === "class" ? "" : " wide"}" data-kind="${kind}" style="--tone:${toneOf(kind, x)}">
      <div class="bd-detail-art">${photo(kind, x, "big")}
        ${isDM ? `<div class="bd-art-tools"><button type="button" class="btn sm" data-art>${withIcon("image", "Cambiar la imagen", 14)}</button>
          ${uploadedArt(KIND[kind], x.id) ? `<button type="button" class="btn sm ghost" data-art-clear>Quitar</button>` : ""}
          <input type="file" accept="image/*" hidden data-art-file></div>` : ""}</div>
      <div class="bd-detail-text">
        <p class="bd-kicker"><span>${esc(NOUN[kind][0])}</span> · <em class="bd-source">${SOURCE}</em></p>
        <h3>${esc(x.name)}</h3><p class="bd-lead">${esc(x.pitch)}</p>
        ${facts(FACTS[kind](x))}
        ${list.length ? `<h4 class="bd-sub">${kind === "class" ? "Rasgos de nivel 1" : kind === "bg" ? "Dote de origen" : "Rasgos"}</h4>${traitList(list)}` : ""}
        <div class="bd-detail-go">
          <button type="button" class="btn primary" data-choose>${withIcon("check", `Elegir ${x.name}`, 16)}</button>
          <button type="button" class="btn" data-preview="">${withIcon("prev", "Volver a la lista", 15)}</button>
        </div>
      </div></div>`;
  };
  const picker = () => {
    const { kind, id } = st.pick;
    const x = id && LISTS[kind].find(y => y.id === id);
    return `<div class="bd-picker">
      <div class="bd-picker-head">
        <button type="button" class="btn sm" data-unpick>${withIcon("prev", "Volver", 15)}</button>
        <h3>${NOUN[kind][1]}</h3>
        ${x ? "" : `<label class="bd-pick-search">${icon("search", 16)}<input type="search" data-pickq value="${esc(st.pick.q || "")}" placeholder="${NOUN[kind][2]}" aria-label="${NOUN[kind][2]}"></label>`}
      </div>
      ${x ? detail(kind, x) : `<div class="bd-cards bd-pick-grid" data-kind="${kind}">${grid()}</div>`}
    </div>`;
  };
  /* Elegir desde la portada hace lo mismo que en el paso a paso */
  const choose = (kind, id) => {
    if (kind === "class" && id !== st.classId) {
      Object.assign(st, { classId: id, classSkills: [], asi: [], subclass: "", boost: null, expertise: null, kit: "", bgSkills: [] });
      if (st.spellsFor !== id) { fitSpells(true); st.spellsFor = id; }
    }
    if (kind === "species" && id !== st.speciesId) { Object.assign(st, { speciesId: id, extraSkills: [], bgSkills: [], feat: "" }); fitSpells(); }
    if (kind === "bg" && id !== st.bgId) { Object.assign(st, { bgId: id, bgSkills: [], boost: null }); fitSpells(); }
  };
  /* Los dos trucos y el conjuro de Iniciado en la magia */
  const magicSelects = feat => {
    const now = featSpells(feat, st.magic);
    return now.length ? `<div class="bd-asi-row bd-boost">${now.map((id, i) => `<select data-magic="${i}" data-from="${esc(feat)}" aria-label="${i < 2 ? "Truco" : "Conjuro"} de la dote">${
      featSpellOptions(feat, i).filter(s => s.id === id || !now.includes(s.id)).map(s => `<option value="${s.id}" ${s.id === id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>`).join("")}</div>` : "";
  };
  /* +2 y +1, o +1 a tres: el primer selector dice cómo se reparte */
  const boostSelects = b => {
    const now = boost(), split = now[0] === now[1];
    const slots = split ? [["+2", now[0]], ["+1", now[2]]] : now.map(k => ["+1", k]);
    return `<select data-boost-mode aria-label="Cómo se reparten"><option value="2">+2 y +1</option><option value="3" ${split ? "" : "selected"}>+1, +1 y +1</option></select>
      ${slots.map(([n, k], i) => `<select data-boost="${i}" aria-label="Mejora del trasfondo">${b.abil.map(x =>
        `<option value="${x}" ${x === k ? "selected" : ""}>${ABIL[x]} ${n}</option>`).join("")}</select>`).join("")}`;
  };
  const facts = rows => `<dl class="bd-facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
  const traitList = list => `<ul class="bd-traits">${list.map(([n, t]) => `<li><b>${esc(n)}</b><span>${esc(t)}</span></li>`).join("")}</ul>`;

  const views = {
    inicio() { return st.pick ? picker() : hub(); },
    clase() {
      const c = cls();
      return `<div class="bd-split">
        ${cards(CLASSES, st.classId, "class")}
        <aside class="bd-detail">${c ? `
          ${hero("class", c)}
          ${facts([["Dado de golpe", "d" + c.die], ["Característica principal", c.primary.map(k => `<span>${ABIL[k]}</span>`).join(" <span>o</span> ")],
            ["Salvaciones", c.saves.map(k => `<span>${ABIL[k]}</span>`).join(" <span>y</span> ")], ["Armaduras", esc(c.armor)]])}
          <div class="bd-level">
            <span class="bd-level-label"><b>Nivel inicial</b><small>Del 1 al 20: vida, competencia, rasgos, mejoras y conjuros se calculan para ese nivel.</small></span>
            <div class="bd-stepper"><button type="button" data-lv="-1" aria-label="Bajar de nivel" ${st.level <= 1 ? "disabled" : ""}>−</button>
              <b class="tnum">${st.level}</b><button type="button" data-lv="1" aria-label="Subir de nivel" ${st.level >= MAX_LEVEL ? "disabled" : ""}>+</button></div>
          </div>
          ${optionBlocks(classOptions(c, st.level, st))}
          <h4 class="bd-sub">Rasgos de nivel 1</h4>${traitList(classFeaturesUpTo(c, 1, st).map(f => [f.name, f.text]))}
          ${st.level > 1 ? (() => {
            const gained = classFeaturesUpTo(c, st.level, st).filter(f => f.level > 1);
            const sub = subclassOf(c), asis = asiLevels(c, st.level);
            return `${sub && st.level >= sub.level ? `<label class="field bd-subclass"><span>Subclase (llega a nivel ${sub.level})</span>
                <input data-sub value="${esc(st.subclass || sub.name)}" maxlength="60">
                <small>La del SRD trae sus rasgos; si escribes otra, la llevas sin rasgos automáticos y los apuntas en la ficha.</small></label>` : ""}
              <h4 class="bd-sub">Lo que gana hasta el nivel ${st.level}</h4>
              <ul class="bd-traits bd-gains">${gained.map(f => `<li><b><i class="tnum">${f.level}</i> ${esc(f.name)}</b><span>${esc(f.text)}</span></li>`).join("")}
                ${asis.map(L => `<li><b><i class="tnum">${L}</i> ${L === 19 ? "Don épico" : "Mejora de característica"}</b><span>La repartes en el paso de características.</span></li>`).join("")}</ul>`;
          })() : ""}
          <h4 class="bd-sub">Habilidades · elige ${classPicks()} <span class="bd-count">${st.classSkills.length}/${classPicks()}</span></h4>
          ${skillChips(c.from, st.classSkills, classPicks(), "cskill")}`
          : `<div class="bd-empty">${sceneHTML("clase")}<p>Elige una clase para ver qué la hace especial.</p></div>`}
        </aside></div>`;
    },
    especie() {
      const s = sp();
      const n = s ? extraPicks() : 0;
      return `<div class="bd-split">
        ${cards(SPECIES, st.speciesId, "species")}
        <aside class="bd-detail">${s ? `
          ${hero("species", s)}
          ${facts(FACTS.species(s))}
          ${optionBlocks(pickedOptions(s, st.level, st.opts))}
          ${s.extraFeat ? `<label class="field bd-subclass"><span>Dote de origen</span><select data-feat>${Object.keys(ORIGIN_FEATS).map(k =>
            `<option value="${esc(k)}" ${k === speciesFeat(s, st.feat) ? "selected" : ""}>${esc(k)}</option>`).join("")}</select>
            <small>${esc(ORIGIN_FEATS[speciesFeat(s, st.feat)])}</small></label>${magicSelects(speciesFeat(s, st.feat))}` : ""}
          ${n ? `<h4 class="bd-sub">Habilidades de tu especie <span class="bd-count">${st.extraSkills.length}/${n}</span></h4>
            ${skillChips(s.skillFrom || SKILLS.map(x => x[0]), st.extraSkills, n, "xskill", st.classSkills)}` : ""}
          <h4 class="bd-sub">Rasgos</h4>${traitList(speciesTraits(s, st.level, st.opts).map(f => [f.name, f.text]))}`
          : `<div class="bd-empty">${sceneHTML("especie")}<p>Elige una especie para ver sus rasgos.</p></div>`}
        </aside></div>`;
    },
    caracteristicas() {
      const b = base(), fin = finalScores(choice()), c = cls();
      const asiBonus = k => asiPairs().flat().filter(x => x === k).length;
      const pool = st.method === "dados" ? st.rolls : STANDARD_ARRAY;
      const used = Object.values(st.assign);
      const box = k => {
        const bonus = boost().filter(x => x === k).length;
        let input = "";
        if (st.method === "estandar" || st.method === "dados") {
          input = `<select data-assign="${k}" aria-label="${ABIL[k]}"><option value="">—</option>${pool.map((v, i) =>
            `<option value="${i}" ${st.assign[k] === i ? "selected" : ""} ${used.includes(i) && st.assign[k] !== i ? "disabled" : ""}>${v}</option>`).join("")}</select>`;
        } else if (st.method === "puntos") {
          input = `<div class="bd-stepper"><button type="button" data-pt="${k}" data-d="-1" aria-label="Bajar" ${st.points[k] <= 8 ? "disabled" : ""}>−</button>
            <b class="tnum">${st.points[k]}</b><button type="button" data-pt="${k}" data-d="1" aria-label="Subir" ${st.points[k] >= 15 ? "disabled" : ""}>+</button></div>`;
        } else {
          input = `<input type="number" min="3" max="18" data-manual="${k}" value="${st.manual[k]}" aria-label="${ABIL[k]}">`;
        }
        const ready = b[k] !== undefined;
        return `<div class="bd-abil ${c && c.primary.includes(k) ? "primary" : ""}">
          <span class="bd-abil-name">${ABIL[k]}</span>
          ${input}
          <span class="bd-abil-bonus">${bonus ? `${ABBR[k]} +${bonus} por trasfondo` : "Sin bonificador"}${asiBonus(k) ? ` · +${asiBonus(k)} por mejoras` : ""}</span>
          <span class="bd-abil-total"><b class="tnum">${ready ? fin[k] : "—"}</b><small class="tnum">${ready ? sign(modOf(fin[k])) : ""}</small></span>
        </div>`;
      };
      return `<div class="bd-col">
        <div class="bd-methods" role="group" aria-label="Cómo se reparten">${METHODS.map(([k, l]) =>
          `<button type="button" data-method="${k}" aria-pressed="${st.method === k}">${l}</button>`).join("")}</div>
        <p class="bd-note"><span>${{
          estandar: "Reparte 15, 14, 13, 12, 10 y 8 entre las seis características.",
          puntos: "Cada característica empieza en 8 y sube hasta 15.",
          dados: "Se tiran 4d6 seis veces y se quita el dado más bajo de cada tirada. Luego repartes los resultados.",
          mano: "Escribe las puntuaciones que ya tengas, de 3 a 18."
        }[st.method]}</span>
        ${st.method === "puntos" ? `<span>Gastas</span> <b class="tnum">${spent()}</b> <span>de ${POINTS} puntos.</span>` : ""}
        ${c ? `<span class="bd-key">${c.primary.map(k => `<b>${ABIL[k]}</b>`).join(" <span>o</span> ")} <span>es lo más importante para tu clase (marcada).</span></span>` : ""}</p>
        ${st.method === "dados" ? `<div class="bd-rolls"><button type="button" class="btn sm" data-roll>${withIcon("dice", st.rolls.length ? "Volver a tirar" : "Tirar los dados", 15)}</button>
          ${st.rolls.map(v => `<span class="bd-roll tnum">${v}</span>`).join("")}</div>` : ""}
        <div class="bd-abils">${ABIL_KEYS.map(box).join("")}</div>
        ${c && asiLevels(c, st.level).length ? `<h4 class="bd-sub">Mejoras de característica</h4>
          <p class="bd-note"><span>En cada una, +1 a dos características o +2 a una (elige la misma dos veces), o una dote en su lugar. Ninguna pasa de 20 (los dones épicos, de 30).</span></p>
          <div class="bd-asi">${asiLevels(c, st.level).map((L, i) => {
            const pair = asiPairs()[i];
            const feat = featOf(pair[0]);
            const kind = `<select data-asi-kind="${i}" aria-label="Mejora o dote del nivel ${L}">
              <option value="">Mejora de característica</option>
              ${featsAtLevel(L).map(f => `<option value="${f.id}" ${feat && feat.id === f.id ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select>`;
            if (feat) {
              const keys = feat.abil && feat.abil.length ? feat.abil : ABIL_KEYS;
              const one = feat.max ? `<select data-asi="${i}" data-j="1" aria-label="Característica de la dote">${keys.map(k => `<option value="${k}" ${pair[1] === k ? "selected" : ""}>${ABIL[k]} +1</option>`).join("")}</select>` : "";
              return `<div class="bd-asi-row"><b>Nivel ${L}</b>${kind}${one}<small class="bd-feat-text">${esc(feat.text)}${feat.req ? ` <i>(Requisito: ${esc(feat.req)})</i>` : ""}</small></div>`;
            }
            const sel = j => `<select data-asi="${i}" data-j="${j}" aria-label="Mejora del nivel ${L}">${ABIL_KEYS.map(k => `<option value="${k}" ${pair[j] === k ? "selected" : ""}>${ABIL[k]} +1</option>`).join("")}</select>`;
            return `<div class="bd-asi-row"><b>Nivel ${L}</b>${kind}${sel(0)}${sel(1)}</div>`;
          }).join("")}</div>` : ""}
      </div>`;
    },
    trasfondo() {
      const b = bg(), mine = owned(), picks = bgPicks();
      const dup = repeated();
      const all = mySkills(), x = cls() && expertiseOf(cls(), st.level, all, st.expertise);
      return `<div class="bd-col">
        ${cards(BACKGROUNDS, st.bgId, "bg")}
        ${b && b.feat ? `<div class="bd-bg-gift" style="--tone:${toneOf("bg", b)}">
          <p><span class="bd-kicker">Dote de origen</span><b>${esc(b.feat)}</b><span>${esc(ORIGIN_FEATS[b.feat] || "")}</span></p>
          ${b.tool ? `<p><span class="bd-kicker">Herramienta</span><b>${esc(b.tool)}</b></p>` : ""}</div>${magicSelects(b.feat)}` : ""}
        ${b ? `<h4 class="bd-sub">Mejora de características</h4>
          <p class="bd-note"><span>+2 a una y +1 a otra, o +1 a tres distintas, de las que da tu trasfondo. Ninguna pasa de 20.</span></p>
          <div class="bd-asi-row bd-boost">${boostSelects(b)}</div>` : ""}
        ${dup.length ? `<p class="bd-note">${icon("info", 14)} ${listJoin(dup.map(k => `<b>${esc(skillName(k))}</b>`))}
          <span>${dup.length > 1 ? "ya las tenías: elige otras a cambio." : "ya la tenías: elige otra a cambio."}</span></p>` : ""}
        ${picks ? `<h4 class="bd-sub">${b.free ? "Habilidades de tu trasfondo" : "Habilidades a cambio"} <span class="bd-count">${st.bgSkills.length}/${picks}</span></h4>
          ${skillChips(SKILLS.map(x => x[0]), st.bgSkills, picks, "bskill", [...mine, ...b.skills])}` : ""}
        ${x && x.n ? `<h4 class="bd-sub"><span>Pericia: doble competencia</span> <span class="bd-count">${x.picks.length}/${x.n}</span></h4>
          <div class="bd-chips">${x.can.map(k => { const on = x.picks.includes(k); return `<button type="button" class="bd-chip ${on ? "on" : ""}" data-expert="${k}" aria-pressed="${on}"
            ${!on && x.picks.length >= x.n ? "disabled" : ""}>${esc(skillName(k))}</button>`; }).join("")}</div>` : ""}
        <h4 class="bd-sub">Tus habilidades</h4>
        <div class="bd-chips">${all.length ? all.map(k => `<span class="bd-chip on static">${esc(skillName(k))}</span>`).join("") : '<span class="bd-note">Todavía ninguna.</span>'}</div>
      </div>`;
    },
    conjuros() {
      const c = cls();
      const given = fixed(), max = picks();
      const list = options().filter(s => !given.includes(s.id));
      return `<div class="bd-col">
        <p class="bd-note"><span>Elige hasta</span> <b>${max}</b> <span>trucos y conjuros preparados. Luego puedes cambiarlos desde «Conjuros» en la ficha.</span>
          <span class="bd-count">${st.spells.length}/${max}</span></p>
        ${given.length ? `<p class="bd-note"><span>Además, siempre preparados:</span> ${given.map(id => `<b>${esc(SPELL_LIBRARY.find(x => x.id === id).name)}</b>`).join(", ")}</p>` : ""}
        <div class="bd-spells">${list.map(s => {
          const on = st.spells.includes(s.id);
          return `<button type="button" class="bd-spell ${on ? "on" : ""}" data-spell="${s.id}" aria-pressed="${on}" ${!on && !spellFits(c, st.level, st.spells, s, st.opts) ? "disabled" : ""}>
            <span class="bd-spell-lv">${s.level ? s.level + "º" : "T"}</span>
            <span class="bd-spell-text"><b>${esc(s.name)}</b>${spellChips(s).length ? chipsHTML(spellChips(s)) : `<small>${esc(s.desc)}</small>`}</span>
            <span class="bd-check">${on ? icon("check", 16) : ""}</span></button>`;
        }).join("")}</div>
      </div>`;
    },
    equipo() {
      const c = cls(), ch = buildCharacter(choice()), { ac, parts } = armorClass(choice());
      return `<div class="bd-col">
        <div class="bd-statline">
          <span class="bd-stat"><small>Clase de armadura</small><b class="tnum">${ac}</b></span>
          <span class="bd-stat"><small>Puntos de golpe</small><b class="tnum">${ch.hp}</b></span>
          <span class="bd-stat"><small>Velocidad</small><b class="tnum">${ch.speed}</b></span>
        </div>
        <p class="bd-note bd-ac">${parts.map(x => `<span>${esc(x)}</span>`).join(" ")}</p>
        ${c.kits ? `<h4 class="bd-sub">Equipo inicial</h4><div class="bd-chips">${c.kits.map(k => { const on = kitOf(c, choice()).id === k.id;
          return `<button type="button" class="bd-chip ${on ? "on" : ""}" data-kit="${k.id}" aria-pressed="${on}">${esc(k.name)}</button>`; }).join("")}</div>` : ""}
        <h4 class="bd-sub">Ataques</h4>
        <div class="bd-table">${ch.attacks.map(a => `<div><b>${esc(a.name)}</b><span>${esc(a.range)}</span><span class="tnum">${sign(a.atk)}</span><span class="tnum">${esc(a.damage)} ${esc(a.type)}</span></div>`).join("")}</div>
        <h4 class="bd-sub">Equipo</h4>
        <div class="bd-chips">${ch.items.map(i => `<span class="bd-chip static ${i.equipped ? "on" : ""}">${i.qty > 1 ? `<span class="tnum">${i.qty} ×</span> ` : ""}<span>${esc(i.name)}</span></span>`).join("")}<span class="bd-chip static tnum">${ch.coins.gp} po</span></div>
      </div>`;
    },
    ficha() {
      const ch = buildCharacter(choice()), c = cls(), s = sp();
      const color = st.color || c.tone;
      return `<div class="bd-split final">
        <div class="bd-col">
          <label class="field"><span>Nombre</span><input data-f="name" value="${esc(st.name)}" placeholder="Cómo se llama tu personaje" maxlength="40"></label>
          <div class="cols2">
            <label class="field"><span>Alineamiento</span><select data-f="alignment"><option value="">—</option>${ALIGNMENTS.map(a =>
              `<option value="${esc(a)}" ${a === st.alignment ? "selected" : ""}>${esc(a)}</option>`).join("")}</select></label>
            <label class="field"><span>Jugador</span><input data-f="player" value="${esc(st.player)}" placeholder="Quién lo lleva"></label>
          </div>
          <div class="bd-look">
            <label class="field"><span>Color de la ficha</span><input type="color" data-f="color" value="${esc(color)}"></label>
            <div class="field"><span>Retrato</span><button type="button" class="btn sm" data-portrait>${withIcon("image", st.avatarId ? "Cambiar retrato" : "Subir un retrato", 15)}</button>
              <input type="file" accept="image/*" hidden data-portrait-file></div>
          </div>
        </div>
        <aside class="bd-summary" style="--tone:${esc(color)}">
          <div class="bd-sum-head">
            ${st.avatarId ? `<img class="avatar" src="${imgURL(st.avatarId)}" alt="">` : `<span class="avatar" style="--tone:${esc(color)}">${initials(st.name || "?")}</span>`}
            <div><b>${esc(st.name || "Sin nombre")}</b><small>${esc(c.name)} · ${esc(s.name)} · nivel ${st.level}${ch.subclass ? " · " + esc(ch.subclass) : ""}</small></div>
          </div>
          <div class="bd-statline">
            <span class="bd-stat"><small>PG</small><b class="tnum">${ch.hp}</b></span>
            <span class="bd-stat"><small>CA</small><b class="tnum">${ch.ac}</b></span>
            <span class="bd-stat"><small>Velocidad</small><b class="tnum">${ch.speed}</b></span>
          </div>
          <div class="bd-mini-abils">${ABIL_KEYS.map(k => `<span><small>${ABBR[k]}</small><b class="tnum">${sign(modOf(ch[k]))}</b><i class="tnum">${ch[k]}</i></span>`).join("")}</div>
          <div class="bd-chips">${ch.skills.map(k => `<span class="bd-chip static">${esc(skillName(k))}</span>`).join("")}</div>
        </aside>
      </div>`;
    }
  };

  /* ---------- La ventana ---------- */
  const back = el(`<div class="builder-back"><div class="builder" role="dialog" aria-modal="true" aria-label="Crear personaje">
    <header class="bd-head"><h2>${icon("userPlus", 20)}<span>Crear personaje</span></h2><nav class="bd-steps" aria-label="Pasos"></nav>
      <button type="button" class="icon-btn" data-close aria-label="Cerrar" title="Cerrar">${icon("close")}</button></header>
    <div class="bd-body"></div>
    <footer class="bd-foot"><button type="button" class="btn" data-prev>${withIcon("prev", "Atrás", 15)}</button>
      <span class="bd-why" role="status"></span>
      <button type="button" class="btn sm ghost bd-manual" data-manual>Rellenar la ficha a mano</button>
      <button type="button" class="btn" data-go="clase" data-guided>${withIcon("next", "Personalizar paso a paso", 15)}</button>
      <button type="button" class="btn primary" data-next></button></footer>
  </div></div>`);
  overlayHost().appendChild(back);
  const body = back.querySelector(".bd-body");

  const paint = (keepScroll = false) => {
    const list = steps();
    if (!list.includes(st.step)) st.step = list[list.length - 1];
    const at = list.indexOf(st.step);
    /* La portada no es un paso más: la barra sale al personalizar paso a paso */
    back.querySelector(".bd-steps").classList.toggle("hidden", st.step === "inicio");
    back.querySelector(".bd-steps").innerHTML = list.map((k, i) => {
      const done = i < at || (st.seen.has(k) && !missing(k) && k !== st.step);
      return `<button type="button" class="bd-step ${k === st.step ? "now" : ""} ${done ? "done" : ""}" data-go="${k}" ${st.seen.has(k) ? "" : "disabled"}
        aria-current="${k === st.step ? "step" : "false"}"><i>${done ? icon("check", 12) : i + 1}</i><span>${STEP_NAMES[k]}</span></button>`;
    }).join("");
    /* Solo se anima al cambiar de paso: al elegir dentro del mismo, el
       contenido se queda quieto en vez de parpadear a cada clic */
    const y = body.scrollTop, fresh = body.dataset.step !== st.step;
    /* Quien va con teclado sigue en el botón que ha pulsado, aunque se repinte */
    const focused = body.contains(document.activeElement) && document.activeElement;
    const same = focused && [...focused.attributes].filter(a => a.name.startsWith("data-")).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join("");
    body.dataset.step = st.step;
    body.innerHTML = `<div class="bd-step-body ${fresh ? "view-in" : ""}">${views[st.step]()}</div>`;
    if (keepScroll) body.scrollTop = y;
    const again = same && body.querySelector(focused.localName + same);
    if (again) again.focus({ preventScroll: true });
    const home = st.step === "inicio", why = home ? hubWhy() : missing(st.step);
    back.querySelector(".bd-why").textContent = why;
    const next = back.querySelector("[data-next]");
    next.innerHTML = home || at === list.length - 1 ? withIcon("check", "Crear personaje", 16) : withIcon("next", "Siguiente", 16);
    next.disabled = !!why;
    /* En la portada no hay paso anterior: el pie crea o abre el paso a paso.
       Mientras se elige de la rejilla, sobra */
    back.querySelector("[data-prev]").classList.toggle("hidden", home);
    back.querySelector("[data-guided]").classList.toggle("hidden", !home);
    back.querySelector(".bd-foot").classList.toggle("hidden", home && !!st.pick);
    const nowStep = back.querySelector(".bd-step.now");
    if (nowStep && nowStep.scrollIntoView) nowStep.scrollIntoView({ block: "nearest", inline: "nearest" });
    back.querySelector("[data-manual]").classList.toggle("hidden", at !== 0 || !onManual);
  };
  const go = k => { st.step = k; st.seen.add(k); paint(); body.scrollTop = 0; };

  let releaseTrap = () => {};
  const close = () => { restScene(); releaseTrap(); document.removeEventListener("keydown", onKey); back.remove(); };
  /* Una sola pregunta a la vez: pulsar cerrar otra vez no apila confirmaciones */
  let asking = false;
  const askClose = async () => {
    if (asking) return;
    if (!st.classId) return close();
    asking = true;
    const ok = await confirmBox("¿Salir sin crear el personaje? Se pierde lo elegido.");
    asking = false;
    if (ok) close();
  };
  const onKey = e => {
    if (e.key !== "Escape" || document.querySelector(".modal-back")) return;
    /* En el selector, Esc vuelve atrás (de la ficha a la rejilla, de la rejilla a la portada) */
    if (st.pick) { if (st.pick.id) st.pick.id = ""; else st.pick = null; return paint(); }
    askClose();
  };
  document.addEventListener("keydown", onKey);

  const toggle = (arr, id, max) => arr.includes(id) ? arr.filter(x => x !== id) : arr.length < max ? [...arr, id] : arr;

  back.addEventListener("click", async e => {
    const t = e.target.closest("button, [data-close]");
    if (!t || t.disabled) return;
    const d = t.dataset;
    if ("close" in d) return askClose();
    if ("random" in d) {
      /* Rellena la portada; no se crea nada hasta pulsar «Crear personaje» */
      Object.assign(st, randomChoice(Math.random, { level: st.level }).state, UNSET);
      for (const k of steps()) st.seen.add(k);
      st.suggest = [];
      return paint(true);
    }
    if (d.go) { st.pick = null; return go(d.go); }
    /* La portada y su selector */
    if (d.pick) { st.pick = { kind: d.pick, id: "", q: "" }; paint(); body.scrollTop = 0; return; }
    if ("unpick" in d) { if (st.pick && st.pick.id) st.pick.id = ""; else st.pick = null; paint(); body.scrollTop = 0; return; }
    if (d.preview !== undefined && st.pick) { st.pick.id = d.preview; paint(); body.scrollTop = 0; return; }
    if ("choose" in d && st.pick) { choose(st.pick.kind, st.pick.id); st.pick = null; paint(); body.scrollTop = 0; return; }
    if ("suggest" in d) { st.suggest = Array.from({ length: 4 }, () => randomName(st.speciesId || (SPECIES[0] && SPECIES[0].id))); return paint(true); }
    if (d.name !== undefined && t.classList.contains("bd-chip")) { st.name = d.name; return paint(true); }
    if ("next" in d && st.step === "inicio") {
      /* Lo que falte, con lo más sensato para lo elegido; si aun así queda
         algo por decidir, se va a ese paso */
      if (!steps().some(k => missing(k))) return create();   // ya está todo: se respeta lo elegido
      const keep = { name: st.name, color: st.color, alignment: st.alignment };
      Object.assign(st, randomChoice(Math.random, { classId: st.classId, speciesId: st.speciesId, bgId: st.bgId, level: st.level }).state, keep, UNSET);
      for (const k of steps()) st.seen.add(k);
      const left = steps().find(k => missing(k));
      return left ? go(left) : create();
    }
    if ("art" in d) return back.querySelector("[data-art-file]").click();
    if ("artClear" in d && st.pick) {
      const key = `${KIND[st.pick.kind]}/${st.pick.id}`, next = { ...((store.doc.session || {}).creatorArt || {}) };
      delete next[key];
      op("session.patch", { fields: { creatorArt: next } });
      setTimeout(() => paint(true), 300);
      return;
    }
    if ("prev" in d) { const l = steps(); return go(l[Math.max(0, l.indexOf(st.step) - 1)]); }
    if ("manual" in d) { close(); return onManual(); }
    if ("next" in d) {
      const l = steps(), i = l.indexOf(st.step);
      if (i < l.length - 1) return go(l[i + 1]);
      return create();
    }
    if (d.class) {
      choose("class", d.class);
      return paint(true);
    }
    if (d.lv) {
      setLevel(Math.max(1, Math.min(MAX_LEVEL, st.level + Number(d.lv))));
      return paint(true);
    }
    if (d.cskill) { st.classSkills = toggle(st.classSkills, d.cskill, classPicks()); st.bgSkills = []; return paint(true); }
    if (d.species) { choose("species", d.species); return paint(true); }
    if (d.xskill) { st.extraSkills = toggle(st.extraSkills, d.xskill, extraPicks()); st.bgSkills = []; return paint(true); }
    if (d.method) { st.method = d.method; st.assign = {}; return paint(true); }
    if (d.pt) {
      const k = d.pt, next = Math.max(8, Math.min(15, st.points[k] + Number(d.d)));
      st.points = { ...st.points, [k]: next };
      return paint(true);
    }
    if ("roll" in d) {
      st.rolls = Array.from({ length: 6 }, () => {
        const r = Array.from({ length: 4 }, () => 1 + Math.floor(Math.random() * 6)).sort((a, b) => a - b);
        return r[1] + r[2] + r[3];
      }).sort((a, b) => b - a);
      st.assign = {};
      return paint(true);
    }
    if (d.bg) { choose("bg", d.bg); return paint(true); }
    if (d.opt) {
      const o = [...classOptions(cls(), st.level, st), ...pickedOptions(sp(), st.level, st.opts)].find(x => x.id === d.opt);
      const now = o.picks.map(p => p[0]);
      st.opts = { ...st.opts, [d.opt]: o.n === 1 ? [d.v] : toggle(now, d.v, o.n) };
      refit();
      return paint(true);
    }
    if (d.expert) { const x = expertiseOf(cls(), st.level, mySkills(), st.expertise); st.expertise = toggle(x.picks, d.expert, x.n); return paint(true); }
    if (d.kit) { st.kit = d.kit; return paint(true); }
    if (d.bskill) { st.bgSkills = toggle(st.bgSkills, d.bskill, bgPicks()); return paint(true); }
    if (d.spell) { st.spells = toggle(st.spells, d.spell, picks()); return paint(true); }
    if ("portrait" in d) return back.querySelector("[data-portrait-file]").click();
  });
  back.addEventListener("change", async e => {
    const t = e.target, d = t.dataset;
    if (d.assign) { const v = t.value === "" ? undefined : Number(t.value); st.assign = { ...st.assign, [d.assign]: v }; if (v === undefined) delete st.assign[d.assign]; return paint(true); }
    if (d.manual) { st.manual = { ...st.manual, [d.manual]: Math.trunc(Number(t.value) || 0) }; return paint(true); }
    if (d.asiKind !== undefined) {
      /* Dote en vez de mejora: «feat:agarrador» y la característica que suba */
      const pairs = asiPairs().map(p => p.slice());
      const c = cls();
      if (!t.value) pairs[+d.asiKind] = [c.primary[0], c.primary[0]];
      else {
        const f = featOf("feat:" + t.value);
        const keys = f && f.abil && f.abil.length ? f.abil : ABIL_KEYS;
        pairs[+d.asiKind] = ["feat:" + t.value, keys.includes(c.primary[0]) ? c.primary[0] : keys[0]];
      }
      st.asi = pairs;
      return paint(true);
    }
    if (d.asi !== undefined) {
      const pairs = asiPairs().map(p => p.slice());
      pairs[+d.asi][+d.j] = t.value;
      st.asi = pairs;
      return paint(true);
    }
    if ("feat" in d) { st.feat = t.value; refit(); return paint(true); }
    if (d.magic !== undefined) {
      const now = featSpells(d.from, st.magic);
      now[+d.magic] = t.value;
      st.magic = { ...st.magic, [d.from]: now };
      fitSpells();
      return paint(true);
    }
    if ("boostMode" in d || d.boost !== undefined) {
      const all = [...new Set([...boost(), ...bg().abil])];
      if ("boostMode" in d) st.boost = t.value === "2" ? [all[0], all[0], all[1]] : all.slice(0, 3);
      else {
        /* Si se elige una que ya estaba en otro hueco, se intercambian */
        const now = boost(), split = now[0] === now[1], list = split ? [now[0], now[2]] : now.slice();
        const i = Number(d.boost), j = list.indexOf(t.value);
        if (j >= 0) list[j] = list[i];
        list[i] = t.value;
        st.boost = split ? [list[0], list[0], list[1]] : list;
      }
      return paint(true);
    }
    if (d.f === "alignment" || d.f === "color") { st[d.f] = t.value; return paint(true); }
    if ("artFile" in d && t.files[0] && st.pick) {
      try {
        const { blob } = await shrinkImage(t.files[0], 900);
        const fileId = await uploadImage(blob);
        const key = `${KIND[st.pick.kind]}/${st.pick.id}`;
        op("session.patch", { fields: { creatorArt: { ...((store.doc.session || {}).creatorArt || {}), [key]: fileId } } });
        toast("Imagen guardada para toda la mesa", "good");
        setTimeout(() => paint(true), 300);
      } catch (err) { toast(err.message, "bad"); }
      return;
    }
    if ("portraitFile" in d && t.files[0]) {
      try {
        const { blob } = await shrinkImage(t.files[0], 192);
        st.avatarId = await uploadImage(blob);
        paint(true);
      } catch (err) { toast(err.message, "bad"); }
    }
  });
  /* Al cargar una foto, mirar si es una figura recortada (fondo transparente) */
  back.addEventListener("load", e => {
    const img = e.target, box = img && img.parentElement;
    if (img.tagName !== "IMG" || !box || !box.classList.contains("bd-photo")) return;
    box.classList.add("has-img");
    if (!probeCutout(img)) return;
    box.classList.add("cut");
    const frame = cardFrame(img.getAttribute("src"));
    if (frame) { box.classList.add("framed"); box.style.cssText += ";" + frameVars(frame); }
  }, true);
  /* Si no llega, la ilustración de serie, que está debajo */
  back.addEventListener("error", e => {
    const box = e.target.tagName === "IMG" && e.target.closest(".bd-photo");
    if (box) box.classList.remove("has-img", "cut", "framed");
  }, true);
  /* En la ficha de detalle, la carta recortada se inclina hacia el puntero */
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  back.addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse" || calm.matches) return;
    const card = e.target.closest && e.target.closest(".bd-detail-art .bd-photo.cut");
    if (!card) return;
    const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    card.style.setProperty("--ry", (x * 14).toFixed(2) + "deg");
    card.style.setProperty("--rx", (-y * 10).toFixed(2) + "deg");
    card.style.setProperty("--fx", (50 - x * 120).toFixed(1) + "%");
    card.classList.add("tilt");
  });
  back.addEventListener("pointerout", e => {
    const card = e.target.closest && e.target.closest(".bd-detail-art .bd-photo.tilt");
    if (card && !card.contains(e.relatedTarget)) { card.classList.remove("tilt"); ["--rx", "--ry", "--fx"].forEach(k => card.style.removeProperty(k)); }
  });
  back.addEventListener("input", e => {
    const d = e.target.dataset;
    /* Buscar en el selector: solo se repinta la rejilla, el campo no pierde el foco */
    if ("pickq" in d && st.pick) { st.pick.q = e.target.value; const g = back.querySelector(".bd-pick-grid"); if (g) g.innerHTML = grid(); return; }
    if ("sub" in d) { const sub = cls() && subclassOf(cls()); st.subclass = e.target.value.trim() === (sub && sub.name) ? "" : e.target.value.trim(); return; }
    if (d.f === "name" || d.f === "player") {
      st[d.f] = e.target.value;
      const why = st.step === "inicio" ? hubWhy() : missing(st.step);
      back.querySelector(".bd-why").textContent = why;
      back.querySelector("[data-next]").disabled = !!why;
      const sum = back.querySelector(".bd-sum-head b");
      if (sum && d.f === "name") sum.textContent = st.name || "Sin nombre";
    }
  });

  async function create() {
    const fresh = normalizeChar({ ...buildCharacter(choice()), id: uid() });
    /* Desde el launcher la ficha la manda él, que aún no hay partida abierta */
    if (onCreate) {
      try { await onCreate(fresh); close(); } catch (err) { toast(err.message, "bad"); }
      return;
    }
    const spot = place && spotFor(fresh);
    op("char.add", { char: spot ? { ...fresh, ...spot } : fresh });
    toast(fresh.name + " se sienta a la mesa", "good");
    close();
  }

  paint();
  releaseTrap = trapFocus(back);
  const firstFocus = back.querySelector(".bd-body button:not([disabled]), [data-next]:not([disabled]), [data-close]");
  if (firstFocus) firstFocus.focus();
  /* La lista de imágenes del servidor llega enseguida; con ella, se repinta */
  loadCreatorArt().then(list => { if (Object.keys(list).length && back.isConnected) paint(true); });
  return { close };
}
