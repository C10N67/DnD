"""El motor de las escenas de la forja: terreno, agua, vegetación, muros, luz y cámara.

Una casilla del mapa es una unidad de Blender (1,5 m). Las escenas se describen
en coordenadas del mapa: x a la derecha, y hacia abajo; Blender lleva la y al
revés, y de eso se encarga este módulo. La cámara mira desde muy arriba, en
perspectiva: a ras de suelo todo cae en su casilla y lo alto se abre hacia
fuera, como en una foto aérea."""
import json, math, os, sys, time
import numpy as np
import bpy
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import objetos as O
O.bpy, O.Matrix, O.Vector = bpy, Matrix, Vector

M = 1 / 1.5          # metros a casillas
RES = 22             # puntos de terreno por casilla
S = type("S", (), {})()   # la escena en curso

def start(W, H, seed=1, pad=5, px=72, cam=1.55):
    bpy.ops.wm.read_factory_settings(use_empty=True); O.mats.clear()
    S.__dict__.clear(); S.W, S.H, S.pad, S.px, S.cam, S.seed = W, H, pad, px, cam, seed
    S.rng = np.random.default_rng(seed); S.cls = {}; S.cache = {}; S.walls, S.doors, S.windows, S.lights, S.fx = [], [], [], [], []
    S.nx, S.ny = int((W + 2 * pad) * RES) + 1, int((H + 2 * pad) * RES) + 1
    S.x, S.y = np.meshgrid(np.linspace(-pad, W + pad, S.nx), np.linspace(-pad, H + pad, S.ny)); S.z = np.zeros_like(S.x)

# ---------- Campos ----------
def noise(f=1.0, octaves=5, seed=0, gain=.5, ridged=False, x=None, y=None):
    """Ruido fractal de gradiente, de -1 a 1 (de 0 a 1 si es de crestas)."""
    x = S.x if x is None else x; y = S.y if y is None else y; R = np.random.default_rng(S.seed * 1009 + seed); p = R.permutation(512); p = np.concatenate([p, p]); an = R.uniform(0, 2 * np.pi, 512); gx, gy = np.cos(an), np.sin(an); out = np.zeros_like(x); amp = tot = 0.0; amp = 1.0
    for o in range(octaves):
        X, Y = x * f + 37.1 * o + 100, y * f - 17.3 * o + 100; xi, yi = np.floor(X).astype(int), np.floor(Y).astype(int); u, v = X - xi, Y - yi
        def g(i, j): h = p[(p[(xi + i) & 511] + yi + j) & 511]; return gx[h] * (u - i) + gy[h] * (v - j)
        fu, fv = u * u * u * (u * (u * 6 - 15) + 10), v * v * v * (v * (v * 6 - 15) + 10)
        n = ((g(0, 0) * (1 - fu) + g(1, 0) * fu) * (1 - fv) + (g(0, 1) * (1 - fu) + g(1, 1) * fu) * fv) * 1.5
        out += amp * ((1 - np.abs(n)) ** 2 if ridged else n); tot += amp; amp *= gain; f *= 2.03
    return out / tot
def cells(f=1.0, seed=0, x=None, y=None, jitter=.9):
    """Distancias a la primera y la segunda semilla de un mosaico irregular (y qué tesela es)."""
    x = (S.x if x is None else x) * f; y = (S.y if y is None else y) * f; R = np.random.default_rng(S.seed * 77 + seed); T = R.random((256, 256, 2)) * jitter + (1 - jitter) / 2; xi, yi = np.floor(x).astype(int), np.floor(y).astype(int); d1 = np.full(x.shape, 9.0); d2 = d1.copy(); idx = np.zeros(x.shape, int)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            t = T[(xi + i) & 255, (yi + j) & 255]; d = np.hypot(xi + i + t[..., 0] - x, yi + j + t[..., 1] - y); k = d < d1; d2 = np.where(k, d1, np.minimum(d2, d)); idx = np.where(k, ((xi + i) & 255) * 256 + ((yi + j) & 255), idx); d1 = np.where(k, d, d1)
    return d1 / f, d2 / f, idx
