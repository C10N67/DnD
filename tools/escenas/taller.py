"""El taller de las escenas del launcher: lo que comparten todas.

Cada escena se modela en 3D y Blender (Cycles) la pinta varias veces con la
misma cámara: una por grupo de luces (la luna, las antorchas, el rayo…) y otra
con sus datos (profundidad, cielo, agua). El launcher suma esas luces en
directo, y por eso el fuego ilumina la piedra de verdad cuando tiembla.

Las texturas y los modelos son CC0 de Poly Haven; lo demás se modela aquí."""
import functools, math, os, sys, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "forja"))
import numpy as np
import bpy
from mathutils import Matrix, Vector
from PIL import Image
import objetos as O
O.bpy, O.Matrix, O.Vector = bpy, Matrix, Vector
rng = np.random.default_rng

class S:            # la escena que se está montando
    groups = {}; masks = {}; marks = {}; cam = None; water = []; out = ""; hide_data = []; cache = {}

# ---------- Empezar ----------
def start(name, seed=1):
    bpy.ops.wm.read_factory_settings(use_empty=True); O.mats.clear()
    S.alpha = False; S.groups, S.masks, S.marks, S.water, S.hide_data, S.cache, S.id = {}, {}, {}, [], [], {}, name
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; c = sc.cycles
    c.use_denoising = True; c.denoiser = "OPENIMAGEDENOISE"; c.max_bounces = 6; c.diffuse_bounces = 4; c.glossy_bounces = 4; c.transparent_max_bounces = 24
    c.volume_bounces = 0; c.sample_clamp_indirect = 6; c.use_adaptive_sampling = True; c.adaptive_threshold = .02; c.caustics_reflective = c.caustics_refractive = False
    sc.render.use_persistent_data = True; sc.view_settings.view_transform = "Raw"; sc.render.film_transparent = False
    w = bpy.data.worlds.new("w"); w.use_nodes = True; sc.world = w; w.node_tree.nodes["Background"].inputs[1].default_value = 0
    return sc

def cam(at, to, lens=28, clip=2000, roll=0, shift=(0, 0)):
    c = bpy.data.cameras.new("c"); c.lens = lens; c.clip_end = clip; c.clip_start = .02; c.shift_x, c.shift_y = shift
    o = bpy.data.objects.new("c", c); bpy.context.collection.objects.link(o); o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); o.rotation_euler.rotate_axis("Z", roll)
    bpy.context.scene.camera = o; S.cam = o; return o

# ---------- Luces, por grupos ----------
def group(name, on, off): S.groups.setdefault(name, []).append((on, off))
def lamp(g, kind, at, energy, color=(1, 1, 1), size=.1, to=None, spot=60, blend=.5):
    l = bpy.data.lights.new("l", kind); l.color = color
    if kind == "SUN": l.angle = size
    elif kind == "AREA": l.size = size
    else: l.shadow_soft_size = size
    if kind == "SPOT": l.spot_size = math.radians(spot); l.spot_blend = blend
    o = bpy.data.objects.new("l", l); bpy.context.collection.objects.link(o); o.location = at
    if to is not None: o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    l.energy = 0; o.visible_camera = False
    def on(): l.energy = energy; o.hide_render = False
    def off(): l.energy = 0; o.hide_render = True
    group(g, on, off); return o
def glow(g, color, strength, base=(0, 0, 0)):
    """Un material que da luz, dentro de un grupo."""
    m = bpy.data.materials.new("glow"); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*base, 1); b.inputs["Emission Color"].default_value = (*color, 1); s = b.inputs["Emission Strength"]; s.default_value = 0
    group(g, lambda: setattr(s, "default_value", strength), lambda: setattr(s, "default_value", 0)); return m
