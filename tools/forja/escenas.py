"""Pinta en 3D los escenarios de la forja, vistos desde arriba.

    python3 tools/forja/escenas.py CACHE SALIDA [--escala 0.4] [id ...]

Cada escena deja en SALIDA la foto (id.webp), la máscara de lo que se mueve
(id-m.webp), la miniatura (id-p.webp) y sus datos (id.json: medidas, muros,
luces y hacia dónde cae la sombra). Necesita bpy, numpy, scipy y pillow; los
modelos y texturas se bajan de Poly Haven (CC0)."""
import hashlib, inspect, json, math, os, random, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import mundo as m
from mundo import *

HIERBA = ((88, 101, 48), (106, 115, 60))  # el verde de los prados: base y calvas
E = {}
def scene(f): E[f.__name__] = f; return f

import decorados
def dec(name, i=0, k=1.0, **kw):
    """Un decorado de la biblioteca, listo para sembrar o colocar."""
    key = ("dec", name, i)
    if key not in S.cache:
        d = decorados.D.get(name) or O.P[name]; lib = os.path.join(O.CACHE, "_prep", f"dec-{name}-{i}-{hashlib.md5(inspect.getsource(d['f']).encode()).hexdigest()[:8]}.blend")
        if os.path.exists(lib): S.cache[key] = stored(lib)[0]
        else: S.cache[key] = own(lambda: d["f"](i)); store(lib, [S.cache[key]])
    return S.cache[key]
def decs(name, n): return [dec(name, i) for i in range(n)]
def tufts(mask, gap=.3, size=(.5, 1.0), tint=(.9, 1.0, .62), sat=1.0, seed=2, val=3.4): scatter(asset("grass_medium_01", each=True, sat=sat, val=val, tint=tint), spots(mask, gap, seed), size, seed)
def stones(mask, gap=.8, size=(.4, 1.3), seed=1, tint=(.9, .88, .85), sat=.5, val=.9, sink=.12): scatter([a for n in ("namaqualand_boulder_03", "namaqualand_boulder_04", "namaqualand_boulder_06", "boulder_01") for a in asset(n, 1, tint=tint, sat=sat, val=val)], spots(mask, gap, seed), size, seed, .15, sink)
def flowers(mask, gap=.5, seed=5, kinds=("flower_gazania", "celandine_01", "flower_ursinia")): scatter([a for n in kinds for a in asset(n, .35, val=1.3)], spots(mask, gap, seed), (.5, 1.2), seed)
def firs(**t): return [a for a in asset("fir_sapling_medium", each=True, **t) if a["h"] > 2]
def dusk(p=.05): sun(0, 0, 0, sky=(.42, .55, .85), amb=p * 6.5)
def block(x, y, r):
    """Un obstáculo redondo que tapa la vista."""
    q = [(round(x + math.cos(a * .7854) * r, 2), round(y + math.sin(a * .7854) * r, 2)) for a in range(9)]; S.walls.append([v for p in q for v in p])

# ---------- Costas y mar ----------
@scene
def costa():
    start(32, 20, 4); x, y = S.x, S.y; line = 19.5 + noise(.11, 4, 1) * 6 + 2.2 * np.sin(y * .22); d = line - x + noise(.6, 4, 2) * .7
    cliff = step(-1, 6, 8.5 - y + noise(.2, 3, 3) * 3) * step(-.4, .5, d); S.z = np.where(d > 0, .12 * np.abs(d) ** .8, .24 * d) + noise(.8, 5, 4) * .06; S.z += cliff * 1.3 * step(.2, 2.2, d) + noise(.25, 4, 5) * .25 * step(2, 6, d); S.z = np.clip(S.z, -2.8, 9)
    grass = step(3.4, 5.6, d + noise(.7, 5, 6) * 1.6); wet = step(.35, .02, S.z + noise(1.2, 3, 7) * .05) * (S.z > -.3); rock = np.clip(step(.7, 1.3, slope(blur(S.z, .1))) + cliff * step(3.2, 1.2, d), 0, 1)
    terrain([L("coast_sand_01", .3, val=1.25), L("sparse_grass", .26, to=HIERBA[0], bump=1.4), L("rock_face_03", .3, bump=2.5), L("coast_sand_rocks_02", .3)], [grass, rock, step(.6, .9, noise(.5, 4, 8) * .5 + .5) * step(2.4, .6, d)], wet=wet)
    stones(step(1.1, .0, np.abs(d + .2)) * (.1 + .8 * cliff), .8, (.5, 1.7)); far = [(24.5, 5.5, 2.6), (27.5, 12.5, 1.7), (22.8, 9.4, 1.3), (29.5, 3.0, 1.6), (25.8, 7.4, 1.2), (28.3, 13.4, .9)]; b = asset("namaqualand_boulder_04", 1, sat=.4, val=.6) + asset("namaqualand_boulder_06", 1, sat=.4, val=.6)
    for i, (a, c, s) in enumerate(far): put(b[i % 2], a, c, i * 77, s, z=-.35 * s)
    water(-.02, clear=.9, wave=.07, crest=.8, foamy=sum(step(s * 1.0, s * .4, np.hypot(x - a, y - c)) * .9 for a, c, s in far), shore=1.4, v=6)
    tufts(grass * (1 - rock) * .85, .26); scatter(asset("searsia_lucida", each=True, val=1.15), spots(grass * step(.05, .4, noise(.25, 3, 9)), 1.0, 3), (.7, 1.5), 3); scatter(asset("island_tree_02") + asset("island_tree_01"), spots(step(7, 9, d) * step(-.1, .3, noise(.2, 3, 10)) * .6, 2.6, 4), (.6, .95), 4)
    put(dec("boat"), 14.6, 16.6, 60, 2.6, tilt=(.05, .1)); put(asset("dead_quiver_trunk")[0], 15.4, 12.6, 30, 1.3); sun(46, -50)
@scene
def acantilado():
    start(32, 20, 11); x, y = S.x, S.y; d = 13.5 - np.hypot((x - 9) * .78, (y - 7) * 1.05) + noise(.22, 4, 1) * 3.2 + noise(.9, 4, 2) * .8; up = step(-.2, 1.1, d); S.z = up * (3.4 + noise(.3, 4, 3) * .5) + np.where(d < 0, d * .28, 0) + noise(1.3, 4, 4, ridged=True) * .55 * step(-1.5, .2, d) * step(2.2, .6, d); S.z = np.clip(S.z, -3.2, 9)
    grass = step(.9, 2.0, d + noise(.8, 4, 5) * .7); path = step(.75, .25, dline(curve([(-6, 11), (2, 11.4), (7, 9), (11.4, 7.6)])) + noise(1.2, 3, 6) * .2)
    terrain([L("rock_face_03", .28, (.8, .8, .82), bump=3), L("sparse_grass", .26, to=HIERBA[0]), L("stony_dirt_path", .3)], [grass, grass * path], bump=.09, wet=step(.5, 0, S.z) * .8)
    stones(step(1.4, .1, np.abs(d + .5)), .6, (.5, 1.8), sink=.2, val=.6); water(0, (.09, .38, .40), (.006, .045, .09), clear=.8, wave=.16, crest=1.2, shore=2.4, v=8)
    s = O.STONE((.85, .83, .78)); T = own(lambda: [O.cyl(0, 0, 0, 1.75, .5, O.STONE((.5, .48, .45)), 1.65), O.cyl(0, 0, .5, 1.45, 5.4, O.mat("white_plaster_rough_01", .5, (.95, .93, .88), sat=.6), 1.12), *[O.cyl(0, 0, 1.5 + k * 1.7, 1.36 - k * .1, .8, O.mat("red_plaster_weathered", .5, (1.0, .7, .65)), 1.31 - k * .1) for k in range(3)], O.cyl(0, 0, 5.9, 1.5, .16, s), *[O.cyl(math.cos(a) * 1.42, math.sin(a) * 1.42, 6.06, .025, .4, O.IRON(), v=8) for a in (k * .3927 for k in range(16))], O.torus(0, 0, 6.45, 1.42, .03, O.IRON()), O.cyl(0, 0, 6.06, .62, .9, O.mat(None, tint=(1, .75, .35), emit=5)), *[O.box(math.cos(a) * .66, math.sin(a) * .66, 6.06, .06, .06, .95, O.IRON(), rot=a) for a in (k * .7854 for k in range(8))], O.cyl(0, 0, 7.0, .85, .55, O.mat("rusty_metal_04", 1, (.35, .3, .3)), .08)])
    put(T, 12.4, 7.0); block(12.4, 7, 1.6); house(8.6, 5.2, 4.2, 3, 12, 1.6, "grey_roof_tiles", (.8, .8, .82), seed=3); tufts(grass * (1 - path) * .9, .25, tint=(.85, .95, .6)); scatter(asset("shrub_03", each=True, val=1.2), spots(grass * .5, .9, 6), (.6, 1.2), 6); fence = dec("dryWall", 0); [put(fence, 3 + k * 1.95, 9.7 - k * .25, 8, 1) for k in range(3)]
    put(asset("wooden_crate_02")[0], 11, 9.2, 20); put(dec("barrel"), 10.2, 9.0, 0, .9); S.lights.append([12.4, 7, 7, "#ffd27a", "pulse"]); sun(38, -60, 4.2, (1, .9, .78))
@scene
def islas():
    start(34, 21, 21); x, y = S.x, S.y; I = [(8, 7, 5.0, 3.6), (24.5, 6.5, 4.0, 3.0), (17, 15.5, 6.2, 3.6), (30.5, 16, 2.6, 2.2), (4, 17.5, 2.4, 1.7)]; d = np.max([1 - np.hypot((x - a) / rx, (y - b) / ry) for a, b, rx, ry in I], axis=0) * 3.2 + noise(.3, 4, 1) * .9; S.z = np.where(d > 0, .35 * np.abs(d) ** 1.2, .55 * d) + noise(.9, 4, 2) * .05 + noise(.35, 4, 3, ridged=True) * .3 * step(.9, 1.8, d); S.z = np.clip(S.z, -2.4, 4)
    g = step(.75, 1.3, d + noise(.8, 4, 4) * .4); terrain([L("coast_sand_01", .3, (1, .97, .9), val=1.45), L("forrest_ground_01", .3, (.85, 1, .6)), L("coral_ground_02", .3), L("rock_face_03", .3, bump=2)], [g, step(-.7, -1.4, d) * step(.1, .4, noise(.6, 3, 5)), step(.8, 1.2, slope(blur(S.z, .1)))], wet=step(.13, .02, S.z) * (S.z > -.2))
    water(0, (.10, .62, .58), (.006, .12, .22), clear=1.5, wave=.05, crest=.35, shore=.75, v=5); palms = decs("palm", 3); scatter(palms, spots(g * .7, 1.5, 1), (2.6, 3.8), 1); scatter(palms, spots(step(.3, .5, d) * step(1.0, .8, d) * .2, 1.6, 2), (2.2, 3.2), 2); scatter(asset("shrub_04", each=True, val=1.3) + decs("fern", 3), spots(g * .8, .55, 3), (.7, 1.4), 3); stones(step(.7, 0, np.abs(d)) * .16, .9, (.4, 1.3)); put(dec("wreck"), 24.2, 9.9, 25, 1.1); put(dec("boat"), 12.6, 9.4, 100, 2.4, z=0); sun(55, -40, 5, amb=.9)
@scene
def mar():
    start(34, 22, 31); S.z = S.z - 6 + noise(.2, 3, 1); water(0, (.03, .22, .26), (.006, .06, .10), clear=1.2, wave=.42, crest=1.6, size=26, wind=(1, .5), v=11, foam=.95, foamy=step(1.25, .85, blob(17.5, 11, 9.8, 2.9)) * .75 + step(1.6, .7, blob(6.5, 11, 6, 1.6)) * .6)
    ship = asset("ship_pinnace", 20)[0]; put(ship, 17.5, 11, 270, 1, z=-1.6); sun(40, -55, 3.2, (1, .93, .85), 3, (.55, .68, .9), 1.0)
@scene
def tormenta():
    start(34, 22, 32); S.z = S.z - 6; water(0, (.02, .12, .16), (.004, .03, .055), clear=1.2, wave=.75, crest=2.0, size=30, wind=(1, .3), v=14, foamy=step(1.3, .8, blob(17, 11, 3.2, 9)) * .9); put(asset("dutch_ship_medium", 18)[0], 17, 11, 78, 1, z=-1.7, tilt=(.05, .06)); sun(35, -70, 1.3, (.6, .75, 1), 12, (.35, .5, .75), .5); lamp(9.4, 10.0, 3.6, 260, r=.15, spread=5); lamp(24.4, 12.4, 3.2, 160, r=.15, spread=4)
@scene
def arrecife():
    start(32, 20, 41); x, y = S.x, S.y; n = noise(.14, 4, 1); S.z = noise(.3, 5, 2) * .5 + step(.05, .45, n) * 1.5 + noise(1.2, 4, 3, ridged=True) * .4 * step(0, .4, n) - step(.1, .5, -n) * 1.2; r = step(.0, .25, n + noise(.9, 3, 4) * .2)
    rip = np.sin(y * 7 + noise(.5, 3, 5) * 5) * .025 * (1 - r); S.z += rip; terrain([L("coast_sand_01", .3, (.95, .95, .85), val=1.4), L("coral_ground_02", .35, (1.1, .9, .85), sat=1.2, bump=2), L("coral_gravel", .35)], [r, step(.35, .6, noise(.7, 4, 6) * .5 + .5) * (1 - r)], bump=.07)
    for nme, k, gap, sc, dn in (("coral", 4, .85, (.6, 1.4), .75), ("brainCoral", 2, 1.3, (.6, 1.5), .4), ("tableCoral", 2, 1.4, (.7, 1.4), .45), ("tubeSponge", 2, 1.5, (.6, 1.2), .35), ("anemone", 2, 1.1, (.5, 1.0), .35)): scatter(decs(nme, k), spots(r * dn, gap, len(nme)), sc, len(nme), .1, .03)
    scatter(decs("kelp", 2), spots(step(.1, .5, noise(.2, 3, 8)) * .5, 1.2, 9), (.8, 1.7), 9); scatter(decs("starfish", 2) + asset("lambis_shell", .5), spots((1 - r) * .12, .8, 10), (.5, 1), 10); stones(r * .35, 1.2, (.5, 1.7), tint=(.8, .85, .8)); put(dec("giantClam"), 9, 13, 30, 1.2); put(dec("wreck"), 22, 6.2, -25, 1.7); put(dec("amphora"), 24.8, 8.2, 0, .8); put(asset("treasure_chest")[0], 20.4, 8, 20, 1.2)
    caust(); sun(62, -30, 5.2, (.45, .95, 1.0), 1, (.10, .42, .62), 1.25)
def caust():
    """La luz que baila en el fondo: un velo que deja pasar el sol por una red."""
    N = Nodes("velo"); co = N.n("TexCoord", out=3); w = N.n("TexNoise", {"Vector": co, "Scale": .7, "Detail": 2.0}, out=1); v = N.n("VectorMath", [co, N.n("VectorMath", {0: w, 3: 1.1}, operation="SCALE")], operation="ADD"); a = N.n("TexVoronoi", {"Vector": v, "Scale": .75}, feature="DISTANCE_TO_EDGE"); k = N.n("MapRange", {0: a, 1: .0, 2: .3, 3: 1.0, 4: .22}); N.t.links.new(N.n("BsdfTransparent", {0: N.n("CombineColor", [k, k, k])}), N.out.inputs[0])
    o = grid(np.full_like(S.z, 5.0), "velo"); o.data.materials.append(N.m); o.visible_camera = False
@scene
def puerto():
    start(34, 22, 51); x, y = S.x, S.y; q = 8.2; S.z = np.where(y < q, .55, -2.2) + 0; terrain([L("cobblestone_floor_08", .28, (.8, .78, .75)), L("dirty_concrete", .3)], [step(.55, .8, noise(.35, 4, 1) * .5 + .5) * .5]); [O.box(-4 + k * 1.02, -q, .1 - .7, 1.0, .5, 1.24, O.STONE((.5 + .06 * (k % 3),) * 3), bevel=.03) for k in range(43)]
    pr = dec("pier", 0); pr2 = dec("pier", 1); [put(pr if k % 3 else pr2, 7.0, 9.8 + k * 2.95, 90, 1, z=.12) for k in range(4)]; [put(pr, 23.0, 9.8 + k * 2.95, 90, 1, z=.12) for k in range(4)]; [put(pr2 if k else pr, 25.6 + k * 2.9, 15.6, 0, 1, z=.12) for k in range(2)]
    water(0, (.06, .25, .26), (.008, .05, .07), clear=.7, wave=.045, crest=.1, shore=.35, foam=.6, v=4); put(asset("ship_pinnace", 17)[0], 14.8, 15.4, 0, 1, z=-1.4); put(dec("boat"), 4.6, 12.4, 10, 2.6, z=.02); put(dec("boat"), 27, 12.6, 80, 2.5, z=.02); put(dec("boat"), 20.6, 18.6, 170, 2.6, z=.02)
    house(4.5, 1.4, 7, 4, 0, 2.2, "clay_roof_tiles_02", (.95, .8, .75), seed=1); house(13.5, 1.0, 8, 4.4, 0, 2.6, "roof_slates_02", (.8, .85, .95), seed=2); house(23, 1.6, 7.4, 4, 0, 2.2, "clay_roof_tiles", (.9, .75, .65), seed=3); house(31, 1.2, 5.6, 4.6, 0, 2.4, "roof_slates_03", (.85, .85, .9), seed=4)
    R = random.Random(5); stuff = [dec("crate", 0), dec("crate", 1), dec("barrel"), asset("wooden_crate_02")[0], asset("wooden_crate_01")[0], dec("sacks", 0)]
    for cx, cy, n in ((3, 6.4, 7), (10.6, 5.6, 9), (18.6, 6.6, 8), (27.5, 5.8, 9), (32, 7, 5)): [put(R.choice(stuff), cx + R.gauss(0, .8), cy + R.gauss(0, .6), R.uniform(0, 360)) for _ in range(n)]
    put(dec("fishNet"), 20.8, 5.6, 20, 1.2); put(dec("anchor"), 8.6, 6.8, 40, 1.1); put(dec("ropeCoil"), 6.6, 7.4, 0, .8); put(dec("ropeCoil"), 24, 7.5, 0, .8); [put(dec("crabTrap"), a, b, r) for a, b, r in ((22.6, 6.8, 10), (22.9, 5.9, 70), (31, 5.4, 30))]; put(dec("cart"), 15.4, 5.4, 20, 1.9); put(dec("marketStall", 1), 29.3, 7.0, 0, 1); sun(42, -40, 4.2)

# ---------- Praderas, ríos y bosques ----------
def river(pts, w, depth=.8, bank=1.6, seed=70):
    """Excava un cauce y devuelve la distancia a su eje."""
    c = curve(pts, 14); d = dline(c) + noise(.5, 4, seed) * .5; S.z = S.z - depth * step(w + bank, w * .35, d); return d
@scene
def pradera():
    start(32, 20, 61); x, y = S.x, S.y; S.z = noise(.12, 4, 1) * .7; d = river([(-6, 4), (4, 6.4), (11, 4.6), (17, 9), (22, 14.5), (29, 14), (38, 17)], .9); path = dline(curve([(6, 26), (8.5, 17), (13, 12), (16.4, 9.4), (20, 5), (22, -6)])) + noise(1, 3, 2) * .2; p = step(.62, .3, path); g = step(1.0, 1.7, d + noise(1, 4, 3) * .4)
    terrain([L("rocks_ground_05", .35), L("sparse_grass", .25, to=HIERBA[0]), L("leafy_grass", .3, to=HIERBA[1]), L("grass_path_2", .28, (1, .95, .85))], [g, g * step(.35, .7, noise(.25, 4, 4) * .5 + .5), p], wet=step(1.3, .8, d))
    water(float(np.median(S.z[d < .5])) + .42, (.07, .20, .18), (.010, .055, .065), clear=1.0, wave=.015, foam=.35, shore=.35, v=3); br = dec("stoneBridge"); put(br, 16.9, 8.9, -48, 1.25, z=.05)
    tufts(g * (1 - p) * .95, .2, (.5, 1.15), (.85, 1.0, .5)); flowers(g * (1 - p) * step(.0, .4, noise(.3, 3, 5)), .36); scatter(asset("jacaranda_tree", 7.5, val=1.05, tint=(.75, 1.0, .55)), ([4.5, 27.5, 26, 11.5], [14.5, 5.5, 18.6, 1.0]), (.85, 1.15), 5); scatter(asset("searsia_lucida", each=True, val=1.2, tint=(.85, 1.05, .7)), spots(g * step(.25, .5, noise(.3, 3, 6)) * (1 - p) * .5, 1.2, 7), (.6, 1.3), 7); stones(step(.6, .1, np.abs(d - 1.1)) * .3, .6, (.25, .9)); sun(50, -45, 4.6, (1, .95, .84))
