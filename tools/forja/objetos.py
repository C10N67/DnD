"""Hornea los objetos de la forja (public/forja/) en 3D, vistos desde arriba.

    python -I tools/forja/objetos.py CACHE SALIDA [nombre ...]

Unos son modelos CC0 de Poly Haven y otros se modelan aquí con texturas CC0 de
la misma casa. Todos se pintan con Blender (Cycles) con la misma cámara y la
misma luz: cenital y suave, porque en el plano se pueden girar y una sombra
marcada delataría el giro. La sombra en el suelo la echa la forja.

La imagen abarca SPAN casillas a tamaño 1. Necesita el módulo bpy (pip install
bpy). CACHE guarda lo descargado; SALIDA suele ser public/forja.
"""
import json, math, os, random, subprocess, sys, urllib.request

SPAN = 1.2
UA = {"User-Agent": "map-asset-baker"}

def fetch(url, path):
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300).read()
        with open(path + f".{os.getpid()}", "wb") as f: f.write(data)
        os.replace(path + f".{os.getpid()}", path)
    return path

def info(asset): return json.load(open(fetch(f"https://api.polyhaven.com/files/{asset}", os.path.join(CACHE, asset, "files.json"))))

def model(asset, res="1k", pick=None):
    """Trae un modelo y devuelve sus mallas (pick: solo las que lleven ese texto en el nombre)."""
    g = info(asset)["gltf"][res]["gltf"]; d = os.path.join(CACHE, asset)
    path = fetch(g["url"], os.path.join(d, os.path.basename(g["url"])))
    for rel, f in g["include"].items():
        dest = os.path.normpath(os.path.join(d, rel))
        if not dest.startswith(d + os.sep): raise ValueError(rel)
        fetch(f["url"], dest)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    keep = [o for o in new if o.type == "MESH" and (pick is None or pick(o.name))]
    for o in keep:
        m = o.matrix_world.copy(); o.parent = None; o.matrix_world = m
    for o in new:
        if o not in keep: bpy.data.objects.remove(o)
    return keep

def tex(asset, kind, res="1k"):
    f = info(asset); key = next((k for k in kind if k in f), None)
    if not key: return None
    u = f[key][res]["jpg"]["url"]
    return fetch(u, os.path.join(CACHE, asset, os.path.basename(u)))

mats = {}
def mat(asset=None, scale=1.0, tint=(1, 1, 1), rough=0.7, metal=0.0, emit=0.0, sat=1.0, bump=0.4, name=None):
    """Una textura proyectada por los tres lados (sin UV), o un color liso."""
    key = (asset, scale, tint, rough, metal, emit, sat)
    if key in mats: return mats[key]
    m = bpy.data.materials.new("m"); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if asset:
        co = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (scale,) * 3
        nt.links.new(co.outputs["Object"], mp.inputs["Vector"])
        def img(path, color):
            n = nt.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(path, check_existing=True); n.projection = "BOX"; n.projection_blend = 0.2
            if not color: n.image.colorspace_settings.name = "Non-Color"
            nt.links.new(mp.outputs["Vector"], n.inputs["Vector"]); return n
        d = img(tex(asset, ("Diffuse", "diff", "Color")), True)
        hs = nt.nodes.new("ShaderNodeHueSaturation"); hs.inputs["Saturation"].default_value = sat; nt.links.new(d.outputs["Color"], hs.inputs["Color"])
        mx = nt.nodes.new("ShaderNodeVectorMath"); mx.operation = "MULTIPLY"; mx.inputs[1].default_value = tint
        nt.links.new(hs.outputs["Color"], mx.inputs[0]); nt.links.new(mx.outputs[0], b.inputs["Base Color"])
        h = tex(asset, ("Displacement",))
        if h:
            bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = 0.02
            nt.links.new(img(h, False).outputs["Color"], bp.inputs["Height"]); nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    else:
        b.inputs["Base Color"].default_value = (*tint, 1)
    if emit: b.inputs["Emission Color"].default_value = (*tint, 1); b.inputs["Emission Strength"].default_value = emit
    mats[key] = m
    return m

WOOD = lambda s=1.2, t=(.75, .6, .46): mat("weathered_brown_planks", s, t)
GRAIN = lambda t=(.62, .45, .32), s=1.3: mat("rough_wood", s, t, sat=1.2)
DARKW = lambda: GRAIN((.34, .23, .16))
STONE = lambda t=(.62, .61, .58), s=.9: mat("rock_2", s, t, sat=.4, bump=.8)
IRON = lambda t=(.10, .10, .11): mat("rusty_metal_04", 1.5, t, .5, .75, sat=.4)
GOLD = lambda: mat(None, tint=(.55, .36, .10), rough=.32, metal=1)
LINEN = lambda t, s=3: mat("rough_linen", s, t, .95, sat=0)
CLOTH = lambda t: mat("dirty_carpet", 2.5, t, .95)
SKIN = lambda t=(.62, .56, .44): mat("rock_surface", 1.2, t, sat=.5)

# ---------- Piezas ----------
def fin(o, m, bevel=0.0, smooth=False, seg=2):
    o.data.materials.clear(); o.data.materials.append(m)
    if bevel:
        b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = seg; b.limit_method = "ANGLE"
    if smooth: o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
    return o
# Sin bpy.ops: cada operador recalcula la escena entera, y una mazmorra lleva cientos de piedras
def raw(verts, faces, x, y, z, rot):
    me = bpy.data.meshes.new("x"); me.from_pydata(verts, [], faces); o = bpy.data.objects.new("x", me); bpy.context.collection.objects.link(o); o.location = (x, y, z); o.rotation_euler = rot; o.matrix_world = Matrix.LocRotScale(o.location, o.rotation_euler, None); return o
def box(x, y, z, w, d, h, m, rot=0, bevel=.01, tilt=(0, 0)):
    a, b, c = w / 2, d / 2, h / 2; o = raw([(-a, -b, -c), (a, -b, -c), (a, b, -c), (-a, b, -c), (-a, -b, c), (a, -b, c), (a, b, c), (-a, b, c)], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], x, y, z + h / 2, (tilt[0], tilt[1], rot)); return fin(o, m, bevel)
def cyl(x, y, z, r, h, m, r2=None, v=40, bevel=.008, rot=(0, 0, 0), smooth=False):
    r2 = r if r2 is None else r2; c = [(math.cos(k / v * 2 * math.pi), math.sin(k / v * 2 * math.pi)) for k in range(v)]
    return fin(raw([(a * r, b * r, -h / 2) for a, b in c] + [(a * r2, b * r2, h / 2) for a, b in c], [list(range(v))[::-1], list(range(v, 2 * v))] + [(k, (k + 1) % v, v + (k + 1) % v, v + k) for k in range(v)], x, y, z + (h / 2 if tuple(rot) == (0, 0, 0) else 0), rot), m, bevel, smooth)
def ball(x, y, z, r, m, s=(1, 1, 1)):
    n, k = 28, 16; v = [(0, 0, -r)] + [(math.sin(j / k * math.pi) * math.cos(i / n * 2 * math.pi) * r, math.sin(j / k * math.pi) * math.sin(i / n * 2 * math.pi) * r, -math.cos(j / k * math.pi) * r) for j in range(1, k) for i in range(n)] + [(0, 0, r)]; e = len(v) - 1; at = lambda j, i: 1 + (j - 1) * n + i % n
    o = raw(v, [(0, at(1, i + 1), at(1, i)) for i in range(n)] + [(at(j, i), at(j, i + 1), at(j + 1, i + 1), at(j + 1, i)) for j in range(1, k - 1) for i in range(n)] + [(e, at(k - 1, i), at(k - 1, i + 1)) for i in range(n)], x, y, z, (0, 0, 0)); o.scale = s; return fin(o, m, smooth=True)
