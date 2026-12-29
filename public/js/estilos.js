/* Los estilos de personaje: cada clase tiene su piel (colores, marco, un
   motivo, efectos y animaciones) y la especie y la subclase la matizan.

   - La clase manda: paladines y clérigos, puros y luminosos (cabecera clara
     de peltre y oro, halo y motas de luz); pícaros, guerreros y brujos,
     oscuros (humo, acero, ojos que vigilan); el bardo, la tracería plateada
     de una noche azul; y así hasta las doce.
   - La especie cambia el color secundario (el anillo del retrato, la gema
     del sello, el tinte de las partículas) y pone una textura: escamas en
     el dracónido, piedra en el enano, filigrana en el elfo…
   - La subclase cambia el acento secundario y, a veces, el ánimo entero: un
     paladín de venganza se vuelve oscuro y carmesí; un clérigo de la
     tempestad, azul de tormenta.

   Todo sale del texto de la ficha (clase, especie y subclase se escriben a
   mano o los pone el creador), en español o en inglés y con o sin género:
   «Clériga», «Pícara», «Rogue»… Una subclase que no se conozca recibe una
   de cuatro variantes según su nombre, siempre la misma; así cualquier
   combinación tiene su estilo.

   Este módulo no toca la página: da las clases y el CSS, y quien pinta la
   ficha los usa (ver ensureStyles y styleHTML). */

const fold = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/* ---------- Motivos (máscaras SVG en negro: se pintan con el color del estilo) ---------- */
const svg = (body, view = 24) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${view} ${view}">${body}</svg>`;
const S = 'fill="none" stroke="#000" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
const MOTIF = {
  ala: svg(`<path fill="#000" d="M21 3c-8 0-14 5-16 12l-2 6 2 .6 2-4.2C14 17 19 12 21 3z"/><path ${S} d="M8.5 15.5c2-1 4-3 5.5-5.5M10.5 17c2.5-.7 4.5-2.4 6-4.8"/>`),
  sol: svg(`<circle cx="12" cy="12" r="4.6" fill="#000"/><path ${S} d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>`),
  daga: svg(`<path fill="#000" d="M12 1.5l2.2 10.3H9.8zM7.5 12h9v2h-9zM11 14h2v4.5h-2zM9.8 18.5h4.4l-.6 3.5h-3.2z"/>`),
  espadas: svg(`<path ${S} d="M4 4l11 11M20 4L9 15M13.5 16.5l3 3M10.5 16.5l-3 3M15 13l2 2M9 13l-2 2"/><path fill="#000" d="M3 3l3 .6L4.6 5zM21 3l-3 .6L19.4 5z"/>`),
  garras: svg(`<path fill="#000" d="M6 3c2 5 2.5 11 .5 18L5 20c1.5-6 1.4-11-.5-16zM12 2c2 6 2.3 13 .3 20l-1.6-.6c1.6-6.5 1.4-12.6-.4-18.6zM18 3c2 5 2.5 11 .5 18L17 20c1.5-6 1.4-11-.5-16z"/>`),
  nota: svg(`<path fill="#000" d="M9 3.5l11-2v13.2a3.3 3.3 0 1 1-2-3V5.9l-7 1.3v10.5a3.3 3.3 0 1 1-2-3z"/>`),
  hoja: svg(`<path fill="#000" d="M21 3C11 3 4 8.5 4 17c0 1.4.2 2.6.6 3.6C5.8 13 11 8 17 6c-5 3.5-9 8.5-11 15 8 0 15-6 15-18z"/>`),
  flecha: svg(`<path ${S} d="M4 20L19 5M19 5h-6M19 5v6M4 20l1-4M4 20l4-1M6.5 17.5l-2-2M8.5 15.5l-2-2"/>`),
  enso: svg(`<path fill="none" stroke="#000" stroke-width="2.6" stroke-linecap="round" d="M16.8 5.2A8.3 8.3 0 1 0 20 12.5"/><circle cx="12" cy="12" r="1.8" fill="#000"/>`),
  llama: svg(`<path fill="#000" d="M12 22c-4.4 0-7-2.8-7-6.6 0-3.4 2.4-5.4 3.6-8 .6 1.9 1.8 3 2.9 3.4-.4-3.6 1-6.7 3.8-8.8-.4 3.6 1.4 5.7 2.9 7.6 1.2 1.6 1.8 3.4 1.8 5.4 0 4-2.6 7-8 7zm0-2.2c2 0 3.2-1.2 3.2-3 0-1.6-1.2-2.8-2.3-4.4-.6 1.4-1.8 2.2-3 2.6-.6.6-1 1.4-1 2.2 0 1.6 1.2 2.6 3.1 2.6z"/>`),
  ojo: svg(`<path ${S} d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"/><path fill="#000" d="M12 8.2a3.8 3.8 0 1 1 0 7.6 3.8 3.8 0 0 1 0-7.6zm0 2.3c-.5 0-.9.7-.9 1.5s.4 1.5.9 1.5.9-.7.9-1.5-.4-1.5-.9-1.5z"/>`),
  estrella: svg(`<path fill="#000" d="M12 1.5l2.4 7.1 7.1 2.4-7.1 2.4L12 20.5l-2.4-7.1L2.5 11l7.1-2.4zM19 17l.8 2.2 2.2.8-2.2.8L19 23l-.8-2.2-2.2-.8 2.2-.8z"/>`),
  escudo: svg(`<path fill="#000" d="M12 2l8 3v6.5c0 5-3.4 9-8 10.5-4.6-1.5-8-5.5-8-10.5V5z"/>`)
};
/* El círculo de runas del mago, el ojo del brujo, el enso del monje… girando detrás del retrato */
const RING = svg(`<g fill="none" stroke="#000" stroke-width="1.6"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="38" stroke-dasharray="2 5"/>
  <path d="M50 4v8M50 88v8M4 50h8M88 50h8M17.5 17.5l5.6 5.6M76.9 76.9l5.6 5.6M17.5 82.5l5.6-5.6M76.9 23.1l5.6-5.6"/>
  <path d="M50 16l3 6-3 6-3-6zM84 50l-6 3-6-3 6-3zM50 84l-3-6 3-6 3 6zM16 50l6-3 6 3-6 3z"/></g>`, 100);
