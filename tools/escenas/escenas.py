"""Pinta en 3D las escenas del launcher.

    python3 tools/escenas/escenas.py CACHE [--ancho 2560] [--muestras 128] [--luz grupo,grupo] [--previa] id ...

Deja en CACHE/_escenas un EXR por grupo de luces y otro con los datos; luego
empaqueta.py los convierte en lo que carga el launcher."""
import argparse, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from taller import *
E, MIX = {}, {}
def scene(**mix):
    def f(fn): E[fn.__name__] = fn; MIX[fn.__name__] = mix; return fn
    return f

# ---------- Cripta ----------
def ojiva(s, a, k=1.35):
    """Altura de un arco apuntado de media luz a, a distancia s del centro."""
    R = a * k; return np.sqrt(np.maximum(0, R * R - (np.abs(s) + R - a) ** 2))
def torch(x, y, z, side):
    """Un hachón de hierro en su soporte. side: hacia dónde sale."""
    iron = pbr("rusty_metal_04", box=2.5, tint=(.16, .15, .15), rough=.8)
    O.tube([(x, y, z - .35), (x + side * .16, y, z - .3), (x + side * .22, y, z - .05)], .016, iron)
    O.cyl(x + side * .22, y, z - .28, .03, .34, pbr("rough_wood", box=3, tint=(.3, .2, .14)), .045)
    [O.torus(x + side * .22, y, z + k, .062 + k * .25, .007, iron) for k in (.0, .07, .14)]
    for i in range(6): a = i * math.pi / 3; O.tube([(x + side * .22 + math.cos(a) * .045, y + math.sin(a) * .045, z - .03), (x + side * .22 + math.cos(a) * .1, y + math.sin(a) * .1, z + .17)], .006, iron)
    return (x + side * .22, y, z + .16)
@scene(fuego=1, lejos=1, verde=1, luna=1)
def cripta():
    start("cripta"); A, B, H0 = 2.7, 4.6, 3.3; nb = 5
    st = pbr("castle_brick_07", tint=(.62, .60, .58), sat=.55, noise=.4, wet=.25); smooth = pbr("rock_wall_10", tint=(.55, .53, .50), sat=.35, noise=.35); fl = pbr("monastery_stone_floor", tint=(.42, .41, .40), sat=.5, rough=.55, wet=.75, noise=.3)
    x, y = grid(-7.4, 7.4, 1100, -4, nb * B, 2400); surf(np.stack([x, y, fbm(x, y, .5, 4, 3) * .03], -1), np.stack([x, y], -1) * .3, fl, "monastery_stone_floor", .05)
    # Las bóvedas: la nave y las naves de los lados, tramo a tramo
    for j in range(-1, nb):
        for cx, a in ((0, A), (-A - 2.1, 2.1), (A + 2.1, 2.1)):
            u, v = grid(-1, 1, 200, -1, 1, 240); hx, hy = ojiva(u * a, a), ojiva(v * B / 2, B / 2); k = ojiva(0, A) / max(hx.max(), 1e-6); z = np.maximum(hx * (k if a != A else 1), hy * ojiva(0, A) / hy.max())
            surf(np.stack([cx + u * a, (j + .5) * B + v * B / 2, H0 + z], -1)[::-1], np.stack([u * a + cx, v * B / 2 + j * B], -1)[::-1] * .4, st, "castle_brick_07", .05)
            t = np.linspace(-1, 1, 41)
            for s in (-1, 1): O.tube([(cx + q * a, (j + .5) * B + s * q * B / 2, H0 + ojiva(0, A) * max(ojiva(q * a, a), 0) / ojiva(0, a) - .03) for q in t], .085, smooth)
        for cx, a in ((0, A), (-A - 2.1, 2.1), (A + 2.1, 2.1)):
            t = np.linspace(-1, 1, 41); [O.tube([(cx + q * a, j * B + d, H0 + ojiva(0, A) * ojiva(q * a, a) / ojiva(0, a) - .06) for q in t], r, smooth) for d, r in ((-.13, .1), (0, .15), (.13, .1))]
        for s in (-1, 1): t = np.linspace(-1, 1, 41); [O.tube([(s * A + d, (j + .5) * B + q * B / 2, H0 + ojiva(0, A) * ojiva(q * B / 2, B / 2) / ojiva(0, B / 2) - .06) for q in t], r, smooth) for d, r in ((-.13, .1), (0, .15), (.13, .1))]
    # Columnas de haz, con su basa y su capitel
    fl8 = lambda T, z: 1 + np.where((z > .55) & (z < H0 - .35), .13 * np.abs(np.cos(T * 4)) - .07, 0)
    prof = [(.52, 0), (.52, .22), (.46, .27), (.48, .33), (.42, .4), (.40, .46), (.36, .55), (.36, H0 - .35), (.40, H0 - .32), (.38, H0 - .27), (.46, H0 - .1), (.52, H0 - .06), (.52, H0 + .04), (.0, H0 + .04)]
    for j in range(-1, nb + 1):
        for s in (-1, 1): lathe(s * A, j * B, prof, smooth, "rock_wall_10", .4, .035, 160, fl8, .025); O.box(s * A, j * B, 0, 1.2, 1.2, .1, smooth, bevel=.03)
        for s in (-1, 1): lathe(s * 6.9, j * B, prof, smooth, "rock_wall_10", .4, .03, 96, fl8, .04)
    for s in (-1, 1): wall((s * 6.9, -4), (s * 6.9, nb * B), 0, 6.4, st, "castle_brick_07", .025, .4, .1, flip=s > 0)
    wall((-7.4, nb * B - .6), (7.4, nb * B - .6), 0, 7, st, "castle_brick_07", .025, .4, .1)
    # Al fondo, el rey enterrado: su estatua sobre un estrado y el sepulcro abierto
    ye = nb * B - 3.2
    for k in range(4): O.box(0, ye + k * .25, k * .17, 5.2 - k * .7, 3.4 - k * .5, .17, smooth, bevel=.025)
    put(model("gothic_statue"), (0, ye + 1.4, .66), 0, h=3.9)
    y0 = ye - 1.9; O.box(0, y0, 0, 3.0, 1.5, .2, smooth, bevel=.03)
    for (w, d, dx, dy) in ((2.7, .16, 0, -.52), (2.7, .16, 0, .52), (.16, .9, -1.27, 0), (.16, .9, 1.27, 0)): O.box(dx, y0 + dy, .2, w, d, .75, smooth, bevel=.02)
    O.box(.5, y0 - .55, .72, 2.8, 1.25, .16, smooth, rot=.22, bevel=.03, tilt=(.38, 0))
    O.box(0, y0, .3, 2.4, .85, .05, glow("verde", (.10, 1, .42), 5))
    lamp("verde", "AREA", (0, y0, 1.0), 130, (.12, 1, .45), .9, to=(0, y0, 5)); lamp("verde", "POINT", (0, ye + 2.6, 2.4), 110, (.1, .95, .5), .5); lamp("verde", "SPOT", (0, y0 - .6, .5), 260, (.12, 1, .5), .3, to=(0, ye + 1.5, 2.6), spot=70)
    # Velas y restos
    can = model("brass_candleholders", each=True); big = max(can, key=lambda m: m["size"][2])
    for s in (-1, 1): put(big, (s * 1.95, ye - 1.2, .0), 20 * s, h=1.7)
    skull = [model("namaqualand_stones_01"), model("sand_rocks_small_01")]
    R = rng(4)
    for k in range(26): s = R.choice([-1, 1]); put(model("rock_09" if k % 3 else "rock_07"), (s * R.uniform(2.0, 6.3), R.uniform(.5, 26), -.02), R.uniform(0, 360), h=R.uniform(.04, .22))
    wood = pbr("weathered_brown_planks", box=1.1, tint=(.42, .32, .24))
    # Antorchas en las columnas
    for j in range(1, nb):
        for s in (-1, 1):
            p = torch(s * (A - .36), j * B, 2.05, -s); near = "fuego" if j < 3 else "lejos"; mark("llama", p)
            lamp(near, "POINT", (p[0], p[1] - .0, p[2] + .14), 85 if j < 3 else 75, (1, .55, .25), .07)
    # La luna entra por los ventanales de las naves de los lados
    for x, y, e in ((-6.5, 7, 260), (6.5, 11.6, 260), (-6.5, 16.2, 200)): lamp("luna", "AREA", (x, y, 4.6), e, (.42, .60, 1), 1.6, to=(0, y + .6, 0))
    ambient("luna", (.16, .24, .42), .03)
    fog(.013, (.9, .95, 1), .55, ((-7.4, -4, 0), (7.4, nb * B, 9)))
    cam((.35, -2.9, 1.55), (-.75, 10, 2.45), 26); [mark(n, p) for n, p in (("tumba", (0, y0, .9)), ("rey", (0, ye + 1.5, 3)))]


# ---------- Exteriores: lo que se repite ----------
def ground(x0, x1, nx, y0, y1, ny, zf, m, tex=None, uv=.35, amount=.08):
    x, y = grid(x0, x1, nx, y0, y1, ny); return surf(np.stack([x, y, zf(x, y)], -1), np.stack([x, y], -1) * uv, m, tex, amount)
def sow(models, pts, zf, size, seed=1, sink=0.0, tilt=6, face=None):
    """Siembra modelos sobre el terreno."""
    R = rng(seed); models = models if isinstance(models, list) else [models]
    for p in pts: x, y = p[:2]; put(models[R.integers(len(models))], (x, y, float(zf(np.array([x]), np.array([y]))[0]) - sink), R.uniform(0, 360) if face is None else face + R.uniform(-20, 20), R.uniform(*size) * (p[2] if len(p) > 2 else 1), tilt=(R.uniform(-tilt, tilt), R.uniform(-tilt, tilt)))
def scatter(n, x0, x1, y0, y1, seed=1, keep=lambda x, y: True, gap=0):
    R = rng(seed); out = []
    for _ in range(n * 12):
        if len(out) >= n: break
        x, y = R.uniform(x0, x1), R.uniform(y0, y1)
        if keep(x, y) and (not gap or all((x - a) ** 2 + (y - b) ** 2 > gap * gap for a, b in out)): out.append((x, y))
    return out

def rune(seed):
    """Los trazos de una runa inventada, en un cuadro de -1 a 1."""
    R = rng(seed); p = [(-.5, -1), (-.5, 0), (-.5, 1), (.5, -1), (.5, 0), (.5, 1), (0, .5), (0, -.5)]; out = [((-.5, -1), (-.5, 1))] if R.random() < .7 else [((0, -1), (0, 1))]
    for _ in range(R.integers(2, 4)): a, b = R.choice(8, 2, replace=False); out.append((p[a], p[b]))
    return out

# ---------- Bosque ----------
def trunk(x, y, z, r, h, m, seed, lean=(0, 0), tex="pine_bark"):
    """Un tronco viejo: raíces que se abren en la base, corteza con relieve y alguna rama rota."""
    R = rng(seed); n = 160; k = int(h / .05); T, Z = grid(0, 2 * np.pi, n, 0, h, k); ph = R.uniform(0, 6.28, 4); base = np.exp(-Z / (r * 1.5))
    rad = r * (1 - .35 * Z / h) * (1 + .07 * np.sin(3 * T + ph[0]) + .05 * np.sin(5 * T + ph[1] + Z * .3)) + r * base * (.55 + .75 * np.maximum(0, np.sin(R.integers(4, 7) * T + ph[2])) ** 1.6)
    bx, by = lean[0] * Z + r * .5 * np.sin(Z * .35 + ph[3]), lean[1] * Z + r * .4 * np.sin(Z * .28 + ph[0]); per = max(2, round(2 * np.pi * r * .9))
    surf(np.stack([x + bx + np.cos(T) * rad, y + by + np.sin(T) * rad, z - .15 + Z], -1), np.stack([T / 2 / np.pi * per, Z * .55], -1), m, tex, .10 * min(1, r * 2.2))
    for _ in range(int(h / 1.5)):
        q = R.uniform(.35, .98) * h; a = R.uniform(0, 6.28); L = R.uniform(.3, 2.4) * (r / .4) ** .4; j = int(q / h * (k - 1)); p0 = np.array([x + bx[0, j], y + by[0, j], z + q]); d = np.array([math.cos(a), math.sin(a), R.uniform(-.1, .5)]); pts = []
        for i in range(7): t = i / 6; pts.append((*(p0 + d * L * t + R.normal(0, .05, 3) * t * L), max(.006, .16 * r * (1 - t) + .008)))
        O.tube(pts, .02, m)
def mushroom(x, y, z, s, seed, cap, stem):
    R = rng(seed); lx, ly = R.uniform(-.12, .12, 2); h = s * R.uniform(1.0, 1.5)
    t = np.linspace(0, 1, 10); O.tube([(x + lx * h * q * q, y + ly * h * q * q, z - .02 + h * q, s * (.13 - .05 * q + .05 * (1 - q) ** 4)) for q in t], .02, stem)
    a = np.linspace(0, math.pi / 2, 14); prof = [(math.sin(q) * s * .55 + 1e-4, h + (math.cos(q) - .15) * s * .42) for q in a] + [(s * .50, h - s * .09), (s * .1, h + s * .06), (1e-4, h + s * .06)]
    o = lathe(x + lx * h, y + ly * h, [(r, z + q) for r, q in prof], cap, n=48, step=.02 * max(1, s)); return o
