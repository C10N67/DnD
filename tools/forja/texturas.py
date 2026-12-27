"""Hornea las texturas de la forja (public/tex/) a partir de fotos CC0 de Poly Haven.

    python -I tools/forja/texturas.py CACHE SALIDA [nombre ...]

Una foto de dos metros repetida se nota enseguida. Aquí cada material sale en
un azulejo grande (de 4 a 8 casillas) que ya no se repite a la vista: la tierra
y la roca se cosen con trozos girados de la foto, los tablones barajan sus
tablas y las losas se tallan una a una. El relieve (la luz de arriba a la
izquierda y la suciedad de las juntas) va horneado en el color.

Necesita numpy y Pillow. CACHE guarda lo descargado; SALIDA suele ser public/tex.
"""
import io, json, os, sys, urllib.request
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image

CACHE, OUT = sys.argv[1], sys.argv[2]
UA = {"User-Agent": "map-asset-baker"}
SUN = np.array([-0.5, -0.6, 0.62]); SUN /= np.linalg.norm(SUN)

def fetch(url, name):
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120).read()
        with open(path + ".part", "wb") as f: f.write(data)
        os.replace(path + ".part", path)
    return path

def load(asset, size, res="2k"):
    """El color (0..1) y el relieve (0..1) de una textura, a size píxeles."""
    files = json.load(open(fetch(f"https://api.polyhaven.com/files/{asset}", f"{asset}.json")))
    dif = files.get("Diffuse") or files.get("diff") or files["Color"]
    a = Image.open(fetch(dif[res]["jpg"]["url"], f"{asset}_d_{res}.jpg")).convert("RGB")
    a = np.asarray(a.resize((size, size), Image.LANCZOS), np.float32) / 255
    h = np.zeros((size, size), np.float32)
    if "Displacement" in files:
        im = Image.open(fetch(files["Displacement"][res]["png"]["url"], f"{asset}_h_{res}.png"))
        v = np.asarray(im, np.float32); v = v[..., 0] if v.ndim == 3 else v
        lo, hi = np.percentile(v, [0.5, 99.5]); v = np.clip((v - lo) / max(1e-6, hi - lo), 0, 1)
        h = np.asarray(Image.fromarray(v).resize((size, size), Image.LANCZOS), np.float32)
    return a, h

# Todo lo que sigue es periódico: así los azulejos empalman solos
def blur(v, r):
    if r <= 0: return v
    fy = np.fft.fftfreq(v.shape[0])[:, None]; fx = np.fft.rfftfreq(v.shape[1])[None, :]
    k = np.exp(-2 * (np.pi * r) ** 2 * (fx * fx + fy * fy))
    if v.ndim == 3: return np.stack([blur(v[..., i], r) for i in range(v.shape[2])], -1)
    return np.fft.irfft2(np.fft.rfft2(v) * k, v.shape).astype(np.float32)

def noise(shape, r, seed):
    n = blur(np.random.default_rng(seed).standard_normal(shape).astype(np.float32), r)
    return n / (n.std() + 1e-9)

def lit(col, h, unit, depth, ao=1.0, sun=1.0):
    """Color con el relieve horneado. unit: píxeles por casilla; depth: cuánto sube, en casillas."""
    z = h * depth * unit
    gx = (np.roll(z, -1, 1) - np.roll(z, 1, 1)) / 2; gy = (np.roll(z, -1, 0) - np.roll(z, 1, 0)) / 2
    d = (-gx * SUN[0] - gy * SUN[1] + SUN[2]) / np.sqrt(1 + gx * gx + gy * gy)
    shade = 1 + sun * (d - SUN[2]) * 0.75
    occ = sum(np.clip(blur(h, unit * r) - h, 0, 1) * w for r, w in ((0.02, 0.9), (0.06, 0.8), (0.16, 0.6)))
    return col * np.clip(shade, 0.35, 1.6)[..., None] * np.clip(1 - ao * occ, 0.25, 1)[..., None]

def grade(col, tint=(1, 1, 1), sat=1.0, gain=1.0, mean=None):
    l = (col @ np.array([0.3, 0.59, 0.11], np.float32))[..., None]
    col = l + (col - l) * sat
    if mean is not None: col = col * (mean / float(l.mean()))
    return np.clip(col * np.array(tint, np.float32) * gain, 0, 1)

