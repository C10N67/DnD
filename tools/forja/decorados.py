"""Los decorados de cada entorno, a tamaño real: una unidad es una casilla (1,5 m).

Los usan objetos.py, que los pinta sueltos para la biblioteca, y escenas.py,
que los coloca dentro de los escenarios."""
import math, random
import bpy
from mathutils import Matrix, Vector
import objetos as O
from objetos import mat, box, cyl, ball, torus, mesh, prism, tube, rough, ring, place, retone, model, WOOD, GRAIN, DARKW, STONE, IRON, GOLD, LINEN, CLOTH, SKIN

D = {}
def deco(cells, n=1, px=None, flat=False):
    def reg(f): D[f.__name__] = dict(f=f, n=n, cells=cells, px=px or int(min(768, max(200, cells * 190))), flat=flat); return f
    return reg
def direct(name, asset, cells, tilt=0, rot=0, n=1, px=None, pick=None, **tone):
    """Un modelo tal cual, o una de sus piezas si trae varias (n > 1)."""
    def f(i):
        o = model(asset, pick=pick)
        if n > 1: o = sorted(o, key=lambda q: q.name); keep = o[i % len(o)]; [bpy.data.objects.remove(q) for q in o if q is not keep]; o = [keep]
        if tone: retone(o, **tone)
        place(o, cells, cells, rot=rot, tilt=tilt)
    D[name] = dict(f=f, n=n, cells=cells, px=px or int(min(768, max(200, cells * 190))), flat=False)
