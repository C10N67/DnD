/* Perder la conexión y recuperarla, sin navegador: el flujo y las peticiones
   son de mentira y el reloj lo lleva la prueba */
import { test, mock, afterEach } from "node:test";
import assert from "node:assert/strict";

const flows = [], calls = [];
let answer = () => ({ ok: true });
class Flow extends EventTarget {
  constructor(url) { super(); this.url = url; flows.push(this); }
  close() { this.closed = true; }
  say(type, data = {}) { this.dispatchEvent(Object.assign(new Event(type), { data: JSON.stringify(data) })); }
}
const box = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const node = () => ({ appendChild() {}, remove() {}, setAttribute() {}, classList: { add() {}, remove() {} }, style: {}, dataset: {}, set innerHTML(v) {}, content: { get firstElementChild() { return node(); } } });
const said = [];
Object.assign(globalThis, {
  EventSource: Flow, localStorage: box(), sessionStorage: box(),
  location: { hostname: "192.168.1.3", href: "http://192.168.1.3:8080/", search: "" },
  document: Object.assign(new EventTarget(), { hidden: false, body: node(), documentElement: node(), createElement: () => Object.assign(node(), { content: { firstElementChild: node() }, set innerHTML(v) { said.push(v); } }) }),
  addEventListener() {}, removeEventListener() {},
  fetch: async (url, opts = {}) => {
    const call = { url, body: opts.body && JSON.parse(opts.body) };
    calls.push(call);
    const out = await Promise.race([answer(call), new Promise((_, no) => opts.signal.addEventListener("abort", () => no(new Error("abort"))))]);
    return out instanceof Response ? out : new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json" } });
  }
});
const { listen, request, whyLost } = await import("../public/js/conexion.js");
const net = await import("../public/js/net.js");
const turn = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r)); };
const pass = async ms => { for (let i = 0; i < ms; i += 500) { mock.timers.tick(500); await turn(); } };
afterEach(() => { mock.timers.reset(); answer = () => ({ ok: true }); });

test("una conexión que se queda muda se da por perdida; con latido, no", () => {
  mock.timers.enable({ apis: ["setInterval", "Date"], now: 1e6 });
  let lost = 0;
  const close = listen("x", { state() {} }, () => lost++), es = flows.at(-1);
  es.onopen();
  es.say("state");
  for (let i = 0; i < 12; i++) { mock.timers.tick(10000); es.say("latido"); }
  assert.equal(lost, 0);
  assert.equal(close.stale(), false);
  mock.timers.tick(40000);
  assert.equal(lost, 1, "se avisa una sola vez");
  assert.ok(es.closed);
});

test("un fallo de red se cuenta con palabras, y un «no» de Mesa sigue siendo suyo", async () => {
  const what = "No se ha subido la imagen.";
  answer = () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(request("x", { what }), e => e.lost && e.message.startsWith(what) && !/fetch/.test(e.message));
  answer = () => new Response("<html>502</html>", { status: 502, headers: { "Content-Type": "text/html" } });
  await assert.rejects(request("x", { what }), e => e.lost && !/JSON|token/.test(e.message));
  answer = () => new Response('{"error":"Solo el DM"}', { status: 403, headers: { "Content-Type": "application/json" } });
  assert.deepEqual(await request("x"), { ok: false, status: 403, data: { error: "Solo el DM" } });
  /* Con la dirección que cambia, lo primero que hay que hacer es pedir la nueva */
  assert.notEqual(whyLost("mesa", "a-b-c.trycloudflare.com", true), whyLost("mesa", "mesa.ejemplo.com", true));
});

test("tras el corte vuelve aunque una petición se quede colgada, y lo hecho se guarda una vez", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1e6 });
  net.useSession({ token: "t", role: "player", campaign: "c" });
  const status = [];
  net.onStatus(ok => status.push(ok));
  const state = { doc: { you: "a", session: {}, log: [] } };
  await net.connect();
  flows.at(-1).say("state", state);

  /* La red traga las peticiones sin contestar: ni error ni nada */
  answer = () => new Promise(() => {});
  net.op("hp.apply", { id: "a", amount: 5 });
  await turn();
  const first = calls.find(c => c.url === "api/op").body;
  flows.at(-1).onerror();
  assert.equal(net.op("combat.step"), false, "sin conexión no se apuntan golpes ni turnos para luego");
  assert.equal(net.op("char.patch", { id: "a", fields: { notes: "x" } }), true);
  await pass(20000);
  assert.equal(net.store.online, false);

  const before = flows.length;
  answer = c => /ping/.test(c.url) ? { ok: true, playable: true } : { ok: true };
  await pass(20000);
  assert.ok(flows.length > before, "se ha vuelto a conectar sola");
  calls.length = 0;
  flows.at(-1).say("state", state);
  await turn();
  const sent = calls.filter(c => c.url === "api/op").map(c => c.body);
  assert.deepEqual(sent.map(b => b.ops.map(o => o.type)), [["hp.apply"], ["char.patch"]]);
  assert.equal(sent[0].batch, first.batch, "el mismo número: el servidor sabrá si ya lo tenía");
  assert.equal(status.at(-1), true);
});
