"""Recorta las grabaciones clasicas: ~90 s, cierre en un hueco de la musica, fundidos y volumen parejo.
Uso: python -I clasica.py ORIGINALES DESTINO  (necesita av y numpy)"""
import sys, os, json, av, numpy as np
from concurrent.futures import ThreadPoolExecutor
src, dst = sys.argv[1:3]
SR = 44100
def leer(p, seg):
    c = av.open(p); r = av.AudioResampler(format="fltp", layout="stereo", rate=SR); out = []; n = 0
    for f in c.decode(audio=0):
        for g in r.resample(f): out.append(g.to_ndarray()); n += g.samples
        if n > seg * SR: break
    c.close(); return np.concatenate(out, axis=1)
def env(x, w):
    m = (x ** 2).mean(0); k = len(m) // w
    return np.sqrt(m[:k * w].reshape(k, w).mean(1) + 1e-12)
def uno(f):
    x = leer(os.path.join(src, f), 125); w = SR // 20; e = env(x, w)
    ini = int(np.argmax(e > e.max() * 0.01)); x = x[:, max(0, ini - 2) * w:]
    e = env(x, w); s = np.convolve(e, np.ones(8) / 8, "same")
    a, b = 80 * 20, min(98 * 20, len(s) - 10)
    n = (a + int(np.argmin(s[a:b]))) * w; x = x[:, :n].copy()
    i, o = int(.4 * SR), int(4 * SR)
    x[:, :i] *= np.linspace(0, 1, i) ** 2; x[:, -o:] *= np.linspace(1, 0, o) ** 1.5
    g = 10 ** (-20 / 20) / np.sqrt((x ** 2).mean()); g = min(g, 0.89 / np.abs(x).max()); x = (x * g).astype(np.float32)
    ident = os.path.splitext(f)[0]; p = os.path.join(dst, "clasica-" + ident + ".mp3")
    c = av.open(p, "w"); st = c.add_stream("libmp3lame", rate=SR); st.bit_rate = 112000; st.layout = "stereo"
    for k in range(0, n, 1152):
        fr = av.AudioFrame.from_ndarray(np.ascontiguousarray(x[:, k:k + 1152]), format="fltp", layout="stereo"); fr.sample_rate = SR; fr.pts = k
        for q in st.encode(fr): c.mux(q)
    for q in st.encode(None): c.mux(q)
    c.close()
    y = leer(p, 200)
    return ident, dict(len=round(n / SR, 6), leido=round(y.shape[1] / SR, 2), rms=round(20 * np.log10(np.sqrt((y ** 2).mean())), 1), pico=round(20 * np.log10(np.abs(y).max()), 1), kb=os.path.getsize(p) // 1024)
os.makedirs(dst, exist_ok=True)
with ThreadPoolExecutor(3) as ex:
    for i, d in ex.map(uno, sorted(os.listdir(src))): print(i, json.dumps(d, default=float))