const TRACERY = svg(`<g fill="none" stroke="#000" stroke-width=".9"><path d="M100 4C70 18 52 30 40 52M100 4c30 14 48 26 60 48M100 18L84 44l16 26 16-26z"/>
  <path d="M40 52c20-8 40-8 60 18 20-26 40-26 60-18M20 70c26-10 54-6 80 20 26-26 54-30 80-20"/></g>`, 200);
const url = s => `url("data:image/svg+xml,${encodeURIComponent(s).replace(/'/g, "%27")}")`;

/* ---------- Las doce clases ---------- */
/* a: acento (marco, sello, rótulos) · b: acento secundario (partículas, gema)
   · glow: el halo · head: el fondo de la cabecera · light: cabecera clara
   · fx: los efectos animados, de los que hay en FX */
export const CLASS_STYLES = {
  paladin: { name: ["Juramento de luz", "Oath of light"], mood: ["Puro, angelical: peltre claro y oro viejo, alas, halo y motas de luz", "Pure, angelic: pale pewter and old gold, wings, halo and motes of light"],
    a: "#a9832f", b: "#fff4cf", glow: "rgba(255, 226, 150, .55)", light: true, motif: "ala", fx: ["halo", "rise"],
    head: "radial-gradient(120% 140% at 12% 0%, #fffaf0 0%, #ece6d4 42%, #cfc6ad 100%)" },
  clerigo: { name: ["Santuario", "Sanctuary"], mood: ["Luminoso y sereno: marfil, cielo y oro, un sol que respira", "Luminous and serene: ivory, sky and gold, a breathing sun"],
    a: "#9a7a2a", b: "#fff7d6", glow: "rgba(255, 240, 190, .6)", light: true, motif: "sol", fx: ["halo", "rise"],
    head: "radial-gradient(120% 140% at 15% 10%, #ffffff 0%, #e9edf2 45%, #c8d2dc 100%)" },
  picaro: { name: ["Sombra", "Shadow"], mood: ["Oscuro y sigiloso: negro azulado, acero y un hilo de sangre; humo y un destello de daga", "Dark and stealthy: blue-black, steel and a thread of blood; smoke and a dagger glint"],
    a: "#b8c2cc", b: "#c42a3a", glow: "rgba(150, 20, 35, .45)", motif: "daga", fx: ["smoke", "sweep"],
    head: "linear-gradient(135deg, #0b0d11 0%, #17141b 60%, #1d1418 100%)" },
  guerrero: { name: ["Acero", "Steel"], mood: ["Duro y sombrío: acero pavonado, remaches y chispas de la forja", "Hard and grim: blued steel, rivets and forge sparks"],
    a: "#c6ccd2", b: "#e0743a", glow: "rgba(255, 120, 50, .3)", motif: "espadas", fx: ["sweep", "sparks"],
    head: "repeating-linear-gradient(100deg, rgba(255,255,255,.025) 0 2px, transparent 2px 7px), linear-gradient(135deg, #14171b 0%, #1f2329 100%)" },
  barbaro: { name: ["Furia", "Fury"], mood: ["Salvaje: rojo de brasa, zarpazos y un latido que no para", "Savage: ember red, claw marks and a heartbeat that never stops"],
    a: "#e0603a", b: "#ffb45e", glow: "rgba(255, 80, 30, .5)", motif: "garras", fx: ["pulse", "embers"],
    head: "radial-gradient(120% 150% at 10% 50%, #4a160d 0%, #22100c 55%, #140b09 100%)" },
  bardo: { name: ["Sinfonía", "Symphony"], mood: ["Una noche azul con tracería de plata; notas que caen y estrellas", "A blue night with silver tracery; falling notes and stars"],
    a: "#b9d7e0", b: "#d6a8e8", glow: "rgba(150, 200, 225, .4)", motif: "nota", fx: ["drift", "twinkle"], tracery: true,
    head: "radial-gradient(120% 140% at 85% 0%, rgba(99,133,156,.35) 0%, transparent 55%), linear-gradient(135deg, #111a22 0%, #192530 100%)" },
  druida: { name: ["Raíz", "Root"], mood: ["Bosque profundo y musgo dorado; hojas que caen y un aliento verde", "Deep forest and golden moss; falling leaves and a green breath"],
    a: "#a6d58f", b: "#dcc47a", glow: "rgba(140, 210, 120, .35)", motif: "hoja", fx: ["drift", "breathe"],
    head: "radial-gradient(120% 150% at 0% 100%, #22391f 0%, #132015 55%, #0d160f 100%)" },
  explorador: { name: ["Sendero", "Trail"], mood: ["Cuero, bronce y viento: rachas que cruzan y hojas al aire", "Leather, bronze and wind: gusts sweeping past and leaves in the air"],
    a: "#bcd59f", b: "#cc9f5f", glow: "rgba(170, 200, 140, .3)", motif: "flecha", fx: ["wind", "drift"],
    head: "linear-gradient(160deg, #1b2118 0%, #141a13 50%, #1e1a12 100%)" },
  monje: { name: ["Equilibrio", "Balance"], mood: ["Tinta y arena: un enso que gira despacio y ondas de ki", "Ink and sand: a slowly turning enso and ripples of ki"],
    a: "#84dccd", b: "#ecdcab", glow: "rgba(120, 220, 200, .35)", motif: "enso", fx: ["ripple", "spin"],
    head: "radial-gradient(120% 140% at 10% 50%, #193532 0%, #0f1c1b 60%, #0c1414 100%)" },
  hechicero: { name: ["Sangre arcana", "Arcane blood"], mood: ["Magia que no cabe en el cuerpo: fuego y violeta que parpadean, chispas", "Magic that will not stay inside: flickering fire and violet, sparks"],
    a: "#ff8f45", b: "#c27bff", glow: "rgba(255, 120, 60, .5)", motif: "llama", fx: ["flicker", "sparks"],
    head: "radial-gradient(120% 150% at 10% 60%, #4a1b12 0%, #24101c 55%, #150b14 100%)" },
  brujo: { name: ["Pacto", "Pact"], mood: ["Abismo violeta y verde enfermizo: un ojo que gira y humo que no se va", "Abyssal violet and sickly green: a turning eye and smoke that never leaves"],
    a: "#ad7bff", b: "#7dff9a", glow: "rgba(140, 80, 255, .45)", motif: "ojo", fx: ["smoke", "spin"],
    head: "radial-gradient(120% 150% at 10% 50%, #2a1446 0%, #140b22 55%, #0b0814 100%)" },
  mago: { name: ["Arcano", "Arcane"], mood: ["Azul real y plata: un círculo de runas y un cielo estrellado", "Royal blue and silver: a circle of runes and a starry sky"],
    a: "#9cbcff", b: "#e0e8ff", glow: "rgba(120, 160, 255, .45)", motif: "estrella", fx: ["spin", "twinkle"],
    head: "radial-gradient(120% 150% at 10% 40%, #1d2a55 0%, #111833 55%, #0b1024 100%)" }
};
/* Sin clase reconocible: un estilo sobrio en el color de la ficha */
const NEUTRAL = { name: ["Aventurero", "Adventurer"], mood: ["Sobrio, en el color de la ficha", "Plain, in the sheet's colour"],
  a: "#c89b4a", b: "#e0bd76", glow: "rgba(200, 155, 74, .3)", motif: "escudo", fx: ["sweep"], head: "linear-gradient(135deg, #171c20 0%, #1d2328 100%)" };

