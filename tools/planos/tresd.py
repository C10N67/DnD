"""Planos al azar en 3D, con muros de verdad: altura, sombras y luz. Para entrenar (entrenar.py).

    python -I tools/planos/tresd.py CACHE SALIDA SEMILLA CUÁNTOS

Usa el motor de los escenarios (tools/forja: bpy, scipy, contourpy) con plantas,
cuevas y aldeas inventadas, no los escenarios que trae la forja: esos quedan
para el examen. Cada plano deja su foto y un .json con los muros en casillas.
"""
import json,math,os,random,sys,time
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','forja'))
import escenas as e, mundo as m, objetos as O
from mundo import *
L,dec,asset=m.L,e.dec,m.asset
c=random.choice; u=random.uniform; ri=random.randint; hit=lambda p: random.random()<p
STONE=['rock_tile_floor_02','cobblestone_floor_04','rock_tile_floor','cobblestone_floor_08','large_grey_tiles','stone_floor','dirty_concrete','sandstone_blocks_05','marble_tiles','floor_tiles_06','terracotta_floor_tiles','patterned_cobblestone_02','stone_pathway']
EARTH=['brown_mud_dry','rocks_ground_02','rock_ground_02','brown_mud','brown_mud_rocks_01','rocks_ground_05','snow_02','red_dirt_mud_01','dry_ground_rocks']
GROUND=['sparse_grass','leafy_grass','forrest_ground_01','withered_grass','brown_mud_leaves_01','snow_02','coast_sand_01','aerial_grass_rock','cobblestone_floor_08','stony_dirt_path','grassy_cobblestone']
ROCK=['rock_face_03','rock_face_04','mossy_rock','rock_boulder_cracked','rock_boulder_dry','marble_cliff_04']
WALL=['castle_brick_07','plastered_stone_wall','rock_tile_floor_02','sandstone_blocks_05','marble_tiles','cobblestone_floor_04','concrete_moss']
ROOF=['clay_roof_tiles','clay_roof_tiles_02','roof_slates_02','roof_slates_03']
SMALL=['barrel','crate','sacks','basket','pot','bucket','books','candles','bones','amphora','skullPile','rubble','brazier','hayBale','ropeCoil']
BIG=['bookshelf','bench','altar','sarcophagus','statue','counter','cart','weaponRack','coffin','rug','magicCircle','pillar','squarePillar','trapdoor','stairsDown','spiralStairs','fireplace','alchemyTable','pew','fountain','well','goldPile','cage','bathtub','rack','lectern','anvil','spikeTrap']
TREE=['deadTree','fern','bigLeaves','rubble','log','stalagmite','crystals','glowShrooms','hayBale','stump']
def tone(): v=u(.5,1); w=u(-.1,.1); return (v*(1+w),v,v*(1-w))
def floor(kind=None): return e.WOODF(u(.6,1)) if (kind or hit(.4)) is True and hit(.7) else L(c(kind if isinstance(kind,list) else STONE),u(.28,.42),tone(),sat=u(.3,1))
def thing(names):
    n=c(names)
    try: return dec(n,ri(0,1) if n in ('crate','sacks','bones','bookshelf','fern','deadTree','rubble','candles') else 0)
    except Exception: return dec('barrel')
def fill(free,k,names,size=(.8,1.4)):
    for x,y in random.sample(free,min(len(free),k)): put(thing(names),x+u(.35,.65),y+u(.35,.65),c([0,90,180,270]) if hit(.7) else u(0,360),u(*size))