def ambient(g, color, strength, hdri=None, rot=0, res="2k", seen=False):
    """La luz del cielo. No se ve en la foto: el cielo lo pinta el launcher."""
    nt = bpy.context.scene.world.node_tree; b = nt.nodes["Background"]
    if hdri:
        f = O.info(hdri)["hdri"][res]["hdr"]["url"]; p = O.fetch(f, os.path.join(O.CACHE, hdri, os.path.basename(f)))
        e = nt.nodes.new("ShaderNodeTexEnvironment"); e.image = bpy.data.images.load(p); co = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Rotation"].default_value[2] = rot
        mx = nt.nodes.new("ShaderNodeVectorMath"); mx.operation = "MULTIPLY"; mx.inputs[1].default_value = color
        nt.links.new(co.outputs["Generated"], mp.inputs["Vector"]); nt.links.new(mp.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], mx.inputs[0]); S.world_in = mx.outputs[0]
    def on():
        if hdri: nt.links.new(S.world_in, b.inputs[0])
        else: b.inputs[0].default_value = (*color, 1)
        b.inputs[1].default_value = strength; bpy.context.scene.world.cycles_visibility.camera = seen
    def off(): b.inputs[1].default_value = 0
    group(g, on, off)
def fog(density, color=(1, 1, 1), aniso=.4, box=None):
    m = bpy.data.materials.new("fog"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); o = nt.nodes.new("ShaderNodeOutputMaterial"); v = nt.nodes.new("ShaderNodeVolumePrincipled")
    v.inputs["Density"].default_value = density; v.inputs["Color"].default_value = (*color, 1); v.inputs["Anisotropy"].default_value = aniso; nt.links.new(v.outputs[0], o.inputs["Volume"])
    (x0, y0, z0), (x1, y1, z1) = box; b = O.box((x0 + x1) / 2, (y0 + y1) / 2, z0, x1 - x0, y1 - y0, z1 - z0, m, bevel=0); S.hide_data.append(b); return b

# ---------- Materiales ----------
def img(path, color):
    i = bpy.data.images.load(path, check_existing=True)
    if not color: i.colorspace_settings.name = "Non-Color"
    return i