def scatter(asset, N, cells, patch, seed=1, k=7, iso=True, sharp=9):
    """Cose un azulejo de N píxeles con trozos girados y movidos de la foto."""
    unit = N / cells; S = int(round(patch * unit))
    a, h = load(asset, S)
    a = a * (a.mean((0, 1)) / np.clip(blur(a, S / 5), 0.02, 1)) ** 0.6     # sin manchas que delaten la foto
    R = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    warp = noise((N, N), unit * 0.14, seed + 5) * unit * 0.16
    acc = np.zeros((N, N, 3), np.float32); ha = np.zeros((N, N), np.float32); wsum = np.zeros((N, N), np.float32) + 1e-9
    step = N / k
    for j in range(k):
        for i in range(k):
            cx, cy = (i + 0.5 + R.uniform(-.35, .35)) * step, (j + 0.5 + R.uniform(-.35, .35)) * step
            dx = (xx - cx + N / 2) % N - N / 2; dy = (yy - cy + N / 2) % N - N / 2
            d = np.hypot(dx + warp, dy - warp) / step          # solo se tuerce la costura, no la foto
            m = d < 1.35
            ang = R.uniform(0, 2 * np.pi) if iso else R.integers(0, 2) * np.pi
            c, s = np.cos(ang), np.sin(ang); ox, oy = R.uniform(0, S, 2)
            u = (dx[m] * c - dy[m] * s + ox) % S; v = (dx[m] * s + dy[m] * c + oy) % S
            u0, v0 = u.astype(int) % S, v.astype(int) % S; fu, fv = (u - np.floor(u))[:, None], (v - np.floor(v))[:, None]
            u1, v1 = (u0 + 1) % S, (v0 + 1) % S
            col = (a[v0, u0] * (1 - fu) + a[v0, u1] * fu) * (1 - fv) + (a[v1, u0] * (1 - fu) + a[v1, u1] * fu) * fv
            hh = h[v0, u0]
            w = np.exp(-sharp * d[m] ** 2 + 2.2 * hh)
            acc[m] += col * w[:, None]; ha[m] += hh * w; wsum[m] += w
    return acc / wsum[..., None], ha / wsum, unit

def ground(asset, N=1152, cells=8, patch=3, depth=0.05, seed=1, grime=0.10, iso=True, **g):
    col, h, unit = scatter(asset, N, cells, patch, seed, iso=iso)
    col = grade(col, **g)
    col = col * (1 + grime * noise((N, N), unit * 0.7, seed + 9) * 0.6 + grime * noise((N, N), unit * 0.22, seed + 10) * 0.4)[..., None]
    return lit(col, h, unit, depth)

