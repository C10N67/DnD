/* Dados 3D: la forma de cada dado, que la caída acabe con el resultado de
   verdad arriba, y que cada tirada guarde sus dados (limpios) en el registro */

import test from "node:test";
import assert from "node:assert/strict";
import { shapeOf, simulate, labelsFor, expand, shouldShowRoll, dot, qRot, DICE_QUALITY, dicePacer } from "../public/js/dice3d-core.js";
import { roll, diceOf, cleanDice } from "../public/js/dice.js";
import { createEngine } from "../public/js/engine.js";
import "../public/js/spells.js";

const seeded = s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

test("cada dado tiene sus caras, planas y hacia fuera", () => {
  for (const [f, faces] of [[4, 4], [6, 6], [8, 8], [10, 10], [12, 12], [20, 20]]) {
    const sh = shapeOf(f);
    assert.equal(sh.F.length, faces, `d${f}`);
    sh.F.forEach((face, i) => {
      const d = face.map(v => dot(sh.V[v], sh.normals[i]));
      assert.ok(Math.max(...d) - Math.min(...d) < 0.01, `d${f}: la cara ${i} es plana`);
      assert.ok(d[0] > 0, `d${f}: la cara ${i} mira hacia fuera`);
    });
  }
});

test("la caída acaba en reposo, dentro de la pantalla y con el número que salió arriba", () => {
  const R = seeded(42);
  for (let round = 0; round < 6; round++) {
    const asked = [{ f: 20, v: 1 + round * 3 }, { f: 6, v: 1 + round }, { f: 4, v: 1 + (round % 4) }, { f: 100, v: 7 + round * 13 }];
    const dice = expand(asked);
    const sim = simulate(dice, { x: 11, z: 6, low: 0.45 }, R);
    assert.ok(sim.frames.length / 60 < 4.1, "dura menos de 4 segundos");
    const last = sim.frames[sim.frames.length - 1];
    dice.forEach((d, i) => {
      const sh = shapeOf(d.shape), q = last[i].q;
      /* El d4 se apoya en la cara de abajo (con la punta arriba); los demás, con una cara arriba */
      if (d.shape === 4) assert.ok(qRot(q, sh.normals[sim.top[i]])[1] < -0.999, "d4 apoyado sobre una cara, con la punta arriba");
      else assert.ok(qRot(q, sh.normals[sim.top[i]])[1] > 0.999, "apoyado sobre una cara");
      /* z positivo es la parte de abajo de la pantalla: ahí la pared sube para dejar sitio a la placa */
      assert.ok(Math.abs(last[i].p[0]) <= 11.6 && last[i].p[2] >= -6.6 && last[i].p[2] <= 6 * 0.45 + 0.6, "dentro de la pantalla");
      const labels = labelsFor(d, sim.top[i], q);
      if (d.shape === 4) {
        /* En el d4 se lee el vértice de arriba */
        let hi = 0, hy = -9;
        sh.V.forEach((v, k) => { const y = qRot(q, v)[1]; if (y > hy) { hy = y; hi = k; } });
        assert.equal(labels[hi], String(d.v));
        assert.ok(hy > 0.9 * Math.max(...sh.V.map(v => Math.hypot(...v))), "la punta mira hacia arriba");
      } else assert.equal(labels[sim.top[i]], d.face);
      assert.equal(new Set(labels).size, labels.length, "sin números repetidos");
    });
  }
});

test("el d100 son dos d10: decenas y unidades", () => {
  const [tens, units] = expand([{ f: 100, v: 42 }]);
  assert.equal(tens.face, "40"); assert.equal(units.face, "2");
  const [t2, u2] = expand([{ f: 100, v: 100 }]);
  assert.equal(t2.face, "00"); assert.equal(u2.face, "0");
});

test("cada tirada guarda sus dados; la ventaja marca el descartado", () => {
  const r = roll("2d6+1d20+3");
  const d = diceOf(r);
  assert.equal(d.length, 3);
  assert.deepEqual(d.map(x => x.f).sort(), [20, 6, 6]);
  const adv = diceOf(roll("1d20+5", "adv"));
  assert.equal(adv.length, 2);
  assert.equal(adv.filter(x => x.x).length, 1, "uno de los dos d20 se descarta");
  assert.ok(diceOf(roll("40d6")).length === 30, "como mucho 30");
  assert.deepEqual(cleanDice([{ f: 20, v: 21 }, { f: 7, v: 3 }, { f: 6, v: 6, x: 1 }, "x", { f: 100, v: 100 }]), [{ f: 6, v: 6, x: true }, { f: 100, v: 100 }]);
});

