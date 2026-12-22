/* Alcance y efectos de ataques y conjuros. Lo usan el servidor y el navegador,
   así que aquí no puede haber nada que toque la página.

   Los libros lo cuentan en prosa («alcance 5 pies o distancia 20/60 pies»,
   «queda envenenado hasta el final de su siguiente turno; repite la
   salvación…»). De ahí sale hasta dónde llega, qué estado pone, cuánto dura y
   qué lo corta. */

/* ---------- Alcance ---------- */
/* Las armas del manual, por si en la ficha no se apuntó el alcance */
const WEAPON_REACH = [
  [/arco largo|longbow/i, 150, 600], [/arco corto|shortbow/i, 80, 320], [/\barco\b/i, 80, 320],
  [/ballesta pesada/i, 100, 400], [/ballesta de mano/i, 30, 120], [/ballesta|crossbow/i, 80, 320],
  [/\bhonda\b|sling/i, 30, 120], [/cerbatana/i, 25, 100], [/mosquete/i, 40, 120], [/pistola/i, 30, 90],
  [/jabalina|javelin/i, 30, 120], [/\bdaga\b|dagger|hacha de mano|martillo ligero|tridente|\bdardo|^lanza$/i, 20, 60],
  [/alabarda|\bguja\b|\bpica\b|l[aá]tigo|lanza de caballer[ií]a/i, 10, 10]
];
const num = t => parseFloat(String(t).replace(",", "."));

/* «alcance 5 pies», «80/320», «9 m», «Toque»: { near, far } en pies, o null si
   no se sabe (y entonces no se le pone pega a nadie). Más allá de «near» y
   hasta «far» se ataca con desventaja. */
export function readReach(text) {
  const t = String(text || "").trim();
  if (!t) return null;
  if (/^(toque|touch)/i.test(t)) return { near: 5, far: 5 };
  const unit = /casilla/i.test(t) ? 5 : /\d\s*(m|metros?)\b/i.test(t) ? 5 / 1.5 : 1;
  const feet = v => Math.round(num(v) * unit / 5) * 5 || Math.round(num(v) * unit);
  const N = "(\\d+(?:[.,]\\d+)?)";
  const pair = t.match(new RegExp(`${N}\\s*(?:m|pies|ft)?\\s*/\\s*${N}`));
  const rest = pair ? t.replace(pair[0], " ") : t;
  const plain = [...rest.matchAll(new RegExp(N, "g"))].map(m => feet(m[1]));
  const near = Math.max(0, pair ? feet(pair[1]) : 0, ...plain);
  if (!near) return null;
  return { near, far: Math.max(near, pair ? feet(pair[2]) : 0) };
}

/* Un ataque de la ficha. Los que piden salvación solo tienen tope si el texto
   lo dice (el cono de un aliento, «que vea a 30 pies o menos»). */
export function attackReach(a, who = null) {
  if (a.max) return { near: a.max, far: a.max };
  const said = readReach(a.range);
  if (said) return said;
  if (a.save || a.level || String(a.range || "").trim()) return null;
  const own = Math.max(5, ((who && who.reach) || 1) * 5);
  const known = WEAPON_REACH.find(([re]) => re.test(a.name || ""));
  return known ? { near: known[1], far: known[2] } : { near: own, far: own };
}

/* Un conjuro: su alcance más lo que ocupa el área, que se puede poner al borde */
export function spellReach(sp) {
  const r = String(sp.range || "").trim();
  if (sp.mode === "hit") return null;                          // va con el golpe del arma
  const span = !sp.shape ? 0 : sp.shape === "square" || sp.shape === "rect" ? sp.size * 2 : sp.size;
  if (/^personal/i.test(r)) {
    const own = r.match(/(\d+) pies/);
    const n = Math.max(own ? +own[1] : 0, span);
    return n ? { near: n, far: n } : null;
  }
  if (/^toque/i.test(r)) return { near: 5 + span, far: 5 + span };
  const m = r.match(/^(\d+)\s*pies$/i);
  if (!m) return null;
  /* Lo que ataca desde donde aparece («a una criatura a 5 pies de ella») o
     salta de uno a otro llega ese trozo más lejos */
  const hop = String(sp.desc || "").match(/a (\d+) pies de (?:ella|él)\b/);
  const n = +m[1] + span + (hop ? +hop[1] : 0);
  return { near: n, far: n };
}

