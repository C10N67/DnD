"""El cuaderno de vuelo del dragón que cruza el castillo, y los fondos de cielo.

    python3 tools/escenas/vuelo.py CACHE SALIDA [dragon] [luna] [cielo]

dragon: 30 fotogramas de un aleteo (6 por fila), con transparencia. luna: la
cara de la luna (mosaico de la NASA, dominio público). cielo: el trozo de cielo
que ve la cámara de la cascada (HDRI de Poly Haven, CC0)."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from taller import *
CELL, N = 256, 30
def dragon(out):
    start("vuelo"); ims = []; w = O.mat(None, tint=(.055, .045, .045), rough=.5); mem = bpy.data.materials.new("ala"); mem.use_nodes = True; b = mem.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (.10, .055, .045, 1); b.inputs["Roughness"].default_value = .55; b.inputs["Transmission Weight"].default_value = .0
    sc = bpy.context.scene; cam((-4.2, -10, -5.6), (.45, 0, .12), 52); lamp("l", "SUN", (0, 0, 0), 5, (.62, .76, 1), .02, to=(.5, -.62, -.6)); lamp("l", "SUN", (0, 0, 0), 1.2, (.45, .8, .7), .3, to=(.1, .5, -.9)); ambient("l", (.10, .16, .24), .8); [on() for on, _ in S.groups["l"]]; keep = set(bpy.data.objects)
    for f in range(N):
        ph = 2 * math.pi * f / N; bob = -.16 * math.sin(ph - .3); at = lambda x, y, z: (x, y, z + bob)
        # El cuerpo: cuello en ese, cola que ondea con el aleteo
        body = []
        for t in np.linspace(0, 1, 60):
            x = -2.45 + 6.6 * t; n = max(0, 1 - t / .26); tail = max(0, (t - .50) / .5); z = .42 * n ** 1.3 - .10 * math.sin(n * math.pi) + .34 * tail ** 1.4 * math.sin(ph - 1.2 - tail * 3.4) - .05 * tail; r = .14 + .33 * math.exp(-((t - .33) / .115) ** 2) * (1 if t < .33 else 1) + .14 * math.exp(-((t - .45) / .13) ** 2); r *= (1 - tail) ** 1.15 * .97 + .03; y = .16 * tail ** 1.5 * math.sin(ph - tail * 3); body.append((*at(x, y, z), r))
        O.tube(body, .1, w)
        for t in np.linspace(.03, .93, 26): i = int(t * 59); x, y, z, r = body[i]; k = .16 * (1 - t) + .05; O.mesh([(x - k * .5, y, z + r * .8), (x + k * .5, y, z + r * .8), (x + k * .9, y, z + r + k * 1.2)], [(0, 1, 2)], w)
        x, y, z, _ = body[0]; O.tube([(x + .16, 0, z, .135), (x - .02, 0, z + .03, .165), (x - .22, 0, z, .12), (x - .46, 0, z - .07, .075), (x - .56, 0, z - .10, .03)], .1, w); O.tube([(x, 0, z - .06, .09), (x - .22, 0, z - .15, .06), (x - .44, 0, z - .22, .025)], .1, w)
        for s in (-1, 1): O.tube([(x + .02, s * .09, z + .12, .05), (x + .24, s * .17, z + .24, .035), (x + .50, s * .19, z + .27, .006)], .1, w); O.tube([(.25, s * .22, bob - .12, .12), (.75, s * .30, bob - .34, .085), (1.25, s * .30, bob - .26, .05), (1.55, s * .30, bob - .30, .02)], .1, w); O.tube([(-1.15, s * .20, bob - .1, .07), (-.95, s * .26, bob - .34, .05), (-.65, s * .24, bob - .36, .02)], .1, w)
        x, y, z, _ = body[-1]; O.mesh([(x - .25, y, z), (x + .05, y - .02, z + .20), (x + .42, y, z), (x + .05, y + .02, z - .20)], [(0, 1, 2, 3)], w)
        # Las alas: baten con retraso de la punta y se recogen al subir
        th1 = .10 + .62 * math.sin(ph); th2 = .02 + .95 * math.sin(ph - .95); fold = .16 * max(0, math.cos(ph)); R = 3.5; rr = np.linspace(0, R, 90); ang = th1 + (th2 - th1) * step(.6, 2.6, rr); dr = rr[1] - rr[0]; Y = np.concatenate([[0], np.cumsum(np.cos(ang[:-1]) * dr)]) * (1 - fold); Z = np.concatenate([[0], np.cumsum(np.sin(ang[:-1]) * dr)])
        xl = np.interp(rr, (0, .5, 1.45, 2.4, R), (-.75, -.98, -1.32, -.75, .62)) + fold * rr * .35; tips = np.array([0, .75, 1.55, 2.3, 2.95, R]); xt_ = np.array([1.05, 1.42, 1.62, 1.50, 1.18, .66]); xt = np.interp(rr, tips, xt_); k = np.searchsorted(tips, rr, "right").clip(1, 5); q = (rr - tips[k - 1]) / (tips[k] - tips[k - 1]); xt = xt - .34 * np.sin(np.pi * np.clip(q, 0, 1)) * (1 - rr / R * .5) + fold * rr * .35
        for s in (-1, 1):
            c = np.linspace(0, 1, 24); X = xl[:, None] * (1 - c) + xt[:, None] * c; bil = .13 * np.sin(np.pi * c)[None] * math.cos(ph - .4); P = np.stack([X, s * (.20 + Y[:, None]) + 0 * X, .16 + bob + Z[:, None] - bil], -1); surf(P, np.stack([X, X], -1), mem)
            pt = lambda r, c_: (float(np.interp(r, rr, xl) * (1 - c_) + np.interp(r, rr, xt) * c_), s * (.20 + float(np.interp(r, rr, Y))), .16 + bob + float(np.interp(r, rr, Z)))
            O.tube([(*pt(r, .012), .085 * (1 - r / R) + .016) for r in np.linspace(0, R, 40)], .05, w)
            for tip in tips[1:5]: O.tube([(*pt(1.45 + (tip - 1.45) * j ** .8, .02 + .97 * j), .042 * (1 - j) + .010) for j in np.linspace(0, 1, 16)], .03, w)
        p = f"{out}/_vuelo/{f:02d}.exr"; os.makedirs(os.path.dirname(p), exist_ok=True); r = sc.render; r.resolution_x = r.resolution_y = CELL; sc.cycles.samples = 24; r.film_transparent = True; r.image_settings.media_type = "MULTI_LAYER_IMAGE"; r.image_settings.file_format = "OPEN_EXR_MULTILAYER"; r.filepath = p; bpy.ops.render.render(write_still=True)
        c = load(p)["Combined"]; a = np.clip(c["A"], 0, 1); x = np.stack([c[k] for k in "RGB"], -1) / np.maximum(a, .02)[..., None]; ims.append(np.dstack([np.clip(x / .30, 0, 1) ** (1 / 2.4), a]))
        for o in set(bpy.data.objects) - keep: bpy.data.objects.remove(o)
    sheet = np.concatenate([np.concatenate(ims[i:i + 6], 1) for i in range(0, N, 6)]); Image.fromarray((sheet * 255).astype(np.uint8)).save(f"{out}/dragon-vuelo.webp", quality=88, method=6); return sheet
def luna(out):
    """De mapa plano a disco visto de frente, con el borde un poco más oscuro."""
    p = O.fetch("https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_2k.jpg", os.path.join(O.CACHE, "luna.jpg")); a = np.asarray(Image.open(p).convert("RGB")).astype(float) / 255; n = 512; y, x = np.mgrid[1:-1:n * 1j, -1:1:n * 1j]; r2 = x * x + y * y; z = np.sqrt(np.maximum(0, 1 - r2)); t = .35; x2, y2 = x * math.cos(t) - y * math.sin(t), x * math.sin(t) + y * math.cos(t)
    lon, lat = np.arctan2(x2, z), np.arcsin(np.clip(y2, -1, 1)); h, w = a.shape[:2]; c = np.stack([look(a[..., k], lon / (2 * np.pi) + .5, .5 - lat / np.pi) for k in range(3)], -1); c = np.clip((c - .10) * 1.12, 0, 1) ** 1.1; c *= (.62 + .38 * z ** .6)[..., None]; Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)).save(f"{out}/luna.webp", quality=90, method=6)
def cielo(out, info):
    """El HDRI visto por la cámara de la cascada."""
    hd = "kloofendal_48d_partly_cloudy_puresky"; f = O.info(hd)["hdri"]["4k"]["hdr"]["url"]; im = bpy.data.images.load(O.fetch(f, os.path.join(O.CACHE, hd, os.path.basename(f)))); w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[..., :3]
    P, X, Y, Z, t = json.load(open(info))["cam"]; W, H = 1600, 900; v, u = np.mgrid[1:-1:H * 1j, -1:1:W * 1j]; d = np.array(Z) + np.array(X) * (u * t)[..., None] + np.array(Y) * (v * t * 9 / 16)[..., None]; d /= np.linalg.norm(d, axis=2, keepdims=True); rot = 1.2; dx, dy = d[..., 0] * math.cos(rot) - d[..., 1] * math.sin(rot), d[..., 0] * math.sin(rot) + d[..., 1] * math.cos(rot)
    s = np.stack([look(a[..., k], np.arctan2(dy, -dx) / (2 * np.pi) + .5, np.arcsin(np.maximum(d[..., 2], .01)) / np.pi + .5) for k in range(3)], -1); print("cielo", np.percentile(s, [5, 50, 95])); s = np.clip(s / 1.25 * .9, 0, 1) ** (1 / 2.2); Image.fromarray((s * 255).astype(np.uint8)).save(f"{out}/cascada-fondo.webp", quality=88, method=6)
if __name__ == "__main__":
    O.CACHE, out = sys.argv[1:3]; q = sys.argv[3:] or ["dragon", "luna", "cielo"]; os.makedirs(out, exist_ok=True)
    if "luna" in q: luna(out)
    if "cielo" in q: cielo(out, next(p for p in (f"{O.CACHE}/_escenas/cascada.json", f"{O.CACHE}/_escenas-previa/cascada.json") if os.path.exists(p)))
    if "dragon" in q: dragon(out)
