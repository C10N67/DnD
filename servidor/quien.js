/* Quién pide: las cabeceras de reenvío solo se creen cuando la conexión
   viene de este ordenador, que es como llega el túnel de Cloudflare. En la
   red local cualquiera puede inventárselas. */
export const loopback = req => ["127.0.0.1", "::1"].includes(String(req.socket.remoteAddress || "").replace(/^::ffff:/, ""));

export function clientKey(req) {
  const ip = String(req.socket.remoteAddress || "?");
  if (!loopback(req)) return ip;
  const h = req.headers;
  return String(h["cf-connecting-ip"] || String(h["x-forwarded-for"] || "").split(",")[0] || ip).trim();
}