def pbr(tex, res="2k", tint=(1, 1, 1), sat=1.0, val=1.0, rough=1.0, nor=1.0, box=None, wet=0.0, noise=0.0, spec=.5):
    """Material completo (color, relieve y brillo) por UV, o por los tres lados si se da «box» (la escala)."""
    key = (tex, res, tint, sat, val, rough, nor, box, wet, noise, spec)
    if key in O.mats: return O.mats[key]
    m = bpy.data.materials.new(tex); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]; L = nt.links.new; N = nt.nodes.new
    co = N("ShaderNodeTexCoord"); vec = co.outputs["UV"]
    if box: mp = N("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (box,) * 3; L(co.outputs["Object"], mp.inputs[0]); vec = mp.outputs[0]
    def im(kind, color):
        p = O.tex(tex, kind, res)
        if not p: return None
        n = N("ShaderNodeTexImage"); n.image = img(p, color); L(vec, n.inputs[0])
        if box: n.projection = "BOX"; n.projection_blend = .25
        return n.outputs[0]
    hs = N("ShaderNodeHueSaturation"); hs.inputs["Saturation"].default_value = sat; hs.inputs["Value"].default_value = val; L(im(("Diffuse", "diff", "Color"), True), hs.inputs["Color"])
    mx = N("ShaderNodeVectorMath"); mx.operation = "MULTIPLY"; mx.inputs[1].default_value = tint; L(hs.outputs[0], mx.inputs[0]); col = mx.outputs[0]
    r = im(("Rough", "rough"), False); fac = None
    if noise or wet:
        # Manchas grandes: rompen la repetición de la textura y dicen dónde hay humedad
        ns = N("ShaderNodeTexNoise"); ns.inputs["Scale"].default_value = .55; ns.inputs["Detail"].default_value = 6; L(co.outputs["Object"], ns.inputs["Vector"]); rp = N("ShaderNodeMapRange"); rp.inputs[1].default_value = .35; rp.inputs[2].default_value = .65; L(ns.outputs[0], rp.inputs[0]); fac = rp.outputs[0]
        k = N("ShaderNodeMapRange"); k.inputs[3].default_value = 1 - max(noise, wet * .5); k.inputs[4].default_value = 1; L(fac, k.inputs[0]); m2 = N("ShaderNodeVectorMath"); m2.operation = "SCALE"; L(col, m2.inputs[0]); L(k.outputs[0], m2.inputs["Scale"]); col = m2.outputs[0]
    L(col, b.inputs["Base Color"]); b.inputs["Specular IOR Level"].default_value = spec
    if r:
        k = N("ShaderNodeMath"); k.operation = "MULTIPLY"; k.inputs[1].default_value = rough; L(r, k.inputs[0]); q = k.outputs[0]
        if wet: w = N("ShaderNodeMapRange"); w.inputs[3].default_value = 1 - wet; w.inputs[4].default_value = 1; L(fac, w.inputs[0]); k2 = N("ShaderNodeMath"); k2.operation = "MULTIPLY"; L(q, k2.inputs[0]); L(w.outputs[0], k2.inputs[1]); q = k2.outputs[0]
        L(q, b.inputs["Roughness"])
    if nor:
        if box:
            h = im(("Displacement",), False); bp = N("ShaderNodeBump"); bp.inputs["Strength"].default_value = min(1, .6 * nor); bp.inputs["Distance"].default_value = .03 * nor / box
            if h: L(h, bp.inputs["Height"]); L(bp.outputs[0], b.inputs["Normal"])
        else:
            n = im(("nor_gl",), False)
            if n: nm = N("ShaderNodeNormalMap"); nm.inputs[0].default_value = nor; L(n, nm.inputs["Color"]); L(nm.outputs[0], b.inputs["Normal"])
    O.mats[key] = m; return m

# ---------- Superficies con relieve de verdad ----------
_h = {}
def height(tex, res="1k"):
    if (tex, res) not in _h:
        p = O.tex(tex, ("Displacement",), res); a = np.asarray(Image.open(p)).astype(np.float32); a = a if a.ndim == 2 else a[..., 0]; a = (a - a.min()) / max(1, a.max() - a.min())
        a = (a + np.roll(a, 1, 0) + np.roll(a, 1, 1) + np.roll(a, (1, 1), (0, 1))) / 4; _h[tex, res] = a[::-1]
    return _h[tex, res]
def look(a, u, v):
    h, w = a.shape; x = (u % 1) * w; y = (v % 1) * h; i, j = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = x - i, y - j
    g = lambda q, p: a[q % h, p % w]; return (g(j, i) * (1 - fx) + g(j, i + 1) * fx) * (1 - fy) + (g(j + 1, i) * (1 - fx) + g(j + 1, i + 1) * fx) * fy
def surf(P, UV, m, tex=None, amount=.05, extra=None, close=False, smooth=True):
    """Una superficie por rejilla: P (n, k, 3) puntos, UV (n, k, 2). Se hunde y sale según el relieve de la textura."""
    P = np.asarray(P, np.float64); n, k = P.shape[:2]
    if tex or extra is not None:
        a, b = np.gradient(P, axis=0), np.gradient(P, axis=1); N = np.cross(a, b); N /= np.linalg.norm(N, axis=2, keepdims=True) + 1e-9
        d = np.zeros((n, k)) if extra is None else extra.copy()
        if tex: d += (look(height(tex), UV[..., 0], UV[..., 1]) - .5) * amount
        P = P + N * d[..., None]
    i = np.arange(n * k).reshape(n, k); f = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new("s"); me.vertices.add(n * k); me.vertices.foreach_set("co", P.reshape(-1).astype(np.float32)); me.loops.add(f.size); me.loops.foreach_set("vertex_index", f.reshape(-1).astype(np.int32))
    me.polygons.add(len(f)); me.polygons.foreach_set("loop_start", np.arange(0, f.size, 4, dtype=np.int32)); me.polygons.foreach_set("loop_total", np.full(len(f), 4, np.int32)); me.update(calc_edges=True)
    uv = me.uv_layers.new(name="UVMap"); uv.data.foreach_set("uv", UV.reshape(-1, 2)[f.reshape(-1)].reshape(-1).astype(np.float32))
    if smooth: me.polygons.foreach_set("use_smooth", np.ones(len(f), bool))
    me.materials.append(m); o = bpy.data.objects.new("s", me); bpy.context.collection.objects.link(o); return o
def grid(u0, u1, nu, v0, v1, nv): return np.meshgrid(np.linspace(u0, u1, nu), np.linspace(v0, v1, nv), indexing="ij")
def wall(a, b, z0, z1, m, tex, step=.03, uv=.5, amount=.08, flip=False):
    """Un paño vertical de a (x, y) a b."""
    a, b = np.array(a, float), np.array(b, float); L = np.hypot(*(b - a)); s, z = grid(0, L, max(2, int(L / step)), z0, z1, max(2, int((z1 - z0) / step)))
    d = (b - a) / L; P = np.stack([a[0] + d[0] * s, a[1] + d[1] * s, z], -1); UV = np.stack([(s + a.sum()) * uv, z * uv], -1)
    if flip: P, UV = P[::-1], UV[::-1]
    return surf(P, UV, m, tex, amount)
def lathe(x, y, prof, m, tex=None, uv=.5, amount=.02, n=96, flute=None, step=.03):
    """Una pieza de torno: prof = [(radio, z), ...]."""
    pts = [prof[0]]
    for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
        k = max(1, int(math.hypot(r1 - r0, z1 - z0) / step)); pts += [(r0 + (r1 - r0) * i / k, z0 + (z1 - z0) * i / k) for i in range(1, k + 1)]
    pr = np.array(pts); L = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pr, axis=0).T))]); t = np.linspace(0, 2 * np.pi, n + 1); T, I = np.meshgrid(t, np.arange(len(pr)), indexing="ij")
    r = pr[I, 0]; r = r * flute(T, pr[I, 1]) if flute else r
    P = np.stack([x + np.cos(T) * r, y + np.sin(T) * r, pr[I, 1]], -1); per = max(1, round(2 * np.pi * pr[:, 0].max() * uv)); UV = np.stack([T / (2 * np.pi) * per, L[I] * uv], -1)
    return surf(P, UV, m, tex, amount)

