"""Planos inventados con sus muros conocidos, para entrenar (entrenar.py).

Mazmorras, cuevas, casas, ruinas y exteriores, en tinta o con foto; con muros
finos, gruesos o sin línea, cuadrícula o no, y muchas cosas que NO son muro
pero lo parecen: tablas, alfombras, escaleras, canales, muelles, sombras.
    python -I tools/planos/planos.py TEXTURAS salida.jpg   una muestra, con los muros en rojo
"""
import numpy as np, cv2, glob, json, os, random, math, re, sys
# píxeles por casilla del lienzo
S=32
TEX={'floor':[],'wall':[],'terrain':[],'other':[]}
def load(tex,root):
    """las texturas y los decorados de la forja, con las casillas que ocupa cada uno"""
    for f in sorted(glob.glob(os.path.join(tex,'*.jpg'))): TEX[os.path.basename(f).split('-')[0]].append(cv2.imread(f))
    global SPR,META; SPR=[]
    META={k:{'s':float(v)} for k,v in re.findall(r'(\w+): \["[^"]*", \d+, ([\d.]+)',open(os.path.join(root,'public/js/forja-props.js'),encoding='utf8').read())}
    for f in sorted(glob.glob(os.path.join(root,'public/forja/*.webp'))):
        k=os.path.basename(f)[:-5].split('-')[0]; im=cv2.imread(f,cv2.IMREAD_UNCHANGED)
        if im is not None and im.shape[2]==4: SPR.append((k,cv2.resize(im,(96,96),interpolation=cv2.INTER_AREA))); META.setdefault(k,{'s':None})
rnd=random.random
def U(a,b): return a+(b-a)*rnd()
def chance(p): return rnd()<p
def noise(h,w,scale,oct=3):
    o=np.zeros((h,w),np.float32); a=1.;t=0
    for i in range(oct):
        n=np.random.rand(max(2,int(h/scale)+2),max(2,int(w/scale)+2)).astype(np.float32)
        o+=a*cv2.resize(n,(w,h),interpolation=cv2.INTER_CUBIC); t+=a; a*=.5; scale=max(2,scale/2)
    return o/t
def rcol(lo=0,hi=255): return np.array([U(lo,hi) for _ in range(3)],np.float32)
def tone(lo,hi,sat=.35):
    v=U(lo,hi); return np.clip(np.array([v*(1+U(-sat,sat)) for _ in range(3)],np.float32),0,255)