/* null si llega bien; si no, { far, need, text } o { long: true } */
export function reachCheck(reach, feet) {
  if (!reach || feet === null || feet === undefined || !Number.isFinite(feet)) return null;
  if (feet > reach.far) return { out: true, need: reach.far, feet };
  if (feet > reach.near) return { long: true, need: reach.near, feet };
  return null;
}
export const outOfReachText = (name, target, feet, need) =>
  `${name} no llega a ${target}: está a ${feet} pies y alcanza ${need}`;

/* ---------- Estados ---------- */
/* «queda derribado», «apresada», «Agarrado (CD 13 para escapar)» -> id del estado */
export const COND_STEMS = {
  agarrad: "agarrado", apresad: "apresado", asustad: "asustado", aturdid: "aturdido", cegad: "cegado",
  derribad: "derribado", encantad: "encantado", ensordecid: "ensordecido", envenenad: "envenenado",
  incapacitad: "incapacitado", paralizad: "paralizado", petrificad: "petrificado", inconscient: "inconsciente"
};
const ADJ = `(${Object.keys(COND_STEMS).join("|")})(?:[oa]s?|es?)\\b`;
export const COND_RE = new RegExp(`\\b${ADJ}`, "i");
/* Lo que lo pone de verdad («queda…», «cae…»), no «una criatura derribada» */
const APPLY_RE = new RegExp(`\\b(?:quedan?|quedar[áa]n?|caen?|salen?|o|dejar?l[oa]s?|deja)\\s+(?:al objetivo\\s+)?(?:tambi[ée]n\\s+)?${ADJ}`, "gi");
const AND_RE = new RegExp(`^(?:\\s*\\([^)]*\\))?(?:\\s*,|\\s+y|\\s+e)\\s+${ADJ}`, "i");
const BURN_RE = /(?:empiezan? a arder|quedan? en llamas|(?:se )?prenden? fuego|en llamas)/i;
const ABILITY = { fuerza: "str", destreza: "dex", "constitución": "con", constitucion: "con", inteligencia: "int", "sabiduría": "wis", sabiduria: "wis", carisma: "cha" };
const ABIL = "(fuerza|destreza|constituci[oó]n|inteligencia|sabidur[ií]a|carisma)";
const NUMS = { un: 1, una: 1, dos: 2, tres: 3 };
const SIZES = ["diminut", "pequeñ", "median", "grande", "enorme", "gargant"];
export const sizeRank = t => SIZES.findIndex(s => String(t || "").toLowerCase().normalize("NFC").includes(s));

/* Cuánto dura, leído de un trozo de texto. n: turnos; who: de quién son («self»
   el afectado, «src» quien lo pone); at: al empezar o al acabar. */
export function readDuration(text, { self = true } = {}) {
  const t = String(text || "");
  const m = t.match(/hasta (?:el |la )?(final|principio|comienzo|inicio)?\s*(?:de |del )?(su|tu)?\s*(?:siguiente|pr[óo]ximo) turno(?: (del?) (?!(?:e|a)l objetivo))?/i);
  if (m) {
    const mine = m[2] && m[2].toLowerCase() === "tu";
    const other = !m[2] && m[3];                               // «del siguiente turno del kraken»
    return { n: 1, who: mine || other || !self ? "src" : "self", at: /final/i.test(m[1] || "") ? "end" : "start" };
  }
  const d = t.match(/(\d+|una?|dos|tres) (minuto|hora|d[ií]a|asalto|ronda|turno)s?\b/i);
  if (d) {
    const k = NUMS[d[1].toLowerCase()] || +d[1];
    const per = { m: 10, h: 600, d: 1000 }[d[2][0].toLowerCase()] || 1;
    return { n: Math.min(1000, k * per), who: "self", at: "end" };
  }
  return { n: 0, who: "self", at: "end" };
}

/* Qué lo quita antes de tiempo */
function readEnds(text) {
  const t = String(text || "");
  const out = {};
  const again = t.match(new RegExp(`(?:repiten?|hacen? (?:otra|una)|puede repetir) (?:la |una )?(?:salvaci[óo]n)[^.;]{0,60}?(?:al final|al acabar|al terminar|cada turno)`, "i"))
    || t.match(/al final de cada (?:uno de sus turnos|turno suyo|turno) (?:el objetivo )?repite la salvaci[óo]n/i)
    || t.match(new RegExp(`salvaci[óo]n de ${ABIL} (?:al final de cada|que termina el conjuro)`, "i")) || t.match(/\(repite cada turno\)|repiten? cada turno/i);
  if (again) { out.again = true; const ab = again[1] && ABILITY[again[1].toLowerCase()]; if (ab) out.ability = ab; }
  if (/tres [ée]xitos/i.test(t)) out.need = 3;
  if (/(?:repite|repiten)[^.;]{0,50}(?:cada vez que recib|al recibir) ?[ae]?n? ?da[ñn]o|al final de cada turno y al recibir da[ñn]o/i.test(t)) out.hitSave = true;
  else if (/hasta que (?:recib[ae]n?|sufran?) (?:alg[úu]n )?da[ñn]o|hasta recibir da[ñn]o|(?:si|cuando) (?:el objetivo |la criatura )?(?:recibe|sufre) (?:alg[úu]n |cualquier )?da[ñn]o|termina (?:en ella |para [ée]l )?si recibe/i.test(t)) out.hit = "any";
  else if (/(?:hasta que|\bsi\b|cuando)[^.;]{0,70}(?:(?:hag[áa]is|hac[ée]is|haga|hagan|hacen?|causen?|causan?) (?:alg[úu]n )?da[ñn]o|dañéis)/i.test(t)) out.hit = "side";
  return out;
}