def step(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def curve(pts, n=10):
    """Curva suave que pasa por los puntos."""
    p = [pts[0], *pts, pts[-1]]; out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = (np.array(q, float) for q in p[i - 1:i + 3])
        for k in range(n): t = k / n; out.append(tuple(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    return out + [tuple(pts[-1])]
def dline(pts, x=None, y=None):
    """Distancia a una línea quebrada."""
    x = S.x if x is None else x; y = S.y if y is None else y; d = np.full(np.shape(x), 1e9)
    for (ax, ay), (bx, by) in zip(pts, pts[1:]): vx, vy = bx - ax, by - ay; t = np.clip(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy + 1e-9), 0, 1); d = np.minimum(d, np.hypot(x - ax - t * vx, y - ay - t * vy))
    return d
def dpoly(pts, x=None, y=None):
    """Distancia con signo a un polígono: negativa dentro."""
    x = S.x if x is None else x; y = S.y if y is None else y; inside = np.zeros(np.shape(x), bool); P = list(pts)
    for (ax, ay), (bx, by) in zip(P, P[1:] + P[:1]): inside ^= ((ay > y) != (by > y)) & (x < (bx - ax) * (y - ay) / (by - ay + 1e-12) + ax)
    return dline(P + P[:1], x, y) * np.where(inside, -1, 1)
def blob(x, y, rx, ry=None): return np.hypot((S.x - x) / rx, (S.y - y) / (ry or rx))
def at(field, x, y):
    u = np.clip((np.asarray(x) + S.pad) * RES, 0, S.nx - 1.001); v = np.clip((np.asarray(y) + S.pad) * RES, 0, S.ny - 1.001); i, j = u.astype(int), v.astype(int); a, b = u - i, v - j
    return (field[j, i] * (1 - a) + field[j, i + 1] * a) * (1 - b) + (field[j + 1, i] * (1 - a) + field[j + 1, i + 1] * a) * b
def blur(f, r):
    """Desenfoque de caja, tres pasadas (casi gaussiano); r en casillas."""
    k = max(1, int(r * RES)); 
    for ax in (0, 1):
        for _ in range(3): c = np.cumsum(np.pad(f, [(k + 1, k) if a == ax else (0, 0) for a in (0, 1)], mode="edge"), axis=ax); f = (np.take(c, range(2 * k + 1, c.shape[ax]), ax) - np.take(c, range(0, c.shape[ax] - 2 * k - 1), ax)) / (2 * k + 1)
    return f
def slope(z): gy, gx = np.gradient(z, 1 / RES); return np.hypot(gx, gy)

# ---------- Mallas ----------
def grid(z, name, attrs=(), dx=None, dy=None):
    ny, nx = z.shape; co = np.empty((ny * nx, 3), "f"); co[:, 0] = (S.x if dx is None else S.x + dx).ravel(); co[:, 1] = -(S.y if dy is None else S.y + dy).ravel(); co[:, 2] = z.ravel()
    i = np.arange(ny * nx).reshape(ny, nx); q = np.stack([i[1:, :-1], i[1:, 1:], i[:-1, 1:], i[:-1, :-1]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new(name); me.vertices.add(len(co)); me.vertices.foreach_set("co", co.ravel()); me.loops.add(q.size); me.loops.foreach_set("vertex_index", q.ravel().astype("i")); me.polygons.add(len(q)); me.polygons.foreach_set("loop_start", np.arange(0, q.size, 4, "i")); me.update(calc_edges=True); me.polygons.foreach_set("use_smooth", np.ones(len(q), bool))
    for k, a in enumerate(attrs): t = me.attributes.new(f"w{k}", "FLOAT_COLOR", "POINT"); t.data.foreach_set("color", np.stack([np.broadcast_to(c, z.shape) for c in a], -1).astype("f").ravel())
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o

class Nodes:
    """Un atajo para escribir materiales con nodos."""
    def __init__(s, name): s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.t = s.m.node_tree; s.t.nodes.clear(); s.out = s.t.nodes.new("ShaderNodeOutputMaterial")
    def n(s, kind, ins=(), out=0, **kw):
        q = s.t.nodes.new("ShaderNode" + kind)
        for k, v in kw.items(): setattr(q, k, v)
        for k, v in (ins.items() if isinstance(ins, dict) else enumerate(ins)):
            if v is None: continue
            if isinstance(v, bpy.types.NodeSocket): s.t.links.new(v, q.inputs[k])
            else: q.inputs[k].default_value = v
        return q.outputs[out]
    def math(s, op, a, b=0.0, clamp=False): return s.n("Math", [a, b], operation=op, use_clamp=clamp)
    def mix(s, f, a, b): q = s.t.nodes.new("ShaderNodeMix"); q.data_type = "RGBA"; sk = [i for i in q.inputs if i.enabled]; [s.t.links.new(v, k) if isinstance(v, bpy.types.NodeSocket) else setattr(k, "default_value", v if k.type != "RGBA" or len(v) == 4 else (*v, 1)) for k, v in zip(sk, (f, a, b))]; return next(o for o in q.outputs if o.enabled)
    def tex(s, path, vec, color=True): q = s.t.nodes.new("ShaderNodeTexImage"); q.image = bpy.data.images.load(path, check_existing=True); q.projection = "BOX"; q.projection_blend = .25; q.image.colorspace_settings.name = "sRGB" if color else "Non-Color"; s.t.links.new(vec, q.inputs[0]); return q.outputs[0]
    def tone(s, c, sat=1, val=1, tint=(1, 1, 1)): c = s.n("HueSaturation", {"Saturation": sat, "Value": val, "Color": c}); return s.n("VectorMath", [c, tint], operation="MULTIPLY")

def toned(tex, to):
    """El tinte que deja el color medio de una textura en `to` (sRGB de 0 a 255)."""
    from PIL import Image
    lin = lambda a: (np.asarray(a, float) / 255) ** 2.2; m = lin(Image.open(O.tex(tex, ("Diffuse", "diff", "Color"))).convert("RGB").resize((64, 64))).reshape(-1, 3).mean(0); return tuple(float(q) for q in lin(to) / m)
def L(tex, scale=.35, tint=(1, 1, 1), sat=1.0, val=1.0, bump=1.0, rough=.9, to=None):
    if to: tint = toned(tex, to)
    return dict(tex=tex, scale=scale, tint=tint, sat=sat, val=val, bump=bump, rough=rough)
def terrain(layers, weights, z=None, macro=.25, bump=.05, name="suelo", wet=None):
    """El suelo: layers[0] de base y cada una de las demás según su peso (0 a 1).
    La mezcla sigue el relieve de la textura: la arena entra antes en las juntas."""
    z = S.z if z is None else z; w = [np.clip(q, 0, 1) for q in weights] + [np.zeros_like(z)] * (8 - len(weights)); w[7] = np.zeros_like(z) if wet is None else np.clip(wet, 0, 1)
    o = grid(z, name, [w[:4], w[4:]]); N = Nodes(name); co = N.n("TexCoord", out=3); at_ = [N.n("Attribute", attribute_name=f"w{k}") for k in (0, 1)]; ch = []
    for k in (0, 1): a = at_[k]; sp = a.node; se = N.t.nodes.new("ShaderNodeSeparateColor"); N.t.links.new(sp.outputs["Color"], se.inputs[0]); ch += [se.outputs[0], se.outputs[1], se.outputs[2], sp.outputs["Alpha"]]
    big = N.n("TexNoise", {"Vector": co, "Scale": .55, "Detail": 3.0}); col = hgt = rgh = None
    for k, l in enumerate(layers):
        d, h = O.tex(l["tex"], ("Diffuse", "diff", "Color")), O.tex(l["tex"], ("Displacement",)); v1 = N.n("Mapping", {"Vector": co, "Scale": (l["scale"],) * 3}); v2 = N.n("Mapping", {"Vector": co, "Scale": (l["scale"] * .73,) * 3, "Rotation": (0, 0, 2.1), "Location": (3.3, 1.7, 0)})
        sel = N.n("MapRange", {0: big, 1: .47, 2: .53}); c = N.mix(sel, N.tex(d, v1), N.tex(d, v2)); c = N.tone(c, l["sat"], l["val"], l["tint"])
        e = N.mix(sel, N.tex(h, v1, False), N.tex(h, v2, False)) if h else (.5, .5, .5, 1); e = N.n("SeparateColor", [e]) if h else N.n("Value"); hb = N.math("MULTIPLY", e, l["bump"])
        if col is None: col, hgt, rgh = c, hb, l["rough"]; continue
        f = N.math("ADD", N.math("MULTIPLY", N.math("SUBTRACT", ch[k - 1], .5), 3.2), N.math("ADD", N.math("MULTIPLY", N.math("SUBTRACT", e, .5), 1.4), .5), True); f = N.math("MULTIPLY", f, N.n("MapRange", {0: ch[k - 1], 1: 0.0, 2: .12}), True)
        col = N.mix(f, col, c); hgt = N.math("ADD", N.math("MULTIPLY", hgt, N.math("SUBTRACT", 1.0, f)), N.math("MULTIPLY", hb, f))
    m = N.n("MapRange", {0: big, 1: .3, 2: .7, 3: 1 - macro, 4: 1 + macro}); col = N.n("VectorMath", [col, N.n("CombineXYZ", [m, m, m])], operation="MULTIPLY"); wt = ch[7]; col = N.mix(N.math("MULTIPLY", wt, .55), col, (.0, .0, .0, 1))
    b = N.t.nodes.new("ShaderNodeBsdfPrincipled"); N.t.links.new(col, b.inputs["Base Color"]); N.t.links.new(N.n("MapRange", {0: wt, 3: .92, 4: .3}), b.inputs["Roughness"]); b.inputs["Specular IOR Level"].default_value = .3
    N.t.links.new(N.n("Bump", {"Strength": .9, "Distance": bump, "Height": hgt}), b.inputs["Normal"]); N.t.links.new(b.outputs[0], N.out.inputs[0]); o.data.materials.append(N.m); S.z = z; return o

# ---------- Agua ----------
def swell(size=16, n=512, wind=(1, .35), v=5.5, amp=1.0, chop=1.0, seed=3):
    """Mar por espectro: alturas, desplazamiento y espuma de cresta, en una losa que se repite."""
    R = np.random.default_rng(seed); k1 = np.fft.fftfreq(n, size / n) * 2 * np.pi; kx, ky = np.meshgrid(k1, k1); k = np.hypot(kx, ky); k[0, 0] = 1e-6; LL = v * v / 9.81 * 1.6; w = np.array(wind) / np.hypot(*wind); c = (kx * w[0] + ky * w[1]) / k
    P = np.exp(-1 / (k * LL) ** 2) / k ** 4 * (c * c * .8 + .2) * np.exp(-(k * .035) ** 2); P[0, 0] = 0; h = np.fft.fft2(R.normal(size=(n, n))) * np.sqrt(P); f = lambda a: np.real(np.fft.ifft2(a)); z = f(h); s = amp / z.std(); z *= s
    dx, dy = f(-1j * kx / k * h) * s * chop, f(-1j * ky / k * h) * s * chop; J = (1 + f(kx * kx / k * h) * s * chop) * (1 + f(ky * ky / k * h) * s * chop) - (f(kx * ky / k * h) * s * chop) ** 2; return z, dx, dy, J, size
def tile(a, size, x, y):
    n = a.shape[0]; u, v = (x / size * n) % n, (y / size * n) % n; i, j = u.astype(int), v.astype(int); p, q = u - i, v - j; i2, j2 = (i + 1) % n, (j + 1) % n; i %= n; j %= n; return (a[j, i] * (1 - p) + a[j, i2] * p) * (1 - q) + (a[j2, i] * (1 - p) + a[j2, i2] * p) * q
def lace(seed=0, f=1.0):
    """Encaje de espuma: hilos entre burbujas, a tres tamaños."""
    wx, wy = S.x + noise(.7, 4, 900 + seed) * 1.1, S.y + noise(.7, 4, 901 + seed) * 1.1; out = 0
    for k, (q, a) in enumerate(((1.1, .6), (2.4, .8), (5.2, .6))): d1, d2, _ = cells(q * f, 910 + seed + k, wx, wy); out = np.maximum(out, a * (1 - step(.0, .17 / q / f, d2 - d1)))
    return out
def water(level=0.0, shallow=(.10, .42, .42), deep=(.008, .055, .10), clear=.8, wave=.05, wind=(1, .35), foam=1.0, shore=1.0, crest=.0, size=16, where=None, rough=.07, foamy=None, v=5.5, murk=0.0):
    """Lámina de agua sobre el terreno ya hecho. clear: a qué hondura (casillas) deja de verse el fondo."""
    d = level - S.z; calm = step(0, 1.2, d); z, dx, dy, J, sz = swell(size, v=v, wind=wind, amp=wave); q = lambda a: tile(a, sz, S.x, S.y); h = q(z) * calm; land = blur((d < 0).astype(float), .12); near = np.exp(-np.clip(edge(d > 0), 0, None) / (.55 * shore + 1e-3))
    nets = lace(); br = noise(.55, 4, 921) * .5 + .5; F = near * (.35 + .75 * br) * shore + (0 if foamy is None else foamy); cr = step(.78, .35, q(J)) * crest * calm; F = np.clip(F + cr, 0, 1.25)
    wash = np.clip(step(.62, 1.02, F * (.55 + .62 * nets) + noise(3.5, 4, 922) * .2) + step(.12, .5, F) * nets * .45, 0, 1) * foam
    vis = np.ones_like(d) if where is None else np.clip(where, 0, 1); zz = np.where(vis > 0, level + h, level - 3); 
    o = grid(zz, "agua", [[np.clip(d, 0, 9), np.clip(wash, 0, 1), vis, vis]], q(dx) * calm * .8, q(dy) * calm * .8); N = Nodes("agua"); a = N.n("Attribute", attribute_name="w0"); se = N.t.nodes.new("ShaderNodeSeparateColor"); N.t.links.new(a.node.outputs["Color"], se.inputs[0]); dep, fo = se.outputs[0], se.outputs[1]; co = N.n("TexCoord", out=3)
    op = N.math("SUBTRACT", 1.0, N.math("EXPONENT", N.math("MULTIPLY", dep, -1.6 / clear))); op = N.math("MAXIMUM", op, murk); body = N.mix(N.math("SUBTRACT", 1.0, N.math("EXPONENT", N.math("MULTIPLY", dep, -.75 / clear))), (*shallow, 1), (*deep, 1))
    rip = N.n("TexNoise", {"Vector": co, "Scale": 6.0, "Detail": 5.0, "Roughness": .6}); nr = N.n("Bump", {"Strength": .35, "Distance": .03, "Height": rip})
    w = N.n("BsdfPrincipled", {"Base Color": body, "Roughness": rough, "IOR": 1.33, "Normal": nr}); tr = N.n("BsdfTransparent", {0: (.72, .9, .9, 1)}); gl = N.n("BsdfGlossy", {"Roughness": rough, "Normal": nr}); clr = N.n("MixShader", [.045, tr, gl]); s = N.n("MixShader", [op, clr, w])
    fm = N.n("BsdfPrincipled", {"Base Color": (.86, .9, .9, 1), "Roughness": .8, "Normal": N.n("Bump", {"Strength": .5, "Distance": .05, "Height": fo})}); s = N.n("MixShader", [fo, s, fm]); s = N.n("MixShader", [se.outputs[2], N.n("BsdfTransparent"), s]); N.t.links.new(s, N.out.inputs[0]); o.data.materials.append(N.m); o.visible_shadow = False; S.cls[N.m.name] = "r"; S.water = level; return o
def edge(mask):
    """Distancia (casillas) de cada punto de la máscara al borde, por dentro."""
    from scipy.ndimage import distance_transform_edt; return distance_transform_edt(mask) / RES

# ---------- Modelos sembrados ----------
def asset(name, size=None, pick=None, each=False, res="1k", up=0, **tone):
    """Las variantes de un modelo, a escala real en casillas y con la base en el origen."""
    key = (name, size, str(pick), each, up, str(tone))
    if key in S.cache: return S.cache[key]
    lib = os.path.join(O.CACHE, "_prep", "-".join(str(k) for k in (name, size, pick if not callable(pick) else pick.__code__.co_consts, each, res, up, tone)).translate(str.maketrans("", "", " /'\"{}()[],:")) + ".blend")
    if os.path.exists(lib): S.cache[key] = stored(lib); return S.cache[key]
    got = O.model(name, res, pick if callable(pick) else None)
    if tone: O.retone(got, **tone)
    groups = [[o] for o in got] if each else [got]; out = []
    if isinstance(pick, (list, tuple)): groups = [groups[i % len(groups)] for i in pick]; [bpy.data.objects.remove(o) for o in got if not any(o in g for g in groups)]
    for g in groups:
        if up:
            for o in g: o.matrix_world = Matrix.Rotation(up, 4, "X") @ o.matrix_world
        bpy.context.view_layer.update()
        if len(g) > 1:
            bpy.ops.object.select_all(action="DESELECT"); [o.select_set(True) for o in g]; bpy.context.view_layer.objects.active = g[0]; bpy.ops.object.join(); g = [bpy.context.object]
        o = g[0]; lo, hi = O.bbox([o]); span = max(hi[0] - lo[0], hi[1] - lo[1]); k = size / span if size else M; o.data = o.data.copy() if o.data.users > 1 else o.data
        o.data.transform(Matrix.Scale(k, 4) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])) @ o.matrix_world); o.matrix_world = Matrix(); o.data.update(); o["h"] = (hi[2] - lo[2]) * k; o["w"] = span * k; out.append(o); o.hide_render = True; o.name = f"v{len(out):02d}"; leaves(o)
    store(lib, out); S.cache[key] = out; return out
def store(lib, objs): os.makedirs(os.path.dirname(lib), exist_ok=True); bpy.data.libraries.write(lib, set(objs), path_remap="ABSOLUTE")
def stored(lib):
    with bpy.data.libraries.load(lib) as (src, dst): dst.objects = sorted(src.objects)
    out = [o for o in dst.objects if o.type == "MESH"]
    for o in out: bpy.context.collection.objects.link(o); o.hide_render = True; leaves(o)
    return out
def leaves(o):
    """Lo que lleva transparencia son hojas: se moverán con el viento."""
    for s in o.material_slots:
        b = next((n for n in s.material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if s.material and s.material.node_tree else None
        if b and b.inputs["Alpha"].links: S.cls.setdefault(s.material.name, "g")
def own(make, h=.5):
    """Convierte en variante sembrable lo que dibuje make() con las piezas de objetos.py."""
    before = set(bpy.data.objects); make(); new = [o for o in bpy.data.objects if o not in before]; bpy.ops.object.select_all(action="DESELECT")
    for o in new:
        if o.type in ("EMPTY", "ARMATURE") or o.hide_render or o.name.startswith("Icosphere"): continue  # la esfera la añade el importador
        o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target="MESH"); bpy.ops.object.join(); o = bpy.context.object; o.data.transform(o.matrix_world); o.matrix_world = Matrix(); o.hide_render = True; return o
def put(o, x, y, rot=0.0, s=1.0, z=None, sink=0.0, tilt=(0, 0), sz=None):
    """Pone una copia en una casilla concreta, apoyada en el terreno. rot en grados."""
    if isinstance(o, str): o = asset(o)[0]
    c = o.copy(); bpy.context.collection.objects.link(c); c.hide_render = False; zz = float(at(S.z, x, y)) if z is None else z; c.matrix_world = Matrix.Translation((x, -y, zz - sink)) @ Matrix.Rotation(math.radians(-rot), 4, "Z") @ Matrix.Rotation(tilt[0], 4, "X") @ Matrix.Rotation(tilt[1], 4, "Y") @ Matrix.Diagonal((s, s, sz or s, 1)); return c
def spots(density, gap, seed=0, limit=99999, keep=None):
    """Puntos repartidos sin amontonarse: density es un campo de 0 a 1 y gap la separación en casillas."""
    R = np.random.default_rng(S.seed * 31 + seed); p = S.pad - .3; gx, gy = np.meshgrid(np.arange(-p, S.W + p, gap), np.arange(-p, S.H + p, gap)); x = (gx + R.uniform(-.48, .48, gx.shape) * gap).ravel(); y = (gy + R.uniform(-.48, .48, gx.shape) * gap).ravel(); k = R.random(x.shape) < at(density, x, y); x, y = x[k], y[k]
    if keep is not None: q = keep(x, y); x, y = x[q], y[q]
    o = R.permutation(len(x))[:limit]; return x[o], y[o]
def scatter(variants, pts, scale=(.8, 1.2), seed=0, lean=0.0, sink=0.0, z=None, flat=0.0):
    """Siembra copias ligeras: cada variante cuelga de una malla con una cara por copia."""
    x, y = np.asarray(pts[0], float), np.asarray(pts[1], float); n = len(x)
    if not n: return
    R = np.random.default_rng(S.seed * 53 + seed); s = R.uniform(*scale, n); a = R.uniform(0, 2 * np.pi, n); which = R.integers(0, len(variants), n); zz = (at(S.z, x, y) if z is None else np.broadcast_to(z, x.shape)) - sink * s; tx, ty = R.normal(0, lean, n), R.normal(0, lean, n)
    if flat: gy, gx = np.gradient(S.z, 1 / RES); tx, ty = tx + at(gx, x, y) * flat, ty - at(gy, x, y) * flat
    for v, o in enumerate(variants):
        i = np.flatnonzero(which == v)
        if not len(i): continue
        u = np.stack([np.cos(a[i]), np.sin(a[i])], 1); w = np.stack([-u[:, 1], u[:, 0]], 1); c = np.empty((len(i), 4, 3), "f")
        for q, (p, t) in enumerate(((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5))): e = (u * p + w * t) * s[i, None]; c[:, q, 0] = x[i] + e[:, 0]; c[:, q, 1] = -y[i] + e[:, 1]; c[:, q, 2] = zz[i] + e[:, 0] * tx[i] + e[:, 1] * ty[i]
        me = bpy.data.meshes.new("s"); me.from_pydata(c.reshape(-1, 3).tolist(), [], np.arange(len(i) * 4).reshape(-1, 4).tolist()); p = bpy.data.objects.new("s", me); bpy.context.collection.objects.link(p); p.instance_type = "FACES"; p.use_instance_faces_scale = True; p.show_instancer_for_render = False
        k = o.copy(); bpy.context.collection.objects.link(k); k.hide_render = False; k.matrix_world = Matrix(); k.parent = p
def clear_of(*items):
    """Filtro para spots(): lejos de lo que ya hay. Cada uno, (x, y, radio)."""
    def f(x, y):
        ok = np.ones(x.shape, bool)
        for a, b, r in items: ok &= np.hypot(x - a, y - b) > r
        return ok
    return f

# ---------- Interiores ----------
WALL_H, WALL_T = 1.45, .3
def plan(text, floors, wall="castle_brick_07", tint=(.8, .8, .8), cap="castle_brick_07", captint=None, doors=(), windows=(), opens=(), h=None, t=None, x0=0, y0=0, sat=.6, wood=False, z=0.0, low=()):
    """Un edificio a partir de un dibujo: cada letra es una sala y un espacio, el exterior.
    Entre salas distintas sale un muro. doors, windows y opens son bordes de casilla
    (x, y, "h" o "v"[, largo]): h es el lado de arriba de la casilla; v, el izquierdo."""
    h = h or WALL_H; t = t or WALL_T; rows = text.split("\n")[1:]; g = {(x + x0, y + y0): c for y, r in enumerate(rows) for x, c in enumerate(r) if c != " "}; get = lambda x, y: g.get((x, y), " ")
    gap = {}
    for kind, items in (("puerta", doors), ("ventana", windows), ("hueco", opens)):
        for e in items:
            for k in range(e[3] if len(e) > 3 else 1): gap[(e[0] + (k if e[2] == "h" else 0), e[1] + (k if e[2] == "v" else 0), e[2])] = kind
    for c in sorted(set(g.values())):
        f = floors[c]; f = f if isinstance(f, dict) else L(f); v, q = [], []
        for (x, y), k in g.items():
            if k == c: n = len(v); v += [(x, -y - 1, z), (x + 1, -y - 1, z), (x + 1, -y, z), (x, -y, z)]; q.append((n, n + 1, n + 2, n + 3))
        O.mesh(v, q, O.mat(f["tex"], f["scale"], tuple(a * f["val"] for a in f["tint"]), f["rough"], sat=f["sat"], bump=f["bump"]))
    E = {}
    for (x, y) in g:
        for a, b, d, o in ((x, y, "h", (x, y - 1)), (x, y + 1, "h", (x, y + 1)), (x, y, "v", (x - 1, y)), (x + 1, y, "v", (x + 1, y))):
            if get(*o) != get(x, y): E[(a, b, d)] = gap.get((a, b, d), "muro")
    wm = O.mat(wall, .55, tint, .9, sat=sat, bump=.9); cm = O.mat(cap, .8, captint or tuple(c * 1.15 for c in tint), .9, sat=sat, bump=1.0); R = np.random.default_rng(S.seed + 5); posts = set(); runs = []
    for d in "hv":
        for (x, y, e), k in sorted(E.items(), key=lambda i: (i[0][1], i[0][0]) if d == "h" else (i[0][0], i[0][1])):
            if e != d: continue
            p, q = (x, y), ((x + 1, y) if d == "h" else (x, y + 1))
            if k != "hueco": posts |= {p, q}
            if runs and runs[-1][2] == k and runs[-1][3] == d and runs[-1][1] == p and k != "puerta": runs[-1][1] = q
            else: runs.append([p, q, k, d])
    for (ax, ay), (bx, by), k, d in runs:
        n = math.hypot(bx - ax, by - ay); cx, cy = (ax + bx) / 2, -(ay + by) / 2; w, dd = (n, t) if d == "h" else (t, n)
        if k == "hueco": continue
        {"muro": S.walls, "puerta": S.doors, "ventana": S.windows}[k].append([ax, ay, bx, by])
        if k == "muro": O.box(cx, cy, z - .05, w, dd, h, wm, bevel=.0); lay(ax, ay, bx, by, d, z + h - .05, t, cm, R, wood)
        elif k == "puerta":
            wd = O.DARKW(); O.box(cx, cy, z + h - .32, w, dd * .82, .16, wd, bevel=.02); O.box(cx, cy, z, w * (1 if d == "h" else .35), dd * (.35 if d == "h" else 1), h - .32, O.WOOD(1, (.5, .36, .25)), bevel=.01)
            for s in (-.42, .42): O.box(cx + (s if d == "h" else 0), cy + (0 if d == "h" else s), z, .14 if d == "h" else t * 1.12, t * 1.12 if d == "h" else .14, h - .16, wd, bevel=.02)
        else:
            O.box(cx, cy, z - .05, w, dd, h * .5, wm, bevel=0); lay(ax, ay, bx, by, d, z + h * .5 - .05, t, cm, R, wood)
            for i in range(int(n) + 1): f = i / max(1, int(n)); O.box(ax + (bx - ax) * f, -(ay + (by - ay) * f), z, .1, .1, h, O.DARKW())
            O.box(cx, cy, z + h - .1, w, dd * .4, .1, O.DARKW())
    for x, y in posts: O.box(x, -y, z - .05, t * 1.06, t * 1.06, h + .03, cm if not wood else O.DARKW(), bevel=.03)
def lay(ax, ay, bx, by, d, z, t, m, R, wood=False):
    """La hilada de arriba: piedras sueltas, o un tablón si el muro es de madera."""
    n = math.hypot(bx - ax, by - ay)
    if wood: O.box((ax + bx) / 2, -(ay + by) / 2, z, n if d == "h" else t * 1.1, t * 1.1 if d == "h" else n, .07, O.GRAIN((.42, .29, .2)), bevel=.015); return
    p = 0
    while p < n - .01:
        w = min(n - p, R.uniform(.38, .72)); w = n - p if n - p - w < .25 else w; f = (p + w / 2) / n; x, y = ax + (bx - ax) * f, -(ay + (by - ay) * f); th = t * R.uniform(1.02, 1.16)
        O.box(x, y, z, w - .018 if d == "h" else th, th if d == "h" else w - .018, .09 + R.uniform(0, .04), m, rot=R.normal(0, .012), bevel=.022); p += w
def cave(sd, floor, rock, h=2.4, extra=(), weights=(), wet=None, rough=.22, floorz=None, steep=.75, top=None):
    """Una cueva: sd es la distancia con signo (negativa dentro). La roca se pierde en negro."""
    e = sd + noise(.45, 4, 60) * .55 + noise(1.6, 3, 61) * .16; S.sd = e; up = step(-.12, steep, e); S.z = up * (h + noise(.5, 4, 62) * .8) + noise(1.1, 5, 63) * rough * (.3 + up) + noise(.3, 3, 64) * .18 * (1 - up) + (0 if floorz is None else floorz * (1 - up)); ledge = noise(1.4, 3, 65, ridged=True) * .35 * step(0, .5, e) * step(1.4, .5, e); S.z -= ledge
    black = L(rock["tex"], rock["scale"], (.012, .012, .015), 0, 1, 0); terrain([floor, *extra, rock, black], [*weights, step(-.05, .12, e), step(.75, 2.0, e + noise(.8, 3, 66) * .3)], wet=wet, bump=.07); outline(e)
def outline(sd, level=.08, tol=.13, least=1.6):
    """El borde de un campo, como muros para la visión: líneas quebradas en casillas."""
    import contourpy
    for c in contourpy.contour_generator(S.x[::3, ::3], S.y[::3, ::3], sd[::3, ::3]).lines(level):
        c = simplify(c, tol); c = np.clip(c, [0, 0], [S.W, S.H]); keep = [c[0]]
        for p in c[1:]:
            if np.hypot(*(p - keep[-1])) > .02: keep.append(p)
        keep = np.array(keep)
        if len(keep) > 2 and np.hypot(*np.diff(keep, axis=0).T).sum() > least: S.walls.append([round(float(v), 2) for p in keep for v in p])
def simplify(p, tol):
    """Ramer-Douglas-Peucker."""
    if len(p) < 3: return p
    a, b = p[0], p[-1]; v = b - a; n = np.hypot(*v); d = np.hypot(*(p - a).T) if n < 1e-6 else np.abs(v[0] * (p[:, 1] - a[1]) - v[1] * (p[:, 0] - a[0])) / n; i = int(d.argmax())
    return np.array([a, b]) if d[i] < tol else np.concatenate([simplify(p[:i + 1], tol)[:-1], simplify(p[i:], tol)])
def merge_flat(walls): return [[w[i], w[i + 1], w[i + 2], w[i + 3]] for w in walls for i in range(0, len(w) - 3, 2)]

# ---------- Edificios vistos por el tejado ----------
def house(x, y, w, d, rot=0, h=2.0, roof="clay_roof_tiles", tint=(1, 1, 1), wall="plastered_stone_wall", pitch=.75, chimney=True, over=.3, seed=0, block=True, scale=.32, sat=.8):
    """Una casa con su tejado a dos aguas (la cumbrera, a lo largo de w)."""
    R = np.random.default_rng(seed + 9); z0 = float(at(S.z, x, y)) - .15; P = bpy.data.objects.new("casa", None); bpy.context.collection.objects.link(P); before = set(bpy.data.objects); wm = O.mat(wall, .4, (.85, .8, .72), sat=.7); O.box(0, 0, 0, w, d, h, wm, bevel=.02); hh = d / 2 * pitch
    O.mesh([(-w / 2, -d / 2, h), (w / 2, -d / 2, h), (w / 2, d / 2, h), (-w / 2, d / 2, h), (-w / 2, 0, h + hh), (w / 2, 0, h + hh)], [(0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5)], wm); rm = O.mat(roof, scale, tint, .85, sat=sat, bump=1.6); a = math.atan2(hh, d / 2); L_ = math.hypot(hh, d / 2) + over
    for s in (-1, 1):
        o = O.box(0, 0, 0, w + over * 2, L_, .09, rm, bevel=.01); o.matrix_world = Matrix.Translation((0, 0, h + hh + .06)) @ Matrix.Rotation(s * -a if s > 0 else a, 4, "X") @ Matrix.Translation((0, s * L_ / 2, 0))
        O.rough(o, .05, 1.2, seed + s, 5)
    rd = O.mat(roof, scale * 1.5, tuple(c * .8 for c in tint), sat=sat); n = int((w + over * 2) / .28)
    for k in range(n): O.cyl(-w / 2 - over + (k + .5) * (w + over * 2) / n, 0, h + hh + .09, .09, .3, rd, rot=(0, 1.57, R.uniform(-.05, .05)), v=14)
    if chimney: cx = R.uniform(-.3, .3) * w; O.box(cx, d * .16, h, .5, .5, hh + .75, O.STONE((.5, .47, .43)), bevel=.03); O.box(cx, d * .16, h + hh + .75, .62, .62, .1, O.STONE((.6, .57, .52)), bevel=.03); O.box(cx, d * .16, h + hh + .82, .3, .3, .05, O.mat(None, tint=(.01, .01, .01)))
    for o in set(bpy.data.objects) - before:
        if o.type != "EMPTY": o.parent = P
    P.matrix_world = Matrix.Translation((x, -y, z0)) @ Matrix.Rotation(math.radians(-rot), 4, "Z")
    if block: c, s_ = math.cos(math.radians(rot)), math.sin(math.radians(rot)); q = [(x + a * w / 2 * c - b * d / 2 * s_, y + a * w / 2 * s_ + b * d / 2 * c) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1))]; S.walls.append([round(v, 2) for p in q for v in p])
    return P

