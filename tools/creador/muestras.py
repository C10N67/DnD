"""Modela y anima las muestras de la portada del creador (public/art/creador/muestras/).

    blender -b --python tools/creador/muestras.py -- SALIDA [fotogramas] [nombre ...]

Todo se modela aquí, sin texturas ni modelos de fuera: cada pieza es una función
de distancia (volúmenes que se funden o se restan) convertida en malla. Con
«fotogramas» a 1 pinta solo una foto. Luego, empaqueta.py junta los PNG.
"""
import math, os, sys
import numpy as np
import bpy, openvdb
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1:]
OUT, FRAMES, ONLY = ARGS[0], int(ARGS[1]) if len(ARGS) > 1 else 1, ARGS[2:]
A = lambda *v: np.array(v, np.float32)

# ---------- Funciones de distancia ----------
def ln(*v): return np.sqrt(sum(a * a for a in v))
def cone(p, a, b, r0, r1):
    a, b = A(*a), A(*b); d = b - a; q = [p[i] - a[i] for i in range(3)]
    t = np.clip(sum(q[i] * d[i] for i in range(3)) / float(d @ d), 0, 1)
    return ln(*[q[i] - d[i] * t for i in range(3)]) - (r0 + (r1 - r0) * t)
def curve(pts, n=7):
    """Una curva suave (Catmull-Rom) que pasa por los puntos (x, y, z, radio)."""
    P = np.array([pts[0], *pts, pts[-1]], float); out = []
    for i in range(1, len(P) - 2):
        for t in np.linspace(0, 1, n, endpoint=False):
            a, b, c, d = P[i - 1:i + 3]
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return [*out, P[-1]]
def tube(p, pts, n=7):
    c = curve(pts, n); d = None
    for a, b in zip(c, c[1:]):
        e = cone(p, a[:3], b[:3], max(a[3], .002), max(b[3], .002)); d = e if d is None else np.minimum(d, e)
    return d
def ell(p, c, r):
    q = [p[i] - c[i] for i in range(3)]; k0 = ln(*[q[i] / r[i] for i in range(3)]); k1 = ln(*[q[i] / r[i] ** 2 for i in range(3)])
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
def box(p, c, s, r=.01):
    q = [np.abs(p[i] - c[i]) - s[i] + r for i in range(3)]
    return ln(*[np.maximum(a, 0) for a in q]) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def profile(z, zs, rs, soft=.05):
    """El radio según la altura, sin aristas."""
    t = np.linspace(zs[0] - .5, zs[-1] + .5, 600); v = np.interp(t, zs, rs); n = max(1, int(soft / (t[1] - t[0]))); k = np.hanning(2 * n + 3); v = np.convolve(np.pad(v, n + 1, mode="edge"), k / k.sum(), "valid"); return np.interp(z, t, v)
def smax(a, b, k): return -smin(-a, -b, k)

def solid(f, lo, hi, h, mat, parent=None, smooth=True):
    """De función a malla."""
    ax = [np.arange(l, u + h, h, dtype=np.float32) for l, u in zip(lo, hi)]
    d = f(np.meshgrid(*ax, indexing="ij")).astype(np.float32); w = 4 * h
    g = openvdb.FloatGrid(w); g.copyFromArray(np.clip(d, -w, w)); P, T, Q = g.convertToPolygons(0.0, 0.0)
    P = P * h + A(*lo); me = bpy.data.meshes.new("m"); me.from_pydata(P.tolist(), [], [*T.tolist(), *Q.tolist()]); me.update()
    me.polygons.foreach_set("use_smooth", np.full(len(me.polygons), smooth)); me.materials.append(mat)
    o = bpy.data.objects.new("m", me); bpy.context.collection.objects.link(o)
    s = o.modifiers.new("s", "CORRECTIVE_SMOOTH"); s.iterations = 3; s.use_only_smooth = True   # quita los escalones de la rejilla
    bpy.context.view_layer.objects.active = o
    if parent: o.parent = parent
    return o
def surface(P, UV, mat, parent=None):
    """Una hoja: rejilla de puntos (n, k, 3) con su UV."""
    n, k = P.shape[:2]; i = np.arange(n * k).reshape(n, k); f = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new("h"); me.from_pydata(P.reshape(-1, 3).tolist(), [], f.tolist()); uv = me.uv_layers.new()
    uv.data.foreach_set("uv", UV.reshape(-1, 2)[f.reshape(-1)].reshape(-1)); me.polygons.foreach_set("use_smooth", np.ones(len(f), bool)); me.materials.append(mat); me.update()
    o = bpy.data.objects.new("h", me); bpy.context.collection.objects.link(o); o.parent = parent; return o
