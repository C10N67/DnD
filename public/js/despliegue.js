/* Quién falta por poner en el mapa. Sale en el panel de «Dados y mesa» del DM,
   y de ahí se arrastra a una casilla del tablero. */

import { footprint } from "./schema.js";

/* Los personajes que no están en este mapa, vengan de donde vengan, y las
   criaturas que no están en ninguno: las de otros mapas están ahí preparadas,
   y las caídas ya no se despliegan. */
export function undeployed(chars, mapId) {
  const out = (chars || []).filter(c => {
    const nowhere = c.mx === null || c.mx === undefined;
    return c.kind === "pc" ? nowhere || c.mapId !== mapId : nowhere && !(c.hp <= 0);
  });
  return [...out.filter(c => c.kind === "pc"), ...out.filter(c => c.kind !== "pc")];
}

/* La casilla de arriba a la izquierda de una ficha de n casillas con el
   puntero en su centro; null si no cabe entera en el mapa */
export function dropCell(fx, fy, n, cols, rows) {
  const x = Math.floor(fx - n / 2 + 0.5), y = Math.floor(fy - n / 2 + 0.5);
  return x >= 0 && y >= 0 && x + n <= cols && y + n <= rows ? { x, y } : null;
}

/* Con eventos de puntero y no con el arrastre del navegador, que en una
   tableta no existe. ctx: list() y map() dan los datos, view() el tablero,
   face(c, px) el retrato, note(c) la línea pequeña, openMap() enseña el mapa,
   drop(c, x, y) la coloca y hint() explica qué hacer si solo se pulsa. */
export function deployTray(host, ctx) {
  let drawn = null, drag = null;
  const esc = s => String(s).replace(/[&<>"']/g, x => `&#${x.charCodeAt(0)};`);

  function paint() {
    if (drag) return;                    // no se quita de debajo del dedo
    const list = ctx.map() ? ctx.list() : [];
    const html = list.length ? `<p class="deploy-title"><span>Sin desplegar</span> <b>${list.length}</b></p>
      <div class="deploy-list">${list.map(c => `<button type="button" class="deploy" data-deploy="${esc(c.id)}" title="Arrastrar al mapa">
        ${ctx.face(c, 30)}<span><b data-no-i18n>${esc(c.name)}</b><small>${esc(ctx.note(c))}</small></span></button>`).join("")}</div>` : "";
    host.classList.toggle("hidden", !list.length);
    if (html === drawn) return;
    const top = (host.querySelector(".deploy-list") || {}).scrollTop || 0;
    host.innerHTML = drawn = html;
    if (top) host.querySelector(".deploy-list") && (host.querySelector(".deploy-list").scrollTop = top);
  }

  /* Dónde caería ahora mismo, y el recuadro de esas casillas en pantalla */
  function aim(x, y) {
    const view = ctx.view(), map = ctx.map(), under = document.elementFromPoint(x, y);
    if (!view || !map || !under || under !== view.canvas) return null;
    const p = view.toCell(x, y), g = p && view.freshGeom();
    if (!g) return null;
    const n = footprint(drag.c), cell = dropCell(p.fx, p.fy, n, map.cols, map.rows);
    if (!cell) return { size: n * g.cell };
    const box = view.canvas.getBoundingClientRect();
    return { cell, size: n * g.cell, left: box.left + g.originX + cell.x * g.cell, top: box.top + g.originY + cell.y * g.cell };
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.pointer) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.ghost = document.createElement("div");
      drag.ghost.className = "deploy-ghost";
      drag.ghost.innerHTML = ctx.face(drag.c, 44);
      drag.mark = document.createElement("div");
      drag.mark.className = "deploy-mark hidden";
      document.body.append(drag.mark, drag.ghost);
      drag.row.classList.add("lifting");
      document.body.classList.add("deploying");
      ctx.openMap();
    }
    e.preventDefault();
    drag.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%)`;
    const a = aim(e.clientX, e.clientY);
    drag.mark.classList.toggle("hidden", !(a && a.cell));
    if (a && a.cell) Object.assign(drag.mark.style, { left: a.left + "px", top: a.top + "px", width: a.size + "px", height: a.size + "px" });
  }
  function end(e) {
    if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.pointer)) return;
    const d = drag, a = d.ghost && e && e.type === "pointerup" ? aim(e.clientX, e.clientY) : null;
    drag = null;
    if (d.ghost) { d.ghost.remove(); d.mark.remove(); d.row.classList.remove("lifting"); }
    document.body.classList.remove("deploying");
    removeEventListener("pointermove", move); removeEventListener("pointerup", end);
    removeEventListener("pointercancel", end); removeEventListener("blur", end); removeEventListener("keydown", esca, true);
    if (a && a.cell) ctx.drop(d.c, a.cell.x, a.cell.y);
    else if (!d.ghost && e && e.type === "pointerup") ctx.hint();
    paint();
  }
  const esca = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); end(); } };

  host.addEventListener("pointerdown", e => {
    const row = e.target.closest("[data-deploy]");
    if (!row || drag || e.button) return;
    const c = ctx.list().find(x => x.id === row.dataset.deploy);
    if (!c) return;
    drag = { c, row, pointer: e.pointerId, x: e.clientX, y: e.clientY };
    addEventListener("pointermove", move, { passive: false }); addEventListener("pointerup", end);
    addEventListener("pointercancel", end); addEventListener("blur", end); addEventListener("keydown", esca, true);
  });
  host.addEventListener("dragstart", e => e.preventDefault());   // el retrato es una imagen
  host.addEventListener("click", e => { if (!e.detail && e.target.closest("[data-deploy]")) ctx.hint(); });   // con el teclado
  return paint;
}
