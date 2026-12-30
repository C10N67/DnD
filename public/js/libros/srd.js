/* El SRD 5.2.1 oficial en castellano (Wizards of the Coast LLC, CC BY 4.0),
   entero. El texto sale de su PDF con tools/srd-pdf.py; los dos van en
   public/libros/ y solo se bajan al abrir el libro. */

import { rollableHTML } from "../rollable.js";

export const SRD_PDF = "libros/srd-5.2.1-es.pdf";

export async function srdBook() {
  const res = await fetch(new URL("libros/srd-5.2.1-es.json", document.baseURI));
  if (!res.ok) throw new Error("No se encuentra el texto del libro");
  return srdFrom(await res.json());
}

/* «lang»: es un documento, no se traduce con la interfaz */
export const srdFrom = data => ({
  pdf: SRD_PDF, lang: "es",
  sections: data.sections.map(s => ({ ...s, entries: s.entries.map(e => ({ ...e, html: rollableHTML(e.html) })) }))
});