@scene
def rio():
    start(32, 20, 63); x, y = S.x, S.y; S.z = .9 + noise(.14, 4, 1) * .8; d = river([(-6, 15), (3, 13.5), (9, 9), (15.5, 10.6), (21, 8), (26, 3.6), (39, 1)], 2.5, 2.2, 1.7); g = step(2.8, 4.2, d + noise(.7, 4, 3)); r = step(.65, 1.1, slope(blur(S.z, .12)))
    terrain([L("river_small_rocks", .35), L("sparse_grass", .26, to=HIERBA[0]), L("rock_face_03", .3, bump=2.5), L("forrest_ground_01", .3)], [g, r, g * step(.45, .75, noise(.3, 4, 4) * .5 + .5)], wet=step(2.9, 2.2, d), bump=.07); rap = step(.1, .45, noise(.5, 4, 5)) * step(2.4, .6, d); stones(step(3.4, 1.0, d) * .5, .75, (.35, 1.5), sat=.35, val=.75)
    lv = float(np.median(S.z[d < 1])) + .75; water(lv, (.09, .24, .22), (.010, .065, .075), clear=1.0, wave=.05, crest=.6, foamy=rap * .75, shore=.9, foam=.95, v=4); tufts(g * (1 - r) * .8, .24); scatter(firs(val=1.25), spots(step(4.5, 6, d) * .8, 1.7, 2), (.5, 1.0), 2); scatter(asset("shrub_02", each=True, val=1.2), spots(g * .3, 1.3, 4), (.4, .8), 4); put(asset("dead_tree_trunk")[0], 12.6, 9.8, 65, 1.4, z=lv - .15); put(asset("dead_tree_trunk_02")[0], 24.6, 5.8, 20, 1.2, z=lv - .1); sun(48, -40)
@scene
def bosque():
    start(32, 20, 64); x, y = S.x, S.y; S.z = noise(.14, 5, 1) * 1.0; path = dline(curve([(-6, 14), (4, 12.5), (10, 14.5), (16, 10.5), (22, 9), (27, 5), (38, 4)])) + noise(.8, 3, 2) * .35; p = step(.9, .4, path); cl = step(6.4, 4.8, np.hypot(x - 16.5, y - 9.6) + noise(.5, 3, 3)); free = np.clip(step(1.7, 2.6, path) - cl, 0, 1)
    terrain([L("forest_leaves_02", .3, (.9, .85, .7)), L("forrest_ground_01", .3, (.8, .95, .6)), L("brown_mud_leaves_01", .3), L("mossy_rock", .3)], [step(.3, .7, noise(.35, 4, 4) * .5 + .5), np.clip(p + cl * .5, 0, 1), step(.6, .8, noise(.6, 4, 5) * .5 + .5) * free], bump=.06)
    fr = decs("fern", 3); scatter(fr, spots(free * .75, .55, 1), (.6, 1.3), 1); tufts(free * .5, .35, tint=(.8, 1, .55)); scatter(firs(val=1.15), spots(free * .7, 2.0, 2), (.65, 1.25), 2); scatter(asset("jacaranda_tree", 6.5, val=.95, tint=(.7, 1.0, .5)), spots(free * .45, 5.2, 3), (.8, 1.2), 3); stones(free * .2, 1.2, (.4, 1.5), sat=.6); [put(asset(n)[0], a, b, r, s) for n, a, b, r, s in (("dead_tree_trunk", 14.6, 8.4, 20, 1.1), ("dead_tree_trunk_02", 18.9, 8.2, 100, 1.0), ("tree_stump_01", 19.4, 11.6, 0, 1), ("tree_stump_02", 13.6, 11.6, 0, 1))]; put(dec("campfire"), 16.6, 9.6, 0, 1.1); lamp(16.6, 9.6, 1.15, 90, spread=5); sun(60, -35, 5, (1, .94, .8), amb=1.15)
@scene
def mediterraneo():
    start(32, 20, 65); x, y = S.x, S.y; S.z = noise(.1, 4, 1) * 1.6 + noise(.45, 4, 2) * .25; path = dline(curve([(-6, 4), (5, 6), (12, 11), (19, 11), (25, 15), (38, 15.5)])) + noise(.9, 3, 3) * .3; p = step(.85, .4, path); rk = step(.35, .6, noise(.3, 4, 4))
    terrain([L("dry_ground_rocks", .28, (1.05, .92, .75)), L("withered_grass", .28, (1, .95, .7)), L("rocky_terrain_02", .25), L("stony_dirt_path", .3, (1.1, 1, .85))], [step(.3, .65, noise(.25, 4, 5) * .5 + .5), rk, p], bump=.07); free = 1 - step(1.5, .9, path)
    stones(rk * .5 + .04, .9, (.4, 1.6), tint=(1, .94, .82), sat=.7); tufts(free * .6, .28, tint=(1.15, 1.0, .5), sat=.8); scatter(asset("shrub_02", each=True, val=1.15) + asset("searsia_lucida", each=True, val=1.1), spots(free * .5, .95, 1), (.35, .85), 1); scatter(asset("shrub_04", each=True, val=1.3) + asset("flower_heliophila", .4), spots(free * .4, .6, 2), (.6, 1.2), 2); scatter(asset("island_tree_01", val=1.15) + asset("island_tree_02", val=1.15), spots(free * step(-.2, .1, noise(.15, 3, 6)) * .85, 2.7, 3), (.7, 1.1), 3); [put(dec("dryWall", k % 2), 20.5 + k * 1.9, 7.6 + k * .5, 14, 1.05) for k in range(5)]; put(dec("brokenColumn", 0), 9.4, 4.6, 0, 1.2); put(dec("fallenColumn"), 7.0, 3.6, 30, 1.1); sun(56, -40, 5.2, (1, .94, .82))
@scene
def jungla():
    start(32, 20, 66); x, y = S.x, S.y; S.z = noise(.14, 5, 1) * .9 + .3; d = river([(-6, 17), (5, 15), (12, 17.2), (20, 13.6), (26, 15.5), (38, 12)], 1.3, 1.1); path = dline(curve([(17, 14), (15, 10), (17.5, 6.6)])) + noise(.8, 3, 2) * .3; ru = step(5.2, 4.0, np.hypot(x - 17, (y - 5.4) * 1.2) + noise(.6, 3, 9) * .8); S.z = S.z * (1 - ru) + .5 * ru; free = step(1.6, 2.6, d) * (1 - ru) * step(.6, 1.2, path)
    terrain([L("brown_mud_leaves_01", .3, (.85, .8, .65)), L("forrest_ground_01", .3, (.6, .85, .4), sat=1.2), L("rock_tile_floor_02", .25, (.75, .82, .65), bump=1.8), L("mud_forest", .3)], [step(.25, .6, noise(.4, 4, 3) * .5 + .5), ru * step(.2, .5, noise(.8, 4, 4) * .5 + .6), step(1.8, 1.0, d)], wet=step(2.0, 1.2, d), bump=.07); lv = float(np.median(S.z[d < .8])) + .55; water(lv, (.13, .24, .13), (.03, .09, .05), clear=.45, wave=.012, foam=.3, shore=.3, v=3)
    scatter(decs("bigLeaves", 3), spots(free * .9, .95, 1), (.6, 1.4), 1); scatter(decs("fern", 3), spots((free + .3 * ru) * .8, .55, 2), (.8, 1.7), 2); scatter(asset("calathea_orbifolia_01", 1.1, val=1.3) + asset("pachira_aquatica_01", 1.4, val=1.3), spots(free * .4, 1.3, 3), (.8, 1.5), 3); scatter(decs("junglePalm", 3), spots(free * .75, 2.4, 4), (.8, 1.4), 4); scatter(asset("jacaranda_tree", 7.5, val=.95, tint=(.6, 1.0, .45)), spots(free * .5, 5, 5), (.8, 1.15), 5)
    put(dec("idol"), 17.2, 3.4, 0, 1.5); block(17.2, 3.3, 1.2); [put(dec("brokenColumn", k % 2), a, b, k * 40, 1.1) for k, (a, b) in enumerate(((14, 4), (20.4, 4), (13.8, 7), (20.4, 7.2)))]; put(dec("fallenColumn"), 21.2, 9.2, 60, 1.1); [lamp(a, 5.0, 1.0, 60, spread=3.5) for a in (15.6, 18.8)]; [put(dec("brazier"), a, 5.0) for a in (15.6, 18.8)]; put(asset("root_cluster_01")[0], 11.4, 8.4, 0, 1.2); sun(58, -30, 4.2, (1, .97, .8), amb=.7)
@scene
def cienaga():
    start(32, 20, 67); x, y = S.x, S.y; n = noise(.16, 4, 1) + noise(.5, 4, 2) * .3; S.z = n * 1.3 - .05; path = dline(curve([(-6, 11), (4, 10), (11, 12.5), (18, 9), (25, 10.5), (38, 7)])); g = step(.05, .3, S.z)
    terrain([L("brown_mud_02", .3, (.75, .72, .6)), L("mud_forest", .3, (.8, .85, .6)), L("forrest_ground_01", .3, (.65, .8, .45))], [step(-.1, .15, S.z), g * step(.4, .7, noise(.4, 4, 3) * .5 + .5)], wet=step(.3, 0, S.z), bump=.06); scum = step(.15, .5, noise(.35, 5, 4)); water(0, (.12, .15, .06), (.025, .045, .025), clear=.35, wave=.006, foam=0, shore=0, v=3)
    al = grid(np.where(scum > .5, .012, -.3), "lentejas"); al.data.materials.append(O.mat("moss_wood", .6, (.5, .75, .25), .95, sat=1.1)); scatter(decs("reeds", 2), spots(step(.35, .0, np.abs(S.z)) * .8, .5, 1), (.8, 1.7), 1); scatter(decs("deadTree", 3), spots(step(-.5, .0, S.z) * .6, 2.4, 2), (2.6, 4.8), 2); scatter(asset("searsia_lucida", each=True, val=.9, sat=.7), spots(g * .5, 1.2, 3), (.6, 1.4), 3); tufts(g * .7, .28, tint=(.8, .9, .5), sat=.7); scatter(asset("root_cluster_01"), spots(step(.4, 0, np.abs(S.z)) * .2, 2.0, 4), (.7, 1.2), 4)
    R = random.Random(3); c = curve([(-3, 11), (4, 10), (11, 12.5), (18, 9), (25, 10.5), (35, 7.6)], 60); acc = 0
    for (a, b), (e, f) in zip(c, c[1:]):
        acc += math.hypot(e - a, f - b)
        if acc > .24: acc = 0; R.random() < .06 or O.box(a, -b, .28, .21, 1.35 + R.uniform(-.1, .1), .05, O.WOOD(1 + R.random() * .1, (R.uniform(.4, .55), .4, .32)), rot=-math.atan2(f - b, e - a) + R.uniform(-.06, .06))
    house(24.5, 4.6, 3.6, 2.8, -12, 1.4, "thatch_roof_angled", (.7, .62, .45), "weathered_brown_planks", 1.1, seed=2); put(dec("cauldron"), 21.6, 6.2, 0, 1.1); lamp(21.6, 6.2, .8, 70, (.35, 1, .3), spread=4); lamp(11, 11.9, 1.0, 40, spread=3); put(dec("lantern"), 11, 11.8, 0, 1.2); sun(50, -50, 2.4, (.95, .97, .82), 14, (.55, .65, .62), 1.15)

# ---------- Secos ----------
@scene
def sabana():
    start(32, 20, 71); x, y = S.x, S.y; S.z = noise(.1, 4, 1) * .7; pond = blob(23, 13.5, 4.2, 2.6) + noise(.5, 3, 2) * .35; S.z = S.z * step(.9, 1.6, pond) - .55 * step(1.2, .4, pond); path = dline(curve([(-6, 16), (6, 14), (14, 9), (19.5, 11.6)])) + noise(.8, 3, 3) * .3
    terrain([L("withered_grass", .26, to=(168, 134, 66)), L("red_dirt_mud_01", .3, (1.1, .95, .8)), L("mud_cracked_dry_03", .3, (1, .85, .7))], [np.clip(step(.55, .8, noise(.22, 4, 4) * .5 + .5) + step(.8, .35, path), 0, 1), step(1.75, 1.15, pond)], wet=step(1.15, .9, pond)); water(-.12, (.22, .19, .10), (.07, .08, .05), clear=.35, wave=.006, foam=0, shore=0, v=3)
    free = step(1.5, 1.9, pond) * step(.5, .9, path); tufts(free * .9, .19, (.6, 1.4), (1.45, 1.2, .55), .8, val=3.6); scatter(asset("searsia_burchellii", 5.2, val=3.4, sat=.9, tint=(1.0, 1.0, .6)), spots(free * .6, 4.6, 1), (.65, 1.25), 1); scatter(asset("wild_rooibos_bush", 1.2, each=True, val=7), spots(free * .35, 1.1, 2), (.5, 1.2), 2); stones(free * .08, 1.4, (.5, 2.2), tint=(1.15, .85, .65), sat=.9); [put(asset("namaqualand_boulder_0%d" % k, 1, tint=(1.15, .82, .6))[0], a, b, k * 50, s) for k, a, b, s in ((3, 6.4, 5.2, 3.2), (4, 8.6, 4.4, 2.4), (6, 5.2, 7, 2))]; block(6.8, 5.2, 1.9); put(dec("skullPile", 0), 15.6, 14.8, 0, .6); put(asset("dead_quiver_trunk")[0], 19.2, 16.4, 20, 1.5); sun(38, -55, 5, (1, .87, .66))
def dunes(a=1.0, seed=1):
    """Dunas: lomo suave a barlovento y caída brusca a sotavento."""
    u = (S.x * .9 + S.y * .35) * .17 + noise(.07, 3, seed) * 1.5; f = u - np.floor(u); prof = np.where(f < .72, step(0, .72, f), 1 - step(.72, 1.0, f)); amp = (noise(.09, 3, seed + 1) * .5 + .75); w = np.sin((S.x * 1.0 + S.y * .5) * 9 + noise(.6, 3, seed + 2) * 5 + noise(.15, 2, seed + 3) * 8); return (prof * amp * 1.7 + w * .016) * a
@scene
def desierto():
    start(32, 20, 72); x, y = S.x, S.y; rk = step(-.02, .25, noise(.13, 3, 5) - .22); S.z = dunes() * (1 - rk * .8); terrain([L("aerial_sand", .2, (1.18, 1.0, .62), bump=.5), L("sandstone_cracks", .28, (1.1, .85, .6), bump=2)], [rk * step(.3, .55, noise(.8, 4, 6) * .5 + .5)], bump=.03, macro=.12); stones(rk * .5, 1.0, (.4, 1.9), tint=(1.2, .88, .62), sat=.9); scatter(decs("saguaro", 3), spots(rk * .35, 2.2, 2), (.9, 1.7), 2); scatter(decs("barrelCactus", 2) + decs("agave", 2), spots(rk * .4, 1.2, 3), (.7, 1.3), 3); scatter(asset("wild_rooibos_bush", 1.1, each=True, val=3.2, tint=(1.2, 1, .7)), spots(np.full_like(x, .06), 1.3, 4), (.5, 1.1), 4)
    put(dec("giantSkeleton"), 21.5, 13.2, 24, 1.35, sink=.35, tilt=(.05, -.03)); put(dec("obelisk"), 8.2, 6.2, 15, 1.4, tilt=(.12, .1), sink=.3); [put(dec("brokenColumn", k % 2), a, b, 0, 1.2, sink=.15) for k, (a, b) in enumerate(((10.6, 7.6), (6, 8.4), (11.4, 4.4)))]; sun(35, -60, 5, (1, .90, .72), amb=.75)
@scene
def oasis():
    start(32, 20, 73); x, y = S.x, S.y; p = blob(16.5, 10, 5.8, 3.4) + noise(.35, 4, 1) * .45; S.z = dunes(.8, 11) * step(1.6, 2.8, p) + .12 - .9 * step(1.25, .4, p); g = step(2.0, 1.35, p + noise(.8, 4, 2) * .3); terrain([L("aerial_sand", .2, (1.18, 1.0, .62), bump=.5), L("sparse_grass", .28, to=HIERBA[0]), L("damp_sand", .3, val=1.2)], [g, step(1.3, 1.0, p)], wet=step(1.22, 1.0, p), bump=.035); water(-.08, (.08, .40, .38), (.010, .12, .15), clear=.9, wave=.01, foam=.25, shore=.25, v=3)
    e = step(1.15, 1.35, p); scatter(decs("palm", 3), spots(g * e * .8, 1.7, 1), (2.8, 4.2), 1); tufts(g * e * .9, .25, tint=(.85, 1.05, .5)); scatter(decs("reeds", 2), spots(step(.2, .05, np.abs(p - 1.08)) * .7, .5, 2), (.7, 1.3), 2); scatter(decs("fern", 3) + decs("agave", 2), spots(g * e * .3, .9, 3), (.7, 1.3), 3); put(dec("pavilion", 2), 25.6, 5.4, 0, 1.15); block(25.6, 5.4, 1.7); [put(dec("tent", k), a, b, r, 1) for k, a, b, r in ((0, 27.8, 9.8, 100), (2, 6.4, 15.2, 30))]; put(dec("campfire"), 24.6, 9, 0, 1); lamp(24.6, 9, 1.15, 50, spread=4); put(dec("rug"), 24.4, 7.6, 10, 1.8); put(dec("sacks", 0), 27.6, 7.6); put(dec("amphora"), 23.4, 5.6, 0, 1); put(dec("wickerBox"), 23.0, 6.3); stones(e * .04, 1.3, (.4, 1.4), tint=(1.2, .9, .65)); sun(48, -45, 5.2, (1, .92, .76))
@scene
def pedriza():
    start(32, 20, 74); x, y = S.x, S.y; n = noise(.13, 4, 1); S.z = n * 1.8 + step(.1, .3, noise(.22, 4, 2)) * .9 + noise(1.0, 4, 3, ridged=True) * .25; rk = step(.75, 1.15, slope(blur(S.z, .1)) + noise(.8, 3, 4) * .3); path = dline(curve([(-6, 15), (6, 13), (13, 15), (20, 10.6), (28, 11), (38, 6)])) + noise(.8, 3, 5) * .3; p = step(.8, .35, path); free = step(.9, 1.5, path)
    terrain([L("aerial_grass_rock", .24, (1, .95, .8), sat=.7), L("rock_boulder_dry", .3, (1.05, 1, .95), sat=.6, bump=2.2), L("rocks_ground_02", .3), L("gravelly_sand", .3)], [rk, step(.4, .65, noise(.4, 4, 6) * .5 + .5), p], bump=.09); a = np.clip(step(.0, .35, n) + .12, 0, 1) * free; stones(a * .8, .95, (.7, 2.0), tint=(1.05, 1, .95), sat=.45, val=1.05); bs = [b for k in (3, 4, 6) for b in asset(f"namaqualand_boulder_0{k}", 1, tint=(1.05, 1, .95), sat=.4, val=1.05)]; px, py = spots(a * .55, 3.0, 8); scatter(bs, (px, py), (2.6, 4.2), 8, .2, .2); [block(u, v, 1.35) for u, v in zip(px, py) if 1 < u < 31 and 1 < v < 19]
    stones(free * .5, .4, (.12, .4), 9, sat=.4); tufts(free * .45, .3, tint=(1.1, 1, .6), sat=.7); scatter(asset("shrub_02", each=True, val=1.1), spots(free * .3, 1.3, 3), (.3, .7), 3); scatter(asset("island_tree_03", val=1.2), spots(free * .25, 3.6, 4), (.7, 1.0), 4); sun(44, -50, 4.8, (1, .95, .86))
