"""Simula fuego en 3D y deja un cuaderno de fotogramas en gris: lo que arde en
cada punto. El color se lo da el launcher según el calor.

    python3 tools/escenas/fuego.py SALIDA antorcha|hoguera|vela [--prueba]

Es un simulador de fluidos de los de siempre (advección semilagrangiana con
corrección, flotación, confinamiento de la vorticidad y proyección de presión),
escrito aquí porque el de Blender no funciona en el módulo bpy."""
import sys, time
import numpy as np
from scipy.fft import dctn, idctn
from scipy.ndimage import gaussian_filter
from PIL import Image
from numba import njit, prange
@njit(parallel=True, fastmath=True, cache=True)
def carry(A, V, dt):
    """Lleva varios campos por la corriente, con la corrección de MacCormack y sin pasarse de los vecinos."""
    m, nx, ny, nz = A.shape; B = np.empty_like(A); C = np.empty_like(A); lo = np.empty_like(A); hi = np.empty_like(A)
    for ps in range(2):
        src = A if ps == 0 else B; sg = -dt if ps == 0 else dt
        for i in prange(nx):
            for j in range(ny):
                for k in range(nz):
                    x = min(max(i + sg * V[0, i, j, k], 0.), nx - 1.001); y = min(max(j + sg * V[1, i, j, k], 0.), ny - 1.001); z = min(max(k + sg * V[2, i, j, k], 0.), nz - 1.001)
                    a, b, c = int(x), int(y), int(z); fx, fy, fz = x - a, y - b, z - c
                    for q in range(m):
                        s = 0.; l = 1e9; h = -1e9
                        for da in range(2):
                            for db in range(2):
                                for dc in range(2):
                                    v = src[q, a + da, b + db, c + dc]; s += v * (fx if da else 1 - fx) * (fy if db else 1 - fy) * (fz if dc else 1 - fz); l = min(l, v); h = max(h, v)
                        if ps == 0: B[q, i, j, k] = s; lo[q, i, j, k] = l; hi[q, i, j, k] = h
                        else: C[q, i, j, k] = s
    for i in prange(nx):
        for q in range(m):
            for j in range(ny):
                for k in range(nz): C[q, i, j, k] = min(max(B[q, i, j, k] + .5 * (A[q, i, j, k] - C[q, i, j, k]), lo[q, i, j, k]), hi[q, i, j, k])
    return C
