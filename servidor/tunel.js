/* ¿Funciona ya la dirección de internet?

   cloudflared dice la dirección al momento, pero Cloudflare tarda en dar de
   alta el nombre: minutos, algunos días (medido en diciembre de 2026: de dos a
   tres, y hay quien cuenta siete). Quien la abre antes recibe un «no existe»
   que su aparato o su router recuerdan un rato. Así que se comprueba sin
   ensuciar ninguna memoria: se pregunta por el nombre a los servidores de
   Cloudflare que lo tienen, y cuando existe se entra por él hasta que responde
   Mesa. Solo entonces se enseña. */

import { promises as dns } from "node:dns";
import https from "node:https";

const ZONE = "trycloudflare.com";
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* true: el nombre existe; false: todavía no; null: no dejan preguntar */
async function asker() {
  try {
    const ips = [];
    for (const ns of (await dns.resolveNs(ZONE)).slice(0, 2)) ips.push(...await dns.resolve4(ns));
    if (!ips.length) return null;
    const r = new dns.Resolver({ timeout: 2500, tries: 1 });
    r.setServers(ips);
    return async host => {
      try { return (await r.resolve4(host)).length > 0; }
      catch (e) { return e.code === "ENOTFOUND" || e.code === "ENODATA" ? false : null; }
    };
  } catch { return null; }
}
/* true: contesta Mesa; false: contesta Cloudflare que aún no; null: no se llega.
   Se va a la dirección IP de Cloudflare, sin buscar el nombre en este ordenador. */
async function enter(host) {
  let ip;
  try { [ip] = await dns.resolve4(ZONE); } catch { return null; }
  return new Promise(done => {
    const req = https.get({ host: ip, servername: host, headers: { Host: host }, path: "/api/hello", timeout: 8000 }, res => { res.resume(); done(res.statusCode === 200); });
    req.on("timeout", () => req.destroy());
    req.on("error", () => done(null));
  });
}

/* «lista»: ya se puede enseñar. «sin conectar»: cloudflared no llega a Cloudflare.
   «sin nombre»: conectó, pero la dirección no ha funcionado en todo ese rato.
   «parada»: ya no hace falta. */
export async function addressReady(host, { alive = () => true, joined = () => true, limit = 600000, joinLimit = 45000, blind = 240000,
  names, probe = enter, pause = sleep, now = Date.now } = {}) {
  const start = now(), ask = names === undefined ? await asker() : names;
  let deaf = ask ? 0 : 3, good = 0, exists = false, heard = false;
  while (alive()) {
    const spent = now() - start;
    if (!joined()) {
      if (spent >= Math.min(joinLimit, limit)) return "sin conectar";
      await pause(1000);
      continue;
    }
    if (!exists && deaf < 3) {
      const a = await ask(host);
      if (a === null) deaf++;
      else { deaf = 0; heard = true; exists = a; }
    }
    /* Sin poder preguntar por el nombre, se prueba a entrar de tarde en tarde */
    if (exists || deaf >= 3) {
      const a = await probe(host);
      if (a !== null) heard = true;
      good = a ? good + 1 : 0;
      if (good >= 2) return "lista";
    }
    /* Ni una cosa ni la otra: esta red no deja comprobarlo. Se da por buena
       pasado un tiempo de sobra */
    if (!heard && now() - start >= Math.min(blind, limit)) return "lista";
    if (now() - start >= limit) return "sin nombre";
    await pause(good ? 700 : exists || deaf < 3 ? 2000 : 10000);
  }
  return "parada";
}