def boards(asset, rows_src, N=1152, cells=8, width=0.36, seed=1, patch=2.0, depth=0.035, rot=False, lengths=(2.2, 5), **g):
    """Baraja las tablas de una foto de tarima: cada hilera, con otra tabla y otro trozo de veta."""
    unit = N / cells; S = int(round(patch * unit))
    a, h = load(asset, S)
    if rot: a, h = np.rot90(a), np.rot90(h)
    R = np.random.default_rng(seed); rows = int(round(cells / width)); out = np.zeros((N, N, 3), np.float32); oh = np.zeros((N, N), np.float32)
    ys = np.linspace(0, N, rows + 1).astype(int); bh = S / rows_src
    for r in range(rows):
        y0, y1 = ys[r], ys[r + 1]; x = int(R.uniform(0, unit)); start = x
        while x < start + N:
            L = int(R.uniform(*lengths) * unit)
            if start + N - x - L < lengths[0] * unit * 0.6: L = start + N - x
            b = R.integers(rows_src); sy = ((np.linspace(b * bh + bh * .10, (b + 1) * bh - bh * .10, y1 - y0)).astype(int)) % S
            sx = (np.arange(L) + R.integers(S)) % S
            if R.random() < .5: sx = sx[::-1]
            tx = (x + np.arange(L)) % N
            tone = R.normal(1, 0.10) * (1 + np.array([1, 0, -1]) * R.normal(0, 0.025))
            out[np.ix_(np.arange(y0, y1), tx)] = a[np.ix_(sy, sx)] * tone
            yy = np.linspace(0, 1, y1 - y0)[:, None]; e = np.arange(L)[None, :] / unit
            edge = np.minimum(np.minimum(yy, 1 - yy) * width, np.minimum(e, L / unit - e))
            oh[np.ix_(np.arange(y0, y1), tx)] = np.clip(edge / 0.028, 0, 1) ** 0.6 * (0.72 + R.uniform(-.06, .06)) + 0.28 * h[np.ix_(sy, sx)] - 0.1
            for ex in (0.09, L / unit - 0.09):           # los clavos
                for ny in (0.25, 0.75):
                    cx, cy = (x + ex * unit) % N, y0 + ny * (y1 - y0); q = max(1.4, unit * 0.013)
                    gy, gx = np.mgrid[int(cy - 3 * q):int(cy + 3 * q) + 1, int(cx - 3 * q):int(cx + 3 * q) + 1]
                    k = np.clip(1.4 - np.hypot(gx - cx, gy - cy) / q, 0, 1)[..., None]
                    gy %= N; gx %= N; out[gy, gx] = out[gy, gx] * (1 - .75 * k)
            x += L
    out = grade(out, **g)
    out *= np.where(oh < 0.25, 0.35 + oh * 2.6, 1)[..., None].clip(0.3, 1)
    wear = noise((N, N), unit * 0.6, seed + 3)
    return lit(out * (1 + 0.08 * wear)[..., None], oh, unit, depth, ao=1.1)

def slabs(asset, N=1152, cells=8, seed=1, div=1, merge=0.35, split=0.25, gap=0.028, bevel=0.05, wob=0.02, patch=2.4, depth=0.07,
          crack=0.16, tilt=0.5, grout=(0.30, 0.27, 0.23), moss=0.0, var=0.12, **g):
    """Losas talladas una a una: juntas torcidas, cantos gastados, grietas y alguna hundida."""
    unit = N / cells; S = int(round(patch * unit)); a, h = load(asset, S); R = np.random.default_rng(seed)
    a = a * (a.mean((0, 1)) / np.clip(blur(a, S / 6), 0.02, 1)) ** 0.5
    G = cells * div; taken = np.zeros((G, G), bool); rects = []
    for j in range(G):
        for i in range(G):
            if taken[j, i]: continue
            w = hh = 1; r = R.random()
            if r < merge * .5 and not taken[j, (i + 1) % G] and i + 1 < G: w = 2
            elif r < merge and j + 1 < G and not taken[(j + 1) % G, i]: hh = 2
            elif r < merge * 1.25 and i + 1 < G and j + 1 < G and not taken[j:j + 2, i:i + 2].any(): w = hh = 2
            taken[j:j + hh, i:i + w] = True
            if w == hh == 1 and R.random() < split:
                c = R.uniform(.35, .65)
                rects += [(i, j, c, 1), (i + c, j, 1 - c, 1)] if R.random() < .5 else [(i, j, 1, c), (i, j + c, 1, 1 - c)]
            else: rects.append((i, j, w, hh))
    out = np.zeros((N, N, 3), np.float32) + np.array(grout, np.float32) * (0.8 + 0.25 * noise((N, N), 1.5, seed + 1))[..., None].clip(.3, 1.6)
    oh = np.zeros((N, N), np.float32) + 0.04 * noise((N, N), 2, seed + 2)
    wx, wy = noise((N, N), unit * .09, seed + 3) * wob, noise((N, N), unit * .09, seed + 4) * wob
    chip = noise((N, N), unit * .035, seed + 6) * 0.012
    for x, y, w, hh in rects:
        x, y, w, hh = x / div, y / div, w / div, hh / div
        px, py = np.arange(int(np.floor((x - .1) * unit)), int((x + w + .1) * unit)), np.arange(int(np.floor((y - .1) * unit)), int((y + hh + .1) * unit))
        ix = np.ix_(py % N, px % N); X, Y = np.meshgrid(px / unit, py / unit); X = X + wx[ix]; Y = Y + wy[ix]
        rr = R.uniform(.02, .07) / div ** .5
        qx = np.abs(X - x - w / 2) - (w / 2 - gap - rr); qy = np.abs(Y - y - hh / 2) - (hh / 2 - gap - rr)
        d = -(np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - rr) + chip[ix]
        m = np.clip(d / 0.012, 0, 1)
        q = R.integers(4); sa, sh = np.rot90(a, q), np.rot90(h, q); ox, oy = R.integers(0, S, 2); sx = np.ix_((py + oy) % S, (px + ox) % S)
        tx, ty = R.normal(0, .06 * tilt, 2); lvl = R.normal(0.62, .07 * tilt)
        z = np.clip(d / bevel, 0, 1) ** .55 * lvl + .26 * sh[sx] + tx * (X - x - w / 2) + ty * (Y - y - hh / 2)
        tone = R.normal(1, var); hue = 1 + np.array([1, .1, -1]) * R.normal(0, .035)
        c = sa[sx] * tone * hue
        if R.random() < crack and min(w, hh) * div >= 1:
            ang = R.uniform(0, np.pi); nx, ny = np.cos(ang), np.sin(ang)
            ln = np.abs((X - x - w / 2) * nx + (Y - y - hh / 2) * ny + wx[ix] * 3.5 + R.uniform(-.15, .15))
            k = np.clip(1 - ln / .014, 0, 1); z = z - k * .45; c = c * (1 - .6 * k)[..., None]
        out[ix] = out[ix] * (1 - m)[..., None] + c * m[..., None]; oh[ix] = oh[ix] * (1 - m) + z * m
    out = grade(out, **g)
    if moss:
        mm = np.clip((noise((N, N), unit * .35, seed + 8) - 1.0 + (0.45 - oh) * 2.2), 0, 1) * moss
        out = out * (1 - mm)[..., None] + np.array([.16, .2, .08], np.float32) * (0.7 + .5 * oh)[..., None] * mm[..., None]
    out *= (1 + .10 * noise((N, N), unit * .6, seed + 9))[..., None]
    return lit(out, oh, unit, depth, ao=1.0)