@scene(luna=1, setas=1)
def bosque():
    start("bosque"); zf = lambda x, y: fbm(x, y, .11, 4, 5) * 1.5 + fbm(x, y, .7, 3, 8) * .13 + .06 * np.maximum(0, np.abs(x - .6 - .05 * y) - 2.0) ** 1.3 - .02 * y
    ground(-26, 26, 1300, -3, 16, 700, zf, pbr("forest_ground_04", tint=(.62, .62, .60), rough=.75, noise=.35, wet=.3), "forest_ground_04", .32, .12); ground(-60, 60, 400, 15.9, 90, 300, zf, pbr("forest_ground_04", tint=(.5, .5, .5)), None, .3)
    bark, pale = pbr("pine_bark", tint=(.6, .58, .56), sat=.7, rough=.8), pbr("bark_brown_02", tint=(.62, .62, .62), sat=.6, rough=.8); z = lambda x, y: float(zf(np.array([x]), np.array([y]))[0])
    for i, (x, y, r, l) in enumerate([(-3.3, 2.6, .62, .012), (5.0, 3.6, .55, -.02), (-6.2, 6.5, .5, .03), (-2.6, 9.5, .36, -.01), (7.6, 8.6, .55, .01), (3.6, 13.5, .33, .015), (-5.2, 14, .4, 0), (9.6, 15, .4, .01), (-9.5, 12, .5, .0), (-1.4, 19, .3, .01), (6.4, 20, .34, -.01), (12.5, 11, .5, 0), (-12, 19, .45, .01)]): trunk(x, y, z(x, y), r, 17, bark if i % 3 else pale, i + 3, (l, 0), "pine_bark" if i % 3 else "bark_brown_02")
    R = rng(8)
    for i, (x, y) in enumerate(scatter(46, -40, 42, 20, 70, 3, lambda x, y: abs(x - 1.6 - .07 * y) > 1.2 + .03 * y, 2.2)): trunk(x, y, z(x, y), R.uniform(.2, .42), 20, bark, 50 + i, (R.uniform(-.02, .02), 0))
    fir = model("fir_tree_01", "1k", pick=lambda n: "_c_" in n); dim("fir_tree_01", .8, .8)
    for x, y, h in ((-8.4, 9.5, 9), (9.8, 11, 10), (-13, 16, 13), (14.6, 18, 13), (-6.5, 26, 14), (10.8, 30, 15), (-16, 32, 16), (19, 34, 15), (-9, 44, 17), (14, 50, 17), (-24, 46, 18), (27, 50, 17)): put(fir, (x, y, z(x, y) - .1), x * 77 % 360, h=h)
    path = lambda x, y: abs(x - .6 - .05 * y) > .75
    sow(model("fern_02", each=True), scatter(520, -11, 12, 1.6, 22, 5, lambda x, y: path(x, y) and abs(x - .6 - .05 * y) > 1.25 and y - .5 * abs(x) > .4), zf, (.7, 1.5), 5, .03, 14); dim("fern_02", .8, .85)
    sow(model("rock_moss_set_01", each=True) + model("rock_moss_set_02", each=True), scatter(46, -11, 12, 1.4, 26, 7, path, .9), zf, (.18, .75), 7, .1); put(model("dead_tree_trunk"), (2.9, 4.9, z(2.9, 4.9) + .02), 28, 1.15); put(model("tree_stump_01"), (-1.55, 4.7, z(-1.55, 4.7) - .05), 40, .9)
    sow(model("pine_roots", each=True), scatter(26, -5, 6, .8, 13, 9, path), zf, (.7, 1.2), 9, .01); sow(model("grass_medium_01", each=True), scatter(420, -9, 10, .6, 18, 6, path), zf, (.5, 1.1), 6, .02); dim("grass_medium_01", .8, .8)
    # Setas que dan luz: el borde y las láminas brillan más que el sombrero
    cap = bpy.data.materials.new("seta"); cap.use_nodes = True; nt = cap.node_tree; b = nt.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (.08, .30, .30, 1); b.inputs["Roughness"].default_value = .35; b.inputs["Subsurface Weight"].default_value = .4; b.inputs["Emission Color"].default_value = (.08, .85, .78, 1)
    g = nt.nodes.new("ShaderNodeNewGeometry"); sp = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(g.outputs["Normal"], sp.inputs[0]); mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value = .75; mr.inputs[2].default_value = -.2; nt.links.new(sp.outputs["Z"], mr.inputs[0]); mu = nt.nodes.new("ShaderNodeMath"); mu.operation = "MULTIPLY"; nt.links.new(mr.outputs[0], mu.inputs[0]); mu.inputs[1].default_value = 0; nt.links.new(mu.outputs[0], b.inputs["Emission Strength"]); group("setas", lambda: setattr(mu.inputs[1], "default_value", 6), lambda: setattr(mu.inputs[1], "default_value", 0))
    stem = glow("setas", (.12, .8, .7), .25, (.35, .42, .38))
    for i, (x, y, n, s) in enumerate([(-1.75, 4.2, 6, .34), (3.1, 4.2, 5, .26), (-2.7, 2.0, 4, .22), (4.1, 3.0, 5, .30), (2.4, 8.2, 5, .36), (-1.9, 8.8, 5, .34), (3.6, 12.6, 4, .42), (-3.2, 13.2, 4, .4), (1.95, 2.3, 3, .14)]):
        for k in range(n): a, q = R.uniform(0, 6.28), R.uniform(.02, .55) * s * 2.6; px, py = x + math.cos(a) * q, y + math.sin(a) * q; mushroom(px, py, z(px, py), s * R.uniform(.35, 1), i * 9 + k, cap, stem)
        lamp("setas", "POINT", (x, y - .1, z(x, y) + s * 1.1), 170 * s, (.10, .92, .82), .15); mark("seta", (x, y, z(x, y) + s))
    # El claro: un círculo de menhires con runas
    ms = pbr("mossy_rock", box=.55, tint=(.62, .64, .62), rough=.85); gr = glow("setas", (.10, .92, .74), 9)
    for i, (x, y, h, w) in enumerate(((.15, 14.6, 2.5, .8), (3.05, 14.9, 2.9, .85), (-1.2, 17.2, 2.9, .9), (4.3, 17.6, 2.6, .8), (.35, 19.8, 3.2, .95), (2.7, 19.9, 3.4, .95))):
        o = O.box(0, 0, 0, w, w * .55, h, ms, bevel=.12); a = math.atan2(17.2 - y, 1.5 - x) + 1.57; o.matrix_world = Matrix.Translation((x, y, z(x, y) + h / 2 - .25)) @ Matrix.Rotation(a if y > 17 else a + math.pi, 4, "Z") @ Matrix.Rotation(R.uniform(-.09, .09), 4, "X"); O.rough(o, .16, .7, i, 4); M = o.matrix_world
        for f in (-1, 1):
            for p, q in rune(i + 40): O.tube([tuple(M @ Vector((u * w * .24, f * w * .285, h * .12 + v * w * .30))) for u, v in (p, q)], .016, gr)
        lamp("setas", "POINT", (x - .1, y - .75, z(x, y) + 1.5), 9, (.10, .95, .80), .2)
    mark("claro", (1.5, 17.2, z(1.5, 17.2) + 1))
    # La luna, detrás de los árboles: contraluz y haces en la bruma
    lamp("luna", "SUN", (0, 0, 0), 1.1, (.62, .82, 1), .02, to=(-7.5, -40, -17)); lamp("luna", "SPOT", (13, 62, 36), 60000, (.60, .84, 1), .9, to=(1.0, 6, 0), spot=44, blend=.7); ambient("luna", (.10, .22, .27), .06)
    fog(.0115, (.86, .97, 1), .62, ((-45, -2.9, -3), (45, 72, 22))); cam((.35, -2.2, 1.35 + z(.35, -2.2)), (-.35, 10, 2.9 + z(0, 0)), 25)

# ---------- Piedras de castillo ----------
def crown(x, y, z, r, m, n=None, h=.9, t=.45):
    """Almenas en corona."""
    n = n or max(8, int(2 * math.pi * r / 1.5))
    for i in range(n): a = i / n * 2 * math.pi; O.box(x + math.cos(a) * (r - t / 2), y + math.sin(a) * (r - t / 2), z, t, 2 * math.pi * r / n * .58, h, m, rot=a, bevel=.04)
def window(x, y, z, a, w, h, m, frame, deep=.12):
    """Una ventana en arco apuntado, mirando hacia el ángulo a."""
    t = np.linspace(-1, 1, 13); arc = [(q * w / 2, h * .62 + float(ojiva(q * w / 2, w / 2)) * .9) for q in t]; pts = [(-w / 2, 0)] + arc + [(w / 2, 0)]; c, s = math.cos(a), math.sin(a); at = lambda u, v, d: (x + c * d - s * u, y + s * d + c * u, z + v)
    O.mesh([at(u, v, .02) for u, v in pts], [list(range(len(pts)))], m); O.tube([at(u, v, .03) for u, v in pts] + [at(-w / 2, 0, .03)], .09 * w + .02, frame); O.tube([at(0, 0, .05), at(0, h * .95, .05)], .03 * w + .01, frame); O.tube([at(-w / 2, h * .5, .05), at(w / 2, h * .5, .05)], .03 * w + .01, frame)
def tower(x, y, z, r, h, wallm, roofm, trim, lit, seed, roof=2.2, sides=None):
    """Una torre: talud, fuste, cornisa volada con ménsulas, almenas, tejado y ventanas."""
    R = rng(seed); lathe(x, y, [(r * 1.28, z - 6), (r * 1.18, z), (r, z + r * 1.1), (r * .97, z + h - r * .35), (r * 1.16, z + h), (r * 1.16, z + h + r * .32), (.01, z + h + r * .32)], wallm, "castle_wall_slates", .16, .16, 120, step=.22)
    n = int(2 * math.pi * r / .9); [O.box(x + math.cos(i / n * 6.2832) * r * 1.06, y + math.sin(i / n * 6.2832) * r * 1.06, z + h - r * .42, .36, .36, r * .42, trim, rot=i / n * 6.2832, bevel=.05) for i in range(n)]
    [O.torus(x, y, z + h * q, r * 1.0, .13, trim) for q in (.38, .70)]; crown(x, y, z + h + r * .3, r * 1.16, trim)
    if roof:
        H = r * roof; lathe(x, y, [(r * .98, z + h + r * .3), (r * .98, z + h + r * .62), (r * 1.2, z + h + r * .58), (r * .80, z + h + r * .58 + H * .30), (r * .36, z + h + r * .58 + H * .70), (.02, z + h + r * .58 + H)], roofm, "grey_roof_tiles", .22, .22, 72, step=.16)
        O.tube([(x, y, z + h + r * .5 + H), (x, y, z + h + r * .5 + H + 1.6)], .06, trim); O.ball(x, y, z + h + r * .58 + H + .5, .2, trim)
    for k in range(int(h / 3.4)):
        for a in ([-1.57 + d for d in (-.75, 0, .75)] if sides is None else sides):
            if R.random() < .72: q = a + R.uniform(-.12, .12); rr = r * (1.03 if k else 1.10); window(x + math.cos(q) * rr, y + math.sin(q) * rr, z + 3.0 + k * 3.4 + R.uniform(-.3, .3), q, .75, 1.9, lit[R.integers(len(lit))] if R.random() < .62 else lit[0], trim)
def curtain(a, b, z, h, wallm, trim):
    a, b = np.array(a, float), np.array(b, float); L = np.hypot(*(b - a)); d = (b - a) / L; n = np.array([d[1], -d[0]]); ang = math.atan2(d[1], d[0])
    for s in (-1, 1): wall(a + n * s, b + n * s, z - 6, z + h, wallm, "castle_wall_slates", .22, .16, .16, flip=s < 0)
    O.box(*((a + b) / 2), z + h - .1, L, 2.3, .3, trim, rot=ang, bevel=.05)
    for i in range(int(L / 1.6)): p = a + d * (i + .5) * 1.6 + n; O.box(*p, z + h + .15, .95, .4, 1.0, trim, rot=ang, bevel=.05); O.box(*(p + n * .1), z + h - .75, .3, .5, .7, trim, rot=ang, bevel=.05)
