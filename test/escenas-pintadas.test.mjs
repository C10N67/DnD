import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { SCENE_IDS } from "../public/js/campanas.js";
import { CLASICA } from "../public/js/musica-clasica.js";

const pub = p => new URL("../public/" + p, import.meta.url);
test("cada paisaje pintado tiene imagen, miniatura, canción y crédito", () => {
  const launcher = readFileSync(pub("js/launcher.js"), "utf8"), creditos = readFileSync(pub("sonidos/LICENCIA-CLASICA.txt"), "utf8");
  assert.equal(CLASICA.length, 11);
  for (const s of CLASICA) {
    const id = s.id.replace("clasica-", "");
    assert.ok(SCENE_IDS.includes(id), id);
    assert.ok(launcher.includes(`"${s.id}"]`), id);
    for (const f of [`art/escenas/${id}.webp`, `art/escenas/mini/${id}.webp`, s.file]) assert.ok(existsSync(pub(f)), f);
    assert.ok(creditos.includes(s.file.replace("sonidos/", "")), id);
  }
});
