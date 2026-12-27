/* Estados nuevos: En llamas quema al empezar el turno; auras de todos */
import test from "node:test";
import assert from "node:assert/strict";
import { CONDITIONS, normalizeChar } from "../public/js/schema.js";
import { createEngine } from "../public/js/engine.js";
import { AURA_IDS, auraFront } from "../public/js/auras.js";

test("en llamas está entre los estados y todos tienen su aura", () => {
  assert.ok(CONDITIONS.some(c => c.id === "en_llamas" && c.name === "En llamas"));
  for (const c of CONDITIONS) assert.ok(AURA_IDS.includes(c.id), `sin aura: ${c.id}`);
});

test("en llamas quita 1d4 de fuego al empezar su turno, según resistencias", async () => {
  let n = 0;
  const eng = createEngine({ rid: () => "id" + n++ });
  const dm = { id: "dm1", name: "DM", role: "dm", charId: null };
  const mk = (id, extra) => normalizeChar({ id, name: id, kind: "monster", hp: 30, maxHp: 30, conditions: ["en_llamas"], ...extra });
  eng.doc = { ...eng.doc, chars: [mk("a"), mk("b", { resistances: "Fuego" }), mk("c", { immunities: "Fuego, veneno; envenenado" }), mk("d", { conditions: [] })] };
  eng.doc.session = { ...eng.doc.session, combat: { on: true, order: ["d", "a", "b", "c"], index: 0, round: 1 } };
  const hp = id => eng.doc.chars.find(c => c.id === id).hp;
  await eng.run(dm, [{ type: "combat.step", dir: 1 }]);           // empieza a
  assert.ok(hp("a") >= 26 && hp("a") <= 29, "a pierde 1d4");
  await eng.run(dm, [{ type: "combat.step", dir: 1 }]);           // empieza b (resiste)
  assert.ok(hp("b") >= 28 && hp("b") <= 30, "b pierde la mitad");
  await eng.run(dm, [{ type: "combat.step", dir: 1 }]);           // empieza c (inmune)
  assert.equal(hp("c"), 30);
  const before = hp("b");
  await eng.run(dm, [{ type: "combat.step", dir: -1 }]);          // atrás, a b: no vuelve a arder
  assert.equal(hp("b"), before);
  assert.ok(eng.doc.log.some(e => /^a arde: \d de fuego/.test(e.text)));
});

test("paralizado y concentrado brillan con un sprite ya pintado, sin shadowBlur", () => {
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 0, height: 0,
      getContext: () => ({
        createRadialGradient: () => ({ addColorStop() {} }),
        fillRect() {}
      })
    })
  };
  try {
    let sprites = 0, blurs = 0, strokes = 0;
    const ctx = {
      globalAlpha: 1,
      save() {}, restore() {}, translate() {}, rotate() {},
      beginPath() {}, moveTo() {}, lineTo() {}, arc() {},
      stroke() { strokes++; },
      drawImage() { sprites++; }
    };
    Object.defineProperty(ctx, "shadowBlur", { set(v) { if (v > 0) blurs++; } });
    for (const t of [0, 110, 220, 330]) auraFront(ctx, ["paralizado", "concentrado"], 50, 50, 30, t);
    assert.ok(strokes > 0, "se pintan los rayos y las runas");
    assert.ok(sprites > 0, "el brillo sale del sprite, también en pantallas táctiles");
    assert.equal(blurs, 0, "sin shadowBlur, que es lo caro en una tableta");
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});