/* «recibe 6d6 veneno al principio de cada uno de sus turnos» -> «6d6 veneno» */
function readDot(text) {
  const D = "(\\d+d\\d+(?:\\s*\\+\\s*\\d+)?) (?:de (?:daño (?:de )?)?)?([a-záéíóúñ]+)";
  const W = "(?:al (?:principio|comienzo) de|al empezar) cada (?:uno de sus turnos|turno suyo|turno)(?! del)";
  const m = text.match(new RegExp(`${D} ${W}`, "i")) || text.match(new RegExp(`${W},? (?:recibe )?${D}`, "i"));
  return m ? `${m[1].replace(/\s+/g, "")} ${m[2]}` : "";
}

/* Los estados que pone un trozo de texto, cada uno con su duración */
function condsIn(text) {
  const out = [];
  for (const m of String(text).matchAll(APPLY_RE)) {
    const before = text.slice(Math.max(0, m.index - 40), m.index);
    /* «mientras queda…», «no queda derribado», «si queda agarrado» */
    if (/(?:mientras|no|nunca|si|cuando|ya)\s+$/i.test(before)) continue;
    /* «cegada o ensordecida, a tu elección»: manda la primera */
    if (/^o\s/i.test(m[0]) && out.length) continue;
    const ids = [COND_STEMS[m[1].toLowerCase()]];
    let tail = text.slice(m.index + m[0].length), more;
    while ((more = tail.match(AND_RE))) { ids.push(COND_STEMS[more[1].toLowerCase()]); tail = tail.slice(more[0].length); }
    out.push({ ids, at: m.index, tail });
  }
  const burn = text.match(BURN_RE);
  if (burn && !/objetos? inflamables?[^.]*nadie[^.]*$/i.test(text.slice(0, burn.index).replace(/^.*criatura o un objeto/i, ""))) {
    out.push({ ids: ["en_llamas"], at: burn.index, tail: text.slice(burn.index + burn[0].length) });
  }
  return out;
}

/* Condiciones que la mesa sabe comprobar: tamaño, tipo, vida que le queda y
   carrerilla. «Si el objetivo es mediano o más pequeño, queda derribado». */
function readIf(sentence) {
  const out = {};
  const size = sentence.match(/(diminut|pequeñ|median|grande|enorme|gargant)[oa]?s? o (?:más pequeñ|menor)/i);
  if (size) out.size = sizeRank(size[1]);
  if (/no (?:es|sea)(?: un)? muerto viviente/i.test(sentence)) out.notUndead = true;
  const hp = sentence.match(/(\d+) (?:puntos de golpe|pg|pv) o menos/i);
  if (hp) out.hp = +hp[1];
  const run = sentence.match(/movido(?: al menos)? (\d+) pies/i);
  if (run) out.run = +run[1];
  return out;
}

const tidy = e => Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== false && v !== 0));