@functools.lru_cache(None)
def _grads(s): g = rng(s).normal(size=(256, 256, 2)); return g / np.linalg.norm(g, axis=2, keepdims=True)
def fbm(x, y, f=1.0, oct=5, seed=0, ridged=False):
    """Ruido de Perlin en numpy, para terrenos."""
    out = np.zeros(np.broadcast(x, y).shape); a, tot = 1.0, 0
    for o in range(oct):
        g = _grads(seed * 101 + o); X, Y = x * f + o * 17.3, y * f + o * 9.1; i, j = np.floor(X).astype(int), np.floor(Y).astype(int); fx, fy = X - i, Y - j
        d = lambda a_, b_: g[(j + b_) % 256, (i + a_) % 256, 0] * (fx - a_) + g[(j + b_) % 256, (i + a_) % 256, 1] * (fy - b_); s = lambda t: t * t * t * (t * (t * 6 - 15) + 10); u, v = s(fx), s(fy)
        n = (d(0, 0) * (1 - u) + d(1, 0) * u) * (1 - v) + (d(0, 1) * (1 - u) + d(1, 1) * u) * v; n = 1 - 2 * np.abs(n) * 1.4 if ridged else n * 1.5
        out += a * n; tot += a; a *= .5; f *= 2
    return out / tot
def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# ---------- Modelos ----------
def model(name, res="2k", pick=None, each=False):
    """Un modelo de Poly Haven con el pie en el origen. Se guarda como colección y se repite sin gastar memoria."""
    key = (name, res, each)
    if key not in S.cache:
        obs = O.model(name, res, pick); sets = [[o] for o in sorted(obs, key=lambda o: o.name)] if each else [obs]; S.cache[key] = []
        for obs in sets:
            lo, hi = O.bbox(obs); mv = Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])); col = bpy.data.collections.new(name)
            for o in obs:
                o.matrix_world = mv @ o.matrix_world
                for c in list(o.users_collection): c.objects.unlink(o)
                col.objects.link(o)
            S.cache[key].append({"col": col, "size": tuple(hi[i] - lo[i] for i in range(3))})
    return S.cache[key] if each else S.cache[key][0]
def put(m, at, rot=0, k=1.0, tilt=(0, 0), h=None):
    """Coloca un modelo; h es la altura que ha de tener."""
    if isinstance(m, str): m = model(m)
    k = h / m["size"][2] if h else k; e = bpy.data.objects.new("i", None); e.instance_type = "COLLECTION"; e.instance_collection = m["col"]; bpy.context.collection.objects.link(e)
    e.location = at; e.rotation_euler = (math.radians(tilt[0]), math.radians(tilt[1]), math.radians(rot)); e.scale = (k,) * 3 if np.isscalar(k) else k; return e