def cap(asset, W=1536, cells=8, H=192, seed=1, wood=False, patch=2.0, **g):
    """El lomo de un muro, visto desde arriba: una hilera de sillares (o una viga) para tender a lo largo."""
    unit = W / cells; S = int(round(patch * unit)); a, h = load(asset, S); R = np.random.default_rng(seed)
    out = np.zeros((H, W, 3), np.float32) + .05; oh = np.zeros((H, W), np.float32); x = 0.0
    nx = noise((H, W), unit * .05, seed) * .010
    while x < cells - 1e-6:
        L = R.uniform(1.8, 3.4) if wood else R.uniform(.42, .85)
        if cells - x - L < (1.6 if wood else .3): L = cells - x
        px = np.arange(int(x * unit), int((x + L) * unit)); X, Y = np.meshgrid(px / unit - x, np.linspace(0, 1, H)); n = nx[:, px]
        two = not wood and R.random() < .35; cut = R.uniform(.4, .6)
        for lo, hi in (((0, cut), (cut, 1)) if two else ((0, 1),)):
            d = np.minimum(np.minimum(X, L - X), np.minimum(Y - lo, hi - Y) * .42) + n; d = np.where((Y >= lo) & (Y <= hi), d, 0)
            m = np.clip((d - .012) / .01, 0, 1); ox, oy = R.integers(0, S, 2)
            sx = np.ix_((np.arange(H) + oy) % S, (px + ox) % S); c = a[sx] * R.normal(1, .07 if wood else .13) * (1 + np.array([1, 0, -1]) * R.normal(0, .03))
            z = np.clip(d / .07, 0, 1) ** .6 * R.normal(.65, .06) + .3 * h[sx]
            out[:, px] = out[:, px] * (1 - m)[..., None] + c * m[..., None]; oh[:, px] = oh[:, px] * (1 - m) + z * m
        x += L
    return lit(grade(out, **g), oh, unit, .07, ao=1.1, sun=.35)

def face(asset, N=1024, cells=5.33, patch=2.66, seed=1, depth=.08, **g):
    unit = N / cells; S = N // max(1, round(cells / patch)); a, h = load(asset, S); n = N // S
    a, h = np.tile(a, (n, n, 1)), np.tile(h, (n, n))
    return lit(grade(a, **g), h, unit, depth, sun=.3)

