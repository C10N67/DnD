"""El SRD 5.2.1 en castellano (Wizards of the Coast LLC, CC BY 4.0), de su PDF
oficial a un libro de la biblioteca: public/libros/srd-5.2.1-es.json.

El PDF lleva etiquetado qué es cada cosa (título, tabla, ficha de monstruo…);
de ahí salen las secciones, sin adivinar nada por la posición en la página.

    pip install pdfplumber pypdf
    python3 -I tools/srd-pdf.py public/libros/srd-5.2.1-es.pdf public/libros/srd-5.2.1-es.json
"""
import json, re, sys, unicodedata
from collections import defaultdict
from html import escape
from multiprocessing import Pool
import pdfplumber, pypdf
import pdfplumber.page as pp
from pypdf.generic import ArrayObject, DictionaryObject, IndirectObject, NameObject

SOFT = "\u00ad"


class Device(pp.PDFPageAggregatorWithMarkedContent):
    """pdfplumber pierde la marca al salir de una anidada, y con ella los
    espacios duros y los guiones de final de línea: aquí se apilan. En «tag»
    va el texto real de lo que se dibuja, si el PDF lo dice."""
    marks, seen = (), 0

    def begin_tag(self, tag, props=None):
        mcid = self.marks[-1][0] if self.marks else None
        actual = None
        if isinstance(props, dict):
            mcid = props.get("MCID", mcid)
            if "ActualText" in props:
                raw = props["ActualText"]
                self.seen += 1
                actual = (self.seen, raw.decode("utf-16") if raw[:2] == b"\xfe\xff" else raw.decode("latin1"))
        self.marks = (*self.marks, (mcid, actual))
        self.cur_mcid, self.cur_tag = self.marks[-1]

    def end_tag(self):
        self.marks = self.marks[:-1]
        self.cur_mcid, self.cur_tag = self.marks[-1] if self.marks else (None, None)


def read_chars(job):
    path, pages = job
    pp.PDFPageAggregatorWithMarkedContent = Device
    out = []
    with pdfplumber.open(path) as pdf:
        for i in pages:
            page = pdf.pages[i]
            for c in page.chars:
                if c.get("mcid") is not None:
                    out.append(((i + 1, c["mcid"]), c["text"], c.get("tag"), c["fontname"].split("+")[-1], c["top"]))
            page.close()
    return out


def read_tree(path):
    reader = pypdf.PdfReader(path)
    number = {p.indirect_reference.idnum: i + 1 for i, p in enumerate(reader.pages)}
    items = lambda k: list(k) if isinstance(k, ArrayObject) else [] if k is None else [k]

    def node(o, page):
        if "/Pg" in o:
            page = number.get(o.raw_get("/Pg").idnum, page)
        kids = []
        for x in items(o.get("/K")):
            x = x.get_object() if isinstance(x, IndirectObject) else x
            if isinstance(x, int):
                kids.append((page, int(x)))
            elif isinstance(x, DictionaryObject) and x.get("/Type") == "/MCR":
                kids.append((number[x.raw_get("/Pg").idnum] if "/Pg" in x else page, int(x["/MCID"])))
            elif isinstance(x, DictionaryObject) and x.get("/Type") != "/OBJR":
                kids.append(node(x, page))
        span = {}
        for a in items(o.get("/A")):
            a = a.get_object()
            if isinstance(a, DictionaryObject):
                span.update({k: int(a["/" + k]) for k in ("ColSpan", "RowSpan") if "/" + k in a})
        out = {"tag": str(o.get("/S"))[1:], "span": span, "kids": kids}
        # El guion que parte una palabra al final de la línea se dice aquí que lo es
        if "/ActualText" in o: out["actual"] = str(o["/ActualText"])
        return out

    return [node(x.get_object(), None) for x in items(reader.trailer["/Root"]["/StructTreeRoot"]["/K"])]


