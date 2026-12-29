/* Alcance de los ataques y efectos con su duración: lo que se lee del texto y
   lo que hace el servidor con ello */
import test from "node:test";
import assert from "node:assert/strict";
import { normalizeChar, normalizeMap, normalizeSpell, parseAttackLine } from "../public/js/schema.js";
import { SPELL_LIBRARY } from "../public/js/spells.js";
import { CATALOG } from "../public/js/catalog.js";
import { readReach, attackReach, spellReach, readEffects, spellEffects } from "../public/js/ataques-core.js";
import { createEngine } from "../public/js/engine.js";

const DM = { id: "dm1", name: "DM", role: "dm", charId: null };
const ANA = { id: "p1", name: "Ana", role: "player", charId: "pc" };
const spell = id => normalizeSpell(SPELL_LIBRARY.find(s => s.id === id));

/* Una mesa pequeña: un personaje y dos monstruos en fila */
function mesa(over = {}) {
  let n = 0;
  const eng = createEngine({ rid: () => "id" + n++ });
  const at = (id, x, extra) => normalizeChar({ id, name: id, ac: 1, hp: 200, maxHp: 200, mapId: "m", mx: x, my: 5, ...extra });
  const chars = [
    at("pc", 5, { kind: "pc", level: 9, con: 10, castAbility: "cha", spellDC: 30, spellAtk: 20, slots: [9, 9, 9, 9, 9], ...over.pc }),
    at("orco", 6, { kind: "monster", ...over.orco }), at("lobo", 15, { kind: "monster", ...over.lobo })
  ];
  eng.doc = { ...eng.doc, chars, maps: [normalizeMap({ id: "m", name: "m", cols: 40, rows: 20 })] };
  eng.doc.session = { ...eng.doc.session, activeMapId: "m", showMapToParty: true, revealAll: true, combat: { on: true, order: ["pc", "orco", "lobo"], index: 0, round: 1 }, ...over.session };
  const c = id => eng.doc.chars.find(x => x.id === id);
  const step = async (k = 1) => { for (let i = 0; i < k; i++) await eng.run(DM, [{ type: "combat.step", dir: 1 }]); };
  /* +30 contra CA 1: solo falla la pifia, que se repite */
  const attack = async (attackerId, targetId, attack, who = DM, more = {}) => {
    for (let i = 0; i < 40; i++) {
      const r = await eng.run(who, [{ type: "attack.resolve", attackerId, targetId, attack: { name: "Golpe", atk: 30, damage: "1", ...attack }, ...more }]);
      const last = eng.doc.log.filter(e => e.kind === "attack").pop();
      if (r.error || attack.save || !last || !last.fumble) return r;
    }
  };
  return { eng, c, step, attack, log: () => eng.doc.log.map(e => e.text).join("\n") };
}

/* ---------- Leer el alcance ---------- */
test("el alcance se lee de cualquier forma de escribirlo", () => {
  assert.deepEqual(readReach("alcance 5 pies"), { near: 5, far: 5 });
  assert.deepEqual(readReach("alcance 5 pies o distancia 20/60 pies"), { near: 20, far: 60 });
  assert.deepEqual(readReach("80/320"), { near: 80, far: 320 });
  assert.deepEqual(readReach("1,5 m"), { near: 5, far: 5 });
  assert.deepEqual(readReach("9 m"), { near: 30, far: 30 });
  assert.deepEqual(readReach("range 120 feet"), { near: 120, far: 120 });
  assert.deepEqual(readReach("2 casillas"), { near: 10, far: 10 });
  assert.deepEqual(readReach("Toque"), { near: 5, far: 5 });
  assert.equal(readReach("a la vista"), null);
  /* Sin apuntar: el arma del manual, o cuerpo a cuerpo */
  assert.deepEqual(attackReach({ name: "Arco largo", range: "" }), { near: 150, far: 600 });
  assert.deepEqual(attackReach({ name: "Espada larga", range: "" }), { near: 5, far: 5 });
  assert.deepEqual(attackReach({ name: "Garra", range: "" }, { reach: 2 }), { near: 10, far: 10 });
  assert.equal(attackReach({ name: "Aliento", save: "dex 13", range: "" }), null);
  assert.equal(attackReach({ name: "Rayo", level: 1, range: "" }), null);
});

test("los conjuros suman su área, y los personales miden desde quien lanza", () => {
  const far = id => (spellReach(spell(id)) || {}).far;
  assert.equal(far("rayo-de-fuego"), 120);
  assert.equal(far("bola-de-fuego"), 170);
  assert.equal(far("manos-ardientes"), 15);
  assert.equal(far("curar-heridas"), 5);
  assert.equal(far("arma-espiritual"), 65);
  assert.equal(far("castigo-colerico"), undefined);
});