def tile(asset, N=1024, cells=4, patch=4, depth=.05, **g): return lit(grade(load(asset, N)[0], **g), load(asset, N)[1], N / cells, depth)

def carpet(asset, N=512, cells=2, seed=1):
    a, h = load(asset, N // 2); l = np.tile(a.mean(-1), (2, 2)); l = l / l.mean()
    y, x = np.mgrid[0:N, 0:N] / N * cells
    dia = np.minimum(np.abs((x + y) % 1 - .5), np.abs((x - y) % 1 - .5)); k = np.clip(1 - np.abs(dia - .06) / .02, 0, 1) * .7
    dot = np.clip(1.3 - np.hypot((x + .5) % 1 - .5, (y) % 1 - .5) / .055, 0, 1)
    k = np.maximum(k, np.minimum(dot, 1))[..., None]
    c = np.array([.36, .055, .06]) * (1 - k) + np.array([.58, .42, .17]) * k
    return lit((c * (.45 + .55 * l)[..., None]).astype(np.float32), np.tile(h, (2, 2)), N / cells, .02)

def lava(asset, N=1024, cells=6, seed=4):
    col, h, unit = scatter(asset, N, cells, 2.4, seed); R = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32); wx = noise((N, N), unit * .22, 8) * unit * .13; wy = noise((N, N), unit * .22, 9) * unit * .13
    d1 = np.full((N, N), 1e9, np.float32); d2 = d1.copy()
    seeds = []                                                # bien separadas: dos muy juntas dejan un charco de fuego entre ellas
    for q in R.uniform(0, N, (4000, 2)):
        if len(seeds) < 110 and all(np.hypot(*((q - s + N / 2) % N - N / 2)) > unit * .42 for s in seeds): seeds.append(q)
    for cx, cy in seeds:
        d = np.hypot((xx + wx - cx + N / 2) % N - N / 2, (yy + wy - cy + N / 2) % N - N / 2)
        d2 = np.where(d < d1, d1, np.minimum(d2, d)); d1 = np.minimum(d1, d)
    e = (d2 - d1) / unit; hot = np.clip(1 - e / (.05 + .03 * np.clip(noise((N, N), unit * .8, 3), -1, 1)), 0, 1)
    crust = lit(grade(col, mean=.11, sat=.5), np.clip(e / .3, 0, 1) * .7 + h * .3, unit, .12); glow = np.clip(1 - e / .22, 0, 1) ** 2
    k = (hot ** .8)[..., None]; fire = np.stack([.75 + .3 * hot, .14 + .62 * hot ** 2, .02 + .22 * hot ** 4], -1)
    return crust * (1 - k) + fire * k + glow[..., None] * np.array([.34, .07, .01])

def sea(N=512, cells=6, seed=3):
    """El oleaje para animar el agua: R y G, la pendiente; B, el encaje de la espuma. Un mar de verdad
    (espectro de Phillips) y no ruido: por eso las crestas se cruzan como en una foto."""
    R = np.random.default_rng(seed); f = np.fft.fftfreq(N) * N; kx, ky = np.meshgrid(f, f); k = np.hypot(kx, ky); k[0, 0] = 1
    c = (kx * .8 + ky * .6) / k; amp = np.exp(-(2.2 / k) ** 2) / k ** 1.72 * (.25 + .75 * c * c) * np.exp(-(k / 95) ** 2); amp[0, 0] = 0
    h = np.fft.ifft2(np.fft.fft2(R.standard_normal((N, N))) * amp).real; h /= h.std()
    h = h - .35 * np.exp(-h)                                  # crestas afiladas, valles anchos
    gx = np.roll(h, -1, 1) - np.roll(h, 1, 1); gy = np.roll(h, -1, 0) - np.roll(h, 1, 0); s = max(gx.std(), gy.std()) * 6
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32); d1 = np.full((N, N), 1e9, np.float32); d2 = d1.copy()
    wx, wy = noise((N, N), 9, 5) * 7, noise((N, N), 9, 6) * 7
    for cx, cy in R.uniform(0, N, (150, 2)):
        d = np.hypot((xx + wx - cx + N / 2) % N - N / 2, (yy + wy - cy + N / 2) % N - N / 2); d2 = np.where(d < d1, d1, np.minimum(d2, d)); d1 = np.minimum(d1, d)
    lace = np.clip(1 - (d2 - d1) / (6 + 5 * np.clip(noise((N, N), 22, 7), -1, 1.5)), 0, 1) * np.clip(.75 + .4 * noise((N, N), 3, 8), 0, 1)
    return np.stack([.5 + gx / s, .5 + gy / s, lace], -1)