@scene(luna=1, ventanas=1, aurora=1)
def castillo():
    start("castillo"); W = pbr("castle_wall_slates", tint=(.62, .63, .66), sat=.45, noise=.45); T = pbr("rock_wall_10", box=.3, tint=(.52, .53, .55), sat=.3); RF = pbr("grey_roof_tiles", tint=(.30, .36, .46), sat=.6, rough=.8)
    lit = [glow("ventanas", c, k) for c, k in (((1, .55, .2), 9), ((1, .62, .28), 14), ((1, .48, .15), 5))]; cx, cy = 14, 150
    crag = lambda x, y: 13.5 * step(44, 20, np.hypot((x - cx), (y - cy) * 1.25) + fbm(x, y, .06, 4, 3) * 13) ** .8
    zf = lambda x, y: -2.5 + crag(x, y) * 1.12 + (fbm(x, y, .10, 5, 4, True) * 2.6) * step(.5, 7, crag(x, y)) * step(13.6, 9, crag(x, y)) + fbm(x, y, .5, 3, 6) * .35
    ground(cx - 60, cx + 60, 1000, cy - 52, cy + 45, 800, zf, pbr("rock_face_03", tint=(.55, .57, .60), sat=.4, noise=.4), "rock_face_03", .09, .9)
    cl = model("coastal_cliff_02", "1k"); dim("coastal_cliff_02", .75, .55); mn = model("mountainside", "1k"); dim("mountainside", .7, .4)
    for a, r, k, zz in ((-1.95, 25, .62, 1.8), (-1.2, 26, .6, 1.6), (-.5, 28, .6, 1), (-2.7, 27, .6, 1.2), (-1.6, 30, .42, -1.0), (-.9, 32, .4, -1), (-2.35, 32, .42, -1)): put(cl, (cx + math.cos(a) * r, cy + math.sin(a) * r * .8, zz - 1.5), math.degrees(a) + 90, k)
    # El castillo: torre del homenaje, patio y muralla
    zb = 11.6; tw = [(0, 2, 5.4, 33, 2.5), (-9, -3, 3.7, 21, 2.6), (9.5, -2, 3.9, 25, 2.6), (17.5, -7, 3.3, 14, 2.3), (-17.5, -7, 3.4, 13, 2.3), (4.5, -9, 2.3, 17, 3.0), (-4.6, 9, 3.0, 39, 3.2), (11.5, 9, 2.7, 31, 3.0), (-13, 6, 2.8, 23, 2.8), (22, 4, 3, 12, 2.2), (-22, 4, 3, 11, 2.2)]
    for i, (x, y, r, h, k) in enumerate(tw): tower(cx + x, cy + y, zb, r, h, W, RF, T, lit, i + 2, k)
    for a, b, h in (((-17.5, -7), (-7, -13), 8), ((-7, -13), (7, -13), 9), ((7, -13), (17.5, -7), 8), ((17.5, -7), (22, 4), 7), ((-17.5, -7), (-22, 4), 7), ((-9, -3), (0, 2), 15), ((0, 2), (9.5, -2), 17)): curtain((cx + a[0], cy + a[1]), (cx + b[0], cy + b[1]), zb, h, W, T)
    for s in (-1, 1): tower(cx + s * 3.6, cy - 13.5, zb, 2.1, 11.5, W, RF, T, lit, 40 + s, 2.0)
    window(cx, cy - 14.2, zb - .5, -1.57, 3.4, 5.6, lit[2], T)
    O.box(cx, cy - 1, zb, 12, 10, 21, W, bevel=.1); [O.mesh([(cx - 6.6, cy - 6.4, zb + 21), (cx + 6.6, cy - 6.4, zb + 21), (cx + 6.6, cy - 1, zb + 28), (cx - 6.6, cy - 1, zb + 28)], [(0, 1, 2, 3)], pbr("grey_roof_tiles", box=.25, tint=(.30, .36, .46), sat=.6))]
    for k in range(5): window(cx - 4.6 + k * 2.3, cy - 6.05, zb + 14.2, -1.57, 1.2, 4.2, lit[1], T)
    lamp("ventanas", "POINT", (cx, cy - 18, zb + 3), 2600, (1, .55, .22), .6); [lamp("ventanas", "POINT", (cx + x, cy - 15.6, zb + 4), 900, (1, .5, .2), .3) for x in (-7, 7, -15, 15)]
    # El puente hasta la orilla
    for i in range(6): x = cx + 30 + i * 13; O.box(x, cy - 6, -3, 2.6, 3.2, 11.2, W, bevel=.2); t = np.linspace(-1, 1, 15); O.mesh([(x + 6.5 + 6.5 * (q + 0), cy - 6 + d, 3.2 + 3.2 * math.sqrt(max(0, 1 - q * q))) for q in t for d in (-1.5, 1.5)] + [(x + 6.5 + 6.5 * q, cy - 6 + d, 8.2) for q in t for d in (-1.5, 1.5)], [f for j in range(14) for f in ((2 * j, 2 * j + 2, 2 * j + 3, 2 * j + 1), (2 * j, 30 + 2 * j, 32 + 2 * j, 2 * j + 2), (2 * j + 1, 2 * j + 3, 33 + 2 * j, 31 + 2 * j), (30 + 2 * j, 31 + 2 * j, 33 + 2 * j, 32 + 2 * j))], W); [O.box(x + 6.5, cy - 6 + d, 8.2, 13, .35, .8, T, bevel=.05) for d in (-1.5, 1.5)]
    # Montañas al fondo y orillas con abetos
    snow = lambda x, y: np.maximum(0, fbm(x, y, .0021, 6, 11, True) + .32) ** 1.5 * 215 * step(380, 900, y) - 8
    ground(-1700, 1700, 1100, 360, 2300, 700, snow, pbr("aerial_rocks_02", tint=(.55, .60, .70), sat=.3), "aerial_rocks_02", .004, 14)
    side = lambda x, y: -3 + 16 * step(62, 190, np.abs(x - 10) + fbm(x, y, .02, 4, 21) * 40 + (y - 150) * .10) + 13 * step(215, 330, y + fbm(x, y, .02, 3, 9) * 30) + fbm(x, y, .06, 4, 2) * 2.2
    ground(-420, 440, 900, 40, 380, 500, side, pbr("aerial_grass_rock", tint=(.36, .42, .42), sat=.4), "aerial_grass_rock", .05, 1.2)
    fir = model("fir_tree_01", "1k", pick=lambda n: "_b_" in n); dim("fir_tree_01", .6, .7); hh = lambda x, y: float(side(np.array([x]), np.array([y]))[0]); R = rng(5)
    for x, y in scatter(900, -270, 300, 60, 330, 4, lambda x, y: hh(x, y) > 1.2): put(fir, (x, y, hh(x, y) - .3), R.uniform(0, 360), h=R.uniform(9, 19), tilt=(R.uniform(-3, 3), R.uniform(-3, 3)))
    rk = model("rock_moss_set_01", "1k", each=True); dim("rock_moss_set_01", .6, .5)
    for x, y, k in ((-9.5, 14, 1.6), (-7.2, 12.4, .9), (-12, 17, 2.2), (9.6, 13, 1.5), (12.4, 16, 2.0), (7.4, 11.6, .7), (-5.6, 11.4, .45), (15, 21, 1.6)): put(rk[int(x * x) % 6], (x, y, -.35 * k), x * 50 % 360, k)
    for k in range(60): x, y = R.choice([-1, 1]) * R.uniform(5.5, 15), R.uniform(10.6, 22); put(rk[k % 6], (x, y, -.12), R.uniform(0, 360), R.uniform(.08, .32))
    mirror(0, (-900, -40, 900, 900)); lamp("luna", "SUN", (0, 0, 0), 3.4, (.62, .76, 1), .015, to=(-.80, -.18, -.52)); ambient("luna", (.11, .18, .34), .7); lamp("aurora", "AREA", (-60, 240, 330), 2.4e5, (.14, 1, .62), 420, to=(0, 120, 0)); ambient("aurora", (.02, .15, .10), .35)
    cam((0, 0, 3.2), (.2, 100, 18.8), 30); mark("puente", (cx, cy - 14, zb)); mark("torre", (cx, cy, zb + 50))

def seen(u, v, d):
    """El punto del mundo que se ve en (u, v) a d metros."""
    c = S.cam; k = 36 / c.data.lens; return tuple(c.matrix_world @ Vector(((u - .5) * k * d, (v - .5) * k * 9 / 16 * d, -d)))

# ---------- Faro ----------
@scene(gris=1, rayo=.6, faro=1)
def tormenta():
    start("tormenta"); fx, fy = 27, 96; R = rng(2)
    cr = lambda x, y: step(31, 6, np.hypot((x - fx) * .82, (y - fy) * 1.0) + fbm(x, y, .07, 4, 3) * 15); zf = lambda x, y: -9 + 17.5 * cr(x, y) ** .7 + fbm(x, y, .13, 5, 4, True) * 4.2 * step(.02, .4, cr(x, y)) * step(1.05, .75, cr(x, y)) + fbm(x, y, .6, 3, 6) * .3
    rock = pbr("rock_face_03", tint=(.27, .28, .30), sat=.3, rough=.85, noise=.5, wet=.15); ground(fx - 45, fx + 45, 900, fy - 40, fy + 40, 800, zf, rock, "rock_face_03", .10, .45); S.masks["roca"] = []
    b = model("namaqualand_cliff_01", "1k"); dim("namaqualand_cliff_01", .38, .3); q = model("rock_moss_set_01", "1k", each=True); dim("rock_moss_set_01", .4, .3)
    for x, y, z, k in ((fx - 27, fy - 12, -5, 1.6), (fx - 18, fy - 27, -4, 1.3), (fx + 4, fy - 32, -4.2, 1.2), (fx - 9, fy - 30, -3.4, .8), (fx + 24, fy - 25, -4, 1.5)): put(b, (x, y, z), x * 41 % 360, k, tilt=(8, -6))
    c = model("coastal_cliff_02", "2k"); dim("coastal_cliff_02", .42, .4)
    for x, y, z, a, k in ((-27, -8, -5.5, -48, .8), (-19, -17, -4.2, -26, .9), (-8, -22, -3.6, -8, .95), (4, -23.5, -3.8, 6, .95), (15.5, -20, -4.4, 24, .9), (26, -11, -5.6, 48, .85)): put(c, (fx + x, fy + y, z), a, k)
    z0 = float(zf(np.array([fx]), np.array([fy]))[0]) - .6; H = 24; w, rd, tr = pbr("white_plaster_rough_01", tint=(.80, .79, .76), sat=.5, noise=.35), pbr("white_plaster_rough_01", tint=(.52, .09, .06), sat=.6, noise=.35), pbr("rock_wall_10", box=.5, tint=(.5, .5, .5), sat=.3); iron = pbr("rusty_metal_04", box=1.2, tint=(.10, .10, .11), rough=.7)
    rad = lambda t: 3.5 - 1.35 * t ** .8; [lathe(fx, fy, [(rad(i / 6), z0 + H * i / 6), (rad((i + 1) / 6), z0 + H * (i + 1) / 6)], rd if i % 2 else w, "white_plaster_rough_01", .3, .05, 120, step=.12) for i in range(6)]
    lathe(fx, fy, [(4.6, z0 - 3), (4.4, z0 + .6), (3.6, z0 + 1.0)], tr, None); lathe(fx, fy, [(2.1, z0 + H - .8), (3.0, z0 + H), (3.0, z0 + H + .3), (.1, z0 + H + .3)], tr, None); zt = z0 + H + .3
    for i in range(20): a = i / 20 * 6.2832; O.tube([(fx + math.cos(a) * 2.85, fy + math.sin(a) * 2.85, zt), (fx + math.cos(a) * 2.85, fy + math.sin(a) * 2.85, zt + 1.1)], .035, iron)
    [O.torus(fx, fy, zt + k, 2.85, .035, iron) for k in (.55, 1.1)]; lathe(fx, fy, [(1.65, zt), (1.65, zt + .8), (.1, zt + .8)], w, None)
    for i in range(8): a = i / 8 * 6.2832 + .2; O.tube([(fx + math.cos(a) * 1.6, fy + math.sin(a) * 1.6, zt + .8), (fx + math.cos(a) * 1.6, fy + math.sin(a) * 1.6, zt + 3.3)], .06, iron)
    [O.torus(fx, fy, zt + k, 1.62, .06, iron) for k in (.8, 2.05, 3.3)]; lathe(fx, fy, [(1.95, zt + 3.25), (1.85, zt + 3.45), (1.3, zt + 4.2), (.45, zt + 4.75), (.18, zt + 4.9), (.18, zt + 5.3), (.02, zt + 5.5)], iron, None); O.tube([(fx, fy, zt + 5.3), (fx, fy, zt + 7.2)], .04, iron); O.ball(fx, fy, zt + 2.0, .5, glow("faro", (1, .78, .42), 60), (1, 1, 1.4))
    lamp("faro", "POINT", (fx, fy, zt + 2.0), 5200, (1, .76, .42), .5); mark("lente", (fx, fy, zt + 2.0)); lit = [glow("faro", (1, .56, .2), k) for k in (10, 6)]
    for i, k in enumerate((.18, .45, .72)): window(fx + math.cos(-1.9 + i * .35) * rad(k) * 1.0, fy + math.sin(-1.9 + i * .35) * rad(k) * 1.0, z0 + H * k, -1.9 + i * .35, .9, 1.7, lit[i % 2], tr)
    # La casa del farero
    hx, hy = fx - 9.5, fy - 8.5; hz = float(zf(np.array([hx]), np.array([hy]))[0]) - .8; O.box(hx, hy, hz - 2, 7.6, 5.4, 5.6, w, rot=.18, bevel=.06); c, sn = math.cos(.18), math.sin(.18); at = lambda u, v, z: (hx + c * u - sn * v, hy + sn * u + c * v, hz + z)
    O.mesh([at(u, v, z) for u in (-4.2, 4.2) for v, z in ((-3.1, 3.3), (0, 6.3), (3.1, 3.3))], [(0, 1, 4, 3), (1, 2, 5, 4), (0, 2, 1), (3, 4, 5)], pbr("grey_roof_tiles", box=.35, tint=(.4, .42, .46), sat=.5)); O.mesh([at(u, v, z) for u in (-3.8, 3.8) for v, z in ((-2.7, 3.5), (0, 6.0), (2.7, 3.5))], [(0, 2, 1), (3, 4, 5)], w); O.box(*at(2.4, .4, 4.3)[:2], hz + 4.3, .9, .9, 2.6, tr, rot=.18, bevel=.05)
    for u in (-2.2, .2, 2.4): window(*at(u, -2.72, .9), .18 - 1.5708, .95, 1.5, lit[0], tr); lamp("faro", "POINT", at(u, -3.9, 1.3), 60, (1, .55, .2), .2)
    lamp("gris", "AREA", (0, 40, 120), 90000, (.60, .72, .88), 120, to=(20, 90, 0)); ambient("gris", (.30, .38, .48), .09); lamp("rayo", "SUN", (0, 0, 0), 9, (.72, .80, 1), .02, to=(.75, .25, -.55)); ambient("rayo", (.5, .6, .9), .18)
    cam((0, 0, 6.5), (3.5, 100, 15.5), 30); mark("roca", (fx, fy, 0)); mark("barco", (-21, 100, 1))