/* Lee los efectos de una línea del bestiario o de un ataque escrito a mano */
export function readEffects(line, { save = false } = {}) {
  let t = String(line || "").normalize("NFC");
  t = t.split(/\s[—–]\s/).slice(1).join(" — ") || t;
  /* Los que piden salvación solo aplican lo que va detrás de «Fallo:» */
  let inner = "";
  if (!save) {
    const sub = t.match(new RegExp(`salvaci[óo]n de ${ABIL}\\s*:?\\s*CD\\s*(\\d+)|CD\\s*(\\d+) (?:de )?${ABIL}`, "i"));
    if (sub && !/para escapar/i.test(t.slice(sub.index, sub.index + 40))) inner = `${ABILITY[(sub[1] || sub[4]).toLowerCase()]} ${sub[2] || sub[3]}`;
  }
  const failAt = t.search(/(?:primer )?fallo:/i);
  let main = failAt >= 0 ? t.slice(failAt).replace(/^(?:primer )?fallo:/i, "") : t;
  const second = main.match(/segundo fallo:([^]*?)(?=(?:tercer fallo|éxito|en ambos casos|fallos posteriores):?|$)/i);
  main = main.split(/(?:segundo fallo|éxito|fallos posteriores)\s*:|en ambos casos/i)[0];
  /* Lo que el estado hace mientras dura no son estados nuevos */
  const sentences = main.split(/(?<=[.])\s+/);
  const found = [];
  sentences.forEach((s, i) => {
    if (/regurgita/i.test(s)) return;                          // eso le pasa a quien ya se ha tragado
    const head = s.replace(/mientras[^,.;]*(?:,|$)/i, m => " ".repeat(m.length));
    for (const c of condsIn(head)) {
      if (/falla por 5|por 5 o más/i.test(s.slice(0, c.at + 60)) && c.at > s.search(/por 5/i) && s.search(/por 5/i) >= 0) continue;
      found.push({ ...c, s, i, rest: s.slice(c.at) + " " + sentences.slice(i + 1).join(" ") });
    }
  });
  const all = main + " " + (second ? second[1] : "");
  const ends = readEnds(all + " " + t.slice(t.toLowerCase().indexOf("éxito:") + 1 || t.length));
  const dot = readDot(main);
  const out = [];
  for (const f of found) {
    const cond = readIf(f.s.slice(0, f.at) || "");
    /* La duración va pegada al estado, o en la frase siguiente si habla de ella */
    let d = readDuration(f.rest.split(/[.;](?:\s|$)/)[0], {});
    if (!d.n) { const m = all.match(/(?:al cabo de|tras|después de|durante|dura) (?:un|1) minuto/i); if (m) d = { n: 10, who: "self", at: "end" }; }
    if (!d.n && ends.again) d = { n: 10, who: "self", at: "end" };
    /* «agarrado (escapar CD 14) y apresado mientras dure la presa» */
    if (f.ids.includes("agarrado") && /mientras[^.]*apresad|apresad[^.]*mientras/i.test(main) && !f.ids.includes("apresado")) f.ids.push("apresado");
    for (const id of f.ids) {
      if (out.some(e => e.id === id)) continue;
      const fixed = id === "derribado";                        // de pie se pone uno cuando quiere
      out.push(tidy({
        id, n: d.n, who: d.n ? d.who : undefined, at: d.n ? d.at : undefined,
        save: inner, again: !fixed && ends.again, ability: ends.ability, hit: fixed ? undefined : ends.hit, hitSave: ends.hitSave, need: ends.need,
        ...cond, dot: !fixed && !out.some(e => e.dot) ? dot : undefined
      }));
    }
  }
  /* «Segundo fallo: queda petrificado»: lo que pasa si vuelve a fallar */
  if (second && out.length) {
    const [n] = condsIn(second[1]);
    if (n) {
      const d = readDuration(second[1].slice(n.at));
      out[0].again = true;
      out[0].next = tidy({ id: n.ids[0], n: d.n, hit: ends.hit, again: /repite/i.test(second[1]) });
      if (!out[0].n) out[0].n = 1;
    }
  }
  return out.slice(0, 4);
}

/* Los de un conjuro: su estado, más lo que diga la descripción */
export function spellEffects(sp) {
  const desc = String(sp.desc || "").normalize("NFC").split(/A niveles superiores:/i)[0];
  /* El castigo abrasador prende al objetivo: arde cada turno hasta que se salve */
  if (!sp.cond && /fuego extra y, al principio de cada turno suyo/i.test(desc)) sp = { ...sp, cond: "en_llamas", condRounds: 10 };
  if (!sp.cond) return [];
  const ends = readEnds(desc);
  const near = condsIn(desc).find(c => c.ids.includes(sp.cond));
  let d = readDuration(near ? near.tail.split(/[.;](?:\s|$)/)[0] : desc);
  if (d.n !== 1 || (!near && sp.condRounds > 1)) d = { ...d, n: 0 };
  /* «hasta tu siguiente turno», y si no, las rondas que lleva apuntadas */
  if (!d.n) {
    const own = readDuration(sp.duration || "");
    d = { n: sp.condRounds || (/instant/i.test(sp.duration || "") ? 0 : own.n), who: "self", at: "end" };
  }
  const ids = [sp.cond, ...(near ? near.ids.filter(x => x !== sp.cond) : [])];
  const next = /si falla, queda inconsciente/i.test(desc) ? { id: "inconsciente", n: 10, hit: ends.hit }
    : /tres fallos queda petrificad/i.test(desc) ? { id: "petrificado", n: 10 } : undefined;
  const dot = readDot(desc);
  return ids.map((id, i) => {
    const fixed = id === "derribado" && !ends.again;
    return tidy({ id, n: fixed ? 0 : d.n, who: d.n ? d.who : undefined, at: d.n ? d.at : undefined,
      again: !fixed && (ends.again || !!next), ability: ends.ability, hit: fixed ? undefined : ends.hit, hitSave: ends.hitSave, need: ends.need,
      dot: i ? undefined : dot, next: i ? undefined : next });
  });
}