def empty(at=(0, 0, 0), rot=(0, 0, 0), parent=None):
    o = bpy.data.objects.new("e", None); bpy.context.collection.objects.link(o); o.location = at; o.rotation_euler = [math.radians(r) for r in rot]; o.parent = parent; return o

# ---------- Materiales ----------
def mat(color, rough=.4, metal=0.0, emit=0.0, bump=None, wear=None):
    """bump: (tipo, escala, fuerza). wear: el color de los cantos y las manchas."""
    m = bpy.data.materials.new("m"); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]; N, L = nt.nodes.new, nt.links.new
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if emit: b.inputs["Emission Color"].default_value = (*color, 1); b.inputs["Emission Strength"].default_value = emit
    co = N("ShaderNodeTexCoord").outputs["Object"]; h = None
    if bump:
        kind, scale, force = bump
        if kind == "escamas":
            v = N("ShaderNodeTexVoronoi"); v.feature = "SMOOTH_F1"; v.inputs["Smoothness"].default_value = .25; v.inputs["Scale"].default_value = scale
            mp = N("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (.75, 1, 1.15); L(co, mp.inputs[0]); L(mp.outputs[0], v.inputs["Vector"])
            inv = N("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1; L(v.outputs["Distance"], inv.inputs[1]); h = inv.outputs[0]
        else:
            v = N("ShaderNodeTexNoise"); v.inputs["Scale"].default_value = scale; v.inputs["Detail"].default_value = 6
            if kind == "veta": mp = N("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (6, 6, .5); L(co, mp.inputs[0]); L(mp.outputs[0], v.inputs["Vector"])
            else: L(co, v.inputs["Vector"])
            h = v.outputs[0]
        bp = N("ShaderNodeBump"); bp.inputs["Strength"].default_value = force; bp.inputs["Distance"].default_value = .03; L(h, bp.inputs["Height"]); L(bp.outputs[0], b.inputs["Normal"])
    if wear:
        ge = N("ShaderNodeNewGeometry"); r = N("ShaderNodeValToRGB"); r.color_ramp.elements[0].position = .505; r.color_ramp.elements[1].position = .575; L(ge.outputs["Pointiness"], r.inputs[0])
        ns = N("ShaderNodeTexNoise"); ns.inputs["Scale"].default_value = 5; ns.inputs["Detail"].default_value = 5; L(co, ns.inputs["Vector"])
        k = N("ShaderNodeMath"); k.operation = "MULTIPLY"; L(r.outputs[0], k.inputs[0]); L(ns.outputs[0], k.inputs[1])
        mx = N("ShaderNodeMix"); mx.data_type = "RGBA"; mx.inputs[6].default_value = (*color, 1); mx.inputs[7].default_value = (*wear, 1); L(k.outputs[0], mx.inputs[0]); L(mx.outputs[2], b.inputs["Base Color"])
    return m
def M(k):
    return {
        "laton": lambda: mat((.62, .37, .12), .27, 1, bump=("ruido", 18, .12), wear=(.95, .68, .3)),
        "acero": lambda: mat((.23, .24, .26), .32, 1, bump=("ruido", 14, .16), wear=(.62, .6, .56)),
        "hoja": lambda: mat((.5, .51, .53), .2, 1, bump=("ruido", 30, .05)),
        "cuero": lambda: mat((.075, .032, .014), .5, bump=("ruido", 22, .35), wear=(.36, .19, .09)),
        "madera": lambda: mat((.09, .045, .02), .55, bump=("veta", 6, .5), wear=(.36, .22, .1)),
        "tela": lambda: mat((.045, .04, .036), .85, bump=("ruido", 60, .25), wear=(.13, .1, .07)),
        "piel": lambda: mat((.05, .026, .016), .55),
        "negro": lambda: mat((.004, .004, .004), .9),
        "escamas": lambda: mat((.06, .026, .015), .34, .3, bump=("escamas", 15, .9), wear=(.75, .42, .14)),
        "hueso": lambda: mat((.24, .17, .1), .4, bump=("veta", 5, .5), wear=(.75, .62, .42)),
        "papel": lambda: mat((.4, .3, .18), .8, bump=("ruido", 40, .1)),
        "pluma": lambda: mat((.13, .012, .01), .7, bump=("veta", 14, .8), wear=(.45, .08, .05)),
        "gema": lambda: mat((.35, .02, .02), .08),
        "brasa": lambda: mat((1, .3, .03), .3, emit=5),
    }[k]()

# ---------- Las cuatro muestras: devuelven (centro que se balancea, función por fotograma) ----------
def retrato(root):
    tela, laton = M("tela"), M("laton")
    zs, rs = [-1.3, -1.0, -.72, -.5, -.36, -.2, .1], [.98, .95, .86, .62, .4, .3, .26]
    outer = lambda p: smin(ell(p, (0, .04, .16), (.4, .44, .52)), cone(p, (0, .2, .45), (0, .5, .5), .24, .04), .16)
    hole = lambda p: ell(p, (0, -.5, .1), (.27, .5, .39))
    def cape(p):
        x, y, z = p; a = np.arctan2(y, x); r = profile(z, zs, rs, .16)
        fold = .035 * np.sin(a * 11 + 2.2 * z + 1.3 * np.sin(a * 3)) * np.clip((-.35 - z) * 2.2, 0, 1)
        return np.maximum((ln(x, y * 1.55) - r - fold) * .6, np.maximum(-1.22 - z, z - .05))
    def cloak(p):
        d = smin(smax(outer(p), -(outer(p) + .045), .02), cape(p), .1)          # capucha hueca y capa
        d = smax(d, -hole(p), .03); x, y, z = p
        return smax(d, -(ell(p, (0, 0, .12), (.33, .36, .44))), .02)
    solid(cloak, (-1.05, -.75, -1.3), (1.05, .75, .85), .0125, tela, root)
    solid(lambda p: ln(outer(p), hole(p)) - .026, (-.5, -.7, -.45), (.5, .3, .7), .009, laton, root)
    # La cara, en sombra
    def face(p):
        d = ell(p, (0, -.02, .1), (.2, .23, .28)); d = smin(d, cone(p, (0, -.2, .16), (0, -.285, .05), .022, .036), .05)
        d = smin(d, ell(p, (0, -.17, -.12), (.09, .08, .07)), .07); q = [np.abs(p[0]), p[1], p[2]]
        d = smin(d, cone(q, (.03, -.225, .19), (.13, -.18, .2), .022, .02), .04); d = smax(d, -ell(q, (.08, -.25, .135), (.05, .05, .035)), .03)
        return smin(d, cone(p, (0, .05, -.1), (0, .05, -.4), .13, .16), .08)
    solid(face, (-.35, -.4, -.5), (.35, .35, .5), .0085, M("piel"), root)
    ojo = M("brasa"); solid(lambda p: ell([np.abs(p[0]), p[1], p[2]], (.08, -.196, .135), (.026, .014, .013)), (-.13, -.23, .1), (.13, -.16, .17), .004, ojo, root)
    # El broche
    solid(lambda p: np.minimum(smax(ln(p[0], p[2] + .5) - .1, np.abs(p[1] + .44) - .03, .02), ln(ln(p[0], p[2] + .5) - .1, p[1] + .45) - .018), (-.16, -.54, -.66), (.16, -.36, -.34), .006, laton, root)
    solid(lambda p: ell(p, (0, -.475, -.5), (.05, .035, .05)), (-.08, -.54, -.58), (.08, -.42, -.42), .005, M("gema"), root)
    solid(lambda p: tube([np.abs(p[0]), p[1], p[2]], [(.1, -.44, -.5, .02), (.24, -.42, -.52, .018), (.42, -.36, -.5, .016), (.52, -.24, -.46, .014)]), (-.6, -.5, -.6), (.6, -.15, -.4), .007, laton, root)
    e = ojo.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"]
    def at(t): root.rotation_euler = (0, 0, math.radians(-14 + 9 * math.sin(t))); e.default_value = 1.5 + .7 * math.sin(2 * t)
    return at

def clase(root):
    acero, laton = M("acero"), M("laton"); helm = empty(parent=root, at=(0, -.1, 0)); helm.scale = (.9,) * 3
    zs = [-.86, -.74, -.52, -.2, .15, .38, .55, .67, .74, .8]; rs = [.6, .53, .43, .455, .48, .45, .36, .235, .12, .0]
    def shape(p):
        x, y, z = p; r = profile(z, zs, rs, .05); keel = .085 * np.exp(-(x / .16) ** 2) * (y < 0) * np.clip(-y * 4, 0, 1) * np.clip((.55 - z) * 3, 0, 1)
        return (ln(x, y * .9) - r - keel) * .72
    def shell(p):
        x, y, z = p; d = shape(p); s = smax(d, -(d + .035), .008); ax = np.abs(x)
        s = smax(s, -box([ax, y, z], (.215, -.5, .1), (.17, .35, .033), .02), .012)                      # la rendija
        for i in range(3):
            for j in range(4): s = np.maximum(s, -(ln(ax - .12 - .085 * i, z + .16 + .085 * j + .03 * (i % 2)) - .02 + 10 * (y > 0)))   # respiraderos
        return np.maximum(s, -.84 - z)
    solid(shell, (-.68, -.75, -.9), (.68, .75, .86), .0095, acero, helm)
    def trim(p):
        x, y, z = p; d = shape(p); a = np.abs(x) - .04; b = np.maximum(np.abs(z - .1) - .075, y + .06); c = -.74 - z + 0; c = np.maximum(z + .76, -.86 - z)
        band = np.minimum(np.minimum(a, b), c); eye = box([np.abs(x), y, z], (.215, -.5, .1), (.18, .35, .042), .02)
        return smax(smax(smax(d - .024, -(d + .012), .008), band, .012), -eye, .01)
    solid(trim, (-.7, -.78, -.9), (.7, .78, .86), .0085, laton, helm)
    def rivets(p):
        d = None
        for i in range(-5, 6):
            a = -math.pi / 2 + i * .27; e = ell(p, (math.cos(a) * .6, math.sin(a) * .655, -.8), (.03, .03, .03)); d = e if d is None else np.minimum(d, e)
        for z in (.36, .26, -.12, -.3, -.48, -.64): d = np.minimum(d, ell(p, (0, -(np.interp(z, zs, rs) + .085) / .9 - .025, z), (.022, .022, .022)))
        return d
    solid(rivets, (-.68, -.8, -.9), (.68, .1, .45), .0075, laton, helm)
    solid(lambda p: shape(p) + .06, (-.6, -.7, -.84), (.6, .7, .7), .03, M("negro"), helm)
    # El penacho
    def plume(p):
        d = tube(p, [(0, -.16, .84, .05), (0, .02, 1.06, .1), (0, .38, 1.08, .135), (0, .7, .78, .13), (0, .84, .38, .09), (0, .86, .06, .02)]); x, y, z = p; a = np.arctan2(z - .4, y - .2)
        return (np.maximum(d, np.abs(x) - .085) + .008 * np.sin(a * 70 + 14 * ln(y - .2, z - .4))) * .7
    pl = empty(parent=helm); solid(plume, (-.2, -.35, -.05), (.2, 1.05, 1.3), .0095, M("pluma"), pl)
    solid(lambda p: tube(p, [(0, -.14, .7, .05), (0, 0, .8, .055), (0, .16, .77, .05)]), (-.09, -.25, .6), (.09, .28, .9), .008, laton, helm)
    # La espada y el bastón, cruzados detrás
    sw = empty(at=(.12, .62, -.1), rot=(0, 47, 0), parent=root)
    def blade(p):
        x, y, z = p; w = np.interp(z, [-.75, 1.0, 1.5], [.085, .07, .001]); t = .026; f = .012 * (np.abs(x) < .02) * (z < .8)
        return np.maximum((np.abs(x) * t + np.abs(y) * w - t * w) / np.sqrt(t * t + w * w) + f, -.76 - z)
    solid(blade, (-.12, -.05, -.8), (.12, .05, 1.52), .006, M("hoja"), sw)
    solid(lambda p: np.minimum(tube([np.abs(p[0]), p[1], p[2]], [(0, 0, -.78, .045), (.14, 0, -.78, .034), (.29, 0, -.72, .042)]), np.minimum(ell(p, (0, 0, -1.24), (.075, .05, .075)), ell(p, (0, -.04, -.78), (.04, .03, .04)))), (-.36, -.1, -1.34), (.36, .1, -.64), .007, laton, sw)
    solid(lambda p: cone(p, (0, 0, -.8), (0, 0, -1.18), .036, .03) + .005 * np.sin(p[2] * 110 + np.arctan2(p[1], p[0])), (-.06, -.06, -1.22), (.06, .06, -.76), .005, M("cuero"), sw)
    st = empty(at=(-.12, .74, -.1), rot=(0, -47, 0), parent=root)
    def staff(p):
        d = tube(p, [(0, 0, -1.35, .035), (.015, 0, -.6, .045), (-.015, 0, .2, .042), (.01, 0, .9, .05), (0, 0, 1.06, .065)], 5)
        for k in range(4):
            a = k * math.pi / 2 + .6; c, s = math.cos(a), math.sin(a); d = smin(d, tube(p, [(0, 0, 1.0, .05), (.15 * c, .15 * s, 1.15, .04), (.17 * c, .17 * s, 1.33, .03), (.06 * c, .06 * s, 1.5, .008)], 5), .03)
        return d
    solid(staff, (-.27, -.27, -1.4), (.27, .27, 1.54), .009, M("madera"), st)
    orbe = mat((1, .42, .08), .1, emit=6); solid(lambda p: ell(p, (0, 0, 1.28), (.105, .105, .125)), (-.14, -.14, 1.12), (.14, .14, 1.44), .008, orbe, st)
    l = lamp((0, -.12, 1.28), 9, (1, .5, .15), .1, parent=st); e = orbe.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"]
    def at(t):
        helm.rotation_euler = (0, 0, math.radians(20 + 11 * math.sin(t))); helm.location.z = .02 * math.sin(t + 1)
        pl.rotation_euler = (math.radians(1.6 * math.sin(t - 1)), 0, 0); sw.rotation_euler.y = math.radians(47 + 1.6 * math.sin(t + .6)); st.rotation_euler.y = math.radians(-47 - 1.6 * math.sin(t + .2))
        k = 1 + .35 * math.sin(2 * t); e.default_value = 1.3 * k; l.data.energy = 9 * k
    return at

def especie(root):
    esc, hueso, negro = M("escamas"), M("hueso"), M("negro"); body = empty(parent=root)
    mir = lambda p: [p[0], np.abs(p[1]), p[2]]
    neck = [(-.12, 0, -.08, .29), (-.5, 0, -.26, .31), (-.72, 0, -.72, .35), (-.62, 0, -1.25, .42), (-.35, 0, -1.75, .5)]
    def head(p):
        q = mir(p); x, y, z = q
        d = ell(q, (0, 0, .02), (.44, .3, .3)); d = smin(d, cone([x, y, z * 1.1], (.25, 0, .0), (1.0, 0, -.1), .245, .15), .1)
        d = smin(d, ell(q, (1.0, .075, -.05), (.14, .1, .095)), .07); d = smin(d, ell(q, (-.03, .24, -.1), (.26, .13, .2)), .09)
        d = smin(d, tube(p, neck), .16)
        d = smin(d, tube(q, [(.55, .13, .12, .02), (.4, .2, .185, .055), (.12, .27, .25, .075), (-.15, .24, .26, .05)]), .035)      # la ceja
        d = smin(d, tube(q, [(.98, .05, .06, .025), (.7, .06, .12, .035), (.45, .05, .2, .03)]), .04)                                  # el puente
        d = smin(d, tube(q, [(1.08, .07, -.16, .03), (.8, .16, -.17, .032), (.45, .23, -.16, .035), (.15, .29, -.2, .03)]), .03)       # el labio
        d = smax(d, -ell(q, (.35, .27, .085), (.1, .09, .065)), .03); d = smax(d, -ell(q, (1.1, .1, -.03), (.055, .035, .035)), .02)
        return smax(d, -np.maximum(z + .185 + .05 * np.clip(x - .85, 0, 1), .12 - x), .02)
    solid(head, (-1.3, -.62, -1.6), (1.2, .62, .5), .0135, esc, body)
    jaw = empty(at=(.02, 0, -.2), parent=body)
    def low(p):
        q = mir([p[0] + .02, p[1], p[2] - .2]); x, y, z = q
        d = tube(q, [(-.05, .2, -.25, .1), (.3, .17, -.33, .085), (.65, .12, -.35, .07), (.98, .03, -.325, .07)]); d = smin(d, ell(q, (.45, 0, -.37), (.55, .17, .06)), .06)
        d = smin(d, cone(q, (.88, 0, -.38), (.8, 0, -.52), .04, .004), .04)
        for a in (.15, .4): d = smin(d, cone(q, (a, .2, -.36), (a - .16, .27, -.47), .035, .003), .03)
        return d
    # low() recibe coordenadas ya relativas a la bisagra
    solid(lambda p: low([p[0], p[1], p[2]]), (-.25, -.42, -.42), (1.15, .42, .15), .0115, esc, jaw)
    solid(lambda p: ell(p, (.42, 0, -.13), (.5, .13, .05)), (-.15, -.2, -.2), (1.0, .2, -.05), .015, M("gema"), jaw)
    solid(lambda p: ell(p, (.3, 0, -.2), (.5, .15, .09)), (-.25, -.2, -.32), (.85, .2, -.08), .02, negro, body)
    def horns(p):
        q = mir(p); d = tube(q, [(-.12, .19, .2, .105), (-.42, .29, .4, .092), (-.85, .37, .47, .066), (-1.22, .36, .62, .035), (-1.42, .3, .86, .004)], 9)
        s = ln(q[0] + .1, q[2] - .15); d = d + .006 * np.sin(s * 62) * np.clip(1.2 - s, 0, 1)
        for a, b, r in [((-.12, .31, -.1), (-.58, .5, -.1), .06), ((-.08, .31, -.24), (-.44, .46, -.4), .05), ((.93, 0, .02), (.88, 0, .2), .045), ((.74, 0, .09), (.69, 0, .2), .032)]: d = np.minimum(d, cone(q, a, b, r, .003))
        c = curve(neck, 4)
        for i in range(1, 13):
            x, _, z, r = c[i]; dx, dz = c[i + 1][0] - c[i - 1][0], c[i + 1][2] - c[i - 1][2]; k = math.hypot(dx, dz); nx, nz = dz / k, -dx / k
            d = np.minimum(d, cone([p[0], p[1] * 1.6, p[2]], (x + nx * r * .9, 0, z + nz * r * .9), (x + nx * (r + .2) - dx * -.25, 0, z + nz * (r + .2) + .02), .06, .003))
        return d
    solid(horns, (-1.5, -.55, -1.7), (1.05, .55, .95), .0115, hueso, body)
    def teeth(p, xs, up):
        q = mir(p); d = None
        for x, k in xs:
            y = np.interp(x, [.35, .8, 1.02], [.2, .13, .06]) - (.03 if up else 0); a, b = ((x, y, -.02), (x - .01, y, .02 + .1 * k)) if up else ((x, y, -.17), (x - .02, y - .01, -.2 - .12 * k)); e = cone(q, a, b, .026, .002); d = e if d is None else np.minimum(d, e)
        return d
    solid(lambda p: teeth(p, [(.4, .5), (.5, .7), (.6, .6), (.7, .8), (.8, .7), (.9, 1.2), (1.0, .8)], False), (.3, -.28, -.4), (1.1, .28, -.1), .0065, hueso, body)
    solid(lambda p: teeth([p[0] + .02, p[1], p[2] + .1], [(.45, .6), (.55, .6), (.65, .8), (.75, .6), (.86, 1.2), (.95, .7)], True), (.3, -.28, -.2), (1.05, .28, .12), .0065, hueso, jaw)
    ojo = mat((1, .3, .02), .15, emit=3); solid(lambda p: ell(mir(p), (.34, .215, .085), (.075, .06, .06)), (.24, -.3, 0), (.44, .3, .17), .0075, ojo, body)
    solid(lambda p: ell(mir(p), (.345, .268, .085), (.011, .012, .05)), (.32, -.29, .02), (.37, .29, .15), .004, negro, body)
    e = ojo.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"]
    def at(t):
        body.rotation_euler = (math.radians(2 * math.sin(t + 1)), math.radians(2 + 2.5 * math.sin(t)), math.radians(-38 + 9 * math.sin(t))); jaw.rotation_euler = (0, math.radians(9 + 4 * math.sin(t - .8)), 0); e.default_value = 1.1 + .4 * math.sin(2 * t)
    return at

def trasfondo(root):
    laton, cuero, papel = M("laton"), M("cuero"), M("papel")
    book = empty(at=(0, -.25, -.34), rot=(36, 0, 0), parent=root); book.scale = (.9,) * 3; H = lambda u: .2 * (1 - np.exp(-u * 9)) * (1 - .4 * u) + .02
    solid(lambda p: np.maximum(np.maximum(np.maximum(np.abs(p[1]) - .7, np.abs(p[0]) - 1.0), (p[2] - H(np.abs(p[0]))) * .55), .012 - p[2]) + .004 * np.sin(p[2] * 260) * (np.abs(p[1]) > .68), (-1.05, -.74, -.02), (1.05, .74, .24), .009, papel, book)
    solid(lambda p: box([np.abs(p[0]), p[1], p[2]], (.52, 0, -.012), (.54, .76, .026), .014), (-1.1, -.8, -.06), (1.1, .8, .04), .009, cuero, book)
    solid(lambda p: np.maximum(ell([np.abs(p[0]), np.abs(p[1]), p[2]], (1.03, .73, -.01), (.1, .1, .05)), -.03 - 0 * p[0]), (-1.25, -.95, -.07), (1.25, .95, .05), .009, laton, book)
    # Las hojas: renglones de letra inventada, pintados aquí
    def sheet(seed, art):
        r = np.random.default_rng(seed); W, Hh = 512, 740; a = np.ones((Hh, W, 4), np.float32); a[..., :3] = A(.44, .33, .2) * (1 - .1 * r.random((Hh, W, 1))); ink = A(.09, .045, .02)
        for y in range(70, Hh - 70, 24):
            if art and y < 330: continue
            x = 56
            while x < W - 80:
                w = int(r.integers(14, 62)); w = min(w, W - 56 - x)
                for q in range(x, x + w, 7): h = int(r.integers(5, 12)); a[y:y + h, q:q + 4, :3] = ink
                x += w + 12
        if art:
            yy, xx = np.mgrid[:Hh, :W]; d = np.hypot(yy - 195, xx - W / 2); t = np.arctan2(yy - 195, xx - W / 2)
            k = (np.abs(d - 112) < 3) | (np.abs(d - 100) < 1.5) | ((d < 96) & (d > 18) & (np.abs(np.sin(t * 4)) < .13 * (1 - d / 110) + .015)) | (np.abs(d - 18) < 3); a[k, :3] = ink
        i = bpy.data.images.new("h", W, Hh); i.pixels.foreach_set(a[::-1].reshape(-1)); m = mat((1, 1, 1), .8); nt = m.node_tree; n = nt.nodes.new("ShaderNodeTexImage"); n.image = i; nt.links.new(n.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"]); return m
    n = 40; u, v = np.meshgrid(np.linspace(.015, .985, n), np.linspace(-.68, .68, 6), indexing="ij")
    surface(np.stack([u, v, H(u) + .006], -1), np.stack([u, v / 1.36 + .5], -1), sheet(3, False), book); surface(np.stack([-u, v, H(u) + .006], -1), np.stack([1 - u, v / 1.36 + .5], -1), sheet(4, True), book)
    hojas = [surface(np.stack([u, v, u * 0], -1), np.stack([u, v / 1.36 + .5], -1), sheet(5 + i, False), book) for i in range(3)]
    def turn(o, th, bend):
        s = np.linspace(0, .97, n); a = th + bend * s; ds = np.diff(s, prepend=0); x, z = np.cumsum(np.cos(a) * ds), np.cumsum(np.sin(a) * ds) + .05
        o.data.vertices.foreach_set("co", np.stack([np.repeat(x[:, None], 6, 1), v, np.repeat(z[:, None], 6, 1)], -1).reshape(-1)); o.data.update()
    # La corona
    crown = empty(at=(1.16, .55, .52), rot=(20, 0, 0), parent=root)
    def ring(p):
        x, y, z = p; a = np.arctan2(y, x); r = ln(x, y); R = .36 + .13 * (z + .16); w = np.abs(((a / (2 * math.pi) * 7) % 1) - .5) * 2; top = -.04 + .36 * w ** 1.5
        d = smax(smax(np.abs(r - R) - .022, (z - top) * .6, .012), -.16 - z, .01)
        for zz in (-.15, -.05): d = np.minimum(d, ln(r - (.36 + .13 * (zz + .16)), z - zz) - .026)
        for k in range(7): t = k / 7 * 2 * math.pi; d = np.minimum(d, ell(p, (.422 * math.cos(t), .422 * math.sin(t), .345), (.042, .042, .042)))
        return d
    solid(ring, (-.52, -.52, -.22), (.52, .52, .42), .0085, laton, crown)
    def gems(p):
        d = None
        for k in range(7): t = (k + .5) / 7 * 2 * math.pi; e = ell(p, (.378 * math.cos(t), .378 * math.sin(t), -.1), (.036, .036, .036)); d = e if d is None else np.minimum(d, e)
        return d
    solid(gems, (-.45, -.45, -.16), (.45, .45, -.04), .007, M("gema"), crown)
    # La bota
    boot = empty(at=(-1.2, .55, .1), parent=root)
    def leather(p):
        x, y, z = p; d = tube(p, [(0, 0, .86, .235), (0, 0, .5, .205), (.01, 0, .2, .165), (.02, 0, .02, .17)]); d = smin(d, tube(p, [(0, 0, -.05, .16), (.25, 0, -.06, .135), (.45, 0, -.11, .135), (.56, 0, -.13, .115)]), .09)
        d = d + .012 * np.sin(z * 34 + 3 * x + 2 * np.sin(y * 9)) * np.exp(-((z - .16) / .13) ** 2)
        d = smax(d, z - .82, .02); d = smax(d, -cone(p, (0, 0, .45), (0, 0, 1.0), .15, .205), .02); return smax(d, -.2 - z, .02)
    solid(leather, (-.3, -.3, -.24), (.76, .3, .9), .0095, cuero, boot)
    def cuff(p): x, y, z = p; r = ln(x, y); return smax(np.abs(r - .245 - .1 * (z - .62)) - .02, np.maximum(z - .84, .56 + .05 * np.sin(np.arctan2(y, x) * 2) - z), .025)
    solid(cuff, (-.32, -.32, .45), (.32, .32, .9), .009, mat((.13, .065, .028), .55, bump=("ruido", 22, .35), wear=(.45, .28, .14)), boot)
    foot = lambda p, k: np.minimum(ell([p[0], p[1], p[2] * 0], (.4, 0, 0), (.33 + k, .165 + k, 1)), ell([p[0], p[1], p[2] * 0], (-.01, 0, 0), (.17 + k, .14 + k, 1)))
    solid(lambda p: np.minimum(smax(smin(foot(p, .02), ell([p[0], p[1], 0 * p[2]], (.2, 0, 0), (.3, .12, 1)), .06), np.abs(p[2] + .215) - .03, .012), smax(ell([p[0], p[1], 0 * p[2]], (-.02, 0, 0), (.17, .15, 1)), np.abs(p[2] + .27) - .055, .012)), (-.25, -.25, -.35), (.8, .25, -.16), .009, M("negro"), boot)
    solid(lambda p: np.minimum(np.abs(ln(p[0], p[1]) - .2) * 0 + np.maximum(np.abs(ln(p[0] - .01, p[1]) - .19) - .016, np.abs(p[2] - .3 - .1 * p[0]) - .035), np.maximum(np.abs(np.maximum(np.abs(p[0] - .02), np.abs(p[2] - .3)) - .055) - .014, np.abs(p[1] + .215) - .016)), (-.26, -.26, .2), (.27, .26, .4), .0065, laton, boot)
    def at(t):
        root.rotation_euler = (0, 0, math.radians(3 * math.sin(t)))
        for i, o in enumerate(hojas): turn(o, math.radians(118 - 26 * i + (5 + 3 * i) * math.sin(t - .5 * i)), -(.55 + .18 * math.sin(t + 1 - .4 * i)) + .35 * i)
        crown.location.z = .52 + .035 * math.sin(t); crown.rotation_euler = (math.radians(22 + 3 * math.sin(t + 1)), math.radians(8), math.radians(20 * math.sin(t)))
        boot.location.z = .1 + .03 * math.sin(t + 2); boot.rotation_euler = (math.radians(4), math.radians(-5 + 2 * math.sin(t)), math.radians(-28 + 9 * math.sin(t + .8)))
    return at

# ---------- La luz, la cámara y a pintar ----------
def lamp(at, energy, color, size, to=None, parent=None):
    l = bpy.data.lights.new("l", "AREA" if to else "POINT"); l.color = color; l.energy = energy
    if to: l.size = size
    else: l.shadow_soft_size = size
    o = bpy.data.objects.new("l", l); bpy.context.collection.objects.link(o); o.location = at; o.parent = parent; o.visible_camera = False
    if to: aim(o, to)
    return o
def aim(o, to): o.rotation_euler = (Vector(to) - o.location).to_track_quat("-Z", "Y").to_euler()

# nombre: (función, ancho, alto, cámara, a dónde mira, objetivo)
VIEWS = {
    "retrato": (retrato, 360, 300, (0, -6, .25), (0, 0, -.17), 88),
    "clase": (clase, 560, 376, (0, -8, .5), (0, 0, .12), 74),
    "especie": (especie, 560, 376, (0, -8, .3), (-.12, 0, -.13), 88),
    "trasfondo": (trasfondo, 560, 376, (0, -8, 1.7), (0, 0, .2), 76),
}
def paint(name):
    fn, w, h, eye, to, lens = VIEWS[name]; bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    sc.render.engine = "CYCLES"; c = sc.cycles; c.samples = 96; c.use_denoising = True; c.max_bounces = 6; c.use_adaptive_sampling = True; c.adaptive_threshold = .02; c.sample_clamp_indirect = 4
    try:
        pr = bpy.context.preferences.addons["cycles"].preferences; pr.compute_device_type = "OPTIX"; pr.refresh_devices()
        for d in pr.devices: d.use = d.type == "OPTIX"
        c.device = "GPU"
    except Exception as e: print("sin tarjeta gráfica:", e)
    sc.render.use_persistent_data = True; sc.render.film_transparent = True; sc.render.resolution_x, sc.render.resolution_y = w, h; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
    sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"
    # Un cielo en degradado: el metal necesita algo que reflejar
    wo = bpy.data.worlds.new("w"); sc.world = wo; wo.use_nodes = True; nt = wo.node_tree; co, sp, rp = (nt.nodes.new("ShaderNode" + k) for k in ("TexCoord", "SeparateXYZ", "ValToRGB"))
    nt.links.new(co.outputs["Generated"], sp.inputs[0]); nt.links.new(sp.outputs[2], rp.inputs[0]); nt.links.new(rp.outputs[0], nt.nodes["Background"].inputs[0]); nt.nodes["Background"].inputs[1].default_value = .55
    r = rp.color_ramp; r.elements[0].color = (.015, .012, .01, 1); r.elements[1].color = (.5, .4, .28, 1); e = r.elements.new(.35); e.color = (.06, .05, .045, 1)
    root = empty(); at = fn(root)
    lamp((-3.2, -4.5, 3.6), 230, (1, .84, .62), 2.2, to); lamp((3.6, 2.6, 2.4), 420, (1, .66, .32), 1.6, to); lamp((-3.8, 2.4, 1.4), 170, (.55, .7, 1), 1.8, to); sweep = lamp((0, -5, 2.4), 95, (1, .88, .7), .9, to)
    cd = bpy.data.cameras.new("c"); cd.lens = lens; cam = bpy.data.objects.new("c", cd); bpy.context.collection.objects.link(cam); cam.location = eye; aim(cam, to); sc.camera = cam
    for f in range(FRAMES):
        t = f / FRAMES * 2 * math.pi; at(t); sweep.location = (3.4 * math.sin(t), -4.6, 2.2 + .8 * math.cos(t)); aim(sweep, to)
        sc.render.filepath = os.path.join(OUT, name, f"{f:03d}.png"); bpy.ops.render.render(write_still=True)
    print("hecho", name, flush=True)

for n in ONLY or VIEWS: paint(n)
