/* Orden y grupos de los enemigos en la mesa del DM. Sin nada de página, para
   poder probarlo. Dentro de cada grupo, siempre por orden alfabético, y los
   numerados en su sitio: Goblin 2 va antes que Goblin 10. */

export const FOE_VIEWS = [
  ["vida", "Vivos y derribados", "heart"],
  ["combate", "Combate", "sword"],
  ["az", "A a Z", "type"]
];

const byName = new Intl.Collator("es", { sensitivity: "base", numeric: true });
export const sortFoes = list => list.slice().sort((a, b) => byName.compare(a.name, b.name) || String(a.id).localeCompare(String(b.id)));

const GROUPS = {
  fight: ["En combate", "sword"], seen: ["Vistos, fuera del combate", "eye"], unseen: ["Aún no los han visto", "eyeOff"],
  up: ["Con vida", "heart"], down: ["Derribados", "skull"], all: ["Enemigos", "users"]
};

/* [{ key, title, icon, list }], sin los grupos vacíos */
export function groupFoes(list, view, combat = {}) {
  const inFight = new Set(combat.on ? combat.order || [] : []);
  const where = view === "az" ? () => "all"
    : view === "combate" ? c => c.hp <= 0 ? "down" : inFight.has(c.id) ? "fight" : c.hidden || !c.discovered ? "unseen" : "seen"
    : c => c.hp > 0 ? "up" : "down";
  const order = view === "az" ? ["all"] : view === "combate" ? ["fight", "seen", "unseen", "down"] : ["up", "down"];
  const sorted = sortFoes(list);
  return order.map(key => ({ key, title: GROUPS[key][0], icon: GROUPS[key][1], list: sorted.filter(c => where(c) === key) })).filter(g => g.list.length);
}
