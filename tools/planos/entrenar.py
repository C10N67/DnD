"""Entrena la red que ve los muros de un plano cargado: public/modelos/muros.bin.

    python -I tools/planos/entrenar.py texturas TRABAJO           fotos CC0 de Poly Haven para suelos y muros
    python -I tools/planos/entrenar.py datos TRABAJO CUÁNTOS SEMILLA
    python -I tools/planos/entrenar.py recortes TRABAJO PLANOS3D CUÁNTOS SEMILLA   (de tresd.py)
    python -I tools/planos/entrenar.py entrenar TRABAJO MINUTOS [pesos.pt]
    python -I tools/planos/entrenar.py exportar TRABAJO

Los planos se inventan (planos.py, y tresd.py los que tienen volumen), así que
sus muros se conocen al píxel: no hay que marcar nada a mano ni usar mapas de
nadie. «datos» se puede lanzar
varias veces a la vez con semillas distintas. Los escenarios y las mazmorras de
la forja no entran en el entrenamiento: sirven para examinar el resultado.

Necesita torch, numpy y opencv; con cuatro núcleos y sin tarjeta gráfica, unos
40.000 planos y cuatro horas. Trabaja en la carpeta TRABAJO (unos 15 GB).
"""
import concurrent.futures as cf,glob,io,json,math,os,random,sys,time,urllib.request
import numpy as np,cv2
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,HERE); ROOT=os.path.join(HERE,'..','..')
order,WORK=sys.argv[1:3]; D=os.path.join(WORK,'muros'); N=320

def texturas():
    out=os.path.join(WORK,'tex'); os.makedirs(out,exist_ok=True); random.seed(3)
    get=lambda u: urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'map-asset-baker'}),timeout=60).read()
    bins={'floor':[],'wall':[],'terrain':[],'other':[]}
    for k,v in json.loads(get('https://api.polyhaven.com/assets?type=textures')).items():
        c=set(v.get('categories',[])); bins['wall' if c&{'wall','brick'} else 'floor' if c&{'floor','wood','tiles','fabric'} else 'terrain' if c&{'terrain','rock','aerial','natural','snow','sand'} else 'other'].append(k)
    def one(t):
        try:
            f=json.loads(get('https://api.polyhaven.com/files/'+t[1])); d=f.get('Diffuse') or f.get('diffuse')
            im=cv2.imdecode(np.frombuffer(get(d['1k']['jpg']['url']),np.uint8),1); cv2.imwrite(f'{out}/{t[0]}-{t[1]}.jpg',cv2.resize(im,(512,512),interpolation=cv2.INTER_AREA)); return 1
        except Exception: return 0
    with cf.ThreadPoolExecutor(12) as ex: print(sum(ex.map(one,[(b,k) for b,n in [('floor',75),('wall',50),('terrain',65),('other',10)] for k in random.sample(bins[b],min(n,len(bins[b])))])),'texturas')