/* Lo que reconoce cada clase en el texto (con o sin género, en inglés) */
const CLASS_WORDS = [
  ["paladin", /paladin/], ["clerigo", /cleri|cleric/], ["picaro", /picar|rogue/], ["guerrer", /guerrer|fighter/],
  ["barbaro", /barbar/], ["bardo", /bard/], ["druida", /druid/], ["explorador", /explorador|ranger/],
  ["monje", /monj|monk/], ["hechicero", /hechicer|sorcer/], ["brujo", /bruj|warlock/], ["mago", /\bmag[oa]\b|wizard/]
];
export function classIdOf(text) {
  const t = fold(text);
  let best = null, at = Infinity;
  for (const [id, re] of CLASS_WORDS) { const m = t.match(re); if (m && m.index < at) { at = m.index; best = id === "guerrer" ? "guerrero" : id; } }
  return best;
}

/* ---------- Especies ---------- */
/* sp: el color secundario de la especie · tex: su textura (CSS) */
const sp = c => `color-mix(in srgb, ${c} 26%, transparent)`;
export const SPECIES_STYLES = {
  humano: { name: ["Humano", "Human"], sp: "#d9b27a", tex: "none" },
  elfo: { name: ["Elfo", "Elf"], sp: "#cfe9e0", tex: `repeating-linear-gradient(62deg, ${sp("#cfe9e0")} 0 1px, transparent 1px 10px), repeating-linear-gradient(-62deg, ${sp("#cfe9e0")} 0 1px, transparent 1px 10px)` },
  semielfo: { name: ["Semielfo", "Half-elf"], sp: "#bcd6a6", tex: `linear-gradient(100deg, transparent 0 58%, ${sp("#bcd6a6")} 58% 100%)` },
  enano: { name: ["Enano", "Dwarf"], sp: "#e0a368", tex: `linear-gradient(90deg, ${sp("#e0a368")} 1px, transparent 1px) 0 0 / 26px 14px, linear-gradient(0deg, ${sp("#e0a368")} 1px, transparent 1px) 0 0 / 26px 14px` },
  mediano: { name: ["Mediano", "Halfling"], sp: "#f0c77c", tex: `radial-gradient(circle, ${sp("#f0c77c")} 1.4px, transparent 2px) 0 0 / 16px 16px` },
  draconido: { name: ["Dracónido", "Dragonborn"], sp: "#e8794a", tex: `radial-gradient(circle at 50% 0, transparent 6px, ${sp("#e8794a")} 7px, transparent 8.5px) 0 0 / 15px 11px` },
  gnomo: { name: ["Gnomo", "Gnome"], sp: "#93bcff", tex: `radial-gradient(circle, transparent 3px, ${sp("#93bcff")} 3.5px, transparent 4.5px) 0 0 / 20px 20px` },
  semiorco: { name: ["Semiorco", "Half-orc"], sp: "#9fbe76", tex: `repeating-linear-gradient(115deg, transparent 0 16px, ${sp("#9fbe76")} 16px 17px, transparent 17px 35px)` },
  orco: { name: ["Orco", "Orc"], sp: "#a9c77f", tex: `repeating-linear-gradient(120deg, transparent 0 12px, ${sp("#a9c77f")} 12px 13.5px, transparent 13.5px 27px)` },
  tiefling: { name: ["Tiefling", "Tiefling"], sp: "#e0506c", tex: `radial-gradient(circle at 20% 80%, ${sp("#e0506c")} 0 2px, transparent 3px) 0 0 / 24px 24px, radial-gradient(circle at 70% 30%, ${sp("#ff8a4a")} 0 1.5px, transparent 2.5px) 0 0 / 31px 31px` },
  aasimar: { name: ["Aasimar", "Aasimar"], sp: "#fff0c2", tex: `repeating-conic-gradient(from 0deg at 12% 0%, ${sp("#fff0c2")} 0 2deg, transparent 2deg 12deg)` },
  goliat: { name: ["Goliat", "Goliath"], sp: "#c4ccd4", tex: `radial-gradient(ellipse at 30% 40%, ${sp("#c4ccd4")} 0 6px, transparent 9px) 0 0 / 38px 30px, radial-gradient(ellipse at 70% 70%, ${sp("#8e969e")} 0 5px, transparent 8px) 0 0 / 29px 34px` }
};
const SPECIES_WORDS = [
  ["semielfo", /semi-?elf|half-?elf|half elf/], ["semiorco", /semi-?orc|half-?orc|half orc/], ["elfo", /\belf|elfa|elfo|drow/],
  ["enano", /enan|dwarf/], ["mediano", /median[oa]|halfling/], ["draconido", /dracon|dragonborn/], ["gnomo", /gnom/],
  ["tiefling", /tiefling/], ["aasimar", /aasimar/], ["goliat", /goliat/], ["orco", /\borc[oa]?\b/], ["humano", /human/]
];
export function speciesIdOf(text) {
  const t = fold(text);
  for (const [id, re] of SPECIES_WORDS) if (re.test(t)) return id;
  return null;
}

