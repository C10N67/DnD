"""La red que lee planos y su paso a public/modelos/*.bin (lo lee public/js/mapnet.js).

Una U pequeña de convoluciones separables: 0,4 millones de pesos. Devuelve, de
cada octavo de casilla, si hay nada, muro, puerta o ventana.
"""
import json,struct,numpy as np
import torch,torch.nn as nn,torch.nn.functional as F
class CBR(nn.Sequential):
    def __init__(s,a,b,k=1,st=1,g=1,d=1): super().__init__(nn.Conv2d(a,b,k,st,(k//2)*d,groups=g,dilation=d,bias=False),nn.BatchNorm2d(b),nn.ReLU(inplace=True))
class DS(nn.Module):
    """separable con atajo"""
    def __init__(s,a,b,st=1,d=1): super().__init__(); s.dw=CBR(a,a,3,st,a,d); s.pw=CBR(a,b); s.r=a==b and st==1
    def forward(s,x): y=s.pw(s.dw(x)); return x+y if s.r else y
W=(24,48,96,144,176)
class Net(nn.Module):
    def __init__(s,out=4,w=W):
        super().__init__(); a,b,c,d,e=w; s.stem=CBR(3,a,5,2)
        s.e0=nn.Sequential(DS(a,a),DS(a,a)); s.e1=nn.Sequential(DS(a,b,2),DS(b,b),DS(b,b)); s.e2=nn.Sequential(DS(b,c,2),DS(c,c),DS(c,c),DS(c,c))
        s.e3=nn.Sequential(DS(c,d,2),DS(d,d),DS(d,d,1,2),DS(d,d)); s.e4=nn.Sequential(DS(d,e,2),DS(e,e),DS(e,e,1,2),DS(e,e,1,4),DS(e,e))
        s.l3,s.l2,s.l1,s.l0=CBR(e,d),CBR(d,c),CBR(c,b),CBR(b,a); s.d3=nn.Sequential(DS(d,d),DS(d,d)); s.d2=nn.Sequential(DS(c,c),DS(c,c)); s.d1=nn.Sequential(DS(b,b),DS(b,b)); s.d0=nn.Sequential(DS(a,a),DS(a,a)); s.out=nn.Conv2d(a,out,1)
    def forward(s,x):
        x=x/127.5-1; e0=s.e0(s.stem(x)); e1=s.e1(e0); e2=s.e2(e1); e3=s.e3(e2); e4=s.e4(e3)
        up=lambda t,r:F.interpolate(t,size=r.shape[2:],mode='nearest')
        y=s.d3(e3+up(s.l3(e4),e3)); y=s.d2(e2+up(s.l2(y),e2)); y=s.d1(e1+up(s.l1(y),e1)); y=s.d0(e0+up(s.l0(y),e0)); return s.out(y)

def exportar(origen,destino):
    """pesos en un byte, con su escala por canal, y la normalización ya metida en ellos"""
    sd=torch.load(origen); ops=[]; blob=b''
    n=Net(); n.load_state_dict(sd); n.eval()
    def conv(c,bn,relu):
        nonlocal blob
        w=c.weight.detach().clone(); b=c.bias.detach().clone() if c.bias is not None else torch.zeros(w.shape[0])
        if bn is not None:
            g=bn.weight/torch.sqrt(bn.running_var+bn.eps); w=w*g[:,None,None,None]; b=b+bn.bias-bn.running_mean*g
        w=w.detach().numpy(); s=np.maximum(np.abs(w).reshape(len(w),-1).max(1),1e-9)/127; q=np.round(w/s[:,None,None,None]).astype(np.int8); blob+=q.tobytes()
        ops.append(dict(t='conv',a=c.in_channels,b=c.out_channels,k=c.kernel_size[0],st=c.stride[0],d=c.dilation[0],dw=int(c.groups>1),relu=int(relu),s=[float('%.5g'%v) for v in s],z=[float('%.5g'%v) for v in b.detach().numpy()]))
    def cbr(m): conv(m[0],m[1],True)
    def ds(m):
        if m.r: ops.append(dict(t='keep'))
        cbr(m.dw); cbr(m.pw)
        if m.r: ops.append(dict(t='add'))
    def seq(s): [ds(m) for m in s]
    cbr(n.stem); seq(n.e0)
    ops.append(dict(t='keep'))
    seq(n.e1)
    ops.append(dict(t='keep'))
    seq(n.e2)
    ops.append(dict(t='keep'))
    seq(n.e3)
    ops.append(dict(t='keep'))
    seq(n.e4)
    for l,d in ((n.l3,n.d3),(n.l2,n.d2),(n.l1,n.d1),(n.l0,n.d0)): cbr(l); ops.append(dict(t='up')); ops.append(dict(t='add')); seq(d)
    conv(n.out,None,False)
    h=json.dumps(dict(kind='muros',ops=ops),separators=(',',':')).encode(); open(destino,'wb').write(struct.pack('<I',len(h))+h+blob); print(destino,4+len(h)+len(blob),'bytes')