test("el servidor guarda los dados limpios y adjunta los de ataques y conjuros", async () => {
  let n = 0;
  const eng = createEngine({ rid: () => "id" + (n++) });
  const dm = { id: "dm1", name: "DM", role: "dm", charId: null };
  const pl = { id: "p1", name: "Lu", role: "player", charId: "pc1" };
  await eng.run(dm, [{ type: "char.add", chars: [{ id: "pc1", kind: "pc", name: "Aria", claimedBy: "Lu" }, { id: "m1", kind: "monster", name: "Goblin", hp: 7, maxHp: 7, ac: 13 }] }]);
  await eng.run(pl, [{ type: "log.add", entry: { kind: "roll", formula: "1d20", total: 9, dice: [{ f: 20, v: 9 }, { f: 20, v: 99 }] } }]);
  const mine = eng.doc.log[eng.doc.log.length - 1];
  assert.deepEqual(mine.dice, [{ f: 20, v: 9 }]);
  assert.equal(mine.by, "player");
  assert.equal(mine.byClient, "p1");
  await eng.run(dm, [{ type: "attack.resolve", attackerId: "m1", targetId: "pc1", attack: { name: "Cimitarra", atk: 4, damage: "1d6+2", type: "cortante" } }]);
  const atk = eng.doc.log.filter(e => e.kind === "attack").pop();
  assert.equal(atk.by, "dm");
  assert.equal(atk.byClient, "dm1");
  assert.ok(atk.dice.some(d => d.f === 20), "el d20 del ataque");
  await eng.run(pl, [{ type: "attack.resolve", attackerId: "pc1", targetId: "m1", attack: { name: "Espada", atk: 5, damage: "1d8+3", type: "cortante" } }]);
  const plAtk = eng.doc.log.filter(e => e.kind === "attack").pop();
  assert.equal(plAtk.by, "player");
  assert.equal(plAtk.byClient, "p1");
  await eng.run(pl, [{ type: "spell.cast", casterId: "pc1", targets: ["m1"], spell: { id: "rayo-de-fuego", name: "Rayo de fuego", level: 0, mode: "attack", damage: "1d10", type: "fuego" } }]);
  const plSpell = eng.doc.log.filter(e => e.dice && e.dice.length).pop();
  assert.equal(plSpell.byClient, "p1");
});

test("cada jugador solo anima sus propias tiradas cuando tiene los dados 3D encendidos", () => {
  const mine = { by: "player", byClient: "p1", dice: [{ f: 20, v: 14 }] };
  const other = { by: "player", byClient: "p2", dice: [{ f: 20, v: 7 }] };
  const dmRoll = { by: "dm", byClient: "dm1", dice: [{ f: 20, v: 19 }] };

  assert.equal(shouldShowRoll(mine, { role: "player", sessionId: "p1", enabled: true }), true);
  assert.equal(shouldShowRoll(mine, { role: "player", sessionId: "p1", enabled: false }), false);
  assert.equal(shouldShowRoll(other, { role: "player", sessionId: "p1", enabled: true }), false);
  assert.equal(shouldShowRoll(dmRoll, { role: "player", sessionId: "p1", enabled: true }), false);
  assert.equal(shouldShowRoll(mine, { role: "player", sessionId: "", enabled: true }), false);
  assert.equal(shouldShowRoll(mine, { role: "screen" }), true);
  assert.equal(shouldShowRoll(mine, { role: "dm", quiet: true }), false);
  assert.equal(shouldShowRoll(dmRoll, { role: "dm", quiet: true }), true);

  /* En el rincón compacto del móvil los dados también acaban dentro del recuadro */
  const sim = simulate(expand([{ f: 20, v: 17 }, { f: 8, v: 6 }]), { x: 4.9, z: 2.9, low: 0.85 }, seeded(7));
  const last = sim.frames[sim.frames.length - 1];
  for (const s of last) assert.ok(Math.abs(s.p[0]) <= 5.5 && s.p[2] >= -3.5 && s.p[2] <= 2.9 * 0.85 + 0.6);
});