def datos(n,seed):
    import planos
    cv2.setNumThreads(1); random.seed(seed); np.random.seed(seed); planos.load(os.path.join(WORK,'tex'),ROOT); os.makedirs(D,exist_ok=True)
    X=np.lib.format.open_memmap(f'{D}/x{seed}.npy','w+',np.uint8,(n,N,N,3)); Y=np.lib.format.open_memmap(f'{D}/y{seed}.npy','w+',np.uint8,(n,160,160)); i=0
    while i<n:
        P=random.choice([13,14,15,16,16,16,17,18,20]); C=-(-N//P); planos.S=32
        try: im,g=planos.make(C,C)
        except Exception: continue          # un trazado imposible de vez en cuando: se inventa otro
        a=int(round(C*P)); im=cv2.resize(im,(a,a),interpolation=cv2.INTER_AREA if a<im.shape[0] else cv2.INTER_LINEAR); ox,oy=[random.randrange(0,(a-N)//2+1)*2 for _ in 'xy']
        X[i]=im[oy:oy+N,ox:ox+N]
        h=a//2; f=C*planos.S/h; t=np.zeros((h+1,h+1),np.uint8)
        for k in (1,3,2): y,x=np.nonzero(g==k); t[np.minimum((y/f).astype(int),h),np.minimum((x/f).astype(int),h)]=k
        Y[i]=t[oy//2:oy//2+160,ox//2:ox//2+160]
        i+=1
    X.flush(); Y.flush()

def recortes(src,each,seed):
    """de los planos en 3D (tresd.py), trozos a varios tamaños, con cuadrícula o sin ella y con la compresión de un JPG"""
    random.seed(seed); np.random.seed(seed); X=[]; Y=[]; os.makedirs(D,exist_ok=True)
    for f in sorted(glob.glob(src+'/*.json')):
        d=json.load(open(f)); im0=cv2.imread(f[:-5]+'.png'); C,R=d['cols'],d['rows']
        for _ in range(each):
            P=random.choice([13,14,15,16,16,16,17,18,20]); w,h=round(C*P),round(R*P); im=cv2.resize(im0,(w,h),interpolation=cv2.INTER_AREA)
            if random.random()<.45:        # la cuadrícula, dibujada encima
                a=random.uniform(.12,.7); col=random.choice([(0,0,0),(0,0,0),(255,255,255)]); v=im.copy(); t=1
                for k in range(C+1): cv2.line(v,(round(k*P),0),(round(k*P),h),col,t)
                for k in range(R+1): cv2.line(v,(0,round(k*P)),(w,round(k*P)),col,t)
                im=cv2.addWeighted(v,a,im,1-a,0)
            if random.random()<.5: im=np.clip(255*(im/255.)**random.uniform(.55,1.1),0,255).astype(np.uint8)
            if random.random()<.5: im=cv2.imdecode(cv2.imencode('.jpg',im,[1,random.randint(45,92)])[1],1)
            lab=np.zeros((h//2+2,w//2+2),np.uint8); at=lambda v: int((v*P/2-.49)*256)
            for k,n in ((1,'walls'),(3,'windows'),(2,'doors')):
                for a,b,p,q in d[n]: cv2.line(lab,(at(a),at(b)),(at(p),at(q)),k,1,cv2.LINE_8,8)
            im=cv2.copyMakeBorder(im,0,max(0,N-h),0,max(0,N-w),cv2.BORDER_CONSTANT); lab=cv2.copyMakeBorder(lab,0,max(0,N//2-lab.shape[0]),0,max(0,N//2-lab.shape[1]),cv2.BORDER_CONSTANT)
            for _ in range(8):             # un trozo en el que haya algo que ver
                ox,oy=random.randrange(0,(im.shape[1]-N)//2+1)*2,random.randrange(0,(im.shape[0]-N)//2+1)*2; t=lab[oy//2:oy//2+N//2,ox//2:ox//2+N//2]
                if (t>0).sum()>60: break
            X.append(im[oy:oy+N,ox:ox+N]); Y.append(t)
    np.save(f'{D}/x3d{seed}.npy',np.stack(X)); np.save(f'{D}/y3d{seed}.npy',np.stack(Y)); print(len(X),'recortes')

def entrenar(minutes,start=None):
    import torch,torch.nn.functional as F
    from red import Net
    torch.manual_seed(1); rng=np.random.default_rng(1)
    xs=[np.load(f,mmap_mode='r') for f in sorted(glob.glob(D+'/x*.npy'))]; ys=[np.load(f,mmap_mode='r') for f in sorted(glob.glob(D+'/y*.npy'))]
    idx=[(k,i) for k in range(len(xs)) for i in range(len(xs[k]))]; hold=idx[::100]; tr=[t for j,t in enumerate(idx) if j%100]
    def batch(b,aug=True):
        X=np.stack([xs[k][i] for k,i in b]); Y=np.stack([ys[k][i] for k,i in b])
        if aug:
            r=rng.integers(4); flip=rng.random()<.5; turn=lambda a:(lambda q:q[:,:,::-1] if flip else q)(np.rot90(a,r,(1,2))); X=turn(X); Y=turn(Y)
        X=torch.from_numpy(X.copy()).permute(0,3,1,2).float(); n=len(b)
        if aug: X=(X*(1+.15*torch.randn(n,3,1,1))+12*torch.randn(n,1,1,1)).clamp(0,255)
        Y=torch.from_numpy(Y.copy()).long(); T=torch.zeros_like(Y)          # la línea se ensancha a tres píxeles; manda la puerta, luego la ventana
        for c in (1,3,2): T[F.max_pool2d((Y==c).float()[:,None],3,1,1)[:,0]>0]=c
        return X,T
    CW=torch.tensor([1.,2.5,5.,5.])
    def loss(o,T):
        p=o.softmax(1); dice=lambda a,b:1-(2*(a*b).sum()+1)/(a.sum()+b.sum()+1)
        return F.cross_entropy(o,T,CW)+.6*dice(1-p[:,0],(T>0).float())+.3*dice(p[:,2],(T==2).float())
    net=Net(); net.load_state_dict(torch.load(start)) if start else None
    ema={k:v.clone() for k,v in net.state_dict().items()}; B=16; LR=2e-3 if start else 4e-3; opt=torch.optim.AdamW(net.parameters(),LR,weight_decay=.01); t0=time.time(); step=0; run=0
    def test():
        m=Net(); m.load_state_dict(ema); m.eval(); tp=np.zeros((4,3))
        with torch.no_grad():
            for i in range(0,len(hold),16):
                X,T=batch(hold[i:i+16],False); o=m(X).argmax(1)
                for k in range(1,4): tp[k]+=[((o==k)&(T==k)).sum(),(o==k).sum(),(T==k).sum()]
        return ' '.join(f'{n} {2*a/(b+c):.3f}' for n,(a,b,c) in zip(['muro','puerta','ventana'],tp[1:]))
    while time.time()-t0<minutes*60:
        pm=rng.permutation(len(tr))
        for i in range(0,len(tr)-B,B):
            el=(time.time()-t0)/minutes/60
            if el>=1: break
            for g in opt.param_groups: g['lr']=LR*min(1,step/200+.02)*(.02+.49*(1+math.cos(math.pi*el)))
            X,T=batch(sorted(tr[j] for j in pm[i:i+B])); l=loss(net(X),T); opt.zero_grad(); l.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(),2.); opt.step(); step+=1; run+=l.item(); d=min(.998,step/(step+20))
            with torch.no_grad():
                for k,v in net.state_dict().items(): ema[k].mul_(d).add_(v,alpha=1-d) if v.is_floating_point() else ema[k].copy_(v)
            if step%500==0: print(step,f'{el:.0%}',round(run/500,4),test(),flush=True); run=0; torch.save(ema,f'{D}.pt')
    torch.save(ema,f'{D}.pt'); print('fin',step,test())

if order=='texturas': texturas()
elif order=='datos': datos(int(sys.argv[3]),int(sys.argv[4]))
elif order=='recortes': recortes(sys.argv[3],int(sys.argv[4]),int(sys.argv[5]))
elif order=='entrenar': entrenar(float(sys.argv[3]),*sys.argv[4:5])
else:
    from red import exportar
    exportar(f'{D}.pt',os.path.join(ROOT,'public','modelos','muros.bin'))