class Text:
    """El texto de un nodo, seguido y con su negrita y su cursiva"""

    def __init__(self, chars):
        self.chars = chars

    def leaves(self, n):
        if isinstance(n, tuple):
            yield from self.chars.get(n, [])
        elif "actual" in n:
            yield n["actual"], None, "", None
        elif n["tag"] != "Table":
            for k in n["kids"]:
                yield from self.leaves(k)

    def runs(self, n):
        out, last, top, soft = [], None, None, False
        def put(text, style):
            if out and out[-1][1] == style: out[-1][0] += text
            else: out.append([text, style])
        for text, actual, font, y in self.leaves(n):
            if actual:
                if actual == last: continue
                last, text = actual, actual[1]
            style = out[-1][1] if y is None and out else ("b" if re.search("Bold", font) and "SC700" not in font else "") + ("i" if "Italic" in font else "")
            text = re.sub(r"[\s\u00a0\u2009\u200a\u2002\u2003]+", " ", text).replace("\u200b", "")
            broke = None not in (top, y) and abs(y - top) > 5
            top = top if y is None else y
            if SOFT in text:
                soft, text = True, text.replace(SOFT, "")
                if not text: continue
            elif broke and not soft and out and out[-1][0][-1:] not in (" ", "-", "\u2011", "–", "—", "/", "(") and text != " ":
                put(" ", out[-1][1])
            if text.strip(): soft = False
            put(text, style)
        return out

    def plain(self, n):
        return re.sub(r"\s+", " ", "".join(t for t, _ in self.runs(n))).strip()

    def html(self, n, base=""):
        """«base»: lo que ya es así en todo el párrafo y no hace falta decir"""
        out, prev = "", ""
        for text, style in self.runs(n):
            if out.endswith(" ") or not out: text = text.lstrip(" ")
            if not text: continue
            style = "".join(s for s in style if s not in base)
            lead, body, tail = re.match(r"^(\s*)(.*?)(\s*)$", text, re.S).groups()
            if body:
                body = escape(body, quote=False)
                for s in reversed(style): body = f"<{s}>{body}</{s}>"
            out += lead + body + tail
        for s in "ib": out = re.sub(rf"</{s}>(\s*)<{s}>", r"\1", out)
        return re.sub(r" ((?:</[bi]>)*)([.,;:](?!\d))", r"\1\2", out).strip()


def first_page(n):
    if isinstance(n, tuple): return n[0]
    return next((p for p in map(first_page, n["kids"]) if p), None)


def last_page(n):
    if isinstance(n, tuple): return n[0] or 0
    return max(map(last_page, n["kids"]), default=0)


def find(n, tag):
    if isinstance(n, tuple): return
    if n["tag"] == tag: yield n
    else:
        for k in n["kids"]: yield from find(k, tag)


def paragraphs(n):
    """Los párrafos y las tablas de un nodo, en orden"""
    if isinstance(n, tuple): return
    if n["tag"] in ("Table", "L"): yield n
    elif n["tag"].startswith("SRD_"):
        if any(not isinstance(k, tuple) and k["tag"] == "Table" for k in n["kids"]) or any(find(n, "Table")):
            yield {**n, "kids": [k for k in n["kids"] if isinstance(k, tuple) or not any(find(k, "Table"))]}
            yield from find(n, "Table")
        else: yield n
    else:
        for k in n["kids"]: yield from paragraphs(k)


ABILITY = {"fue": "FUE", "des": "DES", "con": "CON", "int": "INT", "sab": "SAB", "car": "CAR"}