# ---------- Luz y cámara ----------
def sun(elev=48, az=-45, energy=4.6, color=(1, .95, .86), soft=1.2, sky=(.50, .68, 1.0), amb=.75):
    """az: de dónde viene, en grados desde el norte del mapa (negativo, por la izquierda)."""
    k = math.radians(az); S.sun = [round(-math.sin(k), 3), round(math.cos(k), 3), round(min(1.6, 1 / math.tan(math.radians(elev))), 2)] if energy else [0, 0, 0]
    sc = bpy.context.scene; w = bpy.data.worlds.new("w"); w.use_nodes = True; b = w.node_tree.nodes["Background"]; b.inputs[0].default_value = (*sky, 1); b.inputs[1].default_value = amb; sc.world = w
    if energy: s = bpy.data.lights.new("s", "SUN"); s.energy = energy; s.color = color; s.angle = math.radians(soft); o = bpy.data.objects.new("s", s); o.rotation_euler = (math.radians(90 - elev), 0, math.radians(180 - az) + math.pi); sc.collection.objects.link(o); o.rotation_euler = Vector((-math.sin(math.radians(az)) * math.cos(math.radians(elev)), -math.cos(math.radians(az)) * math.cos(math.radians(elev)), -math.sin(math.radians(elev)))).to_track_quat("-Z", "Y").to_euler()
