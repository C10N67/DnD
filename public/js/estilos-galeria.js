/* La galería de estilos: las doce clases con su piel, para ver cómo queda
   cada una con una especie y una subclase antes de crear a nadie. */

import { el, esc, modal, initials } from "./util.js";
import { CLASSES, SPECIES } from "./creador-datos.js";
import { styleOf, styleLabel, fxHTML, sigilHTML, ensureStyles, CLASS_STYLES, SPECIES_STYLES, SUBCLASS_STYLES, classIdOf } from "./estilos.js";
import { currentLang } from "./i18n.js";

const L = pair => pair[currentLang() === "en" ? 1 : 0];

export function openStyleGallery(open = modal) {
  ensureStyles();
  const species = Object.entries(SPECIES_STYLES);
  const body = el(`<div>
    <p class="prose" style="margin:0 0 12px">${esc(L(["Cada personaje lleva el estilo de su clase. La especie cambia el color del anillo y de la gema y pone una textura; la subclase cambia el acento y, a veces, el ánimo entero. Sale solo de su ficha: no hay que elegir nada.",
      "Each character wears their class's style. Species changes the ring and gem colour and adds a texture; subclass changes the accent and sometimes the whole mood. It comes straight from the sheet: nothing to pick."]))}</p>
    <div class="st-gallery-ctl">
      <label class="field"><span>${esc(L(["Especie", "Species"]))}</span><select data-species>
        <option value="">${esc(L(["Sin especie", "No species"]))}</option>
        ${species.map(([id, s]) => `<option value="${id}">${esc(L(s.name))}</option>`).join("")}</select></label>
    </div>
    <div class="st-gallery"></div></div>`);
  const grid = body.querySelector(".st-gallery");
  const subOf = {};
  const sample = cls => {
    const def = CLASSES.find(c => classIdOf(c.name) === cls);
    const spId = body.querySelector("[data-species]").value;
    const sp = spId ? L(SPECIES_STYLES[spId].name) : "";
    const st = styleOf({ kind: "pc", className: def ? def.name : cls, race: sp, subclass: subOf[cls] || "" });
    const subs = SUBCLASS_STYLES[cls] || [];
    return `<article class="card ${st.classes}" data-cls="${cls}">
      <div class="head st-surface">${fxHTML(st)}
        <span class="st-av"><div class="avatar" style="--tone:${esc(st.base.a)}">${esc(initials(def ? def.name : cls))}</div>${sigilHTML(st)}</span>
        <div class="id"><b>${esc(def ? def.name : cls)}</b><small>${esc(styleLabel(st, currentLang()))}</small></div>
      </div>
      <div class="st-sample-foot">
        <p>${esc(L(CLASS_STYLES[cls].mood))}</p>
        <select data-sub="${cls}" aria-label="${esc(L(["Subclase", "Subclass"]))}">
          <option value="">${esc(L(["Sin subclase", "No subclass"]))}</option>
          ${subs.map(v => `<option value="${esc(L(v.name))}" ${subOf[cls] === L(v.name) ? "selected" : ""}>${esc(L(v.name))}</option>`).join("")}
          <option value="Otra" ${subOf[cls] === "Otra" ? "selected" : ""}>${esc(L(["Otra (inventada)", "Other (homebrew)"]))}</option>
        </select>
      </div></article>`;
  };
  const paint = () => { grid.innerHTML = Object.keys(CLASS_STYLES).map(sample).join(""); };
  body.addEventListener("change", e => {
    if (e.target.matches("[data-sub]")) {
      subOf[e.target.dataset.sub] = e.target.value;
      const card = grid.querySelector(`[data-cls="${e.target.dataset.sub}"]`);
      card.replaceWith(el(sample(e.target.dataset.sub)));
      const sel = grid.querySelector(`[data-sub="${e.target.dataset.sub}"]`);
      if (sel) sel.focus();
    } else if (e.target.matches("[data-species]")) paint();
  });
  paint();
  return open({ title: L(["Estilos de personaje", "Character styles"]), body, wide: true, actions: [{ label: L(["Cerrar", "Close"]) }] });
}