/* ---------- Leer los efectos ---------- */
test("los efectos del bestiario salen del texto con su duración y lo que los corta", () => {
  const eff = l => parseAttackLine(l).effects;
  assert.deepEqual(eff("Mordisco — +4 al ataque — 1d4+2 perforante, y el objetivo queda envenenado hasta el principio del siguiente turno del ciempiés · alcance 5 pies"),
    [{ id: "envenenado", n: 1, who: "src", at: "start" }]);
  const [wolf] = eff("Mordisco — +4 al ataque — 1d6+2 perforante. Si el objetivo es mediano o más pequeño, queda derribado · alcance 5 pies");
  assert.equal(wolf.id, "derribado"); assert.equal(wolf.size, 2); assert.equal(wolf.n, undefined);
  const burn = parseAttackLine("Toque — +4 al ataque — 2d4+2 fuego. Si el objetivo es una criatura o un objeto inflamable que nadie lleva puesto ni carga, empieza a arder. · alcance 5 pies");
  assert.equal(burn.effects[0].id, "en_llamas");
  /* A un objeto inflamable, no a una criatura */
  assert.deepEqual(eff("Arrojar llamas — +5 al ataque — 5d6 fuego. Si el objetivo es un objeto inflamable que nadie lleva puesto ni carga, empieza a arder. · distancia 150 pies"), []);
  /* «una criatura derribada» es a quién se le hace, no lo que le pasa */
  const stomp = parseAttackLine("Pisotear — CD 16 de Destreza — una criatura derribada a 5 pies o menos. Fallo: 2d10+6 contundente. Éxito: la mitad del daño.");
  assert.deepEqual(stomp.effects, []); assert.equal(stomp.max, 5); assert.equal(stomp.half, true);
  const [medusa] = eff("Mirada petrificadora — CD 13 de Constitución — cada criatura en un cono de 30 pies. Primer fallo: queda apresada y repite la salvación al final de su siguiente turno si sigue apresada; si la supera, se libra. Segundo fallo: queda petrificada en vez de apresada.");
  assert.equal(medusa.again, true); assert.equal(medusa.next.id, "petrificado");
  const [ghast] = readEffects("Garra — +5 al ataque — 2d6 cortante. Salvación de Constitución: CD 10. Fallo: el objetivo queda paralizado hasta el final de su siguiente turno.");
  assert.equal(ghast.save, "con 10"); assert.equal(ghast.n, 1);
  /* Todo el bestiario se lee sin inventarse nada raro */
  let n = 0;
  for (const b of CATALOG) for (const f of ["actions", "bonus", "reactions", "legendary"]) for (const l of String(b[f] || "").split("\n")) {
    const a = parseAttackLine(l);
    if (a) for (const e of a.effects) { n++; assert.ok(e.id && (e.n || 0) <= 1000, l); }
  }
  assert.ok(n > 200, `${n} efectos`);
});

test("los conjuros dicen qué ponen, cuánto dura y qué lo quita", () => {
  const e = id => spellEffects(spell(id))[0];
  assert.equal(e("hechizar-persona").hit, "side"); assert.equal(e("hechizar-persona").n, 600);
  assert.equal(e("inmovilizar-persona").again, true);
  assert.equal(e("dominar-persona").hitSave, true);
  assert.equal(e("dormir").next.id, "inconsciente");
  assert.deepEqual([e("castigo-abrasador").id, e("castigo-abrasador").dot], ["en_llamas", "1d6 fuego"]);
  assert.deepEqual(spellEffects(spell("patron-hipnotico")).map(x => x.id), ["encantado", "incapacitado"]);
});

/* ---------- El servidor: alcance ---------- */
test("un ataque que no llega se rechaza y dice por qué", async () => {
  const { eng, c, attack } = mesa();
  const r = await attack("pc", "lobo", { name: "Espada", range: "alcance 5 pies" }, ANA);
  assert.equal(r.error, "Espada no llega a lobo: está a 50 pies y alcanza 5");
  assert.equal(c("lobo").hp, 200);
  assert.equal((await attack("pc", "orco", { range: "alcance 5 pies" }, ANA)).error, null);
  assert.ok(c("orco").hp < 200);
  /* El jugador no se lo salta; el DM, si quiere, sí */
  assert.ok((await attack("pc", "lobo", { range: "5 pies" }, ANA, { force: true })).error);
  assert.equal((await attack("pc", "lobo", { range: "5 pies" }, DM, { force: true })).error, null);
  /* Fuera del mapa no hay nada que medir */
  await eng.run(DM, [{ type: "char.patch", id: "lobo", fields: { mapId: "", mx: null, my: null } }]);
  assert.equal((await attack("pc", "lobo", { range: "5 pies" }, ANA)).error, null);
});