/* Los efectos llegan del navegador y se guardan: solo entra lo conocido */
const IDS = new Set([...Object.values(COND_STEMS), "en_llamas", "invisible"]);
const ABS = ["str", "dex", "con", "int", "wis", "cha"];
const SAVE_RE = /^(str|dex|con|int|wis|cha) \d{1,2}$/;
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.trunc(Number(v) || 0)));
export function normalizeEffect(e, deep = true) {
  if (!e || typeof e !== "object" || !IDS.has(e.id)) return null;
  const out = {
    id: e.id, n: int(e.n, 0, 1000), who: e.who === "src" ? "src" : "self", at: e.at === "start" ? "start" : "end",
    save: SAVE_RE.test(e.save) ? e.save : "", again: !!e.again, ability: ABS.includes(e.ability) ? e.ability : "",
    hit: ["any", "side"].includes(e.hit) ? e.hit : "", hitSave: !!e.hitSave, need: int(e.need, 0, 5),
    size: e.size === undefined ? undefined : int(e.size, 0, 5), notUndead: !!e.notUndead, hp: int(e.hp, 0, 999), run: int(e.run, 0, 200),
    dot: /^\d{1,2}d\d{1,3}(\+\d{1,3})? [\wáéíóúñ]{1,14}$/i.test(e.dot || "") ? e.dot : "",
    next: deep ? normalizeEffect(e.next, false) : null
  };
  const slim = tidy(out);
  if (out.size === 0) slim.size = 0;
  return slim;
}
export const normalizeEffects = list => (Array.isArray(list) ? list : []).map(e => normalizeEffect(e)).filter(Boolean).slice(0, 4);

/* Lo que se recuerda de un estado puesto por un ataque o un conjuro:
   by/name  quién y con qué; g: los que entraron juntos se van juntos
   of/at    de quién es el turno que cuenta (sin «of», del afectado) y si al
            empezar o al acabar; hold: el turno en el que se puso no cuenta
   again    «con 14»: repite la salvación al acabar su turno; hitSave, al recibir daño
   hit      se va con cualquier daño («any») o con el de quien lo puso y los suyos («side»)
   conc     dura lo que la concentración de «by» en ese conjuro */
export function normalizeCondInfo(raw, conditions = []) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, e] of Object.entries(raw)) {
    if (!IDS.has(id) || !conditions.includes(id) || !e || typeof e !== "object") continue;
    const str = (v, n) => String(v || "").slice(0, n);
    out[id] = tidy({
      by: str(e.by, 40), name: str(e.name, 60), side: ["pc", "monster"].includes(e.side) ? e.side : "", g: str(e.g, 40), of: str(e.of, 40),
      at: e.at === "start" ? "start" : "", hold: !!e.hold,
      again: SAVE_RE.test(e.again) ? e.again : "", hitSave: SAVE_RE.test(e.hitSave) ? e.hitSave : "",
      hit: ["any", "side"].includes(e.hit) ? e.hit : "", conc: str(e.conc, 60), secret: !!e.secret, need: int(e.need, 0, 5), ok: int(e.ok, 0, 5), ko: int(e.ko, 0, 5),
      dot: /^\d{1,2}d\d{1,3}(\+\d{1,3})? [\wáéíóúñ]{1,14}$/i.test(e.dot || "") ? e.dot : "", next: normalizeEffect(e.next, false)
    });
  }
  return out;
}

/* «hasta el final de su turno», «10 turnos»: para leerlo en la ficha */
export function durationText(n, info = {}) {
  if (!n) return "";
  if (info.of && n === 1) return info.at === "start" ? "hasta el turno de quien lo puso" : "hasta que acabe el turno de quien lo puso";
  if (n >= 600) return `${Math.round(n / 600)} h`;
  return n === 1 ? "1 turno" : `${n} turnos`;
}