def lamp(x, y, z=1.1, power=60, color=(1, .60, .30), r=.09, spread=5.0, fx="flicker", gx=None):
    """Una luz de llama en la escena y su parpadeo en el mapa."""
    l = bpy.data.lights.new("l", "POINT"); l.energy = power * 2.6; l.color = color; l.shadow_soft_size = r; o = bpy.data.objects.new("l", l); o.location = (x, -y, z + (float(at(S.z, x, y)) if S.z.any() else 0)); bpy.context.collection.objects.link(o)
    if fx: S.lights.append([round(x, 2), round(y, 2), round(spread, 1), "#%02x%02x%02x" % tuple(int(255 * min(1, c) ** .45) for c in color), fx])

def render(out, spp=48, scale=1.0, look="AgX - Medium High Contrast", exposure=0.0, mask=True):
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; c = sc.cycles; c.samples = spp; c.use_adaptive_sampling = True; c.adaptive_threshold = .035; c.use_denoising = True; c.max_bounces = 5; c.diffuse_bounces = 3; c.glossy_bounces = 2; c.transmission_bounces = 2; c.transparent_max_bounces = 48; c.sample_clamp_indirect = 4; c.caustics_reflective = c.caustics_refractive = False
    sc.view_settings.view_transform = "AgX"; sc.view_settings.look = look; sc.view_settings.exposure = exposure; r = sc.render; r.resolution_x, r.resolution_y = round(S.W * S.px * scale), round(S.H * S.px * scale); r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGB"
    cam = bpy.data.cameras.new("c"); h = max(S.W, S.H) * S.cam; cam.sensor_width = 36; cam.sensor_fit = "HORIZONTAL"; cam.lens = 36 * h / S.W; cam.clip_end = 500; o = bpy.data.objects.new("c", cam); o.location = (S.W / 2, -S.H / 2, h); sc.collection.objects.link(o); sc.camera = o
    r.filepath = out + ".png"; bpy.ops.render.render(write_still=True)
    if mask: paint_mask(out)