def color(c, r=.6, metal=0.0, emit=0.0): return mat(None, tint=c, rough=r, metal=metal, emit=emit)
def leaf(c, sat=.6): return mat("leafy_grass", 2.5, c, .5, sat=sat)
def snowy(objs, amount=.5, white=(.86, .9, .96)):
    """Nieve en todo lo que mira hacia arriba."""
    for m in {s.material for o in objs for s in o.material_slots if s.material and s.material.node_tree}:
        t = m.node_tree; b = next((n for n in t.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not b or m.get("nieve"): continue
        m["nieve"] = 1; i = b.inputs["Base Color"]; g = t.nodes.new("ShaderNodeNewGeometry"); sp = t.nodes.new("ShaderNodeSeparateXYZ"); t.links.new(g.outputs["Normal"], sp.inputs[0]); nz = t.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 2.2; co = t.nodes.new("ShaderNodeTexCoord"); t.links.new(co.outputs["Object"], nz.inputs["Vector"])
        ad = t.nodes.new("ShaderNodeMath"); ad.operation = "MULTIPLY_ADD"; ad.inputs[1].default_value = .7; t.links.new(nz.outputs[0], ad.inputs[0]); ab = t.nodes.new("ShaderNodeMath"); ab.operation = "ABSOLUTE"; t.links.new(sp.outputs[2], ab.inputs[0]); t.links.new(ab.outputs[0], ad.inputs[2])
        r = t.nodes.new("ShaderNodeMapRange"); r.inputs[1].default_value = 1.15 - amount * .9; r.inputs[2].default_value = 1.35 - amount * .9; t.links.new(ad.outputs[0], r.inputs[0]); mx = t.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; a = [k for k in mx.inputs if k.enabled]; t.links.new(r.outputs[0], a[0])
        if i.links: t.links.new(i.links[0].from_socket, a[1])
        else: a[1].default_value = i.default_value
        a[2].default_value = (*white, 1); t.links.new(next(k for k in mx.outputs if k.enabled), i)
def tentacle(R, x, y, L, r, m, n=7, up=.3, turn=.5):
    a = R.uniform(0, 6.3); p = [(x, y, 0, r)]
    for k in range(1, n): a += R.uniform(-turn, turn); x += math.cos(a) * L / n; y += math.sin(a) * L / n; p.append((x, y, up * math.sin(k / n * 2.6), r * (1 - k / n * .8)))
    return tube(p, 1, m)

# ---------- Modelos tal cual ----------
for a in [
    # Árboles y plantas
    ("oak", "jacaranda_tree", 6.5, 0, 0, 1, 1000, None, dict(val=1.1, tint=(.8, 1.0, .6), sat=.9)), ("acacia", "searsia_burchellii", 2.8, 0, 0, 3, 640, None, dict(val=2.8, tint=(1.05, 1.0, .7))), ("windTree", "island_tree_03", 3.2, 0, 0, 1, 640, None, dict(val=1.15)),
    ("fir", "fir_sapling_medium", 3.0, 0, 0, 3, 640, None, dict(val=1.2)), ("firSmall", "fir_sapling", 1.2, 0, 0, 3), ("pineSmall", "pine_sapling_small", 1.2, 0, 0, 2), ("quiverTree", "quiver_tree_01", 1.8, 12), ("quiverSmall", "quiver_tree_02", 1.1, 8),
    ("tropicalPlant", "calathea_orbifolia_01", 1.0, 0, 0, 3), ("anthurium", "anthurium_botany_01", .9, 0, 0, 3), ("pachira", "pachira_aquatica_01", 1.5, 0, 0, 2), ("sorrel", "shrub_sorrel_01", .8, 0, 0, 2), ("nettle", "nettle_plant", .8, 0, 0, 2), ("succulent", "cheiridopsis_succulent", .7, 0, 0, 3), ("iceplant", "crystalline_iceplant", .8, 0, 0, 2),
    ("shrubDry", "wild_rooibos_bush", 1.2, 0, 0, 2, None, None, dict(val=5)), ("shrubLow", "shrub_03", 1.0, 0, 0, 3), ("shrubBloom", "shrub_04", .9, 0, 0, 3), ("stump", "tree_stump_01", 1.1), ("stumpOld", "tree_stump_02", 1.2), ("roots", "root_cluster_01", 2.2), ("rootsFlat", "pine_roots", 1.6), ("driftwood", "dead_quiver_trunk", 1.8), ("branches", "dry_branches_medium_01", 1.4), ("barkDebris", "bark_debris_01", 1.2), 
    # Rocas
    ("rockCoast", "coast_rocks_05", 1.8, 0, 0, 1, 512, None, dict(val=.85)), ("rockSlab", "coast_land_rocks_03", 4.0, 0, 0, 1, 700, None, dict(val=.8)), ("rockLedge", "coast_land_rocks_02", 4.5, 0, 0, 1, 700, None, dict(val=.8)), ("rockMossy", "rock_moss_set_01", 1.4, 0, 0, 4), ("rockMoon", "moon_rock_03", 1.0), ("rockTall", "rock_09", 1.3), ("cliffPiece", "namaqualand_cliff_01", 4.0, 20, 0, 1, 700), ("pebbles", "namaqualand_stones_01", 1.0),
    # Muebles
    ("armchair", "ArmChair_01", .75, 12), ("rockingChair", "Rockingchair_01", .75, 12), ("gothicCommode", "GothicCommode_01", .95, 26), ("nightstand", "ClassicNightstand_01", .45, 14), ("tableLong", "wooden_picnic_table", 1.6), ("tableOak", "WoodenTable_02", 1.3), ("tableRustic", "WoodenTable_03", 1.2), ("gothicTable", "gothic_coffee_table", .9), ("screen", "chinese_screen_panels", 1.3, 34), ("teaTable", "chinese_tea_table", .9), ("chineseCabinet", "chinese_cabinet", .9, 30), ("chineseChair", "chinese_armchair", .5, 10),
    ("dresser", "vintage_wooden_drawer_01", .8, 24), ("wardrobe", "painted_wooden_cabinet", .95, 30), ("shelfOld", "wooden_bookshelf_worn", 1.0, 36), ("clock", "vintage_grandfather_clock_01", .75, 60), ("mirror", "ornate_mirror_01", .7, 62), ("easel", "standing_chalkboard_01", .7, 40), ("stove", "barrel_stove", .9, 14), ("chest2", "wooden_crate_01", .8), ("barStool", "bar_chair_round_01", .34), 
    ("plantPot", "potted_plant_01", .8), ("plantPot2", "potted_plant_02", .8), ("plantPot4", "potted_plant_04", .7), ("planter", "planter_box_01", .9), ("vase", "antique_ceramic_vase_01", .35, 26), ("amphora", "ceramic_vase_02", .45, 40), ("vaseBrass", "brass_vase_01", .32, 24), ("clayPot", "planter_pot_clay", .4), ("wickerBox", "wicker_basket_02", .55), ("wateringCan", "watering_can_metal_01", .45, 10),
    # Objetos de mesa, armas y herramientas
    ("teaSet", "tea_set_01", .6), ("goblets", "brass_goblets", .5, 20), ("wine", "wine_bottles_01", .5, 40), ("chess", "chess_set", .55), ("cake", "strawberry_chocolate_cake", .4), ("encyclopedia", "book_encyclopedia_set_01", .55, 40), ("lute", "Ukulele_01", .7, 90), ("compass", "seadogs_compass", .4), ("apples", "food_apple_01", .3), ("woodPlate", "carved_wooden_plate", .45), ("cuttingBoard", "wooden_cutting_board", .5),
    ("dagger", "ornate_medieval_dagger", .5, 90), ("mace", "ornate_medieval_mace", .7, 90), ("warHammer", "ornate_war_hammer", .8, 90), ("axe", "wooden_axe", .7, 90, 90), ("sword", "antique_estoc", .9, 90, 90), ("katanas", "katana_stand_01", .8, 30), ("saber", "wooden_handle_saber", .8, 90, 90), ("pickaxe", "picke_dirty_01", .8, 90), ("spade", "rusted_spade_01", .8, 90), ("sledgehammer", "sledgehammer_01", .7, 90), ("saw", "handsaw_wood", .6, 90), 
    # Estatuas y adornos
    ("horseStatue", "horse_statue_01", .9, 34), ("lionHead", "lion_head", .7, 50), ("bullHead", "bull_head", .7, 50), ("horseHead", "horse_head", .6, 40), ("elephant", "carved_wooden_elephant", .5, 20), ("catStatue", "concrete_cat_statue", .5, 30), ("rayStatue", "bronze_ray_statue", .7, 10), ("sharkStatue", "bronze_shark_statue", .8, 14), ("seashell", "lambis_shell", .6, 10), ("candlestick", "wooden_candlestick", .35, 40), ("diyaLantern", "brass_diya_lantern", .35, 20), ("oilLamp", "vintage_oil_lamp", .35, 40), ("ironChandelier", "lantern_chandelier_01", 1.1), 
    # Exterior
    ("streetLamp", "street_lamp_01", 1.2, 60), ("ironGate", "large_iron_gate", 3.2, 66), ("castleDoor", "large_castle_door", 2.6, 66), ("woodenLadder", "wooden_ladder_02", 1.6, 88), ("shipPinnace", "ship_pinnace", 16, 0, 90, 1, 1400), ("shipDutch", "dutch_ship_medium", 12, 0, 90, 1, 1200),
]:
    n, asset, c, *r = a; r += [0, 0, 1, None, None, {}][len(r):]; direct(n, asset, c, r[0], r[1], r[2], r[3], r[4], **(r[5] or {}))

# ---------- Naturaleza ----------
@deco(1.5, 3, 384)
def saguaro(i):
    R = random.Random(i); g = [(.32, .46, .24), (.27, .42, .22)]; m = mat("leafy_grass", 1.2, (.55, .75, .5), .7, sat=.35)
    def arm(p, r):
        n = len(p); k = 14; v, f = [], []
        for b, q in enumerate(p):
            d = (Vector(p[min(n - 1, b + 1)]) - Vector(p[max(0, b - 1)])).normalized(); u = d.orthogonal().normalized(); w = d.cross(u); t = b / (n - 1); rr = r * (1 if t < .85 else math.sqrt(max(.02, 1 - ((t - .85) / .15) ** 2)))
            for a in range(k * 2): an = a / (k * 2) * 6.2832; q2 = rr * (1 if a % 2 else .8); v.append(tuple(Vector(q) + u * math.cos(an) * q2 + w * math.sin(an) * q2))
        f = [[b * 2 * k + a, b * 2 * k + (a + 1) % (2 * k), (b + 1) * 2 * k + (a + 1) % (2 * k), (b + 1) * 2 * k + a] for b in range(n - 1) for a in range(2 * k)] + [list(range((n - 1) * 2 * k, n * 2 * k))]; return mesh(v, f, m, smooth=True)
    g = [arm([(0, 0, z * .2) for z in range(13)], .2)]
    for k in range(2 + i): a = R.uniform(0, 6.3); h = R.uniform(.7, 1.2); c, s = math.cos(a), math.sin(a); g.append(arm([(0, 0, h), (c * .25, s * .25, h + .02), (c * .42, s * .42, h + .12)] + [(c * .46, s * .46, h + .3 + z * .16) for z in range(6)], .12))
    place(g, 1.4, 1.4, tilt=24)
@deco(.7, 2)
def barrelCactus(i):
    R = random.Random(i + 4); m = mat("leafy_grass", 2, (.55, .8, .5), .7, sat=.4); sp = color((.75, .62, .35))
    for x, y, r in ((0, 0, .26), (.2, .18, .13), (-.18, .2, .1))[: 3 - i]:
        n = 18; v, f = [], []
        for b in range(13):
            t = b / 12 * math.pi
            for a in range(n * 2): an = a / (n * 2) * 6.2832; q = r * (1 if a % 2 else .84) * math.sin(t); v.append((x + math.cos(an) * q, y + math.sin(an) * q, r * .85 - math.cos(t) * r * .85))
        f = [[b * 2 * n + a, b * 2 * n + (a + 1) % (2 * n), (b + 1) * 2 * n + (a + 1) % (2 * n), (b + 1) * 2 * n + a] for b in range(12) for a in range(2 * n)]; mesh(v, f, m, smooth=True)
        for a in range(n):
            for b in range(2, 7): an = (a + .5) / n * 6.2832; t = b / 13 * 1.7 + .1; p = Vector((math.cos(an) * math.sin(t), math.sin(an) * math.sin(t), math.cos(t) * .85)); q = Vector((x, y, r * .85)) + p * r; tube([tuple(q), tuple(q + p * .035)], .0025, sp)
        for k in range(6): a = k / 6 * 6.28; ball(x + math.cos(a) * r * .25, y + math.sin(a) * r * .25, r * 1.68, .03, color((.8, .12, .2)))
@deco(1.0, 2)
def agave(i):
    R = random.Random(i + 8); m = [leaf(c, .3) for c in ((.55, .78, .62), (.62, .84, .66), (.48, .7, .55))]
    for k in range(34):
        a = k * 2.39996; t = k / 34; L = .47 * (.45 + .55 * t); e = 1.2 * (1 - t) + .15; c, s = math.cos(a), math.sin(a); v = []
        for q in (0, .3, .6, .85, 1): w = .062 * (1 + .6 * q) * (1 - q ** 3) + .001; h = .05 + L * q * math.sin(e) * (1 - .3 * q); r = L * q * math.cos(e * .8); v += [(c * r - s * w, s * r + c * w, h + .02), (c * r, s * r, h), (c * r + s * w, s * r - c * w, h + .02)]
        mesh(v, [[b * 3 + j, b * 3 + j + 1, b * 3 + j + 4, b * 3 + j + 3] for b in range(4) for j in range(2)], R.choice(m), smooth=True)
def scaled(f, k, i):
    before = set(bpy.data.objects); f(i); bpy.context.view_layer.update()
    for o in set(bpy.data.objects) - before: o.matrix_world = Matrix.Scale(k, 4) @ o.matrix_world
@deco(4.0, 3, 700)
def junglePalm(i): scaled(O.P["palm"]["f"], 3.5, i)
@deco(1.8, 3)
def bigLeaves(i):
    R = random.Random(i + 11); m = [leaf(c, .8) for c in ((.35, .8, .3), (.45, .95, .36), (.28, .62, .26))]
    for k in range(17):
        a = k * 2.4 + R.uniform(-.2, .2); L = R.uniform(.45, .85); W = L * R.uniform(.26, .36); c, s = math.cos(a), math.sin(a); v, n = [], 10
        for q in range(n + 1): t = q / n; w = W * math.sin(math.pi * t ** .75) * (1 if q % 2 else .86); r = .08 + L * t; h = .15 + .55 * math.sin(t * 2.1) * L; v += [(c * r - s * w, s * r + c * w, h + w * .3), (c * r, s * r, h), (c * r + s * w, s * r - c * w, h + w * .3)]
        mesh(v, [[b * 3 + j, b * 3 + j + 1, b * 3 + j + 4, b * 3 + j + 3] for b in range(n) for j in range(2)], R.choice(m), smooth=True)
def crystal(R, x, y, h, r, m, lean=.5, base=0):
    a = R.uniform(0, 6.3); l = R.uniform(.1, lean); d = Vector((math.cos(a) * l, math.sin(a) * l, 1)).normalized(); u = d.orthogonal().normalized(); w = d.cross(u); p = Vector((x, y, base)); v = []
    for t, q in ((0, .8), (.72, 1), (1, .12)): v += [tuple(p + d * h * t + (u * math.cos(k * 1.0472) + w * math.sin(k * 1.0472)) * r * q) for k in range(6)]
    return mesh(v, [[b * 6 + k, b * 6 + (k + 1) % 6, (b + 1) * 6 + (k + 1) % 6, (b + 1) * 6 + k] for b in range(2) for k in range(6)] + [list(range(12, 18))], m, .006)
def gem(c, e=.5):
    k = ("gem", c, e)
    if k in O.mats: return O.mats[k]
    m = bpy.data.materials.new("gema"); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Roughness"].default_value = .12; b.inputs["Transmission Weight"].default_value = .55; b.inputs["Emission Color"].default_value = (*c, 1); b.inputs["Emission Strength"].default_value = e; O.mats[k] = m; return m
def cluster(R, m, n, h, r, spread, base=True):
    for k in range(n): t = R.uniform(0, 6.3); q = spread * math.sqrt(R.random()); f = 1.15 - q / spread * .75; crystal(R, math.cos(t) * q, math.sin(t) * q, h * f * R.uniform(.6, 1.1), r * f * R.uniform(.6, 1.1), m, .75)
    if base: [rough(ball(math.cos(a) * spread, math.sin(a) * spread, 0, spread * R.uniform(.3, .5), mat("rock_face_03", 1, (.45, .43, .42), sat=.4)), .08, .2, a + k) for k, a in enumerate(R.uniform(0, 6.3) for _ in range(6))]
@deco(1.4, 3, 384)
def crystals(i): R = random.Random(i + 40); cluster(R, gem([(.35, .12, .9), (.05, .55, .75), (.1, .8, .35)][i], .7), 15, .85, .1, .4)
@deco(1.6, 2, 384)
def iceSpikes(i): R = random.Random(i + 50); cluster(R, gem((.55, .82, .95), .12), 17, .9, .12, .5, False)
@deco(2.4, 2, 512)
def iceBlock(i):
    R = random.Random(i + 55); m = gem((.6, .85, .95), .05); pts = [(math.cos(a) * r * 1.05, math.sin(a) * r * .8) for a, r in ((k / 9 * 6.28 + R.uniform(-.2, .2), R.uniform(.75, 1.1)) for k in range(9))]; prism(pts, 0, .4, m, .05); prism([(x * .75 + .05, y * .7) for x, y in pts], .4, .25, m, .05); prism([(x * .98, y * .98) for x, y in pts], .39, .03, color((.9, .94, .98), .9), .02)
@deco(2.6, 3, 512)
def giantMushroom(i):
    R = random.Random(i + 60); c = [(.75, .1, .07), (.45, .16, .55), (.12, .42, .6)][i]
    for x, y, r, h in ((0, 0, .85, 1.5), (.75, .55, .42, .8), (-.7, .6, .32, .6), (.35, -.85, .28, .4)):
        tube([(x, y, 0, r * .28), (x + .04, y, h * .5, r * .17), (x, y, h, r * .2)], 1, SKIN((1.2, 1.1, .95))); v, f = [], []; n, m_ = 112, 18; ph = R.uniform(0, 6)
        for b in range(m_ + 1):
            t = b / m_ * 1.62
            for a in range(n): an = a / n * 6.2832; e = math.sin(t) ** 3; rib = abs(math.sin(an * 14 + ph)) ** .6; q = r * math.sin(t) * (1 + .018 * math.sin(an * 5 + ph) + .012 * math.sin(an * 11 + ph * 2) - .03 * (1 - rib) * e); v.append((x + math.cos(an) * q, y + math.sin(an) * q, h + r * (.5 * math.cos(t) - .09 * (1 - rib) * e + .012 * math.sin(an * 3 + t * 6 + ph))))
        mesh(v, [[b * n + a, b * n + (a + 1) % n, (b + 1) * n + (a + 1) % n, (b + 1) * n + a] for b in range(m_) for a in range(n)], mat("mossy_rock", 2.3, tuple(k * 2.3 for k in c), .6, sat=.6, bump=.6), smooth=True)
        for k in range(18): t = 1.45 * math.sqrt(R.random()); an = R.uniform(0, 6.3); ball(x + math.cos(an) * r * math.sin(t), y + math.sin(an) * r * math.sin(t), h + r * .5 * math.cos(t), r * R.uniform(.02, .075), color([(.92, .88, .78), (.9, .8, .6), (.55, .95, .95)][i], .7, 0, .0 if i < 2 else 1.6), (1, R.uniform(.6, 1), .28))
@deco(1.3, 2, 384)
def glowShrooms(i):
    R = random.Random(i + 70); c = [(.05, .75, .85), (.45, .15, 1.0)][i]
    for k in range(16): r = .5 * math.sqrt(R.random()); t = R.uniform(0, 6.3); x, y, h, q = math.cos(t) * r, math.sin(t) * r, R.uniform(.1, .5) * (1.2 - r), R.uniform(.05, .14); tube([(x, y, 0, q * .2), (x, y, h, q * .15)], 1, color((.6, .7, .75), .6, 0, .3)); o = ball(x, y, h, q, color(c, .4, 0, .7), (1, 1, .5)); ball(x, y, h + q * .33, q * .55, color(tuple(min(1, v + .35) for v in c), .4, 0, 1.1), (1, 1, .4))
# Arrecife
@deco(1.4, 4, 384)
def coral(i):
    R = random.Random(i + 80); c = [(.95, .25, .2), (.95, .55, .15), (.85, .3, .6), (.9, .82, .6)][i]; m = mat("rock_surface", 3, tuple(v * 2.2 for v in c), .8, sat=.1)
    def go(p, d, L, r, k):
        q = p + d * L; tube([(*p, r), (*((p + q) / 2 + Vector((R.uniform(-.02, .02), R.uniform(-.02, .02), 0))), r * .9), (*q, r * .75)], 1, m); ball(*q, r * .78, m)
        if k:
            for _ in range(R.choice([2, 2, 3])): go(q, (d + Vector((R.uniform(-.9, .9), R.uniform(-.9, .9), R.uniform(-.1, .5)))).normalized(), L * .74, r * .74, k - 1)
    for x, y, a in ring(6, .08, i): go(Vector((x, y, 0)), Vector((math.cos(a) * .8, math.sin(a) * .8, .7)).normalized(), .23, .045, 3)
@deco(1.2, 2, 384)
def brainCoral(i):
    R = random.Random(i); m = mat("rock_pitted_mossy", 2.2, [(1.6, 1.1, .5), (.7, 1.3, .9)][i], .8, sat=.4, bump=1.6)
    for x, y, r in ((0, 0, .42), (.38, .28, .2), (-.36, .3, .17)): o = rough(ball(x, y, .02, r, m, (1, 1, .7)), .06, .07, x + i, 2)
@deco(1.6, 2, 384)
def tableCoral(i):
    R = random.Random(i + 5); m = mat("rock_surface", 3, [(1.5, 1.3, .8), (1.0, .8, 1.5)][i], .85, sat=.2)
    for x, y, r, z in ((0, 0, .55, .3), (.45, .35, .32, .18), (-.45, .3, .28, .22), (.1, -.5, .25, .12)): cyl(x, y, 0, .06, z, m, .1); o = cyl(x, y, z, r, .05, m, r * 1.04, 48, .02); rough(o, .07, .12, x * 3 + i, 4)
@deco(1.0, 2)
def anemone(i):
    R = random.Random(i + 6); m = color([(.85, .5, .75), (.45, .8, .5)][i], .35, 0, .08); ball(0, 0, .05, .16, color((.5, .25, .35)), (1, 1, .7)); [tube([(math.cos(a) * r * .4, math.sin(a) * r * .4, .1, .022), (math.cos(a) * r, math.sin(a) * r, .28, .02), (math.cos(a + .3) * r * 1.6, math.sin(a + .3) * r * 1.6, .22, .012)], 1, m) for a, r in ((k * 2.4, .06 + .23 * math.sqrt(k / 70)) for k in range(70))]
@deco(1.2, 2)
def tubeSponge(i):
    R = random.Random(i + 7); c = [(.9, .7, .15), (.5, .25, .75)][i]; m = mat("rock_surface", 3, tuple(v * 2 for v in c), .9, sat=.1)
    for x, y, a in ring(7, .2, i): h = R.uniform(.35, .75); X, Y = x * 2.0, y * 2.0; tube([(x, y, 0, .08), (X, Y, h, .1)], 1, m); torus(X, Y, h, .085, .028, m); cyl(X, Y, h - .02, .075, .03, color((.05, .03, .04)))
@deco(1.6, 2, 384)
def kelp(i): R = random.Random(i + 9); [tentacle(R, R.uniform(-.1, .1), R.uniform(-.1, .1), R.uniform(.5, .95), .035, leaf(R.choice([(.5, .6, .15), (.4, .55, .2), (.6, .55, .15)]), .9), 9, .35, .6) for _ in range(20)]
@deco(.5, 2)
def starfish(i):
    m = mat("rock_surface", 5, [(2.2, .9, .3), (1.9, .4, .35)][i], .8, sat=.1); [tube([(0, 0, .04, .06), (math.cos(a) * .1, math.sin(a) * .1, .035, .045), (math.cos(a + .1) * .22, math.sin(a + .1) * .22, .015, .012)], 1, m) for a in (k * 1.2566 for k in range(5))]
@deco(1.0)
def giantClam(i):
    for s in (-1, 1):
        v, f, n = [], [], 40
        for b in range(9):
            for a in range(n + 1): t = a / n * math.pi; q = b / 8; w = 1 + .07 * math.sin(a * .95) * q; v.append((math.cos(t) * .46 * q * w, s * (.04 + math.sin(t) * .34 * q * w), .05 + .3 * q * (1 - .35 * q)))
        o = mesh(v, [[b * (n + 1) + a, b * (n + 1) + a + 1, (b + 1) * (n + 1) + a + 1, (b + 1) * (n + 1) + a] for b in range(8) for a in range(n)], mat("rock_surface", 2, (1.7, 1.6, 1.4), sat=.2), smooth=True)
    ball(0, 0, .16, .09, color((.95, .92, .88), .1)); tube([(-.4 + k * .05, .05 * math.sin(k * 1.9), .24, .035) for k in range(17)], 1, color((.2, .5, .75), .4))
# Volcán e infierno
@deco(1.8, 3, 384)
def lavaRock(i):
    o = rough(ball(0, 0, .1, .7, mat("rock_boulder_cracked", .8, (.3, .27, .27), sat=.3, bump=1.5), (1, .85, .6)), .5, .6, i * 3.1, 5); [rough(ball(math.cos(a) * .72, math.sin(a) * .62, 0, .2, mat("rock_boulder_cracked", .8, (.26, .24, .24), sat=.3)), .15, .3, a) for a in (i, i + 2.2, i + 4)]
    R = random.Random(i); [tentacle(R, R.uniform(-.3, .3), R.uniform(-.3, .3), .8, .02, color((1, .25, .03), .5, 0, 7), 8, .55, .9) for _ in range(5)]
@deco(2.0, 2, 420)
def basalt(i):
    R = random.Random(i + 3); m = [mat("rock_face_03", .8, (v, v, v * 1.05), sat=.2) for v in (.3, .36, .42)]
    for a in range(-4, 5):
        for b in range(-4, 5):
            x, y = a * .2 + b * .1, b * .1732
            if math.hypot(x, y) < .8 * R.uniform(.7, 1.1): prism([(x + math.cos(k * 1.0472 + .5236) * .113, y + math.sin(k * 1.0472 + .5236) * .113) for k in range(6)], 0, max(.08, (1 - math.hypot(x, y)) * 1.1 + R.uniform(-.2, .2)), R.choice(m), .012)
@deco(1.4, 2, 384)
def skullPile(i):
    R = random.Random(i); b = SKIN((1.15, 1.0, .8)); dk = color((.02, .015, .01)); n = 0
    for z, r, k in ((.08, .5, 15), (.22, .3, 8), (.36, .1, 3)):
        for x, y, a in ring(k, r, R.random()): x += R.uniform(-.05, .05); y += R.uniform(-.05, .05); f = R.uniform(0, 6.3); c, s = math.cos(f), math.sin(f); ball(x, y, z, .105, b, (1, 1, .85)); [ball(x + c * .085 - s * e * .038, y + s * .085 + c * e * .038, z + .03, .027, dk) for e in (-1, 1)]; o = box(x + c * .1, y + s * .1, z - .07, .06, .07, .05, b, rot=f, bevel=.015)
@deco(2.6, 1, 512)
def giantSkull(i):
    b = mat("rock_surface", .9, (1.25, 1.12, .92), .85, sat=.5); dk = color((.012, .01, .008)); rough(ball(0, .25, .55, .82, b, (.92, 1.12, .8)), .06, .5, 2); rough(box(0, -.72, .1, .85, .6, .5, b, bevel=.14), .05, .4, 3)
    for s in (-1, 1): ball(s * .33, -.52, .78, .24, dk, (1, .9, .8)); torus(s * .33, -.5, .8, .27, .07, b); tube([(s * .62, -.5, .45, .09), (s * .74, 0, .5, .07), (s * .7, .35, .55, .05)], 1, b); tube([(s * .5, .5, 1.0, .16), (s * .95, .75, 1.15, .12), (s * 1.2, .35, 1.1, .07), (s * 1.18, -.05, 1.05, .015)], 1, mat("rock_surface", 1, (.5, .42, .34), sat=.5))
    prism([(-.1, -.86), (.1, -.86), (0, -.62)], .6, .05, dk, 0); [tube([(-.33 + k * .094, -1.03, .4, .042), (-.33 + k * .094, -1.09, .2, .035), (-.33 + k * .094, -1.08, .02, .012)], 1, b) for k in range(8)]
@deco(6.0, 1, 900)
def giantSkeleton(i):
    b = mat("rock_surface", .9, (1.25, 1.12, .9), .85, sat=.5); sp = [(-2.4 + k * .3, .35 * math.sin(k * .35), .5 + .12 * math.sin(k * .4)) for k in range(17)]
    for k, p in enumerate(sp): rough(ball(*p, .15 * (1 - k * .03), b, (1.1, 1, 1)), .04, .1, k, 1); tube([p, (p[0] - .06, p[1], p[2] + .28)], .035, b)
    for k in range(2, 10):
        x, y, z = sp[k]; L = 1.15 * math.sin((k - .5) / 10 * 3.0) + .25
        for s in (-1, 1): tube([(x + .1 * t, y + s * L * math.sin(t * 1.0) , max(.02, z + .35 * math.sin(t * 1.5) - .28 * t * t), .06 * (1.1 - t * .4)) for t in (0, .3, .6, .9, 1.2, 1.5)], 1, b)
    hx = -2.95; rough(ball(hx + .1, 0, .5, .36, b, (1.1, .9, .75)), .05, .3); tube([(hx, 0, .5, .28), (hx - .45, 0, .4, .2), (hx - .75, 0, .32, .1)], 1, b)
    for s in (-1, 1): ball(hx + .02, s * .23, .66, .09, color((.01, .01, .01))); tube([(hx + .25, s * .22, .7, .07), (hx + .7, s * .5, .85, .04), (hx + 1.0, s * .55, .8, .01)], 1, b); tube([(-1.6, s * .3, .4, .08), (-1.5, s * 1.3, .25, .06), (-2.1, s * 1.9, .06, .05)], 1, b); [tube([(-2.1, s * 1.9, .06, .035), (-2.4, s * (1.75 + q * .16), .03, .02)], 1, b) for q in range(4)]; tube([(1.2, .2 + s * .2, .4, .08), (1.4, .2 + s * 1.0, .2, .06), (1.0, .2 + s * 1.5, .06, .05)], 1, b)
@deco(1.6)
def nest(i):
    R = random.Random(3); m = [GRAIN((.5, .37, .25)), GRAIN((.35, .26, .18)), WOOD(2, (.6, .48, .35))]
    for k in range(150): a = R.uniform(0, 6.3); r = R.uniform(.45, .7); z = .3 * math.exp(-((r - .58) / .1) ** 2) * R.random(); L = R.uniform(.2, .45); t = a + 1.57 + R.uniform(-.5, .5); x, y = math.cos(a) * r, math.sin(a) * r; tube([(x - math.cos(t) * L / 2, y - math.sin(t) * L / 2, z), (x, y, z + .03), (x + math.cos(t) * L / 2, y + math.sin(t) * L / 2, z)], R.uniform(.008, .018), R.choice(m))
    cyl(0, 0, 0, .5, .04, mat("dry_decay_leaves", 1.5, (.8, .7, .6))); [ball(x, y, .16, .15, mat("rock_surface", 4, (1.5, .5, .4) if k else (1.2, 1.0, .6), .4, sat=.3), (.85, 1.15, .9)) for k, (x, y, a) in enumerate(ring(4, .19))]

# ---------- Campamento, pueblo y granja ----------
def cloth(pts, m, sag=0.0, n=10):
    """Una lona entre cuatro esquinas, algo combada."""
    A, B, C, E = (Vector(p) for p in pts); v = [tuple(A.lerp(B, a / n).lerp(E.lerp(C, a / n), b / n) + Vector((0, 0, -sag * math.sin(a / n * math.pi) * math.sin(b / n * math.pi) + .01 * math.sin(a * 2.1 + b)))) for b in range(n + 1) for a in range(n + 1)]
    o = mesh(v, [[b * (n + 1) + a, b * (n + 1) + a + 1, (b + 1) * (n + 1) + a + 1, (b + 1) * (n + 1) + a] for b in range(n) for a in range(n)], m, smooth=True); s = o.modifiers.new("s", "SOLIDIFY"); s.thickness = .015; return o
@deco(2.6, 3, 512)
def tent(i):
    c = LINEN([(.95, .85, .66), (.5, .56, .42), (.75, .42, .34)][i], 1.6); w, h, L = .95, 1.05, 1.15
    for s in (-1, 1): cloth([(-L, s * w, 0), (L, s * w, 0), (L, 0, h), (-L, 0, h)], c, .07); [tube([(x, s * w, .03), (x * 1.08, s * (w + .25), 0)], .008, LINEN((.6, .5, .35))) for x in (-L, 0, L)]
    mesh([(-L, -w, 0), (-L, w, 0), (-L, 0, h)], [[0, 1, 2]], c); mesh([(L, -w, 0), (L, -.25, 0), (L, 0, h)], [[0, 1, 2]], c); mesh([(L + .02, w, 0), (L + .35, .75, 0), (L, 0, h)], [[0, 1, 2]], c); tube([(-L - .1, 0, h + .02), (L + .1, 0, h + .02)], .025, GRAIN()); [tube([(x, 0, 0), (x, 0, h + .12)], .025, GRAIN()) for x in (-L, L)]
@deco(3.4, 3, 640)
def pavilion(i):
    a, b = [((1.5, .2, .18), (1.6, 1.45, 1.15)), ((.2, .4, 1.0), (1.5, 1.35, 1.1)), ((1.4, 1.0, .35), (.45, .2, .5))][i]; n = 16; R_ = 1.5
    for k in range(n):
        t0, t1 = k / n * 6.2832, (k + 1) / n * 6.2832; v, m = [], 6
        for q in range(m + 1): r = R_ * q / m; h = 1.9 - .95 * (q / m) ** .8; v += [(math.cos(t0) * r, math.sin(t0) * r, h), (math.cos((t0 + t1) / 2) * r * .985, math.sin((t0 + t1) / 2) * r * .985, h - .04 * q / m), (math.cos(t1) * r, math.sin(t1) * r, h)]
        c = LINEN(a if k % 2 else b, 1.6); mesh(v, [[q * 3 + j, q * 3 + j + 1, q * 3 + j + 4, q * 3 + j + 3] for q in range(m) for j in range(2)], c, smooth=True); mesh([(math.cos(t0) * R_, math.sin(t0) * R_, .95), (math.cos(t1) * R_, math.sin(t1) * R_, .95), (math.cos(t1) * R_ * 1.03, math.sin(t1) * R_ * 1.03, 0), (math.cos(t0) * R_ * 1.03, math.sin(t0) * R_ * 1.03, 0)], [[0, 1, 2, 3]], c); tube([(math.cos(t0) * R_, math.sin(t0) * R_, .95), (math.cos(t0) * R_ * 1.12, math.sin(t0) * R_ * 1.12, 0)], .008, LINEN((.6, .5, .35)))
    tube([(0, 0, 1.8), (0, 0, 2.4)], .03, GRAIN()); ball(0, 0, 2.0, .07, GOLD()); cloth([(0, 0, 2.1), (.5, .12, 2.1), (.5, .12, 2.35), (0, 0, 2.38)], LINEN(a))
@deco(2.2, 4, 460)
def marketStall(i):
    a = [(1.5, .22, .18), (.25, .5, 1.1), (.35, .85, .35), (1.6, 1.05, .25)][i]; b = (1.6, 1.5, 1.25); n = 9; R = random.Random(i); w = .95
    for k in range(n): x0, x1 = -w + k * 2 * w / n, -w + (k + 1) * 2 * w / n; cloth([(x0, .72, 1.35), (x1, .72, 1.35), (x1, -.28, 1.0), (x0, -.28, 1.0)], LINEN(a if k % 2 else b, 2), .03, 5); mesh([(x0, -.28, 1.0), (x1, -.28, 1.0), ((x0 + x1) / 2, -.34, .84)], [[0, 1, 2]], LINEN(a if k % 2 else b, 2))
    for x in (-w + .04, w - .04): tube([(x, .7, 0), (x, .7, 1.36)], .03, GRAIN()); tube([(x, -.26, 0), (x, -.26, 1.0)], .03, GRAIN())
    for k in range(3): box(0, -.85 + k * .19, .5, 1.85, .18, .03, WOOD(1, (.7, .52, .37)))
    for x in (-.85, .85): box(x, -.66, 0, .06, .5, .5, GRAIN())
    cs = [[(.8, .12, .08), (.85, .5, .1), (.35, .55, .12)], [(.75, .75, .8), (.55, .6, .65)], [(.35, .6, .2), (.6, .25, .5), (.85, .7, .2)], [(.75, .5, .25), (.85, .65, .4)]][i]
    for q in range(4): cx = -.68 + q * .45; box(cx, -.66, .53, .38, .42, .05, GRAIN((.45, .33, .23))); c = R.choice(cs); [ball(cx + R.uniform(-.14, .14), -.66 + R.uniform(-.16, .16), .6 + R.uniform(0, .05), R.uniform(.035, .055), mat("rock_surface", 5, tuple(v * 1.9 for v in c), .5, sat=.1)) for _ in range(26)]
@deco(2.8, 1, 512)
def coveredWagon(i):
    w = WOOD(1, (.58, .42, .3)); box(-.1, 0, .45, 1.9, .95, .06, w); c = LINEN((1.0, .93, .78), 1.4); n = 12; v = []
    for a in range(9):
        for b in range(n + 1): t = b / n * math.pi; x = -1.05 + a / 8 * 1.9; k = 1 + .025 * (a % 2); v.append((x, math.cos(t) * .52 * k, .7 + math.sin(t) * .62 * k))
    mesh(v, [[a * (n + 1) + b, a * (n + 1) + b + 1, (a + 1) * (n + 1) + b + 1, (a + 1) * (n + 1) + b] for a in range(8) for b in range(n)], c, smooth=True)
    for s in (-1, 1):
        box(-.1, s * .47, .5, 1.95, .05, .22, w)
        for x, r in ((-.7, .36), (.55, .3)): torus(x, s * .58, r, r, .035, GRAIN(), (1.57, 0, 0)); cyl(x, s * .58, r, .06, .12, GRAIN(), rot=(1.57, 0, 0)); [tube([(x, s * .58, r), (x + math.cos(a) * r, s * .58, r + math.sin(a) * r)], .016, GRAIN()) for a in (k * .785 for k in range(8))]
    for s in (-1, 1): tube([(.8, s * .12, .45), (1.4, s * .2, .35)], .025, GRAIN())
    box(.92, 0, .72, .22, .85, .05, w)
@deco(.9)
def signpost(i):
    g = [tube([(0, 0, 0), (.01, 0, 1.25)], .04, GRAIN())]; w = WOOD(1.4, (.72, .55, .4))
    for z, a, L in ((1.05, .2, .62), (.85, 2.8, .55), (.65, -.6, .5)): o = prism([(0, -.075), (L - .1, -.075), (L, 0), (L - .1, .075), (0, .075)], 0, .03, w); o.matrix_world = Matrix.Translation((0, 0, z)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(1.1, 4, "X"); g.append(o)
@deco(2.0, 2, 420)
def fence(i):
    R = random.Random(i + 2); w = lambda: WOOD(1, (R.uniform(.5, .66), .46, .34)); [tube([(x, 0, 0), (x + R.uniform(-.02, .02), 0, .62)], .045, w()) for x in (-.95, 0, .95)]
    for z in (.25, .47):
        for k in range(2): box(-.48 + k * .96, R.uniform(-.02, .02), z, 1.02, .05, .08, w(), rot=R.uniform(-.02, .02)) if not (i and k and z > .3) else box(.42, -.18, .02, .9, .05, .08, w(), rot=.4)
@deco(2.0, 2, 420)
def dryWall(i):
    R = random.Random(i + 4)
    for k in range(120 if not i else 80): x = R.uniform(-.95, .95 if not i else .3); h = R.choice([0, .12, .24, .36]); rough(ball(x, R.uniform(-.13, .13) * (1.2 - h), h, R.uniform(.08, .15), STONE((R.uniform(.4, .62),) * 3), (1.2, .9, .7)), .05, .1, k, 1)
    if i: [rough(ball(R.uniform(.3, 1), R.uniform(-.3, .3), 0, R.uniform(.06, .13), STONE((.5,) * 3)), .05, .1, k, 1) for k in range(22)]
@deco(2.2, 2, 460)
def hedge(i): R = random.Random(i); src = [o for o in O.split("searsia_lucida")][:4]; retone(src, val=1.3, tint=(.8, 1.1, .7)); _strew(R, src, [(-.95 + k * .19, R.uniform(-.08, .08), .55) for k in range(11)])
def _strew(R, src, pts):
    for x, y, s in pts: o = R.choice(src).copy(); bpy.context.collection.objects.link(o); place([o], s, s, at=(x, y, 0), rot=R.uniform(0, 360))
    for q in src: bpy.data.objects.remove(q)
@deco(3.0, 3, 600)
def crops(i):
    R = random.Random(i); s = mat("farm_soil", .5, (.75, .68, .6)); [rough(ball(0, y, -.02, 1, s, (1.4, .17, .1)), .05, .12, y, 2) for y in (-1.1, -.55, 0, .55, 1.1)]; box(0, 0, -.05, 2.9, 2.8, .05, s)
    for y in (-1.1, -.55, 0, .55, 1.1):
        for k in range(10):
            x = -1.28 + k * .28 + R.uniform(-.03, .03)
            if i == 0:
                for q in range(13): a = q * 2.4; r = .02 + q * .008; o = ball(x + math.cos(a) * r, y + math.sin(a) * r, .12 + .06 * (1 - q / 13), .055 + q * .002, leaf((.6, .95, .55), .5), (1, 1, .35))
            elif i == 1: [tube([(x + R.uniform(-.06, .06), y + R.uniform(-.06, .06), 0, .006), (x + R.uniform(-.1, .1), y + R.uniform(-.1, .1), .5, .02)], 1, mat("thatch_roof_angled", 2, (1.6, 1.25, .6))) for _ in range(22)]
            else: [ball(x + R.uniform(-.09, .09), y + R.uniform(-.09, .09), .1, R.uniform(.03, .05), leaf((.5, .85, .35), .8), (1.4, 1, .4)) for _ in range(8)]; k % 3 or rough(ball(x, y + .08, .1, .11, mat("rock_surface", 3, (2.2, .95, .2), .5, sat=.1), (1, 1, .8)), .02, .1)
@deco(1.0)
def scarecrow(i): g = [tube([(0, 0, 0), (0, 0, 1.3)], .03, GRAIN()), tube([(-.42, 0, .95), (.42, 0, .95)], .025, GRAIN()), ball(0, 0, 1.25, .13, LINEN((.9, .75, .5))), cyl(0, 0, 1.33, .24, .02, mat("thatch_roof_angled", 2, (1.3, 1.0, .5))), cyl(0, 0, 1.34, .13, .14, mat("thatch_roof_angled", 2, (1.3, 1.0, .5)), .09), box(0, 0, .5, .3, .14, .5, CLOTH((.5, .6, 1.0)), bevel=.05), box(-.27, 0, .9, .3, .1, .1, CLOTH((.5, .6, 1.0)), bevel=.03), box(.27, 0, .9, .3, .1, .1, CLOTH((.5, .6, 1.0)), bevel=.03)]; place(g, .95, .95, tilt=52)
@deco(1.4)
def trough(i): w = WOOD(1, (.55, .42, .31)); box(0, 0, 0, 1.25, .45, .08, w); [box(0, s * .2, .05, 1.25, .05, .28, w) for s in (-1, 1)]; [box(s * .6, 0, .05, .05, .45, .28, w) for s in (-1, 1)]; box(0, 0, .2, 1.18, .36, .02, color((.05, .14, .16), .05))
@deco(1.4)
def pillory(i): w = WOOD(1, (.5, .37, .26)); g = [box(x, 0, 0, .1, .1, 1.05, w) for x in (-.5, .5)] + [box(0, 0, .72, 1.1, .08, .16, w), box(0, 0, .89, 1.1, .08, .16, w)] + [cyl(x, 0, .88, r, .1, color((.015, .012, .01)), rot=(1.57, 0, 0)) for x, r in ((0, .085), (-.27, .045), (.27, .045))]; place(g, 1.1, 1.1, tilt=48); box(0, -.3, 0, 1.2, .8, .05, WOOD(1, (.45, .34, .25)))
@deco(2.4, 1, 460)
def gallows(i):
    w = lambda k=0: WOOD(1 + k * .02, (.52 + .06 * (k % 2), .39, .28)); [box(-.95 + k * .19, 0, .5, .18, 1.5, .05, w(k)) for k in range(11)]; [box(x, y, 0, .09, .09, .5, w()) for x in (-.9, .9) for y in (-.65, .65)]; box(-.75, .55, .5, .12, .12, 1.7, w()); box(-.1, .55, 2.1, 1.45, .1, .1, w()); tube([(-.7, .55, 1.6), (-.3, .55, 2.1)], .035, w()); tube([(.4, .55, 2.1), (.4, .4, 1.6), (.4, .2, 1.3)], .015, LINEN((.8, .65, .42), 4)); torus(.4, .12, 1.25, .1, .015, LINEN((.8, .65, .42), 4)); [box(1.15 + k * .16, 0, 0, .15, .6, .4 - k * .13, w(k)) for k in range(3)]; box(.4, .1, .556, .42, .42, .012, WOOD(1, (.3, .22, .16)))
@deco(3.0, 2, 600)
def woodBridge(i):
    R = random.Random(i); [box(-1.42 + k * .149, R.uniform(-.02, .02), .1, .135, 1.25 + R.uniform(-.05, .05), .05, WOOD(1 + k * .01, (R.uniform(.5, .68), .47, .35)), rot=R.uniform(-.02, .02)) for k in range(20) if not (i and R.random() < .2)]
    for s in (-1, 1): box(0, s * .5, 0, 3, .1, .1, GRAIN()); [tube([(x, s * .62, 0), (x, s * .62, .6)], .035, GRAIN()) for x in (-1.4, -.47, .47, 1.4)]; tube([(-1.45 + k * .29, s * .62, .56 - (.06 * math.sin(k / 10 * 9.42) ** 2 if i else 0)) for k in range(11)], .028, GRAIN() if not i else LINEN((.75, .6, .4), 4))
@deco(3.2, 1, 600)
def stoneBridge(i):
    R = random.Random(1)
    for k in range(16):
        x = -1.5 + k * .2; z = .28 * math.cos(x / 1.6 * 1.5); [box(x, -.52 + j * .26, z - .2, .19, .25, .25, STONE((R.uniform(.45, .62),) * 3), bevel=.02, tilt=(0, .28 * math.sin(x))) for j in range(5)]; [box(x, s * .72, z - .2, .19, .17, .5, STONE((R.uniform(.5, .66),) * 3), bevel=.02) for s in (-1, 1)]

# ---------- Templo, magia y ruinas ----------
@deco(1.0, 2)
def brokenColumn(i):
    s = STONE((.72, .7, .64)); box(0, 0, 0, .8, .8, .1, s, bevel=.03); h = [.55, .3][i]; n = 80; pts = [(math.cos(k / n * 6.2832) * (.3 - .02 * (k % 4 in (1, 2))), math.sin(k / n * 6.2832) * (.3 - .02 * (k % 4 in (1, 2)))) for k in range(n)]; o = prism(pts, .1, h, s, 0); c = rough(ball(.05, .02, .1 + h, .29, s, (1, 1, .35)), .16, .14, i, 3)
    R = random.Random(i); [rough(ball(R.uniform(-.5, .5), R.uniform(-.5, .5), .02, R.uniform(.03, .1), s), .05, .08, k, 1) for k in range(12)]
@deco(2.0, 1, 420)
def fallenColumn(i):
    s = STONE((.72, .7, .64)); n = 64
    for k, (x, y, a, L) in enumerate(((-.6, 0, .1, .6), (.1, .06, .02, .55), (.72, -.05, -.25, .45))): pts = [(math.cos(q / n * 6.2832) * (.25 - .018 * (q % 4 in (1, 2))), math.sin(q / n * 6.2832) * (.25 - .018 * (q % 4 in (1, 2)))) for q in range(n)]; o = prism(pts, -L / 2, L, s, .01); o.matrix_world = Matrix.Translation((x, y, .24)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(1.5708, 4, "Y")
@deco(1.3, 3)
def runestone(i):
    R = random.Random(i + 1); c = [(.1, .7, 1), (1, .3, .08), (.3, 1, .35)][i]; s = mat("rock_pitted_mossy", .9, (.75, .75, .72), sat=.5); pts = [(-.34, 0), (.36, 0), (.33, .8), (.12, 1.12), (-.2, 1.02), (-.36, .62)]; T = Matrix.Rotation(math.radians(38), 4, "X"); o = prism(pts, 0, .2, s, .05); o.matrix_world = T; rough(o, .035, .2, i, 4); g = [o]
    for k in range(5):
        x, y = (-.13 if k % 2 else .1), .15 + k * .17; p = [(x + R.uniform(-.09, .09), y + R.uniform(-.06, .06)) for _ in range(4)]; q = tube([(*a, .225) for a in p], .013, color(c, .5, 0, 5)); q.matrix_world = T; g.append(q)
    place(g, 1.1, 1.1)
@deco(1.4, 1)
def obelisk(i): s = mat("sandstone_blocks_05", .8, (1.0, .92, .78)); g = [box(0, 0, 0, .9, .9, .18, s, bevel=.02), box(0, 0, .18, .72, .72, .14, s, bevel=.02), mesh([(-.26, -.26, .32), (.26, -.26, .32), (.26, .26, .32), (-.26, .26, .32), (-.16, -.16, 2.3), (.16, -.16, 2.3), (.16, .16, 2.3), (-.16, .16, 2.3), (0, 0, 2.6)], [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 8), (5, 6, 8), (6, 7, 8), (7, 4, 8)], s, .01)]; place(g, 1.3, 1.3, tilt=26)
@deco(1.4, 2)
def menhir(i): o = rough(prism([(-.32, -.2), (.3, -.24), (.36, .16), (-.26, .24)], 0, 1.7, mat("lichen_rock", .7, (.85, .85, .82), sat=.7), .08), .12, .5, i * 2 + 1, 4); place([o], 1.0, 1.3, tilt=34)
@deco(2.0, 1, 460)
def idol(i):
    s = mat("mossy_rock", .8, (.8, .8, .75), sat=.7); dk = color((.02, .02, .02)); g = [box(0, 0, 0, 1.2, .9, .25, s, bevel=.05), box(0, 0, .25, .95, .7, 1.15, s, bevel=.12), box(0, -.36, 1.02, .8, .14, .12, s, bevel=.04), box(0, -.42, .72, .2, .2, .32, s, bevel=.05), box(0, 0, 1.4, 1.1, .8, .18, s, bevel=.04), box(0, 0, 1.58, .8, .6, .14, s, bevel=.04)] + [ball(x, -.36, .95, .09, color((1, .45, .05), .4, 0, 4)) for x in (-.23, .23)] + [box(0, -.36, .42, .55, .05, .16, dk, bevel=.02)] + [box(-.2 + k * .133, -.37, .5, .07, .05, .09, s, bevel=.01) for k in range(4)] + [box(x, 0, .5, .16, .5, .5, s, bevel=.05) for x in (-.56, .56)]
    [rough(o, .025, .25, k, 3) for k, o in enumerate(g[:6])]; place(g, 1.7, 1.8, tilt=48)
@deco(3.0, 3, 640)
def magicCircle(i):
    c = [(.15, .55, 1), (1, .12, .08), (.55, .2, 1)][i]; m = color(c, .5, 0, 4); R = random.Random(i); [torus(0, 0, .01, r, t, m) for r, t in ((1.4, .016), (1.28, .009), (.92, .014), (.5, .01))]; k = [6, 5, 8][i]; st = [2, 2, 3][i]; p = [(math.cos(a / k * 6.2832 + 1.57) * .92, math.sin(a / k * 6.2832 + 1.57) * .92, .01) for a in range(k)]; [tube([p[a], p[(a + st) % k]], .011, m) for a in range(k)]
    for x, y, a in ring(22, 1.34): q = [(R.uniform(-.045, .045), R.uniform(-.045, .045)) for _ in range(4)]; tube([(x + u, y + v, .012) for u, v in q], .007, m)
    for x, y, a in ring(k, 1.1, 1.57): torus(x, y, .01, .09, .008, m); ball(x, y, .02, .025, color((1, .9, .7), .5, 0, 5))
@deco(2.0, 2, 460)
def portal(i):
    c = [(.2, .4, 1), (.75, .15, 1)][i]; n = 18; R = random.Random(4); g = [prism([(math.cos(t) * .72, math.sin(t) * .72), (math.cos(t + .3) * .72, math.sin(t + .3) * .72), (math.cos(t + .3) * .97, math.sin(t + .3) * .97), (math.cos(t) * .97, math.sin(t) * .97)], 0, .28 + R.uniform(-.03, .03), STONE((R.uniform(.42, .56),) * 3), .025) for t in (k / n * 6.2832 for k in range(n))]
    for k in range(5): tube([(math.cos(k * 1.257 + t * .5) * (.7 - t * .1), math.sin(k * 1.257 + t * .5) * (.7 - t * .1), .1, .05 * (1 - t / 7.2)) for t in range(7)], 1, color(tuple(min(1, v + .25) for v in c), .5, 0, 3))
    cyl(0, 0, .02, .71, .05, color(c, .3, 0, .9), bevel=0); ball(0, 0, .08, .1, color((1, 1, 1), .5, 0, 4), (1, 1, .4)); [ball(x, y, .3, .05, color(c, .3, 0, 5)) for x, y, a in ring(6, .845)]
@deco(.8)
def crystalBall(i): place(model("side_table_01"), .62, .62); h = O.bbox([o for o in bpy.data.objects if o.type == "MESH"])[1][2]; cyl(0, 0, h, .12, .06, GOLD(), .09); ball(0, 0, h + .2, .16, gem((.45, .55, .95), .5))
@deco(1.3)
def orrery(i):
    g = GOLD(); cyl(0, 0, 0, .3, .08, DARKW()); tube([(0, 0, .08), (0, 0, .5)], .03, g); ball(0, 0, .55, .11, color((1, .65, .15), .4, 0, 2.5))
    for k, (r, a, s, c) in enumerate(((.22, .5, .03, (.6, .5, .45)), (.34, 2.2, .045, (.2, .45, .75)), (.46, 4.1, .04, (.75, .3, .2)), (.6, 5.4, .065, (.75, .6, .4)))): torus(0, 0, .5 + k * .02, r, .007, g); ball(math.cos(a) * r, math.sin(a) * r, .55, s, color(c, .4)); tube([(0, 0, .46), (math.cos(a) * r, math.sin(a) * r, .5)], .008, g)
@deco(1.3)
def alchemyTable(i):
    w = WOOD(1, (.5, .36, .25)); [box(0, -.24 + k * .16, .5, 1.25, .155, .04, w) for k in range(4)]; [box(x, y, 0, .07, .07, .5, w) for x in (-.55, .55) for y in (-.25, .22)]; R = random.Random(2)
    for x, y, r, c in ((-.45, .1, .07, (.1, .8, .3)), (-.25, .15, .05, (.8, .1, .5)), (-.1, .05, .085, (.1, .4, .9)), (.35, .15, .06, (.9, .6, .05)), (.5, 0, .045, (.6, .1, .8))): ball(x, y, .54 + r, r, gem(c, .5)); cyl(x, y, .54 + r * 1.7, r * .3, r * 1.1, gem((.7, .8, .85), .05)); torus(x, y, .54 + r * 2.8, r * .36, .006, gem((.7, .8, .85), .05))
    box(.12, -.1, .54, .3, .22, .012, mat("rock_surface", 4, (1.6, 1.4, 1.05), sat=.3), rot=.2, bevel=0); [box(.12, -.17 + k * .028, .553, .22, .006, .002, color((.1, .07, .05)), rot=.2, bevel=0) for k in range(6)]; box(-.38, -.15, .54, .2, .26, .06, mat("brown_leather", 3, (.9, .3, .2)), rot=-.3); cyl(.45, -.16, .54, .03, .08, color((.85, .78, .6))); ball(.45, -.16, .65, .014, color((1, .6, .15), .5, 0, 9))
@deco(.8)
def lectern(i): w = DARKW(); cyl(0, 0, 0, .2, .05, w); tube([(0, 0, 0), (0, 0, .7)], .045, w); T = Matrix.Translation((0, 0, .75)) @ Matrix.Rotation(.45, 4, "X"); [setattr(o, "matrix_world", T @ o.matrix_world) for o in (box(0, 0, 0, .6, .45, .03, w), box(-.13, 0, .03, .25, .34, .04, mat("rock_surface", 4, (1.7, 1.5, 1.15), sat=.3), tilt=(0, .08)), box(.13, 0, .03, .25, .34, .04, mat("rock_surface", 4, (1.7, 1.5, 1.15), sat=.3), tilt=(0, -.08)), *[box(s * .13, -.12 + k * .035, .078, .18, .008, .002, color((.12, .08, .06)), bevel=0) for s in (-1, 1) for k in range(8)])]
@deco(1.0, 2)
def candles(i): R = random.Random(i); [(cyl(x, y, 0, r, h, color((.88, .8, .62), .5, 0, .06), r * .95), cyl(x, y, 0, r * 1.5, .012, color((.85, .76, .56), .5)), ball(x, y, h + .02, .017, color((1, .6, .15), .5, 0, 12), (1, 1, 2))) for x, y, r, h in ((R.uniform(-.35, .35), R.uniform(-.35, .35), R.uniform(.025, .055), R.uniform(.05, .3)) for _ in range(11))]
@deco(1.6)
def pew(i): w = WOOD(1, (.48, .34, .24)); box(0, -.05, .28, 1.5, .34, .05, w); box(0, .17, .28, 1.5, .05, .42, w, tilt=(-.15, 0)); [box(x, 0, 0, .07, .5, .5, w) for x in (-.72, .72)]
@deco(1.2)
def gong(i): g = [box(x, 0, 0, .08, .08, 1.2, DARKW()) for x in (-.5, .5)] + [box(0, 0, 1.15, 1.25, .09, .09, DARKW()), cyl(0, 0, .62, .4, .05, GOLD(), rot=(1.57, 0, 0)), torus(0, -.03, .62, .36, .02, GOLD(), (1.57, 0, 0)), ball(0, -.03, .62, .1, GOLD(), (1, .4, 1))]; place(g, 1.1, 1.1, tilt=55)

# ---------- Prisión, trampas y mazmorra ----------
@deco(2.0, 1, 420)
def portcullis(i): m = IRON((.2, .19, .18)); g = [box(-.85 + k * .17, 0, .06, .045, .045, 1.25, m) for k in range(11)] + [box(0, 0, .2 + k * .26, 1.8, .05, .05, m) for k in range(5)] + [cyl(-.85 + k * .17, 0, 0, .001, .08, m, .03, 6) for k in range(11)]; place(g, 1.9, 1.4, tilt=66)
@deco(1.0)
def shackles(i):
    m = IRON((.3, .29, .28)); box(0, .42, 0, .5, .08, .1, IRON((.2, .2, .2)))
    for s in (-1, 1): [torus(s * .16 + s * .03 * k, .34 - k * .07, .03, .032, .009, m, ((k % 2) * 1.57, 0, 0), (1, 1.5, 1)) for k in range(7)]; torus(s * .4, -.2, .04, .09, .022, m)
@deco(2.0, 1, 420)
def rack(i): w = WOOD(1, (.46, .33, .24)); [box(0, -.3 + k * .15, .35, 1.7, .14, .05, w) for k in range(5)]; [box(x, y, 0, .1, .1, .4, w) for x in (-.75, .75) for y in (-.32, .32)]; [(cyl(x, 0, .5, .08, .95, GRAIN(), rot=(1.57, 0, 0)), [tube([(x, y, .5), (x + .12 * s, y, .68)], .02, GRAIN()) for y in (-.5, .5) for s in (-1, 1)]) for x in (-.82, .82)]; [tube([(s * .8, y, .55), (s * .45, y * .7, .43)], .013, LINEN((.8, .65, .42), 4)) for s in (-1, 1) for y in (-.18, .18)]; [torus(s * .43, y * .7, .42, .05, .012, IRON()) for s in (-1, 1) for y in (-.18, .18)]
@deco(1.0)
def ironMaiden(i): m = mat("rusty_metal_04", 1.2, (.32, .3, .29), .5, .6, sat=.4); g = [cyl(0, 0, 0, .34, 1.2, m, .3), ball(0, 0, 1.25, .26, m), torus(0, 0, .3, .34, .02, IRON()), torus(0, 0, .9, .32, .02, IRON()), box(0, -.33, .1, .02, .04, 1.05, color((.01, .01, .01)))] + [ball(x, -.23, 1.3, .035, color((.01, .01, .01))) for x in (-.08, .08)]; place(g, .9, .95, tilt=50)
@deco(1.0)
def spikeTrap(i): m = mat(None, tint=(.55, .55, .57), rough=.35, metal=1); box(0, 0, -.02, .96, .96, .02, color((.03, .03, .03))); [box(s * .47 if a else 0, 0 if a else s * .47, 0, .06 if a else 1.0, 1.0 if a else .06, .05, STONE()) for s in (-1, 1) for a in (0, 1)]; [(cyl(-.33 + x * .165, -.33 + y * .165, 0, .035, .45, m, .001, 12), torus(-.33 + x * .165, -.33 + y * .165, 0, .05, .012, IRON())) for x in range(5) for y in range(5)]
@deco(.5)
def lever(i): box(0, 0, 0, .4, .3, .06, IRON((.25, .24, .23))); box(0, 0, .06, .26, .05, .012, color((.01, .01, .01))); tube([(0, 0, .06), (.12, 0, .4)], .022, IRON((.4, .4, .4))); ball(.13, 0, .42, .05, color((.6, .06, .04), .4))
@deco(1.0)
def pressurePlate(i): box(0, 0, 0, .9, .9, .03, STONE((.3, .29, .27)), bevel=.01); box(0, 0, .03, .74, .74, .03, STONE((.6, .58, .54)), bevel=.02); torus(0, 0, .062, .2, .012, STONE((.35, .33, .3))); [box(x, y, .06, .07, .07, .008, STONE((.35, .33, .3))) for x, y, a in ring(4, .29, .785)]
@deco(1.6, 2, 384)
def goldPile(i):
    R = random.Random(i); g = [mat(None, tint=c, rough=.28, metal=1) for c in ((.75, .5, .13), (.6, .38, .09), (.85, .62, .2))]; rough(ball(0, 0, -.05, .62, g[1], (1, .9, .42)), .1, .3, i, 3)
    for k in range(420): a = R.uniform(0, 6.3); r = .72 * math.sqrt(R.random()); z = .22 * max(0, 1 - (r / .66) ** 2); o = cyl(math.cos(a) * r, math.sin(a) * r * .9, z + .01, .032, .008, R.choice(g), v=12, bevel=0); o.rotation_euler = (R.uniform(-.6, .6), R.uniform(-.6, .6), 0)
    for k in range(9): a = R.uniform(0, 6.3); r = R.uniform(0, .5); crystal(R, math.cos(a) * r, math.sin(a) * r, .1, .045, gem(R.choice([(.8, .03, .08), (.05, .6, .2), (.05, .15, .85), (.7, .8, .9)]), .15), .9, .22 * (1 - (r / .66) ** 2))
    cyl(.2, .1, .15, .07, .14, g[2], .1); tube([(-.3, -.1, .16), (-.05, .28, .26)], .02, g[0])
# ---------- Mina, forja y taller ----------
def rail(pts):
    [box(x, y, 0, .1, .62, .04, WOOD(1, (.42, .32, .24)), rot=a) for x, y, a in pts[1::2]]
    for s in (-1, 1): tube([(x - math.sin(a) * s * .22, y + math.cos(a) * s * .22, .07) for x, y, a in pts], .02, mat("rusty_metal_04", 2, (.5, .45, .42), .4, .8))
@deco(2.0, 1, 420)
def rails(i): rail([(-1 + k * .125, 0, 0) for k in range(17)])
@deco(2.0, 1, 420)
def railsCurve(i): rail([(-1 + math.sin(t), -math.cos(t), t) for t in (k / 14 * 1.5708 for k in range(15))])
@deco(1.2, 2)
def mineCart(i):
    m = mat("rusty_metal_04", 1.3, (.45, .4, .37), .55, .6, sat=.7); v = [(-.42, -.24, .15), (.42, -.24, .15), (.42, .24, .15), (-.42, .24, .15), (-.52, -.33, .6), (.52, -.33, .6), (.52, .33, .6), (-.52, .33, .6)]; o = mesh(v, [(0, 1, 2, 3), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], m); q = o.modifiers.new("s", "SOLIDIFY"); q.thickness = .03; tube([(-.52, -.33, .61), (.52, -.33, .61), (.52, .33, .61), (-.52, .33, .61)], .022, IRON((.3, .28, .26)), True); [torus(x, y, .1, .09, .03, IRON(), (1.57, 0, 0)) for x in (-.28, .28) for y in (-.24, .24)]
    R = random.Random(i); [rough(ball(R.uniform(-.4, .4), R.uniform(-.22, .22), .48 + R.uniform(0, .1), R.uniform(.07, .13), STONE((.32, .3, .29)) if (i or R.random() < .5) else GOLD()), .06, .08, k, 1) for k in range(34)]
@deco(1.4, 2)
def oreVein(i): R = random.Random(i); [rough(ball(R.uniform(-.4, .4), R.uniform(-.4, .4), .05, R.uniform(.2, .35), mat("rock_face_03", 1, (.5, .47, .45), sat=.4)), .14, .25, k + i * 9) for k in range(8)]; [crystal(R, R.uniform(-.4, .4), R.uniform(-.4, .4), .2, .05, GOLD() if not i else gem((.1, .5, .95), .4), .9, .2) for k in range(26)]
@deco(2.4, 1, 460)
def mineBeam(i): w = GRAIN((.5, .38, .28)); [box(x, 0, 0, .2, .2, 1.35, w, bevel=.02) for x in (-1.05, 1.05)]; box(0, 0, 1.35, 2.35, .24, .2, w, bevel=.02); [tube([(s * 1.05, 0, .95), (s * .65, 0, 1.38)], .05, w) for s in (-1, 1)]
@deco(2.0, 1, 460)
def forge(i):
    R = random.Random(3); [box(-.7 + x * .28, -.42 + y * .28, 0, .27, .27, .5, STONE((R.uniform(.32, .5),) * 3), bevel=.02) for x in range(6) for y in range(4) if x in (0, 5) or y in (0, 3)]; box(0, 0, 0, 1.2, .7, .4, mat("burned_ground_01", 1, (.4, .36, .33))); [rough(ball(R.uniform(-.5, .5), R.uniform(-.25, .25), .42, R.uniform(.03, .06), color((1, .22, .03), .6, 0, 3) if R.random() < .55 else mat("burned_ground_01", 2, (.4, .35, .3))), .02, .04, k, 1) for k in range(90)]; box(.2, .1, .5, .55, .05, .03, color((1, .4, .08), .5, 0, 5), rot=.5); box(0, .52, .2, 1.1, .18, 1.0, STONE((.36, .34, .32)), bevel=.03)
    b = mat("brown_leather", 2, (.7, .5, .35)); prism([(.95, .2), (.95, -.35), (.8, -.08)], .3, .2, b)
@deco(1.0)
def grindstone(i): w = GRAIN(); [box(x, y, 0, .06, .06, .5, w) for x in (-.3, .3) for y in (-.16, .16)]; [box(0, y, .46, .8, .06, .06, w) for y in (-.16, .16)]; cyl(0, 0, .5, .32, .13, STONE((.6, .58, .55)), rot=(1.57, 0, 0), bevel=.02); tube([(0, .18, .5), (0, .3, .5), (.14, .3, .6)], .015, IRON())
@deco(1.3)
def loom(i): w = WOOD(1, (.55, .4, .29)); g = [box(x, 0, 0, .08, .08, 1.1, w) for x in (-.5, .5)] + [box(0, 0, z, 1.1, .08, .08, w) for z in (.12, 1.05)] + [tube([(-.42 + k * .035, 0, .18), (-.42 + k * .035, 0, 1.06)], .004, LINEN((1, .9, .7))) for k in range(25)] + [box(0, -.01, .2 + k * .08, .86, .02, .078, CLOTH([(1.4, .3, .25), (1.5, 1.2, .6), (.3, .45, .9)][k % 3]), bevel=0) for k in range(5)]; place(g, 1.2, 1.2, tilt=42)
@deco(1.5)
def bathtub(i): v = [(math.cos(a) * r * 1.35, math.sin(a) * r, z) for z, r in ((0, .3), (.4, .42)) for a in (k / 24 * 6.2832 for k in range(24))]; o = mesh(v, [[k, (k + 1) % 24, 24 + (k + 1) % 24, 24 + k] for k in range(24)] + [list(range(24))], WOOD(1.2, (.6, .44, .32))); q = o.modifiers.new("s", "SOLIDIFY"); q.thickness = .04; [torus(0, 0, z, r, .012, IRON(), s=(1.35, 1, 1)) for z, r in ((.12, .34), (.34, .41))]; cyl(0, 0, .3, .385, .02, color((.35, .55, .58), .05)).scale = (1.35, 1, 1)
# ---------- Mar ----------
@deco(1.4)
def anchor(i): m = mat("rusty_metal_04", 1.4, (.5, .42, .37), .6, .5); tube([(0, .55, .06), (0, -.45, .06)], .05, m); tube([(math.cos(a) * .48, -.05 + math.sin(a) * .45, .06, .05) for a in (3.34 + k * .22 for k in range(14))], 1, m); [prism([(s * .55, .05), (s * .36, -.12), (s * .5, -.2)], .03, .07, m, .01) for s in (-1, 1)]; tube([(-.3, .42, .1), (.3, .42, .1)], .04, GRAIN()); torus(0, .62, .07, .08, .02, m)
@deco(1.4)
def fishNet(i):
    R = random.Random(1); m = LINEN((.75, .62, .42), 4); f = lambda x, y: (x + .06 * math.sin(y * 5), y + .06 * math.sin(x * 4), .05 + .06 * math.sin(x * 6) * math.sin(y * 5)); [tube([f(-.6 + k * .1, -.5 + j * .1) for j in range(11)], .005, m) for k in range(13)]; [tube([f(-.6 + j * .1, -.5 + k * .1) for j in range(13)], .005, m) for k in range(11)]; [ball(*f(-.6 + k * .2, s * .5), .04, GRAIN((.8, .45, .25))) for k in range(7) for s in (-1, 1)]
@deco(1.0)
def crabTrap(i): w = WOOD(1.3, (.55, .43, .32)); [box(0, -.24 + k * .12, .4, .8, .05, .025, w) for k in range(5)]; [box(x, 0, 0, .05, .52, .4, w) for x in (-.38, 0, .38)]; [box(0, s * .26, z, .8, .025, .05, w) for s in (-1, 1) for z in (.05, .18, .3)]; tube([(.38, 0, .4), (.45, .25, .1), (.2, .42, .02), (-.1, .4, .02)], .014, LINEN((.8, .65, .42), 4))
@deco(3.0, 1, 600)
def wreck(i):
    w = WOOD(1, (.42, .36, .3)); R = random.Random(2); tube([(-1.4, 0, .05, .09), (0, .05, .1, .09), (1.4, -.05, .05, .07)], 1, w)
    for k in range(9):
        x = -1.2 + k * .3; L = .85 * math.sin((k + 1.2) / 10.4 * 3.14)
        for s in (-1, 1): q = R.uniform(.5, 1); tube([(x, s * L * t, .05 + .55 * t * t * q, .045) for t in (0, .25, .5, .75, 1 * q)], 1, w)
    for k in range(9): s = R.choice([-1, 1]); box(R.uniform(-.9, .9), s * R.uniform(.35, .75), R.uniform(.1, .35), R.uniform(.5, 1.1), .12, .03, w, rot=R.uniform(-.15, .15), tilt=(s * .5, 0))
@deco(3.0, 2, 600)
def pier(i): R = random.Random(i + 9); [box(-1.42 + k * .19, 0, .3, .175, 1.5 + R.uniform(-.06, .06), .05, WOOD(1 + k * .01, (R.uniform(.48, .64), .46, .36)), rot=R.uniform(-.015, .015)) for k in range(16) if not (i and R.random() < .18)]; [cyl(x, y, -.3, .08, .95, GRAIN((.4, .32, .25))) for x in (-1.35, 0, 1.35) for y in (-.72, .72)]