test("los dados 3D salen a plena calidad y solo aflojan si el aparato no llega", () => {
  assert.deepEqual(DICE_QUALITY[0], { ratio: 2, shadow: 1024 }, "la calidad de siempre, también en pantallas táctiles");
  const pace = dicePacer();
  let now = 0;
  for (let i = 0; i < 120; i++) assert.equal(pace(now += 17, 17), false, "a 60 fps no se afloja");
  let easedAt = null;
  for (let i = 0; i < 60 && easedAt === null; i++) if (pace(now += 40, 40)) easedAt = now;
  assert.ok(easedAt !== null, "con fotogramas lentos seguidos sí se afloja");
  for (let i = 0; i < 10; i++) assert.equal(pace(now += 40, 40), false, "no se afloja dos veces seguidas");
  let again = false;
  for (let i = 0; i < 60 && !again; i++) again = pace(now += 40, 40);
  assert.ok(again, "si sigue sin llegar, se afloja otro paso");
  assert.ok(DICE_QUALITY.at(-1).ratio < DICE_QUALITY[0].ratio);
  assert.ok(DICE_QUALITY.at(-1).shadow < DICE_QUALITY[0].shadow);
});

test("el ritmo se juzga contra la pantalla, no contra 60 Hz", () => {
  const cuts = frames => {
    const pace = dicePacer();
    let now = 0, n = 0;
    for (const dt of frames) if (pace(now += dt, dt)) n++;
    return n;
  };
  const steady = (dt, n = 300) => Array(n).fill(dt);
  assert.equal(cuts(steady(16.7)), 0, "60 Hz sanos");
  assert.equal(cuts(steady(33.3)), 0, "una pantalla de 30 Hz no va retrasada: aflojar no le da más fotogramas");
  assert.equal(cuts(steady(25)), 0, "40 Hz sanos");
  assert.ok(cuts(steady(40)) > 0, "40 ms seguidos sí afloja, aunque nunca se haya visto un fotograma rápido");
  assert.ok(cuts([...steady(16.7, 120), ...steady(40, 120)]) > 0, "tras medir 60 Hz, ir a 40 ms es perder fotogramas");
  assert.ok(cuts([...steady(33.3, 120), ...steady(66.6, 120)]) > 0, "en 30 Hz, perder la mitad también afloja");
  assert.equal(cuts(Array.from({ length: 300 }, (_, i) => i % 2 ? 36.6 : 30)), 0, "30 Hz con temblor");
  assert.equal(cuts(Array.from({ length: 300 }, (_, i) => i % 10 === 9 ? 33.3 : 16.7)), 0, "60 Hz con un fotograma perdido de vez en cuando");
  assert.equal(cuts([...steady(16.7, 120), 200, ...steady(16.7, 120)]), 0, "un tirón suelto no afloja");
  assert.equal(cuts([5, ...steady(33.3)]), 0, "un fotograma cortísimo suelto no convierte la pantalla en de 60 Hz");
  assert.equal(cuts([...steady(40, 20), ...steady(16.7)]), 0, "empezar lento en el calentamiento y luego ir bien no afloja");
  assert.equal(cuts([...steady(8.3, 120), ...steady(16.7)]), 0, "de 120 a 60 Hz sigue siendo el ritmo de la simulación");
  assert.ok(cuts([...steady(16.7, 120),
    ...Array.from({ length: 120 }, (_, i) => i % 2 ? 50 : 16.7)]) > 0, "perder fotogramas a ratos, seguido, sí afloja");
});

test("cambiar a una pantalla de 30 Hz deja de aflojar al poco, no baja hasta el mínimo", () => {
  const run = segments => {
    const pace = dicePacer();
    let now = 0;
    return segments.map(([dt, n]) => {
      let cuts = 0;
      for (let i = 0; i < n; i++) if (pace(now += dt, dt)) cuts++;
      return cuts;
    });
  };
  /* Al principio ir a 33 ms es indistinguible de perder un fotograma de
     cada dos, así que puede aflojar un paso; lo que no puede es seguir
     aflojando toda la sesión como si la pantalla siguiera siendo de 60 Hz */
  const [before, after, settled, halved] = run([[16.7, 2000], [33.3, 300], [33.3, 300], [66.6, 120]]);
  assert.equal(before, 0, "a 60 Hz no se afloja");
  assert.ok(after <= 1, "tras el cambio afloja como mucho un paso mientras se hace a la pantalla nueva");
  assert.equal(settled, 0, "ya hecho a 30 Hz, seguir a 33 ms no afloja más");
  assert.ok(halved > 0, "y perder la mitad respecto a la pantalla nueva sí afloja");
  const [slow, fast, slowAgain] = run([[33.3, 120], [16.7, 300], [33.3, 300]]);
  assert.equal(slow, 0, "a 30 Hz desde el principio no se afloja");
  assert.equal(fast, 0, "pasar a una pantalla más rápida no afloja");
  assert.ok(slowAgain <= 1, "volver a 30 Hz tampoco baja hasta el mínimo");
});