Q = {  # celdas (x, y, z), radio de la base, empuje, cuánto dura el combustible, remolinos, fotogramas
    "antorcha": dict(n=(56, 56, 120), r=8.5, lift=5.2, burn=.030, vort=.15, noise=.8, warm=46, px=(128, 256)),
    "hoguera": dict(n=(112, 56, 104), r=30, lift=5.0, burn=.034, vort=.16, noise=.9, warm=50, px=(256, 256)),
}
def sim(name, frames=64, tail=14, sub=3, seed=5):
    q = Q[name]; nx, ny, nz = q["n"]; R = np.random.default_rng(seed); X = np.stack(np.meshgrid(*[np.arange(k, dtype=np.float32) for k in q["n"]], indexing="ij")); V = np.zeros_like(X); F = np.zeros(q["n"], np.float32); out = []
    w = [2 - 2 * np.cos(np.pi * np.arange(k) / k) for k in q["n"]]; den = (w[0][:, None, None] + w[1][None, :, None] + w[2][None, None, :]).astype(np.float32); den[0, 0, 0] = 1
    cx, cy = (nx - 1) / 2, (ny - 1) / 2
    if name == "antorcha": base = [(0, 0, q["r"], 1)]
    else: base = [(R.uniform(-1, 1) * q["r"], R.uniform(-.35, .35) * q["r"], R.uniform(6, 12), R.uniform(.7, 1.2)) for _ in range(9)]
    ph = R.uniform(0, 6.28, (len(base), 4)); t = 0.0
    for fr in range(q["warm"] + frames + tail):
        for _ in range(sub):
            t += 1 / 24 / sub; dt = 1 / sub
            # Entra combustible por la base, con un latido propio en cada foco
            for (bx, by, r, k), p in zip(base, ph):
                puls = 1 + .22 * np.sin(t * 9 + p[0]) + .16 * np.sin(t * 15.7 + p[1]); d = np.hypot(X[0] - cx - bx - 1.6 * np.sin(t * 5 + p[2]), (X[1] - cy - by - 1.6 * np.sin(t * 6.1 + p[3]))); s = np.clip((r * puls - d) / 2, 0, 1) * np.exp(-((X[2] - 5) / 2.6) ** 2); F = np.maximum(F, np.minimum(1, s * 1.25 * k)); V[2] += s * .35 * dt * k
            T = np.sqrt(np.clip(F, 0, 1)); V[2] += T * q["lift"] * .115 * dt
            # Remolinos: sin esto la llama sale lisa como una vela
            g = [np.gradient(v) for v in V]; W = np.stack([g[2][1] - g[1][2], g[0][2] - g[2][0], g[1][0] - g[0][1]]); m = np.sqrt((W ** 2).sum(0)); N = np.stack(np.gradient(m)); N /= np.sqrt((N ** 2).sum(0)) + 1e-3; V += (q["vort"] * dt * np.cross(N, W, axis=0) * (.25 + T)).astype(np.float32)
            if _ == 0: V += q["noise"] * .5 * np.stack([gaussian_filter(R.normal(size=q["n"]).astype(np.float32), 3) * 14 for _k in range(3)]).astype(np.float32) * T * .25
            V *= .994; V += .09 * (np.stack([gaussian_filter(v, 1.0) for v in V]) - V); V[:, :, :, :1] = 0
            D = sum(np.diff(V[i], axis=i, prepend=0) for i in range(3)).astype(np.float32); p = idctn(dctn(D, type=2, workers=4) / -den, type=2, workers=4).astype(np.float32); V -= np.stack([np.diff(p, axis=i, append=np.take(p, [-1], i)) for i in range(3)])
            U = carry(np.concatenate([V, F[None]]), V, np.float32(dt)); V, F = U[:3], np.clip(U[3] - q["burn"] * dt, 0, 1).astype(np.float32)
        # Lo que se ve: el frente donde arde, sumado a lo largo de la mirada
        if fr >= q["warm"]: e = np.clip(F * 1.7, 0, 1) ** 1.2; out.append(gaussian_filter(e.sum(1), .7).T[::-1].copy())
    return np.array(out), tail
def book(G, tail, px, cols=8):
    n = len(G) - tail; B = G[tail:].copy()
    for i in range(tail): k = (i + .5) / tail; k = k * k * (3 - 2 * k); B[n - tail + i] = B[n - tail + i] * (1 - k) + G[i] * k   # la vuelta, sin salto
    B = np.clip(B / np.percentile(B[B > .2], 99.5), 0, 1) ** .8; w, h = px; A = Image.new("L", (cols * w, -(-n // cols) * h)); H, W = B.shape[1:]
    for i in range(n):
        im = Image.fromarray((B[i] * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC); a = np.asarray(im).astype(float); f = np.clip(np.minimum(np.arange(w), np.arange(w)[::-1]) / 8, 0, 1)[None] * np.clip(np.arange(h) / 14, 0, 1)[:, None]; A.paste(Image.fromarray((a * f).astype(np.uint8)), (i % cols * w, i // cols * h))
    return A
if __name__ == "__main__":
    for name in sys.argv[2:]:
        if name.startswith("-"): continue
        t = time.time(); G, tail = sim(name, 16 if "--prueba" in sys.argv else 64); A = book(G, tail, Q[name]["px"]); A.save(f"{sys.argv[1]}/{name}.png"); print(name, A.size, f"{time.time() - t:.0f} s", flush=True)