def paint_mask(out):
    """Qué se mueve en la foto: rojo el agua, verde las hojas, azul la lava. Se vuelve a
    pintar la escena a color plano, con sus transparencias."""
    sc = bpy.context.scene; hue = {"r": (1, 0, 0, 1), "g": (0, 1, 0, 1), "b": (0, 0, 1, 1)}
    for m in bpy.data.materials:
        t = m.node_tree
        if not t: continue
        b = next((n for n in t.nodes if n.type == "BSDF_PRINCIPLED"), None); al = b.inputs["Alpha"].links[0].from_socket if b and b.inputs["Alpha"].links else None; ot = next((n for n in t.nodes if n.type == "OUTPUT_MATERIAL"), None)
        if not ot: continue
        e = t.nodes.new("ShaderNodeEmission"); e.inputs[0].default_value = hue.get(S.cls.get(m.name), (0, 0, 0, 1)); sh = e.outputs[0]
        if al: tr = t.nodes.new("ShaderNodeBsdfTransparent"); mx = t.nodes.new("ShaderNodeMixShader"); t.links.new(al, mx.inputs[0]); t.links.new(tr.outputs[0], mx.inputs[1]); t.links.new(sh, mx.inputs[2]); sh = mx.outputs[0]
        if S.cls.get(m.name) == "r" and m.name.startswith("agua"):
            se = next(n for n in t.nodes if n.type == "SEPARATE_COLOR"); tr = t.nodes.new("ShaderNodeBsdfTransparent"); mx = t.nodes.new("ShaderNodeMixShader"); k = t.nodes.new("ShaderNodeMapRange"); k.inputs[2].default_value = .25; t.links.new(se.outputs[0], k.inputs[0]); mm = t.nodes.new("ShaderNodeMath"); mm.operation = "MULTIPLY"; t.links.new(k.outputs[0], mm.inputs[0]); t.links.new(se.outputs[2], mm.inputs[1]); bl = t.nodes.new("ShaderNodeEmission"); bl.inputs[0].default_value = (0, 0, 0, 1); t.links.new(mm.outputs[0], mx.inputs[0]); t.links.new(bl.outputs[0], mx.inputs[1]); t.links.new(sh, mx.inputs[2]); sh = mx.outputs[0]
        t.links.new(sh, ot.inputs[0])
    sc.world.node_tree.nodes["Background"].inputs[1].default_value = 0
    for o in list(bpy.data.objects):
        if o.type == "LIGHT": bpy.data.objects.remove(o)
    sc.cycles.samples = 6; sc.cycles.use_adaptive_sampling = False; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0; sc.view_settings.view_transform = "Raw"; sc.view_settings.look = "None"; sc.view_settings.exposure = 0; sc.render.resolution_percentage = 25; sc.render.filepath = out + "-m.png"; bpy.ops.render.render(write_still=True)