/* ---------- Subclases ---------- */
/* Para cada clase: las subclases conocidas (palabras en español e inglés),
   con su acento secundario y, si cambia el ánimo, light u otros efectos */
const V = (key, name, words, b, more = {}) => ({ key, name, words, b, ...more });
export const SUBCLASS_STYLES = {
  paladin: [
    V("devocion", ["Devoción", "Devotion"], /devoci|entrega|devotion/, "#fff4cf"),
    V("antiguos", ["Los antiguos", "The ancients"], /antiguo|ancient/, "#c5e89a", { glow: "rgba(170, 230, 120, .45)" }),
    V("venganza", ["Venganza", "Vengeance"], /venganz|vengeance/, "#e0384e", { light: false, glow: "rgba(200, 30, 50, .5)", fx: ["smoke", "embers"], head: "radial-gradient(120% 150% at 10% 50%, #3a0d16 0%, #1a0b10 60%, #0f080b 100%)", a: "#d8b46a" }),
    V("gloria", ["Gloria", "Glory"], /glori|glory/, "#ffd94d", { glow: "rgba(255, 210, 80, .6)" }),
    V("vigilantes", ["Los vigilantes", "The watchers"], /vigilant|watcher/, "#bcd6ff", { glow: "rgba(170, 200, 255, .5)" }),
    V("conquista", ["Conquista", "Conquest"], /conquist|conquest/, "#b07bff", { light: false, fx: ["smoke", "halo"], head: "radial-gradient(120% 150% at 10% 50%, #2a1840 0%, #150d22 60%, #0c0814 100%)" })
  ],
  clerigo: [
    V("vida", ["Vida", "Life"], /vida|life/, "#fff7d6"),
    V("luz", ["Luz", "Light"], /\bluz\b|light/, "#ffb04a", { glow: "rgba(255, 170, 70, .6)" }),
    V("guerra", ["Guerra", "War"], /guerra|\bwar\b/, "#e05a44", { glow: "rgba(220, 80, 60, .45)" }),
    V("engano", ["Engaño", "Trickery"], /engan|trick/, "#c08bff", { light: false, fx: ["smoke", "twinkle"], head: "radial-gradient(120% 150% at 10% 50%, #2b1a3e 0%, #160f22 60%, #0d0a14 100%)" }),
    V("saber", ["Saber", "Knowledge"], /saber|knowledge/, "#9cbcff"),
    V("naturaleza", ["Naturaleza", "Nature"], /natural|nature/, "#a6d58f"),
    V("tempestad", ["Tempestad", "Tempest"], /tempest/, "#8fd0ff", { glow: "rgba(130, 200, 255, .55)", fx: ["halo", "flicker"] }),
    V("muerte", ["Muerte y tumba", "Death and grave"], /muerte|tumba|death|grave/, "#9aa69a", { light: false, fx: ["smoke", "rise"], head: "linear-gradient(135deg, #12161a 0%, #1b2024 100%)" }),
    V("forja", ["Forja y orden", "Forge and order"], /forja|orden|forge|order/, "#ff9a4d")
  ],
  picaro: [
    V("ladron", ["Ladrón", "Thief"], /ladron|thief/, "#c42a3a"),
    V("asesino", ["Asesino", "Assassin"], /asesin|assassin/, "#ff2a40", { glow: "rgba(200, 0, 30, .55)" }),
    V("embaucador", ["Embaucador arcano", "Arcane trickster"], /embaucador|trickster/, "#b07bff", { fx: ["smoke", "twinkle"] }),
    V("espadachin", ["Espadachín", "Swashbuckler"], /espadach|swash/, "#8fc4ff"),
    V("scout", ["Explorador", "Scout"], /explorador|scout/, "#a6d58f"),
    V("alma", ["Alma afilada", "Soulknife"], /alma afilada|soulknife/, "#ff7ad9", { glow: "rgba(255, 110, 210, .45)" }),
    V("fantasma", ["Fantasma", "Phantom"], /fantasma|phantom/, "#9fe0d8", { fx: ["smoke", "rise"] })
  ],
  guerrero: [
    V("campeon", ["Campeón", "Champion"], /campeon|champion/, "#e0743a"),
    V("maestro", ["Maestro de batalla", "Battle master"], /maestro|battle ?master/, "#e8c05a"),
    V("caballero", ["Caballero arcano", "Eldritch knight"], /caballero|eldritch|arcane knight/, "#8fb4ff", { fx: ["sweep", "twinkle"] }),
    V("psionico", ["Guerrero psiónico", "Psi warrior"], /psion|psi warrior/, "#ff7ad9", { fx: ["sweep", "ripple"] }),
    V("samurai", ["Samurái", "Samurai"], /samur/, "#e0403a")
  ],
  barbaro: [
    V("berserker", ["Berserker", "Berserker"], /berserk/, "#ffb45e"),
    V("totem", ["Guerrero totémico", "Totem warrior"], /totem/, "#d4a868"),
    V("tormenta", ["Heraldo de la tormenta", "Storm herald"], /tormenta|storm/, "#8fd0ff", { fx: ["pulse", "flicker"] }),
    V("celota", ["Celota", "Zealot"], /celot|zealot/, "#ffe08a", { glow: "rgba(255, 220, 120, .5)" }),
    V("salvaje", ["Corazón salvaje", "Wild heart"], /corazon|wild ?heart/, "#a6d58f"),
    V("arbol", ["Árbol del mundo", "World tree"], /arbol|world ?tree/, "#8fcf72", { fx: ["pulse", "drift"] })
  ],
  bardo: [
    V("conocimiento", ["Conocimiento", "Lore"], /conocimiento|\blore\b/, "#d6a8e8"),
    V("valor", ["Valor", "Valor"], /valor/, "#e8c05a"),
    V("glamour", ["Glamour", "Glamour"], /glamour/, "#ff9ad5", { glow: "rgba(255, 150, 210, .45)" }),
    V("espadas", ["Espadas", "Swords"], /espadas|swords/, "#dfe6ee", { fx: ["drift", "sweep"] }),
    V("susurros", ["Susurros", "Whispers"], /susurro|whisper/, "#8a7ab0", { fx: ["drift", "smoke"] }),
    V("danza", ["Danza", "Dance"], /danza|dance/, "#ffb36b")
  ],
  druida: [
    V("tierra", ["Tierra", "Land"], /tierra|\bland\b/, "#dcc47a"),
    V("luna", ["Luna", "Moon"], /luna|moon/, "#d6defa", { glow: "rgba(200, 210, 255, .4)", fx: ["drift", "twinkle"] }),
    V("estrellas", ["Estrellas", "Stars"], /estrella|stars/, "#ffe9a8", { fx: ["twinkle", "breathe"] }),
    V("esporas", ["Esporas", "Spores"], /espora|spore/, "#b49a62", { fx: ["drift", "smoke"] }),
    V("mar", ["Mar", "Sea"], /\bmar\b|\bsea\b/, "#62c0e0", { fx: ["ripple", "drift"] })
  ],
  explorador: [
    V("cazador", ["Cazador", "Hunter"], /cazador|hunter/, "#cc9f5f"),
    V("bestias", ["Señor de las bestias", "Beast master"], /bestia|beast/, "#d4a868"),
    V("sombrio", ["Acechador sombrío", "Gloom stalker"], /acechador|sombri|gloom/, "#6a5a8a", { fx: ["smoke", "wind"] }),
    V("feerico", ["Errante feérico", "Fey wanderer"], /feeric|fey/, "#ff9ad5", { fx: ["wind", "twinkle"] }),
    V("enjambre", ["Guardián del enjambre", "Swarmkeeper"], /enjambre|swarm/, "#e0c87a")
  ],
  monje: [
    V("mano", ["Mano abierta", "Open hand"], /mano abierta|open hand/, "#ecdcab"),
    V("sombra", ["Sombra", "Shadow"], /sombra|shadow/, "#7a7aa8", { fx: ["smoke", "spin"] }),
    V("elementos", ["Cuatro elementos", "Four elements"], /element/, "#ff8f45", { fx: ["ripple", "embers"] }),
    V("solar", ["Alma solar", "Sun soul"], /solar|sun soul/, "#ffd94d", { glow: "rgba(255, 210, 80, .5)" }),
    V("misericordia", ["Misericordia", "Mercy"], /misericord|mercy/, "#e0e0e0")
  ],
  hechicero: [
    V("draconico", ["Linaje dracónico", "Draconic"], /dracon/, "#ff5a3a"),
    V("salvaje", ["Magia salvaje", "Wild magic"], /salvaje|wild/, "#ff6ad5", { fx: ["flicker", "twinkle"] }),
    V("divina", ["Alma divina", "Divine soul"], /divin/, "#ffe08a", { fx: ["halo", "sparks"] }),
    V("aberrante", ["Mente aberrante", "Aberrant mind"], /aberra/, "#7dff9a"),
    V("relojeria", ["Alma de relojería", "Clockwork soul"], /reloj|clockwork/, "#e0c070", { fx: ["spin", "sparks"] }),
    V("tormenta", ["Hechicería de tormenta", "Storm sorcery"], /tormenta|storm/, "#8fd0ff")
  ],
  brujo: [
    V("infernal", ["El Infernal", "The Fiend"], /infernal|fiend/, "#ff5a3a", { glow: "rgba(255, 70, 40, .45)", fx: ["embers", "spin"] }),
    V("archifeerico", ["El Archifeérico", "The Archfey"], /archife|archfey/, "#ff9ad5"),
    V("primigenio", ["El Primigenio", "The Great Old One"], /primigenio|old one/, "#7dff9a"),
    V("celestial", ["El Celestial", "The Celestial"], /celestial/, "#ffe08a", { fx: ["halo", "spin"] }),
    V("filo", ["El Filo maldito", "The Hexblade"], /filo|hexblade/, "#c8d0dc", { fx: ["smoke", "sweep"] }),
    V("insondable", ["El Insondable", "The Fathomless"], /insondable|fathomless/, "#3aa8e0", { fx: ["ripple", "smoke"] })
  ],
  mago: [
    V("evocacion", ["Evocación", "Evocation"], /evoca|evoker/, "#ff8f45", { fx: ["spin", "sparks"] }),
    V("abjuracion", ["Abjuración", "Abjuration"], /abjura/, "#8fdcff"),
    V("adivinacion", ["Adivinación", "Divination"], /adivina|divination/, "#e8d88a"),
    V("conjuracion", ["Conjuración", "Conjuration"], /conjura/, "#d4a8ff"),
    V("encantamiento", ["Encantamiento", "Enchantment"], /encanta|enchant/, "#ff9ad5"),
    V("ilusion", ["Ilusión", "Illusion"], /ilusi|illusion/, "#b4a8ff", { fx: ["spin", "smoke"] }),
    V("nigromancia", ["Nigromancia", "Necromancy"], /nigroman|necroman/, "#8fb48f", { fx: ["spin", "smoke"], glow: "rgba(110, 180, 110, .4)" }),
    V("transmutacion", ["Transmutación", "Transmutation"], /transmuta/, "#a6d58f"),
    V("hoja", ["Canto de la hoja", "Bladesinging"], /canto de la hoja|bladesing/, "#dfe6ee", { fx: ["spin", "sweep"] })
  ]
};
/* Una subclase que no se reconoce: una de cuatro variantes, según su nombre */
const SPARE = ["#ffd27a", "#8fd0ff", "#ff8fb4", "#a6d58f"];
const hash = s => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