def torus(x, y, z, r, t, m, rot=(0, 0, 0), s=(1, 1, 1)):
    n, k = 56, 12; v = [(math.cos(i / n * 2 * math.pi) * (r + t * math.cos(j / k * 2 * math.pi)), math.sin(i / n * 2 * math.pi) * (r + t * math.cos(j / k * 2 * math.pi)), t * math.sin(j / k * 2 * math.pi)) for i in range(n) for j in range(k)]
    o = raw(v, [(i * k + j, (i + 1) % n * k + j, (i + 1) % n * k + (j + 1) % k, i * k + (j + 1) % k) for i in range(n) for j in range(k)], x, y, z, rot); o.scale = s; return fin(o, m, smooth=True)
def mesh(verts, faces, m, bevel=0.0, smooth=False):
    me = bpy.data.meshes.new("x"); me.from_pydata(verts, [], faces); me.update(); o = bpy.data.objects.new("x", me); bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o; return fin(o, m, bevel, smooth)
def prism(pts, z, h, m, bevel=.01):
    n = len(pts); return mesh([(x, y, z) for x, y in pts] + [(x, y, z + h) for x, y in pts],
        [list(range(n))[::-1], list(range(n, 2 * n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)], m, bevel)
def tube(pts, r, m, cyclic=False):
    c = bpy.data.curves.new("c", "CURVE"); c.dimensions = "3D"; c.bevel_depth = 1; c.bevel_resolution = 4; s = c.splines.new("POLY"); s.points.add(len(pts) - 1); s.use_cyclic_u = cyclic
    for i, p in enumerate(pts): s.points[i].co = (*p[:3], 1); s.points[i].radius = p[3] if len(p) > 3 else r
    o = bpy.data.objects.new("c", c); bpy.context.collection.objects.link(o); c.materials.append(m); return o
def rough(o, amount, size, seed=1, sub=3):
    """Le quita la perfección a una pieza: la abolla con ruido."""
    s = o.modifiers.new("s", "SUBSURF"); s.levels = s.render_levels = sub; s.subdivision_type = "SIMPLE" if amount < .03 else "CATMULL_CLARK"
    t = bpy.data.textures.new("n", "CLOUDS"); t.noise_scale = size; t.noise_depth = 3
    e = bpy.data.objects.new("e", None); bpy.context.collection.objects.link(e); e.location = (seed * 3.7, seed * 1.9, seed)
    d = o.modifiers.new("d", "DISPLACE"); d.texture = t; d.strength = amount; d.mid_level = .5; d.texture_coords = "OBJECT"; d.texture_coords_object = e
    return o
def ring(n, r, a0=0): return [(math.cos(a0 + i * 2 * math.pi / n) * r, math.sin(a0 + i * 2 * math.pi / n) * r, a0 + i * 2 * math.pi / n) for i in range(n)]

def bbox(objs):
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); lo, hi = [1e9] * 3, [-1e9] * 3
    for o in objs:
        for c in o.evaluated_get(dg).bound_box:
            w = o.matrix_world @ Vector(c)
            for i in range(3): lo[i] = min(lo[i], w[i]); hi[i] = max(hi[i], w[i])
    return lo, hi
def place(objs, w=None, d=None, at=(0, 0, 0), rot=0, tilt=0, fill=False):
    """Gira, encoge y centra: que quepa en w × d casillas con la base en el suelo.
    tilt recuesta lo alto hacia atrás para que se le vea la cara (una estantería, una estatua)."""
    R = Matrix.Rotation(math.radians(-tilt), 4, "X") @ Matrix.Rotation(math.radians(rot), 4, "Z")
    for o in objs: o.matrix_world = R @ o.matrix_world
    lo, hi = bbox(objs); s = min((w or 1e9) / (hi[0] - lo[0]), (d or 1e9) / (hi[1] - lo[1]))
    k = (w / (hi[0] - lo[0]), d / (hi[1] - lo[1]), s, 1) if fill else (s, s, s, 1)
    M = Matrix.Translation(at) @ Matrix.Diagonal(k) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))
    for o in objs: o.matrix_world = M @ o.matrix_world
def retone(objs, tint=(1, 1, 1), sat=1.0, val=1.0):
    """Cambia el color de un modelo (una silla blanca, de madera)."""
    for m in {s.material for o in objs for s in o.material_slots if s.material}:
        nt = m.node_tree; b = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not b: continue
        i = b.inputs["Base Color"]; src = i.links[0].from_socket if i.links else None
        if not src: i.default_value = [i.default_value[k] * tint[k] * val for k in range(3)] + [1]; continue
        hs = nt.nodes.new("ShaderNodeHueSaturation"); hs.inputs["Saturation"].default_value = sat; hs.inputs["Value"].default_value = val
        mx = nt.nodes.new("ShaderNodeVectorMath"); mx.operation = "MULTIPLY"; mx.inputs[1].default_value = tint
        nt.links.new(src, hs.inputs["Color"]); nt.links.new(hs.outputs["Color"], mx.inputs[0]); nt.links.new(mx.outputs[0], i)
def split(asset, **k):
    """Un modelo que trae varias piezas sueltas: las devuelve de mayor a menor."""
    o = model(asset, **k); return sorted(o, key=lambda q: -max(q.dimensions))

# ---------- Los objetos ----------
P = {}
def prop(n=1, px=320, **kw):
    def reg(f): P[f.__name__] = dict(f=f, n=n, px=px, **kw); return f
    return reg
def simple(name, asset, w, d, rot=0, tilt=0, n=1, px=320, pick=None, fill=False, **tone):
    def f(i):
        o = model(asset, pick=pick)
        if tone: retone(o, **tone)
        place(o, w, d, rot=rot, tilt=tilt, fill=fill)
    P[name] = dict(f=f, n=n, px=px)

simple("barrel", "wine_barrel_01", .72, .72, val=.9)
simple("table", "WoodenTable_01", .98, .6, fill=True, sat=.5, tint=(.72, .6, .5))
simple("roundTable", "round_wooden_table_02", .88, .88, tint=(2.6, 1.9, 1.4))
simple("chair", "painted_wooden_chair_01", .46, .5, tilt=8, tint=(.2, .11, .06))
simple("stool", "wooden_stool_01", .36, .36, tint=(.8, .68, .55))
simple("bench", "painted_wooden_bench", .96, .4, sat=.6, tint=(.8, .75, .6))
simple("throne", "WoodenChair_01", .7, .86, tilt=24, tint=(1.1, .9, .7))
simple("bed", "GothicBed_01", .74, 1.0)
simple("cabinet", "GothicCabinet_01", .96, .62, tilt=24, fill=True, tint=(1.6, 1.4, 1.2))
simple("bust", "marble_bust_01", .5, .5, tilt=30)
simple("cannon", "cannon_01", 1.0, .6, rot=90, pick=lambda n: "ball" not in n.lower())
simple("lantern", "wooden_lantern_01", .34, .34, tilt=18)
simple("spinningWheel", "spinning_wheel_01", .8, .8, tilt=20)
simple("bucket", "wooden_bucket_01", .36, .36, tilt=10)
simple("basket", "wicker_basket_01", .46, .46)
simple("pot", "brass_pot_01", .4, .4)
simple("shield", "kite_shield", .5, .8, tilt=90)
simple("candelabra", "brass_candleholders", .4, .4, tilt=16, pick=lambda n: "02" in n)

@prop()
def statue(i):
    o = model("gothic_statue"); m = STONE((.78, .76, .72))
    for q in o: fin(q, m)
    place(o, .86, .86, tilt=28)