class Blocks:
    """De párrafos con su estilo a HTML. Los del mismo tipo que van seguidos
    (viñetas, datos de un conjuro, un recuadro) se juntan en uno."""

    def __init__(self, text):
        self.t = text

    def render(self, nodes):
        out, group, kind = [], [], None

        def flush():
            nonlocal group, kind
            if group:
                if kind == "ul": out.append("<ul>" + "".join(f"<li>{x}</li>" for x in group) + "</ul>")
                if kind == "cols": out.append('<ul class="tome-cols">' + "".join(f"<li>{x}</li>" for x in group) + "</ul>")
                if kind == "data": out.append(f'<p class="srd-data">{"<br>".join(group)}</p>')
            group, kind = [], None

        def add(k, x):
            nonlocal kind
            if kind != k: flush()
            kind = k
            group.append(x)

        for n in nodes:
            tag = n["tag"].replace("SRD_", "")
            if tag == "Table":
                flush(); out.append(self.table(n)); continue
            if tag == "L":
                flush()
                out.append("<ol>" + "".join(f"<li>{self.item(li)}</li>" for li in n["kids"]) + "</ol>"); continue
            x = self.t.html(n, "b" if re.match("Heading|Table_(Title|Header)|Stat_Block_(Title|Heading)", tag) else "")
            if not x: continue
            bullet = re.match(r"^(?:<b>)?[•·](?:</b>)?\s*", x)
            if bullet: add("ul", x[bullet.end():])
            elif tag.startswith("List_Item") and "Hanging" not in tag: add("cols", x)
            elif tag in ("Game_Object_Data", "Stat_Block_Data", "List_Item_Hanging"):
                # «Iniciativa» va en la misma línea que la CA, tras un tabulador
                add("data", re.sub(r"\s*<b>Iniciativa:</b>", " &nbsp; <b>Iniciativa:</b>", x))
            else:
                flush()
                if tag.startswith("Heading"): out.append(f"<h4>{x}</h4>")
                elif tag == "Table_Title" or tag == "Table_Title_split": out.append(f'<p class="srd-cap">{x}</p>')
                elif tag in ("Table_Footnote", "Table_Descripion"): out.append(f'<p class="tome-note">{x}</p>')
                elif tag == "Stat_Block_Heading": out.append(f'<h4 class="mon-head">{x}</h4>')
                elif tag == "Core_Metadata" or tag == "Stat_Block_Metadata": out.append(f'<p class="mon-meta">{self.t.html(n, "i")}</p>')
                elif tag.startswith("Stat_Block_Title"): out.append(f'<h4 class="mon-name">{x}</h4>')
                else: out.append(f"<p>{x}</p>")
        flush()
        return "".join(out)

    def item(self, li):
        body = [k for k in li["kids"] if not isinstance(k, tuple) and k["tag"] == "LBody"]
        return "".join(self.t.html(b) for b in body)

    def table(self, n):
        rows = [r for r in n["kids"] if not isinstance(r, tuple)]
        cells = [[c for c in r["kids"] if not isinstance(c, tuple)] for r in rows]
        if any(find(n, "SRD_Stat_Block_Ability_Scores")): return self.abilities(cells)
        side = any(k["tag"].startswith("SRD_Sidebar") for r in cells for c in r for k in c["kids"] if not isinstance(k, tuple))
        if side: return self.sidebar([p for r in cells for c in r for p in paragraphs({**c, "tag": "TD"})])
        head, body = "", ""
        for r in cells:
            line = ""
            for c in r:
                num = any(k["tag"].endswith(("Centered", "Right")) for k in c["kids"] if not isinstance(k, tuple))
                inner = "<br>".join(filter(None, (self.t.html(p, "b" if c["tag"] == "TH" else "") if p["tag"] != "Table" else self.table(p) for p in paragraphs({**c, "tag": "TD"}))))
                attrs = "".join(f' {k.lower()}="{v}"' for k, v in c["span"].items()) + (' class="n"' if num else "")
                t = c["tag"].lower()
                line += f"<{t}{attrs}>{inner}</{t}>"
            if not re.sub("<[^>]+>", "", line).strip(): continue
            if not body and all(c["tag"] == "TH" for c in r): head += f"<tr>{line}</tr>"
            else: body += f"<tr>{line}</tr>"
        return f'<table class="tome-table">{f"<thead>{head}</thead>" if head else ""}<tbody>{body}</tbody></table>'

    def sidebar(self, nodes):
        out = []
        while nodes:
            if "Sidebar_Heading" in nodes[0]["tag"]:
                # La versalita del PDF baraja mayúsculas y minúsculas
                title = self.t.plain(nodes[0]).lower()
                out.append(f"<h4>{escape(fix_case(title))}</h4>")
                nodes = nodes[1:]
            k = next((i for i, x in enumerate(nodes) if "Sidebar_Heading" in x["tag"]), len(nodes))
            out.append(self.render(nodes[:k]))
            nodes = nodes[k:]
        return f'<aside class="srd-side">{"".join(out)}</aside>'

    def abilities(self, cells):
        found = {}
        for r in cells:
            txt = [self.t.plain(c) for c in r]
            for i, x in enumerate(txt):
                m = re.match(r"^(Fue|Des|Con|Int|Sab|Car)\s*(\d+)$", x, re.I)
                if m: found[m[1].lower()] = (m[2], *[y for y in txt[i + 1:] if y][:2])
        assert len(found) == 6, found
        return '<div class="mon-abils">' + "".join(
            f'<div class="mon-abil"><span>{l}</span><b class="tnum">{found[k][0]}</b><small class="tnum" title="Modificador">{found[k][1]}</small>'
            f'<small class="tnum" title="Salvación">{found[k][2]}</small></div>' for k, l in ABILITY.items()) + '</div><p class="mon-abil-key"><span>mod.</span><span>salv.</span></p>'