@scene
def montana():
    start(32, 20, 75); x, y = S.x, S.y; r = noise(.09, 6, 1, .55, True); side = np.abs(dline(curve([(-8, 15), (3, 14), (11, 9.5), (19, 11), (26, 7), (40, 5)])) + noise(.35, 4, 2) * 1.0); up = step(2.0, 5.2, side); south = y > np.interp(x, [-8, 3, 11, 19, 26, 40], [15, 14, 9.5, 11, 7, 5]); S.z = np.where(south, -up * (4.0 + r * 2.5), up * (2.2 + r * 4.8)) + noise(.8, 5, 3, ridged=True) * .7 * step(1.6, 3, side) + noise(.6, 4, 4) * .12
    s = slope(blur(S.z, .08)); sn = step(1.7, 1.0, slope(blur(S.z, .45)) + noise(.5, 3, 5) * .25) * step(2.4, 3.6, S.z + noise(.3, 3, 6)); terrain([L("rock_face_03", .22, (.9, .9, .92), bump=3), L("rocks_ground_02", .3), L("sparse_grass", .26, to=HIERBA[0]), L("snow_02", .3, val=1.1)], [step(1.9, 1.2, side), step(1.0, .5, s) * step(1.2, .5, S.z) * step(1.7, 2.6, side) * .9, sn], bump=.1); stones(step(3.2, 1.6, side) * step(1.3, 1.9, side) * .5, .8, (.4, 1.6), sat=.3, val=.8); scatter(firs(val=1.1), spots(step(1.1, .5, s) * step(2.4, 3.4, side) * step(2.6, 1.6, S.z) * .4, 1.8, 2), (.4, .8), 2); outline(np.where(south, -1, 1) * step(2.2, 3.4, side) - .5, .0, .25)
    put(dec("signpost"), 4.4, 12.4, 0, 1.2); sun(54, -40, 4.6, (1, .94, .86), amb=1.25)
@scene
def canon():
    start(32, 20, 76); x, y = S.x, S.y; d = dline(curve([(-8, 6), (4, 8), (12, 13), (20, 10), (27, 12.5), (40, 9)])) + noise(.3, 5, 1) * 1.7; t = step(2.2, 7, d) * 5; k = np.floor(t); f = t - k; S.z = (k + step(.55, 1, f)) * 1.0 + noise(1.2, 4, 2, ridged=True) * .25; s = slope(blur(S.z, .06)); terrain([L("red_sand", .28, (1.1, .9, .8)), L("rock_face_04", .26, (1.35, .82, .58), sat=1.1, bump=3), L("terrain_red_01", .25, (1.15, .95, .85)), L("dry_riverbed_rock", .3, (1.1, .85, .7))], [step(.7, 1.2, s), step(.8, .4, s) * step(.5, 1, S.z), step(1.6, .9, d)], bump=.09); stones(step(4.5, 2, d) * .35, .9, (.3, 1.5), tint=(1.3, .85, .6), sat=1.0); scatter(decs("saguaro", 3) + decs("agave", 2), spots(step(.6, .3, s) * .12, 1.6, 2), (.8, 1.4), 2); scatter(asset("wild_rooibos_bush", 1.1, each=True, val=3.2), spots(step(.6, .3, s) * .25, 1.0, 3), (.5, 1), 3); outline(S.z - 1.4, 0, .22); sun(54, -50, 5, (1, .92, .78), amb=1.15)

# ---------- Fríos ----------
SNOW = lambda **k: L("snow_02", .28, val=1.12, bump=.6, **k)
@scene
def nieve():
    start(32, 20, 81); x, y = S.x, S.y; S.z = noise(.12, 5, 1) * .9; path = dline(curve([(-6, 16), (6, 14), (13, 10.6), (17.4, 8.8)])) + noise(.7, 3, 2) * .25; p = step(.7, .3, path); S.z -= p * .08; d = river([(24, -6), (25.5, 4), (22, 11), (25, 17), (24, 28)], .9, .6, 1.0); hs = step(4.4, 3.4, np.hypot(x - 17.6, y - 6.2)); S.z = S.z * (1 - hs) + .1 * hs; terrain([SNOW(), L("snow_floor", .3), L("brown_mud_02", .3, (.9, .85, .8)), L("rock_face_03", .3, val=.8)], [step(.45, .7, noise(.35, 4, 3) * .5 + .5), p * step(.35, .6, noise(1.4, 4, 4) * .5 + .5) * .8, step(.9, 1.3, slope(blur(S.z, .1)))], bump=.05, macro=.08)
    lv = float(np.median(S.z[d < .6])) + .3; water(lv, (.35, .55, .62), (.05, .16, .22), clear=.5, wave=.004, foam=.5, shore=.5, v=3); free = step(1, 1.7, path) * step(1.6, 2.4, d) * (1 - hs); T = firs(val=1.0); decorados.snowy(T, .62); scatter(T, spots(free * step(-.25, .15, noise(.15, 3, 5)), 1.8, 1), (.6, 1.25), 1); b = [a for k in (3, 4) for a in asset(f"namaqualand_boulder_0{k}", 1, sat=.3)]; decorados.snowy(b, .7); scatter(b, spots(free * .15, 1.4, 2), (.6, 2), 2); scatter(decs("deadTree", 3), spots(free * .12, 2.6, 3), (2, 3), 3)
    house(17.6, 5.8, 5, 3.8, 0, 1.6, "snow_02", (1.1, 1.12, 1.16), "weathered_brown_planks", .9, seed=5, sat=.3); put(dec("log", 0), 14.2, 6.6, 80, 1.1); put(dec("barrel"), 20.8, 7.4); lamp(17.6, 8.2, .9, 40, spread=4); put(dec("lantern"), 18.6, 8.1); sun(30, -55, 3.6, (1, .9, .78), 2, (.55, .7, 1), .8)
@scene
def hielo():
    start(32, 20, 82); x, y = S.x, S.y; w = noise(.12, 3, 1) * 3; c1, c2, _ = cells(.13, 3, x + w, y + noise(.12, 3, 2) * 3); cr = step(.38, .16, (c2 - c1) + noise(.8, 3, 3) * .12) * step(-.1, .25, noise(.09, 2, 4)); w2 = np.sin((x * .8 + y * 1.3) * 5 + noise(.4, 3, 5) * 4) * .03; S.z = noise(.1, 4, 6) * .8 + w2 - cr * 4.5; ice = step(.2, .5, noise(.16, 4, 7)); terrain([SNOW(tint=(.94, .97, 1.03)), L("snow_field_aerial", .2, val=1.1), L("marble_cliff_04", .3, (.45, .75, 1.0), sat=.5, bump=1.2), L("marble_cliff_04", .3, (.16, .48, .85), sat=.4)], [step(.4, .7, noise(.3, 4, 8) * .5 + .5), ice * .95, step(.25, .6, cr)], bump=.045, macro=.08, wet=ice * .35)
    scatter(decs("iceSpikes", 2), spots(step(.2, .45, noise(.18, 3, 9)) * (1 - cr) * .6, 1.7, 1), (.8, 2.4), 1, .1, .1); scatter(decs("iceBlock", 2), spots((1 - cr) * .07, 2.4, 2), (.5, 1.2), 2, .06, .15); b = asset("namaqualand_boulder_04", 1, sat=.2, val=.7); decorados.snowy(b, .6); scatter(b, spots((1 - cr) * .06, 2, 3), (.8, 2.4), 3); put(dec("giantSkull"), 9.6, 13.2, -30, 1.1, sink=.4); [put(dec("tent", 0), a, c, r, 1) for a, c, r in ((23.6, 5.4, 20), (26.8, 6.8, -30))]; put(dec("campfire"), 24.8, 7.8); lamp(24.8, 7.8, 1.15, 60, spread=4); outline(cr - .5, 0, .16); S.walls.clear(); sun(26, -60, 3.8, (1, .92, .84), 1.5, (.5, .72, 1), .9)
@scene
def cuevahielo():
    start(30, 20, 83); sd = np.min([blob(8, 7, 5.2, 4.2) * 4 - 4, blob(20, 6.5, 6.5, 4.4) * 4 - 4, blob(15, 15, 8, 3.6) * 4 - 4, dline([(8, 7), (20, 6.5)]) - 1.4, dline([(8, 7), (12, 15)]) - 1.4, dline([(20, 6.5), (19, 15)]) - 1.4, dline([(22, 15), (34, 13)]) - 1.4], axis=0); cave(sd, L("snow_02", .3, (.75, .9, 1.05)), L("marble_cliff_04", .3, (.25, .6, 1.0), sat=.5, bump=2), extra=[L("marble_cliff_04", .3, (.4, .75, 1.05), sat=.4)], weights=[step(.1, .4, noise(.3, 4, 1))], wet=step(.1, .4, noise(.3, 4, 1)) * .5); fl = step(-.3, -1.0, S.sd); scatter(decs("iceSpikes", 2), spots(step(-1.6, -.2, S.sd) * step(.3, -.1, S.sd) * .55, 1.0, 1), (.6, 1.7), 1); scatter(decs("iceBlock", 2), spots(fl * .06, 2, 2), (.4, .8), 2)
    for a, b, p in ((8, 6.4, 120), (21, 5.6, 150), (14, 15, 150)): put(dec("iceSpikes", 0), a, b, 0, 2.2); lamp(a + .9, b + .9, 1.3, p, (.25, .65, 1), .3, 6, "pulse")
    put(dec("skullPile", 0), 11, 8.4, 0, .7); put(asset("treasure_chest")[0], 22.6, 8.0, 30, 1.2); dusk(.35)
@scene
def volcan():
    start(32, 20, 84); x, y = S.x, S.y; S.z = noise(.12, 5, 1) * 1.4 + noise(.7, 4, 2, ridged=True) * .3; d = np.minimum(dline(curve([(-6, 5), (5, 7), (11, 5), (17, 9.5), (25, 9), (39, 14)], 14)), dline(curve([(15, 8), (13, 14), (17, 18), (16, 28)], 14)) + .25) + noise(.45, 4, 3) * .6; S.z = S.z * step(.8, 3, d) + .5 * step(1.0, 1.9, d) - .5 * step(1.4, .7, d); terrain([L("rock_boulder_cracked", .28, (.32, .29, .29), sat=.5, bump=2.4), L("burned_ground_01", .3, (.6, .55, .55), sat=.5), L("rocks_ground_02", .3, (.3, .27, .27), sat=.4)], [step(.4, .7, noise(.3, 4, 4) * .5 + .5), step(.45, .75, noise(.5, 4, 5) * .5 + .5)], bump=.09); lava(-.12)
    stones(step(3.4, 1.2, d) * step(1.0, 1.4, d) * .6, .8, (.35, 1.6), sat=.2, val=.35); scatter(decs("basalt", 2), spots(step(2, 3.4, d) * step(.1, .35, noise(.2, 3, 6)) * .7, 1.9, 2), (.8, 1.6), 2); scatter(decs("deadTree", 3), spots(step(2.4, 4, d) * .1, 2.6, 3), (1.8, 3), 3); put(dec("stoneBridge"), 17.6, 9.4, 80, 1.15, z=.45); sun(34, -50, 2.0, (1, .72, .5), 5, (.42, .38, .42), .5)