def texture(h,w,kinds,rng=(20,235)):
    """una superficie: foto, planchas, losas, ruido o color liso"""
    q=rnd()
    if q<.62:
        t=random.choice(TEX[random.choice(kinds)]); k=U(.35,1.6)*S/32; t=cv2.resize(t,None,fx=k,fy=k,interpolation=cv2.INTER_AREA if k<1 else cv2.INTER_LINEAR)
        if chance(.5): t=np.rot90(t,random.randint(1,3))
        t=np.tile(t,(h//t.shape[0]+2,w//t.shape[1]+2,1)); y,x=random.randrange(t.shape[0]-h),random.randrange(t.shape[1]-w); o=t[y:y+h,x:x+w].astype(np.float32)
        if chance(.7):
            m=o.mean((0,1)); o=(o-m)*U(.3,1.3)+m*(1-.6)+tone(*rng)*.6
    elif q<.78:
        o=np.ones((h,w,3),np.float32)*tone(*rng); o*=(.75+.5*noise(h,w,U(6,60)))[...,None]
        # planchas o losas dibujadas
        a=int(U(.18,1.05)*S); b=int(U(1,4)*S) if chance(.6) else a; ln=tone(*rng)*U(.3,.8); th=random.choice([1,1,2])
        if chance(.5): 
            for i,y in enumerate(range(0,h,a)):
                o[y:y+a]*=U(.88,1.1); cv2.line(o,(0,y),(w,y),ln.tolist(),th)
                for x in range(random.randrange(b),w,b): cv2.line(o,(x,y),(x,y+a),ln.tolist(),th)
        else:
            for i,x in enumerate(range(0,w,a)):
                o[:,x:x+a]*=U(.88,1.1); cv2.line(o,(x,0),(x,h),ln.tolist(),th)
                for y in range(random.randrange(b),h,b): cv2.line(o,(x,y),(x+a,y),ln.tolist(),th)
    elif q<.9:
        c1,c2=tone(*rng),tone(*rng); n=np.clip(noise(h,w,U(8,90))*2-.5,0,1)[...,None]; o=c1*n+c2*(1-n)*.4+c1*(1-n)*.6
    else: o=np.ones((h,w,3),np.float32)*tone(*rng)
    return np.clip(o,0,255)
# ---------- trazados ----------
class Plan: pass
def poly_mask(h,w,pts): m=np.zeros((h,w),np.uint8); cv2.fillPoly(m,[np.round(np.array(pts)*S).astype(np.int32)],1); return m
def blob(cx,cy,rx,ry,rough=.25,n=40):
    ph=[(U(0,6.28),random.randint(2,9),U(.2,1)) for _ in range(5)]
    return [(cx+rx*math.cos(t)*(1+rough*sum(a*math.sin(k*t+p) for p,k,a in ph)/2.5),cy+ry*math.sin(t)*(1+rough*sum(a*math.sin(k*t+p) for p,k,a in ph)/2.5)) for t in np.linspace(0,2*math.pi,n,endpoint=False)]
def room_pts(x,y,w,h):
    q=rnd()
    if q<.62: return [(x,y),(x+w,y),(x+w,y+h),(x,y+h)]
    if q<.76: # círculo u óvalo
        return [(x+w/2+w/2*math.cos(t),y+h/2+h/2*math.sin(t)) for t in np.linspace(0,2*math.pi,48,endpoint=False)]
    if q<.9: # esquinas cortadas
        c=min(random.choice([1,1,2,.5]),w/2,h/2); return [(x+c,y),(x+w-c,y),(x+w,y+c),(x+w,y+h-c),(x+w-c,y+h),(x+c,y+h),(x,y+h-c),(x,y+c)]
    return blob(x+w/2,y+h/2,w/2,h/2,U(.1,.3))
def dungeon(C,Rw):
    p=Plan(); H,W=Rw*S,C*S; m=np.zeros((H,W),np.uint8); rooms=[]; p.doors=[]; p.windows=[]; p.lines=[]
    lo,hi=random.choice([(2,5),(3,8),(4,10)]); gap=random.choice([1,1,1,2]); half=chance(.12)*.5
    for _ in range(90):
        w,h=random.randint(lo,hi),random.randint(lo,hi); x,y=random.randint(-3,C-1),random.randint(-3,Rw-1)
        if any(x<r[0]+r[2]+gap and x+w+gap>r[0] and y<r[1]+r[3]+gap and y+h+gap>r[1] for r in rooms): continue
        rooms.append((x,y,w,h)); m|=poly_mask(H,W,[(a+half,b+half) for a,b in room_pts(x,y,w,h)])
        if len(rooms)>random.randint(6,16): break
    base=m.copy(); cw=random.choice([1,1,1,1,2,2,3]); cand=[]
    order=list(range(len(rooms))); random.shuffle(order)
    for i,j in zip(order,order[1:]+([order[0]] if chance(.5) else [])):
        a,b=rooms[i],rooms[j]; ax,ay=a[0]+a[2]//2,a[1]+a[3]//2; bx,by=b[0]+b[2]//2,b[1]+b[3]//2
        if chance(.12): 
            q=np.array([[ax+cw/2,ay+cw/2],[bx+cw/2,by+cw/2]]); cv2.line(m,tuple(np.round(q[0]*S).astype(int).tolist()),tuple(np.round(q[1]*S).astype(int).tolist()),1,int(cw*S)); continue
        if chance(.5): segs=[(min(ax,bx),ay,abs(ax-bx)+cw,cw),(bx,min(ay,by),cw,abs(ay-by)+cw)]
        else: segs=[(ax,min(ay,by),cw,abs(ay-by)+cw),(min(ax,bx),by,abs(ax-bx)+cw,cw)]
        for x,y,w,h in segs: m|=poly_mask(H,W,[(x+half,y+half),(x+w+half,y+half),(x+w+half,y+h+half),(x+half,y+h+half)]); cand.append((x,y,w,h))
    # puertas: donde un pasillo entra en una sala rectangular
    dp=random.choice([0,.4,.8,1])
    for x,y,w,h in cand:
        for r in rooms:
            if h==cw:
                for X in (r[0],r[0]+r[2]):
                    if x<=X<=x+w and r[1]<=y and y+cw<=r[1]+r[3] and chance(dp): p.doors.append((X+half,y+half,X+half,y+cw+half))
            if w==cw:
                for Y in (r[1],r[1]+r[3]):
                    if y<=Y<=y+h and r[0]<=x and x+cw<=r[0]+r[2] and chance(dp): p.doors.append((x+half,Y+half,x+cw+half,Y+half))
    ok=[]
    for d in p.doors: # solo si a los dos lados del hueco hay roca y la puerta cruza suelo
        x1,y1,x2,y2=[int(v*S) for v in d]; q=S//5
        def at(yy,xx): return 0<=yy<H and 0<=xx<W and m[yy,xx]
        if x1==x2: good=not at(y1-q,x1-q) and not at(y2+q,x1-q) or (not at(y1-q,x1+q) and not at(y2+q,x1+q))
        else: good=not at(y1-q,x1-q) and not at(y1-q,x2+q) or (not at(y1+q,x1-q) and not at(y1+q,x2+q))
        mx,my=(x1+x2)//2,(y1+y2)//2
        if good and at(my,mx) and not any(abs(d[0]-e[0])+abs(d[1]-e[1])<1.5 for e in ok): ok.append(d)
    p.doors=ok; p.floor=m; p.kind='dungeon'
    # tabiques dentro de alguna sala
    if chance(.3):
        for r in rooms:
            if r[2]>=5 and chance(.4): X=r[0]+random.randint(2,r[2]-2); p.lines.append([(X,r[1]),(X,r[1]+r[3]*(1 if chance(.6) else .5))])
    return p
def cave(C,Rw):
    p=Plan(); H,W=Rw*S,C*S
    if chance(.6):
        m=np.zeros((H,W),np.uint8); prev=None; rg=U(.1,.4)
        for _ in range(random.randint(2,7)):
            x,y=U(-1,C+1),U(-1,Rw+1); m|=poly_mask(H,W,blob(x,y,U(2,6),U(2,5),rg))
            if prev and chance(.85):
                n=8; pts=[(prev[0]+(x-prev[0])*t/n+U(-.8,.8)*(0<t<n),prev[1]+(y-prev[1])*t/n+U(-.8,.8)*(0<t<n)) for t in range(n+1)]; cv2.polylines(m,[np.int32(np.array(pts)*S)],False,1,int(U(1,3)*S))
            prev=(x,y)
        if chance(.5):
            for _ in range(random.randint(1,4)): m&=1-poly_mask(H,W,blob(U(0,C),U(0,Rw),U(.5,1.6),U(.5,1.6),.35))
        if chance(.6): n=noise(H,W,U(.4,1.2)*S,2); m=((cv2.GaussianBlur(m.astype(np.float32),(0,0),.25*S)+(n-.5)*U(.2,.8))>.5).astype(np.uint8)
        k,l,st,_=cv2.connectedComponentsWithStats(m)
        for i in range(1,k):
            if st[i,4]<3*S*S: m[l==i]=0
        k,l,st,_=cv2.connectedComponentsWithStats(1-m)
        for i in range(1,k):
            if st[i,4]<.3*S*S: m[l==i]=1
        p.floor=m; p.doors=[]; p.windows=[]; p.lines=[]; p.kind='cave'; return p
    n=noise(H,W,U(4,9)*S,3); t=np.quantile(n,U(.3,.6)); m=(n>t).astype(np.uint8)
    m=cv2.morphologyEx(m,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(int(S*.9),)*2)); k,l,st,_=cv2.connectedComponentsWithStats(m)
    for i in range(1,k):
        if st[i,4]<4*S*S: m[l==i]=0
    p.floor=m; p.doors=[]; p.windows=[]; p.lines=[]; p.kind='cave'; return p
def bsp(x,y,w,h,out,mn):
    if (w<=mn*2 and h<=mn*2) or (w<=8 and h<=8 and chance(.25)): return
    if w>h and w>=2*mn or h<2*mn:
        if w<2*mn: return
        c=random.randint(mn,w-mn); out.append((x+c,y,x+c,y+h)); bsp(x,y,c,h,out,mn); bsp(x+c,y,w-c,h,out,mn)
    else: c=random.randint(mn,h-mn); out.append((x,y+c,x+w,y+c)); bsp(x,y,w,c,out,mn); bsp(x,y+c,w,h-c,out,mn)
def cut(seg,holes):
    """seg recto (x1,y1,x2,y2); holes [(t0,t1)] a lo largo; devuelve los trozos"""
    L=math.hypot(seg[2]-seg[0],seg[3]-seg[1]); dx,dy=(seg[2]-seg[0])/L,(seg[3]-seg[1])/L; o=[];a=0
    for t0,t1 in sorted(holes):
        if t0>a: o.append((a,t0)); 
        a=max(a,t1)
    if a<L: o.append((a,L))
    return [[(seg[0]+dx*a,seg[1]+dy*a),(seg[0]+dx*b,seg[1]+dy*b)] for a,b in o]
def buildings(C,Rw,ruin=0):
    p=Plan(); H,W=Rw*S,C*S; p.floor=np.zeros((H,W),np.uint8); p.doors=[];p.windows=[];p.lines=[];p.kind='building'; p.rects=[]; p.roofs=[]; roofy=chance(.4)
    n=random.choice([1,1,1,2,3,5]); placed=[]
    for _ in range(n*8):
        if len(placed)>=n: break
        if n==1: w,h=random.randint(8,C+3),random.randint(7,Rw+3); x,y=random.randint(-3,max(-2,C-w+2)),random.randint(-3,max(-2,Rw-h+2))
        else: w,h=random.randint(3,10),random.randint(3,9); x,y=random.randint(-2,C-2),random.randint(-2,Rw-2)
        if any(x<r[0]+r[2]+1 and x+w+1>r[0] and y<r[1]+r[3]+1 and y+h+1>r[1] for r in placed): continue
        placed.append((x,y,w,h)); ang=U(-40,40) if n>1 and chance(.25) or chance(.05) else 0; cx,cy=x+w/2,y+h/2; off=(U(-.5,.5),U(-.5,.5)) if chance(.2) else (0,0)
        def T(q):
            a=math.radians(ang); X,Y=q[0]-cx,q[1]-cy; return (cx+X*math.cos(a)-Y*math.sin(a)+off[0],cy+X*math.sin(a)+Y*math.cos(a)+off[1])
        if chance(.15) and min(w,h)>=3: # torre o cabaña redonda
            pts=[(x+w/2+w/2*math.cos(t)+off[0],y+h/2+h/2*math.sin(t)+off[1]) for t in np.linspace(0,2*math.pi,49)]; p.floor|=poly_mask(H,W,pts); k0=random.randrange(36); per=math.pi*(w+h)/2; dn=max(2,round(48/per)); a,b=pts[k0],pts[k0+dn]
            p.doors.append((*a,*b)); p.lines.append(pts[k0+dn:]+pts[1:k0+1]); p.rects.append((x,y,w,h)); continue
        if roofy and n>1 and chance(.8): # se ve el tejado, no el interior
            c=[T(q) for q in [(x,y),(x+w,y),(x+w,y+h),(x,y+h)]]; p.floor|=poly_mask(H,W,c); p.lines.append(c+[c[0]]); p.rects.append((x,y,w,h)); p.roofs.append((c,w>=h)); continue
        segs=[(x,y,x+w,y,1),(x+w,y,x+w,y+h,1),(x,y+h,x+w,y+h,1),(x,y,x,y+h,1)]; ins=[]; bsp(x,y,w,h,ins,random.choice([2,3,3,4,5])); segs+=[(*s,0) for s in ins]
        bite=None
        if w>8 and h>7 and chance(.3): # planta en L: se quita una esquina
            bw,bh=random.randint(3,w//2),random.randint(3,h//2); bite=(x+w-bw,y,bw,bh)
        fl=poly_mask(H,W,[T(q) for q in [(x,y),(x+w,y),(x+w,y+h),(x,y+h)]])
        if bite: fl&=1-poly_mask(H,W,[T(q) for q in [(bite[0],bite[1]),(bite[0]+bite[2],bite[1]),(bite[0]+bite[2],bite[1]+bite[3]),(bite[0],bite[1]+bite[3])]]); segs+=[(bite[0],y,bite[0],y+bite[3],1),(bite[0],y+bite[3],x+w,y+bite[3],1)]
        p.floor|=fl; dp,wp=random.choice([.6,.9,1]),random.choice([0,.15,.3])
        for sx,sy,ex,ey,ext in segs:
            L=int(math.hypot(ex-sx,ey-sy)); holes=[]; dx,dy=(ex-sx)/L,(ey-sy)/L
            if bite and ext: # tramo fuera por el bocado
                bx,by,bw,bh=bite
                if sy==ey==y: holes.append((bx-x,L))
                if sx==ex==x+w: holes.append((0,bh))
            if bite and not ext:
                bx,by,bw,bh=bite
                if sx==ex and sx>bx and sy<by+bh: holes.append((0,by+bh-sy))
                if sy==ey and sy<by+bh and ex>bx: holes.append((bx-sx,L))
            holes=[(max(0,a),min(L,b)) for a,b in holes if b>a and b>0 and a<L]; used=list(holes)
            for _k in range(max(1,L//7)):
                if L>=2 and chance(dp if not ext else .4):
                    dw=random.choice([1,1,1,1,2]); a=random.randint(0,max(0,L-dw)) if chance(.6) else U(0,max(0,L-dw)); hol=(a,a+dw)
                    if any(hol[0]<v and hol[1]>u for u,v in used): continue
                    used.append(hol); holes.append(hol); A,B=T((sx+dx*hol[0],sy+dy*hol[0])),T((sx+dx*hol[1],sy+dy*hol[1]))
                    if chance(.85): p.doors.append((*A,*B))
            if ext:
                for a in range(L-1):
                    if chance(wp) and not any(a<v and a+1>u for u,v in used):
                        used.append((a,a+1)); holes.append((a,a+1)); p.windows.append((*T((sx+dx*a,sy+dy*a)),*T((sx+dx*(a+1),sy+dy*(a+1)))))
            if ruin:
                for _k in range(max(1,L//4)):
                    a=U(0,L); holes.append((a,min(L,a+U(.5,2.5))))
            for t in cut((sx,sy,ex,ey),holes): p.lines.append([T(q) for q in t])
        p.rects.append((x,y,w,h))
    return p
def outdoors(C,Rw):
    p=Plan(); p.floor=np.zeros((Rw*S,C*S),np.uint8); p.doors=[];p.windows=[];p.lines=[];p.kind='out'; return p
def poly(im,pts,col,th,closed=False): cv2.polylines(im,[np.round(np.array(pts,np.float32)*S*8).astype(np.int32)],closed,col,max(1,int(round(th))),cv2.LINE_AA,3)
def paste(img,k,spr,cx,cy,size,rot,a=1.,mul=1.):
    n=max(3,int(size*S)); s=cv2.resize(spr,(n,n),interpolation=cv2.INTER_AREA)
    s=cv2.warpAffine(s,cv2.getRotationMatrix2D((n/2,n/2),rot,1),(n,n))
    x,y=int(cx*S-n/2),int(cy*S-n/2); H,W=img.shape[:2]; x0,y0,x1,y1=max(0,x),max(0,y),min(W,x+n),min(H,y+n)
    if x1<=x0 or y1<=y0: return
    s=s[y0-y:y1-y,x0-x:x1-x]; al=(s[...,3:4].astype(np.float32)/255)*a; img[y0:y1,x0:x1]=img[y0:y1,x0:x1]*(1-al)+np.clip(s[...,:3].astype(np.float32)*mul,0,255)*al
SCALES={'bed':2,'table':2,'bookshelf':1.6,'rug':3,'cart':2.4,'boat':3.5,'fountain':2.5,'well':1.6,'tree':3.5,'palm':3.2,'deadTree':3}
def make(C=20,Rw=20,scalejit=True):
    """imagen BGR uint8 y máscara de clases (0 nada, 1 muro, 2 puerta, 3 ventana)"""
    q=rnd(); p=dungeon(C,Rw) if q<.32 else cave(C,Rw) if q<.52 else buildings(C,Rw) if q<.84 else buildings(C,Rw,1) if q<.88 else outdoors(C,Rw)
    H,W=Rw*S,C*S; ink=chance(.33) and p.kind!='out'; inside=p.floor.astype(bool); solid=p.kind in('dungeon','cave'); rim=0
    # suelos
    if ink:
        a=tone(200,255,.08) if chance(.75) else tone(20,130,.6); img=np.ones((H,W,3),np.float32)*a; base_l=float(a.mean())
        b=a if chance(.35) else (tone(120,250,.25) if base_l>150 else tone(10,90,.6)); 
        if chance(.3): b=tone(0,60) if base_l>120 else tone(120,250)
        img[~inside]=b
        if chance(.4): img*=(.86+.28*noise(H,W,U(20,200)))[...,None]
        if chance(.15): img=img*.7+texture(H,W,['terrain','floor'],(100,240))*.3
    else:
        fl=texture(H,W,['floor','floor','terrain','wall']) ; lum=fl.mean()
        img=fl.copy()
        if p.kind=='building':
            out=texture(H,W,['terrain','terrain','floor']) if chance(.85) else np.ones((H,W,3),np.float32)*tone(0,40)
            for r in p.rects:
                if chance(.3): x,y,w,h=[int(v*S) for v in r]; y0,y1,x0,x1=max(0,y),max(0,y+h),max(0,x),max(0,x+w); t=texture(H,W,['floor']); xm=random.randint(x0,max(x0,x1)); img[y0:y1,x0:xm]=t[y0:y1,x0:xm]
            img[~inside]=out[~inside]
        elif p.kind=='out' or (solid and chance(.55)):
            out=texture(H,W,['terrain','wall','terrain'],(5,170)); img[~inside]=out[~inside]
        else: img[~inside]=tone(0,45) if chance(.75) else tone(0,255)
        if solid and chance(.6): # la cara de la roca: el muro empieza donde acaba el suelo, no donde acaba la roca
            rim=1; do=cv2.distanceTransform((1-p.floor).astype(np.uint8),cv2.DIST_L2,5)/S; reach=U(.3,2.4); edge_=do+(noise(H,W,U(.4,2.5)*S,2)-.5)*reach*U(0,1.2)
            t=texture(H,W,['wall','terrain','terrain'],(15,200)); like=chance(.5)
            if like: t=(t-t.mean())+img[inside].mean(0)*U(.45,1.1) if inside.any() else t
            g0,g1=U(.5,1.5),U(.1,1.3); f=np.clip(g0+(g1-g0)*do/reach,.05,1.8)[...,None]; ring=(edge_<reach)&~inside
            if chance(.6): img[~inside]=tone(0,40)
            img[ring]=np.clip(t*f,0,255)[ring]
            if chance(.6): # sombra de la pared sobre el suelo
                di=cv2.distanceTransform(p.floor.astype(np.uint8),cv2.DIST_L2,5)/S; a=np.exp(-di/U(.1,.6))*U(.3,.9); img=np.where(inside[...,None],img*(1-a[...,None]),img)
        for _ in range(random.choice([0,0,1,2,4])): # canales, muelles, tarimas, bancales y alfombras largas
            t=texture(H,W,['floor','terrain','wall']); m_=np.zeros((H,W),np.uint8); x,y=random.randint(0,C-1),random.randint(0,Rw-1); wd=random.choice([.5,1,1,2,2,3])
            for _k in range(random.choice([1,1,2,3])):
                L=random.randint(2,16); hz=chance(.5); q=(x,y,L,wd) if hz else (x,y,wd,L); m_|=poly_mask(H,W,[(q[0],q[1]),(q[0]+q[2],q[1]),(q[0]+q[2],q[1]+q[3]),(q[0],q[1]+q[3])]); x,y=(x+L-1,y) if hz else (x,y+L-1)
            if p.kind!='out' and chance(.85): m_&=p.floor
            if chance(.3): t=np.ones_like(t)*tone(20,150,.6)*(.8+.4*noise(H,W,U(4,40)))[...,None]
            if chance(.4): sh=cv2.warpAffine(cv2.GaussianBlur(m_.astype(np.float32),(0,0),U(.05,.3)*S),np.float32([[1,0,U(0,.4)*S],[0,1,U(0,.4)*S]]),(W,H)); img*=(1-sh*U(.3,.7))[...,None]
            img[m_>0]=t[m_>0]
            if chance(.6):
                ct,_=cv2.findContours(m_,cv2.RETR_LIST,cv2.CHAIN_APPROX_NONE); cv2.drawContours(img,ct,-1,tone(0,230).tolist(),random.choice([1,1,2,3,5]),cv2.LINE_AA)
            if chance(.3): di=cv2.distanceTransform(m_,cv2.DIST_L2,5)/S; img*=(1-(m_>0)*np.exp(-di/U(.1,.5))*U(.3,.8))[...,None]
        if chance(.5) or p.kind=='out': # manchas de otro terreno, caminos, agua: no son muros
            for _ in range(random.randint(1,4)):
                t=texture(H,W,['terrain']); n=noise(H,W,U(3,10)*S,3); th=np.quantile(n,U(.6,.92)); a=np.clip((n-th)*U(8,60),0,1)
                if solid: a=a*inside if chance(.7) else a*(~inside)
                a=a[...,None]*U(.5,1); img=img*(1-a)+t*a
                if chance(.25):
                    ct,_=cv2.findContours(((n>th)&(inside if solid else True)).astype(np.uint8),cv2.RETR_LIST,cv2.CHAIN_APPROX_NONE); cv2.drawContours(img,ct,-1,tone(0,255).tolist(),random.choice([1,1,2,3]),cv2.LINE_AA)
    if chance(.28): # ríos, lagos y lava, también en los planos de tinta: se cruzan con la vista
        m_=np.zeros((H,W),np.uint8)
        for _ in range(random.choice([1,1,2])):
            if chance(.5): m_|=poly_mask(H,W,blob(U(0,C),U(0,Rw),U(1,5),U(1,4),U(.1,.4)))
            else:
                x,y,a_=U(0,C),U(0,Rw),U(0,6.28); pts=[(x,y)]
                for _k in range(60): a_+=U(-.35,.35); x+=.4*math.cos(a_); y+=.4*math.sin(a_); pts.append((x,y))
                poly(m_,pts,1,S*U(.5,3.5))
        if solid and chance(.85): m_&=p.floor
        col=random.choice([(U(120,230),U(60,170),U(10,90)),(U(120,230),U(60,170),U(10,90)),(U(60,130),U(70,140),U(30,80)),(U(10,60),U(60,140),U(180,255))]) if chance(.8) else tone(60,220,.1)
        t=np.ones((H,W,3),np.float32)*np.array(col,np.float32)*(1-U(0,.45)*noise(H,W,U(.3,4)*S,3))[...,None]; a=(cv2.GaussianBlur(m_.astype(np.float32),(0,0),U(.3,4))*U(.45,1))[...,None]; img=img*(1-a)+t*a
        for k in range(random.choice([0,0,1,2,3])):
            ct,_=cv2.findContours(cv2.erode(m_,np.ones((3,3),np.uint8),iterations=1+k*random.randint(3,7)),cv2.RETR_LIST,cv2.CHAIN_APPROX_NONE); cv2.drawContours(img,ct,-1,tone(0,255).tolist(),random.choice([1,1,2,3]),cv2.LINE_AA)
    # cuadrícula dibujada
    def grid():
        nonlocal img
        g=np.zeros((H,W),np.float32); ox,oy=0,0; th=random.choice([1,1,1,2,2,3]); st=S
        for x in range(0,W+1,st): cv2.line(g,(x,0),(x,H),1,th)
        for y in range(0,H+1,st): cv2.line(g,(0,y),(W,y),1,th)
        if chance(.15): g*=(np.add.outer(np.arange(H),np.arange(W))//3%2)
        if solid and chance(.7): g*=inside
        a=(g*U(.08,.85))[...,None]; img=img*(1-a)+(tone(0,60) if chance(.7) else tone(180,255) if chance(.6) else rcol())*a
    gr=chance(.6); over=chance(.25)
    if gr and not over: grid()
    # alfombras, mesas, escaleras y demás cosas con líneas rectas que no son muros
    area=C*Rw/400
    for _ in range(int(random.choice([0,2,6,12])*area)):
        x,y=U(0,C),U(0,Rw)
        if p.kind!='out' and not inside[int(y*S),int(x*S)] and chance(.9): continue
        t=rnd(); w,h=U(.4,4),U(.4,3); c=tone(20,240,.6); 
        if chance(.6): x,y,w,h=round(x),round(y),max(1,round(w)),max(1,round(h))
        P=(int(x*S),int(y*S)); Q=(int((x+w)*S),int((y+h)*S)); 
        if t<.35: # alfombra o mesa
            if not ink or chance(.4):
                k=img[max(0,P[1]):max(0,Q[1]),max(0,P[0]):max(0,Q[0])]; k*=U(0,.5); k+=c*(1-U(.0,.4))*.6
            cv2.rectangle(img,P,Q,tone(0,255).tolist(),random.choice([1,1,2,3]),cv2.LINE_AA)
            if chance(.4): cv2.rectangle(img,(P[0]+4,P[1]+4),(Q[0]-4,Q[1]-4),tone(0,255).tolist(),1,cv2.LINE_AA)
        elif t<.55: # escalera
            n=max(3,int(max(w,h)*random.choice([2,3,4]))); col=tone(0,255).tolist()
            for i in range(n+1):
                f=i/n; g=(1-f*.8 if chance(.0) else 1)
                if w>h: X=int((x+w*f)*S); cv2.line(img,(X,P[1]),(X,Q[1]),col,1,cv2.LINE_AA)
                else: Y=int((y+h*f)*S); cv2.line(img,(P[0],Y),(Q[0],Y),col,1,cv2.LINE_AA)
        elif t<.7: # estanque, columna, fuente, círculo mágico
            r=int(U(.15,3 if chance(.25) else 1.6)*S); 
            if chance(.6): cv2.circle(img,P,r,c.tolist(),-1,cv2.LINE_AA)
            if chance(.3):
                k_=random.randint(3,6); a0=U(0,6); c_=tone(60,255).tolist()
                for j in range(1,3): cv2.polylines(img,[np.int32([(P[0]+r*math.cos(a0+6.2832*i*j/k_),P[1]+r*math.sin(a0+6.2832*i*j/k_)) for i in range(k_)])],True,c_,1,cv2.LINE_AA)
            for i in range(random.randint(1,3)): cv2.circle(img,P,max(1,r-i*4),tone(0,255).tolist(),random.choice([1,2]),cv2.LINE_AA)
        elif t<.82:
            tm=np.zeros((H,W),np.uint8); cv2.putText(tm,random.choice(['1','2','12','7a','A','B3','N','Sala','Crypt','Kitchen','Hall','x','S','23']),P,random.randint(0,4),U(.3,1.6),255,random.choice([1,1,2]),cv2.LINE_AA)
            tm=(tm/255.).astype(np.float32)[...,None]; img=img*(1-tm)+tone(0,255)*tm
        elif t<.92: # tablas, grietas, vigas
            a=U(0,6.28) if chance(.5) else random.choice([0,1.5708]); L=U(.5,5); poly(img,[(x,y),(x+L*math.cos(a),y+L*math.sin(a))],tone(0,255).tolist(),random.choice([1,2,3,5]))
        else: pts=[(x+U(-1,1),y+U(-1,1)) for _ in range(random.randint(3,6))]; cv2.fillPoly(img,[np.int32(np.array(pts)*S)],c.tolist(),cv2.LINE_AA)
    # objetos
    if not ink or chance(.35):
        for _ in range(int(random.choice([0,5,15,30])*area*(2 if p.kind=='out' else 1))):
            x,y=U(0,C),U(0,Rw); ins=inside[int(y*S),int(x*S)]
            if solid and not ins and chance(.85): continue
            k,s=random.choice(SPR); sz=(META[k]['s'] or SCALES.get(k,1))*1.2*U(.8,1.25)
            if chance(.6):
                sh=np.zeros_like(s); sh[...,3]=s[...,3]; paste(img,k,sh,x+.07*sz,y+.07*sz,sz,(r:=random.choice([0,90,180,270]) if chance(.7) else U(0,360)),.4)
            else: r=U(0,360)
            paste(img,k,s,x,y,sz,r,1,U(.6,1.2))
        for _ in range(random.choice([0,0,1,2])): # filas de bancos, estanterías, barriles
            k,s_=random.choice(SPR); sz=(META[k]['s'] or SCALES.get(k,1))*1.2; n=random.randint(3,8); x,y=U(1,C-1),U(1,Rw-1); st_=sz*U(.7,1.1); hz=chance(.5); rr=random.choice([0,90,180,270])
            for i in range(n):
                X,Y=(x+i*st_,y) if hz else (x,y+i*st_)
                if X<C and Y<Rw and (p.kind=='out' or inside[int(Y*S),int(X*S)]): paste(img,k,s_,X,Y,sz,rr)
    # ---- muros ----
    gt=np.zeros((H,W),np.uint8); loops=[]
    w=random.choice([U(.05,.14),U(.1,.25),U(.18,.45),U(.3,.7)]) if not ink else random.choice([U(.04,.1),U(.06,.18),U(.15,.35)])
    if p.kind=='cave' and chance(.5): w=U(.05,.3)
    full=p.kind!='cave' and not ink and chance(.05)
    if full: w=1.
    dmask=np.zeros((H,W),np.uint8)
    for d in p.doors+p.windows: cv2.line(dmask,(int(d[0]*S),int(d[1]*S)),(int(d[2]*S),int(d[3]*S)),1,int(S*max(.5,w*2+.2)))
    bare=solid and chance(.7 if rim else .2) # solo el cambio de suelo a roca, sin línea
    cent=chance(.6)
    if bare and inside.any(): # sin línea ni contraste no habría nada que ver
        near=cv2.dilate(p.floor,np.ones((9,9),np.uint8)).astype(bool)&~inside
        if near.any() and np.abs(img[inside].mean(0)-img[near].mean(0)).max()<28: bare=False
    band=np.zeros((H,W),np.uint8); line=np.zeros((H,W),np.uint8)
    if solid:
        shift=0 if cent or w>.6 else w/2; m=p.floor
        if shift: m=cv2.dilate(m,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*int(shift*S)+1,)*2))
        pad=np.pad(m,1); ct,_=cv2.findContours(pad,cv2.RETR_LIST,cv2.CHAIN_APPROX_NONE)
        edge=np.zeros((H,W),np.uint8)
        for c in ct:
            c=c-1; cv2.polylines(line,[c],True,1,1); cv2.polylines(band,[c],True,1,max(1,int(round(w*S))))
        edge[:1]=edge[-1:]=1; edge[:,:1]=edge[:,-1:]=1
        line[(edge>0)&(p.floor>0)]=0
        if w>.6: band=cv2.dilate(p.floor,np.ones((int(w*S)*2+1,)*2,np.uint8))-p.floor
    for l in p.lines:
        poly(band,l,1,w*S); poly(line,l,1,1)
        if full or chance(.5): # remate cuadrado
            for q in l: X,Y=int(q[0]*S),int(q[1]*S); hw=int(w*S/2); band[max(0,Y-hw):Y+hw+1,max(0,X-hw):X+hw+1]=1
    # huecos de puertas y ventanas
    holes=np.zeros((H,W),np.uint8)
    for d in p.doors+p.windows: 
        A=np.array(d[:2]);B=np.array(d[2:]);cv2.line(holes,tuple(np.int32(A*S).tolist()),tuple(np.int32(B*S).tolist()),1,max(2,int(round(w*S))+2))
    if solid: line[cv2.dilate(holes,np.ones((3,3),np.uint8))>0]=0; band[holes>0]=0
    gt[line>0]=1
    b=band>0
    lumf=float(img[inside].mean()) if inside.any() else float(img.mean())
    wc=(tone(0,70) if lumf>75 else tone(110,250)) if chance(.8) else tone(0,255,.6)
    if not ink and chance(.3): # sombra arrojada por el sol
        src=band.copy()
        for c,_ in getattr(p,'roofs',[]): cv2.fillPoly(src,[np.int32(np.array(c)*S)],1)
        L=U(.3,1.6)*S; an=U(0,6.28); sh=np.zeros((H,W),np.uint8)
        for i in range(1,int(L)+1,2): sh|=cv2.warpAffine(src,np.float32([[1,0,math.cos(an)*i],[0,1,math.sin(an)*i]]),(W,H))
        if solid: sh=sh&p.floor
        img*=(1-cv2.GaussianBlur(sh.astype(np.float32),(0,0),U(.5,3))*U(.35,.75))[...,None]
    if not bare:
        if chance(.55) and not ink: # sombra
            sg=U(.06,.45)*S; sh=cv2.GaussianBlur(band.astype(np.float32),(0,0),sg); dx,dy=(U(-.2,.2)*S,U(-.2,.2)*S) if chance(.5) else (0,0); sh=cv2.warpAffine(sh,np.float32([[1,0,dx],[0,1,dy]]),(W,H)); img*=1-np.clip(sh*U(.6,1.8),0,U(.4,.85))[...,None]
        st=rnd()
        if ink and st<.75 or st<.2: img[b]=wc
        elif st<.62: t=texture(H,W,['wall','wall','floor'],(15,230)); img[b]=t[b]
        elif st<.8: # bloques de piedra
            t=np.ones((H,W,3),np.float32)*wc; c0=tone(50,200,.15)
            for y,x in zip(*[a.ravel() for a in np.mgrid[0:H:max(4,int(w*S*.8)),0:W:max(4,int(w*S*1.1))]]): t[y+1:y+max(4,int(w*S*.8)),x+1:x+max(4,int(w*S*1.1))]=c0*U(.75,1.2)
            img[b]=t[b]
        else: n=noise(H,W,U(3,16),2); t=wc*(.6+.8*n[...,None]); img[b]=t[b]
        if chance(.5) and not (ink and chance(.6)): # contorno
            ct,_=cv2.findContours(band,cv2.RETR_LIST,cv2.CHAIN_APPROX_NONE); cv2.drawContours(img,ct,-1,(tone(0,60) if chance(.8) else tone(150,255)).tolist(),random.choice([1,1,2,3]),cv2.LINE_AA)
        if ink and chance(.12): # muro de doble línea, hueco
            in_=cv2.erode(band,np.ones((3,3),np.uint8)); img[in_>0]=a
    if solid and chance(.35): # rayado o penumbra por fuera
        d=cv2.distanceTransform((1-p.floor).astype(np.uint8),cv2.DIST_L2,5)/S; reach=U(.4,1.6)
        if ink or chance(.4):
            hat=np.zeros((H,W),np.float32)
            for _ in range(int(500*area)):
                x,y=random.randrange(W),random.randrange(H)
                if 0<d[y,x]<reach:
                    an=U(0,3.14)
                    for i in range(3): L=U(.15,.4)*S; ox,oy=-math.sin(an)*i*3,math.cos(an)*i*3; cv2.line(hat,(int(x+ox-L*math.cos(an)),int(y+oy-L*math.sin(an))),(int(x+ox+L*math.cos(an)),int(y+oy+L*math.sin(an))),1,1,cv2.LINE_AA)
            hat*=(d>w)*(p.floor==0); h_=hat[...,None]*U(.5,1); img=img*(1-h_)+wc*h_
        else: s_=np.clip(1-d/reach,0,1)*(p.floor==0); img*=(1-s_*U(.2,.7))[...,None] if chance(.5) else (np.where(p.floor>0,1,np.clip(1.15-d/reach,.05,1)))[...,None]
    # puertas y ventanas
    ds=random.choice(['rect','rect','rect','leaf','gap','gap','gap','thin','posts']); dc=tone(20,255,.7) if chance(.5) else tone(40,130,.2)*np.array([.5,.8,1.2],np.float32); dl=U(.7,1.); dt=max(.1,U(.6,1.5)*min(w,.4)) if chance(.6) else U(.12,.45); fillc=img[inside].mean(0) if inside.any() else dc
    for _ in range(9): # una puerta del color del suelo enseñaría a suponerlas
        if np.abs(dc-fillc).max()>45: break
        dc=tone(20,255,.7)
    some=chance(.5)*U(.1,.6)       # y no todo paso la tiene
    for d in p.doors:
        if chance(some): continue
        A,B=np.array(d[:2],np.float32),np.array(d[2:],np.float32); v=(B-A); L=np.linalg.norm(v); v/=L; n=np.array([-v[1],v[0]]); m0=(A+B)/2
        if ds=='gap': continue
        cv2.line(gt,tuple(np.int32(A*S).tolist()),tuple(np.int32(B*S).tolist()),2,1)
        if 1:
            hl=L*dl/2; q=[m0-v*hl-n*dt/2,m0+v*hl-n*dt/2,m0+v*hl+n*dt/2,m0-v*hl+n*dt/2]; q=np.int32(np.round(np.array(q)*S))
            if ds in('rect','posts','thin'):
                if ds=='thin': poly(img,[A,B],dc.tolist(),max(1,U(.04,.12)*S))
                else: cv2.fillPoly(img,[q],(dc if ds=='posts' or chance(.75) else fillc).tolist(),cv2.LINE_AA); cv2.polylines(img,[q],True,(wc if chance(.7) else tone(0,255)).tolist(),random.choice([1,1,2,3]),cv2.LINE_AA)
                if L>1.5 or chance(.1): cv2.line(img,tuple(np.int32((m0-n*dt/2)*S).tolist()),tuple(np.int32((m0+n*dt/2)*S).tolist()),wc.tolist(),1,cv2.LINE_AA)
            elif ds=='leaf': # puerta de plano de arquitecto: la hoja abierta y su arco
                e=A+n*L; poly(img,[A,e],wc.tolist(),max(1,.05*S)); a0=math.degrees(math.atan2(v[1],v[0])); cv2.ellipse(img,tuple(np.int32(A*S).tolist()),(int(L*S),)*2,0,a0,a0+90,wc.tolist(),1,cv2.LINE_AA)
            if ds=='posts': 
                for e in(A,B): cv2.circle(img,tuple(np.int32(e*S).tolist()),max(2,int(dt*S*.6)),wc.tolist(),-1,cv2.LINE_AA)
    wcst=random.choice([0,1,2]); gc=tone(120,255,.3) if chance(.7) else tone(20,255)
    for d in p.windows:
        A,B=np.array(d[:2],np.float32),np.array(d[2:],np.float32); cv2.line(gt,tuple(np.int32(A*S).tolist()),tuple(np.int32(B*S).tolist()),3,1)
        poly(img,[A,B],(wc if wcst else gc*.5).tolist(),max(2,w*S*.9)); poly(img,[A,B],gc.tolist(),max(1,w*S*(.25 if wcst==1 else .55)))
    if gr and over: grid()
    for c,hz in getattr(p,'roofs',[]):
        t=texture(H,W,['floor','wall','terrain']); c=np.array(c,np.float32); mid=c.mean(0); ov=1+U(0,.12); c=mid+(c-mid)*ov
        r1,r2=((c[0]+c[3])/2,(c[1]+c[2])/2) if hz else ((c[0]+c[1])/2,(c[3]+c[2])/2)
        if chance(.35): r1,r2=mid+(r1-mid)*.5,mid+(r2-mid)*.5
        faces=[[c[0],c[1],r2,r1],[c[3],c[2],r2,r1],[c[0],c[3],r1],[c[1],c[2],r2]] if hz else [[c[0],c[3],r2,r1],[c[1],c[2],r2,r1],[c[0],c[1],r1],[c[3],c[2],r2]]
        for f in faces: m_=np.zeros((H,W),np.uint8); cv2.fillPoly(m_,[np.int32(np.array(f)*S)],1); img[m_>0]=t[m_>0]*U(.55,1.25)
        if chance(.5): x_,y_=np.int32((mid+(np.array([U(-.3,.3),U(-.3,.3)])*(c[2]-c[0])))*S); h_=int(U(.2,.45)*S); cv2.rectangle(img,(int(x_)-h_,int(y_)-h_),(int(x_)+h_,int(y_)+h_),tone(20,160,.1).tolist(),-1); cv2.rectangle(img,(int(x_)-h_,int(y_)-h_),(int(x_)+h_,int(y_)+h_),tone(0,60).tolist(),2)
        if chance(.6): cv2.polylines(img,[np.int32(c*S)],True,tone(0,90).tolist(),random.choice([1,2,3]),cv2.LINE_AA); cv2.line(img,tuple(np.int32(r1*S).tolist()),tuple(np.int32(r2*S).tolist()),tone(0,255).tolist(),random.choice([1,2]),cv2.LINE_AA)
    # copas de árboles y tejados que tapan
    if p.kind in('building','out') and chance(.35):
        for _ in range(random.randint(1,8)):
            k,s=random.choice([z for z in SPR if z[0] in('tree','palm','deadTree','bush')]); x,y=U(0,C),U(0,Rw)
            if inside[int(y*S),int(x*S)] and chance(.9): continue
            paste(img,k,s,x,y,U(1.5,4.5),U(0,360),1,U(.6,1.2))
    # luz
    if chance(.45):
        n=noise(H,W,U(4,14)*S,2); img*=(U(.35,1)+U(.2,.9)*n)[...,None]
    if chance(.25) and not ink:
        L=np.full((H,W),U(.15,.6),np.float32)
        for _ in range(random.randint(2,10)):
            x,y=U(0,W),U(0,H); r=U(2,6)*S; yy,xx=np.ogrid[:H,:W]; L+=np.exp(-((xx-x)**2+(yy-y)**2)/(2*(r/2)**2)).astype(np.float32)*U(.4,1)
        img*=np.clip(L,0,1.4)[...,None]*np.array([U(.6,1),U(.8,1),1],np.float32)
    if chance(.5): img=(img-img.mean())*U(.6,1.35)+img.mean()*U(.75,1.25)
    if chance(.35): img=img*(1+np.array([U(-.18,.18) for _ in range(3)],np.float32))
    if chance(.1): img=np.repeat(img.mean(2,keepdims=True),3,2)
    if chance(.05): img=255-img
    if chance(.4): img+=np.random.randn(H,W,1).astype(np.float32)*U(1,12)
    if chance(.3): img=cv2.GaussianBlur(img,(0,0),U(.4,1.3))
    img=np.clip(img,0,255).astype(np.uint8)
    if chance(.5): img=cv2.imdecode(cv2.imencode('.jpg',img,[1,random.randint(35,92)])[1],1)
    return img,gt
if __name__=='__main__':
    load(sys.argv[1],os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..')); o=[]
    for i in range(24):
        im,g=make(); v=im.copy(); k=cv2.dilate(g,np.ones((3,3),np.uint8))
        for c,col in ((1,(0,0,255)),(2,(255,220,0)),(3,(0,255,0))): v[k==c]=col
        o.append(cv2.resize(np.hstack([im,v]),(640,320),interpolation=cv2.INTER_AREA))
    cv2.imwrite(sys.argv[2],np.vstack([np.hstack(o[i:i+4]) for i in range(0,24,4)]))