def fix_case(s):
    s = re.sub(r"\bgm\b", "GM", s)
    return s[:1].upper() + s[1:]


# Los recuadros y las tablas a toda página van sueltos en el PDF, sin decir a
# qué apartado acompañan. El título (o su comienzo) y el apartado, en su página
# o antes, tras el que se leen.
LOOSE = {
    "Las excepciones se imponen": "El ritmo de juego", "Redondear hacia abajo": "Las seis características",
    "Inspiración heroica": "Ventaja y desventaja", "Habilidades": "Competencias en habilidades", "Orden de marcha": "Viajar",
    "Jugar con una cuadrícula": "Movimiento y posición", "Atacantes y objetivos ocultos": "Atacar", "Descansar": "Curación",
    "Noquear a una criatura": "Llegar a 0 puntos de golpe", "Criaturas sin alineamiento": "Paso 4: alineamiento",
    "Dotes adicionales": "Subir de nivel", "Equipo inicial a niveles": "Equipo inicial", "Ampliar y sustituir": "Nivel 1: Lanzamiento de conjuros",
    "Romper tu juramento": "Nivel 3: Subclase de paladín", "Linajes élficos": "Elfo", "Legados infernales": "Tiefling",
    "Vender equipo": "Monedas", "Armas improvisadas": "Propiedades", "Armas": "Armas", "Armaduras": "Armaduras",
    "Equipo de aventureros": "Equipo de aventureros", "Objeto": "Equipo de aventureros", "Vehículos acuáticos y aéreos": "Vehículos grandes",
    "Lanzar conjuros con armadura": "Lanzar conjuros", "Identificar un conjuro activo": "Efectos", "Terreno de viaje": "Ritmo de viaje",
    "Reglas de objetos mágicos": "Categorías de objetos mágicos", "Palancas del aparato": "Aparato del crustáceo", "Interpretar a un monstruo": "Partes de un perfil",
}
LEVEL = {"Chapter_Title": 0, "Heading_1": 1, "Heading_2": 2, "Heading_3": 3}
# Capítulos con cientos de entradas: una sección por letra
BY_LETTER = {"Descripciones de conjuros": "Conjuros", "Objetos mágicos de la A a la Z": "Objetos mágicos", "Monstruos de la A a la Z": "Monstruos"}


def slug(s):
    s = unicodedata.normalize("NFD", s.lower())
    return re.sub(r"[^a-z0-9]+", "-", "".join(c for c in s if not unicodedata.combining(c))).strip("-")