@scene(gris=1, rayo=.6, faroles=1)
def barco():
    """El barco de la tormenta, aparte y con el fondo transparente: así cabecea de verdad."""
    start("barco"); m = model("dutch_ship_large_01", "2k"); dim("dutch_ship_large_01", .62, .7); put(m, (-21, 100, -2.6), 152); S.alpha = True
    lamp("gris", "AREA", (0, 40, 120), 90000, (.60, .72, .88), 120, to=(20, 90, 0)); ambient("gris", (.30, .38, .48), .09); lamp("rayo", "SUN", (0, 0, 0), 9, (.72, .80, 1), .02, to=(.75, .25, -.55)); ambient("rayo", (.5, .6, .9), .18)
    cam((0, 0, 6.5), (-21, 100, 13), 61); bpy.context.view_layer.update()
    for x, y, z in ((-6.6, 103.4, 9.7), (-17.26, 98.0, 8.7), (-26.45, 96.07, 11.68)): lamp("faroles", "POINT", (x, y, z), 420, (1, .56, .2), .12); O.ball(x, y, z, .24, glow("faroles", (1, .6, .24), 40)); mark("farol", (x, y, z))

# ---------- Portal ----------
@scene(portal=1, cielo=1)
def portal():
    start("portal"); st, fl, w = pbr("rock_wall_10", box=.42, tint=(.50, .48, .50), sat=.35, noise=.35), pbr("monastery_stone_floor", tint=(.44, .43, .46), sat=.4, rough=.6, wet=.6, noise=.3), pbr("castle_brick_07", tint=(.5, .48, .5), sat=.4, noise=.4); R = rng(6); px, py, pz, r = 1.1, 13.5, 4.15, 2.9
    hole = lambda x, y: step(9.6, 15.5, np.hypot(x - px, (y - 9) * .8) + fbm(x, y, .3, 4, 2) * 3); zf = lambda x, y: fbm(x, y, .35, 4, 3) * .10 - hole(x, y) * 9
    ground(-17, 19, 1500, -4, 26, 1300, zf, fl, "monastery_stone_floor", .28, .09)
    for k in range(3): lathe(px, py, [(5.4 - k * .75, 0), (5.4 - k * .75, .24 * (k + 1)), (.1, .24 * (k + 1))], st, "rock_wall_10", .4, .03, 180)
    gl, gr = glow("portal", (.42, .30, 1), 26), glow("portal", (.30, .62, 1), 22); n = 21
    for i in range(n):
        a = (i + .5) / n * 2 * math.pi - math.pi / 2; big = i % 3 == 1; rr = r + .42 + (.05 if big else 0); W, D, L = (.86 if big else .74), (1.0 if big else .86), 2 * math.pi * rr / n * .955
        if i in (13,): continue
        o = O.box(0, 0, 0, L, D, W, st, bevel=.045); o.matrix_world = Matrix.Translation((px + math.cos(a) * rr, py, pz + math.sin(a) * rr)) @ Matrix.Rotation(-(a - math.pi / 2), 4, "Y") @ Matrix.Rotation(R.uniform(-.02, .02), 4, "X"); O.rough(o, .03, .35, i, 4); M = o.matrix_world
        for p, q in rune(i + 4): O.tube([tuple(M @ Vector((u * .17, -D / 2 - .012, v * .22))) for u, v in (p, q)], .017, gr if big else gl)
        if big: s = O.mesh([(-.2, 0, 0), (.2, 0, 0), (0, 0, .62)], [(0, 1, 2)], st); so = s.modifiers.new("s", "SOLIDIFY"); so.thickness = .3; s.matrix_world = M @ Matrix.Translation((0, 0, W / 2 - .02))
    # Los basamentos que lo sujetan, columnas rotas y guardianes
    for s in (-1, 1): O.rough(O.box(px + s * 2.55, py, .7, 1.7, 1.7, 1.25, st, bevel=.07), .05, .5, 5 + s); O.rough(O.box(px + s * 3.1, py, 1.9, 1.2, 1.35, 1.0, st, bevel=.07), .05, .5, 8 + s); put(model("gothic_statue"), (px + s * 5.7, py - 2.4, .02), -s * 24, h=3.1); O.box(px + s * 5.7, py - 2.4, -.5, 2.1, 2.1, .56, st, bevel=.05)
    dim("gothic_statue", .5, .3)
    fl8 = lambda T, z: 1 + .035 * np.cos(T * 16)
    for x, y, h in ((-6.4, 9.6, 6.4), (8.8, 10.2, 4.1), (-7.8, 15.8, 7.6), (10.6, 16.4, 7.4), (-5.2, 20.5, 5.0), (8.0, 21, 6.6)):
        lathe(x, y, [(.95, -.2), (.95, .3), (.8, .42), (.66, .55), (.60, h * .5), (.56, h), (.3, h + .12), (.01, h - .05)], st, "rock_wall_10", .4, .09, 128, fl8)
        if h > 6.5: O.rough(O.box(x, y, h - .1, 1.6, 1.6, .55, st, bevel=.08), .06, .5, 3)
    for x, y, a in ((-3.6, 6.4, 24), (5.9, 6.7, -58)): c = O.rough(O.cyl(0, 0, 0, .56, 1.5, st, .54, bevel=.05), .05, .4, 7, 3); c.matrix_world = Matrix.Translation((x, y, .5)) @ Matrix.Rotation(math.radians(a), 4, "Z") @ Matrix.Rotation(math.radians(88), 4, "X")
    rk = model("rock_moss_set_02", each=True) + model("rock_moss_set_01", each=True); dim(["rock_moss_set_02", "rock_moss_set_01"], .55, .35); keep = lambda x, y: np.hypot(x - px, y - py) > 5.5 and abs(x - .4) > 1.4; sow(rk, scatter(70, -12, 14, 2.4, 22, 4, keep), zf, (.10, .55), 4, .05); sow(model("grass_medium_01", each=True), scatter(170, -11, 13, 1.4, 20, 6, keep), zf, (.35, .8), 6, .02); dim("grass_medium_01", .55, .6)
    # Montañas al otro lado del precipicio
    ground(-900, 900, 900, 130, 1300, 600, lambda x, y: np.maximum(0, fbm(x, y, .0032, 6, 31, True) + .36) ** 1.5 * 170 - 60, pbr("aerial_rocks_02", tint=(.42, .42, .55), sat=.3), None, .006)
    # Rocas que flotan: se ven aparte, para que se muevan
    bo = model("namaqualand_boulder_04"); dim("namaqualand_boulder_04", .45, .3); S.floaters = []
    for i, (x, y, z, h) in enumerate(((-3.6, 11.5, 5.7, 1.0), (5.9, 12.3, 6.1, 1.15), (-2.2, 14.5, 8.2, .75), (4.6, 15, 8.3, .62), (-5.4, 13.5, 7.6, .55), (7.6, 14, 4.2, .6), (1.0, 12.6, 8.35, .42), (-5.9, 10.6, 5.3, .42), (6.4, 10.6, 8.0, .4))): S.floaters.append(put(bo, (x, y, z - h / 2), i * 67, h=h, tilt=(i * 37 % 90, i * 53 % 80))); mark("flota", (x, y, z), h)
    lamp("portal", "AREA", (px, py - .35, pz), 1500, (.46, .32, 1), 4.6, to=(px, 0, pz - 2.2)); lamp("portal", "AREA", (px, py + .35, pz), 1000, (.40, .40, 1), 4.6, to=(px, 30, pz)); lamp("portal", "POINT", (px, py - 1.5, pz), 700, (.62, .42, 1), 1.6)
    lamp("cielo", "SUN", (0, 0, 0), 1.5, (.60, .66, 1), .03, to=(.62, -.35, -.52)); lamp("cielo", "SUN", (0, 0, 0), .6, (1, .50, .42), .1, to=(-.7, .1, -.22)); ambient("cielo", (.17, .16, .34), .75)
    cam((.2, -1.7, 1.75), (.15, 13.5, 4.25), 27); mark("centro", (px, py, pz), r)

# ---------- Taberna ----------
def pintado(name, im, rough=.9):
    """Un material a partir de un dibujo hecho aquí."""
    p = os.path.join(O.CACHE, name + ".png"); im.save(p); m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]; t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(p); nt.links.new(t.outputs[0], b.inputs["Base Color"]); b.inputs["Roughness"].default_value = rough; b.inputs["Specular IOR Level"].default_value = .2; return m
def mapa():
    """El mapa de la mesa: costa, montes, bosques, camino y rosa de los vientos, a tinta sobre pergamino."""
    from PIL import ImageDraw
    W, H_ = 2000, 1400; x, y = np.meshgrid(np.arange(W), np.arange(H_)); q = fbm(x, y, .0026, 6, 71) + .22 - .9 * ((x / W - .5) ** 2 * 1.5 + (y / H_ - .5) ** 2 * 2); st_ = .5 + .5 * fbm(x, y, .006, 5, 72); fine = fbm(x, y, .06, 3, 73); e = np.minimum(np.minimum(x, W - x) / W, np.minimum(y, H_ - y) / H_)
    c = np.array((226, 190, 132.))[None, None] * (.80 + .20 * st_ + .05 * fine - .38 * np.exp(-e * 26))[..., None]; sea = q < 0; c[sea] *= (.86, .92, .94); lines = (np.abs(q) < .004) * .85 + (sea & (np.abs(((-q) * 34) % 1 - .5) < .06) & (q > -.09)) * .45; c *= 1 - lines[..., None] * np.array((.72, .80, .86)); im = Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im); R = rng(74); ink = (72, 42, 24); land = lambda a, b: 60 < a < W - 60 and 60 < b < H_ - 60 and q[int(b), int(a)] > .06
    for _ in range(420):
        a, b = R.uniform(80, W - 80), R.uniform(80, H_ - 80)
        if not land(a, b): continue
        if fbm(np.array([a]), np.array([b]), .0035, 2, 75)[0] > .12: k = R.uniform(26, 46); d.polygon([(a - k, b), (a, b - k * 1.3), (a + k, b)], fill=(196, 158, 106)); d.line([(a - k, b), (a, b - k * 1.3), (a + k, b)], fill=ink, width=5); [d.line([(a + j * k * .22, b - k * (1.15 - j * .3)), (a + j * k * .26 + 5, b - 4)], fill=ink, width=2) for j in (1, 2, 3)]
        elif fbm(np.array([a]), np.array([b]), .0045, 2, 76)[0] > .10: d.ellipse([a - 12, b - 32, a + 12, b - 6], outline=ink, fill=(150, 140, 86), width=3); d.line([(a, b - 6), (a, b + 4)], fill=ink, width=3)
    pts = [(420 + i * 115, 900 - 260 * math.sin(i * .5) + 60 * math.sin(i * 1.7)) for i in range(11)]; pts = [(np.interp(k, range(11), [p[0] for p in pts]), np.interp(k, range(11), [p[1] for p in pts])) for k in np.linspace(0, 10, 90)]
    for i in range(0, 88, 2): d.line([pts[i], pts[i + 1]], fill=(150, 26, 18), width=9)
    a, b = pts[-1]; d.line([(a - 34, b - 34), (a + 34, b + 34)], fill=(160, 22, 16), width=16); d.line([(a - 34, b + 34), (a + 34, b - 34)], fill=(160, 22, 16), width=16); a, b = 1720, 1130; [d.polygon([(a + math.cos(t) * L, b + math.sin(t) * L), (a + math.cos(t + .4) * 26, b + math.sin(t + .4) * 26), (a, b), (a + math.cos(t - .4) * 26, b + math.sin(t - .4) * 26)], outline=ink, fill=(200, 160, 104)) for t, L in [(k * math.pi / 4, 150 if k % 2 == 0 else 90) for k in range(8)]]; d.ellipse([a - 105, b - 105, a + 105, b + 105], outline=ink, width=4)
    d.rectangle([34, 34, W - 35, H_ - 35], outline=ink, width=6); d.rectangle([52, 52, W - 53, H_ - 53], outline=ink, width=2); return im
