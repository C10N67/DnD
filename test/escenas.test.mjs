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

function sceneHarness({ width = 320, height = 180 } = {}) {
  let clock = 0, readPixels = 0, advance = 0, rafSeq = 0, canvasWrites = 0, cw = 0, ch = 0;
  const rafs = new Map(), listeners = new Map(), saved = new Map();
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
    uniform1i() {}, uniform2f() {}, uniform1f() {}, uniform3f() {}, uniform4fv() {}, uniform3fv() {}, uniform1fv() {},
    drawArrays() {}, deleteFramebuffer() {}, getExtension: () => null, isContextLost: () => false,
    readPixels() { readPixels++; if (advance) clock += advance; }
  };
  const canvas = {
    clientWidth: width, clientHeight: height,
    get width() { return cw; }, set width(v) { cw = v; canvasWrites++; },
    get height() { return ch; }, set height(v) { ch = v; canvasWrites++; },
    getContext: t => (t === "webgl" ? gl : null),
    addEventListener() {}, removeEventListener() {}
  };
  const put = (k, v) => {
    saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  };
  put("addEventListener", (type, fn) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); });
  put("removeEventListener", (type, fn) => listeners.get(type)?.delete(fn));
  put("devicePixelRatio", 1);
  put("document", { hidden: false, addEventListener() {}, removeEventListener() {} });
  put("requestAnimationFrame", fn => { const id = ++rafSeq; rafs.set(id, fn); return id; });
  put("cancelAnimationFrame", id => rafs.delete(id));
  put("performance", { now: () => clock });
  put("Image", class {
    set src(v) { this._src = v; queueMicrotask(() => this.onload && this.onload()); }
    get src() { return this._src; }
    decode() { return Promise.resolve(); }
  });
  const scenes = createScenes(canvas);
  return {
    scenes, canvas,
    set advance(v) { advance = v; },
    get reads() { return readPixels; },
    get canvasWrites() { return canvasWrites; },
    fire(type) { for (const fn of [...(listeners.get(type) || [])]) fn({}); },
    hasFrame: () => rafs.size > 0,
    runFrame(at) {
      const first = rafs.entries().next().value;
      if (!first) throw new Error("no hay fotograma pendiente");
      rafs.delete(first[0]);
      first[1](at);
    },
    restore() {
      scenes.destroy();
      for (const [k, d] of saved) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
    }
  };
}

test("tras un bajón pasajero de la gráfica, la escala se recupera sin volver a medir en reposo", async () => {
  const h = sceneHarness();
  try {
    await h.scenes.show("castillo", { instant: true });
    assert.equal(h.scenes.scale, 1);
    h.advance = 40;
    h.runFrame(60);
    for (let i = 0; i < 12; i++) h.runFrame(120 + i * 60);
    assert.ok(h.scenes.scale < 1, `la escala debería bajar: ${h.scenes.scale}`);
    h.advance = 0;
    let at = 120 + 11 * 60;
    const before = h.reads;
    for (let i = 0; i < 601; i++) h.runFrame(at += 40);
    assert.equal(h.scenes.scale, 1);
    const recovered = h.reads;
    assert.ok(recovered > before, "se vuelve a medir al recuperar la escala");
    for (let i = 0; i < 1300; i++) h.runFrame(at += 40);
    assert.equal(h.reads, recovered, "ya en lo más alto, en reposo no se lee la gráfica");
    assert.equal(h.scenes.scale, 1);
  } finally { h.restore(); }
});

test("redimensionar no toca el lienzo hasta que toca pintar", async () => {
  const h = sceneHarness();
  try {
    await h.scenes.show("castillo", { instant: true });
    h.runFrame(0);
    assert.deepEqual([h.canvas.width, h.canvas.height], [320, 180]);
    const writes = h.canvasWrites;
    h.canvas.clientWidth = 640; h.canvas.clientHeight = 360;
    h.fire("resize");
    assert.deepEqual([h.canvas.width, h.canvas.height], [320, 180]);
    assert.equal(h.canvasWrites, writes);
    assert.ok(h.hasFrame());
    h.runFrame(40);
    assert.deepEqual([h.canvas.width, h.canvas.height], [640, 360]);
    assert.ok(h.canvasWrites > writes);
  } finally { h.restore(); }
});