def building(W,H,rooms_apart):
    """letras por sala, y por dónde se pasa"""
    g={}; doors=[]; opens=[]; wins=[]; rects=[]
    if rooms_apart:
        for _ in range(60):
            w,h=ri(3,8),ri(3,7); x,y=ri(1,W-w-1),ri(1,H-h-1)
            if all(x+w+1<a or a+p+1<x or y+h+1<b or b+q+1<y for a,b,p,q in rects): rects.append((x,y,w,h))
        for i,(x,y,w,h) in enumerate(rects): g.update({(a,b):chr(65+i%26) for a in range(x,x+w) for b in range(y,y+h)})
        z=1 if hit(.75) else 2; rects.sort()
        for (x,y,w,h),(p,q,r,s) in zip(rects,rects[1:]):
            a,b,d,f=x+w//2,y+h//2,p+r//2,q+s//2; path=[(i,b+k) for k in range(z) for i in range(min(a,d),max(a,d)+z)]+[(d+k,j) for k in range(z) for j in range(min(b,f),max(b,f)+z)]
            for t in path:
                if 0<t[0]<W-1 and 0<t[1]<H-1: g.setdefault(t,'c')
    else:
        x0,y0=ri(1,4),ri(1,4); w,h=min(W-x0-2,ri(9,20)),min(H-y0-2,ri(7,15))
        def split(x,y,w,h):
            if (w<=4 and h<=4) or (w*h<34 and hit(.4)) or max(w,h)<5: rects.append((x,y,w,h)); return
            if w>=h: k=ri(2,w-2); split(x,y,k,h); split(x+k,y,w-k,h)
            else: k=ri(2,h-2); split(x,y,w,k); split(x,y+k,w,h-k)
        split(x0,y0,w,h)
        if len(rects)>3 and hit(.4): rects.pop(c([0,-1]))
        for i,(x,y,w,h) in enumerate(rects): g.update({(a,b):chr(65+i%26) for a in range(x,x+w) for b in range(y,y+h)})
    sides={}
    for (x,y),k in g.items():
        for a,b,d,o in ((x,y,'h',(x,y-1)),(x,y,'v',(x-1,y)),(x,y+1,'h',(x,y+1)),(x+1,y,'v',(x+1,y))):
            n=g.get(o)
            if n!=k: sides.setdefault((min(k,n or ' '),max(k,n or ' '),d),set()).add((a,b))
    for (k,n,d),s in sides.items():
        s=sorted(s)
        if k==' ':
            if not rooms_apart:
                for t in s:
                    if hit(.14): (doors if hit(.2) else wins).append((*t,d))
            continue
        for t in random.sample(s,min(len(s),2 if len(s)>7 and hit(.3) else 1)):
            if not hit(.12) or rooms_apart: (doors if hit(.7) else opens).append((*t,d))
    text='\n'+'\n'.join(''.join(g.get((x,y),' ') for x in range(W)) for y in range(H))
    return g,text,doors,opens,wins

def light(inside):
    if hit(.45 if inside else .85): sun(u(35,65),u(-180,180),u(2,5),(1,u(.88,1),u(.75,1)),u(.5,3),(.5,.68,1),u(.35,1)); return 0
    m.sun(0,0,0,sky=(u(.35,.6),u(.45,.65),u(.7,.95)),amb=u(.12,.6)) if hit(.6) else sun(50,u(-90,90),u(.2,.6),(.55,.68,1),2,(.3,.4,.7),u(.2,.6)); return 1

