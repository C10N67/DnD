/* Los fondos vivos del launcher: que cada uno tenga lo que su programa lee */
import test from "node:test";
import assert from "node:assert/strict";
import { ESCENAS } from "../public/js/escenas-tinta.js";
import { createScenes, fitScale, HOLGURA } from "../public/js/escenas.js";
import { DATOS } from "../public/js/escenas-datos.js";
import { SCENE_IDS, normalizeMeta } from "../public/js/campanas.js";

test("cada escena viva encuentra en sus datos las luces y las marcas que usa", () => {
  for (const [id, e] of Object.entries(ESCENAS)) {
    assert.ok(SCENE_IDS.includes(id), id);
    const own = DATOS[id], other = e.otra ? DATOS[e.otra] : { luz: [], marcas: {} };
    assert.ok(own && other, id);
    for (const n of e.puntos) assert.ok(own.marcas[n] || other.marcas[n], `${id}: falta la marca ${n}`);
    /* El programa tiene sitio para dieciséis: de más, se perderían en silencio */
    assert.ok(e.puntos.flatMap(n => own.marcas[n] || other.marcas[n]).length <= 16, id);
    /* Cada foto con su luz: si se añade un grupo y no se vuelve a empaquetar, sale a cero */
    const plates = Object.entries(e.fotos).filter(([k, f]) => k.startsWith("uL") && f.startsWith(id + "-") && !(e.otra && f.startsWith(e.otra + "-")));
    assert.equal(own.luz.length, plates.length, id);
  }
});

test("una campaña antigua sin escena conserva la que le tocaba por su número", () => {
  assert.deepEqual([0, 5, 6, 16].map(i => normalizeMeta({}, i).scene), ["castillo", "portal", "desierto", "puerto"]);
});

test("la resolución de una escena sale de lo que tarda la gráfica, y si no llega se queda la foto", () => {
  /* Una gráfica con tarjeta propia, una integrada y una que no puede */
  assert.equal(fitScale(1, 1.3), 1);
  const k = fitScale(25, 1.3);
  assert.ok(k > .42 && k < 1 && Math.abs(25 * 1.3 * k * k - HOLGURA) < .01, String(k));
  assert.equal(fitScale(600, 1.3), 0);
  /* Entre medias aguanta la mínima antes de rendirse */
  assert.ok(fitScale(80, 1.3) > 0);
});

test("createScenes arranca con un lienzo y un WebGL mínimos", () => {
  const hadDoc = globalThis.document, hadAdd = globalThis.addEventListener, hadRemove = globalThis.removeEventListener;
  const hadDpr = globalThis.devicePixelRatio;
  const obj = () => ({});
  const gl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, LINK_STATUS: 3,
    createShader: obj, shaderSource() {}, compileShader() {}, createProgram: obj, attachShader() {},
    bindAttribLocation() {}, linkProgram() {}, getProgramParameter: () => true, getShaderInfoLog: () => "",
    getProgramInfoLog: () => "", deleteShader() {}, deleteProgram() {}, getUniformLocation: obj,
    createBuffer: obj, bindBuffer() {}, bufferData() {}, enableVertexAttribArray() {}, vertexAttribPointer() {},
    createTexture: obj, bindTexture() {}, pixelStorei() {}, texImage2D() {}, generateMipmap() {}, texParameteri() {},
    activeTexture() {}, deleteTexture() {},
    createFramebuffer: obj, bindFramebuffer() {}, framebufferTexture2D() {}, viewport() {}, useProgram() {},
    uniform1i() {}, uniform2f() {}, uniform1f() {}, uniform4fv() {}, uniform3fv() {}, uniform1fv() {},
    drawArrays() {}, deleteFramebuffer() {}, getExtension: () => null, isContextLost: () => false
  };
  const canvas = {
    clientWidth: 320, clientHeight: 180, width: 0, height: 0,
    getContext: t => (t === "webgl" ? gl : null),
    addEventListener() {}, removeEventListener() {}
  };
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  globalThis.devicePixelRatio = 1;
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  try {
    const scenes = createScenes(canvas);
    assert.ok(scenes, "devuelve la API de escenas");
    scenes.destroy();
  } finally {
    if (hadDoc === undefined) delete globalThis.document; else globalThis.document = hadDoc;
    if (hadAdd === undefined) delete globalThis.addEventListener; else globalThis.addEventListener = hadAdd;
    if (hadRemove === undefined) delete globalThis.removeEventListener; else globalThis.removeEventListener = hadRemove;
    if (hadDpr === undefined) delete globalThis.devicePixelRatio; else globalThis.devicePixelRatio = hadDpr;
  }
});