test("a distancia larga se tira con desventaja", async () => {
  const { attack, eng } = mesa();
  assert.equal((await attack("pc", "lobo", { range: "20/60" }, ANA)).error, null);
  const last = eng.doc.log.filter(e => e.kind === "attack").pop();
  assert.match(last.detail, /a distancia larga, con desventaja/);
});

test("un conjuro que no llega no gasta el espacio", async () => {
  const { eng, c } = mesa({ pc: { spellbook: [spell("hechizar-persona"), spell("bola-de-fuego")] }, lobo: { mx: 20 } });
  const cast = (spellId, targets) => eng.run(ANA, [{ type: "spell.cast", casterId: "pc", spellId, slot: 3, targets }]);
  assert.match((await cast("hechizar-persona", ["lobo"])).error, /no llega a lobo: está a 75 pies y alcanza 30/);
  assert.equal(c("pc").slotsUsed[2], 0);
  assert.equal((await cast("bola-de-fuego", ["lobo"])).error, null);
  assert.equal(c("pc").slotsUsed[2], 1);
});

/* ---------- El servidor: efectos ---------- */
test("«hasta el final de su siguiente turno» dura justo eso", async () => {
  const { c, attack, step, log } = mesa();
  await attack("pc", "orco", { effects: [{ id: "aturdido", n: 1 }] });
  assert.deepEqual(c("orco").conditions, ["aturdido"]);
  await step();                                            // empieza el orco
  assert.ok(c("orco").conditions.includes("aturdido"));
  await step();                                            // acaba el orco
  assert.deepEqual(c("orco").conditions, []);
  assert.deepEqual(c("orco").condInfo, {});
  assert.match(log(), /orco: se le pasa aturdido/);
});

test("«hasta el principio de mi siguiente turno» y «hasta el final» se cuentan con los de quien ataca", async () => {
  const { c, attack, step } = mesa();
  await attack("pc", "orco", { effects: [{ id: "envenenado", n: 1, who: "src", at: "start" }] });
  await attack("pc", "lobo", { range: "60", effects: [{ id: "cegado", n: 1, who: "src", at: "end" }] });
  await step(2);
  assert.ok(c("orco").conditions.includes("envenenado"), "su propio turno no lo quita");
  await step();                                            // vuelve a empezar el pc
  assert.ok(!c("orco").conditions.includes("envenenado"));
  assert.ok(c("lobo").conditions.includes("cegado"), "aún queda el turno del que ataca");
  await step();
  assert.ok(!c("lobo").conditions.includes("cegado"));
});

test("si quien lo puso cae y se le salta el turno, el efecto se acaba igual", async () => {
  const { eng, c, attack, step } = mesa({ session: { autoSkipDown: true } });
  await step();                                            // turno del orco
  await attack("orco", "pc", { effects: [{ id: "envenenado", n: 1, who: "src", at: "start" }] });
  await eng.run(DM, [{ type: "hp.apply", id: "orco", damage: 999 }]);
  await step(3);
  assert.deepEqual(c("pc").conditions, []);
});

test("un minuto son diez turnos suyos, y volver atrás no gasta ninguno", async () => {
  const { eng, c, attack, step } = mesa();
  await attack("pc", "orco", { effects: [{ id: "asustado", n: 10 }] });
  await step(2);
  assert.equal(c("orco").condMeta.asustado, 9);
  await eng.run(DM, [{ type: "combat.step", dir: -1 }]);
  assert.equal(c("orco").condMeta.asustado, 9);
  await step(3 * 9 + 1);
  assert.deepEqual(c("orco").conditions, []);
});

test("al acabar el turno repite la salvación; superarla lo quita y fallarla puede empeorarlo", async () => {
  const a = mesa();
  await a.attack("pc", "orco", { save: "con 99", damage: "0", effects: [{ id: "paralizado", n: 10, again: true }] });
  assert.ok(a.c("orco").conditions.includes("paralizado"));
  await a.step(2);
  assert.match(a.log(), /orco: salvación de Constitución \d+ · falla y sigue paralizado/);
  a.c("orco").condInfo.paralizado.again = "con 1";
  await a.step(3);
  assert.deepEqual(a.c("orco").conditions, []);
  assert.match(a.log(), /la supera y deja de estar paralizado/);

  const b = mesa();
  await b.attack("pc", "orco", { save: "con 99", damage: "0", effects: [{ id: "incapacitado", n: 1, again: true, next: { id: "inconsciente", n: 10, hit: "any" } }] });
  await b.step(2);
  assert.deepEqual(b.c("orco").conditions, ["inconsciente"]);
  assert.equal(b.c("orco").condMeta.inconsciente, 10);
  await b.eng.run(DM, [{ type: "hp.apply", id: "orco", damage: 1 }]);
  assert.deepEqual(b.c("orco").conditions, [], "un golpe lo despierta");
});

