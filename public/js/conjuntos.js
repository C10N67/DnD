/* Conjuntos de imágenes. Las de siempre están en su sitio y no se tocan; un
   conjunto trae otras para algunas criaturas, clases y trasfondos, en
   public/art/conjuntos/<id>/. Se elige por campaña en el launcher, antes de
   empezarla, y viaja en la sesión («artSet»). Solo cambia lo que se pinta: en la
   partida se guarda siempre la ruta original. Lo que un conjunto no trae, y lo
   que haya subido el DM, se ve como siempre. */

export const OLEO = {
  caras: new Set(["cat-acolito","cat-aguila-gigante","cat-arana-de-fase","cat-arana-lobo-gigante","cat-arana","cat-arbol-despertado","cat-archimago","cat-asesino","cat-bandido","cat-buitre","cat-caballero","cat-caballito-de-mar-gigante","cat-caballo-de-monta","cat-caballo-de-tiro","cat-caballo-guerra","cat-capitan-bandido","cat-capitan-de-la-guardia","cat-capitan-pirata","cat-cocodrilo","cat-comadreja","cat-cuervo","cat-djinn","cat-dragon-rojo-adulto","cat-driada","cat-druida","cat-duende","cat-elemental-fuego","cat-elemental-tierra","cat-ent","cat-esbirro-goblin","cat-escorpion-gigante","cat-escorpion","cat-espectro-2","cat-espectro","cat-espia","cat-esqueleto","cat-experto-en-escaramuzas-sirenido","cat-explorador","cat-fanatico","cat-fantasma","cat-ghast","cat-gigante-colinas","cat-goblin","cat-grifo","cat-guardia","cat-guerrero-de-infanteria","cat-guiverno","cat-halcon","cat-hombre-lagarto","cat-huargo","cat-jabali","cat-jefe-goblin","cat-jefe-pendenciero","cat-kraken","cat-liche","cat-lobo-terrible","cat-lobo","cat-magmin","cat-mago","cat-maton","cat-merrow","cat-murcielago-gigante","cat-murcielago","cat-necrofago","cat-noble","cat-ogro","cat-orco","cat-oso","cat-pesadilla","cat-pirana","cat-plebeyo","cat-rata-gigante","cat-roc","cat-sacerdote","cat-sectario","cat-semidragon","cat-senor-momia","cat-sombra","cat-trol","cat-tumulario","cat-veterano","cat-zombi","hb-draugr","hb-yeti"]),
  clase: new Set(["barbaro","bardo","clerigo","druida","guerrero","mago","monje","paladin","picaro"]),
  trasfondo: new Set(["artesano","ermitano","granjero","guardia","marinero","mercader","noble","sabio"])
};
export const artSetOK = id => id === "oleo" ? "oleo" : "";

let now = "";
export const useArtSet = id => { now = artSetOK(id); };
export function altImage(src) {
  if (!now || !src) return src;
  const m = /^(?:(caras)|art\/creador\/fotos\/(clase|trasfondo))\/([a-z0-9-]+)\.(?:webp|jpg|png)$/.exec(src);
  const kind = m && (m[1] || m[2]);
  return m && OLEO[kind].has(m[3]) ? `art/conjuntos/oleo/${kind}/${m[3]}.webp` : src;
}