def build(tree, text):
    blocks = Blocks(text)
    stories = [s for doc in tree for s in find(doc, "Story")]
    # 1. Todo en fila: títulos y lo que cuelga de cada uno
    flow, loose = [], []
    for s in stories:
        nodes = list(paragraphs({**s, "tag": "Document"}))
        nodes = [n for n in nodes if n["tag"] in ("Table", "L") or text.plain(n)]
        if not nodes: continue
        chapter = nodes[0]["tag"] == "SRD_Chapter_Title"
        if chapter and text.plain(nodes[0]) in ("Contenido", "Índice de perfiles"): continue
        if chapter or nodes[0]["tag"].startswith("SRD_Heading"): flow += nodes
        else: loose.append(nodes)

    entries, cur, prev = [], None, None
    for n in flow:
        style = n["tag"].replace("SRD_", "").replace("_noTOC", "")
        # Los animales van sin título propio: su ficha hace de entrada
        if style == "Stat_Block_Title_ToC" and (entries[-1]["level"] == 0 or entries[-1].get("beast")):
            cur = {"title": text.plain(n), "level": 1, "page": first_page(n), "nodes": [], "loose": [], "beast": True}
            entries.append(cur)
        if style in LEVEL:
            title, page = text.plain(n), first_page(n)
            cur = {"title": title, "level": LEVEL[style], "page": page, "nodes": [], "loose": []}
            entries.append(cur)
        else: cur["nodes"].append(n)

    for nodes in loose:
        html = blocks.render(nodes)
        name = re.sub("<[^>]+>", " ", html).strip()
        page = first_page(nodes[0])
        if name.startswith("Rasgos de ") and nodes[0]["tag"] == "SRD_Table_Title": home = text.plain(nodes[0])[10:].capitalize()
        else: home = next(LOOSE[k] for k in sorted(LOOSE, key=len, reverse=True) if name.startswith(k))
        near = [e for e in entries if e["title"] == home and abs(e["page"] - page) <= 6]
        assert near, (name[:60], home, page)
        min(near, key=lambda e: (e["page"] > page, abs(e["page"] - page)))["loose"].append(html)

    # 2. Las entradas, en secciones
    sections, sec, letters, family = [], None, None, None
    def open_section(title):
        nonlocal sec
        sec = next((s for s in sections if s["title"] == title), None)
        if not sec:
            sec = {"id": slug(title), "title": title, "entries": []}
            sections.append(sec)
    for e in entries:
        nodes, meta = e["nodes"], ""
        # En los monstruos, el grupo («Cultistas») solo dice algo si tiene varios
        if nodes and nodes[0]["tag"] in ("SRD_Core_Metadata",):
            meta, nodes = text.plain(nodes[0]), nodes[1:]
        if e["level"] == 0:
            letters = BY_LETTER.get(e["title"])
            if not letters: open_section(e["title"])
        elif e["level"] == 1:
            if e["title"] in BY_LETTER: letters, sec_title = BY_LETTER[e["title"]], None
            elif sec and e["title"] in CLASSES: open_section(e["title"])
        top = 1 if letters == "Monstruos" else 3
        if letters and e["level"] == top:
            first = slug(e["title"])[0].upper()
            open_section(f"{letters}: {first}")
        html = split_statblocks(blocks, nodes, e["title"], text) + "".join(e["loose"])
        if not html and e["level"] == 0: continue
        if not html and letters and e["level"] == 1: continue
        base = len(sec["entries"])
        row = {"id": f"{sec['id']}-{base}", "title": "" if e["level"] == 0 or e["title"] == sec["title"] else e["title"], "level": max(1, e["level"]) if not letters or e["level"] < 3 else 1, "page": e["page"], "html": html}
        sec["last"] = max([sec.get("last", 0), e["page"], *map(last_page, e["nodes"])])
        if meta: row["meta"] = escape(meta, quote=False)
        sec["entries"].append(row)
    sections = [s for s in sections if s["entries"]]
    for s in sections:
        last = s.pop("last")
        s["range"] = f"{s['entries'][0]['page']}–{last}" if last != s["entries"][0]["page"] else str(last)
    return sections


def split_statblocks(blocks, nodes, title, text):
    """Una ficha empieza en su título y llega hasta que se acaban sus estilos.
    Si es la única de la entrada, su título ya está puesto."""
    if sum(n["tag"].startswith("SRD_Stat_Block_Title") for n in nodes) == 1:
        nodes = [{**n, "same": True} if n["tag"].startswith("SRD_Stat_Block_Title") and text.plain(n) == title else n for n in nodes]
    out, plain, block = "", [], []
    def flush():
        nonlocal plain, block, out
        if block: out += f'<div class="statblock">{blocks.render([n for n in block if not n.get("same")])}</div>'
        if plain: out += blocks.render(plain)
        plain, block = [], []
    for n in nodes:
        tag = n["tag"]
        if tag.startswith("SRD_Stat_Block_Title"): flush(); block = [n]
        elif block and (tag.startswith("SRD_Stat_Block") or tag == "Table"): block.append(n)
        else:
            if block: flush()
            plain.append(n)
    flush()
    return out


CLASSES = ("Bárbaro", "Bardo", "Brujo", "Clérigo", "Druida", "Explorador", "Guerrero", "Hechicero", "Mago", "Monje", "Paladín", "Pícaro")


def main(pdf, out):
    with pdfplumber.open(pdf) as doc: total = len(doc.pages)
    chars = defaultdict(list)
    with Pool() as pool:
        for part in pool.map(read_chars, [(pdf, range(k, min(k + 20, total))) for k in range(0, total, 20)]):
            for key, *c in part: chars[key].append(c)
    sections = build(read_tree(pdf), Text(chars))
    with open(out, "w", encoding="utf8") as f:
        json.dump({"pages": total, "sections": sections}, f, ensure_ascii=False, separators=(",", ":"))
    print(len(sections), "secciones,", sum(len(s["entries"]) for s in sections), "entradas")


if __name__ == "__main__":
    main(*sys.argv[1:3])