def lava(level=0.0, hot=1.8, scale=.55):
    """Lava: costra oscura que flota partida sobre la roca fundida."""
    N = Nodes("lava"); S.cls["lava"] = "b"; co = N.n("TexCoord", out=3); w = N.n("TexNoise", {"Vector": co, "Scale": .8, "Detail": 5.0}, out=1); v = N.n("VectorMath", [co, N.n("VectorMath", {0: w, 3: 1.5}, operation="SCALE")], operation="ADD"); a = N.n("TexVoronoi", {"Vector": v, "Scale": scale * 2}, feature="DISTANCE_TO_EDGE"); fine = N.n("TexVoronoi", {"Vector": v, "Scale": scale * 6}, feature="DISTANCE_TO_EDGE"); big = N.n("TexNoise", {"Vector": co, "Scale": .5, "Detail": 3.0}); th = N.n("MapRange", {0: big, 1: .35, 2: .65, 3: .05, 4: .27}); c = N.n("MapRange", {0: a, 1: 0.0, 2: th, 3: 1.0, 4: 0.0}); c2 = N.n("MapRange", {0: fine, 1: 0.0, 2: .07, 3: .5, 4: 0.0}); f = N.math("MAXIMUM", N.math("POWER", c, 1.6), N.math("MULTIPLY", c2, .55)); r = N.t.nodes.new("ShaderNodeValToRGB"); e = r.color_ramp.elements; e[0].color = (.0, .0, .0, 1); e[1].color = (1, .55, .12, 1); q = e.new(.35); q.color = (.35, .015, .0, 1); q = e.new(.7); q.color = (1, .16, .01, 1); N.t.links.new(f, r.inputs[0])
    b = N.t.nodes.new("ShaderNodeBsdfPrincipled"); b.inputs["Base Color"].default_value = (.018, .014, .013, 1); b.inputs["Roughness"].default_value = .7; N.t.links.new(r.outputs[0], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = hot; N.t.links.new(N.n("Bump", {"Strength": .8, "Distance": .06, "Height": N.math("SUBTRACT", 1.0, f)}), b.inputs["Normal"]); N.t.links.new(b.outputs[0], N.out.inputs[0]); o = grid(np.where(S.z < level + .3, level, level - 3), "lava"); o.data.materials.append(N.m); return o

# ---------- Pueblos y exteriores construidos ----------
def crowd(items, n, x, y, sx, sy, seed=0, k=(.9, 1.1)):
    """Un montón de trastos alrededor de un punto."""
    R = random.Random(seed); [put(R.choice(items), x + R.gauss(0, sx), y + R.gauss(0, sy), R.uniform(0, 360), R.uniform(*k)) for _ in range(n)]
def goods(): return [dec("crate", 0), dec("crate", 1), dec("barrel"), asset("wooden_crate_02")[0], asset("wooden_crate_01")[0], dec("sacks", 0), dec("sacks", 1), dec("basket")]
@scene
def plaza():
    start(32, 20, 101); x, y = S.x, S.y; c = np.hypot(x - 16, (y - 10.5)); S.z = noise(.3, 4, 1) * .03; terrain([L("cobblestone_floor_08", .26, (.95, .9, .84)), L("patterned_cobblestone_02", .24, (.95, .92, .88)), L("cobblestone_floor_04", .26, (.8, .75, .7)), L("brown_mud_leaves_01", .3)], [step(5.2, 5.0, c) * step(2.1, 2.3, c), step(5.6, 5.4, c) * step(4.9, 5.1, c), step(.62, .85, noise(.3, 4, 2) * .5 + .5) * .5 * step(5.5, 6.5, c)])
    f = dec("fountain"); put(f, 16, 10.5, 0, 3.6); block(16, 10.5, 1.6); H = [(3.2, 2.2, 6.6, 4.2, 0, 2.6, "clay_roof_tiles", (.95, .8, .72)), (10.4, 1.4, 6.4, 4.2, 0, 3.0, "clay_roof_tiles_02", (.95, .78, .7)), (17.8, 1.2, 7, 4, 0, 2.8, "roof_slates_02", (.8, .85, .92)), (25.4, 1.8, 6.6, 4.4, 0, 3.0, "clay_roof_tiles", (.88, .7, .6)), (31.6, 6.4, 7, 4.6, 90, 2.8, "clay_roof_tiles_02", (.95, .82, .74)), (31.4, 14.2, 6.4, 4.4, 90, 2.6, "roof_slates_03", (.82, .84, .9)), (.6, 9, 6, 4.2, 90, 2.8, "roof_slates_02", (.78, .82, .88)), (.4, 15.8, 6, 4.2, 90, 2.6, "clay_roof_tiles", (.95, .78, .68)), (7, 20.2, 6.6, 4, 0, 2.8, "clay_roof_tiles_02", (.9, .74, .66)), (25.6, 20.2, 7, 4, 0, 2.8, "clay_roof_tiles", (.96, .82, .72))]
    for i, h in enumerate(H): house(*h, seed=i)
    [put(dec("marketStall", k), a, b, r, 1.05) for k, a, b, r in ((0, 8.4, 6.6, 0), (1, 11.6, 6.2, 0), (2, 21, 6.2, 0), (3, 24.4, 6.8, 0), (1, 7.0, 13.4, -90), (0, 25.4, 13.8, 90))]; crowd(goods(), 9, 26.8, 6.4, .7, .5, 1); crowd(goods(), 7, 6.4, 6.0, .5, .5, 2); crowd(goods(), 7, 21.6, 16.6, .8, .4, 3); put(dec("coveredWagon"), 11.8, 16.2, -14, 1); put(dec("hayBale"), 9.4, 17.0, 20); put(dec("well"), 23.4, 10.6, 0, 1.5); [put(dec("bench"), 16 + math.cos(a) * 3.6, 10.5 + math.sin(a) * 3.6, math.degrees(a) + 90, 1.3) for a in (.6, 2.5, 3.8, 5.6)]; [put(asset("planter_box_01")[0], a, b, 0, 1) for a, b in ((13.2, 4.2), (15, 3.9), (20.6, 4.0))]; [put(asset("jacaranda_tree", 4.2, val=1.0, tint=(.75, 1, .55))[0], a, b, r) for a, b, r in ((9.6, 11.6, 0), (22.2, 13.6, 90))]; put(dec("signpost"), 18.6, 17.4, 0, 1.2); put(dec("pillory"), 13.6, 15.0, 10, 1.1); sun(50, -38, 4.6, (1, .94, .84))
@scene
def aldea():
    start(34, 22, 102); x, y = S.x, S.y; S.z = noise(.1, 4, 1) * .5; path = np.minimum(dline(curve([(-6, 12), (6, 11), (14, 12), (22, 10), (40, 11)])), dline(curve([(15, 11.6), (17, 17), (15, 28)]))) + noise(.8, 3, 2) * .3; p = step(1.1, .6, path); terrain([L("sparse_grass", .26, to=HIERBA[0]), L("leafy_grass", .3, to=HIERBA[1]), L("brown_mud_dry", .3, (1.05, .98, .9)), L("farm_soil", .3)], [step(.45, .75, noise(.25, 4, 3) * .5 + .5), p, 0 * x])
    for i, h in enumerate([(6.4, 6.2, 5.4, 3.8, 8, 1.7), (13.6, 6.4, 4.6, 3.6, -6, 1.6), (22.4, 5.4, 6, 4, 4, 1.8), (22.6, 15.6, 5, 3.8, -12, 1.6), (9.6, 16.8, 5.4, 3.8, 14, 1.7)]): house(*h, "thatch_roof_angled" if i % 2 == 0 else "roof_planks", (1.15, .98, .7) if i % 2 == 0 else (.75, .62, .52), "plastered_wall_02", .95, seed=i, over=.4)
    free = step(1.3, 1.9, path) * np.min([step(3.2, 4.2, np.hypot((x - a) / 1.15, y - b)) for a, b in ((6.4, 6.2), (13.6, 6.4), (22.4, 5.4), (22.6, 15.6), (9.6, 16.8), (30, 16.4), (30, 6))], axis=0); [put(dec("crops", k), 28.4 + (j % 2) * 3.1, 15 + (j // 2) * 3, 0, 1.0) for j, k in enumerate((0, 2, 1, 0))]; put(dec("scarecrow"), 29.9, 16.6, 0, 1.2); [put(dec("fence", k % 2), 27.6 + k * 2, 13.1, 0) for k in range(4)]; [put(dec("fence", 0), 26.7, 14.2 + k * 2, 90) for k in range(4)]; [put(dec("hayBale"), 29 + a, 5 + b, r, 1.3) for a, b, r in ((0, 0, 10), (1.3, .5, 80), (.4, 1.4, 30))]; put(dec("well"), 16.6, 9.4, 0, 1.5); put(dec("coveredWagon"), 26.4, 9.6, 6, 1); put(dec("trough"), 26.6, 6.6, 90); crowd(goods(), 6, 18.4, 7.2, .5, .5, 4); crowd(goods(), 5, 12.4, 14.4, .5, .4, 5); put(dec("log", 0), 5.2, 13.8, 20, 1.2); put(asset("tree_stump_01")[0], 4.0, 14.6, 0, 1)
    tufts(free * .8, .25, tint=(.85, 1, .55)); flowers(free * step(.1, .4, noise(.3, 3, 6)) * .7, .45); scatter(asset("jacaranda_tree", 6.5, val=1.05, tint=(.75, 1, .5)), spots(free * .45, 4.4, 1), (.7, 1.1), 1); scatter(asset("searsia_lucida", each=True, val=1.2, tint=(.85, 1.05, .7)), spots(free * .3, 1.3, 2), (.6, 1.3), 2); sun(46, -42)
@scene
def calle():
    start(30, 20, 103); x, y = S.x, S.y; terrain([L("cobblestone_floor_08", .28, (.62, .64, .7)), L("cobblestone_floor_04", .28, (.6, .6, .66)), L("brown_mud", .3)], [step(.4, .7, noise(.3, 4, 1) * .5 + .5), step(.6, .85, noise(.5, 4, 2) * .5 + .5) * .8], wet=step(.45, .75, noise(.4, 4, 3) * .5 + .5))
    for i, h in enumerate([(3.6, 3.2, 8.4, 6.4, 0, 3.4), (13.4, 2.6, 8.2, 5.8, 0, 3.2), (25, 3.0, 11, 6.6, 0, 3.6), (3.4, 13.8, 8.6, 6.8, 0, 3.4), (3.6, 20.6, 8.4, 4.4, 0, 3.2), (15.6, 13.6, 7.4, 6.4, 90, 3.4), (26.2, 13.2, 9.4, 7, 0, 3.6), (25.6, 20.6, 10.2, 4, 0, 3.2)]): house(*h, ["roof_slates_02", "clay_roof_tiles_02", "roof_slates_03"][i % 3], [(.6, .64, .74), (.62, .5, .5), (.6, .62, .7)][i % 3], seed=i, pitch=.9)
    for a, b, p in ((8.6, 8.2, 170), (20.2, 7.6, 170), (10.2, 16.4, 150), (20.4, 16.6, 150), (28.6, 8.0, 130)): put(asset("street_lamp_01")[0], a, b, 0, .8); lamp(a, b + .2, 2.4, p, spread=5.5)
    crowd(goods(), 8, 9.8, 12.6, .4, .8, 1); crowd(goods(), 6, 19.4, 11.8, .3, .7, 2); crowd(goods(), 5, 14.8, 7.0, .8, .3, 3); put(dec("cart"), 23.6, 8.2, 20, 1.8); put(dec("trapdoor"), 17.2, 8.0, 0, 1); sun(48, -60, .35, (.55, .68, 1), 2, (.22, .32, .6), .28)
@scene
def campamento():
    start(30, 20, 104); x, y = S.x, S.y; S.z = noise(.12, 4, 1) * .6; c = np.hypot((x - 15) * .8, y - 10); cl = step(8.2, 6.4, c + noise(.4, 4, 2) * 1.6); path = step(1.0, .5, dline(curve([(15, 12), (13, 17), (16, 28)])) + noise(.8, 3, 3) * .3); terrain([L("forrest_ground_01", .3, (.8, .95, .6)), L("sparse_grass", .28, to=HIERBA[0]), L("brown_mud_dry", .3, (.95, .9, .82)), L("forest_leaves_02", .3)], [cl, np.clip(cl * step(.45, .75, noise(.4, 4, 4) * .5 + .5) + path + step(2.4, 1.2, c), 0, 1), (1 - cl) * step(.5, .8, noise(.4, 4, 5) * .5 + .5)])
    put(dec("pavilion", 0), 15, 4.6, 0, 1.25); block(15, 4.6, 1.8); [put(dec("tent", k), a, b, r, 1.05) for k, a, b, r in ((0, 8.6, 6.8, 35), (1, 7.2, 11.4, 0), (0, 9.6, 15.0, -40), (2, 21.6, 6.6, -35), (1, 23.2, 11.2, 0), (0, 21.0, 15.2, 40))]; put(dec("campfire"), 15, 10, 0, 1.4); lamp(15, 10, 1.15, 130, spread=6); [put(dec("log", k % 2), 15 + math.cos(a) * 2.2, 10 + math.sin(a) * 2.2, math.degrees(a) + 90, 1.2) for k, a in enumerate((.3, 1.6, 2.9, 4.4))]; put(dec("weaponRack"), 18.4, 5.6, 0, 1.1); put(dec("banner"), 12.0, 4.4, 0, 1.1); put(dec("banner"), 18.0, 4.0, 0, 1.1); put(dec("coveredWagon"), 25.4, 15.6, 60, 1); put(asset("wooden_picnic_table")[0], 18.6, 12.8, 20, 1); crowd(goods(), 9, 24.6, 7.8, .7, .8, 1); crowd(goods(), 5, 11.8, 6.4, .4, .3, 2); put(dec("anvil"), 12.2, 12.8, 30, .8); put(dec("cauldron"), 17.0, 8.6, 0, .9); [lamp(a, b, 1.2, 40, spread=3) for a, b in ((12.8, 6.6), (17.2, 6.6))]; [put(dec("torch"), a, b) for a, b in ((12.8, 6.6), (17.2, 6.6))]
    free = 1 - cl; scatter(firs(val=1.1), spots(free * step(.6, 1.2, path * -1 + 1) * .95, 1.7, 1), (.7, 1.25), 1); scatter(asset("jacaranda_tree", 6, val=.95, tint=(.7, 1, .5)), spots(free * .4, 4, 2), (.8, 1.1), 2); scatter(decs("fern", 3), spots(free * .7, .6, 3), (.6, 1.3), 3); tufts(np.clip(free + .35 * cl, 0, 1) * step(1.8, 3.2, c) * .6, .3); sun(28, -65, 3.4, (1, .76, .54), 2, (.45, .53, .8), .95)
@scene
def cementerio():
    start(30, 20, 105); x, y = S.x, S.y; S.z = noise(.12, 4, 1) * .45; path = np.minimum(dline([(15, 26), (15, 6)]), dline(curve([(4, 11.5), (15, 11), (26, 11.6)]))) + noise(.9, 3, 2) * .2; p = step(.95, .6, path); terrain([L("forrest_ground_01", .3, (.7, .82, .62), sat=.8), L("brown_mud_leaves_01", .3, (.75, .72, .66)), L("grassy_cobblestone", .28, (.75, .78, .78))], [step(.45, .75, noise(.4, 4, 3) * .5 + .5), p])
    H = own(lambda: [O.box(0, 0, 0, 5.2, 4, 2.2, O.mat("castle_brick_07", .5, (.6, .62, .66), sat=.4), bevel=.03), O.box(0, 0, 2.2, 5.6, 4.4, .2, O.STONE((.56, .57, .6)), bevel=.04), *[O.mesh([(-2.8, -2.2, 2.4), (2.8, -2.2, 2.4), (2.8, 2.2, 2.4), (-2.8, 2.2, 2.4), (-2.4, 0, 3.7), (2.4, 0, 3.7)], [(0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5)], O.mat("roof_slates_02", .4, (.62, .66, .74), sat=.5, bump=1.4))], O.box(0, -2.3, 0, 1.6, .7, .25, O.STONE()), *[O.cyl(a, -2.35, .2, .16, 2.0, O.STONE((.62, .63, .66))) for a in (-.9, .9)]]); put(H, 15, 3.6); S.walls.append([12.4, 5.6, 14.4, 5.6]); S.walls.append([15.6, 5.6, 17.6, 5.6, 17.6, 1.6, 12.4, 1.6, 12.4, 5.6]); S.doors.append([14.4, 5.6, 15.6, 5.6])
    R = random.Random(2); T = [dec("grave", 0), dec("grave", 1)]; [put(R.choice(T), a + R.uniform(-.15, .15), b + R.uniform(-.15, .15), R.uniform(-8, 8), R.uniform(1.1, 1.35)) for b in (8.6, 14.2, 17.0) for a in (3.6, 5.8, 8.0, 10.2, 12.4, 17.8, 20, 22.2, 24.4, 26.6) if R.random() < .88]; [put(dec("sarcophagus"), a, b, 90, 1.5) for a, b in ((7, 4.4), (23.2, 4.6))]; put(asset("gothic_statue")[0], 15, 12.6, 0, 1.2); put(dec("coffin"), 9.4, 11.6, 24, 1.3)
    fw = O.IRON((.12, .12, .13)); [O.cyl(a, -b, -.2, .025, 1.5, fw, .01, 6) for b in (.9, 19.2) for a in np.arange(1, 29.1, .32) if not (b > 19 and 13.6 < a < 16.4)]; [O.box(15 if b < 1 else (7.3 if k else 22.7), -b, .75, 28 if b < 1 else 12.6, .05, .06, fw) for b, k in ((.9, 0), (19.2, 0), (19.2, 1))]; [O.cyl(a, -b, -.2, .025, 1.5, fw, .01, 6) for a in (1, 29) for b in np.arange(.9, 19.3, .32)]
    scatter(decs("deadTree", 3), ([5.4, 25.6, 11, 27.6, 2.6], [6.4, 7.4, 16, 17.6, 12.8]), (3.2, 4.8), 1); tufts((1 - p) * .6, .26, tint=(.75, .9, .6), sat=.6); scatter(asset("shrub_03", each=True, val=.9, sat=.6), spots((1 - p) * .3, .8, 4), (.6, 1.2), 4); [lamp(a, 6.2, 1.3, 60, (.4, .9, .75), spread=3.5) for a in (13.4, 16.6)]; [put(dec("lantern"), a, 6.3, 0, 1.2) for a in (13.4, 16.6)]; sun(46, -60, 1.5, (.6, .74, 1), 2, (.32, .44, .64), .7)
@scene
def ruinas():
    start(32, 20, 106); x, y = S.x, S.y; S.z = noise(.12, 4, 1) * .5; ru = step(7.2, 6.4, np.hypot((x - 16) * .72, y - 10) + noise(.5, 4, 2) * 1.4); S.z = S.z * (1 - ru) + (.35 + noise(.4, 4, 3) * .06) * ru; crack = step(.35, .6, noise(.5, 4, 4) * .5 + .5); terrain([L("sparse_grass", .28, to=HIERBA[0]), L("rock_tile_floor_02", .22, (.95, .95, .88), bump=1.8), L("leafy_grass", .3, to=HIERBA[1]), L("mossy_cobblestone", .28)], [ru * (.35 + .65 * crack), ru * step(.7, .5, crack) * step(.5, .7, noise(.9, 4, 5) * .5 + .5), step(.95, .5, np.abs(np.hypot((x - 16) * .72, y - 10) - 6.7)) * .7])
    for k in range(14):
        a = k / 14 * 6.2832 + .1; u, v = 16 + math.cos(a) * 7.6, 10 + math.sin(a) * 5.4
        put(dec("pillar") if k % 3 == 0 else dec("brokenColumn", k % 2), u, v, k * 31, 1.25); block(u, v, .4) if k % 3 == 0 else None
    put(dec("magicCircle", 0), 16, 10, 0, 1.35); lamp(16, 10, .4, 60, (.2, .55, 1), .4, 5, "pulse"); [put(dec("runestone", 0), 16 + math.cos(a) * 3, 10 + math.sin(a) * 2.7, math.degrees(a), 1.05) for a in (.79, 2.36, 3.93, 5.5)]; [put(dec("fallenColumn"), a, b, r, 1.2) for a, b, r in ((11.2, 13.4, 40), (21.8, 6.4, -20), (24, 13.6, 80))]; [put(dec("rubble", k), a, b, 0, 1.6) for k, a, b in ((0, 9.4, 7), (1, 22.6, 12), (2, 14, 15.4))]; put(asset("horse_statue_01", 1.6)[0], 16, 3.6, 0); free = 1 - ru
    tufts(np.clip(free + .2, 0, 1) * .75, .25, tint=(.78, 1, .55)); scatter(asset("jacaranda_tree", 7, val=1.0, tint=(.68, 1, .5)), spots(free * step(8.5, 10, np.hypot((x - 16) * .72, y - 10)) * .8, 3.6, 1), (.75, 1.15), 1); scatter(decs("fern", 3), spots((free * .5 + ru * .12), .6, 2), (.6, 1.3), 2); flowers(free * step(.05, .4, noise(.3, 3, 7)) * .6, .4); sun(40, -52, 4.8, (1, .92, .76))
@scene
def abismo():
    start(32, 20, 107); x, y = S.x, S.y; side = np.abs(x - 16 + noise(.12, 4, 1) * 3 + noise(.5, 4, 2) * .8); up = step(4.8, 6.4, side); S.z = up * (noise(.2, 4, 3) * .35 + .1) - (1 - up) * (5 + (6 - side) * 1.6) + noise(1.0, 4, 4, ridged=True) * .5 * step(3.5, 5.6, side) * step(7, 5.8, side); terrain([L("rock_face_03", .24, (.75, .77, .82), bump=3), L("rocks_ground_02", .3, (.9, .9, .92)), L("aerial_grass_rock", .22, sat=.7), L("rock_face_03", .3, (.1, .12, .16), 0)], [up, up * step(.35, .65, noise(.3, 4, 5) * .5 + .5), step(5.5, 3.6, side)], bump=.09); [put(dec("woodBridge", 1 if k in (1, 3) else 0), 11.3 + k * 2.35, 10, 0, .8, z=.05 - .55 * math.sin((k + .5) / 5 * math.pi), tilt=(0, 0)) for k in range(5)]
    for a in (9.4, 22.6): [O.box(a, -10 + s * .75, 0, .3, .3, 1.7, O.GRAIN((.42, .3, .22)), bevel=.02) for s in (-1, 1)]
    for s in (-1, 1): O.tube([(9.4 + t / 20 * 13.2, -10 + s * .72, 1.5 - .95 * math.sin(t / 20 * math.pi)) for t in range(21)], .035, O.LINEN((.8, .64, .42), 4))
    stones(up * .35, 1.1, (.4, 1.9), sat=.3, val=.8); scatter(firs(val=1.0), spots(up * step(7.4, 9, side) * .5, 1.9, 2), (.6, 1.1), 2); [put(dec("statue"), a, b, 0, 1.7) for a, b in ((7.8, 7.8), (24.2, 7.8), (7.8, 12.4), (24.2, 12.4))]; tufts(up * .3, .35, sat=.7); sun(46, -50, 4.6, (1, .92, .85), 3, (.5, .62, .85), 1.0)
@scene
def arena():
    start(32, 22, 108); x, y = S.x, S.y; r = np.hypot((x - 16) / 13.2, (y - 11) / 9); S.z = noise(.4, 4, 1) * .05; k = np.floor(np.clip((r - 1) / .085, -1, 5)); S.z = S.z + np.where(r > 1, 1.0 + k * .38, 0); terrain([L("aerial_sand", .24, (1.02, .84, .62), bump=.7), L("sandstone_blocks_05", .3, (.95, .88, .76), bump=1.2), L("dry_ground_rocks", .3, (.95, .75, .58))], [step(.985, 1.0, r), step(.5, .8, noise(.35, 4, 2) * .5 + .5) * .6 * step(1, .9, r)]); n = 96
    for i in range(n):
        a = i / n * 6.2832; u, v = 16 + math.cos(a) * 13.2, 11 + math.sin(a) * 9; t = math.atan2(9 * math.cos(a), -13.2 * math.sin(a)); O.box(u, -v, 0, .82, .34, 1.35, O.STONE((.62 + .08 * (i % 3),) * 3 if i % 8 else (.45, .3, .26)), rot=-t, bevel=.02)
    rim = lambda t: (round(16 + math.cos(t) * 13, 2), round(11 + math.sin(t) * 8.8, 2)); q = [k * 1.5708 + s * (.077 if k % 2 else .114) for k in range(5) for s in (-1, 1)]; [S.walls.append([c for t in np.linspace(q[i], q[i + 1], 9) for c in rim(t)]) for i in (1, 3, 5, 7)]; [S.doors.append([*rim(q[i]), *rim(q[i + 1])]) for i in (0, 2, 4, 6)]; [put(dec("portcullis"), a, b, rr, 1.3, z=.1) for a, b, rr in ((16, 2.2, 0), (16, 19.8, 180), (2.9, 11, 90), (29.1, 11, 90))]; [put(dec("squarePillar"), a, b, 0, 1.15) for a, b in ((10, 7.4), (22, 7.4), (10, 14.6), (22, 14.6))]; [block(a, b, .5) for a, b in ((10, 7.4), (22, 7.4), (10, 14.6), (22, 14.6))]; [put(dec("spikeTrap"), a, b, 0, 1.4, z=.04) for a, b in ((16, 8), (16, 14), (13, 11), (19, 11))]; [put(dec("weaponRack"), a, b, rr, 1.1) for a, b, rr in ((6, 8, 60), (26, 14, -120))]; [put(dec("bones", k % 3), a, b, k * 60, 1) for k, (a, b) in enumerate(((8, 12), (20.4, 5), (24, 10), (12, 17)))]; [put(dec("banner"), 16 + math.cos(a) * 14.6, 11 + math.sin(a) * 10, -math.degrees(a) * 0, 1.4, z=2.0) for a in (.6, 2.54, 3.75, 5.67)]; sun(46, -50, 5, (1, .92, .78))
@scene
def castillo():
    start(34, 22, 109); x, y = S.x, S.y; S.z = noise(.12, 4, 1) * .25; o = np.maximum(np.abs(x - 17) - 12.4, np.abs(y - 11) - 7.8); moat = step(1.2, 2.0, o) * step(4.4, 3.6, o + noise(.5, 3, 2) * .3) * (1 - step(1.5, 1.2, np.abs(x - 17)) * (y > 11)); S.z = np.where(o < 1.4, .1, S.z) - moat * 1.5; court = step(.4, 0, o); terrain([L("sparse_grass", .28, to=HIERBA[0]), L("cobblestone_floor_04", .27, (.9, .87, .82)), L("grassy_cobblestone", .28), L("brown_mud_dry", .3)], [court, court * step(.45, .75, noise(.3, 4, 3) * .5 + .5), step(1.3, .8, np.abs(x - 17) + noise(1, 3, 4) * .2) * (y > 18)]); water(-.55, (.10, .22, .18), (.015, .06, .06), clear=.4, wave=.01, foam=.15, shore=.2, v=3)
    m1 = O.mat("castle_brick_07", .45, (.85, .83, .8), sat=.5, bump=1.0); fl = O.mat("rock_tile_floor_02", .4, (.8, .78, .74), sat=.5); R = random.Random(1)
    def wall(ax, ay, bx, by, h=2.4, t=1.3):
        n = math.hypot(bx - ax, by - ay); hz = ay == by; cx, cy = (ax + bx) / 2, -(ay + by) / 2; O.box(cx, cy, 0, n if hz else t, t if hz else n, h, m1, bevel=0); O.box(cx, cy, h, (n if hz else t) - .1, (t if hz else n) - .1, .03, fl, bevel=0); k = int(n / .62)
        for i in range(k):
            f = (i + .5) / k; [O.box(ax + (bx - ax) * f + (0 if hz else s * (t / 2 - .11)), -(ay + (by - ay) * f) + (s * (t / 2 - .11) if hz else 0), h, .4 if hz else .22, .22 if hz else .4, .42, m1, bevel=.02) for s in (-1, 1)]
        q = t / 2; S.walls.append([min(ax, bx) - (0 if hz else q), min(ay, by) - (q if hz else 0), max(ax, bx) + (0 if hz else q), min(ay, by) - (q if hz else 0), max(ax, bx) + (0 if hz else q), max(ay, by) + (q if hz else 0), min(ax, bx) - (0 if hz else q), max(ay, by) + (q if hz else 0), min(ax, bx) - (0 if hz else q), min(ay, by) - (q if hz else 0)])
    def tower(a, b, r=1.75, h=3.3):
        O.cyl(a, -b, 0, r, h, m1, v=48); O.cyl(a, -b, h, r - .08, .03, fl, v=48); [O.box(a + u * (r - .12), -b + v * (r - .12), h, .24, .42, .45, m1, rot=g, bevel=.02) for u, v, g in O.ring(16, 1)]; block(a, b, r); O.torus(a, -b, h - .12, r, .07, m1); O.box(a + .3, -b, h, .8, .8, .05, O.WOOD(1, (.5, .37, .27)))
    wall(5, 4, 29, 4); wall(5, 18, 15.4, 18); wall(18.6, 18, 29, 18); wall(5, 4, 5, 18); wall(29, 4, 29, 18); [tower(a, b) for a in (5, 29) for b in (4, 18)]; tower(14.9, 18, 1.2, 3.0); tower(19.1, 18, 1.2, 3.0); O.box(17, -18, 1.7, 3, 1.2, .7, m1); O.box(17, -18, 2.4, 3, 1.2, .03, fl); S.doors.append([15.8, 18, 18.2, 18]); [O.box(17, -19.6 - k * .22, -.05, 2.4, .2, .1, O.WOOD(1, (.5, .38, .28))) for k in range(17)]
    O.box(17, -7.4, 0, 8.4, 4.6, 3.2, m1, bevel=.02); O.box(17, -7.4, 3.2, 8.2, 4.4, .03, fl); [O.box(17 + a, -7.4 + b, 3.2, w, d, .4, m1, bevel=.02) for w, d, pts in ((.42, .22, [(i * .7 - 3.85, s * 2.18) for i in range(12) for s in (-1, 1)]), (.22, .42, [(s * 4.08, i * .7 - 1.75) for i in range(6) for s in (-1, 1)])) for a, b in pts]; S.walls.append([12.8, 5.1, 21.2, 5.1, 21.2, 9.7, 18, 9.7]); S.walls.append([16, 9.7, 12.8, 9.7, 12.8, 5.1]); S.doors.append([16, 9.7, 18, 9.7]); [tower(a, 7.4, 1.3, 4.2) for a in (12.8, 21.2)]; house(9, 14.6, 4.4, 3, 0, 1.5, "roof_slates_02", (.8, .85, .92), seed=2); house(24.6, 7.2, 3, 4.2, 0, 1.5, "clay_roof_tiles", (.9, .74, .64), seed=3); house(25, 14.6, 4.6, 3, 0, 1.5, "thatch_roof_angled", (1.1, .95, .7), seed=4)
    put(dec("well"), 17, 13.6, 0, 1.6); put(dec("banner"), 14.6, 10.1, 0, 1.2, z=1); put(dec("banner"), 19.4, 10.1, 0, 1.2, z=1); crowd(goods(), 8, 21.8, 13.6, .5, .7, 3); crowd(goods(), 6, 8.4, 11.6, .5, .5, 4); put(dec("cart"), 13.4, 14.8, 30, 1.8); put(dec("weaponRack"), 7.2, 7.6, 90, 1.1); [put(dec("hayBale"), 23.4 + k * .3, 11 + k, 10 * k, 1) for k in range(2)]; [put(dec("weaponRack"), 9.6, 6.6, 0, 1.1)]; fr = step(4.6, 5.4, o); tufts(fr * .7, .28); scatter(asset("jacaranda_tree", 5.5, val=1, tint=(.72, 1, .5)), spots(fr * .5, 3, 1), (.7, 1.1), 1); sun(44, -48, 4.7, (1, .93, .82))

# ---------- Interiores ----------
def void(): O.mesh([(-40, -60, -2.5), (80, -60, -2.5), (80, 40, -2.5), (-40, 40, -2.5)], [(0, 1, 2, 3)], O.mat(None, tint=(.0, .0, .0), rough=1)).data.materials[0].node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0
def torch(x, y, side="n", p=48, c=(1, .60, .29), spread=4.5):
    """Una antorcha en la pared de ese lado (n, s, e, w)."""
    dx, dy = dict(n=(0, .30), s=(0, -.30), w=(.30, 0), e=(-.30, 0))[side]; put(dec("torch"), x + dx, y + dy, dict(s=0, w=90, n=180, e=270)[side], .95, z=.45); lamp(x + dx * 1.9, y + dy * 1.9, 1.35, p, c, spread=spread)
def flame(x, y, p=45, z=.8, spread=4, c=(1, .60, .29)): lamp(x, y, z, p, c, spread=spread)
def table(x, y, n=4, kind="round_wooden_table_01", seat="wooden_stool_01", r=1.12, meal=True, rot=0, seed=0):
    R = random.Random(seed + int(x * 7 + y * 13)); t = asset(kind)[0]; put(t, x, y, rot, 1.45); h = t["h"] * 1.45
    for k in range(n): a = k / n * 6.2832 + R.uniform(-.25, .25); put(asset(seat)[0], x + math.cos(a) * r, y + math.sin(a) * r, math.degrees(a) + 90, 1.3)
    if meal:
        for nme, q in (("brass_goblets", .35), ("carved_wooden_plate", .3), ("wine_bottles_01", .3), ("wooden_bowl_01", .22)): put(asset(nme, q)[0], x + R.uniform(-.28, .28), y + R.uniform(-.28, .28), R.uniform(0, 360), 1, z=h)
        put(dec("candles", 0), x, y, 0, .22, z=h); lamp(x, y, h + .75, 12, spread=2.2)
WOODF = lambda v=.8: L("wood_floor_worn", .34, (v, v * .95, v * .9), sat=.7, bump=.9)
@scene
def taberna():
    start(28, 18, 201); x, y = S.x, S.y; S.z = noise(.3, 3, 1) * .03 - .06; terrain([L("cobblestone_floor_08", .28, (.6, .62, .68)), L("brown_mud", .3)], [step(.45, .7, noise(.3, 4, 2) * .5 + .5)]); S.z = np.zeros_like(S.z)
    plan("""


   SSSSSSSSSSSSSSCCCCCC
   SSSSSSSSSSSSSSCCCCCC
   SSSSSSSSSSSSSSCCCCCC
   SSSSSSSSSSSSSSCCCCCC
   SSSSSSSSSSSSSSAAAAAA
   SSSSSSSSSSSSSSAAAAAA
   SSSSSSSSSSSSSSAAAAAA
   SSSSSSSSSSSSSSPPPPPP
   SSSSSSSSSSSSSSPPPPPP
   SSSSSSSSSSSSSSDDDEEE
   SSSSSSSSSSSSSSDDDEEE
   SSSSSSSSSSSSSSDDDEEE
""", dict(S=WOODF(.85), C=L("rock_tile_floor", .4, (.75, .7, .65)), A=L("stone_floor", .4, (.6, .58, .55)), P=WOODF(.7), D=WOODF(.8), E=WOODF(.8)), "plastered_stone_wall", (.75, .68, .58), "weathered_brown_planks", (.42, .3, .21), wood=True, doors=[(9, 14, "h", 2), (17, 4, "v"), (17, 9, "v"), (18, 11, "h"), (21, 11, "h"), (20, 6, "h")], windows=[(5, 14, "h", 2), (13, 14, "h", 2), (3, 6, "v", 2), (3, 10, "v", 2), (18, 14, "h"), (21, 14, "h"), (23, 4, "v")])
    w = dec("counter"); [put(w, 13.9, 3.4 + k * .95, -90, 1.0) for k in range(5)]; [put(asset("bar_chair_round_01")[0], 12.8, 3.5 + k * .95) for k in range(5)]; put(asset("wooden_bookshelf_worn")[0], 16.5, 3.6, 90); put(asset("wooden_bookshelf_worn")[0], 16.5, 5.6 + .6, 90); [put(dec("barrel"), 15.6 + (k % 2) * .8, 2.55, k * 40) for k in range(2)]
    for k, (a, b) in enumerate(((5.4, 5.2), (8.6, 4.6), (5.2, 8.8), (8.8, 8.0), (12.2, 10.0), (6.2, 12.0), (14.6, 12.0))): table(a, b, 4 + k % 2, seed=k)
    fp = dec("fireplace"); put(fp, 9.6, 2.55, 0, 1.7); flame(9.6, 3.1, 150, .95, 6); [put(dec("chandelier"), a, b, 0, 1.3, z=.9) for a, b in ((7, 6.7), (12, 7.6))]; [lamp(a, b, 1.9, 60, spread=5) for a, b in ((7, 6.7), (12, 7.6))]
    put(dec("fireplace"), 20, 2.5, 0, 1.2); flame(20, 3.0, 80, 1.6, 4); put(asset("WoodenTable_02", 1.25, val=2.4, tint=(1.0, .82, .62))[0], 20, 4.4); crowd([dec("pot"), dec("basket")], 5, 20, 4.3, .4, .15, 1, (.6, .8)); put(asset("wooden_bookshelf_worn")[0], 22.5, 4.4, 90); crowd([dec("sacks", 0), dec("barrel")], 3, 17.9, 2.8, .3, .2, 2); crowd([dec("barrel")], 7, 21.4, 7.6, .8, .6, 3); crowd(goods(), 5, 18.4, 7.6, .5, .6, 4); lamp(19.8, 7.4, 1.2, 35, spread=3)
    for a, b in ((18.5, 13.2), (21.5, 13.2)): put(asset("GothicBed_01", 1.35)[0], a, b - .1, 0); put(asset("ClassicNightstand_01")[0], a + 1.0, b + .35, 0); put(asset("ClassicNightstand_01")[0], a + 1.0, b + .35); lamp(a + 1.0, b + .2, .8, 22, spread=2.6); put(dec("rug"), a + 1, b - 1, 0, .9)
    lamp(20, 10.2, 1.5, 28, spread=3); lamp(10, 14.8, 1.6, 60, spread=4); put(dec("barrel"), 7.6, 14.7); put(dec("barrel"), 12.4, 14.8); put(dec("cart"), 24.6, 12.6, 80, 1.8); put(dec("signpost"), 11.8, 15.6, 0, 1.0); sun(50, -60, .28, (.55, .68, 1), 2, (.32, .42, .7), .55)
@scene
def casa():
    start(26, 18, 202); x, y = S.x, S.y; S.z = noise(.2, 4, 1) * .12 - .1; g = step(.9, 1.6, dline([(12.5, 14), (12.5, 26)]) + noise(1, 3, 2) * .2); terrain([L("stone_pathway", .25), L("sparse_grass", .28, to=HIERBA[0])], [g]); ot = 1 - ((x > 3) & (x < 23) & (y > 2) & (y < 14.4)); tufts(g * ot * .7, .3); flowers(g * ot * step(-.2, .3, noise(.4, 3, 3)) * .5, .5); scatter(asset("searsia_lucida", each=True, val=1.2, tint=(.85, 1.05, .7)), spots(g * ot * .35, 1.3, 2), (.6, 1.3), 2); S.z = np.zeros_like(S.z)
    plan("""


   KKKKKKLLLLLLLLBBBBBB
   KKKKKKLLLLLLLLBBBBBB
   KKKKKKLLLLLLLLBBBBBB
   KKKKKKLLLLLLLLBBBBBB
   KKKKKKLLLLLLLLBBBBBB
   RRRRRRLLLLLLLLHHHHHH
   RRRRRRHHHHHHHHHHHHHH
   RRRRRRHHHHHHHHHHHHHH
   RRRRRRMMMMHHTTTWWWWW
   RRRRRRMMMMHHTTTWWWWW
   RRRRRRMMMMHHTTTWWWWW
""", dict(K=L("terracotta_floor_tiles", .4, (.85, .75, .7)), L=WOODF(.95), B=WOODF(.9), R=WOODF(.85), H=WOODF(.8), M=L("rock_tile_floor", .4), T=L("floor_tiles_06", .4, (.9, .9, .88)), W=WOODF(.85)), "white_plaster_rough_01", (.85, .8, .72), "weathered_brown_planks", (.45, .33, .24), wood=True, t=.24, h=1.35, doors=[(13, 13, "h"), (9, 5, "v"), (11, 8, "h", 2), (19, 7, "h"), (9, 9, "v"), (10, 10, "h"), (16, 10, "h"), (20, 10, "h")], windows=[(5, 2, "h", 2), (11, 2, "h", 3), (19, 2, "h", 2), (3, 4, "v", 2), (3, 9, "v", 2), (23, 4, "v", 2), (20, 13, "h", 2), (23, 11, "v")])
    put(dec("fireplace"), 3.7, 4.6, -90, 1.2); flame(4.3, 4.6, 60, .95, 4); put(asset("WoodenTable_02", 1.25, val=2.4, tint=(1.0, .82, .62))[0], 6.6, 4.8); [put(asset("wooden_stool_01")[0], 6.6 + a, 4.8 + b) for a, b in ((-.9, 0), (.9, 0), (0, .8), (0, -.8))]; put(asset("wooden_bookshelf_worn")[0], 7.6, 2.4, 0); crowd([dec("pot"), dec("basket"), dec("sacks", 0)], 4, 7.9, 6.2, .3, .2, 1, (.7, .9))
    put(dec("fireplace"), 13, 2.55, 0, 1.6); flame(13, 3.1, 110, .95, 5); put(dec("rug"), 13, 5, 0, 2.6); [put(asset("ArmChair_01")[0], a, b, r) for a, b, r in ((11.4, 4.6, 90), (14.6, 4.6, -90))]; put(asset("coffee_table_round_01")[0], 13, 5.0); put(asset("GothicCabinet_01")[0], 10.2, 2.5, 0); put(asset("vintage_grandfather_clock_01")[0], 16.4, 2.5); [put(asset("potted_plant_01")[0], a, b) for a, b in ((16.4, 6.4), (9.6, 7.4))]
    put(asset("GothicBed_01", 1.6)[0], 20, 3.5, 0); [put(asset("ClassicNightstand_01")[0], a, 2.6) for a in (18.7, 21.3)]; put(asset("GothicCommode_01")[0], 17.7, 5.4, -90); put(dec("rug"), 20, 5.4, 0, 2.0); lamp(18.7, 2.8, .9, 25, spread=3); [put(asset("GothicBed_01", 1.3)[0], a, 8.2, 0) for a in (4.4, 7.2)]; put(dec("rug"), 5.8, 10, 90, 1.5); put(asset("vintage_wooden_drawer_01")[0], 8.4, 11.6, 90); lamp(5.8, 8.0, .9, 25, spread=3); put(asset("WoodenTable_03", 1.6)[0], 10.8, 11.6, 90); crowd(goods(), 5, 10.8, 11.4, 1, .6, 6, (.7, .9)); put(dec("bathtub"), 16.4, 12.2, 90, 1.0); put(asset("WoodenTable_01", 1.6)[0], 20.4, 12.2); put(asset("WoodenChair_01")[0], 20.4, 11.4, 180); put(dec("books"), 20.8, 12.2, 0, .6, z=.55); put(asset("wooden_bookshelf_worn")[0], 22.4, 12, 90); put(dec("spinningWheel"), 18.2, 12.2); put(dec("rug"), 14, 9, 0, 1.8); sun(52, -42, 4.4, (1, .94, .84), amb=.9)
@scene
def mazmorra():
    start(30, 20, 203); void(); st = L("rock_tile_floor_02", .36, (.62, .68, .68), sat=.5, bump=1.6); S2 = L("cobblestone_floor_04", .3, (.6, .64, .64), sat=.5, bump=1.4)
    plan("""

  AAAAAAA   BBBBBBBBB
  AAAAAAA   BBBBBBBBB  EEEEE
  AAAAAAAcccBBBBBBBBB  EEEEE
  AAAAAAA   BBBBBBBBBddEEEEE
  AAAAAAA   BBBBBBBBB  EEEEE
    f       BBBBBBBBB  EEEEE
    f          g         h
    f          g         h
 GGGGGGGG   HHHHHHH      h
 GGGGGGGG   HHHHHHH  IIIIIIII
 GGGGGGGGkkkHHHHHHH  IIIIIIII
 GGGGGGGG   HHHHHHHmmIIIIIIII
 GGGGGGGG   HHHHHHH  IIIIIIII
 GGGGGGGG      n     IIIIIIII
               n     IIIIIIII
          NNNNNNNNN
          NNNNNNNNN
""", {**{k: st for k in "ABEGHIN"}, **{k: S2 for k in "cdfghkmn"}}, "castle_brick_07", (.52, .57, .57), "castle_brick_07", (.62, .68, .68), sat=.4, y0=1, doors=[(9, 4, "v"), (12, 4, "v"), (23, 5, "v"), (4, 7, "h"), (4, 10, "h"), (15, 8, "h"), (25, 8, "h"), (9, 12, "v"), (19, 13, "v"), (15, 15, "h")], opens=[(15, 10, "h"), (25, 11, "h"), (12, 12, "v"), (21, 13, "v"), (21, 5, "v"), (15, 17, "h")])
    for a, b, sd in ((4, 2, "n"), (7, 2, "n"), (14, 2, "n"), (19, 2, "n"), (25.5, 3, "n"), (3, 10, "n"), (7, 10, "n"), (13.4, 10, "n"), (17.6, 10, "n"), (23, 11, "n"), (27, 11, "n"), (12, 17, "n"), (17, 17, "n")): torch(a, b, sd, 58, (1, .64, .36))
    put(dec("sarcophagus"), 16.5, 4.8, 0, 1.9); [put(dec("squarePillar"), a, b, 0, .9) for a in (14, 19) for b in (3.6, 6.4)]; [block(a, b, .36) for a in (14, 19) for b in (3.6, 6.4)]; put(dec("statue"), 12.8, 5, 0, 1.2); put(asset("treasure_chest")[0], 25.4, 6.6, 0, 1.1); put(dec("goldPile", 0), 24.2, 6.4, 0, .7); crowd(goods(), 6, 3.4, 5.4, .5, .6, 1); put(asset("WoodenTable_02", 1.25, val=2.4, tint=(1.0, .82, .62))[0], 6.4, 3.8, 0); [put(asset("wooden_stool_01")[0], 6.4 + a, 3.8 + b) for a, b in ((-.9, 0), (.9, 0), (0, .8))]; put(dec("weaponRack"), 8.2, 6.0, 180, 1)
    [put(dec("cage"), a, 14.6, 0, 1.1) for a in (2, 3.4)]; put(dec("rack"), 5.4, 12.6, 0, 1.1); put(dec("spikeTrap"), 15.5, 12.4, 0, 1.1); put(dec("rubble", 1), 13.2, 14.0, 0, 1.4); put(dec("bones", 0), 17.8, 13.8); put(dec("well"), 25, 14, 0, 1.6); [put(dec("pillar"), a, b, 0, .9) for a in (22.6, 27.4) for b in (12.6, 15.4)]; [block(a, b, .36) for a in (22.6, 27.4) for b in (12.6, 15.4)]; put(dec("altar"), 14.5, 18.2, 0, 1.4); [put(dec("brazier"), a, 18.2, 0, .9) for a in (12, 17)]; [flame(a, 18.2, 40, .8) for a in (12, 17)]; [put(dec("web"), a, b, k * 90, 1.4) for k, (a, b) in enumerate(((2.6, 2.6), (18.6, 14.4), (28.4, 11.6)))]; put(dec("stairsDown"), 18.4, 18.4, 90, 1.1); dusk(0.15)
@scene
def prision():
    start(30, 18, 204); void(); fl = L("rock_tile_floor", .4, (.6, .6, .62), sat=.4); co = L("cobblestone_floor_04", .3, (.55, .56, .6), sat=.4)
    plan("""

  aaabbbcccdddeeefffGGGGGGG
  aaabbbcccdddeeefffGGGGGGG
  aaabbbcccdddeeefffGGGGGGG
  aaabbbcccdddeeefffGGGGGGG
  PPPPPPPPPPPPPPPPPPGGGGGGG
  PPPPPPPPPPPPPPPPPPGGGGGGG
  PPPPPPPPPPPPPPPPPPIIIIIII
  hhhiiijjjkkkTTTTTTIIIIIII
  hhhiiijjjkkkTTTTTTIIIIIII
  hhhiiijjjkkkTTTTTTIIIIIII
  hhhiiijjjkkkTTTTTTIIIIIII
""", {**{k: fl for k in "abcdefhijkGTI"}, "P": co}, "castle_brick_07", (.5, .5, .54), sat=.35, y0=1, doors=[(20, 7, "v"), (16, 9, "h"), (23, 8, "h"), (27, 11, "v")], opens=[(2 + k * 3, 6, "h", 3) for k in range(6)] + [(2 + k * 3, 9, "h", 3) for k in range(4)])
    m = O.IRON((.17, .16, .16)); bars = [(2 + k * 3, 6) for k in range(6)] + [(2 + k * 3, 9) for k in range(4)]
    for a, b in bars:
        [O.cyl(a + .12 + j * .23, -b, 0, .028, 1.3, m, v=10) for j in range(13)]; [O.box(a + 1.5, -b, z, 3, .05, .06, m) for z in (.12, .7, 1.24)]; S.doors.append([a + 1, b, a + 2, b]); S.windows += [[a, b, a + 1, b], [a + 2, b, a + 3, b]]; r = b == 6; R = random.Random(a * 9 + b); u = 2.7 if r else 12.2
        put(asset("vintage_day_bed", 1.35)[0], a + .55, u + (.35 if r else -.35), 0); put(dec("bucket"), a + 2.5, u, 0, .8); put(dec("shackles"), a + 1.8, 2.45 if r else 12.55, 0 if r else 180, .8); k = own(lambda: [O.tube([(R.gauss(0, .3), R.gauss(0, .3), .01 + R.random() * .03), (R.gauss(0, .3), R.gauss(0, .3), .02)], .005, O.mat("thatch_roof_angled", 2, (1.1, .85, .45))) for _ in range(70)]); put(k, a + 1.8, u + (.9 if r else -.9))
        if R.random() < .3: put(dec("bones", R.randrange(3)), a + 1.6, u + (.7 if r else -.7))
    [torch(a, 9, "s", 60) for a in (16.6, 18.6)]; [lamp(a, 7.5, 1.6, 45, spread=4.5) for a in (4.4, 10, 15.4)]; [put(dec("brazier"), a, 7.5, 0, .7) for a in (4.4, 10, 15.4)]; torch(21.6, 2, "n"); torch(25.4, 2, "n"); torch(27, 5, "e")
    put(asset("WoodenTable_02", 1.25, val=2.4, tint=(1.0, .82, .62))[0], 23.4, 4.0, 0, 1.2); [put(asset("wooden_stool_01")[0], 23.4 + a, 4 + b) for a, b in ((-1, 0), (1, 0), (0, .9), (0, -.9))]; put(dec("candles", 0), 23.4, 4, 0, .3, z=.55); put(dec("weaponRack"), 22, 7.4, 180, 1.1); put(dec("weaponRack"), 24.4, 2.5, 0, 1.1); put(asset("GothicCabinet_01")[0], 26.4, 7.5, 180); [put(asset("vintage_day_bed", 1.35)[0], 26.4, 3 + k * 1.5, 90) for k in range(1)]
    put(dec("rack"), 16.4, 11.4, 0, 1.2); put(dec("ironMaiden"), 18.9, 12.3, 0, 1.1); put(dec("brazier"), 14.8, 10.2); flame(14.8, 10.2, 40, .8); put(dec("cage"), 19.2, 9.8, 0, 1); torch(15, 13, "s", 40); torch(18, 13, "s", 40); torch(22, 13, "s"); torch(25, 13, "s"); put(asset("WoodenTable_01", 1.6)[0], 24.6, 10.6, 90, 1.2); put(asset("WoodenChair_01")[0], 25.6, 10.6, -90); put(dec("books"), 24.6, 10.6, 0, .7, z=.55); put(asset("wooden_bookshelf_worn")[0], 21.6, 12.6, 180); put(asset("treasure_chest")[0], 26.2, 12.4, 180); put(dec("rug"), 24.8, 10.8, 0, 2.4); dusk(0.15)
@scene
def trono():
    start(26, 22, 205); void(); mb = L("marble_tiles", .3, (.72, .68, .64), bump=.4, rough=.35); fl = L("rock_tile_floor", .35, (.7, .66, .6))
    plan("""

      TTTTTTTTTTTTTT
      TTTTTTTTTTTTTT
      TTTTTTTTTTTTTT
      TTTTTTTTTTTTTT
  AAAATTTTTTTTTTTTTTBBBB
  AAAATTTTTTTTTTTTTTBBBB
  AAAATTTTTTTTTTTTTTBBBB
  AAAATTTTTTTTTTTTTTBBBB
  AAAATTTTTTTTTTTTTTBBBB
      TTTTTTTTTTTTTT
      TTTTTTTTTTTTTT
      TTTTTTTTTTTTTT
      TTTTTTTTTTTTTT
      TTTTTTTTTTTTTT
      TTTTTTTTTTTTTT
      VVVVVVVVVVVVVV
      VVVVVVVVVVVVVV
      VVVVVVVVVVVVVV
""", dict(T=mb, A=fl, B=fl, V=fl), "church_bricks_03", (.72, .66, .6), "castle_brick_07", (.8, .74, .66), sat=.6, h=2.0, t=.4, y0=1, doors=[(12, 17, "h", 2), (12, 20, "h", 2), (6, 8, "v"), (20, 8, "v")], windows=[(6, 2 + k, "v") for k in (1, 2)] + [(20, 2 + k, "v") for k in (1, 2)] + [(6, 12, "v", 2), (20, 12, "v", 2), (6, 15, "v"), (20, 15, "v")])
    for k, (w, d) in enumerate(((7, 3.4), (5.6, 2.7), (4.2, 2.1))): O.box(13, -2.2 - d / 2, k * .13, w, d, .13, O.mat("marble_01", .4, (.75, .7, .65), .4, sat=.5), bevel=.02)
    c = O.CLOTH((1.4, .14, .12)); O.box(13, -11, .004, 2.0, 12.6, .015, c, bevel=0); [O.box(13 + s * .92, -11, .02, .08, 12.6, .004, O.GOLD(), bevel=0) for s in (-1, 1)]; O.box(13, -3.6, .39, 1.6, 1.7, .012, c, bevel=0); put(asset("WoodenChair_01")[0], 13, 3.2, 0, 1.7, z=.39); [put(dec("banner"), a, 2.5, 0, 1.6, z=.4) for a in (9.6, 16.4)]; pil = dec("pillar"); [(put(pil, a, b, 0, 1.15, sz=1.7), block(a, b, .45)) for a in (9, 17) for b in (5.6, 8.4, 11.2, 14)]; [(put(dec("brazier"), a, b), flame(a, b, 90, .9, 5)) for a, b in ((10.2, 4.2), (15.8, 4.2), (10, 9.8), (16, 9.8), (10, 15), (16, 15))]; [put(dec("statue"), a, b, r, 1.5) for a, b, r in ((7, 9.8 + 3, -90), (19, 12.8, 90))]
    put(asset("WoodenTable_01", 2.4)[0], 4, 7.4, 90) ; [put(asset("dining_chair_02")[0], 4 + s * 1.05, 6.4 + k * .9, 90 * s) for s in (-1, 1) for k in range(3)]; lamp(4, 7.4, 1.2, 50, spread=4); put(dec("candles", 1), 4, 7.4, 0, .5, z=.52); [put(dec("weaponRack"), 22 + k * 1.2, 5.5, 0, 1.05) for k in range(2)]; put(asset("treasure_chest")[0], 23.4, 9.2, 180, 1.1); put(asset("treasure_chest")[0], 22.0, 9.2, 180, 1.0); put(dec("goldPile", 1), 21.6, 7.4, 0, 1); torch(22, 10, "s"); torch(24, 7.4, "e", 40); [torch(a, 20, "s", 50) for a in (8, 11, 15, 18)]; [put(dec("bench"), a, 18.6, 0, 1.5) for a in (8.6, 17.4)]; dusk(.10); s = bpy.data.lights.new("s", "SUN"); s.energy = 1.1; s.color = (.7, .8, 1); s.angle = .02; o = bpy.data.objects.new("s", s); o.rotation_euler = (0, math.radians(-62), .2); bpy.context.collection.objects.link(o)
@scene
def templo():
    start(28, 20, 206); void(); mb = L("marble_mosaic_tiles", .3, (.9, .86, .8), bump=.4, rough=.35); st = L("large_grey_tiles", .35, (.85, .82, .78)) ; plan("""

     NNNNNNNNNNNNNNNNN
     NNNNNNNNNNNNNNNNN
     NNNNNNNNNNNNNNNNNAA
     NNNNNNNNNNNNNNNNNAAAA
     NNNNNNNNNNNNNNNNNAAAA
  XXXNNNNNNNNNNNNNNNNNAAAA
  XXXNNNNNNNNNNNNNNNNNAAAA
  XXXNNNNNNNNNNNNNNNNNAAAA
     NNNNNNNNNNNNNNNNNAAAA
     NNNNNNNNNNNNNNNNNAAAA
     NNNNNNNNNNNNNNNNNAA
     NNNNNNNNNNNNNNNNN
     NNNNNNNNNNNNNNNNN
      RRRRR     SSSSS
      RRRRR     SSSSS
      RRRRR     SSSSS
""", dict(N=mb, A=mb, X=st, R=WOODF(.8), S=WOODF(.8)), "church_bricks_03", (.8, .74, .66), "castle_brick_07", (.88, .82, .74), sat=.6, h=1.9, t=.4, y0=1, doors=[(5, 7, "v", 2), (2, 7, "v", 2), (8, 15, "h"), (18, 15, "h")], windows=[(7 + 3 * k, 2, "h", 2) for k in range(5)] + [(11, 15, "h", 2), (14, 15, "h", 2), (26, 7, "v", 2)], opens=[(22, 4 + k, "v") for k in range(9)])
    O.box(24, -8.5, 0, 3.2, 4.4, .14, O.mat("marble_01", .4, (.85, .8, .74), .4), bevel=.02); put(dec("altar"), 23.8, 8.5, 90, 1.7, z=.14); put(asset("gothic_statue")[0], 25.3, 8.5, 90, 1.0, z=.14); O.box(13.8, -8.5, .004, 17, 1.7, .012, O.CLOTH((.25, .3, .95)), bevel=0); [O.box(13.8, -8.5 + s * .78, .016, 17, .06, .004, O.GOLD(), bevel=0) for s in (-1, 1)]; pw = dec("pew"); [put(pw, 8.6 + k * 1.5, 8.5 + s * j, 90, 1.35) for k in range(7) for s in (-1, 1) for j in (2.4,)]; pil = dec("pillar"); [(put(pil, a, b, 0, 1.0, sz=1.6), block(a, b, .4)) for a in (7.4, 11.2, 15, 18.8) for b in (4, 13)]
    [(put(dec("candles", k % 2), a, b, k * 50, 1.1), lamp(a, b, .7, 55, spread=4)) for k, (a, b) in enumerate(((22.8, 5.6), (22.8, 11.4), (20.6, 3.2), (20.6, 13.8), (6, 3.2), (6, 13.8)))]; [lamp(a, 8.5, 2.2, 70, spread=5) for a in (9.3, 13, 16.9)]; [put(dec("chandelier"), a, 8.5, 0, 1.3, z=1.2) for a in (9.3, 13, 16.9)]; put(dec("lectern"), 21.2, 6.8, 90, 1.1); put(asset("wooden_bookshelf_worn")[0], 7.4, 17.5, 180); put(asset("WoodenTable_01", 1.6)[0], 9.4, 16.4); put(dec("books"), 9.4, 16.4, 0, .7, z=.55); lamp(8.6, 16.4, 1.1, 30, spread=3); put(asset("GothicBed_01", 1.3)[0], 17.2, 16.6, 0); put(asset("GothicCabinet_01")[0], 19.8, 15.6, 0); lamp(18.6, 16.4, 1.1, 30, spread=3); dusk(.16); s = bpy.data.lights.new("s", "SUN"); s.energy = 2.2; s.color = (.75, .84, 1); s.angle = .02; o = bpy.data.objects.new("s", s); o.rotation_euler = (math.radians(-58), 0, .25); bpy.context.collection.objects.link(o)
@scene
def cripta():
    start(28, 20, 207); void(); st = L("rock_tile_floor_02", .34, (.55, .6, .62), sat=.4, bump=1.6); plan("""

        AAAAAAAAAAAA
        AAAAAAAAAAAA
        AAAAAAAAAAAA
  BBBB  AAAAAAAAAAAA  CCCC
  BBBBccAAAAAAAAAAAAddCCCC
  BBBBccAAAAAAAAAAAAddCCCC
  BBBB  AAAAAAAAAAAA  CCCC
        AAAAAAAAAAAA
        AAAAAAAAAAAA
             ee
             ee
   DDDDDDDDDDDDDDDDDDDDDD
   DDDDDDDDDDDDDDDDDDDDDD
   DDDDDDDDDDDDDDDDDDDDDD
   DDDDDDDDDDDDDDDDDDDDDD
""", {k: st for k in "ABCDcde"}, "castle_brick_07", (.45, .5, .52), sat=.3, t=.36, y0=1, doors=[(8, 6, "v", 2), (20, 6, "v", 2)], opens=[(6, 6, "v", 2), (22, 6, "v", 2), (13, 11, "h", 2), (13, 13, "h", 2)])
    [put(dec("sarcophagus"), a, b, r, 1.7) for a, b, r in ((14, 4.4, 0), (3.4, 6.9, 0), (4.8, 6.9, 0), (23.4, 6.9, 0), (24.8, 6.9, 0))]; [put(dec("coffin"), 4.6 + k * 2.1, 13.9, R_ * 3, 1.3) for k, R_ in enumerate((0, 1, -1, 0, 2, 0, -2, 0, 1, 0)) if k not in (4, 5)]; [put(dec("coffin"), 4.6 + k * 2.1, 16.0, 180 + k * 2, 1.3) for k in range(10) if k not in (2, 4, 5, 7)]; [(put(dec("squarePillar"), a, b, 0, .85), block(a, b, .34)) for a in (10.4, 17.6) for b in (3.8, 7.4)]; [(put(dec("candles", k % 2), a, b, k * 70, 1.1), lamp(a, b, .6, 34, (.35, .95, .6) if k > 3 else (1, .55, .2), spread=3.5)) for k, (a, b) in enumerate(((12.4, 3.0), (15.6, 3.0), (12.6, 6.6), (15.4, 6.6), (4.1, 5.5), (24.1, 5.5), (14, 16.4)))]; [put(dec("web"), a, b, r, 1.8) for a, b, r in ((8.8, 2.8, 0), (19.2, 10.2, 180), (24.2, 13.8, 90), (3.8, 16.2, 270))]; [put(dec("bones", k), a, b, k * 90, 1.1) for k, a, b in ((0, 9.2, 9.6), (1, 11, 15), (2, 20.6, 14.9))]; put(dec("skullPile", 0), 18.8, 9.6, 0, .9); [torch(a, 13, "n", 34) for a in (7, 21)]; put(dec("rubble", 0), 8.0, 15.2, 0, 1.4); dusk(0.15)
@scene
def biblioteca():
    start(28, 20, 208); void(); plan("""

   LLLLLLLLLLLLLLLLLLLLLL
   LLLLLLLLLLLLLLLLLLLLLL
   LLLLLLLLLLLLLLLLLLLLLL
   LLLLLLLLLLLLLLLLLLLLLL
   LLLLLLLLLLLLLLLLLLLLLL
   LLLLLLLLLLLLLLLLLLLLLL
   LLLLLLLLLLLLLLLLLLLLLL
   LLLLLLLLLLLLLLLLLLLLLL
   LLLLLLLLLLLLLLLLLLLLLL
   LLLLLLLLLLLLLLLLLLLLLL
   LLLLLLLLLLLLLLLLLLLLLL
   SSSSSSSLLLLLLLLRRRRRRR
   SSSSSSSLLLLLLLLRRRRRRR
   SSSSSSSLLLLLLLLRRRRRRR
   SSSSSSSLLLLLLLLRRRRRRR
""", dict(L=L("wood_floor_worn", .34, (.72, .6, .5)), S=WOODF(.7), R=L("stone_floor", .4, (.6, .58, .56))), "church_bricks_03", (.62, .55, .48), "castle_brick_07", (.7, .62, .55), sat=.6, t=.36, y0=1, doors=[(13, 17, "h", 2), (10, 15, "v"), (18, 15, "v")], windows=[(6 + 4 * k, 2, "h", 2) for k in range(5)])
    sh = own(lambda: [O.box(0, 0, 0, 2.8, .7, .06, O.DARKW()), *[O.box(x, 0, 0, .06, .7, 1.55, O.DARKW()) for x in (-1.4, 0, 1.4)], O.box(0, 0, 1.5, 2.9, .74, .06, O.DARKW()), O.box(0, 0, .05, 2.8, .04, 1.45, O.DARKW()), *[O.box(-1.36 + k * .068 + (.04 if k > 19 else 0), s * .2, z, .055, .27, .3 + .08 * ((k * 7 + int(z * 9)) % 3) / 2, O.mat("brown_leather", 3, [(.9, .2, .15), (.25, .4, .7), (.3, .55, .25), (.9, .6, .25), (.55, .3, .6), (.7, .6, .45)][(k * 5 + int(z * 7) + (s > 0)) % 6], sat=.35), bevel=.004) for k in range(39) for s in (-1, 1) for z in (.08, .55, 1.02)], *[O.box(0, 0, z, 2.8, .68, .03, O.DARKW()) for z in (.5, .97)], *[O.box(-1.1 + k * .5, .05 * (k % 2), 1.56, .3, .24, .07 + .05 * (k % 2), O.mat("brown_leather", 3, [(.9, .2, .15), (.25, .4, .7), (.9, .6, .25)][k % 3], sat=.35), rot=k * .7) for k in range(5)]])
    for a in (5.2, 8.6, 19.4, 22.8):
        for b in (4.6, 6.8, 9.0): put(sh, a, b, 0); S.walls.append([a - 1.45, b - .36, a + 1.45, b - .36, a + 1.45, b + .36, a - 1.45, b + .36, a - 1.45, b - .36])
    put(dec("rug"), 14, 7, 90, 5); put(asset("WoodenTable_01", 2.6)[0], 14, 6.4, 90); [put(asset("dining_chair_02")[0], 14 + s * 1.1, 5.4 + k * 1.0, 90 * s) for s in (-1, 1) for k in range(3)]; [put(dec("books"), 14 + a, 6.4 + b, r, .7, z=.52) for a, b, r in ((.1, -.8, 0), (-.1, .7, 80))]; put(dec("candles", 0), 14, 6.4, 0, .35, z=.52); lamp(14, 6.4, 1.2, 60, spread=5); put(dec("orrery"), 14, 10.6, 0, 1.6); lamp(14, 10.6, 1.4, 45, (1, .7, .3), spread=4); [torch(a, b, sd, 45) for a, b, sd in ((3, 5.7, "w"), (3, 8, "w"), (25, 5.7, "e"), (25, 8, "e"), (12, 17, "s"), (17, 17, "s"))]; [lamp(a, 5.7, 1.8, 26, spread=3.5) for a in (6.9, 21.1)]
    put(asset("WoodenTable_01", 1.6)[0], 5.4, 15.2, 0, 1.2); put(asset("WoodenChair_01")[0], 5.4, 14.4, 180); put(dec("books"), 5.7, 15.2, 0, .7, z=.62); put(asset("ArmChair_01")[0], 8.6, 16.0, 120); put(dec("rug"), 7.6, 15, 0, 2); lamp(5.0, 15.0, 1.2, 40, spread=3.5); put(dec("fireplace"), 6.5, 13.55, 0, 1.2); flame(6.5, 14.0, 55, .95, 3.5); put(dec("magicCircle", 2), 21.5, 15, 0, 1.0); lamp(21.5, 15, .5, 45, (.5, .25, 1), .3, 4, "pulse"); [put(dec("candles", 1), a, b, 0, .8) for a, b in ((19, 13.6), (24.2, 13.6), (24.2, 16.4))]; put(dec("lectern"), 21.5, 13.6, 0, 1); dusk(.14)
@scene
def torre():
    start(24, 20, 209); void(); x, y = S.x, S.y; cx, cy, R_ = 12, 10, 7.6; r = np.hypot(x - cx, y - cy); fl = O.cyl(cx, -cy, -.1, R_, .1, O.mat("wood_floor_worn", .34, (.72, .6, .5)), v=96, bevel=0); w = O.mat("castle_brick_07", .5, (.6, .6, .68), sat=.4, bump=1); n = 60
    for k in range(n):
        a = (k + .5) / n * 6.2832; win = k % 10 == 4; O.box(cx + math.cos(a) * (R_ + .3), -cy + math.sin(a) * (R_ + .3), 0, .62, (R_ + .3) * 6.2832 / n + .02, .7 if win else 1.9, w, rot=a, bevel=.03)
    q = [(round(cx + math.cos(a) * R_, 2), round(cy + math.sin(a) * R_, 2)) for a in np.linspace(1.6640, 7.7608, 24)]; S.walls.append([v for p in q for v in p]); S.doors.append([*q[0], *q[-1]]); O.box(12, -(cy + R_ + .1), 0, 1.4, .3, 1.5, O.WOOD(1, (.5, .36, .25)))
    put(dec("magicCircle", 0), 12, 10, 0, 1.6); lamp(12, 10, 1.15, 90, (.2, .5, 1), .4, 5.5, "pulse"); [put(dec("candles", k % 2), 12 + math.cos(a) * 2.7, 10 + math.sin(a) * 2.7, 0, .7) for k, a in enumerate(np.arange(0, 6.2, 1.0472))]; shf = asset("wooden_bookshelf_worn")[0]
    for a in (200, 215, 230, 245, 295, 310, 325, 340): t = math.radians(a); put(dec("bookshelf", a % 2), 12 + math.cos(t) * 7.05, 10 + math.sin(t) * 7.05, a + 90, 1.55)
    put(dec("alchemyTable"), 17.3, 12.2, 60, 1.35); put(dec("alchemyTable"), 15.6, 14.4, 30, 1.25); lamp(16.6, 13.4, 1.3, 55, (1, .6, .25), spread=4); put(dec("cauldron"), 17.0, 9.4, 0, 1.2); lamp(17, 9.4, .9, 40, (.3, 1, .35), spread=3, fx="pulse"); put(dec("orrery"), 7.0, 12.6, 0, 1.5); put(dec("crystalBall"), 8.0, 15.0, 0, 1.2); lamp(8, 15, 1.2, 30, (.4, .5, 1), spread=3, fx="pulse"); put(asset("GothicBed_01", 1.5)[0], 6.4, 8.8, -90); put(dec("rug"), 8.6, 8.4, 90, 1.6); put(dec("lectern"), 12, 6.4, 0, 1.2); put(asset("ArmChair_01")[0], 9.6, 15.4, 150); put(dec("spiralStairs"), 12, 3.6 + .3, 0, 1.6, z=.0); [lamp(a, b, 1.5, 45, spread=4) for a, b in ((7.4, 5.8), (16.6, 5.8), (6.2, 11))]; put(dec("crystals", 1), 5.6, 13.6, 0, .9); dusk(.12)
@scene
def alcantarillas():
    start(30, 20, 210); void(); x, y = S.x, S.y; ch = [[(-5, 5.5), (35, 5.5)], [(9, 5.5), (9, 26)], [(22, 5.5), (22, 14.5), (35, 14.5)]]; w = np.min([np.maximum(0, dline(c)) for c in ch], axis=0); br = L("cobblestone_floor_04", .3, (.55, .6, .52), sat=.6)
    rows = [[" "] * 30 for _ in range(20)]
    for a in range(30):
        for b in range(20):
            u, v = a + .5, b + .5
            if abs(v - 5.5) < 3 or (abs(u - 9) < 3 and v > 5) or (abs(u - 22) < 3 and 5 < v < 17.5) or (u > 21 and abs(v - 14.5) < 3) or (12 < u < 19 and 10 < v < 17): rows[b][a] = "S" if not (12 < u < 19 and 10 < v < 17) else "C"
    chn = {(a, b) for a in range(30) for b in range(20) if rows[b][a] == "S" and w[int((b + .5 + S.pad) * RES), int((a + .5 + S.pad) * RES)] < 1.0}; [rows[b].__setitem__(a, "w") for a, b in chn]
    txt = "\n" + "\n".join("".join(r) for r in rows); fl = dict(S=br, w=L("concrete_moss", .4, (.35, .4, .32)), C=L("rock_tile_floor", .4, (.6, .6, .56), sat=.5)); dry = txt.replace("w", "S"); plan(dry, fl, "castle_brick_07", (.48, .5, .42), "castle_brick_07", (.56, .58, .5), sat=.5, t=.36, doors=[(12, 13, "v"), (19, 13, "v")], opens=[(0, 3 + k, "v") for k in range(6)] + [(30, 3 + k, "v") for k in range(6)] + [(30, 12 + k, "v") for k in range(6)] + [(6 + k, 20, "h") for k in range(6)])
    S.walls[:] = [q for q in S.walls if not (max(q[0::2]) - min(q[0::2]) < 1e-6 and q[0] in (0, 30))]; S.z = np.where(w < 1.0, -.6, 0.5) ; o = water(.012, (.20, .26, .08), (.06, .09, .03), clear=.25, wave=.006, foam=.25, shore=.12, v=3); S.z = np.zeros_like(S.z)
    ed = O.STONE((.45, .47, .4)); R = random.Random(3)
    for a, b in chn:
        for dx, dy, ww, dd in ((-1, 0, .2, 1), (1, 0, .2, 1), (0, -1, 1, .2), (0, 1, 1, .2)):
            if (a + dx, b + dy) not in chn and 0 <= a + dx < 30 and 0 <= b + dy < 20: O.box(a + .5 + dx * .42, -(b + .5 + dy * .42), -.05, ww - .02, dd - .02, .17 + R.uniform(0, .03), ed, bevel=.025)
    [put(dec("woodBridge", k % 2), a, b, r, .95, z=.06) for k, (a, b, r) in enumerate(((5, 5.5, 90), (15.4, 5.5, 90), (27.0, 5.5, 90), (9, 11, 0), (22, 11, 0)))]; [torch(a, 3.0, "n", 46, (.85, .9, .35)) for a in (3.6, 9, 15.4, 21.6, 27)]; [torch(a, 17.0, "s", 40) for a in (14, 17)]; torch(6, 13, "w", 40, (.85, .9, .35)); torch(19.0, 9.6, "w", 40, (.85, .9, .35)); torch(27, 11.5 + .5, "n", 40, (.85, .9, .35)); crowd(goods(), 7, 15.4, 15.6, 1, .5, 1); put(asset("WoodenTable_02", 1.25, val=2.4, tint=(1.0, .82, .62))[0], 15.4, 12, 0); put(dec("trapdoor"), 17.4, 11, 0); [put(dec("bones", k), a, b, k * 80) for k, a, b in ((0, 2, 7.6), (1, 11.4, 9), (2, 24.4, 12.4))]; [put(dec("rubble", k), a, b, 0, 1.2) for k, a, b in ((0, 18.6, 7.8), (2, 7, 17.6))]; dusk(0.15)
@scene
def mina():
    start(30, 20, 211); sd = np.min([blob(7, 6, 5.2, 3.8) * 4 - 4, blob(22, 5.5, 5.6, 3.6) * 4 - 4, blob(23, 15.4, 5.4, 3.4) * 4 - 4, blob(8, 15.6, 5, 3.2) * 4 - 4, dline([(-6, 6), (22, 6)]) - 1.35, dline([(14.6, 6), (14.6, 15.4)]) - 1.3, dline([(8, 15.4), (23, 15.4)]) - 1.3], axis=0); cave(sd, L("rocks_ground_02", .3, (.85, .74, .62)), L("rock_face_03", .3, (.72, .62, .52), bump=2.2), extra=[L("brown_mud_dry", .3, (.8, .7, .58))], weights=[step(.4, .7, noise(.4, 4, 1) * .5 + .5)], rough=.1); rl = dec("rails"); [put(rl, k * 2 - 1, 6, 0, 1, z=.06) for k in range(12)]; [put(rl, 14.6, 8.4 + k * 2, 90, 1, z=.06) for k in range(3)]; [put(rl, 14.6 + 1 + k * 2, 15.4, 0, 1, z=.06) for k in range(4)]; [put(dec("mineCart", k), a, b, r, 1.1, z=.1) for k, a, b, r in ((0, 9.4, 6, 0), (1, 20.4, 15.4, 0), (0, 14.6, 11, 90))]
    bm = dec("mineBeam"); [put(bm, a, 6, 90, 1.05) for a in (2.6, 12, 16.6)]; [put(bm, 14.6, b, 0, 1.05) for b in (8.6, 12.6)]; put(bm, 18, 15.4, 90, 1.05); put(bm, 12.2, 15.4, 90, 1.05); fl = step(-.2, -1, S.sd); [put(dec("oreVein", k % 2), a, b, k * 60, 1.4) for k, (a, b) in enumerate(((5, 3.4), (22.6, 2.8), (26, 7), (26.4, 17), (5.2, 17.6), (10.4, 17.8)))]; crowd(goods(), 6, 6.0, 8.2, 1, .3, 1); crowd([asset("picke_dirty_01")[0], asset("rusted_spade_01")[0]], 5, 22, 7, 1.5, .7, 2); put(asset("WoodenTable_02", 1.25, val=2.4, tint=(1.0, .82, .62))[0], 7.4, 15.4); put(asset("wooden_stool_01")[0], 7.4, 16.3); [put(dec("lantern"), a, b, 0, 1) for a, b in ((4.4, 5), (10.6, 4.6), (19.4, 4.4), (24.4, 7.2), (7.6, 15.3), (14, 15), (24.6, 14))]; [lamp(a, b, 1.1, 75, (1, .58, .24), spread=5) for a, b in ((4.4, 5), (10.6, 4.6), (19.4, 4.4), (24.4, 7.2), (7.6, 15.3), (14, 13.8), (24.6, 14))]; stones(fl * .08, .8, (.2, .6)); dusk(0.15)
@scene
def cueva():
    start(32, 20, 212); x, y = S.x, S.y; sd = np.min([blob(6.5, 6, 5, 3.8) * 4 - 4, blob(17, 7.5, 6.6, 4.8) * 4 - 4, blob(27, 5, 4.2, 3.2) * 4 - 4, blob(25.5, 15, 5, 3.4) * 4 - 4, blob(9, 15.6, 5.2, 3) * 4 - 4, dline([(-6, 7), (6, 6), (17, 7)]) - 1.3, dline([(17, 7), (27, 5)]) - 1.2, dline([(18, 9), (25, 15)]) - 1.3, dline([(14, 10), (9, 15)]) - 1.2], axis=0); lk = blob(18.6, 8.8, 3.6, 2.3) + noise(.5, 3, 1) * .25; cave(sd, L("rock_ground_02", .3, (.8, .78, .75)), L("rock_face_03", .3, (.66, .62, .6), bump=2.4), extra=[L("rocks_ground_02", .3, (.75, .72, .7)), L("brown_mud_rocks_01", .3, (.7, .68, .64))], weights=[step(.35, .65, noise(.35, 4, 2) * .5 + .5), step(1.5, 1.0, lk)], floorz=-1.0 * step(1.1, .4, lk), wet=step(1.3, .9, lk), rough=.12); water(-.12, (.05, .30, .32), (.006, .05, .08), clear=.7, wave=.006, foam=.1, shore=.1, v=3)
    ed = step(-1.8, -.3, S.sd) * step(.2, -.2, S.sd); scatter(decs("stalagmite", 2), spots(ed * .55, 1.0, 1), (.6, 1.6), 1); stones(np.clip(ed * .3 + step(-.5, -1.5, S.sd) * .03, 0, 1), .7, (.25, 1.0), sat=.3, val=.7); [put(dec("glowShrooms", k % 2), a, b, k * 40, 1.1) for k, (a, b) in enumerate(((22.4, 7.4), (14.6, 10.6), (27.6, 16.4), (6.6, 15), (24.6, 13)))]; [lamp(a, b, .6, 34, (.1, .75, .9) if k % 2 == 0 else (.45, .25, 1), .3, 4, "pulse") for k, (a, b) in enumerate(((22.4, 7.4), (14.6, 10.6), (27.6, 16.4), (6.6, 15), (24.6, 13)))]
    put(dec("campfire"), 6.4, 5.8, 0, 1.1); lamp(6.4, 5.8, 1.15, 150, spread=6); put(asset("treasure_chest")[0], 28, 4.6, -20, 1.1); lamp(27, 5, 1.2, 60, spread=4); put(dec("torch"), 27, 3.2, 180, 1); put(dec("bones", 0), 25.4, 5.8); put(dec("nest"), 9.4, 16.4, 0, 1.2); put(dec("tent", 0), 4.6, 4.6, 60, .8); dusk(.10)
@scene
def bodega():
    start(28, 16, 213); void(); x, y = S.x, S.y; f = lambda t: 5.4 * max(.02, 1 - max(0, (t - .55) / .45) ** 2.4) * (1 - .35 * max(0, (.2 - t) / .2) ** 2); X = lambda t: 1.6 + t * 25; pts = [(X(k / 60), f(k / 60)) for k in range(61)]; O.prism([(a, -8 + h) for a, h in pts] + [(a, -8 - h) for a, h in pts[::-1]], -.1, .1, O.mat("weathered_brown_planks", .42, (.62, .5, .4)), 0)
    wd = O.WOOD(.5, (.5, .38, .28)); dk = O.DARKW(); out = []
    for s in (-1, 1):
        for (a, h), (c, g) in zip(pts, pts[1:]):
            for j in range(3): q = .22 * j; O.mesh([(a, -8 + s * (h + q), j * .5), (c, -8 + s * (g + q), j * .5), (c, -8 + s * (g + q + .22), j * .5 + .5), (a, -8 + s * (h + q + .22), j * .5 + .5)], [(0, 1, 2, 3)], wd)
        O.tube([(a, -8 + s * (h + .72), 1.52) for a, h in pts], .13, dk); [O.tube([(X(t), -8 + s * f(t), 0), (X(t), -8 + s * (f(t) + .25), .7), (X(t), -8 + s * (f(t) + .6), 1.5)], .09, dk) for t in np.arange(.03, .97, .058)]
        S.walls.append([round(v, 2) for a, h in pts[::4] for v in (a, 8 - s * h)])
    S.walls.append([X(0), 8 - f(0), X(0), 8 + f(0)]); O.box(X(0) - .1, -8, 0, .2, f(0) * 2 + 1.2, 1.5, wd); [O.box(X(t), -8, 1.4, .2, f(t) * 2 + 1.2, .14, dk) for t in (.26, .52, .76)]
    for t, gap in ((.26, 1), (.62, -1)):
        h = f(t); [O.box(X(t), -8 + s * (h / 2 + .6), 0, .12, h - 1.2, 1.35, wd) for s in (-1, 1)]; S.walls += [[X(t), 8 - h, X(t), 7.4], [X(t), 8.6, X(t), 8 + h]]; S.doors.append([X(t), 7.4, X(t), 8.6])
    [(O.cyl(X(t), -8 + .0, 0, .3, 1.6, O.GRAIN((.5, .38, .27)), v=32), block(X(t), 8, .3)) for t in (.44, .82)]; crowd([dec("barrel")], 16, 12, 4.6, 1.8, .6, 1); crowd(goods(), 16, 12.4, 11.4, 1.8, .7, 2); put(dec("cage"), 16.0, 5.0, 0, 1.2); put(dec("ropeCoil"), 14.6, 8.6, 0, 1); [put(dec("cannon"), 19.4 + k * 1.7, 8 + s * (f(.72 + k * .068) - .75), 90 * s, 1.35) for k in range(3) for s in (-1, 1)]; ham = own(lambda: [O.rough(O.ball(0, 0, .5, .8, O.LINEN((.85, .75, .55), 2), (1, .38, .16)), .05, .3), O.tube([(-1.1, 0, .9), (-.7, 0, .5)], .02, O.LINEN((.7, .55, .36), 4)), O.tube([(1.1, 0, .9), (.7, 0, .5)], .02, O.LINEN((.7, .55, .36), 4))]); [put(ham, 3.2 + (k % 2) * 2.5, 5 + (k // 2) * 1.2, 0, 1) for k in range(10) if k not in (4, 5)]; put(asset("WoodenTable_02", 1.25, val=2.4, tint=(1.0, .82, .62))[0], 3.6, 7.9, 90); put(dec("sacks", 1), 18.2, 9.8); put(asset("treasure_chest")[0], 25, 8, 90, 1); [(put(dec("lantern"), a, b, 0, .9, z=1.0), lamp(a, b, 2.4, 150, spread=4.5)) for a, b in ((4.6, 8), (10.4, 8), (14.8, 6.8), (19.6, 8.2), (24.0, 7.4))]; put(dec("ladder"), 16, 8.0, 0, 1.4); dusk(.24)
@scene
def cubierta():
    start(32, 18, 214); x, y = S.x, S.y; f = lambda t: 5.0 * max(.02, 1 - max(0, (t - .5) / .5) ** 2.6) * (1 - .22 * max(0, (.25 - t) / .25) ** 2); X = lambda t: 2.4 + t * 27; pts = [(X(k / 60), f(k / 60)) for k in range(61)]; hull = np.interp(x, [a for a, _ in pts], [h for _, h in pts], left=0, right=0); near = np.abs(y - 9) - hull; S.z = S.z - 5; water(-2.2, (.03, .22, .26), (.006, .06, .10), clear=1.2, wave=.3, crest=1.2, size=24, wind=(1, .1), v=9, foamy=step(1.6, .3, near) * step(1.5, 3, x) * .85 + step(3, 0, np.abs(y - 9)) * step(3, 0, x) * .8); S.z = np.zeros_like(S.z)
    O.prism([(a, -9 + h) for a, h in pts] + [(a, -9 - h) for a, h in pts[::-1]], -3, 3, O.mat("weathered_brown_planks", .42, (.78, .64, .5)), 0); wd, dk = O.WOOD(.6, (.55, .4, .29)), O.GRAIN((.4, .28, .19))
    for s in (-1, 1):
        O.tube([(a, -9 + s * h, .62) for a, h in pts], .11, dk); O.tube([(a, -9 + s * h, .1) for a, h in pts], .14, wd); O.tube([(a, -9 + s * (h + .06), -1.0) for a, h in pts], .2, wd); [O.tube([(X(t), -9 + s * f(t), 0), (X(t), -9 + s * f(t), .62)], .055, dk) for t in np.arange(.01, .98, .032)]
    ho = O.mat(None, tint=(.01, .009, .008)); [O.box(a, -9, .0, 2.0, 2.0, .14, wd) for a in (12, 21.6)]; [O.box(a, -9, .145, 1.7, 1.7, .01, ho) for a in (12, 21.6)]; [[O.box(a - .8 + k * .23, -9, .15, .07, 1.75, .05, dk) for k in range(8)] + [O.box(a, -9.8 + k * .23, .16, 1.75, .07, .05, dk) for k in range(8)] for a in (12, 21.6)]
    O.box(4.7, -9, 0, 4.4, 8.0, .75, wd, bevel=.03); O.box(4.7, -9, .75, 4.6, 8.2, .05, O.mat("weathered_brown_planks", .42, (.8, .66, .52)), bevel=.02); [O.box(7.1 + k * .24, -9 + s * 2.8, 0, .24, 1.2, .6 - k * .2, wd) for k in range(3) for s in (-1, 1)]; put(dec("helm"), 5.4, 9, 90, 1.3, z=.8); S.z = np.where((x < 6.9) & (hull > 0), .8, 0.0)
    for a, h in ((9.4, 5.4), (16.6, 6.4), (24.4, 5)):
        O.cyl(a, -9, -.5, .34, h, O.GRAIN((.5, .37, .26)), .24, v=32); block(a, 9, .34); w = 4.6 if a != 24.4 else 3.6; O.cyl(a + .1, -9, h * .72, .09, w * 2, dk, rot=(1.5708, 0, .14)); sail = O.rough(O.cyl(a + .16, -9, h * .72 + .12, .2, w * 1.85, O.LINEN((.98, .9, .74), 1.4), rot=(1.5708, 0, .14), smooth=True, v=24), .16, .4, a, 3)
        for s in (-1, 1): [O.tube([(a, -9, h * .8), (a - .5 + j * .5, -9 + s * float(np.interp(a, [p for p, _ in pts], [q for _, q in pts])), .6)], .016, O.LINEN((.55, .44, .3), 4)) for j in range(3)]
    O.tube([(28.6, -9, .5, .22), (33.5, -9, 1.6, .1)], 1, O.GRAIN((.5, .37, .26))); [put(dec("cannon"), 11 + k * 2.6, 9 + s * (f((11 + k * 2.6 - 2.4) / 27) - .75), 90 * s, 1.45) for k in range(6) for s in (-1, 1)]; crowd(goods(), 6, 14.4, 11, .5, .5, 1); crowd([dec("barrel")], 4, 19, 6.8, .4, .5, 2); put(dec("boat"), 19.2, 11.2, 90, 2.0); [put(dec("ropeCoil"), a, b, 0, .9) for a, b in ((10.6, 7), (23, 11), (26.4, 9.6))]; put(dec("anchor"), 27.2, 8.2, 80, .9); [lamp(a, b, 1.7, 26, spread=3) for a, b in ((3, 5.8), (3, 12.2))]; [put(dec("lantern"), a, b, 0, 1) for a, b in ((3, 5.8), (3, 12.2))]; sun(44, -45, 4.4, (1, .94, .85))

# ---------- Fantásticos ----------
@scene
def infierno():
    start(32, 20, 301); x, y = S.x, S.y; I = [(8, 10, 5.4, 4.4), (22.5, 6.4, 6.2, 3.8), (22, 15.8, 5.4, 3), (30, 11.5, 2.6, 2.4), (13.6, 2.6, 2.8, 1.8), (13, 18, 2.6, 1.6)]; d = np.max([1 - np.hypot((x - a) / rx, (y - b) / ry) for a, b, rx, ry in I], axis=0) * 3 + noise(.35, 4, 1) * .9; S.z = np.where(d > 0, .7 + .15 * d, np.maximum(-1.2, d * 3)) + noise(.8, 4, 2, ridged=True) * .3 * step(-.4, .3, d); S.z += step(-.05, .25, d) * .1; terrain([L("rock_boulder_cracked", .28, (.42, .28, .26), sat=.7, bump=2.4), L("terrain_red_01", .28, (.62, .38, .34)), L("burned_ground_01", .3, (.5, .42, .42), sat=.4)], [step(.35, .65, noise(.4, 4, 3) * .5 + .5), step(.55, .8, noise(.6, 4, 4) * .5 + .5)], bump=.09); lava(-.05, 1.7)
    fl = step(.5, 1, d); put(dec("giantSkull"), 22.5, 5.0, 0, 1.25, sink=.15); block(22.5, 5, 1.2); put(dec("magicCircle", 1), 8, 10, 0, 1.6); lamp(8, 10, 1.15, 90, (1, .12, .06), .3, 5, "pulse"); [put(dec("skullPile", k % 2), a, b, k * 30, 1.1) for k, (a, b) in enumerate(((5, 8.2), (11, 12.4), (25.4, 7.6), (20, 15.4), (24.6, 16.6)))]; scatter(decs("deadTree", 3), spots(fl * .1, 2.0, 1), (1.6, 3), 1); scatter(decs("basalt", 2), spots(step(.0, .3, d) * step(1.0, .5, d) * .3, 1.5, 2), (.6, 1.2), 2); [put(dec("brazier"), a, b, 0, 1.2) for a, b in ((5.4, 12.2), (10.6, 7.8), (19.4, 6.6), (25.6, 5))]; [flame(a, b, 60, .9, 4) for a, b in ((5.4, 12.2), (10.6, 7.8), (19.4, 6.6), (25.6, 5))]; [put(dec("stoneBridge"), a, b, r, 1.05, z=.55) for a, b, r in ((14.6, 8.6, -20), (22.3, 11.4, 90))]; [put(dec("cage"), a, b, 20, 1.1) for a, b in ((18.6, 16.4), (20.2, 17))]; put(dec("portal", 1), 22.4, 15.4, 0, 1.0); stones(step(-.4, .4, d) * step(1.0, .3, d) * .4, .8, (.3, 1.2), sat=.3, val=.4); sun(40, -60, .8, (1, .5, .3), 6, (.35, .12, .10), .5)
@scene
def feerico():
    start(32, 20, 302); x, y = S.x, S.y; S.z = noise(.14, 5, 1) * .9; pn = blob(17, 10.4, 4.8, 3) + noise(.4, 3, 2) * .35; d = river([(-6, 14), (4, 12), (12, 10.6)], .8, .6, .9); S.z = S.z * step(.9, 1.5, pn) - .8 * step(1.2, .4, pn); free = step(1.35, 1.8, pn) * step(1.3, 2.0, d); terrain([L("forrest_ground_01", .3, (.55, .95, .75), sat=1.2), L("leafy_grass", .3, (.55, .95, .8)), L("forest_leaves_02", .3, (.85, .6, .95))], [step(.4, .7, noise(.3, 4, 3) * .5 + .5), step(.55, .8, noise(.35, 4, 4) * .5 + .5)]); water(-.14, (.05, .26, .30), (.010, .035, .10), clear=.7, wave=.008, foam=.2, shore=.25, v=3)
    scatter(decs("giantMushroom", 3), spots(free * step(-.1, .25, noise(.18, 3, 5)) * .7, 2.7, 1), (.7, 1.5), 1); scatter(decs("glowShrooms", 2), spots(free * .3, 1.2, 2), (.7, 1.4), 2); flowers(free * .8, .34); scatter(decs("fern", 3), spots(free * .6, .6, 3), (.7, 1.5), 3); scatter(asset("jacaranda_tree", 6.5, val=2.1, tint=(1.5, .62, 2.1)), spots(free * .5, 4.4, 4), (.8, 1.2), 4); tufts(free * .7, .28, tint=(.55, 1.1, .85)); put(dec("portal", 0), 17, 4.4, 0, 1.3); lamp(17, 4.4, .6, 110, (.3, .5, 1), .3, 5, "pulse"); [put(dec("runestone", 2), a, b, r, 1.1) for a, b, r in ((14.6, 4.6, -20), (19.4, 4.6, 20))]; [put(dec("crystals", k % 3), a, b, k * 50, 1.2) for k, (a, b) in enumerate(((22.4, 12.4), (11.8, 13.8), (23, 8)))]; [lamp(a, b, .7, 45, c, .3, 4, "pulse") for a, b, c in ((22.4, 12.4, (.6, .3, 1)), (11.8, 13.8, (.1, .8, 1)), (6, 7, (.2, .8, 1)), (27, 15, (.6, .3, 1)))]; sun(46, -50, 2.0, (.85, .85, 1), 3, (.45, .5, .95), .7)
@scene
def infraoscuridad():
    start(32, 20, 303); x, y = S.x, S.y; sd = np.min([blob(9, 7.5, 7.4, 5.4) * 4 - 4, blob(23.5, 8, 7.2, 5.6) * 4 - 4, blob(15, 16, 8, 3.2) * 4 - 4, dline([(-6, 9), (9, 8)]) - 1.4, dline([(23, 9), (38, 12)]) - 1.6, dline([(24, 10), (18, 16)]) - 1.6, dline([(8, 10), (12, 16)]) - 1.5], axis=0); rv = dline(curve([(20, -4), (22, 5), (17, 10), (20, 15), (18, 26)])) + noise(.5, 3, 1) * .4; cave(sd, L("rock_ground_02", .3, (.55, .55, .72), sat=.6), L("rock_face_03", .3, (.42, .42, .58), sat=.5, bump=2.4), extra=[L("mossy_rock", .3, (.4, .55, .65), sat=.8)], weights=[step(.45, .7, noise(.35, 4, 2) * .5 + .5)], floorz=-1.1 * step(1.7, .7, rv), wet=step(1.8, 1.2, rv), rough=.12); water(-.22, (.02, .10, .16), (.004, .014, .045), clear=.7, wave=.03, foam=.15, shore=.2, v=3); fl = step(-.4, -1.2, S.sd) * step(1.9, 2.5, rv); scatter(decs("giantMushroom", 3)[1:], spots(fl * .4, 2.5, 1), (.55, 1.3), 1); scatter(decs("glowShrooms", 2), spots(fl * .35, 1.3, 2), (.7, 1.5), 2); scatter(decs("stalagmite", 2), spots(step(-1.6, -.2, S.sd) * step(.3, -.1, S.sd) * .5, 1.0, 3), (.7, 1.8), 3)
    for k, (a, b) in enumerate(((5, 5.4), (11.6, 9.6), (26.6, 5.4), (27, 11), (12, 16.4), (23, 14.8 - 1))): put(dec("crystals", k % 2), a, b, k * 60, 1.5); lamp(a + .5, b + .5, 1.0, 95, [(.45, .2, 1), (.08, .7, 1)][k % 2], .35, 6, "pulse")
    put(dec("woodBridge", 0), 19.6, 7.6, 0, 1.3, z=.1); [put(dec("obelisk"), a, b, 0, 1.0) for a, b in ((24.4, 4.4), (28.8, 7.4))]; put(dec("nest"), 7.6, 6.2, 0, 1.2); [put(dec("web"), a, b, r, 2.2) for a, b, r in ((6, 11, 0), (28.8, 4.6, 90))]; dusk(.16)
@scene
def dragon():
    start(32, 20, 304); x, y = S.x, S.y; sd = np.min([blob(18, 10, 11, 7.4) * 5 - 5, dline([(-6, 12), (10, 11)]) - 2.1, blob(28, 16, 3.6, 2.8) * 4 - 4], axis=0); rv = np.minimum(dline(curve([(26, -4), (25, 3.4), (28.4, 8), (36, 9)])), dline(curve([(9.6, 26), (12, 17.6), (11, 15.4)]))) + noise(.5, 3, 1) * .3; cave(sd, L("rock_ground_02", .3, (.72, .6, .54)), L("rock_face_03", .3, (.58, .47, .42), bump=2.4), extra=[L("burned_ground_01", .3, (.6, .52, .5), sat=.5)], weights=[step(.4, .7, noise(.35, 4, 2) * .5 + .5)], floorz=-1.0 * step(1.2, .6, rv), rough=.12, h=2.8); lava(-.3, 1.8)
    gp = decs("goldPile", 2); R = random.Random(2); z0 = float(at(S.z, 18.4, 8.4))
    for k in range(150):
        t, q = k * 2.4, math.sqrt((k + .5) / 150) * 1.06; put(R.choice(gp), 18.4 + math.cos(t) * q * 3.8, 8.4 + math.sin(t) * q * 2.7, R.uniform(0, 360), R.uniform(.9, 1.5), z=z0 + max(0, 1.28 * math.sqrt(max(0, 1 - q * q)) - .46))
    O.rough(O.ball(18.4, -8.4, -.4, 3.2, gp[0].data.materials[0] if gp[0].data.materials else O.GOLD(), (1.2, .85, .4)), .4, .8, 3, 5); [put(asset("treasure_chest")[0], a, b, r, 1.1) for a, b, r in ((14.6, 7.6, -40), (22, 9.6, 50), (17, 11.4, 180), (20.6, 5.8, 10))]; [put(dec("throne") if k == 0 else dec("bust"), a, b, r, 1.1) for k, (a, b, r) in enumerate(((22.6, 6.8, 40), (15.6, 10.6, 0), (14.4, 9, 30)))]; put(dec("nest"), 24.4, 12.4, 0, 1.6); put(dec("giantSkeleton"), 13.4, 13.6, -14, .85); [put(dec("skullPile", k % 2), a, b, 0, .9) for k, (a, b) in enumerate(((9.6, 9), (21, 14.4), (27.4, 15.6)))]; [(put(dec("pillar") if k % 2 else dec("brokenColumn", 0), a, b, 0, 1.4), block(a, b, .5)) for k, (a, b) in enumerate(((11, 6.6), (14.6, 4.8), (21.4, 15.6), (17, 16)))]; [lamp(a, b, 1.6, p, (1, .55, .2), .2, 6) for a, b, p in ((18.4, 8.4, 260), (12, 10, 110), (23.4, 13, 110), (28, 16, 60))]; scatter(decs("stalagmite", 2), spots(step(-1.6, -.2, S.sd) * step(.3, -.1, S.sd) * .5, 1.1, 3), (.8, 2.0), 3); dusk(.10)
@scene
def astral():
    start(32, 20, 305); x, y = S.x, S.y; I = [(9, 8, 5.2, 3.8), (22.5, 12, 6.2, 4.2), (24, 3.4, 3.2, 1.9), (6, 16.6, 3.4, 2.1), (14.6, 16.6, 2.2, 1.5), (30, 6.8, 1.8, 1.4), (15.4, 3, 1.5, 1.1)]; d = np.max([1 - np.hypot((x - a) / rx, (y - b) / ry) for a, b, rx, ry in I], axis=0) * 3 + noise(.35, 4, 1) * .7; S.z = np.where(d > 0, .05 * d + noise(.8, 4, 2) * .05, d * 5); S.z = np.maximum(S.z, -7); terrain([L("rock_face_03", .28, (.55, .5, .75), sat=.5, bump=2.6), L("rock_tile_floor_02", .3, (.8, .78, 1.0), sat=.5, bump=1.4), L("leafy_grass", .3, (.5, .75, .85))], [step(.2, .6, d) * step(.35, .6, noise(.4, 4, 3) * .5 + .5), step(.3, .7, d) * step(.55, .75, noise(.5, 4, 4) * .5 + .5)], bump=.09)
    N = Nodes("vacio"); co = N.n("TexCoord", out=3); n1 = N.n("TexNoise", {"Vector": co, "Scale": .09, "Detail": 9.0, "Roughness": .62, "Distortion": 1.6}); r = N.t.nodes.new("ShaderNodeValToRGB"); e = r.color_ramp.elements; e[0].position = .38; e[0].color = (.003, .003, .014, 1); e[1].position = .78; e[1].color = (.75, .35, .75, 1); [setattr(e.new(p), "color", c) for p, c in ((.5, (.03, .02, .14, 1)), (.6, (.10, .10, .48, 1)), (.68, (.40, .10, .50, 1)))]; N.t.links.new(n1, r.inputs[0]); st = N.n("MapRange", {0: N.n("TexVoronoi", {"Vector": co, "Scale": 1.7}), 1: .05, 2: .015, 3: 0.0, 4: 6.0}); em = N.n("Emission", {0: N.n("VectorMath", [r.outputs[0], N.n("CombineXYZ", [st, st, st])], operation="ADD"), 1: .8}); N.t.links.new(em, N.out.inputs[0]); g = O.mesh([(-30, -50, -6.5), (64, -50, -6.5), (64, 30, -6.5), (-30, 30, -6.5)], [(0, 1, 2, 3)], N.m); S.cls["vacio"] = "r"
    put(dec("portal", 1), 9, 7.6, 0, 1.7); lamp(9, 7.6, .8, 170, (.55, .2, 1), .3, 6, "pulse"); put(dec("magicCircle", 2), 22.5, 12, 0, 1.6); lamp(22.5, 12, .6, 120, (.4, .3, 1), .3, 6, "pulse"); [(put(dec("pillar") if k % 2 else dec("brokenColumn", 0), 22.5 + math.cos(a) * 4, 12 + math.sin(a) * 2.7, 0, 1.1)) for k, a in enumerate(np.arange(.3, 6.4, .785))]; [put(dec("crystals", k % 2), a, b, k * 50, 1.5) for k, (a, b) in enumerate(((24.6, 3.2), (6, 16.4), (30, 6.8), (12.4, 9.6), (14.6, 16.6)))]; [lamp(a, b, .8, 70, (.35, .4, 1), .3, 4.5, "pulse") for a, b in ((24.6, 3.6), (6, 16), (14.6, 16.2))]; [put(dec("stoneBridge"), a, b, r, 1.0, z=.0) for a, b, r in ((14.9, 9.8, 18),)]; put(dec("obelisk"), 25.2, 3.4, 0, 1); sun(44, -50, 1.8, (.8, .8, 1), 2, (.35, .32, .85), .6)
@scene
def abisal():
    start(32, 20, 306); x, y = S.x, S.y; ru = step(8.4, 7.4, np.hypot((x - 16) * .8, y - 10) + noise(.4, 4, 1) * 1.6); S.z = noise(.2, 5, 2) * 1.1 * (1 - ru) + .25 * ru + np.sin(y * 7 + noise(.5, 3, 5) * 5) * .02 * (1 - ru); terrain([L("coast_sand_01", .3, (.8, .85, .8), val=1.25), L("rock_tile_floor_02", .26, (.8, .95, .92), sat=.6, bump=1.8), L("coral_ground_02", .35, (.9, .85, .85))], [ru * step(.25, .5, noise(.5, 4, 3) * .5 + .55), (1 - ru) * step(.5, .75, noise(.5, 4, 4) * .5 + .5)]); [(put(dec("pillar") if k % 4 else dec("brokenColumn", 0), 16 + math.cos(a) * 8.2, 10 + math.sin(a) * 6.2, 0, 1.3), block(16 + math.cos(a) * 8.2, 10 + math.sin(a) * 6.2, .42)) for k, a in enumerate(np.arange(0, 6.2, .449))]; put(dec("idol"), 16, 5.4, 0, 1.5); put(dec("altar"), 16, 9.4, 0, 1.7); put(dec("magicCircle", 0), 16, 9.6, 0, 1.7); lamp(16, 9.6, .7, 150, (.1, .7, 1), .3, 6, "pulse"); [(put(dec("crystals", 1), a, b, 0, 1.2), lamp(a, b, .9, 80, (.08, .8, .9), .3, 5, "pulse")) for a, b in ((10.4, 7), (21.6, 7), (11, 14), (21, 14))]; put(dec("fallenColumn"), 20, 12.4, 40, 1.4); put(asset("treasure_chest")[0], 17.6, 6.4, 20, 1.1)
    for nme, k, gap, sc, dn in (("coral", 4, 1.0, (.6, 1.4), .5), ("brainCoral", 2, 1.5, (.6, 1.5), .35), ("tubeSponge", 2, 1.6, (.7, 1.3), .35), ("kelp", 2, 1.3, (1, 2.2), .5), ("anemone", 2, 1.3, (.6, 1), .3)): scatter(decs(nme, k), spots(np.clip((1 - ru) + .04, 0, 1) * dn, gap, len(nme)), sc, len(nme))
    caust(); sun(60, -30, 2.6, (.3, .8, 1.0), 1, (.05, .24, .42), .75)

def bake(name, cache, out, scale, spp):
    from PIL import Image
    O.CACHE = cache; t = time.time(); tmp = os.path.join(cache, "_" + name); E[name](); t1 = time.time(); render(tmp, spp, scale); im = Image.open(tmp + ".png").convert("RGB"); im.save(os.path.join(out, name + ".webp"), quality=82, method=6)
    Image.open(tmp + "-m.png").convert("RGB").save(os.path.join(out, name + "-m.webp"), quality=60, method=6); th = im.copy(); th.thumbnail((360, 360), Image.LANCZOS); th.save(os.path.join(out, name + "-p.webp"), quality=78, method=6)
    json.dump(dict(id=name, cols=S.W, rows=S.H, walls=merge_flat(S.walls), doors=S.doors, windows=S.windows, lights=S.lights, fx=S.fx, sun=S.sun), open(os.path.join(out, name + ".json"), "w"), separators=(",", ":")); print("ok", name, f"montar {t1 - t:.0f}s, pintar {time.time() - t1:.0f}s", os.path.getsize(os.path.join(out, name + ".webp")) // 1024, "KB", flush=True)

if __name__ == "__main__":
    a = sys.argv[1:]; scale, spp = 1.0, 48
    if "--escala" in a: i = a.index("--escala"); scale = float(a[i + 1]); del a[i:i + 2]
    if "--muestras" in a: i = a.index("--muestras"); spp = int(a[i + 1]); del a[i:i + 2]
    cache, out = os.path.abspath(a[0]), os.path.abspath(a[1]); os.makedirs(out, exist_ok=True)
    for n in a[2:] or E:
        try: bake(n, cache, out, scale, spp)
        except Exception as e: import traceback; traceback.print_exc(); print("FALLO", n, repr(e), flush=True)
