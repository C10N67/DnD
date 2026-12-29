"""Junta los fotogramas de muestras.py en un WebP animado y una foto fija.

    python tools/creador/empaqueta.py FOTOGRAMAS public/art/creador/muestras
"""
import glob, os, sys
from PIL import Image

src, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True)
for name in sorted(d for d in os.listdir(src) if os.path.isdir(os.path.join(src, d))):
    fr = [Image.open(p).convert("RGBA") for p in sorted(glob.glob(os.path.join(src, name, "*.png")))]
    fr[0].save(os.path.join(out, name + "-fija.webp"), quality=82, method=6)
    # La animada: la mitad de fotogramas y más pequeña, que al moverse ocupa toda en memoria
    fr = [f.resize((400, round(400 * f.height / f.width)), Image.LANCZOS) for f in fr[::2]]
    fr[0].save(os.path.join(out, name + ".webp"), save_all=True, append_images=fr[1:], duration=4800 // len(fr), loop=0, quality=62, alpha_quality=70, method=4, minimize_size=False, kmax=30)
    print(name, len(fr), *(f"{os.path.getsize(os.path.join(out, name + s)) // 1024} KB" for s in (".webp", "-fija.webp")))