def planta(W,H,seed):
    apart=hit(.5); g,text,doors,opens,wins=building(W,H,apart)
    if hit(.75 if apart else .1): e.void()
    else: S.z=noise(.3,3,1)*.03-.06; terrain([L(c(GROUND),.3,tone()),L(c(GROUND),.3,tone())],[step(.45,.7,noise(.3,4,2)*.5+.5)]); S.z=np.zeros_like(S.z)
    wood=hit(.3); base=[floor(True if not apart else STONE) for _ in range(3)]; letters=set(g.values())
    plan(text,{k:c(base) for k in letters},c(WALL),tone(),'weathered_brown_planks' if wood else c(WALL),tone() if not wood else (.42,.3,.21),wood=wood,doors=doors,opens=opens,windows=wins,h=u(.7,2.1),t=u(.16,.55),sat=u(.3,.9))
    free=[p for p in g if g[p]!='c']; dark=light(True)
    for k in range(ri(0,3)):          # lo que parece muro y no lo es: alfombras largas, canales, tarimas
        x,y=c(free); v=hit(.5); n=0
        while g.get((x+(0 if v else n),y+(n if v else 0)))==g[(x,y)] and n<9: n+=1
        if n>2:
            w=u(.7,1.6); a,b=(x+.5,y+n/2) if v else (x+n/2,y+.5); s=(w,n) if v else (n,w); t=c(['rug','canal','step'])
            O.box(a,-b,.0,*s,.02 if t!='step' else u(.08,.2),O.mat(c(STONE) if t=='step' else None,.5,(u(.2,.6),u(.03,.3),u(.03,.2)) if t=='rug' else (.02,u(.05,.14),u(.05,.16)) if t=='canal' else tone(),.15 if t=='canal' else .9),bevel=.01)
    fill(free,len(free)//ri(7,30),SMALL); fill(free,len(free)//ri(14,50),BIG,(.9,1.5))
    for x,y in random.sample(free,min(len(free),max(2,len(free)//24)) if dark else 0): lamp(x+.5,y+.5,u(.8,1.8),u(40,130),c([(1,.6,.3),(1,.7,.45),(.6,.8,1),(.5,1,.7)]) if hit(.3) else (1,.62,.32))

def cueva(W,H,seed):
    p=[(u(2,W-2),u(2,H-2)) for _ in range(ri(2,6))]; sd=[blob(x,y,u(2.4,6.5),u(2,5))*4-4 for x,y in p]+[dline([a,b])-u(.7,1.6) for a,b in zip(p,p[1:])]
    if hit(.6): a=c(p); sd.append(dline([a,c([(-6,u(2,H-2)),(W+6,u(2,H-2)),(u(2,W-2),-6)])])-u(.8,1.7))
    sd=np.min(sd,axis=0); ex=dict(extra=[L(c(EARTH),.3,tone())],weights=[step(.4,.7,noise(.4,4,1)*.5+.5)]); lake=None
    if hit(.4): x,y=c(p); lake=blob(x,y,u(1.5,3),u(1.2,2.6))+noise(.5,3,1)*.25; ex['floorz']=-1.0*step(1.1,.4,lake)
    cave(sd,L(c(EARTH),.3,tone(),sat=u(.3,1)),L(c(ROCK),.3,tone(),sat=u(.3,1),bump=2.2),h=u(1.6,3),rough=u(.08,.2),steep=u(.5,1.1),**ex)
    if lake is not None: water(-.12,(.05,.30,.32),(.006,.05,.08),clear=.7,wave=.006,foam=.1,shore=.1,v=3)
    free=[(x,y) for x in range(W) for y in range(H) if at(S.sd,x+.5,y+.5)<-.7 and (lake is None or at(lake,x+.5,y+.5)>1.3)]; dark=light(True) or hit(.5)
    fill(free,len(free)//ri(6,24),TREE+SMALL,(.7,1.4)); fill(free,len(free)//60,BIG)
    for x,y in random.sample(free,min(len(free),max(2,len(free)//22)) if dark else 0): lamp(x+.5,y+.5,u(.8,1.5),u(40,140),c([(1,.6,.3),(1,.6,.3),(.1,.75,.9),(.5,.3,1)]))

def aldea(W,H,seed):
    S.z=noise(.2,3,1)*.12; path=dline([(-6,u(3,H-3)),(W/2+u(-4,4),H/2+u(-3,3)),(W+6,u(3,H-3))]); terrain([L(c(GROUND),.3,tone()),L(c(GROUND),.3,tone()),L(c(EARTH),.3,tone())],[step(.4,.7,noise(.3,4,2)*.5+.5),step(1.5,.8,path+noise(.8,3,3)*.4)]); got=[]
    straight=hit(.4)
    for _ in range(40):
        w,d=u(3.5,8),u(3,5.5); x,y=u(0,W),u(0,H); r=(w+d)/2*.8
        if len(got)<7 and all(math.hypot(x-a,y-b)>r+q for a,b,q in got) and at(path,x,y)>d/2+1: got.append((x,y,r)); house(x,y,w,d,c([0,90]) if straight else u(-40,130),u(1.4,3),c(ROOF),tone(),pitch=u(.5,1),over=u(.1,.4),seed=ri(0,999),chimney=hit(.7),sat=u(.4,1))
    free=[(x,y) for x in range(W) for y in range(H) if all(math.hypot(x+.5-a,y+.5-b)>q+.6 for a,b,q in got)]; light(False)
    fill(free,len(free)//ri(12,40),TREE+SMALL+['marketStall','cart','well','crops','fence'],(.8,1.6))
    for x,y in random.sample(free,min(len(free),ri(0,8))): put(c(asset('fir_sapling_medium',each=True)),x+.5,y+.5,u(0,360),u(.6,1.3))

if __name__=='__main__':
    cache,out,seed,n=os.path.abspath(sys.argv[1]),os.path.abspath(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4])
    os.makedirs(out,exist_ok=True); O.CACHE=cache; bpy=O.bpy
    for i in range(n):
        s=seed*10000+i; name=f'{out}/{s}'; random.seed(s); np.random.seed(s); t=time.time()
        if os.path.exists(name+'.json'): continue
        try:
            W,H=ri(20,28),ri(18,26); f=random.choices([planta,cueva,aldea],[5,3,2])[0]; start(W,H,s,px=20,cam=u(1.3,2.6)); bpy.context.scene.render.threads_mode='FIXED'; bpy.context.scene.render.threads=1
            f(W,H,s); t1=time.time(); render(name,14,1.0,mask=False,exposure=u(-.4,.5)); json.dump(dict(kind=f.__name__,cols=W,rows=H,walls=merge_flat(S.walls),doors=S.doors,windows=S.windows),open(name+'.json','w')); print(s,f.__name__,round(t1-t,1),round(time.time()-t1,1),flush=True)
        except Exception as x: print('FALLO',s,repr(x),flush=True)