def dim(names, k=1.0, sat=1.0, tint=(1, 1, 1), rough=None):
    """Retoca el color de los materiales de unos modelos ya traídos."""
    for n in [names] if isinstance(names, str) else names:
        for key, sets in S.cache.items():
            if key[0] != n: continue
            for s in sets:
                for o in s["col"].objects:
                    for ms in o.material_slots:
                        nt = ms.material.node_tree
                        if ms.material.get("retocado"): continue
                        ms.material["retocado"] = 1; b = next((q for q in nt.nodes if q.type == "BSDF_PRINCIPLED"), None)
                        if not b: continue
                        i = b.inputs["Base Color"]
                        if i.is_linked:
                            src = i.links[0].from_socket; hs = nt.nodes.new("ShaderNodeHueSaturation"); hs.inputs["Saturation"].default_value = sat; hs.inputs["Value"].default_value = k; mx = nt.nodes.new("ShaderNodeVectorMath"); mx.operation = "MULTIPLY"; mx.inputs[1].default_value = tint
                            nt.links.new(src, hs.inputs["Color"]); nt.links.new(hs.outputs[0], mx.inputs[0]); nt.links.new(mx.outputs[0], i)
                        if rough is not None and not b.inputs["Roughness"].is_linked: b.inputs["Roughness"].default_value = rough

def mirror(at_z, box, tint=(1, 1, 1)):
    """El agua se pinta como un espejo perfecto: las ondas se las pone el launcher."""
    m = bpy.data.materials.new("agua"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); o = nt.nodes.new("ShaderNodeOutputMaterial"); g = nt.nodes.new("ShaderNodeBsdfGlossy"); g.inputs["Roughness"].default_value = 0; g.inputs["Color"].default_value = (*tint, 1); nt.links.new(g.outputs[0], o.inputs[0])
    x0, y0, x1, y1 = box; w = O.mesh([(x0, y0, at_z), (x1, y0, at_z), (x1, y1, at_z), (x0, y1, at_z)], [(0, 1, 2, 3)], m); S.water.append(w); S.masks.setdefault("agua", []).append(w); return w

def mark(name, p, up=1.0): S.marks.setdefault(name, []).append((tuple(p), up))
def marks():
    """Dónde cae en la foto cada punto apuntado (u, v desde abajo), cuánto mide allí un metro y a qué distancia está."""
    from bpy_extras.object_utils import world_to_camera_view as w2c
    sc = bpy.context.scene; r = sc.render; r.resolution_x, r.resolution_y = 1920, 1080; bpy.context.view_layer.update(); up = S.cam.matrix_world.to_quaternion() @ Vector((0, 1, 0)); out = {}
    for n, ps in S.marks.items():
        for p, k in ps: a = w2c(sc, S.cam, Vector(p)); b = w2c(sc, S.cam, Vector(p) + up * k); out.setdefault(n, []).append([round(a.x, 4), round(a.y, 4), round((b.y - a.y) / k, 4), round(a.z, 2)])
    return out

# ---------- Pintar ----------
ALPHA = False
def shoot(path, w, samples, transparent=False):
    sc = bpy.context.scene; r = sc.render; r.resolution_x, r.resolution_y, r.resolution_percentage = w, round(w * 9 / 16), 100; sc.cycles.samples = samples; r.film_transparent = transparent or ALPHA
    if hasattr(r.image_settings, "media_type"): r.image_settings.media_type = "MULTI_LAYER_IMAGE"
    r.image_settings.file_format = "OPEN_EXR_MULTILAYER"; r.image_settings.color_depth = "16"; r.image_settings.exr_codec = "ZIP"; r.filepath = path; bpy.ops.render.render(write_still=True)
def load(path):
    import OpenEXR
    with OpenEXR.File(path, separate_channels=True) as f: ch = {k: v.pixels for k, v in f.channels().items()}
    out = {}
    for k, v in ch.items(): p = k.split("."); out.setdefault(p[-2], {})[p[-1]] = np.asarray(v, np.float32)
    return out
def rgb(path): c = load(path)["Combined"]; return np.stack([c["R"], c["G"], c["B"]], -1)