@prop()
def chest(i): place(model("treasure_chest"), .8, .6, tilt=16)
@prop(n=2)
def crate(i):
    s = .72; w, dk = WOOD(1.1, (.95, .74, .52)), WOOD(1.3, (.62, .46, .32)); box(0, 0, 0, s - .04, s - .04, .5, dk)
    for k in range(4): box(0, -s / 2 + (k + .5) * s / 4, .5, s, s / 4 - .014, .03, w)
    for a in (-1, 1): box(a * (s / 2 - .05), 0, .53, .085, s, .028, w); box(0, a * (s / 2 - .05), .53, s - .19, .085, .028, w)
    if i: box(0, 0, .53, .08, s * 1.12, .026, w, rot=.79)
    for x in (-1, 1):
        for y in (-1, 1): cyl(x * (s / 2 - .05), y * (s / 2 - .05), .558, .012, .008, IRON(), v=10)
@prop(n=2)
def bookshelf(i):
    R = random.Random(i + 3); w, g = WOOD(1, (.5, .36, .26)), []; g.append(box(0, 0, 0, .96, .3, .04, w))
    for z in (.32, .62): g.append(box(0, 0, z, .92, .28, .03, w))
    for x in (-.47, .47): g.append(box(x, 0, 0, .035, .3, .66, w))
    g.append(box(0, .14, 0, .94, .02, .65, WOOD(1, (.28, .2, .15)), bevel=0)); cols = [(.32, .06, .05), (.07, .13, .22), (.09, .17, .08), (.34, .22, .07), (.2, .09, .22), (.28, .2, .13), (.12, .1, .09)]
    for z in (.04, .35):
        x = -.44
        while x < .40:
            t = R.uniform(.022, .052)
            if R.random() < .1: x += .06; continue
            h = R.uniform(.17, .25); c = R.choice(cols); g.append(box(x + t / 2, -.02 - R.uniform(0, .03), z, t, .2, h, mat("brown_leather", 3, tuple(v * 2.6 for v in c), sat=.35), bevel=.005, tilt=(0, R.choice([0, 0, 0, .12])))); x += t + .003
    place(g, .98, .64, tilt=42)
@prop()
def counter(i):
    w = WOOD(1, (.66, .48, .33)); box(0, 0, 0, .98, .44, .5, WOOD(1.2, (.42, .3, .21)))
    for k in range(3): box(0, -.18 + k * .18, .5, 1.04, .176, .05, w)
    m = mat("brown_leather", 2, (.8, .5, .3))
    for x, y, r in ((-.3, .04, .055), (-.12, -.1, .05), (.32, .08, .055)): cyl(x, y, .55, r, .13, GRAIN()); torus(x, y, .6, r, .007, IRON()); cyl(x, y, .672, r * .82, .012, mat(None, tint=(.75, .6, .32), rough=.5)); torus(x + r * 1.2, y, .61, .03, .009, IRON(), (1.57, 0, 0))
    cyl(.12, .02, .55, .09, .015, STONE()); ball(.12, .02, .585, .05, mat("rock_surface", 3, (.9, .55, .25)), (1, .8, .6))
@prop(px=384)
def fireplace(i):
    s = STONE((.5, .48, .45)); R = random.Random(4)
    for x in (-.4, .4):
        for r in range(4): box(x + R.uniform(-.01, .01), 0, r * .13, .23 + R.uniform(-.02, .02), .52, .125, STONE((.5 * R.uniform(.8, 1.2),) * 3), bevel=.02)
    box(0, .2, 0, .62, .14, .5, mat("burned_ground_01", 1, (.4, .36, .33))); box(0, -.02, 0, .6, .5, .03, mat("burned_ground_01", 1, (.5, .45, .42)))
    for k in range(5): box(-.42 + k * .21, .17, .5, .2, .2, .14, STONE((.5 * R.uniform(.8, 1.2),) * 3), bevel=.02)
    for a, y, z in ((.35, -.06, .07), (-.4, -.02, .08), (.05, -.1, .13)): cyl(0, y, z, .042, .42, mat("burned_ground_01", 2, (.8, .5, .35)), rot=(0, 1.57, a), v=14)
    for k in range(16): ball(R.uniform(-.2, .2), R.uniform(-.16, .06), .05, R.uniform(.018, .04), mat(None, tint=(1, .22, .03), emit=2.2))