export function subclassOf(classId, text) {
  const t = fold(text).trim();
  if (!t) return null;
  const list = SUBCLASS_STYLES[classId] || [];
  const hit = list.find(v => v.words.test(t));
  if (hit) return hit;
  const n = hash(t) % SPARE.length;
  return { key: "x" + n, name: [text, text], b: SPARE[n], spare: true };
}

/* ---------- El estilo de una ficha ---------- */
/* Devuelve lo que necesita quien pinta: las clases CSS, los efectos, el
   motivo y un rótulo para decir de dónde sale («Paladín · Venganza · Elfo») */
export function styleOf(c) {
  if (!c || c.kind === "monster") return null;
  const cls = classIdOf(c.className);
  const base = (cls && CLASS_STYLES[cls]) || NEUTRAL;
  const spId = speciesIdOf(c.race);
  const sub = subclassOf(cls, c.subclass);
  const fx = (sub && sub.fx) || base.fx;
  const light = sub && "light" in sub ? sub.light : !!base.light;
  const classes = ["st", `st-c-${cls || "neutral"}`, spId ? `st-s-${spId}` : "", sub ? `st-v-${cls || "neutral"}-${sub.key}` : "", light ? "st-light" : "st-dark"].filter(Boolean);
  return { cls: cls || "neutral", species: spId, sub, fx, light, motif: base.motif, classes: classes.join(" "), base };
}