def tapiz():
    from PIL import ImageDraw
    W, H_ = 700, 1300; im = Image.new("RGB", (W, H_), (92, 14, 14)); d = ImageDraw.Draw(im); g = (176, 122, 40); d.rectangle([26, 0, W - 27, H_], outline=g, width=18); d.rectangle([62, 0, W - 63, H_], outline=(60, 8, 8), width=10)
    for k in range(3): d.line([(80, 980 + k * 80), (W / 2, 860 + k * 80), (W - 80, 980 + k * 80)], fill=g, width=26)
    cx, cy = W / 2, 440; d.ellipse([cx - 190, cy - 190, cx + 190, cy + 190], outline=g, width=20); [d.polygon([(cx + math.cos(t) * 165, cy + math.sin(t) * 165), (cx + math.cos(t + .39) * 62, cy + math.sin(t + .39) * 62), (cx, cy), (cx + math.cos(t - .39) * 62, cy + math.sin(t - .39) * 62)], fill=g) for t in [k * math.pi / 4 + math.pi / 2 for k in range(8)]]
    a = np.asarray(im).astype(float); y, x = np.mgrid[0:H_, 0:W]; a *= (.86 + .14 * ((x // 3 + y // 3) % 2) + .10 * fbm(x, y, .012, 4, 77))[..., None]; return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
def jarra(iron):
    """Una jarra de madera con aros de hierro y su espuma, lista para repetir."""
    w = pbr("rough_wood", box=5, tint=(.46, .28, .16), rough=.7); duelas = lambda T, z: 1 - .05 * np.exp(-((((T / (2 * np.pi) * 12) % 1) - .5) / .06) ** 2); obs = [lathe(0, 0, [(.01, 0), (.068, 0), (.072, .01), (.062, .17), (.054, .17), (.054, .13), (.001, .13)], w, None, n=144, flute=duelas, step=.01)] + [lathe(0, 0, [(a, z), (a + .003, z), (a + .003, z + .016), (a, z + .016)], iron, None, n=64, step=.01) for a, z in ((.0715, .022), (.0655, .118))]
    obs.append(lathe(0, 0, [(.053, .145), (.050, .166), (.030, .176), (.001, .178)], O.mat(None, tint=(.86, .78, .62), rough=.8), None, n=48, step=.006)); O.rough(obs[-1], .012, .02, 3, 1); obs.append(O.tube([(.060, 0, .145), (.098, 0, .142), (.112, 0, .115), (.110, 0, .070), (.092, 0, .042), (.066, 0, .040)], .0085, w)); col = bpy.data.collections.new("jarra")
    for o in obs: bpy.context.collection.objects.unlink(o); col.objects.link(o)
    return {"col": col, "size": (.18, .14, .18)}
@scene(hoguera=1, velas=1, noche=1)
def taberna():
    start("taberna"); R = rng(9); x0, x1, y0, y1, H = -5.6, 6.4, -5, 5.6, 3.7; hx = 1.75
    fl = pbr("old_wooden_floor_01", tint=(.62, .5, .42), rough=.75, noise=.25); wd, dk = pbr("rough_wood", box=.8, tint=(.42, .27, .18), rough=.85), pbr("weathered_brown_planks", box=.7, tint=(.34, .23, .16), rough=.85); pl, st = pbr("white_plaster_rough_01", tint=(.62, .52, .40), noise=.4), pbr("medieval_blocks_03", tint=(.55, .50, .46), sat=.6, noise=.3)
    x, y = grid(x0, x1, 700, y0, y1, 700); surf(np.stack([x, y, x * 0], -1), np.stack([x, y], -1) * .36, fl, "old_wooden_floor_01", .025); wall((x0, y1), (x1, y1), 0, H, pl, "white_plaster_rough_01", .02, .4, .05, flip=True); wall((x0, y0), (x0, y1), 0, H, pl, "white_plaster_rough_01", .03, .4, .05, flip=True); wall((x1, y0), (x1, y1), 0, H, pl, "white_plaster_rough_01", .03, .4, .05)
    O.box((x0 + x1) / 2, (y0 + y1) / 2, H + .22, x1 - x0, y1 - y0, .05, dk, bevel=0); [O.rough(O.box(x0 + .5 + i * 1.32, (y0 + y1) / 2, H - .06, .24, y1 - y0, .3, wd, bevel=.02), .02, .4, i, 4) for i in range(10)]; O.rough(O.box((x0 + x1) / 2, 1.4, H - .42, x1 - x0, .36, .38, wd, bevel=.03), .025, .5, 3, 4)
    for xx in (x0 + .12, -3.4, -.9, 4.4, x1 - .12): O.rough(O.box(xx, y1 - .08, 0, .22, .2, H, wd, bevel=.02), .02, .4, int(xx * 7) % 9, 4)
    for z in (.02, 1.15, 3.35): [O.box((a + b) / 2, y1 - .07, z, b - a, .17, .2, wd, bevel=.02) for a, b in ((x0, -.15), (3.65, x1))]
    for xx in (x0 + .2, x1 - .2): O.rough(O.cyl(xx + (1.8 if xx < 0 else -1.5), 1.4, 0, .15, H, wd, .13), .02, .4, 4)
    # La chimenea: arco de piedra, campana y repisa
    def stones(x, y, z, w, d, h, sd): O.rough(O.box(x, y, z, w, d, h, st, bevel=.035), .028, .28, sd, 4)
    for s in (-1, 1):
        for k in range(5): stones(hx + s * (1.38 + .03 * (k % 2)), y1 - .55, k * .335, .52 + .06 * (k % 2), 1.0, .33, k + s * 3)
    n = 11
    for i in range(n): a = math.pi * (i + .5) / n; o = O.box(0, 0, 0, .43, .96, .44, st, bevel=.03); o.matrix_world = Matrix.Translation((hx + math.cos(a) * 1.36, y1 - .56, 1.62 + math.sin(a) * .62)) @ Matrix.Rotation(-(a - math.pi / 2) * .8, 4, "Y"); O.rough(o, .025, .28, i + 20, 4)
    P = []; zz = np.linspace(2.45, H + .2, 60); u = np.linspace(-1, 1, 120); U, Z = np.meshgrid(u, zz, indexing="ij"); t = (Z - 2.45) / 1.45; surf(np.stack([hx + U * (1.62 - .5 * t), y1 - 1.0 + .45 * t + 0 * U, Z], -1), np.stack([hx + U * 1.5, Z], -1) * .5, st, "medieval_blocks_03", .07)
    for s in (-1, 1): D, Z2 = np.meshgrid(np.linspace(0, 1, 30), zz, indexing="ij"); t = (Z2 - 2.45) / 1.45; surf(np.stack([hx + s * (1.62 - .5 * t), y1 - 1.0 + .45 * t + D * (1 - .45 * t), Z2], -1)[::s], np.stack([D, Z2], -1)[::s] * .5, st, "medieval_blocks_03", .05)
    O.rough(O.box(hx, y1 - .72, 2.36, 3.9, .78, .17, wd, bevel=.03), .02, .4, 2, 4); soot = pbr("castle_brick_07", tint=(.045, .038, .034), sat=.3); O.box(hx, y1 - .02, 0, 2.5, .1, 2.4, soot); [O.box(hx + s * 1.14, y1 - .5, 0, .06, 1, 2.2, soot) for s in (-1, 1)]; O.rough(O.box(hx, y1 - .75, 0, 3.6, 1.5, .11, st, bevel=.03), .015, .4, 5, 4)
    log = pbr("bark_brown_02", box=1.4, tint=(.09, .06, .045)); ember = glow("hoguera", (1, .20, .03), 26, (.02, .01, .01))
    for k, (dx, dy, z, a, L, r) in enumerate(((-.1, -.42, .2, .1, 1.25, .11), (.1, -.62, .2, -.12, 1.15, .1), (0, -.5, .38, .35, 1.0, .09), (-.05, -.55, .5, -.4, .8, .075))): O.rough(O.cyl(hx + dx, y1 + dy, z, r, L, log, r * .9, rot=(0, math.pi / 2, a), smooth=True), .03, .15, k, 3)
    for _ in range(70): O.ball(hx + R.normal(0, .33), y1 - .55 + R.normal(0, .13), .13 + abs(R.normal(0, .035)), R.uniform(.018, .05), ember if R.random() < .7 else log, (1.2, 1, .7))
    iron = pbr("rusty_metal_04", box=3, tint=(.12, .11, .11), rough=.7); [O.tube([(hx + s * .62, y1 - .95, .1), (hx + s * .62, y1 - .95, .62), (hx + s * .62, y1 - .95, .66)], .022, iron) for s in (-1, 1)]; O.tube([(hx + .95, y1 - .5, 1.5), (hx + .3, y1 - .62, 1.56), (hx + .3, y1 - .62, 1.38)], .016, iron); lathe(hx + .3, y1 - .62, [(.02, .92), (.14, .94), (.19, 1.05), (.18, 1.17), (.15, 1.22), (.165, 1.24)], iron, None, n=48, step=.02)
    mark("fuego", (hx, y1 - .62, .2)); lamp("hoguera", "POINT", (hx - .15, y1 - .85, .75), 250, (1, .47, .15), .26); lamp("hoguera", "POINT", (hx + .2, y1 - .95, .42), 150, (1, .38, .10), .2)
    # Trofeos y cacharros sobre la repisa y la pared
    put(model("bull_head"), (hx, y1 - .92, 2.53), 0, h=.78); dim("bull_head", .9); sh = model("kite_shield"); [put(sh, (xx, y1 - .2, 1.75), 0, h=1.0, tilt=(84 if sh["size"][2] < .4 else 6, 0)) for xx in (5.2,)]; u, v = grid(-1, 1, 90, 0, 1, 170); surf(np.stack([-2.2 + u * .42, y1 - .24 + .035 * np.sin(u * 9 + 1.4 * v) * (.3 + v) - .02 * v, 3.12 - v * 1.62 - .10 * (1 - np.abs(u)) * step(.85, 1, v)], -1), np.stack([(u + 1) / 2, 1 - v], -1), pintado("tapiz", tapiz())); O.tube([(-2.68, y1 - .24, 3.12), (-1.72, y1 - .24, 3.12)], .017, iron)
    vs = [model(n) for n in ("brass_vase_01", "brass_pot_01", "wine_bottles_01", "brass_goblets", "wine_bottles_01")]; vs[2] = jarra(iron); [put(vs[k], (hx + dx, y1 - .8, 2.53), k * 70, h=h) for k, dx, h in ((0, -1.55, .34), (2, -1.15, .27), (1, 1.2, .22), (4, 1.6, .30))]
    # Barriles y estantes
    br = model("wine_barrel_01"); [put(br, (x, y, z), a, h=.98, tilt=t) for x, y, z, a, t in ((5.5, 4.7, 0, 20, (0, 0)), (4.55, 4.85, 0, 70, (0, 0)), (5.7, 3.7, 0, 130, (0, 0)), (5.1, 4.75, .98, 40, (0, 0)))]; put(model("wooden_bucket_01"), (3.95, 4.1, 0), 30, h=.36)
    for z in (1.75, 2.35): O.box(-4.5, y1 - .25, z, 1.7, .34, .05, dk, bevel=.01); [put(vs[R.integers(5)], (-5.2 + k * .3, y1 - .27, z + .05), R.uniform(0, 360), h=R.uniform(.18, .34)) for k in range(6)]
    # La ventana de la noche
    O.box(-2.2, y1 - .03, 1.5, .01, .01, .01, dk); wx = x0 + .03; O.box(wx, 2.6, 1.25, .05, 1.5, 1.5, glow("noche", (.32, .50, 1), 1.6, (.01, .01, .02)), bevel=0); [O.box(wx + .06, 2.6 + d, 1.2, .07, .06, 1.6, wd, bevel=.01) for d in (-.78, -.39, 0, .39, .78)]; [O.box(wx + .06, 2.6, 1.2 + k * .52, .07, 1.6, .06, wd, bevel=.01) for k in range(4)]; lamp("noche", "AREA", (wx + .2, 2.6, 2), 60, (.36, .54, 1), 1.4, to=(2, 1.6, .5)); ambient("noche", (.10, .12, .2), .05)
    # Mesas: la grande, en primer término, y otras al fondo
    tb = model("WoodenTable_01"); ch = model("WoodenChair_01"); rt = model("round_wooden_table_01"); stl = model("wooden_stool_01"); cd = model("brass_candleholders", each=True); cd = sorted(cd, key=lambda m: m["size"][2])
    def flame(x, y, z, e=9): mark("vela", (x, y, z)); lamp("velas", "POINT", (x, y, z + .03), e, (1, .56, .22), .018)
    def candle(x, y, z, h, r=.028): wax = O.mat(None, tint=(.82, .74, .58), rough=.45); lathe(x, y, [(r * 1.5, z), (r * 1.25, z + .012), (r, z + .03), (r * .97, z + h), (r * .6, z + h - .006), (.001, z + h - .008)], wax, None, n=32, step=.02); O.tube([(x, y, z + h - .01), (x + .003, y, z + h + .018)], .0022, iron); flame(x, y, z + h + .014)
    for x, y, a in ((-3.5, 3.6, 10), (4.4, 1.9, -30)):
        put(rt, (x, y, 0), a, h=.78); [put(stl, (x + math.cos(q) * .95, y + math.sin(q) * .95, 0), q * 57, h=.48) for q in (a, a + 2, a + 4.1)]; candle(x, y, .79, .15); put(vs[3], (x + .22, y - .16, .78), a, h=.17); put(vs[2], (x - .25, y + .1, .78), a, h=.25)
    # El tablero grande, con el mapa y las jarras
    ty, tz = -1.75, .80
    for i in range(5): O.rough(O.box(-.45, ty - .5 + i * .27, tz - .07, 4.4, .262, .07, dk, bevel=.012), .012, .3, i + 30, 5)
    par = O.mat(None, tint=(.62, .48, .30), rough=.9); u, v = grid(-.42, .42, 60, -.29, .29, 40); surf(np.stack([-.62 + u * .98 - v * .15, ty + .12 + v + u * .15, tz + .006 + .05 * np.maximum(0, np.abs(u) - .33) ** 1.2 * 6 + fbm(u, v, 5, 3, 3) * .006], -1), np.stack([u / .84 + .5, v / .58 + .5], -1), pintado("mapa", mapa()))
    put(vs[3], (.32, ty + .24, tz), 40, h=.20); put(model("ornate_medieval_dagger"), (-.02, ty - .02, tz + .022), 64, k=1.0, tilt=(90, 0)) ; put(model("wooden_bowl_01"), (.86, ty + .28, tz), 0, h=.09); put(model("food_apple_01"), (.86, ty + .26, tz + .03), 0, h=.075); put(model("food_apple_01"), (.93, ty + .32, tz + .03), 90, h=.07); put(vs[2], (-1.66, ty + .30, tz), 215, h=.235); put(vs[2], (1.22, ty + .02, tz), -40, h=.235); put(model("book_encyclopedia_set_01"), (-2.05, ty + .1, tz), 80, h=.22)
    candle(-1.18, ty + .33, tz, .20); candle(-1.06, ty + .25, tz, .12, .032); candle(.60, ty + .40, tz, .17)
    dice = O.mat(None, tint=(.45, .03, .03), rough=.25); [O.box(-.08 + i * .06, ty - .02 + (i % 2) * .05, tz, .032, .032, .032, dice, rot=i * .7, bevel=.005) for i in range(3)]
    ln = model("wooden_lantern_01"); put(ln, (-.9, 1.4, H - 1.0), 0, h=.42); O.tube([(-.9, 1.4, H - .58), (-.9, 1.4, H - .3)], .008, iron); lamp("velas", "POINT", (-.9, 1.4, H - .8), 26, (1, .56, .22), .04); lamp("velas", "POINT", (4.3, 3.6, 2.7), 42, (1, .58, .26), .12); lamp("velas", "POINT", (.2, 2.9, 3.2), 26, (1, .56, .24), .2); lamp("velas", "POINT", (-3.2, 3.4, 2.9), 26, (1, .58, .26), .15)
    fog(.012, (1, .92, .85), .3, ((x0, y0, 0), (x1, y1, H))); cam((-.55, -3.75, 1.52), (-.15, 5, 1.62), 25)

# ---------- Fragua ----------
@scene(lava=1, brasas=1, ambiente=1)
def fragua():
    start("fragua"); R = rng(12); st = pbr("rock_wall_10", box=.28, tint=(.40, .38, .37), sat=.35, noise=.35); fl = pbr("volcanic_rock_tiles", tint=(.5, .48, .46), rough=.6, wet=.4, noise=.35); rw = pbr("rock_face_03", tint=(.34, .31, .30), sat=.35, noise=.35); lx = 2.2
    chan = lambda x: np.abs(x - lx) < 1.55; x, y = grid(-19, 23, 1700, -5, 40, 1500); z = np.where(np.abs(x - lx) < 1.62, -1.7, 0.0); surf(np.stack([x, y, z], -1), np.stack([x, y], -1) * .22, fl, "volcanic_rock_tiles", .05)
    for s in (-1, 1):
        for k in range(20): O.rough(O.box(lx + s * 1.86, -4 + k * 2.2 + 1.1, -.1, .62, 2.14, .46, st, bevel=.05), .035, .5, k, 4)
    # Pilares enanos: planta cuadrada, bandas y un friso de aristas
    gd = O.mat(None, tint=(.50, .30, .10), rough=.38, metal=1)
    for j, (y, ss) in enumerate(((7.4, (-1,)), (13.2, (-1, 1)), (19.4, (-1, 1)), (25.4, (-1, 1)))):
        for s in ss:
            X = lx + s * 6.1; [O.rough(O.box(X, y, z, w, w, h, st, bevel=.09), .05, .8, j * 5 + k, 4) for k, (z, w, h) in enumerate(((0, 3.1, .7), (.7, 2.7, .5), (1.2, 2.2, 7.3), (8.5, 2.6, .5), (9.0, 3.0, .6), (9.6, 3.5, 4)))]
            for z in (2.0, 5.0, 7.9): O.box(X, y, z, 2.32, 2.32, .13, gd, bevel=.02)
            for k in range(5): a = -.8 + k * .4; [O.tube([(X + dx * 1.13 + (a - .18) * dy, y + dy * -1.13 + (a - .18) * dx, 3.2), (X + dx * 1.15 + a * dy, y - dy * 1.15 + a * dx, 4.6), (X + dx * 1.13 + (a + .18) * dy, y - dy * 1.13 + (a + .18) * dx, 3.2)], .03, gd) for dx, dy in ((-s, 0), (0, 1))]
    # Techo y paredes de roca viva
    u, v = grid(-19, 23, 420, -5, 40, 420); surf(np.stack([u, v, 13.4 + fbm(u, v, .16, 5, 3, True) * 2.6 - .008 * (u - lx) ** 2], -1)[::-1], np.stack([u, v], -1)[::-1] * .13, rw, "rock_face_03", .8); wall((-15, -5), (-15, 40), -1, 16, rw, "rock_face_03", .1, .12, 1.4, flip=True); wall((19, -5), (19, 40), -1, 16, rw, "rock_face_03", .1, .12, 1.4)
    # El horno del fondo: la cabeza de león por donde cae la lava
    yb = 28.5; wall((-15, yb), (19, yb), -2, 16, pbr("medieval_blocks_03", tint=(.36, .33, .32), sat=.4, noise=.35), "medieval_blocks_03", .05, .2, .22, flip=True)
    for k, (w, h) in enumerate(((9.4, 1.0), (8.4, 1.0), (7.4, 1.2))): O.rough(O.box(lx, yb - .5 - (2 - k) * .3, 9.4 + k * 1.0, w, 2.4 + (2 - k) * .5, h, st, bevel=.08), .05, .8, k, 4)
    for s in (-1, 1): O.rough(O.box(lx + s * 3.4, yb - .9, -.5, 1.9, 2.6, 9.9, st, bevel=.1), .06, .9, 40 + s, 4); [O.box(lx + s * 3.4, yb - .9, z, 2.05, 2.75, .2, gd, bevel=.03) for z in (1.4, 4.4, 8.3)]
    put(model("lion_head"), (lx, yb - 1.5, 4.35), 0, h=6.2); dim("lion_head", .55, .4)
    lm = glow("lava", (1, .24, .03), 5, (.05, .02, .01)); a = O.mesh([(lx - 1.5, -5, -.55), (lx + 1.5, -5, -.55), (lx + 1.5, yb - 1.6, -.55), (lx - 1.5, yb - 1.6, -.55)], [(0, 1, 2, 3)], lm); b = O.mesh([(lx - .8, yb - 2.75, 5.35), (lx + .8, yb - 2.75, 5.35), (lx + .95, yb - 2.75, -.6), (lx - .95, yb - 2.75, -.6)], [(3, 2, 1, 0)], lm); S.masks["lava"] = [a]; S.masks["caida"] = [b]
    for k in range(8): lamp("lava", "AREA", (lx, -2 + k * 4, -.3), 95, (1, .32, .07), 2.6, to=(lx, -2 + k * 4, 6))
    lamp("lava", "POINT", (lx, yb - 4.2, 2.4), 700, (1, .34, .08), 1.2); lamp("lava", "POINT", (lx, yb - 3.6, 7.6), 420, (1, .36, .08), .8)
    # El yunque, el fogón y las herramientas
    ax, ay = 5.15, 6.3; O.rough(O.cyl(ax, ay, 0, .42, .62, pbr("tree_bark_03", box=1, tint=(.45, .36, .3)), .38), .03, .3, 2); ir = pbr("rusty_metal_04", box=1.6, tint=(.20, .20, .21), rough=.55)
    O.box(ax, ay, .62, .52, .34, .12, ir, bevel=.02); O.box(ax, ay, .74, .30, .20, .18, ir, bevel=.05); O.box(ax, ay, .92, .74, .28, .20, ir, bevel=.02); c = O.cyl(ax + .56, ay, 1.03, .10, .42, ir, .012, rot=(0, math.pi / 2, 0), smooth=True); hot = glow("brasas", (1, .30, .05), 30, (.05, .03, .02)); O.box(ax - .12, ay, 1.12, .95, .055, .02, hot, rot=.3, bevel=.005); put(model("ornate_war_hammer"), (ax + .72, ay - .3, 0), 20, h=1.0, tilt=(0, 12)); mark("hierro", (ax, ay, 1.13))
    qx, qy = 8.7, 8.2; [O.rough(O.box(qx + dx, qy + dy, 0, w, d, .95, st, bevel=.06), .04, .4, 3 + i, 4) for i, (dx, dy, w, d) in enumerate(((0, -.75, 2.4, .4), (0, .75, 2.4, .4), (-1.0, 0, .4, 1.2), (1.0, 0, .4, 1.2)))]; O.box(qx, qy, .3, 1.8, 1.2, .35, hot, bevel=.05); [O.ball(qx + R.uniform(-.75, .75), qy + R.uniform(-.5, .5), .72, R.uniform(.05, .12), hot if R.random() < .6 else st, (1.1, 1, .7)) for _ in range(70)]
    lamp("brasas", "POINT", (qx, qy - .1, 1.25), 900, (1, .42, .12), .4); lamp("brasas", "POINT", (ax, ay - .05, 1.24), 70, (1, .40, .12), .08); mark("fogon", (qx, qy - .2, .78)); P = [(1.3, 1.0), (1.25, 2.4), (.7, 3.4), (.5, 9)]; u, zz = grid(0, 2 * np.pi, 5, 0, 1, 40); [O.box(qx + s * 1.05, qy + .7, .95, .16, .16, 2.0, ir, bevel=.02) for s in (-1, 1)]; O.mesh([(qx + a * 1.35, qy + b * 1.0, 2.7) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] + [(qx + a * .45, qy + .3 + b * .4, 4.3) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] + [(qx + a * .45, qy + .3 + b * .4, 13) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(i + 4 * k, (i + 1) % 4 + 4 * k, (i + 1) % 4 + 4 + 4 * k, i + 4 + 4 * k) for k in (0, 1) for i in range(4)], ir)
    put(model("wooden_barrels_01"), (-2.4, 6.4, 0), 30, h=1.1); put(model("wooden_crate_02"), (-1.7, 4.4, 0), 25, h=.8); put(model("treasure_chest"), (-1.6, 8.0, 0), 60, h=.85); put(model("kite_shield"), (-1.75, 3.95, .0), 30, h=1.0, tilt=(16, 0)); dim("kite_shield", .8)
    def chain(x, y, z0, z1):
        for k in range(int((z1 - z0) / .19)): O.torus(x, y, z0 + k * .19, .085, .021, ir, rot=(math.pi / 2, 0, k % 2 * math.pi / 2), s=(1, 1.35, 1))
    [chain(x, y, z, 13.5) for x, y, z in ((-.9, 7.5, 4.6), (5.6, 9.5, 5.4), (-2.6, 16, 6.2), (6.4, 18, 6))]
    lamp("ambiente", "AREA", (-6, 2, 12), 1500, (.42, .55, 1), 6, to=(-1, 10, 0)); lamp("ambiente", "AREA", (9, 14, 12.5), 1700, (.40, .52, 1), 6, to=(3, 18, 0)); ambient("ambiente", (.14, .17, .26), .10)
    fog(.0055, (1, .92, .88), .45, ((-15, -4.9, -.5), (19, 34, 15))); cam((-.25, -3.4, 1.95), (1.15, 14, 3.95), 24)

# ---------- Cascada ----------
@scene(sol=1, cielo=1)
def cascada():
    start("cascada"); R = rng(3); wx, wy = 7.5, 62
    # Un circo de roca con una brecha por la que cae el río
    back = lambda x, y: step(-6, 5, (y - 60) - 11 * np.cos((x - wx) * .055) + 11 + fbm(x, y, .06, 4, 3) * 9 + .016 * np.maximum(0, -(x - wx) - 14) ** 1.7 * -1 + -.02 * np.maximum(0, (x - wx) - 15) ** 1.7)
    side = lambda x, y: np.maximum(back(x, y), step(23, 40, np.abs(x - 3) + fbm(x, y, .05, 4, 8) * 12 + (y - 40) * .16)); gorge = lambda x, y: np.exp(-((x - wx - 1.2 * np.sin(y * .3)) / 3.4) ** 2)
    zf = lambda x, y: -2.4 + side(x, y) * (31 + fbm(x, y, .035, 4, 5) * 13) - side(x, y) * gorge(x, y) * 5.5 * (y > 50) + fbm(x, y, .2, 5, 7, True) * 2.2 * step(.02, .3, side(x, y)) + fbm(x, y, .5, 3, 9) * .3
    ground(-75, 85, 1500, 8, 115, 1100, zf, pbr("rock_face_03", tint=(.40, .44, .35), sat=.55, noise=.55, wet=.3), "rock_face_03", .07, .7)
    cl, c4, mt, nc = model("coastal_cliff_02", "2k"), model("coastal_cliff_04", "1k"), model("mountainside"), model("namaqualand_cliff_01"); dim(["coastal_cliff_02"], .60, .95, (1, 1, .86)); dim("mountainside", .55, .7, (.86, 1, .80)); dim("namaqualand_cliff_01", .7, .6)
    # cl mide 41 x 10 m: una pila a cada lado, que deje libre el salto
    for x, y, z, a, k in ((-17.8, 50, -2, 5, 1), (-19.2, 51.8, 5.6, 8, (-1, 1, 1)), (-17.0, 53.6, 13.2, 4, 1), (-19.0, 55.6, 20.4, 7, (-.95, 1, 1)), (33.4, 50.4, -2.4, -8, (-1, 1, 1)), (34.6, 52.2, 5.2, -5, 1), (33.0, 54, 12.8, -9, (-1, 1, 1)), (35.0, 56, 20, -6, .95), (-40, 44, -2, 52, 1), (-42, 47, 7.5, 50, 1), (50, 42, -2, -56, 1), (52, 44, 7.5, -54, 1)): put(cl, (x, y, z), a, k)
    for x, y, z, a, k in ((wx - 6.5, 57.5, -1, 12, 1.25), (wx + 6.8, 57.2, -1, -14, 1.25), (wx - 6.8, 59.5, 10.5, 8, 1.2), (wx + 7, 59.3, 10.5, -10, 1.2), (wx - 6.2, 61.5, 20.5, 5, 1.0), (wx + 6.4, 61.5, 20.5, -5, 1.0)): put(mt, (x, y, z), a, k)
    # El agua: la caída grande, la que se parte en la repisa y el río de arriba
    wm = bpy.data.materials.new("caida"); wm.use_nodes = True; b = wm.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (.80, .86, .88, 1); b.inputs["Roughness"].default_value = .5
    def fall(x, w0, w1, y0, y1, z0, z1): u, t = grid(-1, 1, 60, 0, 1, 200); o = surf(np.stack([x + u * (w0 + (w1 - w0) * t) / 2 + fbm(t * 4, u * 0, 1.3, 3, 5) * .5, y0 - (y0 - y1) * t ** .45 + .5 * u * u, z0 + (z1 - z0) * t], -1)[::-1], np.stack([u, t], -1)[::-1], wm); S.masks.setdefault("caida", []).append(o)
    fall(wx, 3.6, 5.2, 58.6, 54.4, 27.0, 11.2); fall(wx + .4, 6.4, 8.4, 53.6, 51.0, 11.0, -.2); rk = model("rock_moss_set_01", each=True) + model("rock_moss_set_02", each=True); dim(["rock_moss_set_01", "rock_moss_set_02"], .42, .75, (.86, 1, .82))
    for x, y, z, k in ((wx - 5.6, 54.6, 7.6, 2.3), (wx + 6.2, 54.4, 7.8, 2.2), (wx - 6.0, 53.8, 3.6, 2.5), (wx + 6.8, 53.4, 3.8, 2.5), (wx - 6.6, 52.6, -.4, 2.6), (wx + 7.4, 52.2, -.4, 2.6), (wx - 1.4, 54, 9.3, 1.1), (wx + 2.0, 53.9, 9.2, 1.2), (wx - 5.6, 50, -.8, 1.7), (wx + 6.4, 49.6, -.8, 1.9), (wx - 2.6, 48.4, -1.0, 1.0), (wx + 3.0, 47.8, -1.1, 1.1)): put(rk[int(x * 3) % 6], (x, y, z), x * 60 % 360, k)
    # Orillas, templo en ruinas y selva
    bank = lambda x, y: -1.6 + 3.6 * step(9.5, 21, np.abs(x - 2.6 - 3 * np.sin(y * .06)) + fbm(x, y, .12, 4, 2) * 6) + fbm(x, y, .35, 4, 4) * .4 + 2.6 * step(13, 2, y + np.abs(x + 1.5) * .25)*0
    ground(-46, 50, 1200, 1, 60, 900, bank, pbr("forest_ground_04", tint=(.72, .74, .55), noise=.3), "forest_ground_04", .3, .15)
    st = pbr("rock_wall_10", box=.35, tint=(.74, .70, .60), sat=.6, noise=.35); b1 = lambda x, y: float(bank(np.array([x]), np.array([y]))[0]); fl8 = lambda T, z: 1 + .035 * np.cos(T * 16)
    tx, ty = -9.5, 30; [O.rough(O.box(tx, ty, .4 + k * .4, 13 - k * .9, 9 - k * .9, .42, st, bevel=.05), .05, .8, k, 4) for k in range(3)]
    for i, (dx, dy, h) in enumerate(((-4.6, -3, 7.2), (-1.6, -3, 7.2), (1.6, -3, 7.2), (4.6, -3, 4.1), (-4.6, 2.8, 7.2), (-1.6, 2.8, 7.2), (1.6, 2.8, 5.6), (4.6, 2.8, 7.2))):
        lathe(tx + dx, ty + dy, [(.85, 1.6), (.85, 1.85), (.68, 2.05), (.60, 2.2), (.55, 1.6 + h * .5), (.50, 1.6 + h - .4), (.66, 1.6 + h - .15), (.72, 1.6 + h), (.01, 1.6 + h)], st, "rock_wall_10", .4, .09, 112, fl8)
        if h > 7: O.rough(O.box(tx + dx, ty + dy, 1.6 + h, 1.6, 1.6, .35, st, bevel=.05), .04, .5, i, 3)
    O.rough(O.box(tx - 1.6, ty - 3, 9.15, 7.8, 1.3, .85, st, bevel=.07), .06, .7, 4, 4); O.rough(O.box(tx - 3.1, ty + 2.8, 9.15, 4.6, 1.3, .85, st, bevel=.07), .06, .7, 6, 4); O.rough(O.box(tx - 4.6, ty, 9.2, 1.3, 7, .8, st, bevel=.07), .06, .7, 7, 4)
    for x, y, a in ((-1.4, 25.6, 70), (-3.8, 23.4, 20)): c = O.rough(O.cyl(0, 0, 0, .52, 2.2, st, .5, bevel=.05), .05, .4, 7, 3); c.matrix_world = Matrix.Translation((x, y, b1(x, y) + .3)) @ Matrix.Rotation(math.radians(a), 4, "Z") @ Matrix.Rotation(math.radians(86), 4, "X")
    ja, isl, tr, fn, gr = model("jacaranda_tree", "1k"), model("island_tree_01", "1k"), model("tree_small_02", "1k"), model("fern_02", each=True), model("grass_medium_01", each=True); dim("jacaranda_tree", .95, 1.0, (.80, 1, .62)); dim("island_tree_01", 1.0, 1.0); dim(["fern_02", "grass_medium_01"], .95, .95)
    for x, y, h, a in ((-20, 26, 15, 0), (24, 30, 15, 70), (-22, 42, 17, 160), (30, 43, 17, 230), (17.5, 44, 11, 40), (-13.5, 46, 13, 300), (21, 20, 12, 120), (-17, 15.5, 11, 210)): put(ja, (x, y, b1(x, y) - .2), a, h=h)
    zz = lambda x, y: float(zf(np.array([x]), np.array([y]))[0]); [put(ja, (x, y, zz(x, y) - .5), x * 31 % 360, h=R.uniform(8, 13)) for x, y in scatter(34, -55, 65, 62, 92, 7, lambda x, y: abs(x - wx) > 6 and zz(x, y) > 20, 5)]
    [put(isl if R.random() < .6 else tr, (x, y, b1(x, y) - .1), R.uniform(0, 360), h=R.uniform(2.6, 5)) for x, y in scatter(38, -30, 34, 14, 52, 11, lambda x, y: b1(x, y) > .9 and not (abs(x - tx) < 8 and abs(y - ty) < 6), 2.4)]
    # Matas agarradas a la pared y a los lados del salto
    for x, z, h in ((wx - 8.2, 12, 4.2), (wx - 10.5, 19, 4.6), (wx - 12.8, 7, 5), (wx + 8.6, 14.5, 4.2), (wx + 11.5, 21, 4.8), (wx + 13.5, 9.5, 5), (wx - 7.6, 23.5, 3.6), (wx + 7.4, 24, 3.6), (wx - 18, 15, 5.4), (wx + 19, 17, 5.4), (wx + 24, 10, 6), (wx - 24, 21, 6)):
        ys = np.linspace(44, 75, 300); hit = np.argmax(zf(np.full(300, x), ys) > z); yy = min(ys[hit], 47.5 + z * .22); put(isl if h < 4.7 else ja, (x, yy - .9, z - .6), x * 77 % 360, h=h, tilt=(14, 0)); put(fn[int(h * 9) % len(fn)], (x + 1.6, yy - .7, z - 1.4), x * 50 % 360, k=4)
    ok = lambda x, y: b1(x, y) > .12; sow(fn, scatter(420, -22, 24, 6, 44, 12, ok), bank, (1.4, 3.4), 12, .05, 12); sow(gr, scatter(700, -20, 22, 6, 40, 13, ok), bank, (.7, 1.6), 13, .03); sow(rk, scatter(110, -16, 20, 7, 50, 14, lambda x, y: -.9 < b1(x, y) < .5), bank, (.25, 1.0), 14, .15)
    for x, y, k in ((-5.6, 9.2, 1.1), (-7.4, 11, 1.5), (8.2, 9.6, 1.2), (10.4, 12, 1.7), (6.4, 8.2, .6), (-4.2, 8.2, .5)): put(rk[int(x * 7) % 13], (x, y, -.3 * k), x * 70 % 360, k)
    mirror(0, (-60, -20, 60, 58)); lamp("sol", "SUN", (0, 0, 0), 7.5, (1, .86, .64), .012, to=(.62, .30, -.58)); ambient("cielo", (1, 1, 1), .9, "kloofendal_48d_partly_cloudy_puresky", rot=1.2)
    cam((-.2, 0, 2.5), (1.2, 50, 13.2), 25); mark("pie", (wx + .4, 50.6, 0)); mark("repisa", (wx, 54, 11)); mark("labio", (wx, 58.6, 27))
# ---------- Dragón ----------
def worley(x, y, seed=1, wrap=None):
    """Distancia a la celda más cercana y a la segunda, y el número y el centro de la primera. wrap: cuántas celdas da la vuelta en y."""
    i, j = np.floor(x).astype(int), np.floor(y).astype(int); T = rng(seed).random((256, 256, 2)) * .72 + .14
    f1 = np.full(x.shape, 9.); f2 = f1.copy(); id_ = np.zeros(x.shape, int); cx, cy = np.zeros(x.shape), np.zeros(x.shape)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            I = (i + a) % 256; J = (j + b) % (wrap or 256); p = T[I, J]; dx, dy = i + a + p[..., 0] - x, j + b + p[..., 1] - y; d = np.hypot(dx, dy); m = d < f1
            f2 = np.where(m, f1, np.minimum(f2, d)); cx, cy, id_ = np.where(m, dx, cx), np.where(m, dy, cy), np.where(m, I * 256 + J, id_); f1 = np.where(m, d, f1)
    return f1, f2, id_, cx, cy
OJO = dict(x=.27, z=.05, a=.47, t=.235, b=.185, giro=math.radians(9))
def lids(n=400):
    """El borde de los párpados, en el plano del ojo: la u, el de arriba, el de abajo y la línea donde se juntan."""
    e = np.linspace(-1, 1, n); s = np.maximum(0, 1 - np.abs(e) ** 2.1); return e * OJO["a"], OJO["t"] * s ** .78 * (1 + .16 * e), -OJO["b"] * s ** .92 * (1 - .22 * e), -OJO["b"] * .50 * s * (1 - .22 * e)
def horn(m, p, d, length, r, bend=(0, 0, .3), rings=9, seed=1):
    """Un cuerno: cono curvado con anillos de crecimiento."""
    t, a = grid(0, 1, 260, 0, 2 * np.pi, 72); p, d, bend = Vector(p), Vector(d).normalized(), Vector(bend); C = np.stack([np.array(p + d * (k * length) + bend * (k * k * length)) for k in np.linspace(0, 1, 260)]); Tg = np.gradient(C, axis=0); Tg /= np.linalg.norm(Tg, axis=1, keepdims=True)
    U = np.cross(Tg, (0.0, 1.0, .1)); U /= np.linalg.norm(U, axis=1, keepdims=True); V = np.cross(Tg, U); q = (t * rings * (1.25 - .25 * t)) % 1; w = r * (1 - t) ** .82 * (1 + .10 * q ** 2 * (1 - t) + .05 * fbm(a * 1.6 + seed, t * 7, 1, 4, seed)) + .002; w = w * (1 + .28 * np.exp(-t * 16))
    return surf(C[:, None] + U[:, None] * (np.cos(a) * w)[..., None] + V[:, None] * (np.sin(a) * w)[..., None], np.stack([a, t], -1), m)
def dragon(closed=False):
    start("dragon-cerrado" if closed else "dragon"); from scipy.spatial import cKDTree
    c, s = math.cos(OJO["giro"]), math.sin(OJO["giro"]); X, Z = grid(-2.15, 2.15, 2600, -1.25, 1.25, 1512); p, q = X - OJO["x"], Z - OJO["z"]; u, v = p * c + q * s, -p * s + q * c
    lu, lt, lb, lm = lids(); T, B, M = (np.interp(u, lu, k, 0, 0) for k in (lt, lb, lm)); inside = (np.abs(u) < OJO["a"]) & (v < T) & (v > B)
    edge = np.concatenate([np.stack([lu, lt], 1), np.stack([lu, lb], 1)]); d = cKDTree(edge).query(np.stack([u, v], -1).reshape(-1, 2), workers=-1)[0].reshape(u.shape); d = np.where(inside, -d, d)
    dm = cKDTree(np.stack([lu, lm], 1)).query(np.stack([u, v], -1).reshape(-1, 2), workers=-1)[0].reshape(u.shape)
    G = lambda t, w: np.exp(-(t / w) ** 2)
    # La cabeza: mira a la izquierda. Bóveda, ceja que hace visera, pómulo, morro y la raja de la boca
    H = .55 - .10 * (X - .4) ** 2 - .34 * (Z + .05) ** 2 + .05 * fbm(X, Z, 1.1, 3, 4)
    zb = .47 + .16 * (X - .2) - .20 * np.maximum(0, -.05 - X) ** 1.4; H += .30 * G(Z - zb, np.where(Z > zb, .30, .13)) * step(-1.5, -.1, X) + .05 * G(Z - zb + .02, .05) * step(-1.2, .1, X)
    zp = -.40 + .22 * (X - .3) + .10 * (X - .3) ** 2; H += .15 * G(Z - zp, .13) * step(-1.6, .2, X); H += .12 * G(Z - (.18 + .10 * X), .2) * step(-.35, -1.1, X)
    zj = -.92 + .10 * np.cos(X * 1.7) + .07 * X; H -= .22 * G(Z - zj, .035) * step(1.5, .8, X); H += .09 * G(Z - zj - .10, .07) + .11 * G(Z - zj + .13, .10)
    H -= .17 * G(np.maximum(d, 0) - .20, .13) * (1 - .3 * step(0, .3, v)); R = .50; sph = np.sqrt(np.maximum(0, R * R - u * u - (v - .01) ** 2)); cap = np.where(sph > 0, .20 + sph, -9.); k = .07; h_ = np.clip(.5 + .5 * (cap - H) / k, 0, 1); H = H * (1 - h_) + cap * h_ + k * h_ * (1 - h_)
    # Pliegues de piel alrededor del ojo, que siguen el párpado
    w = np.where(closed & inside, 0, np.maximum(d, 0)); warp = .018 * fbm(u, v, 9, 3, 6); H += (.020 * np.exp(-w * 7) * np.abs(np.sin((w + warp) * 62)) ** .7 * step(.03, .07, w)) * (.6 + .6 * step(-.1, .2, v))
    # Escamas: crecen al alejarse del ojo
    el = np.sqrt((u / 1.12) ** 2 + (v / .80) ** 2) + 1e-6; N = 84; th = np.arctan2(v / .80, u / 1.12) / (2 * np.pi) * N; lr = np.log(el) * N / (2 * np.pi) * .86; wx, wy = .35 * fbm(X, Z, 3.2, 3, 21), .35 * fbm(X, Z, 3.2, 3, 22)
    f1, f2, a1, cx, cy = worley(lr + wx + 100, (th + wy) % N, 5, N); size = el * 2 * np.pi / N; edge_ = step(.02, .30, f2 - f1); rid = rng(8).random(65536)
    big = size * (edge_ ** .6 * (.42 + .30 * rid[a1]) + .30 * edge_ * -cx + .16 * edge_ * np.exp(-(cy * 5) ** 2)); g1, g2, a2, _, _ = worley(u * 58 + 60 + wx * 2, v * 74 + 60 + wy * 2, 9); e2 = step(.02, .3, g2 - g1); small = .0075 * e2 ** .6 * (.6 + .6 * rid[a2])
    near = step(.035, .13, np.where(inside, 0, d)); H += small * (1 - near) + big * near; H += .0035 * fbm(X, Z, 38, 3, 12) + .012 * fbm(X, Z, 7, 4, 13)
    crack = np.where(near > .5, edge_, e2); tone_ = np.where(near > .5, rid[(a1 * 7) % 65536], rid[(a2 * 7) % 65536])
    if closed: H += .022 * np.sqrt(np.maximum(0, 1 - ((dm - .022) / .022) ** 2)) - .05 * G(dm, .006); H += np.where(inside, .010 * np.abs(np.sin((v - M + warp) * 80)) ** .7 * step(.03, .08, dm), 0)
    else: H += .030 * np.sqrt(np.maximum(0, 1 - ((d - .024) / .024) ** 2)); H = np.where(d < 0, H - .035 - .9 * step(0, .05, -d), H)
    # Color: carbón con brasa por debajo, bronce en los cantos y más claro en el pómulo
    f = (.5 + .5 * fbm(X, Z, 1.7, 4, 31))[..., None]; col = np.array((.052, .016, .012)) * (1 - f) + np.array((.105, .036, .018)) * f; col = col * (.55 + .95 * tone_[..., None]); col = col + np.array((.17, .085, .035)) * (step(.55, 1, crack) * .35 * tone_ ** 2)[..., None]
    col *= (.18 + .82 * crack)[..., None]; rim = G(d if not closed else dm, .045)[..., None]; col = col * (1 - .75 * rim) + np.array((.030, .012, .011)) * .75 * rim
    m = bpy.data.materials.new("piel"); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]; at = nt.nodes.new("ShaderNodeVertexColor"); at.layer_name = "C"; nt.links.new(at.outputs[0], b.inputs["Base Color"]); co = nt.nodes.new("ShaderNodeTexCoord")
    n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 46; n.inputs["Detail"].default_value = 8; nt.links.new(co.outputs["Object"], n.inputs["Vector"]); rr = nt.nodes.new("ShaderNodeMapRange"); rr.inputs[1].default_value = .3; rr.inputs[2].default_value = .7; rr.inputs[3].default_value = .30; rr.inputs[4].default_value = .62; nt.links.new(n.outputs[0], rr.inputs[0]); nt.links.new(rr.outputs[0], b.inputs["Roughness"])
    n2 = nt.nodes.new("ShaderNodeTexNoise"); n2.inputs["Scale"].default_value = 160; n2.inputs["Detail"].default_value = 5; nt.links.new(co.outputs["Object"], n2.inputs["Vector"]); bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = .35; bp.inputs["Distance"].default_value = .004; nt.links.new(n2.outputs[0], bp.inputs["Height"]); nt.links.new(bp.outputs[0], b.inputs["Normal"]); b.inputs["Specular IOR Level"].default_value = .55
    o = surf(np.stack([X, -H, Z], -1), np.stack([X, Z], -1), m); ca = o.data.color_attributes.new("C", "FLOAT_COLOR", "POINT"); ca.data.foreach_set("color", np.concatenate([col, np.ones(col.shape[:2] + (1,))], -1).reshape(-1).astype(np.float32))
    # El globo del ojo, blanco y mate: así la foto trae la sombra de los párpados y el iris lo pinta el launcher
    wm = bpy.data.materials.new("ojo"); wm.use_nodes = True; e = wm.node_tree.nodes["Principled BSDF"]; e.inputs["Base Color"].default_value = (.8, .8, .8, 1); e.inputs["Roughness"].default_value = 1; e.inputs["Specular IOR Level"].default_value = 0
    a_, b_ = grid(0, np.pi, 90, 0, 2 * np.pi, 160); r = R - .015; g = surf(np.stack([OJO["x"] + np.sin(a_) * np.cos(b_) * r, -.20 + np.cos(a_) * -r, OJO["z"] + .01 + np.sin(a_) * np.sin(b_) * r], -1), np.stack([a_, b_], -1), wm); S.masks["ojo"] = [g]
    hm = pbr("rock_wall_10", box=3.2, tint=(.20, .15, .12), sat=.5, rough=.75); at_ = lambda x, z: -float(H[int((x + 2.15) / 4.3 * 2599), int((z + 1.25) / 2.5 * 1511)]) + .05
    for i, (x, l, r_) in enumerate(((-.42, .20, .050), (-.12, .29, .066), (.22, .40, .084), (.60, .54, .104), (1.02, .74, .128), (1.50, .98, .155))): z = .52 + .16 * (x - .2) - .20 * max(0, -.05 - x) ** 1.4; horn(hm, (x, at_(x, z), z), (.62, -.42, .72), l, r_, (.42, .30, -.05), 7 + i, i)
    for i, (x, z, l, r_) in enumerate(((.78, -.36, .22, .052), (1.10, -.30, .32, .068), (1.46, -.20, .44, .086), (1.84, -.06, .55, .10), (.98, -.60, .16, .04), (1.32, -.56, .24, .052))): horn(hm, (x, at_(x, z), z), (.86, -.46, -.10), l, r_, (.30, .32, .16), 6 + i, i + 10)
    lamp("fuego", "AREA", (2.1, -2.9, -1.7), 62, (1, .40, .12), 1.0, to=(.35, -.5, 0)); lamp("fuego", "AREA", (-2.6, -1.9, -1.9), 16, (1, .34, .09), .8, to=(-.2, -.5, -.1)); lamp("luna", "AREA", (-1.7, -1.35, 2.7), 60, (.42, .60, 1), .7, to=(.25, -.5, .15)); lamp("luna", "AREA", (2.9, -.9, 2.3), 34, (.40, .56, 1), .7, to=(.9, -.4, .2)); ambient("luna", (.20, .30, .55), .035)
    cam((.02, -6.0, .02), (.02, 0, .02), 58); f = lambda k, j: mark(k, (OJO["x"] + j[0] * c - j[1] * s, -.62, OJO["z"] + j[0] * s + j[1] * c)); f("ojo", (0, 0)); f("borde", (OJO["a"], 0)); mark("hocico", (-1.25, -.5, -.62))
def portal_sin(rocas):
    """El portal y sus rocas van en fotos aparte: el launcher las mece."""
    portal(); fl = set(S.floaters); bpy.context.view_layer.update()
    if not rocas:
        for o in fl: o.hide_render = True
    else:
        S.id, S.alpha = "portal-rocas", True
        for o in bpy.context.scene.objects:
            if o not in fl and o.type in ("MESH", "EMPTY", "CURVE"): o.visible_camera = False
E["dragon"], E["dragon-cerrado"] = dragon, lambda: dragon(True); MIX["dragon"] = MIX["dragon-cerrado"] = dict(fuego=1, luna=1)
E["portal"], E["portal-rocas"], MIX["portal-rocas"] = (lambda: portal_sin(False)), (lambda: portal_sin(True)), MIX["portal"]
if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("cache"); a.add_argument("ids", nargs="*"); a.add_argument("--ancho", type=int, default=2560); a.add_argument("--muestras", type=int, default=128); a.add_argument("--luz", default=""); a.add_argument("--previa", action="store_true"); a.add_argument("--sin-datos", action="store_true"); a = a.parse_args()
    O.CACHE = a.cache; out = os.path.join(a.cache, "_escenas" + ("-previa" if a.previa else ""))
    import json
    for i in a.ids or E:
        t = time.time(); E[i](); print(f"{i}: montada en {time.time() - t:.0f} s", flush=True); bake(out, a.ancho, a.muestras, a.luz.split(",") if a.luz else None, not a.sin_datos)
        mk = marks(); c = S.cam.matrix_world; json.dump({"cam": [[round(v, 5) for v in c.translation]] + [[round(c[r][k] * (-1 if k == 2 else 1), 5) for r in range(3)] for k in range(3)] + [round(18 / S.cam.data.lens, 5)], "marcas": mk}, open(f"{out}/{i}.json", "w")); print(json.dumps(mk)); preview(out, f"{out}/{i}.png", {k: v for k, v in MIX[i].items() if os.path.exists(f"{out}/{i}-{k}.exr")}, min(1600, a.ancho))