JOBS = {
    "oleaje": sea,
    "planks": lambda: boards("weathered_brown_planks", 10, seed=3, width=.30, patch=2.4, mean=.31, sat=.95, tint=(1.06, .99, .88)),
    "deck": lambda: boards("weathered_planks", 9, seed=5, width=.26, patch=2.4, rot=True, lengths=(3, 6), mean=.33, sat=.9, tint=(1.03, 1, .93)),
    "flagstone": lambda: slabs("rock_3", seed=11, mean=.35, sat=.45, tint=(1, 1.01, 1.0)),
    "tiles": lambda: slabs("rock_2", seed=23, merge=.0, split=.0, gap=.012, bevel=.03, wob=.006, crack=.1, tilt=.25, var=.07, depth=.04, mean=.46, sat=.45, grout=(.42, .39, .34)),
    "cobble": lambda: tile("cobblestone_large_01", N=1024, mean=.38, sat=.6, depth=.08),
    "carpet": lambda: carpet("dirty_carpet"),
    "cave": lambda: ground("rock_ground_02", patch=3, seed=2, depth=.10, mean=.34, sat=.6),
    "dirt": lambda: ground("forest_ground_04", patch=3.2, seed=3, depth=.05, mean=.35, sat=1.0),
    "grass": lambda: ground("sparse_grass", patch=2.6, seed=14, depth=.07, mean=.27, sat=.62, tint=(.8, 1.06, .85)),
    "forest": lambda: ground("forest_leaves_02", patch=3, seed=4, depth=.06, mean=.27, sat=.85, tint=(.92, 1.05, .8)),
    "sand": lambda: ground("aerial_beach_01", patch=9, seed=5, iso=False, depth=.04, mean=.56, sat=1.2, grime=.05, tint=(1.04, 1, .92)),
    "rock": lambda: ground("rock_face_03", patch=3.6, seed=6, depth=.16, mean=.28, sat=.35),
    "snow": lambda: ground("snow_02", patch=3, seed=7, depth=.10, mean=.80, sat=.8, grime=.03),
    "mud": lambda: ground("brown_mud_leaves_01", patch=2.6, seed=8, depth=.05, mean=.24, sat=.9),
    "ash": lambda: ground("burned_ground_01", patch=2, seed=9, depth=.08, mean=.23, sat=.6),
    "basalt": lambda: ground("dark_rock", patch=3.4, seed=10, depth=.14, mean=.19, sat=.5),
    "lava": lambda: lava("dark_rock"),
    "wallstone": lambda: face("stone_wall_04", mean=.36, sat=.45, tint=(1, 1, 1)),
    "wallwood": lambda: face("dark_wooden_planks", mean=.30, sat=1.1, tint=(1.06, 1, .92)),
    "wallrock": lambda: ground("rock_face_03", N=1024, cells=5.33, patch=2.2, seed=12, depth=.2, mean=.33, sat=.4),
    "capstone": lambda: cap("rock_3", seed=2, mean=.46, sat=.35),
    "capwood": lambda: cap("rough_wood", seed=3, wood=True, patch=1.6, mean=.34, sat=1.2, tint=(1.1, .97, .82)),
}

def run(name):
    im = Image.fromarray((np.clip(JOBS[name](), 0, 1) * 255).astype(np.uint8))
    p = os.path.join(OUT, name + ".webp"); im.save(p, quality=92 if name == "oleaje" else 78, method=6)
    return name, im.size, os.path.getsize(p) // 1024

if __name__ == "__main__":
    os.makedirs(CACHE, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    names = sys.argv[3:] or list(JOBS)
    with ProcessPoolExecutor(4) as ex:
        for r in ex.map(run, names): print(*r, flush=True)