@prop()
def weaponRack(i):
    w = WOOD(1, (.5, .36, .25)); g = [box(0, .1, .15, .96, .06, .09, w), box(0, .1, .75, .96, .06, .09, w)]
    for x in (-.44, .44): g.append(box(x, .1, 0, .07, .09, .95, w))
    st, st2 = mat(None, tint=(.55, .56, .58), rough=.3, metal=1), IRON((.3, .3, .32))
    for x in (-.32, -.17): g += [box(x, .03, .22, .042, .012, .62, st, bevel=.004), box(x, .03, .2, .16, .03, .03, GOLD()), box(x, .03, .06, .03, .03, .14, DARKW()), ball(x, .03, .05, .025, GOLD())]
    for x in (0, .15): g += [cyl(x, .03, 0, .016, 1.1, GRAIN(), v=12), prism([(x, .98), (x + .13, 1.1), (x + .13, .86)], 0, .02, st, .004)]; q = g[-1]; q.matrix_world = Matrix.Translation((0, .03, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    g += [cyl(.31, .03, 0, .015, 1.0, GRAIN(), v=12), cyl(.31, .03, 1.0, .035, .16, st, 0, v=4)]
    place(g, .98, .8, tilt=48)
@prop()
def anvil(i):
    m = mat("rusty_metal_04", 1.5, (.35, .35, .37), .4, .8, sat=.3); cyl(-.02, 0, 0, .27, .3, GRAIN((.5, .38, .28))); torus(-.02, 0, .24, .272, .014, IRON()); box(-.03, 0, .3, .34, .2, .05, m, bevel=.02); box(-.03, 0, .34, .18, .12, .1, m)
    box(-.06, 0, .43, .5, .2, .12, m, bevel=.018); o = cyl(.33, 0, .5, .085, .3, m, .008, rot=(0, 1.57, 0), smooth=True); o.scale = (.75, 1, 1); box(-.22, 0, .545, .035, .035, .01, mat(None, tint=(.01,) * 3))
    cyl(.02, .02, .57, .012, .36, GRAIN(), rot=(1.57, 0, .7), v=10); box(-.09, .15, .55, .13, .06, .06, m, rot=.7)
@prop()
def cauldron(i):
    m = IRON((.14, .14, .15))
    for x, y, a in ring(7, .3): rough(ball(x, y, .04, .07, STONE((.42, .4, .38))), .05, .1, a)
    ball(0, 0, .3, .32, m, (1, 1, .82)); torus(0, 0, .5, .275, .032, m); cyl(0, 0, .47, .262, .02, mat(None, tint=(.05, .22, .05), rough=.12)); R = random.Random(2)
    for k in range(9): a, r = R.uniform(0, 6.3), R.uniform(0, .2); ball(math.cos(a) * r, math.sin(a) * r, .49, R.uniform(.012, .035), mat(None, tint=(.14, .4, .1), rough=.1))
    for s in (-1, 1): torus(s * .32, 0, .48, .05, .013, m, (1.57, 0, 0))
    tube([(-.05, .1, .5), (.28, .3, .72)], .015, GRAIN())
@prop()
def banner(i):
    g = [cyl(0, 0, .9, .02, .8, DARKW(), rot=(0, 1.57, 0), v=14), ball(-.4, 0, .9, .035, GOLD()), ball(.4, 0, .9, .035, GOLD())]; n, r = 24, 20; v, f = [], []
    for b in range(r + 1):
        for a in range(n + 1): x = -.31 + a / n * .62; t = b / r; z = .9 - t * (.92 - .16 * abs(a / n * 2 - 1) * (t ** 3) * -1); v.append((x, .035 * math.sin(a / n * 15) * (.3 + t), z))
    f = [[b * (n + 1) + a, b * (n + 1) + a + 1, (b + 1) * (n + 1) + a + 1, (b + 1) * (n + 1) + a] for b in range(r) for a in range(n)]
    g.append(mesh(v, f, CLOTH((1.9, .22, .2)), smooth=True)); g.append(torus(0, -.07, .45, .12, .016, GOLD(), (1.57, 0, 0))); g.append(prism([(0, .57), (.03, .47), (.12, .45), (.03, .42), (0, .33), (-.03, .42), (-.12, .45), (-.03, .47)], 0, .012, GOLD(), 0)); g[-1].matrix_world = Matrix.Translation((0, -.07, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    place(g, .84, .9, tilt=62)
@prop()
def cage(i):
    m = IRON((.16, .15, .14)); w = WOOD(1, (.45, .34, .25)); box(0, 0, 0, .84, .84, .05, w)
    for x in range(8): box(-.385 + x * .11, 0, .78, .02, .82, .02, m, bevel=.004)
    for a in (-1, 1): box(0, a * .4, .77, .84, .04, .045, m); box(a * .4, 0, .77, .04, .84, .045, m); box(0, a * .13, .785, .8, .03, .02, m)
    for k in range(8):
        for a in (-1, 1): cyl(-.385 + k * .11, a * .4, .05, .01, .74, m, v=8); cyl(a * .4, -.385 + k * .11, .05, .01, .74, m, v=8)
@prop()
def rug(i):
    o = box(0, 0, 0, .98, .66, .012, CLOTH((1.5, .25, .22)), bevel=.004)
    for s, c in ((.9, (1.7, 1.15, .5)), (.86, (.35, .1, .16)), (.74, (1.7, 1.15, .5)), (.72, (1.5, .25, .22))): box(0, 0, .002 * (1 - s) * 40, .98 * s, .66 - .98 * (1 - s), .012, CLOTH(c), bevel=0)
    for x, y, a in ring(8, .17): box(x, y * .75, .026, .1, .035, .004, CLOTH((1.7, 1.15, .5)), rot=a, bevel=0)
    cyl(0, 0, .026, .075, .004, CLOTH((.35, .1, .16)), bevel=0); cyl(0, 0, .028, .045, .004, CLOTH((1.7, 1.15, .5)), bevel=0)
    for s in (-1, 1):
        for k in range(44): box(s * .505, -.32 + k * .0149, 0, .035, .005, .004, CLOTH((1.6, 1.4, 1.0)), bevel=0)
@prop()
def altar(i):
    box(0, 0, 0, .96, .58, .08, STONE(), bevel=.02); box(0, 0, .08, .8, .42, .34, STONE((.52, .5, .47)), bevel=.015); rough(box(0, 0, .42, .94, .54, .09, STONE((.72, .7, .66)), bevel=.02), .012, .2)
    box(0, 0, .512, .3, .57, .008, CLOTH((1.5, .2, .18)), bevel=0)
    for x in (-1, 1): box(x * .135, 0, .52, .012, .57, .003, GOLD(), bevel=0)
    for x, h in ((-.36, .13), (.36, .1), (-.29, .07)): cyl(x, .14 if h > .09 else -.12, .51, .03, h, mat(None, tint=(.85, .78, .6), rough=.5)); ball(x, .14 if h > .09 else -.12, .53 + h, .013, mat(None, tint=(1, .6, .15), emit=6), (1, 1, 1.8))
    cyl(0, 0, .52, .085, .05, GOLD(), .1); cyl(0, 0, .562, .085, .01, mat(None, tint=(.12, .01, .01), rough=.1))
@prop()
def pillar(i):
    s = STONE((.62, .6, .56)); box(0, 0, 0, .8, .8, .08, s, bevel=.02); torus(0, 0, .11, .33, .05, s); n = 20; pts = []
    for k in range(n * 4): a = k / (n * 4) * 2 * math.pi; r = .31 - .022 * (k % 4 in (1, 2)); pts.append((math.cos(a) * r, math.sin(a) * r))
    prism(pts, .1, 1.0, s, 0); torus(0, 0, 1.12, .3, .04, s); rough(cyl(0, 0, 1.14, .35, .1, STONE((.7, .68, .64))), .015, .15)
@prop()
def squarePillar(i):
    box(0, 0, 0, .86, .86, .1, STONE((.5, .48, .45)), bevel=.02); rough(box(0, 0, .1, .7, .7, .9, STONE((.5, .48, .45)), bevel=.02), .015, .2); rough(box(0, 0, 1.0, .8, .8, .12, STONE((.66, .64, .6)), bevel=.03), .02, .2); box(0, 0, 1.115, .56, .56, .02, STONE((.55, .53, .5)), bevel=.01)
@prop()
def coffin(i):
    pts = lambda k: [(-.13 * k, .47 * (k * .35 + .65)), (.13 * k, .47 * (k * .35 + .65)), (.25 * k, .22), (.13 * k, -.47 * (k * .35 + .65)), (-.13 * k, -.47 * (k * .35 + .65)), (-.25 * k, .22)]
    prism(pts(1), 0, .22, WOOD(1.2, (.36, .25, .18))); prism(pts(1.06), .22, .035, WOOD(1.2, (.5, .35, .24))); prism(pts(.82), .255, .025, WOOD(1.2, (.56, .4, .28)))
    box(0, .14, .28, .035, .34, .012, GOLD(), bevel=.004); box(0, .2, .28, .17, .035, .012, GOLD(), bevel=.004)
    for x, y in pts(.93): cyl(x, y, .255, .014, .012, IRON(), v=10)
@prop()
def sarcophagus(i):
    s = STONE((.6, .58, .54)); box(0, 0, 0, .62, .98, .08, s, bevel=.02); box(0, 0, .08, .52, .88, .22, STONE((.48, .46, .43)), bevel=.012); rough(box(0, 0, .3, .58, .94, .06, s, bevel=.02), .01, .2); c = STONE((.72, .7, .65))
    ball(0, .29, .39, .075, c, (1, 1.15, .7)); ball(0, .1, .37, .145, c, (1, 1.05, .5)); prism([(-.13, .05), (.13, .05), (.1, -.36), (-.1, -.36)], .36, .07, c, .03); box(0, -.02, .43, .035, .5, .02, c, bevel=.008); box(0, .16, .43, .15, .035, .02, c, bevel=.008)
    for x in (-1, 1): ball(x * .05, -.38, .39, .045, c)
@prop(n=2)
def grave(i):
    s = STONE((.55, .54, .5)); pts = [(-.22, 0), (.22, 0), (.22, .42)] + [(math.cos(a / 10 * math.pi) * .22, .42 + math.sin(a / 10 * math.pi) * (.2 if i else .13)) for a in range(1, 10)] + [(-.22, .42)]
    o = prism(pts, -.05, .1, s, .015); o.matrix_world = Matrix.Translation((0, .3, .02)) @ Matrix.Rotation(math.radians(52), 4, "X"); rough(o, .012, .12, i, 4)
    for k in range(3): q = box(0, 0, 0, .24 - .05 * k, .012, .012, STONE((.25, .24, .22)), bevel=0); q.matrix_world = Matrix.Translation((0, .3, .02)) @ Matrix.Rotation(math.radians(52), 4, "X") @ Matrix.Translation((0, .4 - k * .07, .052))
    g = rough(ball(0, -.1, -.02, .34, mat("forest_ground_04", 1.2, (.8, .75, .7)), (.72, 1.05, .3)), .05, .12, 5 + i)
@prop(n=3)
def bones(i):
    R = random.Random(i + 9); b = SKIN((1.15, 1.02, .8))
    def bone(x, y, a, L):
        dx, dy = math.cos(a) * L / 2, math.sin(a) * L / 2; tube([(x - dx, y - dy, .03, .02), (x - dx * .7, y - dy * .7, .03, .013), (x + dx * .7, y + dy * .7, .03, .013), (x + dx, y + dy, .03, .02)], 1, b)
        for s in (-1, 1):
            for t in (-1, 1): ball(x + s * dx - t * dy / L * .03, y + s * dy + t * dx / L * .03, .03, .02, b)
    sx, sy = R.uniform(-.2, .0), R.uniform(.05, .2); ball(sx, sy, .1, .115, b, (.92, 1.12, .85)); box(sx, sy - .11, .02, .11, .08, .07, b, bevel=.02)
    for s in (-1, 1): ball(sx + s * .042, sy - .095, .115, .028, mat(None, tint=(.02, .015, .01)))
    for k in range(5): bone(R.uniform(-.25, .32), R.uniform(-.3, .12), R.uniform(0, 3.1), R.uniform(.22, .34))
    for k in range(5): a = R.uniform(0, 6.3); cx, cy = .12 + k * .045 - .05, .22; tube([(cx + math.cos(t / 8 * 2.6) * .1 * (k % 2 * 2 - 1), cy - .1 + t * .022, .02 + math.sin(t / 8 * 3.1) * .09, .009) for t in range(9)], 1, b)
@prop(px=384)
def fountain(i):
    s, d = STONE((.66, .64, .6)), STONE((.5, .48, .45)); R = random.Random(1); wt = mat(None, tint=(.10, .27, .29), rough=.45)
    for x, y, a in ring(14, .425): box(x, y, 0, .13, .186, .24, STONE((.6 * R.uniform(.85, 1.15),) * 3), rot=a, bevel=.015)
    w = cyl(0, 0, .02, .38, .15, wt); cyl(0, 0, .1, .1, .3, d); cyl(0, 0, .36, .07, .07, s, .2); torus(0, 0, .43, .2, .022, s); cyl(0, 0, .425, .19, .012, wt, bevel=0); cyl(0, 0, .42, .045, .16, s); ball(0, 0, .62, .055, s)
@prop(px=384)
def well(i):
    R = random.Random(2); cyl(0, 0, -.02, .32, .02, mat(None, tint=(.005, .012, .016), rough=.05))
    for r in range(3):
        for x, y, a in ring(13, .385, r * .24): box(x, y, r * .13, .15, .19 + R.uniform(-.015, .01), .125, STONE((.5 * R.uniform(.75, 1.25),) * 3), rot=a, bevel=.02)
    w = WOOD(1, (.5, .37, .26))
    for s in (-1, 1): box(s * .43, 0, .35, .07, .08, .62, w)
    cyl(0, 0, .86, .04, .94, GRAIN(), rot=(0, 1.57, 0)); 
    for k in range(7): torus(-.09 + k * .028, 0, .86, .045, .012, LINEN((.8, .65, .45), 4), (0, 1.57, 0))
    cyl(.02, .02, .5, .075, .13, GRAIN((.55, .4, .28)), .09); torus(.02, .02, .6, .088, .008, IRON())
@prop()
def brazier(i):
    m = IRON((.13, .12, .12)); R = random.Random(3)
    for x, y, a in ring(3, .26, .5): tube([(x, y, 0), (x * .7, y * .7, .2), (x * 1.05, y * 1.05, .46)], .018, m)
    cyl(0, 0, .26, .14, .18, m, .29); torus(0, 0, .44, .285, .024, m); cyl(0, 0, .4, .265, .02, mat("burned_ground_01", 2, (.5, .4, .35)))
    for x, y, a in ring(8, .285): ball(x, y, .46, .022, m)
    for k in range(46): a, r = R.uniform(0, 6.3), .24 * math.sqrt(R.random()); hot = R.random() < .6 * (1.25 - r / .24); rough(ball(math.cos(a) * r, math.sin(a) * r, .435, R.uniform(.022, .042), mat(None, tint=(1, .2, .02), emit=2.6) if hot else mat("burned_ground_01", 2, (.55, .5, .48))), .02, .05, k, 1)
@prop(px=384)
def campfire(i):
    o = model("stone_fire_pit"); retone(o, sat=.5, val=.8); place(o, .98, .98); R = random.Random(5); b = mat("burned_ground_01", 2, (.9, .55, .4)); w = mat("bark_brown_02", 1.5, (.8, .65, .5))
    for k in range(6): a = k * 1.05 + R.uniform(-.2, .2); tube([(math.cos(a) * .25, math.sin(a) * .25, .10, .04), (math.cos(a) * .12, math.sin(a) * .12, .17, .037), (0, 0, .22, .03)], 1, w if k % 2 else b)
    for k in range(30): a, r = R.uniform(0, 6.3), .17 * R.random(); ball(math.cos(a) * r, math.sin(a) * r, .1, R.uniform(.015, .035), mat(None, tint=(1, .2, .02), emit=2.4))
@prop()
def torch(i):
    # El soporte queda contra la pared (abajo en la imagen) y la llama hacia la sala
    m = IRON((.16, .15, .15)); box(0, -.32, .3, .16, .05, .2, m); tube([(0, -.32, .4), (0, -.17, .38), (0, -.09, .42)], .018, m); torus(0, -.08, .44, .05, .014, m); tube([(0, -.13, .3, .025), (0, .09, .66, .038)], 1, GRAIN()); tube([(0, .05, .6, .046), (0, .13, .73, .058), (0, .16, .78, .04)], 1, mat("burned_ground_01", 3, (.9, .6, .4)))
    for k in range(7): R = random.Random(k); ball(R.uniform(-.04, .04), .14 + R.uniform(-.04, .04), .78, .018, mat(None, tint=(1, .28, .04), emit=3))
@prop()
def chandelier(i):
    w = DARKW(); torus(0, 0, .5, .36, .03, w, s=(1, 1, .7)); torus(0, 0, .5, .36, .012, IRON(), s=(1.09, 1.09, 2)); 
    for a in (0, 1.047, 2.094): box(0, 0, .48, .72, .035, .035, w, rot=a)
    cyl(0, 0, .5, .05, .1, IRON()); wax = mat(None, tint=(.85, .77, .58), rough=.5)
    for x, y, a in ring(6, .36, .52): cyl(x, y, .53, .045, .012, IRON()); cyl(x, y, .54, .024, .09, wax); ball(x, y, .655, .014, mat(None, tint=(1, .55, .12), emit=9), (1, 1, 2))
    for a in range(3): t = a * 2.094; tube([(math.cos(t) * .34, math.sin(t) * .34, .53), (0, 0, .95)], .006, IRON())
def steps(up):
    n = 6; s = STONE((.56, .54, .5)); R = random.Random(6)
    for k in range(n):
        y = -.46 + (k + .5) * .92 / n; h = (k + 1) * .13; z = h if up else (n - 1 - k) * -.13 + 0
        t = STONE((.56 * R.uniform(.88, 1.12),) * 3); rough(box(0, y if up else y, z - .8, .84, .92 / n - .004, .8, t, bevel=.012), .008, .1, k)
    for x in (-1, 1): box(x * .455, 0, -.8, .085, .96, .8 + (n * .13 + .05 if up else .06), STONE((.44, .42, .4)), bevel=.015)
@prop()
def stairsUp(i): steps(True)
@prop()
def stairsDown(i): steps(False)
@prop(px=384)
def spiralStairs(i):
    n = 14; R = random.Random(7); cyl(0, 0, -1, .48, .3, STONE((.2, .19, .18)))
    for k in range(n):
        a0, a1 = k / n * 2 * math.pi, (k + 1.05) / n * 2 * math.pi; pts = [(math.cos(a0) * .06, math.sin(a0) * .06)] + [(math.cos(a0 + (a1 - a0) * t / 4) * .46, math.sin(a0 + (a1 - a0) * t / 4) * .46) for t in range(5)]
        prism(pts, -.9 + k * .085, .1, STONE((.58 * R.uniform(.88, 1.1),) * 3), .008)
    cyl(0, 0, -1, .085, 1.35, STONE((.62, .6, .56)))
    for x, y, a in ring(16, .49): box(x, y, -.9, .07, .185, 1.2, STONE((.46 * R.uniform(.85, 1.15),) * 3), rot=a, bevel=.012)
@prop()
def ladder(i): place(model("wooden_ladder"), .46, 1.0, tilt=62)
@prop()
def trapdoor(i):
    w = WOOD(1, (.62, .46, .32)); box(0, 0, 0, .84, .84, .02, WOOD(1, (.28, .21, .15)))
    for k in range(5): box(-.31 + k * .155, 0, .02, .15, .77, .03, WOOD(1 + k * .01, (.62 + .05 * (k % 2), .46, .32)))
    for y in (-.24, .24): box(0, y, .05, .74, .06, .014, IRON()); [cyl(-.31 + k * .155, y, .062, .013, .008, IRON((.3, .3, .3)), v=10) for k in range(5)]
    torus(.27, 0, .07, .055, .011, IRON((.22, .22, .22))); box(.215, 0, .05, .04, .05, .02, IRON())
@prop(px=384)
def pit(i):
    R = random.Random(8); mesh([(-.4, -.4, -2.6), (.4, -.4, -2.6), (.4, .4, -2.6), (-.4, .4, -2.6)], [[0, 1, 2, 3]], mat(None, tint=(.004, .004, .005)))
    for r in range(9):
        for sx, sy, a in ((0, 1, 0), (0, -1, 0), (1, 0, 1.57), (-1, 0, 1.57)):
            for k in range(3): t = -.29 + k * .29 + (.08 if r % 2 else 0); v = .42 * R.uniform(.8, 1.15) * max(.05, 1 - r * .15); q = .44 - r * .021; box(sx * q + (t if sy else 0), sy * q + (t if sx else 0), -.14 * (r + 1), .285, .1, .135, STONE((v, v * .97, v * .93)), rot=a, bevel=.014)
@prop(px=384)
def cart(i):
    w = WOOD(1, (.55, .4, .28)); 
    for k in range(4): box(0, -.21 + k * .14, .3, .74, .134, .03, w)
    for s in (-1, 1): box(0, s * .3, .33, .76, .03, .15, w); torus(-.08, s * .37, .25, .24, .025, GRAIN(), (1.57, 0, 0)); cyl(-.08, s * .37, .25, .04, .07, GRAIN(), rot=(1.57, 0, 0)); box(.52, s * .2, .3, .36, .035, .035, GRAIN())
    box(-.37, 0, .33, .03, .6, .15, w); R = random.Random(3)
    for k in range(4): q = ball(-.2 + (k % 2) * .28, -.12 + (k // 2) * .25, .42, .15, LINEN((.8, .68, .5)), (1, .8, .6)); rough(q, .04, .1, k, 1)
@prop(px=384, n=2)
def sacks(i):
    R = random.Random(i); c = LINEN((.75, .62, .45))
    for x, y in ((-.18, -.12), (.17, -.14), (0, .17))[: 3 - i]: rough(ball(x, y, .16, .2, c, (.95, 1.05, .9)), .06, .12, R.random() * 9, 2); cyl(x, y, .33, .035, .07, c, .07); torus(x, y, .345, .04, .01, GRAIN())
@prop(px=384)
def hayBale(i):
    c = mat("thatch_roof_angled", 1.2, (1.5, 1.2, .7)); rough(box(0, 0, 0, .9, .58, .42, c, bevel=.05), .05, .06, 2, 4); R = random.Random(3)
    for x in (-.24, .24): box(x, 0, 0, .014, .61, .445, GRAIN((.4, .3, .2)), bevel=0)
    for k in range(160): x, y, a = R.uniform(-.52, .52), R.uniform(-.36, .36), R.uniform(0, 3.1); z = .44 if abs(x) < .44 and abs(y) < .28 else .01; tube([(x, y, z), (x + math.cos(a) * .07, y + math.sin(a) * .07, z + .01)], .003, mat(None, tint=(.6, .45, .2)))

# Naturaleza
def rocks(name, assets, w, px, **tone):
    def f(i):
        a = assets[i]; o = model(a) if isinstance(a, str) else split(a[0])
        if not isinstance(a, str):
            for k, q in enumerate(o): q.hide_render = k != a[1] % len(o)
            o = [o[a[1] % len(o)]]
        retone(o, **tone); place(o, w, w, rot=i * 73)
    P[name] = dict(f=f, n=len(assets), px=px)
rocks("rock", ["namaqualand_boulder_03", "namaqualand_boulder_04", "namaqualand_boulder_05", "boulder_01", "namaqualand_boulder_06"], .92, 384, sat=.25, val=.72, tint=(1, .99, .96))
rocks("log", ["dead_tree_trunk", "dead_tree_trunk_02"], 1.0, 384, sat=.8)
rocks("bush", [("searsia_lucida", k) for k in range(4)], .94, 384, val=1.25, tint=(.95, 1.1, .8))
rocks("fern", [("fern_02", 0), ("fern_02", 1), ("fern_02", 2)], .9, 320, val=1.3)
rocks("tree", ["island_tree_01", "island_tree_02", "jacaranda_tree", "tree_small_02"], 1.1, 640, val=1.25, tint=(.9, 1.08, .8))
@prop(n=3, px=384)
def rubble(i):
    R = random.Random(i + 20); a = split("rock_moss_set_01"); b = split("rock_moss_set_02"); src = a + b; retone(src, sat=.25, val=.75); got = []
    for k in range(17):
        s = R.choice(src); o = s.copy(); bpy.context.collection.objects.link(o); r = .4 * math.sqrt(R.random()); t = R.uniform(0, 6.3); place([o], *(2 * [R.uniform(.08, .3) * (1.1 - r)]), at=(math.cos(t) * r, math.sin(t) * r, 0), rot=R.uniform(0, 360))
    for s in src: s.hide_render = True
    for k in range(60): r = .5 * math.sqrt(R.random()); t = R.uniform(0, 6.3); rough(ball(math.cos(t) * r, math.sin(t) * r, 0, R.uniform(.006, .02), STONE((.45, .43, .4))), .02, .03, k, 1)
def strew(kind, assets, count, size, spread=.46, **tone):
    def f(i):
        R = random.Random(i * 7 + 1); src = [o for a in assets for o in split(a)]; retone(src, **tone)
        for k in range(count):
            o = R.choice(src).copy(); bpy.context.collection.objects.link(o); r = spread * math.sqrt(R.random()); t = R.uniform(0, 6.3); q = R.uniform(*size); place([o], q, q, at=(math.cos(t) * r, math.sin(t) * r, 0), rot=R.uniform(0, 360))
        for s in src: s.hide_render = True
    P[kind] = dict(f=f, n=3, px=320)
strew("flowers", ["flower_gazania", "celandine_01"], 9, (.18, .32), val=1.35)
strew("grassTuft", ["grass_medium_01"], 7, (.35, .6), .22, val=1.3, tint=(.95, 1.05, .8))
@prop(n=2, px=384)
def reeds(i):
    R = random.Random(i + 3); g = [mat("leafy_grass", 2, c, sat=.7) for c in ((.75, .95, .4), (.95, 1.0, .5), (.6, .75, .35))]; b = GRAIN((.4, .22, .12))
    for k in range(80):
        r = .26 * math.sqrt(R.random()); t = R.uniform(0, 6.3); x, y = math.cos(t) * r, math.sin(t) * r; d = R.uniform(0, 6.3) if r < .1 else t + R.uniform(-.7, .7); L = R.uniform(.1, .26)
        tube([(x + math.cos(d) * L * q ** 1.6, y + math.sin(d) * L * q ** 1.6, .75 * q, .011 * (1.05 - q)) for q in (0, .25, .5, .75, 1)], 1, R.choice(g))
        if k % 9 == 0: ex, ey = x + math.cos(d) * L * .8, y + math.sin(d) * L * .8; tube([(ex, ey, .8), (ex + math.cos(d) * .06, ey + math.sin(d) * .06, .92)], .018, b)
def branch(R, p, d, L, r, depth, m, leaf=None):
    pts = [(*p, r)]; q = Vector(p); v = Vector(d)
    for k in range(4): v = (v + Vector((R.uniform(-.3, .3), R.uniform(-.3, .3), R.uniform(-.14, .16)))).normalized(); q = q + v * L / 4; pts.append((*q, r * (1 - .15 * (k + 1))))
    tube(pts, 1, m)
    if depth:
        for k in range(3 if depth > 1 else 2):
            s = pts[R.choice([2, 3, 4, 4])]; a = R.uniform(.35, 1.0) * R.choice([-1, 1]); w = Vector((v.x * math.cos(a) - v.y * math.sin(a), v.x * math.sin(a) + v.y * math.cos(a), v.z * .5 + R.uniform(-.1, .35)))
            branch(R, s[:3], w, L * R.uniform(.55, .8), s[3] * .72, depth - 1, m)
@prop(n=3, px=512)
def deadTree(i):
    R = random.Random(i + 31); m = mat("bark_brown_02", 1.6, (1.0, .92, .84), sat=.35); g = []
    tube([(0, 0, 0, .085), (.01, .01, .3, .06), (0, .01, .55, .05)], 1, m)
    for x, y, a in ring(6, 1, R.random()): branch(R, (0, .01, R.uniform(.35, .55)), (x, y, .5), R.uniform(.24, .3), .038, 3, m); tube([(x * .05, y * .05, .06, .035), (x * .16, y * .16, .0, .012)], 1, m)
    place([o for o in bpy.data.objects if o.type == "CURVE"], 1.1, 1.1)
@prop(n=3, px=512)
def palm(i):
    R = random.Random(i + 3); g = [mat("leafy_grass", 3, c, .5, sat=.5) for c in ((.27, .47, .13), (.36, .54, .16), (.20, .36, .11))]; dry = mat(None, tint=(.35, .24, .1)); n = 15
    tube([(.05, .03, 0, .06), (.02, .02, .5, .045), (0, 0, .95, .042)], 1, mat("palm_bark", 1, (.9, .8, .7)))
    for k in range(n):
        a = k / n * 2 * math.pi + R.uniform(-.13, .13); L = R.uniform(.44, .56); low = k % 2; m = R.choice(g); c, s = math.cos(a), math.sin(a); bend = R.uniform(-.22, .22); spine = []
        for t in range(15): q = t / 14; w = a + bend * q; spine.append((math.cos(w) * L * q, math.sin(w) * L * q, .95 + (.14 - .06 * low) * math.sin(q * 2.2) - (.3 + .12 * low) * q * q))
        tube([(*p, .007 * (1.1 - j / 14)) for j, p in enumerate(spine)], 1, mat(None, tint=(.3, .34, .1))); v, f = [], []
        for t in range(1, 14):
            for sd in (-1, 1):
                for h in (0, .5):
                    j = min(13, t); p, q = Vector(spine[j]), Vector(spine[j + 1]); p = p.lerp(q, h); dr = (q - Vector(spine[j])).normalized(); side = Vector((-dr.y, dr.x, 0)).normalized() * sd; u = (t + h) / 14; ln = .16 * math.sin(math.pi * min(1, .12 + u * .92)) ** .7 * R.uniform(.85, 1.1)
                    tip = p + side * ln * .85 + dr * ln * .62 + Vector((0, 0, -ln * .5)); b0, b1, md = p - dr * .006, p + dr * .009, p.lerp(tip, .5) + Vector((0, 0, .012)); z = len(v); v += [b0, md + dr * .012, tip, md - dr * .012, b1]; f.append([z, z + 3, z + 2, z + 1])
        mesh([tuple(q) for q in v], f, m)
    for x, y, a in ring(4, .045): ball(x, y, .9, .035, mat("palm_bark", 3, (.6, .45, .3)))
@prop(n=2, px=384)
def stalagmite(i):
    R = random.Random(i + 5); s = mat("rock_face_03", .8, (.6, .57, .53), sat=.4)
    for x, y, r, h in ((0, 0, .27, .95), (.22, -.14, .14, .45), (-.2, .17, .12, .4), (-.1, -.25, .09, .22), (.2, .2, .07, .2))[: 5 - i]:
        v, f = [], []; n = 26; rr = 14; px, py = R.uniform(-.05, .05), R.uniform(-.05, .05)
        for b in range(rr + 1):
            q = b / rr; w = r * ((1 - q) ** 1.5 * .8 + .2 * (1 - q)) * (1 + .1 * math.sin(q * 24))
            for a in range(n): t = a / n * 6.2832; w2 = w * (1 + .13 * math.sin(a * 5 / n * 6.2832 + b * .4) + R.uniform(-.05, .05)); v.append((x + px * q + math.cos(t) * w2, y + py * q + math.sin(t) * w2, h * q))
        f = [[b * n + a, b * n + (a + 1) % n, (b + 1) * n + (a + 1) % n, (b + 1) * n + a] for b in range(rr) for a in range(n)]; mesh(v, f, s, smooth=True)
@prop(n=2, px=384)
def mushrooms(i):
    R = random.Random(i + 2)
    for k in range(9): r = .34 * math.sqrt(R.random()); t = R.uniform(0, 6.3); x, y, z, q = math.cos(t) * r, math.sin(t) * r, R.uniform(.1, .28), R.uniform(.05, .13); cyl(x, y, 0, q * .22, z, SKIN((1.2, 1.1, .9))); o = ball(x, y, z, q, mat("brown_leather", 3, (2.4, .7, .4) if i else (1.5, 1.05, .6), .45, sat=.5), (1, 1, .55)); [ball(x + math.cos(a) * q * u, y + math.sin(a) * q * u, z + q * .55 * math.sqrt(max(0, 1 - u * u)), q * .1, SKIN((1.6, 1.5, 1.3))) for a, u in ((R.uniform(0, 6.3), R.uniform(.1, .75)) for _ in range(7 if i else 0))]
@prop(px=384)
def web(i):
    R = random.Random(4); m = mat(None, tint=(.85, .87, .9), rough=.6); n = 13; an = [k / n * 6.2832 + R.uniform(-.12, .12) for k in range(n)]; rd = [R.uniform(.42, .58) for _ in an]
    for a, r in zip(an, rd): tube([(0, 0, .06), (math.cos(a) * r, math.sin(a) * r, .0)], .0022, m)
    for k in range(1, 11):
        q = (k + R.uniform(-.2, .2)) / 11; pts = []
        for j in range(n): a, b = an[j], an[(j + 1) % n] + (6.2832 if j == n - 1 else 0); ra, rb = rd[j] * q, rd[(j + 1) % n] * q; pts += [(math.cos(a) * ra, math.sin(a) * ra, .06 * (1 - q)), (math.cos((a + b) / 2) * (ra + rb) / 2 * .9, math.sin((a + b) / 2) * (ra + rb) / 2 * .9, .05 * (1 - q))]
        tube(pts, .0016, m, True)
# Barco y puerto
@prop(px=512)
def boat(i):
    w, d = WOOD(1.3, (.6, .45, .32)), WOOD(1.3, (.36, .27, .2)); n = 22; prof = lambda t: .235 * (1 - max(0, (t - .35) / .65) ** 2.2) * (1 - .18 * max(0, (.35 - t) / .35) ** 2); inn, out = [], []
    v, f = [], []; m = 9
    for a in range(n + 1):
        t = a / n; y = -.48 + .96 * t; r = max(.004, prof(t))
        for b in range(m + 1): u = b / m * math.pi; v.append((-math.cos(u) * r, y, .22 + .05 * (2 * t - .8) ** 2 - math.sin(u) * .2 * (1 - .5 * t ** 4)))
    f = [[a * (m + 1) + b, a * (m + 1) + b + 1, (a + 1) * (m + 1) + b + 1, (a + 1) * (m + 1) + b] for a in range(n) for b in range(m)]; o = mesh(v, f, w); k = o.modifiers.new("s", "SOLIDIFY"); k.thickness = .02
    for s in (-1, 1): tube([(s * max(.004, prof(a / n)), -.48 + .96 * a / n, .23 + .05 * (2 * a / n - .8) ** 2, .017) for a in range(n + 1)], 1, d)
    for a in range(3, 20, 3): t = a / n; tube([(-math.cos(u / 8 * math.pi) * prof(t) * .95, -.48 + .96 * t, .225 - math.sin(u / 8 * math.pi) * .18, .009) for u in range(9)], 1, d)
    for y in (-.36, -.1, .16): t = (y + .48) / .96; box(0, y, .17, prof(t) * 1.95, .085, .02, WOOD(1, (.7, .54, .4)))
    for s in (-1, 1): tube([(s * .06, -.32, .2), (s * .13, .3, .23)], .011, GRAIN()); box(s * .135, .33, .222, .05, .14, .012, GRAIN(), rot=-s * .11)
@prop(px=384)
def helm(i):
    w, g = GRAIN((.6, .4, .26)), []; g += [torus(0, 0, 0, .3, .026, w), torus(0, 0, 0, .255, .008, GOLD()), cyl(0, 0, -.04, .075, .08, w), cyl(0, 0, .03, .035, .03, GOLD())]
    for x, y, a in ring(8, 1): g.append(tube([(x * .06, y * .06, 0, .015), (x * .3, y * .3, 0, .017), (x * .345, y * .345, 0, .012), (x * .42, y * .42, 0, .02), (x * .46, y * .46, 0, .014)], 1, w))
    place(g, .96, .96, at=(0, 0, .5)); box(0, 0, 0, .2, .24, .46, WOOD(1, (.4, .3, .22)))
@prop(px=512)
def mast(i):
    w = GRAIN((.62, .47, .33)); cyl(0, 0, 0, .17, 1.4, w, .135, smooth=True); 
    for z in (.1, .7, 1.2): torus(0, 0, z, .165 - z * .02, .02, IRON())
    cyl(0, 0, 1.12, .055, 1.12, w, rot=(0, 1.57, 0), smooth=True)
    for s in (-1, 1): o = rough(cyl(s * .32, .02, 1.17, .075, .42, LINEN((1.05, .98, .84)), rot=(0, 1.57, 0), smooth=True), .03, .08, s + 2, 2); [torus(s * (.16 + k * .11), .02, 1.17, .083, .008, GRAIN(), (0, 1.57, 0)) for k in range(4)]
    for k in range(8): a = k / 8 * 6.28 + .3; tube([(math.cos(a) * .14, math.sin(a) * .14, .9), (math.cos(a) * .5, math.sin(a) * .5, 0)], .006, LINEN((.6, .48, .33), 4))
@prop()
def ropeCoil(i):
    for k in range(4): torus(0, 0, .03 + k * .03, .24 - .012 * k, .026, LINEN((.8, .64, .42), 4))
    for r in (.17, .11): torus(0, 0, .03, r, .026, LINEN((.72, .56, .37), 4))
    tube([(.2, -.1, .03), (.34, -.2, .02), (.4, -.36, .02), (.3, -.45, .02)], .024, LINEN((.8, .64, .42), 4))
@prop()
def books(i):
    R = random.Random(2)
    for x, y, a, n in ((-.14, .08, .3, 3), (.17, -.08, -.5, 2), (-.05, -.24, 1.1, 1)):
        for k in range(n): t = a + R.uniform(-.25, .25); c = R.choice([(.9, .2, .15), (.25, .4, .7), (.3, .55, .25), (.9, .6, .25)]); box(x, y, k * .06, .22, .3, .055, mat("brown_leather", 3, c, sat=.4), rot=t, bevel=.006); box(x + .008 * math.cos(t), y + .008 * math.sin(t), k * .06 + .008, .222, .28, .04, mat(None, tint=(.7, .62, .46)), rot=t, bevel=0); box(x, y, k * .06 + .054, .13, .16, .003, GOLD() if k == n - 1 else IRON(), rot=t, bevel=0) if k == n - 1 else 0

# ---------- Pintar ----------
def render(name, i, out):
    bpy.ops.wm.read_factory_settings(use_empty=True); mats.clear(); spec = P[name]; sc = bpy.context.scene
    spec["f"](i)
    sc.render.engine = "CYCLES"; sc.cycles.samples = 56; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 5; sc.cycles.transparent_max_bounces = 24; sc.render.threads_mode = "FIXED"; sc.render.threads = 1
    sc.render.film_transparent = True; sc.view_settings.view_transform = "Standard"; sc.render.resolution_x = sc.render.resolution_y = spec["px"]; sc.render.image_settings.color_mode = "RGBA"; sc.render.image_settings.file_format = "PNG"
    cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.ortho_scale = SPAN * spec.get("cells", 1); cam.clip_end = 100; co = bpy.data.objects.new("c", cam); co.location = (0, 0, 20); sc.collection.objects.link(co); sc.camera = co
    w = bpy.data.worlds.new("w"); w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (1, .985, .96, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .62; sc.world = w
    s = bpy.data.lights.new("s", "SUN"); s.energy = 1.9; s.angle = .5; so = bpy.data.objects.new("s", s); so.rotation_euler = (math.radians(-28), math.radians(-24), 0); sc.collection.objects.link(so)
    # Un suelo que tapa la luz de abajo y no sale en la imagen
    if name not in ("pit", "stairsDown", "spiralStairs"):
        bpy.ops.mesh.primitive_plane_add(size=max(6, spec.get("cells", 1) * 3), location=(0, 0, -.002)); g = bpy.context.object; g.visible_camera = False; g.data.materials.append(mat(None, tint=(.12, .11, .1)))
    sc.render.filepath = out; bpy.ops.render.render(write_still=True)

if __name__ == "__main__":
    sys.modules["objetos"] = sys.modules[__name__]; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    CACHE, OUT = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]); os.makedirs(CACHE, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    import bpy
    from mathutils import Matrix, Vector
    from PIL import Image
    import decorados; P.update(decorados.D)
    if sys.argv[3:4] == ["--uno"]:
        for job in sys.argv[4:]:
            name, i = job.split(":"); png = os.path.join(CACHE, f"{name}-{i}.png")
            try: render(name, int(i), png)
            except Exception as e: print("FALLO", job, repr(e), flush=True); continue
            im = Image.open(png); dest = os.path.join(OUT, f"{name}{'' if P[name]['n'] == 1 else '-' + i}.webp"); im.save(dest, quality=84, method=6, alpha_quality=90); print("ok", os.path.basename(dest), os.path.getsize(dest) // 1024, "KB", flush=True)
    else:
        jobs = [f"{n}:{i}" for n in (sys.argv[3:] or P) for i in range(P[n]["n"])]
        run = [subprocess.Popen([sys.executable, "-I", os.path.abspath(__file__), CACHE, OUT, "--uno", *jobs[k::4]]) for k in range(4) if jobs[k::4]]
        sys.exit(max(p.wait() for p in run))
