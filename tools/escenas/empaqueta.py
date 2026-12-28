"""Convierte lo que pinta escenas.py en lo que carga el launcher.

    python3 tools/escenas/empaqueta.py CACHE/_escenas public [id ...]

Por escena: una imagen por grupo de luces (con su escala, para sumarlas en
lineal) y una hoja en gris con los datos: cercanía, cielo y máscaras, una sobre
otra. Los números van a public/js/escenas-datos.js."""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, maximum_filter
# Las luces de cada escena, en el orden en que las lee su programa: (grupo, ancho); y sus máscaras
PLAN = {
    "castillo": ([("luna", 1920), ("ventanas", 1920), ("aurora", 1280)], ["agua"]),
    "bosque": ([("luna", 1920), ("setas", 1920)], []),
    "tormenta": ([("gris", 1920), ("rayo", 1920), ("faro", 1600)], []),
    "barco": ([("gris", 960), ("rayo", 960), ("faroles", 960)], []),
    "cripta": ([("fuego", 1920), ("lejos", 1920), ("verde", 1600), ("luna", 1600)], []),
    "portal": ([("portal", 1920), ("cielo", 1920)], []),
    "portal-rocas": ([("portal", 1600), ("cielo", 1600)], []),
    "taberna": ([("hoguera", 1920), ("velas", 1920), ("noche", 1280)], []),
    "fragua": ([("lava", 1920), ("brasas", 1920), ("ambiente", 1600)], ["lava", "caida"]),
    "cascada": ([("sol", 1920), ("cielo", 1920)], ["agua", "caida"]),
    "dragon": ([("fuego", 1920), ("luna", 1920)], ["ojo"]), "dragon-cerrado": ([("fuego", 1600), ("luna", 1600)], []),
}
def chans(p):
    import OpenEXR
    with OpenEXR.File(p, separate_channels=True) as f: d = {}; [d.setdefault(k.split(".")[-2], {}).__setitem__(k.split(".")[-1], np.asarray(v.pixels, np.float32)) for k, v in f.channels().items()]
    return d
def fit(a, w, h): return np.asarray(Image.fromarray(a.astype(np.float32)).resize((w, h), Image.LANCZOS if a.shape[1] > w else Image.BICUBIC))
def pack(src, pub, i):
    luces, masks = PLAN[i]; out = os.path.join(pub, "art", "escenas", "vivas"); os.makedirs(out, exist_ok=True); info = json.load(open(f"{src}/{i}.json")); d = {"cam": info["cam"], "marcas": info["marcas"], "luz": []}; tot = 0; alpha = None
    for g, w in luces:
        c = chans(f"{src}/{i}-{g}.exr")["Combined"]; x = np.stack([c[k] for k in "RGB"], -1); w = min(w, x.shape[1]); h = round(w * 9 / 16)
        if x.shape[1] > w: x = np.stack([fit(x[..., k], w, h) for k in range(3)], -1)
        k = float(np.percentile(x.max(-1), 99.7)) * 1.5 + 1e-6; e = np.clip(x / k, 0, 1) ** (1 / 2.4); e = e + np.random.default_rng(1).normal(0, .35 / 255, e.shape); d["luz"].append(float(f"{k:.4g}"))
        im = Image.fromarray((np.clip(e, 0, 1) * 255 + .5).astype(np.uint8))
        if i in ("barco", "portal-rocas"): a = np.clip(fit(c["A"], w, h), 0, 1); im.putalpha(Image.fromarray((a * 255).astype(np.uint8)))
        p = f"{out}/{i}-{g}.webp"; im.save(p, quality=86 if w > 1000 else 90, method=6, exact=True); tot += os.path.getsize(p)
    dp = f"{src}/{i}-datos.exr"
    if os.path.exists(dp) and i not in ("barco", "portal-rocas", "dragon-cerrado"):
        c = chans(dp); z = chans(f"{src}/{i}-cerca.exr")["Combined"]["R"]; W, H = 960, 540; near = 1 / float(np.percentile(z, 99.5)); q = np.clip(near * z, 0, 1); q = fit(maximum_filter(q, 3), W, H); q = np.clip(gaussian_filter(maximum_filter(q, 3), 1.0), 0, 1); d["cerca"] = float(f"{near:.4g}")
        sheet = [q ** .5, np.clip(fit(c["Combined"]["R"], W, H) * 1.02 - .01, 0, 1)] + [np.clip(fit(chans(f"{src}/{i}-m-{m}.exr")["Combined"]["R"], W, H), 0, 1) for m in masks]
        p = f"{out}/{i}-datos.webp"; Image.fromarray((np.clip(np.concatenate(sheet), 0, 1) * 255 + .5).astype(np.uint8)).convert("L").save(p, quality=92, method=6); tot += os.path.getsize(p)
    print(f"{i}: {tot / 1024:.0f} KB", d["luz"], flush=True); return d
if __name__ == "__main__":
    src, pub = sys.argv[1:3]; js = f"{pub}/js/escenas-datos.js"; D = {}
    if os.path.exists(js): D = json.loads(re.search(r"= (\{.*\});", open(js).read(), re.S)[1])
    for i in sys.argv[3:] or PLAN: D[i] = pack(src, pub, i)
    open(js, "w").write("/* Lo escribe tools/escenas/empaqueta.py: la cámara de cada escena, dónde caen sus\n   luces en la foto y cuánto da cada una. No se toca a mano. */\nexport const DATOS = {\n" + ",\n".join(f"  {json.dumps(k)}: {json.dumps(D[k], separators=(',', ':'))}" for k in PLAN if k in D) + "\n};\n")