test("encantado se va al recibir daño, y el de un conjuro solo si pega su bando", async () => {
  const { eng, c, attack, log } = mesa({ pc: { spellbook: [spell("hechizar-persona")] } });
  /* A mano por el DM */
  await eng.run(DM, [{ type: "char.patch", id: "lobo", fields: { conditions: ["encantado", "agarrado"] } }]);
  await eng.run(DM, [{ type: "hp.apply", id: "lobo", damage: 3 }]);
  assert.deepEqual(c("lobo").conditions, ["agarrado"]);
  assert.match(log(), /lobo recibe daño y deja de estar encantado/);
  /* Del conjuro: un golpe de otro monstruo no lo rompe; el del grupo, sí */
  await eng.run(ANA, [{ type: "spell.cast", casterId: "pc", spellId: "hechizar-persona", slot: 1, targets: ["orco"] }]);
  assert.ok(c("orco").conditions.includes("encantado"));
  await attack("lobo", "orco", { range: "100" });
  assert.ok(c("orco").conditions.includes("encantado"));
  await attack("pc", "orco", {});
  assert.ok(!c("orco").conditions.includes("encantado"));
});

test("lo que dura una concentración se va con ella, y los que entraron juntos se van juntos", async () => {
  const { eng, c, log } = mesa({ pc: { spellbook: [spell("patron-hipnotico"), spell("inmovilizar-persona")] } });
  await eng.run(ANA, [{ type: "spell.cast", casterId: "pc", spellId: "patron-hipnotico", slot: 3, targets: ["orco", "lobo"] }]);
  assert.deepEqual(c("orco").conditions, ["encantado", "incapacitado"]);
  await eng.run(DM, [{ type: "hp.apply", id: "orco", damage: 1 }]);
  assert.deepEqual(c("orco").conditions, []);
  assert.deepEqual(c("lobo").conditions, ["encantado", "incapacitado"]);
  await eng.run(ANA, [{ type: "char.patch", id: "pc", fields: { concentration: "" } }]);
  assert.deepEqual(c("lobo").conditions, []);
  assert.match(log(), /lobo deja de estar encantado, incapacitado/);
});

test("quedar aturdido quita la concentración y suelta la presa", async () => {
  const { eng, c, attack } = mesa({ pc: { concentration: "Bendición" } });
  await attack("orco", "pc", { effects: [{ id: "agarrado" }] });
  assert.deepEqual(c("pc").conditions, ["agarrado"]);
  await attack("pc", "orco", { effects: [{ id: "aturdido", n: 1 }] });
  assert.deepEqual(c("pc").conditions, [], "quien agarra ya no puede sujetar");
  await attack("orco", "pc", { effects: [{ id: "paralizado", n: 1 }] });
  assert.equal(c("pc").concentration, "");
  await eng.run(DM, [{ type: "char.remove", id: "lobo" }]);
});

test("inmunidades, tamaño y carrerilla se respetan", async () => {
  const { c, attack, log } = mesa({ orco: { immunities: "Veneno; agotamiento, envenenado", size: "Enorme" } });
  await attack("pc", "orco", { effects: [{ id: "envenenado", n: 10 }, { id: "derribado", size: 2 }, { id: "asustado", run: 20 }] });
  assert.deepEqual(c("orco").conditions, []);
  assert.match(log(), /es inmune a envenenado · es demasiado grande para quedar derribado · sin 20 pies de carrerilla no queda asustado/);
});

test("el veneno que quema cada turno hace daño al empezar y respeta la inmunidad", async () => {
  const { c, attack, step, log } = mesa();
  await attack("pc", "orco", { damage: "0", effects: [{ id: "envenenado", n: 10, dot: "2d6 veneno" }] });
  const before = c("orco").hp;
  await step();
  assert.ok(c("orco").hp <= before - 2);
  assert.match(log(), /orco sufre \d+ de veneno por estar envenenado/);
});