def bake(out, w=1280, samples=64, only=None, data=True):
    global ALPHA; ALPHA = getattr(S, "alpha", False)
    os.makedirs(out, exist_ok=True); sc = bpy.context.scene; name = S.id
    for q in S.groups.values(): [off() for _, off in q]
    for g, q in S.groups.items():
        if only and g not in only: continue
        t = time.time(); [on() for on, _ in q]; shoot(f"{out}/{name}-{g}.exr", w, samples); [off() for _, off in q]; print(f"  {name}/{g}: {time.time() - t:.0f} s", flush=True)
    if not data or (only and "datos" not in only): return
    t = time.time(); c = sc.cycles; c.use_denoising = False
    # Con la escena en caché, cada cambio de materiales guarda otra copia
    sc.render.use_persistent_data = False
    for o in S.hide_data: o.hide_render = True
    # El cielo, visto directamente o en el agua: blanco para la cámara y los espejos, negro para lo demás
    nt = sc.world.node_tree; b = nt.nodes["Background"]; [nt.links.remove(l) for l in list(b.inputs[0].links)]
    lp = nt.nodes.new("ShaderNodeLightPath"); mx = nt.nodes.new("ShaderNodeMath"); mx.operation = "MAXIMUM"; nt.links.new(lp.outputs["Is Camera Ray"], mx.inputs[0]); nt.links.new(lp.outputs["Is Singular Ray"], mx.inputs[1])
    nt.links.new(mx.outputs[0], b.inputs[0]); b.inputs[1].default_value = 1; sc.world.cycles_visibility.camera = True
    shoot(f"{out}/{name}-datos.exr", w, 24); nt.links.remove(b.inputs[0].links[0]); b.inputs[0].default_value = (0, 0, 0, 1); b.inputs[1].default_value = 0
    # Máscaras: blanco lo que toca y negro lo demás
    wm = bpy.data.materials.new("si"); wm.use_nodes = True; n = wm.node_tree; n.nodes.clear(); o = n.nodes.new("ShaderNodeOutputMaterial"); e = n.nodes.new("ShaderNodeEmission"); l = n.nodes.new("ShaderNodeLightPath"); n.links.new(l.outputs["Is Camera Ray"], e.inputs["Strength"]); n.links.new(e.outputs[0], o.inputs[0])
    for k, obs in S.masks.items():
        old = [[s.material for s in q.material_slots] for q in obs]
        for q in obs:
            for s in q.material_slots: s.material = wm
        shoot(f"{out}/{name}-m-{k}.exr", w, 16)
        for q, ms in zip(obs, old):
            for s, m in zip(q.material_slots, ms): s.material = m
    # La cercanía (1 / distancia), respetando los recortes de las hojas. La última: cambia todos los materiales
    for m in bpy.data.materials:
        n = m.node_tree; o = next((q for q in n.nodes if q.type == "OUTPUT_MATERIAL"), None) if n else None
        if not o: continue
        # Sin esto, cada triángulo cuenta como una lámpara: la cascada pasaba de 14 GB
        m.cycles.emission_sampling = "NONE"
        N, L = n.nodes.new, n.links.new; z = N("ShaderNodeCameraData"); d = N("ShaderNodeMath"); d.operation = "DIVIDE"; d.inputs[0].default_value = 1; L(z.outputs["View Z Depth"], d.inputs[1]); e = N("ShaderNodeEmission"); L(d.outputs[0], e.inputs["Strength"]); b = next((q for q in n.nodes if q.type == "BSDF_PRINCIPLED"), None)
        if b and b.inputs["Alpha"].is_linked: mx = N("ShaderNodeMixShader"); L(b.inputs["Alpha"].links[0].from_socket, mx.inputs[0]); L(N("ShaderNodeBsdfTransparent").outputs[0], mx.inputs[1]); L(e.outputs[0], mx.inputs[2]); L(mx.outputs[0], o.inputs["Surface"])
        else: L(e.outputs[0], o.inputs["Surface"])
    shoot(f"{out}/{name}-cerca.exr", w, 16); print(f"  {name}/datos: {time.time() - t:.0f} s", flush=True)

def tone(x): return (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14)
def preview(out, path, mix, w=1280):
    """Una prueba rápida: suma las luces como lo hará el launcher."""
    c = sum(rgb(f"{out}/{S.id}-{g}.exr") * np.array(k) for g, k in mix.items()); c = np.clip(tone(np.clip(c, 0, 50)), 0, 1) ** (1 / 2.2)
    Image.fromarray((c * 255).astype(np.uint8)).resize((w, round(w * 9 / 16)), Image.LANCZOS).save(path)