const en = lang => lang === "en" ? 1 : 0;
export function styleLabel(st, lang = "es") {
  if (!st) return "";
  const parts = [st.base.name[en(lang)]];
  if (st.sub && !st.sub.spare) parts.push(st.sub.name[en(lang)]);
  if (st.species) parts.push(SPECIES_STYLES[st.species].name[en(lang)]);
  return parts.join(" · ");
}

/* Las capas animadas y el sello: se meten dentro del elemento con estilo */
export function fxHTML(st) {
  if (!st) return "";
  return `<span class="st-fx" aria-hidden="true"><i class="st-tex"></i>${st.fx.map(f => `<i class="sfx sfx-${f}"></i>`).join("")}</span>`;
}
export function sigilHTML(st, title = "") {
  if (!st) return "";
  return `<i class="st-sigil" aria-hidden="true"${title ? ` title="${title.replace(/"/g, "&quot;")}"` : ""}></i>`;
}

/* ---------- El CSS de todos los estilos ---------- */
const varsOf = o => Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => `--st-${k}: ${v};`).join(" ");
export function styleSheet() {
  const out = [];
  for (const [id, s] of Object.entries({ ...CLASS_STYLES, neutral: NEUTRAL })) {
    out.push(`.st-c-${id} { ${varsOf({ a: s.a, b: s.b, glow: s.glow, head: s.head, motif: url(MOTIF[s.motif]) })} }`);
    if (s.tracery) out.push(`.st-c-${id} .st-fx::after { content: ""; position: absolute; inset: 0; background: var(--st-a); opacity: .13;
      -webkit-mask: ${url(TRACERY)} right -20px top -6px / 260px auto no-repeat; mask: ${url(TRACERY)} right -20px top -6px / 260px auto no-repeat; }`);
  }
  for (const [id, s] of Object.entries(SPECIES_STYLES)) out.push(`.st-s-${id} { ${varsOf({ sp: s.sp, tex: s.tex })} }`);
  for (const [cls, list] of Object.entries(SUBCLASS_STYLES)) for (const v of list) {
    const vars = varsOf({ b: v.b, glow: v.glow, head: v.head, a: v.a });
    out.push(`.st-v-${cls}-${v.key} { ${vars} }`);
  }
  SPARE.forEach((c, i) => out.push(`[class*="-x${i}"].st { --st-b: ${c}; }`));
  out.push(`.st { --st-ring: ${url(RING)}; }`);
  return out.join("\n");
}

/* Se mete una vez en la página */
export function ensureStyles() {
  if (typeof document === "undefined" || document.getElementById("st-css")) return;
  const el = document.createElement("style");
  el.id = "st-css";
  el.textContent = styleSheet();
  document.head.appendChild(el);
}

export const CLASS_IDS = Object.keys(CLASS_STYLES);
export const SPECIES_IDS = Object.keys(SPECIES_STYLES);