test("al terminar el combate se van los efectos por turnos, no los que puso el DM", async () => {
  const { eng, c, attack } = mesa();
  await attack("pc", "orco", { effects: [{ id: "asustado", n: 10 }] });
  await eng.run(DM, [{ type: "char.patch", id: "lobo", fields: { conditions: ["cegado"], condMeta: { cegado: 5 } } }]);
  await eng.run(DM, [{ type: "session.patch", fields: { combat: { on: false, round: 1, index: 0, order: [] } } }]);
  assert.deepEqual(c("orco").conditions, []);
  assert.deepEqual(c("lobo").conditions, ["cegado"]);
});

test("salvación superada: la mitad solo si el texto lo dice", async () => {
  const { c, attack } = mesa();
  await attack("pc", "orco", { save: "dex 1", damage: "20", half: false });
  assert.equal(c("orco").hp, 200);
  await attack("pc", "orco", { save: "dex 1", damage: "20" });
  assert.equal(c("orco").hp, 190);
});

test("un navegador no puede colar datos raros en los efectos", async () => {
  const { eng, c, attack } = mesa();
  await attack("pc", "orco", { effects: [{ id: "__proto__" }, { id: "cegado", n: 1e9, dot: "9999d9999 x", next: { id: "malo" } }] });
  assert.equal(c("orco").condMeta.cegado, 1000);
  assert.equal(c("orco").condInfo.cegado.dot, undefined);
  await eng.run(DM, [{ type: "char.patch", id: "orco", fields: { condInfo: { cegado: { again: "con 1" } } } }]);
  assert.equal(c("orco").condInfo.cegado.again, undefined);
});

test("los enemigos se ordenan y se agrupan", async () => {
  const { groupFoes } = await import("../public/js/foes-order.js");
  const m = (name, hp, extra) => ({ id: name, name, hp, discovered: true, ...extra });
  const list = [m("Orco 10", 5), m("orco 2", 5), m("Ánima", 0), m("Zombi", 0), m("Bruja", 5, { discovered: false }), m("Espía", 5, { hidden: true })];
  const view = (v, combat) => groupFoes(list, v, combat).map(g => [g.key, g.list.map(c => c.name).join()]);
  assert.deepEqual(view("az"), [["all", "Ánima,Bruja,Espía,orco 2,Orco 10,Zombi"]]);
  assert.deepEqual(view("vida"), [["up", "Bruja,Espía,orco 2,Orco 10"], ["down", "Ánima,Zombi"]]);
  assert.deepEqual(view("combate", { on: true, order: ["orco 2", "Zombi"] }),
    [["fight", "orco 2"], ["seen", "Orco 10"], ["unseen", "Bruja,Espía"], ["down", "Ánima,Zombi"]]);
  assert.deepEqual(view("combate", { on: false, order: ["orco 2"] })[0], ["seen", "orco 2,Orco 10"]);
  assert.deepEqual(groupFoes([], "vida"), []);
});

/* ---------- Apuntar ---------- */
test("el jugador marca a su objetivo en su turno, y se suelta al pasarlo", async () => {
  const { eng, step } = mesa({ lobo: { hidden: true } });
  const aim = (from, to, who = ANA) => eng.run(who, [{ type: "aim.set", from, to, src: "pick" }]);
  assert.equal((await aim("pc", ["orco"])).error, null);
  assert.deepEqual(eng.doc.session.aims.map(a => [a.from, a.to, a.src]), [["pc", "orco", "pick"]]);
  assert.match((await aim("pc", ["lobo"])).error, /No ves/, "oculto por el DM");
  assert.match((await aim("orco", ["pc"])).error, /tu personaje/);
  assert.match((await aim("pc", ["pc"])).error, /No ves/);
  await step();
  assert.ok(!eng.doc.session.aims.some(a => a.src === "pick"));
  assert.match((await aim("pc", ["orco"])).error, /en tu turno/);
  /* El DM marca; que el jugador suelte lo suyo no le quita la marca */
  await aim("orco", ["pc"], DM);
  await aim("pc", []);
  assert.ok(eng.doc.session.aims.some(a => a.from === "orco" && a.src === "pick"));
});

test("en la hoja, cada campo de un ataque tiene un nombre propio", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../public/js/hoja.js", import.meta.url), "utf8");
  const row = src.slice(src.indexOf("const weaponRow"), src.indexOf("export function parseHit"));
  const names = [...row.matchAll(/<(?:input|select|textarea) data-w="(\w+)"/g)].map(m => m[1]);
  assert.ok(names.includes("fxhit") && names.includes("hit"));
  assert.deepEqual(names, [...new Set(names)]);
});
