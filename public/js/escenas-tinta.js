/* Mesa: lo que se mueve en cada fondo del launcher.

   Un programa por escena. Parten de las fotos por luces de tools/escenas (que
   suman en lineal) y de su profundidad, y ponen en directo lo que en la
   realidad no se está quieto: fuego, agua, niebla, nubes, lluvia, lava y luz.
   escenas.js explica el conjunto; aquí solo hay tinta. */

/* ---------- Lo común ---------- */
export const COMUN = `
precision highp float;
uniform vec2 uR,uM; uniform float uT,uE,uC,uFx,uNear,uTan,uBTan; uniform vec4 uK,uBK; uniform vec3 uP,uX,uY,uZ,uBP,uBX,uBY,uBZ;
uniform sampler2D uL0,uL1,uL2,uL3,uD,uF,uS,uN,uW; uniform vec4 uQ[16];
const float AS=1.7777778;
float S(float a,float b,float x){ return smoothstep(a,b,x); }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
vec4 h4(vec2 i){ return texture2D(uN,(floor(i)+.5)/256.); }
float h1(float n){ return h4(vec2(n,floor(n/256.)+91.)).r; }
float ns(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return texture2D(uN,(i+f+.5)/256.).g; }
/* Las nubes de ruido (tres octavas en r, cuatro en g) vienen ya sumadas en una textura: ver NUBES */
vec2 nub(vec2 p){ p*=16.; vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return texture2D(uW,(i+f+.5)/1024.).rg; }
float fb3(vec2 p){ return nub(p).r; }
float fbm(vec2 p){ return nub(p).g; }
/* Las fotos: guardadas con curva para no perder las sombras */
vec3 luz(sampler2D s,vec2 uv,float k){ return pow(texture2D(s,uv).rgb,vec3(2.4))*k; }
/* La misma foto muy borrosa: la luz que hay en el aire por ahí */
vec3 aire(sampler2D s,vec2 uv,float k){ return pow(texture2D(s,uv,5.5).rgb,vec3(2.4))*k; }
/* La hoja de datos: cercanía, cielo y hasta dos máscaras, una sobre otra */
float hoja(vec2 uv,float fila,float n){ return texture2D(uD,vec2(uv.x,(n-1.-fila+clamp(uv.y,.003,.997))/n)).r; }
/* La cámara */
vec3 rayo(vec2 uv){ vec2 q=(uv-.5)*2.*uTan; return normalize(uZ+uX*q.x+uY*q.y/AS); }
vec3 fuego(float x){ float e=x*x; return e*vec3(5.2,1.75,.34)+e*e*vec3(2.4,2.5,1.3); }
/* El latido de cada luz de fuego: lento, medio y rápido. Lo calcula escenas.js, una vez por fotograma */
uniform float uV[12];
/* Un fotograma del cuaderno de fuego simulado (8 por fila, 64 en total) */
float hojaFuego(sampler2D s,vec2 p,float f){ f=mod(f,64.); vec2 c=vec2(mod(f,8.),floor(f/8.)); return texture2D(s,vec2((c.x+clamp(p.x,.01,.99))/8.,1.-(c.y+1.-clamp(p.y,.005,.995))/8.)).r; }
/* m: dónde está el pie en la foto y cuánto mide allí un metro. alto: metros que ocupa el cuaderno */
float llama(sampler2D s,vec2 uv,vec4 m,float alto,float asp,float sd){
  vec2 p=(uv-m.xy)*vec2(AS,1.)/(m.z*alto); p.x/=asp; p.y+=.035; if(abs(p.x)>.5||p.y<0.||p.y>1.) return 0.;
  if(fract(sd*.37)>.5) p.x=-p.x; p.x+=.5; float t=uT*22.+sd*61.7,f=floor(t); float x=max(0.,mix(hojaFuego(s,p,f),hojaFuego(s,p,f+1.),t-f)-.035)*1.036; return pow(x,1.15)*S(0.,.10,p.x)*S(1.,.90,p.x)*S(1.,.85,p.y)*mix(.30,1.,S(.03,.13,p.y)); }
/* Bruma en capas: cada una a su distancia, para que lo cercano la tape. suelo: hasta dónde llega; alto: cómo se va perdiendo */
float bruma(vec2 uv,float z,float z0,float z1,float suelo,float alto,float esc,vec2 viento){
  vec3 d=rayo(uv); float s=0.,k=dot(d,uZ); for(int i=0;i<5;i++){ float f=(float(i)+.5)/5.,zi=z0*pow(z1/z0,f); vec3 q=uP+d*zi/k;
    float n=fb3(vec2(q.x*esc+float(i)*7.7,q.y*esc*.7+q.z*esc*1.7)+viento*uT*(.7+.3*f)); s+=S(.34,.78,n)*exp(-max(0.,q.z-suelo)/alto)*S(0.,zi*.10,z-zi); } return s/5.; }
/* Motas y pavesas: puntos que flotan por capas */
float motas(vec2 uv,float d,float vel,float sd,float gr){ vec2 g=uv*vec2(AS,1.)*d+vec2(sin(uT*.23+sd)*.5,-uT*vel),i=floor(g),f=fract(g)-.5; vec4 r=h4(i+sd*17.); vec2 c=(r.xy-.5)*.7+.12*vec2(sin(uT*(1.+r.z)+r.w*40.),cos(uT*(.8+r.w)+r.z*40.));
  return step(.80,r.w)*exp(-dot(f-c,f-c)*gr)*(.45+.55*sin(uT*(1.5+3.*r.z)+r.x*50.)); }
/* La foto se asoma: lo cercano se mueve más que lo lejano */
#ifndef FILAS
#define FILAS 2.
#endif
float cerca(vec2 uv){ float q=hoja(uv,0.,FILAS); return q*q; }
/* La hoja trae las siluetas ensanchadas, que es lo que pide el asomo; para la niebla y el tono se deshace, o cada columna saldría con un cerco */
float lejos(vec2 uv){ vec2 e=vec2(2.6/960.,0.),g=vec2(0.,2.6/540.); float q=min(cerca(uv),min(min(cerca(uv+e),cerca(uv-e)),min(cerca(uv+g),cerca(uv-g)))); return uNear/max(q,.0008); }
vec2 asoma(vec2 uv,float amp){ vec2 o=(uM*vec2(.55,.4)+vec2(sin(uT*.13),.55*cos(uT*.097))*.6)*amp; vec2 z=(uv-vec2(uFx,.52))*uE*.35; vec2 v=uv; for(int i=0;i<3;i++){ float q=cerca(v); v=uv+o*(q-.3)-z*q; } return clamp(v,.002,.998); }
/* Lo mismo para algo que está a una distancia fija (una llama): si no, se torcería con el fondo que tiene detrás */
vec2 ancla(vec2 uv,float amp,float dist){ vec2 o=(uM*vec2(.55,.4)+vec2(sin(uT*.13),.55*cos(uT*.097))*.6)*amp; float q=min(1.,uNear/dist); return uv+o*(q-.3)-(uv-vec2(uFx,.52))*uE*.35*q; }
vec3 tono(vec3 x){ x=max(x,0.); x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14); return pow(clamp(x,0.,1.),vec3(1./2.2)); }
`;

/* El ruido con el que se hacen niebla, humo, nubes y lava se suma una sola vez, al arrancar: hacerlo en cada
   punto y fotograma era la mitad del gasto en un portátil sin gráfica propia. Las octavas giran con una matriz
   de enteros para que la textura case consigo misma por los bordes */
export const NUBES = `
precision highp float; uniform sampler2D uN;
float e(vec2 i){ return texture2D(uN,(mod(i,64.)+.5)/256.).g; }
float ns(vec2 p){ vec2 i=floor(p),f=p-i,u=vec2(1.,0.); f=f*f*(3.-2.*f); return mix(mix(e(i),e(i+u),f.x),mix(e(i+u.yx),e(i+1.),f.x),f.y); }
void main(){ vec2 p=(gl_FragCoord.xy-.5)/16.; float a=.5,s=0.,t=0.; for(int i=0;i<4;i++){ s+=a*ns(p); if(i==2) t=s/.875; p=mat2(2.,1.,-1.,2.)*p+13.1; a*=.5; } gl_FragColor=vec4(t,s/.9375,0.,1.); }`;

/* Encaja la foto en la pantalla, sea apaisada o de móvil, y tiene en cuenta
   que en el escritorio el panel de la derecha tapa parte */
export const PIE = `
void main(){ vec2 f=gl_FragCoord.xy/uR-.5; float a=uR.x/uR.y; vec2 w=a>AS?vec2(1.,AS/a):vec2(a/AS,1.); w*=.95;
  float cx=mix(uFx,.5-uC*w.x,S(1.,1.5,a)); vec2 c=clamp(vec2(cx,.5),w*.5+.004,.996-w*.5); vec2 foco=vec2(uFx,.52);
  vec2 uv=c+f*w; uv=foco+(uv-foco)*(1.-.30*uE);
  gl_FragColor=vec4(tono(escena(uv)),1.); }`;

/* ---------- Las escenas ----------
   fotos: qué imagen lleva cada muestreador. centro: qué parte de la foto manda
   en una pantalla estrecha. puntos: las marcas que usa el programa, en orden. */
export const ESCENAS = {
  /* La cripta: antorchas que alumbran de verdad y algo verde que respira en la tumba */
  cripta: {
    centro: .55, puntos: ["llama", "tumba", "rey"],
    fotos: { uL0: "cripta-fuego", uL1: "cripta-lejos", uL2: "cripta-verde", uL3: "cripta-luna", uD: "cripta-datos", uF: "antorcha" },
    tinta: `
vec3 escena(vec2 uv){ vec2 v=asoma(uv,.016); float z=lejos(v);
  float a=uV[1],b=uV[2],lado=S(.35,.65,v.x),f1=mix(a,b,lado),f2=mix(uV[3],uV[4],lado); float g=.62+.30*sin(uT*.55)+.35*ns(vec2(uT*.9,3.));
  vec3 c=luz(uL0,v,uK.x)*f1+luz(uL1,v,uK.y)*f2+luz(uL2,v,uK.z)*g*2.2+luz(uL3,v,uK.w)*1.2;
  /* La niebla del suelo coge la luz que tiene cerca */
  float n=bruma(uv,z,2.6,24.,.0,.55,.55,vec2(.05,-.06)); vec3 l=aire(uL0,v,uK.x)*f1+aire(uL1,v,uK.y)*f2+aire(uL2,v,uK.z)*g*4.+aire(uL3,v,uK.w); c=mix(c,l*1.1+vec3(.004,.010,.008)*g,min(.85,n*1.7));
  /* Lo que sale de la tumba: hilos que suben, se retuercen y se deshacen */
  vec4 t=uQ[8]; vec2 q=(ancla(uv,.016,t.w)-t.xy)*vec2(AS,1.)/t.z; float s=0.,sube=max(q.y,0.); for(int i=0;i<3;i++){ float k=float(i); vec2 w=q; w.x+=(k-1.)*.55+(fb3(vec2(q.y*.55-uT*.32,k*9.+uT*.05))-.5)*(.7+sube*.55); s+=exp(-w.x*w.x*(26./(1.+sube*2.2)))*(.35+.9*fbm(vec2(w.x*3.,q.y*1.1-uT*.75)+k*5.)); }
  s*=S(-.1,.5,q.y)*S(4.4,.8,q.y); c+=vec3(.05,.62,.27)*s*s*.42*g;
  c+=vec3(.05,.7,.3)*exp(-dot(q-vec2(0.,.6),q-vec2(0.,.6))*.30)*.10*g;
  for(int i=0;i<8;i++){ vec4 m=uQ[i]; vec2 a=ancla(uv,.016,m.w); float sd=float(i)+1.; c+=fuego(llama(uF,a,m,.78,.5,sd))*(.75+.35*uV[i+1]); vec2 e=(a-m.xy-vec2(0.,m.z*.16))*vec2(AS,1.)/m.z; c+=vec3(1.,.40,.11)*.05/(1.+dot(e,e)*9.)*uV[i+1]*S(2.2,.0,length(e)); }
  c+=vec3(1.,.62,.3)*(motas(uv,9.,.05,1.,900.)+motas(uv,17.,.035,2.,700.)*.6)*.10; return c; }`
  },

  /* El bosque: setas que respiran, luciérnagas y la luna entre la niebla */
  bosque: {
    centro: .60, puntos: ["seta", "claro"],
    fotos: { uL0: "bosque-luna", uL1: "bosque-setas", uD: "bosque-datos", uS: "luna" },
    tinta: `
vec3 bicho(vec2 uv,float z,float k){ vec4 r=h4(vec2(k,11.)),s=h4(vec2(k,29.)); float t=uT*(.10+.10*r.x)+r.y*60.; vec3 p=vec3(1.+(r.x-.5)*9.+1.5*sin(t*1.7+s.x*9.)+.6*sin(t*4.1),3.2+13.*s.y+1.2*cos(t*1.3),.5+1.9*s.z*s.z+.45*sin(t*2.3+r.z*9.)+.15*sin(t*7.));
  vec3 d=p-uP; float w=dot(d,uZ); vec2 q=vec2(.5)+vec2(dot(d,uX),dot(d,uY)*AS)/(w*2.*uTan); float on=S(.35,.75,.5+.5*sin(uT*(.9+r.w)+s.w*40.)); vec2 e=(uv-q)*vec2(AS,1.)*w; float d2=dot(e,e);
  return vec3(.85,1.,.35)*on*(exp(-d2*1500.)*2.8+.0016/(d2+.004)*S(.25,0.,d2))*S(-.4,.1,z-w); }
vec3 escena(vec2 uv){ vec2 v=asoma(uv,.017); float q=cerca(v); /* Un soplo mueve hojas y helechos */
  float aire1=ns(vec2(uv.x*3.-uT*.35,uT*.22)); v+=vec2(ns(uv*34.+uT*.8)-.5,ns(uv*31.-uT*.7+9.)-.5)*.0035*aire1*S(.12,.45,q)*S(.42,.18,uv.y); float z=lejos(v);
  float nube=.72+.45*fb3(vec2(uT*.045,2.)); float res=.70+.42*sin(uT*.8+v.x*9.)*.5+.30*ns(vec2(uT*.6,v.x*5.));
  vec3 L=luz(uL0,v,uK.x)*nube,M=luz(uL1,v,uK.y)*res; L*=mix(vec3(.50,.60,.66),vec3(1.),S(.0,.9,L.g)); vec3 c=L*.80+M*1.35;
  vec2 lu=vec2(.605,.845),e=(uv-lu)*vec2(AS,1.); float r=length(e),lejano=S(30.,62.,z);
  /* Haces: la luna se cuela entre los troncos y la niebla los enseña */
  float an=atan(e.x,-e.y); float hz=fb3(vec2(an*7.+uT*.03,uT*.05))*fb3(vec2(an*17.-uT*.045,4.)); hz=S(.16,.50,hz)*S(1.15,.1,r)*S(.0,.35,-e.y+.12); c+=vec3(.22,.42,.48)*hz*.17*nube*S(5.,26.,z);
  float n=bruma(uv,z,3.,60.,.25,1.5,.20,vec2(.055,.02)); vec3 l=aire(uL0,v,uK.x)*nube*.62+aire(uL1,v,uK.y)*res*1.7; c=mix(c,l+vec3(.010,.020,.022),min(.8,n*1.35));
  c+=vec3(.50,.74,.80)*(.020/(r*r*9.+.05))*nube*lejano*.55; float cara=S(.0,.05,.052-r); if(r<.056){ vec2 m=e/.052*.5+.5; vec3 t=texture2D(uS,m).rgb; c=mix(c,t*t*vec3(1.5,1.62,1.62)*nube+.1,S(.054,.050,r)*lejano*.92); }
  for(int i=0;i<12;i++) c+=bicho(uv,z,float(i)); c+=vec3(.12,.8,.7)*(motas(uv,13.,.03,5.,800.)+motas(uv,22.,.02,8.,600.)*.6)*.16; return c; }`
  },

  /* El dragón: el ojo, que mira, se dilata con la luz y parpadea */
  dragon: {
    centro: .58, puntos: ["ojo", "borde", "hocico"], defs: "#define FILAS 3.\n",
    fotos: { uL0: "dragon-fuego", uL1: "dragon-luna", uL2: "dragon-cerrado-fuego", uL3: "dragon-cerrado-luna", uD: "dragon-datos", uF: "hoguera" }, otra: "dragon-cerrado",
    tinta: `
const float OA=.47,OR=.485;
float cierra(float t){ return S(0.,.10,t)*S(.42,.16,t); }
float guino(){ float T=5.7,k=floor(uT/T),t=uT-k*T-1.2-h1(k*3.+9.)*2.6; float b=cierra(t); if(h1(k*5.+2.)>.68) b=max(b,cierra(t-.46)); return max(b,.05+.10*fb3(vec2(uT*.21,7.))); }
vec3 iris(vec2 q,float w,vec3 E,float lado){ float r=length(q); vec2 d=q/(r+1e-4); float f=fbm(d*11.+r*d.yx*1.6),g=fbm(d*27.+r*d.yx*3.+9.),m=fbm(q*8.+f*2.2),v=1.-abs(fbm(q*5.+d*3.+4.)*2.-1.);
  vec3 c=mix(vec3(1.25,.80,.16),vec3(1.05,.36,.035),S(.12,.46,r+.16*(f-.5))); c=mix(c,vec3(.42,.045,.008),S(.42,.86,r+.18*(g-.5))); c*=.35+1.25*S(.25,.75,f*.6+g*.5); c*=.55+.75*S(.30,.62,m); c=mix(c,vec3(.10,.012,.004),pow(v,9.)*.55*S(.15,.5,r)); c*=1.+.8*lado;
  /* La pupila: una raja con el canto deshilachado */
  float y=q.y/.50,e=w*pow(max(0.,1.-y*y),1.05)*(1.+.05*sin(q.y*17.+sign(q.x)*2.)+.10*(g-.5)); float a=abs(q.x)-e; c+=vec3(1.3,.75,.16)*exp(-max(a,0.)*24.)*.45*S(1.05,.7,abs(y)); c*=mix(1.,S(-.004,.020,a),S(1.02,.96,abs(y))); return c*E*S(.98,.80,r); }
vec3 escena(vec2 uv){ vec2 v=asoma(uv,.012); v.y+=.0016*sin(uT*.85)*S(0.,.6,cerca(v)); 
  float br=uV[1]*.9,fl=pow(max(0.,sin(uT*.23+1.)),14.); float F=br*(1.+1.1*fl),N=.88+.14*fb3(vec2(uT*.2,5.));
  vec4 o=uQ[0]; vec2 ax=(uQ[1].xy-o.xy)*vec2(AS,1.); float k=length(ax)/OA; ax/=k*OA; vec2 p=(v-o.xy)*vec2(AS,1.)/k; p=vec2(dot(p,ax),dot(p,vec2(-ax.y,ax.x)));
  float e=clamp(p.x/OA,-1.,1.),s=1.-pow(abs(e),2.1); float T=.235*pow(max(s,0.),.78)*(1.+.16*e),B=-.185*pow(max(s,0.),.92)*(1.-.22*e),M=-.0925*s*(1.-.22*e),b=guino(); 
  vec3 c=luz(uL0,v,uK.x)*F*1.25+luz(uL1,v,uK.y)*N*1.1; float en=S(.35,.65,hoja(v,2.,3.)); float ta=mix(T,M,b),ba=mix(B,M,b*b);
  if(en>.01){ vec3 E=c*1.25; 
    /* La mirada: salta de un sitio a otro, y sigue al ratón */
    float J=2.3,j=floor(uT/J),t=S(0.,.07,fract(uT/J)); vec2 g0=vec2(h1(j*7.),h1(j*7.+3.))-.5,g1=vec2(h1(j*7.+7.),h1(j*7.+10.))-.5; vec2 g=mix(g0,g1,t)*vec2(.20,.10)+uM*vec2(.24,.12)+vec2(-.05,.01)+.006*vec2(ns(vec2(uT*5.,1.)),ns(vec2(uT*5.,7.)));
    vec3 n=vec3(p/OR,0.); n.z=sqrt(max(.02,1.-dot(n.xy,n.xy))); vec3 gd=normalize(vec3(g,1.)),gx=normalize(cross(vec3(0.,1.,0.),gd)),gy=cross(gd,gx); vec2 q=vec2(dot(n,gx),dot(n,gy)); q*=1.-.10*(1.-dot(q,q));
    float w=mix(.125,.055,S(.55,1.7,F))+.012*sin(uT*1.7); vec3 I=iris(q*1.02,w,E,dot(q,vec2(-.62,.55))*1.2+.25*fl)+vec3(.9,.30,.03)*.05*S(.9,.2,length(q))*S(w*.8,w*1.6,abs(q.x));
    I=mix(vec3(.035,.012,.008)*E*3.,I,S(1.02,.92,length(q)));
    /* Lo que brilla en la córnea: la ventana de luna, el fuego y la humedad del párpado */
    vec3 h=n; h.xy+=(vec2(ns(p*22.),ns(p*22.+7.))-.5)*.02; vec2 l=(h.xy-vec2(-.30,.235)); l=rot(.35)*l; float lu=S(.110,.045,abs(l.x))*S(.072,.018,abs(l.y+l.x*l.x*1.6)); I+=vec3(.55,.74,1.)*lu*(.55+.9*S(-.07,.06,l.y))*N*S(.0,.012,abs(l.x+.012));
    vec2 fq=(h.xy-vec2(.33,-.33))/vec2(.30,.27)+vec2(.5,.12); fq.x+=(fq.y-.3)*(fq.y-.3)*.5; if(fq.x>0.&&fq.x<1.&&fq.y>0.&&fq.y<1.){ float ff=uT*20.,f0=floor(ff); float a=mix(hojaFuego(uF,fq,f0),hojaFuego(uF,fq,f0+1.),ff-f0); I+=fuego(a)*.42*F; }
    I+=vec3(.16,.22,.34)*pow(1.-n.z,3.)*.5*N; float me=p.y-ba; I+=(vec3(1.,.55,.25)*.9*F+vec3(.4,.5,.7)*.3)*exp(-pow((me-.010)/.0036,2.))*.55*S(.30,.75,fb3(vec2(p.x*17.,3.)));
    I*=S(-.01,.10,ta-p.y)*.75+.25; c=mix(c,I,en); }
  /* El párpado, estirado desde la foto con el ojo cerrado */
  { float up=T+.07,dn=B-.06,yy=p.y,w=0.; if(p.y>ta){ yy=M+(p.y-ta)*(up-M)/max(.01,up-ta); w=p.y<T?1.:S(up,T,p.y)*S(0.,.35,b); } else if(p.y<ba){ yy=M-(ba-p.y)*(M-dn)/max(.01,ba-dn); w=p.y>B?1.:S(dn,B,p.y)*S(0.,.35,b); } w*=step(abs(e),.999)*max(S(.02,.10,s),0.);
    if(w>0.){ vec2 z=ax*p.x+vec2(-ax.y,ax.x)*yy; z=o.xy+z*k/vec2(AS,1.); vec3 L=luz(uL2,z,uBK.x)*F*1.25+luz(uL3,z,uBK.y)*N*1.1; c=mix(c,L,w); } }
  /* El aliento: humo que sale del hocico y se enciende con el fuego */
  { vec2 h=(uv-uQ[2].xy)*vec2(AS,1.); float y=h.y+.12; float n=fbm(vec2(h.x*4.2+.6*fb3(vec2(y*3.-uT*.25,4.)),y*2.6-uT*.30)),m=fbm(vec2(h.x*9.+n*2.,y*5.-uT*.55)); float d=exp(-pow((h.x+.12*sin(y*5.-uT*.5)*y)/(.10+.34*max(y,0.)),2.))*S(-.05,.16,y)*S(1.05,.15,y)*S(.34,.80,n*.6+m*.45)*(.55+.45*sin(uT*.85-1.)); c=mix(c,vec3(.34,.13,.055)*F*S(.9,.0,y)+vec3(.055,.075,.115),d*.62); }
  float n=fb3(uv*vec2(3.,2.2)+vec2(-uT*.05,-uT*.09)); c+=vec3(.30,.085,.018)*F*S(.72,.0,uv.y)*n*n*.24; 
  for(int i=0;i<15;i++){ float j=float(i); vec4 h=h4(vec2(j,51.)); float T0=4.+5.*h.x,q=uT/T0+h.y,t=fract(q),a=floor(q); vec2 w=vec2(h1(a*3.+j*7.)*1.15-.05+.07*sin(t*7.+j)+t*.10,-.05+t*(.65+.5*h.z)); vec2 g=(uv-w)*vec2(AS,1.); float z=.6+1.9*h.w*h.w; g=vec2(g.x+g.y*.5*sin(t*6.+j),g.y*.7)/z; c+=vec3(3.,1.05,.20)*exp(-dot(g,g)*170000.)*S(1.,.4,t)*S(0.,.08,t)*(.6+.4*sin(uT*15.+j*9.))*(.5+fl+.5); }
  return c; }`
  },

  /* El castillo del lago: aurora, reflejo con ondas de verdad y un dragón de paso */
  castillo: {
    centro: .60, puntos: ["puente"],
    fotos: { uL0: "castillo-luna", uL1: "castillo-ventanas", uL2: "castillo-aurora", uD: "castillo-datos", uS: "luna", uF: "dragon-vuelo" },
    tinta: `
#define AGUA hoja(v,2.,3.)
const vec3 LU=vec3(.2150,.9072,.3616);
/* Cortinas: se sube por la altura y en cada capa se mira cuánto cae cerca del pliegue */
vec3 aurora(vec3 d){ if(d.z<.03) return vec3(0.); vec3 s=vec3(0.); vec2 b0=d.xy/(d.z+.16); float j=.25+.5*h4(gl_FragCoord.xy).r; for(int i=0;i<18;i++){ float f=(float(i)+j)/18.,h=.62+f*.62; vec2 p=b0*h; float w=(ns(vec2(p.x*1.1+uT*.020,3.))-.5)*1.5+(ns(vec2(p.x*3.1-uT*.045,8.))-.5)*.42;
    float a=p.y-1.55-w,b=exp(-a*a*75.)+.7*exp(-(a-.62)*(a-.62)*55.); if(b<.012) continue; b*=.25+1.5*pow(ns(vec2(p.x*9.+uT*.16,3.)),2.)+.45*ns(vec2(p.x*26.-uT*.30,8.)); b*=mix(.25,1.,S(.25,.65,ns(vec2(p.x*.9-uT*.03,12.))));
    vec3 t=mix(vec3(.09,1.,.42),vec3(.10,.55,.85),S(.10,.45,f)); t=mix(t,vec3(.60,.13,.72),S(.38,.95,f)); s+=t*b*exp(-f*2.1); } return s*.155*S(.03,.16,d.z); }
vec3 cielo(vec3 d,float fino){ float h=max(d.z,0.); vec3 c=mix(vec3(.020,.036,.070),vec3(.0035,.006,.018),S(0.,.55,h)); c+=vec3(.02,.05,.055)*exp(-h*9.);
  float cl=fbm(vec2(d.x/(d.z+.22)*1.4+uT*.010,1.4/(d.z+.22)+uT*.004)); float nb=S(.50,.82,cl)*S(.03,.15,h);
  if(fino>.5){ vec2 g=vec2(atan(d.x,d.y),asin(d.z))*vec2(120.,120.),i=floor(g),f=fract(g)-.5; vec4 r=h4(i); vec2 o=f-(r.xy-.5)*.7; c+=step(.72,r.z)*mix(vec3(.7,.82,1.),vec3(1.,.88,.7),r.x)*exp(-dot(o,o)*(900.-560.*r.w))*pow(r.w,7.)*2.4*(.75+.25*sin(uT*(2.+3.*r.y)+r.x*40.))*S(.02,.2,h);
    g=g*2.3+31.; i=floor(g); f=fract(g)-.5; r=h4(i+77.); o=f-(r.xy-.5)*.7; c+=step(.6,r.z)*vec3(.8,.88,1.)*exp(-dot(o,o)*260.)*r.w*r.w*.08; }
  c+=aurora(d); float m=acos(clamp(dot(d,LU),-1.,1.)); vec3 x=normalize(cross(LU,vec3(0.,0.,1.))),y=cross(x,LU); if(m<.046){ vec2 q=vec2(dot(d,x),dot(d,y))/.0445*.5+.5; vec3 t=texture2D(uS,q).rgb; c=mix(c,t*t*vec3(1.75,1.80,1.85),S(.0455,.0435,m)); }
  c+=vec3(.42,.52,.70)*(.00060/(m*m+.0022)+.020*exp(-m*5.)); c=mix(c,vec3(.030,.045,.075)+vec3(.50,.58,.72)*.16*exp(-m*4.5),nb*.72); return c; }
vec3 foto(vec2 v){ float t=v.x*61.+floor(v.y*90.); return luz(uL0,v,uK.x)*.95+luz(uL1,v,uK.y)*(.9+.12*ns(vec2(uT*1.7,floor(v.x*90.)+floor(v.y*60.)*7.)))+luz(uL2,v,uK.z)*(.75+.5*ns(vec2(uT*.16,1.))); }
vec3 escena(vec2 uv){ vec2 v=asoma(uv,.010); float ag=AGUA,z=lejos(v); vec3 d=rayo(uv),c;
  if(ag<.5){ float cl=hoja(v,1.,3.); c=foto(v); float hz=1.-exp(-max(0.,z-90.)*.00075); c=mix(c,vec3(.016,.030,.052)+vec3(.006,.035,.028),hz*.9*(1.-cl)); float n=bruma(uv,z,70.,320.,1.,7.,.020,vec2(.05,.0)); c=mix(c,vec3(.030,.050,.075)+aire(uL1,v,uK.y)*.5,min(.75,n*1.3)*(1.-cl)); if(cl>.01) c=c*(1.-cl)+cielo(d,1.)*cl;
    /* El dragón: cruza despacio, por detrás del castillo y delante de la luna */
    float t=mod(uT*.021+.36,1.45)-.2; vec2 o=vec2(1.02-t*.98,.80+.045*sin(t*7.)+.05*t),q=(v-o)*vec2(AS,1.)/.120; q=rot(-.10*cos(t*7.))*q; if(abs(q.x)<.5&&abs(q.y)<.5){ float f=uT*17.*(.75+.25*S(-.3,.4,sin(uT*.21))),k=floor(f); vec2 w=q+.5; float a=0.,b=0.; vec2 e=vec2(mod(k,6.),floor(mod(k,30.)/6.)); vec4 A=texture2D(uF,vec2((e.x+w.x)/6.,1.-(e.y+1.-w.y)/5.)); k+=1.; e=vec2(mod(k,6.),floor(mod(k,30.)/6.)); vec4 B=texture2D(uF,vec2((e.x+w.x)/6.,1.-(e.y+1.-w.y)/5.)); A=mix(A,B,fract(f)); c=mix(c,pow(A.rgb,vec3(2.4))*.30+vec3(.006,.012,.018),A.a*cl); }
    return c; }
  /* El agua: cada punto mira al reflejo según la pendiente de sus ondas */
  vec3 r=vec3(d.xy,-d.z); float dist=uP.z/max(.0025,-d.z); vec2 p=uP.xy+d.xy*dist; float calma=S(.25,.75,fb3(p*.018+vec2(uT*.01,0.))); vec3 s=vec3(0.); float k=0.;
  float a1=(ns(p*vec2(.55,1.3)+uT*vec2(.21,.42))-.5)+(ns(p*vec2(1.5,3.1)-uT*vec2(.35,-.66)+7.)-.5)*.6,a2=(ns(p*vec2(.17,.34)+uT*vec2(-.05,.13)+3.)-.5); float dt=1./(1.+dist*.018),am=mix(.35,1.,calma);
  for(int i=0;i<5;i++){ float f=(float(i)-2.)/2.; float dy=(a1*.030*dt+a2*.018+f*.022*(.35+.65*(1.-dt)))*am,dx=(a1*.008+a2*.006)*dt*am; vec2 w=v+vec2(dx,dy); if(hoja(w,2.,3.)<.6) w=v+vec2(dx,-abs(dy)); float g=1.-abs(f)*.55; float cl=hoja(w,1.,3.); s+=foto(w)*(1.-cl)*g; k+=g; } s/=k;
  float cl=hoja(v+vec2(0.,(a1*.03*dt+a2*.018)*am),1.,3.); vec3 rr=normalize(r+vec3((a1*.10*dt+a2*.05)*am,0.,(a1*.16*dt+a2*.09)*am)); rr.z=abs(rr.z); vec3 ci=cl>.01?cielo(rr,0.):vec3(0.); float fr=.05+.95*pow(1.-min(1.,-d.z*1.35),4.); c=(s+ci*cl)*fr+vec3(.0015,.006,.009); c=mix(foto(v+vec2(0.,.005)),c,S(.5,.97,ag));
  /* Camino de luna: destellos donde la onda da la cara */
  vec3 h=normalize(LU-d); float gl=pow(max(0.,1.-abs(h.x+(a1*.35+a2*.2)*.5)*7.),3.); c+=vec3(.75,.82,.95)*gl*S(.42,.62,ns(p*vec2(.9,2.6)+uT*vec2(.4,.9)))*.16*S(400.,30.,dist);
  float n=bruma(uv,dist,14.,240.,.2,1.3,.03,vec2(.05,.0)); c=mix(c,vec3(.026,.046,.066),min(.6,n*1.1)); return c; }`,
    defs: "#define FILAS 3.\n"
  },

  /* El faro: mar de temporal, rayos que alumbran la roca y un barco que aguanta */
  tormenta: {
    centro: .66, puntos: ["lente", "roca", "barco", "farol"], otra: "barco",
    fotos: { uL0: "tormenta-gris", uL1: "tormenta-rayo", uL2: "tormenta-faro", uL3: "barco-faroles", uD: "tormenta-datos", uF: "barco-gris", uS: "barco-rayo" },
    tinta: `
/* Un rayo cada pocos segundos: dos o tres golpes seguidos. x: fuerza; y: dónde cae */
vec2 relam(){ float s=0.,u=0.; for(int i=0;i<2;i++){ float T=6.3+4.1*float(i),k=floor(uT/T+float(i)*.37),t=(fract(uT/T+float(i)*.37))*T; float a=h1(k*3.+float(i)*50.)*T*.5; t-=a; float b=step(0.,t)*(exp(-t*9.)+.75*step(.13,t)*exp(-(t-.13)*11.)+.55*step(.31,t)*exp(-(t-.31)*5.)); if(b>s){ s=b; u=h1(k*7.+float(i)*31.+5.); } } return vec2(s,u); }
/* El oleaje: ondas de cresta afilada que se empujan unas a otras */
float ola(vec2 p){ float a=1.,f=.115,s=0.,w=0.,an=.35; for(int i=0;i<6;i++){ vec2 d=vec2(sin(an),-cos(an)); float x=dot(d,p)*f+uT*sqrt(9.8*f)*.80,v=exp(sin(x)-1.); p+=d*v*cos(x)*a*1.15/f*.20; s+=v*a; w+=a; an+=1.93+.4*float(i); a*=.78; f*=1.27; } return ((s+.41)/4.39-.36)*7.4; }
/* La misma, con las ondas pequeñas y su pendiente (yz) */
vec3 olas(vec2 p){ float a=1.,f=.115,an=.35; vec3 s=vec3(0.); for(int i=0;i<14;i++){ vec2 d=vec2(sin(an),-cos(an)); float x=dot(d,p)*f+uT*sqrt(9.8*f)*.80,v=exp(sin(x)-1.),c=v*cos(x)*a; p+=d*c*1.15/f*.20; s+=vec3(v*a,d*c*f); an+=1.93+.4*float(i); a*=.78; f*=1.27; } return vec3((s.x/4.39-.36)*7.4,s.yz*1.69); }
vec3 nubes(vec3 d,vec2 r){ float h=max(d.z,.0); vec2 p=d.xy/(h+.20); p.y*=.8; float q=fbm(p*.75+vec2(uT*.035,uT*.012)); float n=fbm(p*1.25+q*1.7+vec2(uT*.055,0.)); vec3 c=mix(vec3(.020,.027,.036),vec3(.085,.105,.125),S(.32,.80,n)*(.45+.55*q)); c+=vec3(.05,.06,.07)*exp(-h*8.);
  float u=d.x/d.y,b=(r.y-.5)*1.1; float g=exp(-pow((u-b)*2.0,2.)); c+=vec3(.55,.66,1.)*r.x*(g*(.25+1.5*S(.40,.85,n)*S(.65,.25,q))+.05); return c; }
float rama(float u,float y,float s){ return (fb3(vec2(y*9.,s))-.5)*.16+(ns(vec2(y*46.,s+3.))-.5)*.022; }
vec3 escena(vec2 uv){ vec2 v=asoma(uv,.008); vec3 d=rayo(uv); vec2 re=relam(); float cl=hoja(v,1.,2.),z=lejos(v)/dot(d,uZ);
  float gi=uT*.62; vec3 len=uP+rayo(uQ[0].xy)*uQ[0].w/dot(rayo(uQ[0].xy),uZ); vec3 c=nubes(d,re);
  /* El rayo que se ve caer */
  { float u=d.x/d.y,b=(re.y-.5)*1.1,y=d.z/d.y; float k=u-b-rama(u,y,re.y*90.); float w=.00055/(abs(k)+.0008); float k2=u-b-rama(u,y,re.y*90.)-(y-.30)*.55*step(y,.30)-(ns(vec2(y*30.,8.))-.5)*.03; w+=.00022/(abs(k2)+.0009)*step(y,.30)*S(.08,.2,y); c+=vec3(.75,.84,1.)*w*re.x*re.x*S(-.01,.03,y)*S(.62,.42,y)*1.7; }
  float giro=pow(max(0.,cos(gi+1.57)),24.)+pow(max(0.,-cos(gi+1.57)),24.); vec3 F=luz(uL0,v,uK.x)*1.35+luz(uL1,v,uK.y)*(re.x*1.25+.035)+luz(uL2,v,uK.z)*(.85+.5*giro); c=mix(c,F,1.-cl); float fondo=cl>.5?1e4:z;
  /* El barco, montado en la ola que le toca */
  vec2 bp=vec2(-21.,100.); float o0=ola(bp),o1=ola(bp+vec2(9.,0.)),o2=ola(bp-vec2(9.,0.)); { vec3 e=d; vec2 q=vec2(dot(e,uBX),dot(e,uBY))/dot(e,uBZ)/uBTan; vec2 pie=vec2(0.,-.43); q=rot(-clamp((o1-o2)*.030,-.16,.16)+.025*sin(uT*.7))*(q-pie)+pie; q.y-=(o0*.55+.3)/(102.*uBTan); vec2 b=q*vec2(.5,.5*AS)+.5; if(b.x>.002&&b.x<.998&&b.y>.002&&b.y<.998&&cl>.5){ vec4 G=texture2D(uF,b); vec3 B=pow(G.rgb,vec3(2.4))*uBK.x*1.5+pow(texture2D(uS,b).rgb,vec3(2.4))*uBK.y*(re.x*1.25+.03)+pow(texture2D(uL3,b).rgb,vec3(2.4))*uBK.z*(.8+.4*uV[3]); c=c*(1.-G.a)+B*S(.02,.12,G.a); if(G.a>.5) fondo=100.; }
    for(int i=3;i<6;i++){ vec2 g=(b-uQ[i].xy)*vec2(AS,1.); c+=vec3(1.,.50,.16)*.0011/(dot(g,g)+.0009)*uV[i]*.55; } }
  /* El mar: se camina el rayo hasta tocar la ola */
  if(d.z<.012){ float t=max(6.,(uP.z-3.6)/max(.004,-d.z)),toca=0.,h=0.; for(int i=0;i<28;i++){ vec3 p=uP+d*t; h=ola(p.xy); float g=p.z-h; if(g<.0016*t){ toca=1.; break; } t+=max(.10+t*.004,g*.62)/(max(.10,-d.z)+.34); if(t>420.) break; }
    /* De refilón no siempre llega a tocarla: vale el plano del mar */
    if(toca<.5&&d.z<-.0035){ toca=1.; t=min(420.,uP.z/-d.z); }
    if(toca>.5&&t<fondo){ vec2 p=uP.xy+d.xy*t; p+=(vec2(ns(p*3.1+uT*.9),ns(p*2.7-uT*.8))-.5)*.10*S(60.,8.,t); vec3 O=olas(p); float a=O.x; vec3 N=normalize(vec3(-O.yz,1.)); N=normalize(mix(N,vec3(0.,0.,1.),S(60.,420.,t)*.7)); vec3 R=reflect(d,N); R.z=abs(R.z); float fr=.03+.97*pow(1.-max(0.,dot(N,-d)),5.);
      vec3 ag=vec3(.004,.013,.018)+vec3(.010,.040,.043)*S(-.4,3.0,a)*(.55+re.x*3.); vec3 w=mix(ag,mix(vec3(.050,.064,.078),vec3(.022,.030,.040),S(0.,.6,R.z))+vec3(.34,.42,.62)*re.x*(.15+exp(-pow((R.x/max(.1,R.y)-(re.y-.5)*1.1)*2.,2.))),fr);
      /* Espuma: en las crestas, en vetas que arrastra el viento, y contra la roca */
      float ve=fbm(p*vec2(.55,.16)+vec2(uT*.35,uT*.05)); float es=S(1.5,3.3,a+ve*1.7-.6)*S(.40,.70,fbm(p*1.5+vec2(uT*.14,0.))*.7+.3*ns(p*7.)); es+=S(.62,.84,ve)*S(.35,.7,fbm(p*2.6))*.20; float ro=length((p-vec2(27.,94.))*vec2(.82,1.)); es+=S(38.,25.,ro+4.*fb3(p*.2+uT*.3))*S(.30,.62,fbm(p*.7-uT*.25))*.9; float cerca1=S(3.,0.,fondo-t); es+=cerca1*.6*step(fondo,900.)*S(.35,.65,fbm(p*1.7-uT*.4));
      es+=S(.66,.78,ns(p*vec2(.9,.35)+vec2(uT*.5,0.)))*S(.5,2.,a)*.35*ns(p*5.); es=clamp(es,0.,1.); vec3 le=vec3(.135,.165,.190)+vec3(.75,.85,1.1)*re.x; vec3 haz=vec3(0.); vec3 q=vec3(p,a)-len; float dl=length(q.xy); vec2 bd=vec2(cos(gi),sin(gi)); float al=pow(abs(dot(q.xy/dl,bd)),220.); haz=vec3(1.,.80,.48)*(al*2.2*S(170.,10.,dl)+3./(8.+dl*dl*.03)*.25); w=mix(w,le*(.55+.45*N.z)+haz*.55,es*.85)+haz*(.05+fr*.30)*(.3+.7*pow(max(0.,dot(N,normalize(-q))),2.));
      vec3 bb=vec3(-21.,98.,4.)-vec3(p,a); w=min(w,vec3(.9)); w+=vec3(1.,.45,.13)*.6*exp(-abs(bb.x)*.16-abs(bb.y)*.10)*fr*S(.4,.7,ns(p*1.3+uT))*.8;
      w=mix(w,nubes(normalize(vec3(d.xy,.004)),re)*.96,1.-exp(-t*.0066)); c=w; fondo=t; } }
  /* El haz del faro, hecho de lluvia iluminada */
  for(int i=0;i<2;i++){ vec3 b=vec3(cos(gi)*(i==0?1.:-1.),sin(gi)*(i==0?1.:-1.),-.012); vec3 w=uP-len; float A=dot(d,b),D=dot(d,w),E=dot(b,w),q=1.-A*A; float s=(E-A*D)/q,t=(A*E-D)/q; s=max(s,0.); t=max(0.,A*s-D); t=min(t,fondo); s=max(0.,dot(uP+d*t-len,b)); vec3 e=uP+d*t-len-b*s; float r=.55+s*.030; float k=exp(-dot(e,e)/(r*r))/(1.+s*.020)/sqrt(q+.004); c+=vec3(1.,.82,.52)*k*.115*(.8+.3*ns(vec2(s*.05-uT*.8,3.)))*S(260.,60.,s); float ha=max(0.,dot(b,normalize(uP-len))); vec2 g=(uv-uQ[0].xy)*vec2(AS,1.); c+=vec3(1.,.84,.56)*(pow(ha,90.)*(.012/(dot(g,g)+.004)+.25*exp(-abs(g.y)*38.)*exp(-abs(g.x)*2.4))); }
  { vec2 g=(uv-uQ[0].xy)*vec2(AS,1.); c+=vec3(1.,.72,.36)*.0011/(dot(g,g)+.0009)*.6; }
  /* Rociones: la ola que rompe levanta agua */
  { vec2 q=(uv-uQ[1].xy)*vec2(AS,1.); for(int i=0;i<3;i++){ float k=float(i),T=4.7+k*1.3,ph=uT/T+k*.37,n=floor(ph),f=fract(ph); vec2 o=vec2((h1(n*5.+k*40.)-.62)*.52,-.03-.02*k); vec2 e=q-o; float al=.20*sqrt(max(0.,f*3.2-f*f*3.2))+.01; float s=S(1.,.0,length(e/vec2(.050+.12*f,al)))*S(-.012,.03,e.y); s*=S(.30,.80,fbm(e*vec2(34.,17.)-vec2(-f*2.,f*9.)+n*7.)+.22*(1.-f)); c=mix(c,vec3(.17,.20,.23)+vec3(.8,.9,1.1)*re.x,s*.80*S(1.,.55,f)); } }
  c=mix(c,vec3(.060,.075,.090)+vec3(.30,.37,.55)*re.x*.5,.10+.16*S(60.,300.,min(fondo,300.))*(.5+fb3(uv*3.+vec2(-uT*.25,uT*.1))));
  for(int i=0;i<4;i++){ float k=float(i),e=1.+k*.75; vec2 p=(uv*vec2(AS,1.)); p.x+=p.y*(.20+.03*k)+.02*sin(uT*.3); p*=vec2(34.,2.6)*e; p.y+=uT*(9.5-k*1.1)*1.05; float col=floor(p.x); p.y+=h1(col+k*70.)*17.; vec4 r=h4(vec2(col,floor(p.y)+k*31.)); vec2 f=fract(p)-.5; float s=step(.40+.30*S(2.5,0.,k),r.x)*S(.5,.0,abs(f.y)*(1.2+r.y))*exp(-pow((f.x-(r.z-.5)*.6)*(9.+3.*k),2.)); c+=vec3(.55,.66,.76)*s*(.050-.007*k)*(1.+re.x*7.+giro*.8); } return c; }`
  },

  /* El portal: el anillo de piedra, su remolino y rocas que no pesan */
  portal: {
    centro: .545, puntos: ["centro", "flota"], otra: "portal-rocas",
    fotos: { uL0: "portal-portal", uL1: "portal-cielo", uL2: "portal-rocas-portal", uL3: "portal-rocas-cielo", uD: "portal-datos" },
    tinta: `
vec3 noche(vec3 d){ float h=max(d.z,0.); vec3 c=mix(vec3(.085,.040,.085),vec3(.012,.010,.040),S(0.,.42,h)); c+=vec3(.30,.10,.09)*exp(-h*9.)*.26; c*=.35+.65*S(-.10,.03,d.z); vec2 p=vec2(d.x/d.y,h)*2.6; float a=fbm(p*1.3+vec2(uT*.006,2.)),b=fbm(p*2.1+a*1.9+vec2(-uT*.008,7.)); c+=vec3(.28,.10,.42)*S(.42,.86,b)*.38+vec3(.05,.16,.36)*S(.45,.9,a)*.40;
  vec2 g=vec2(d.x/d.y,d.z/d.y)*95.; for(int i=0;i<2;i++){ vec2 k=floor(g),f=fract(g)-.5; vec4 r=h4(k+float(i)*57.); vec2 o=f-(r.xy-.5)*.7; c+=step(.66,r.z)*mix(vec3(.7,.78,1.),vec3(1.,.82,.72),r.x)*exp(-dot(o,o)*(150.-70.*r.w))*pow(r.w,4.)*1.5*(.7+.3*sin(uT*(1.5+3.*r.y)+r.x*40.))*S(.02,.18,h); g=g*2.1+19.; }
  float n=fbm(vec2(d.x/(h+.16)*.7+uT*.014,1./(h+.16)*.8)); return mix(c,vec3(.060,.040,.085)+vec3(.16,.06,.05)*exp(-h*6.),S(.50,.80,n)*.62*S(.0,.08,h)); }
vec3 escena(vec2 uv){ vec2 v=asoma(uv,.015); float z=lejos(v); vec4 m=uQ[0]; vec2 q=(ancla(uv,.015,m.w)-m.xy)*vec2(AS,1.)/(m.z*2.9); float r=length(q),an=atan(q.y,q.x);
  float pu=.80+.16*sin(uT*1.15)+.30*(ns(vec2(uT*2.2,4.))-.5)+.18*(ns(vec2(uT*7.,9.))-.5); float cl=hoja(v,1.,2.); vec3 P=luz(uL0,v,uK.x);
  /* Las runas se encienden por turnos alrededor del anillo */
  float ani=S(.98,1.02,r)*S(1.36,1.30,r)*S(15.8,15.,z); float turno=.42+1.25*pow(.5+.5*cos(an+uT*.62),5.)+.35*pow(.5+.5*cos(an*2.-uT*.41),7.); P*=mix(1.,turno,ani*S(.25,1.2,max(P.r,max(P.g,P.b)))); 
  vec3 c=P*pu*1.15+luz(uL1,v,uK.y)*1.15; c=mix(c,vec3(.050,.036,.080),(1.-exp(-max(0.,z-26.)*.0032))*(1.-cl)); c=c*(1.-cl)+noche(rayo(uv))*cl;
  /* Dentro: un pozo de espirales a tres profundidades */
  if(r<1.06&&z>14.6){ vec3 s=vec3(0.); float bo=.020*(fb3(vec2(an*3.,uT*1.1))-.5); for(int i=0;i<4;i++){ float k=float(i),de=1.+k*.55; vec2 w=q*de+uM*.05*k; float R=length(w)+1e-3; w=rot(1.9/(R+.32)-uT*(.34-.05*k)+k*1.7)*w; float n=fbm(w*2.1+k*9.+vec2(0.,uT*.07)); float f=fbm(w*vec2(5.5,5.5)+n*2.6-uT*.10); float h=S(.40,.92,n*.62+f*.50); s+=mix(vec3(.10,.10,.62),vec3(.78,.42,1.25),h)*h*h*(1.15-k*.20)*S(1.45,.2,R/de*1.0); }
    float nu=exp(-r*r*9.); s+=vec3(.60,.62,1.35)*nu*1.5*pu+vec3(1.,.95,1.3)*exp(-r*r*60.)*1.6; s+=vec3(.018,.012,.070); float ri=1.-abs(r-.985+bo); s+=vec3(.50,.40,1.4)*pow(max(0.,ri),16.)*1.0+vec3(1.,.9,1.6)*pow(max(0.,ri),90.)*1.6;
    /* Arcos que saltan del borde al centro */
    for(int i=0;i<3;i++){ float k=float(i),t=uT*(.9+.2*k)+k*3.1,n=floor(t),f=fract(t); float a0=h1(n*3.+k*17.)*6.283; vec2 w=rot(a0)*q; float y=w.y-(fb3(vec2(w.x*5.+n*7.,k+uT*2.5))-.5)*.42*S(1.,.3,w.x)-(ns(vec2(w.x*26.,n+uT*9.))-.5)*.05; s+=vec3(.75,.72,1.6)*.0042/(abs(y)+.004)*S(.12,.3,w.x)*S(1.,.9,w.x)*exp(-f*5.)*1.6; }
    c=mix(c,s*(.85+.3*pu),S(1.045,.985,r+bo)); }
  c+=vec3(.34,.22,1.)*(.045/(abs(r-1.)*abs(r-1.)*9.+.16)+.10*exp(-r*r*.75))*pu*S(4.,1.,r)*.75;
  float n=bruma(uv,z,2.6,30.,.05,.60,.42,vec2(.045,.05)); vec3 l=aire(uL0,v,uK.x)*pu*1.5+aire(uL1,v,uK.y)*1.2; c=mix(c,l+vec3(.012,.009,.022),min(.8,n*1.6));
  /* Las rocas que flotan suben, bajan y se mecen, cada una a su aire */
  for(int i=1;i<10;i++){ vec4 f=uQ[i]; if(f.z<=0.) continue; float k=float(i); vec2 o=vec2(sin(uT*.31+k*2.3)*.004,sin(uT*(.42+.05*k)+k*1.9)*.014)+(uv-v)*-1.2; vec2 p=uv-o-f.xy; float s=.16*sin(uT*.23+k*1.3); p=(rot(s)*(p*vec2(AS,1.)))/vec2(AS,1.); float R=f.z*(i<4?1.25:.95)*1.; if(length(p*vec2(AS,1.))<R*.98){ vec2 w=f.xy+p; vec4 A=texture2D(uL2,w); vec3 b=pow(A.rgb,vec3(2.4))*uBK.x*pu*1.3+luz(uL3,w,uBK.y)*1.2; c=c*(1.-A.a)+b*S(.02,.12,A.a); } }
  /* Chispas que el remolino se traga */
  for(int i=0;i<13;i++){ float k=float(i); vec4 h=h4(vec2(k,41.)); float t=fract(uT*(.045+.05*h.x)+h.y),R=mix(2.6,.15,t*t),a=h.z*6.283+t*5.5+k; vec2 w=vec2(cos(a),sin(a)*.92)*R; float d=dot(q-w,q-w); c+=mix(vec3(.4,.5,1.4),vec3(1.1,.6,1.4),h.w)*.00022/(d+.00012)*S(0.,.12,t)*S(1.,.86,t)*.30; }
  c+=vec3(.5,.45,1.)*(motas(uv,11.,.03,3.,900.)+motas(uv,19.,.05,6.,700.)*.7)*.14; return c; }`
  },

  /* La taberna: la chimenea manda; las velas acompañan */
  taberna: {
    centro: .60, puntos: ["fuego", "vela"],
    fotos: { uL0: "taberna-hoguera", uL1: "taberna-velas", uL2: "taberna-noche", uD: "taberna-datos", uF: "hoguera" },
    tinta: `
vec3 vela(vec2 uv,vec4 m,float k,float lt){ if(m.z<=0.) return vec3(0.); vec2 q=(uv-m.xy)*vec2(AS,1.)/m.z; q.y+=.008; float so=(ns(vec2(uT*1.3,k*9.))-.5)*.0030+(ns(vec2(uT*5.,k*5.))-.5)*.0014; float al=.052*(.90+.20*ns(vec2(uT*3.,k*7.))); float y=q.y/al; vec3 c=vec3(0.); if(y>-.2&&y<1.25){ q.x-=so*y*y; float w=.0092*pow(max(0.,y+.06),.42)*pow(max(0.,1.10-y),.72)*1.55; float d=S(w,w*.45,abs(q.x)); float nu=S(.30,.0,length(vec2(q.x/.006,(y-.16)/.20))); c+=vec3(3.6,1.9,.62)*d*S(-.02,.35,y)+vec3(.05,.12,.7)*S(.2,-.02,y)*d; c*=1.-.45*nu; }
  float r2=dot(q-vec2(0.,.02),q-vec2(0.,.02)); return c+vec3(1.,.50,.17)*(.00075/(r2+.0010))*S(.30,.0,sqrt(r2))*(.6+.4*lt); }
vec3 escena(vec2 uv){ vec2 v=asoma(uv,.018); vec4 m=uQ[0]; vec2 fv=ancla(uv,.018,m.w),q=(fv-m.xy)*vec2(AS,1.)/m.z;
  /* El aire caliente tiembla delante del fuego */
  float ca=S(1.3,.2,abs(q.x))*S(-.1,.5,q.y)*S(2.4,.8,q.y); v+=(vec2(ns(vec2(v.x*90.,v.y*50.-uT*3.4)),ns(vec2(v.x*80.+9.,v.y*46.-uT*3.)))-.5)*.0016*ca; float z=lejos(v);
  float f=.80*uV[1]+.24*(ns(vec2(uT*3.3,6.))-.4),g=.86+.22*(uV[5]-.8); vec3 c=luz(uL0,v,uK.x)*f*1.5+luz(uL1,v,uK.y)*g*1.1+luz(uL2,v,uK.z)*1.5;
  /* El hueco del hogar, más oscuro que la foto: si no, la llama no se recorta */
  c*=1.-.66*S(m.w-.45,m.w-.15,z)*S(1.35,1.2,abs(q.x))*S(-.02,.12,q.y)*S(2.1,1.9,q.y);
  float x=llama(uF,fv,vec4(m.x-.12*m.z,m.y+.10*m.z,m.zw),1.9,.95,2.),y=llama(uF,fv,vec4(m.x+.20*m.z,m.y+.02*m.z,m.zw),1.55,1.15,5.),w=llama(uF,fv,vec4(m.x-.02*m.z,m.y-.06*m.z,m.zw),1.15,1.6,9.); c+=fuego(min(1.,x*1.15))+fuego(min(1.,y*1.1))*.8+fuego(w)*.6; c+=vec3(1.,.36,.08)*.10/(1.+dot(q-vec2(0.,.45),q-vec2(0.,.45))*3.)*f;
  /* Ascuas: respiran al rojo */
  c*=1.+.5*S(.34,.05,length((q-vec2(0.,-.02))*vec2(.55,1.6)))*(ns(q*14.+uT*.4)-.35);
  for(int i=0;i<16;i++){ float k=float(i); vec4 h=h4(vec2(k,63.)); float T=1.6+2.*h.x,p=uT/T+h.y,n=floor(p),t=fract(p); vec2 o=vec2((h1(n*3.+k*13.)-.5)*.9+.16*sin(t*9.+k)*t,.25+t*1.9); float d=dot(q-o,q-o); c+=vec3(2.6,.9,.18)*exp(-d*9000.)*S(1.,.3,t)*S(0.,.1,t); }
  for(int i=1;i<9;i++) c+=vela(ancla(uv,.018,uQ[i].w),uQ[i],float(i),uV[i]);
  /* Humo de pipa colgado de las vigas y polvo a contraluz */
  float n=bruma(uv,z,1.6,9.,3.2,.0001+1.4,.45,vec2(.030,.012)); vec3 l=aire(uL0,v,uK.x)*f+aire(uL1,v,uK.y)*g+aire(uL2,v,uK.z)*1.4; c=mix(c,l*1.25,min(.34,n*.62)); c+=(vec3(1.,.55,.22)*.10+l*.7)*(motas(uv,10.,.012,1.,1300.)+motas(uv,18.,.016,4.,1000.)*.7)*.8; return c; }`
  },

  /* La fragua: un río de lava que baja de la boca del león */
  fragua: {
    centro: .55, puntos: ["hierro", "fogon"], defs: "#define FILAS 4.\n",
    fotos: { uL0: "fragua-lava", uL1: "fragua-brasas", uL2: "fragua-ambiente", uD: "fragua-datos", uF: "hoguera" },
    tinta: `
/* Lava: corteza que se cuartea y se arrastra, y al rojo blanco por las grietas */
vec3 lava(vec2 p,float vel,float vivo){ float t=uT*vel; vec3 s=vec3(0.); float k=0.; for(int i=0;i<2;i++){ float f=fract(uT*.055+float(i)*.5),w=1.-abs(f*2.-1.); vec2 q=p+vec2(0.,t)+vec2(0.,(f-.5)*1.1*S(1.5,.2,abs(p.x))); q+=(vec2(fb3(q*.9+3.),fb3(q*.9+17.))-.5)*.9; float a=fbm(q*1.5+float(i)*9.),b=fbm(q*4.2+a*2.+float(i)*5.); float gr=1.-abs(a*2.-1.),g2=1.-abs(b*2.-1.); float c=pow(gr,7.)*1.3+pow(g2,9.)*.55+S(.58,.80,a)*.65+vivo; float cos1=S(.34,.62,b)*(1.-min(1.,c)); c=c*c*.9; vec3 L=vec3(1.,.21,.025)*c*2.1+vec3(1.,.62,.16)*c*c*c*1.5; L=mix(L,vec3(.055,.013,.006)+vec3(.5,.07,.01)*c,cos1*.88); s+=L*w; k+=w; } return s/k; }
vec3 escena(vec2 uv){ vec2 v=asoma(uv,.013); float z0=lejos(v); float ca=S(3.,20.,z0)*S(.25,.0,abs(uv.x-.55+(.5-uv.y)*.12)-.05); v+=(vec2(ns(vec2(v.x*70.,v.y*44.-uT*2.6)),ns(vec2(v.x*64.+9.,v.y*40.-uT*2.3)))-.5)*.0020*ca; float z=lejos(v); vec3 d=rayo(v);
  float f=.88+.20*(fb3(vec2(uT*.7,3.))-.5)*2.,b=.72*uV[2]+.2; vec3 LA=luz(uL0,v,uK.x),c=LA*f*1.25+luz(uL1,v,uK.y)*b*1.3+luz(uL2,v,uK.z)*1.2; float a=hoja(v,2.,4.),e=hoja(v,3.,4.);
  if(a>.01){ float t=(uP.z+.55)/max(.004,-d.z); vec2 p=uP.xy+d.xy*t-vec2(2.2,0.); float bo=S(.9,1.5,abs(p.x)); vec3 l=lava(p*vec2(1.,.8),.42,.04+.5*S(19.,26.,p.y)); l*=.75+.5*(1.-bo); l+=vec3(1.,.35,.06)*bo*.35; c=mix(c,l*1.15,S(.3,.7,a)); }
  if(e>.01){ float t=25.75/max(.1,d.y)*1.; vec3 w=uP+d*(25.75-uP.y)/d.y; vec2 p=vec2(w.x-2.2,w.z); float ca1=p.y; vec2 q=vec2(p.x*(3.2-.10*p.y),p.y*.42+uT*1.5+.05*(6.-p.y)*(6.-p.y)); q.x+=.35*sin(q.y*1.7+p.x)*.4; float n=fbm(q*vec2(1.3,1.1)),m=fbm(q*vec2(3.4,1.5)+n*2.2+5.); float k=S(.30,.85,n*.6+m*.55); vec3 l=mix(vec3(.85,.10,.010),vec3(2.9,1.20,.26),k*k)+vec3(2.,1.5,.6)*pow(k,6.); c=mix(c,l*(1.05+.25*sin(p.x*3.)),S(.25,.75,e)); }
  float n=bruma(uv,z,3.,34.,1.,4.5,.16,vec2(.03,-.09)); vec3 l=aire(uL0,v,uK.x)*f*.62+aire(uL1,v,uK.y)*b+aire(uL2,v,uK.z); c=mix(c,l+vec3(.012,.007,.005),min(.55,n*.95));
  { vec4 m=uQ[1]; float x=llama(uF,ancla(uv,.013,m.w),vec4(m.x,m.y-.02*m.z,m.zw),1.15,1.3,4.)*S(-.5,.1,z-m.w+1.2); c+=fuego(x)*.62; vec4 h=uQ[0]; vec2 q=(ancla(uv,.013,h.w)-h.xy)*vec2(AS,1.)/h.z; c+=vec3(1.,.30,.05)*.10/(1.+dot(q,q)*14.)*b; }
  /* Chispas: suben con el aire caliente, dan vueltas y se apagan */
  for(int i=0;i<18;i++){ float k=float(i); vec4 h=h4(vec2(k,87.)); float T=3.4+4.*h.x,p=uT/T+h.y,t=fract(p),s=floor(p); vec3 w=vec3(2.2+(h1(s*3.+k*7.)-.5)*3.+1.1*sin(t*5.+k*2.)*t,1.5+20.*h.z*h.z,-.4+t*(5.+4.*h.w)); vec3 r=w-uP; float Z=dot(r,uZ); vec2 o=vec2(.5)+vec2(dot(r,uX),dot(r,uY)*AS)/(Z*2.*uTan); vec2 g=(uv-o)*vec2(AS,1.)*Z; g=vec2(g.x+g.y*.4*sin(t*5.+k),g.y*.6); c+=vec3(3.2,1.15,.22)*exp(-dot(g,g)*2600.)*S(1.,.45,t)*S(0.,.05,t)*(.6+.4*sin(uT*17.+k*9.))*step(Z-.3,z); }
  return c; }`
  },

  /* La cascada: sol de mañana, sombras de nubes y agua que no para */
  cascada: {
    centro: .60, puntos: ["pie", "repisa", "labio"], defs: "#define FILAS 4.\n",
    fotos: { uL0: "cascada-sol", uL1: "cascada-cielo", uD: "cascada-datos", uS: "cascada-fondo" },
    tinta: `
vec3 cielo(vec2 v){ vec3 s=vec3(0.); vec2 q=v; for(int i=0;i<2;i++){ float f=fract(uT*.010+float(i)*.5),w=1.-abs(f*2.-1.); s+=pow(texture2D(uS,clamp(q+vec2((f-.5)*.075,(f-.5)*.012)*(.4+q.y),.001,.999)).rgb,vec3(2.2))*w; } return s*1.25; }
vec3 foto(vec2 v,float so){ return luz(uL0,v,uK.x)*so*1.05+luz(uL1,v,uK.y)*1.0; }
/* El agua que cae: hebras a dos velocidades, que se rompen en espuma */
float hebras(vec2 v,vec4 a,vec4 b){ float t=clamp((v.y-a.y)/(b.y-a.y),0.,1.),x=(v.x-mix(a.x,b.x,t))*AS/mix(a.z,b.z,t); float y=sqrt(max(0.,1.-t)+.02)*3.4; float n=fbm(vec2(x*1.9,y*1.2-uT*1.15)),m=fbm(vec2(x*5.2+n*1.6,y*2.3-uT*1.9)),k=ns(vec2(x*15.,y*5.-uT*3.6)); return n*.42+m*.48+k*.16; }
vec3 escena(vec2 uv){ vec2 v=asoma(uv,.012); float q=cerca(v),z=lejos(v),ag=hoja(v,2.,4.),ca=hoja(v,3.,4.),cl=hoja(v,1.,4.); vec3 d=rayo(uv);
  /* El viento, en ráfagas, por las hojas */
  float ra=ns(vec2(uv.x*2.5-uT*.30,uT*.16)); if(ag<.3&&ca<.1&&cl<.6) v+=vec2(ns(uv*46.+uT*1.1)-.5,(ns(uv*42.-uT*.9+9.)-.5)*.6)*.0030*(.35+ra)*S(.004,.10,q); vec3 p=uP+d*z/dot(d,uZ);
  float so=mix(.34,1.12,S(.36,.60,fb3(p.xy*.030+vec2(-uT*.030,uT*.008)))); vec3 c;
  if(ag>.5){ float D=uP.z/max(.003,-d.z); vec2 w=uP.xy+d.xy*D; vec2 pie=vec2(7.9,50.6); float R=length(w-pie); float dt=1./(1.+D*.020); vec2 u=w*vec2(.9,1.7); float a1=(ns(u+uT*vec2(.3,.55))-.5)+(ns(u*2.4-uT*vec2(.5,-.8)+7.)-.5)*.55,a2=ns(w*.32+uT*vec2(-.1,.16))-.5; a2+=sin(R*2.4-uT*4.6)*.42*exp(-R*.085); vec3 s=vec3(0.); float k=0.;
    for(int i=0;i<6;i++){ float f=(float(i)-2.5)/2.5; float dy=a1*.026*dt+a2*.020+f*.016*(1.-dt*.6); vec2 e=v+vec2((a1*.008+a2*.006)*dt,dy); if(hoja(e,2.,4.)<.6) e=v+vec2(0.,-abs(dy)); float cc=hoja(e,1.,4.),g=1.-abs(f)*.5; float ey=2.*uQ[0].y-e.y,hc=max(hoja(vec2(e.x-.006,ey),3.,4.),hoja(vec2(e.x+.006,ey),3.,4.)); vec3 fe=foto(e,so); if(hc>.02) fe=mix(fe,vec3(.50,.56,.58)*(.40+.52*so)*(.45+.9*S(.30,.75,ns(vec2(e.x*150.,e.y*16.+uT*1.6+f*3.)))),hc); s+=mix(fe,cielo(vec2(e.x,1.-e.y*.6)),cc)*g; k+=g; } s/=k;
    float fr=.09+.91*pow(1.-min(1.,-d.z*1.15),4.); vec3 fo=mix(vec3(.030,.085,.075),vec3(.070,.120,.085),S(26.,4.,D))*(.35+.65*so); c=s*fr+fo*(1.-fr); float es=S(15.,1.5,R+4.*fb3(w*.6-uT*.4))*S(.36,.72,fbm(w*1.3+normalize(w-pie)*-uT*.9)); c=mix(c,vec3(.74,.80,.82)*(.45+.6*so),es*.85);
    vec3 h=normalize(vec3(-.68,.33,.64)-d); float gl=pow(max(0.,dot(normalize(vec3(-a1*.5-a2*.3,-a1*.6-a2*.3,1.)),h)),240.); c+=vec3(1.,.90,.68)*gl*1.6*so; }
  else { c=foto(v,so); if(ca>.02){ float su=step(uQ[1].y-.004,v.y); vec4 a=su>.5?uQ[1]:uQ[0],b=su>.5?uQ[2]:uQ[1]; float h=hebras(v,a,b); float hondo=fbm(vec2((v.x-a.x)*AS/a.z*.8,v.y*9.+uT*.55)); vec3 l=mix(vec3(.10,.17,.19),vec3(.40,.50,.53),S(.22,.50,h)); l=mix(l,vec3(.98,1.,.97),S(.46,.80,h+.22*(hondo-.5))); l*=(.40+.52*so)*(.62+.40*S(.25,.70,hondo));
    /* Al asomar por el labio aún es lámina: verde y lisa */
    if(su>.5){ float la=S(b.y-.045,b.y-.004,v.y); l=mix(l,vec3(.20,.34,.33)*(.5+.7*so)+.12*h,la*.75); }
    c=mix(c,l,S(.05,.55,ca)*(.66+.34*S(.26,.46,h))); }
    float hz=1.-exp(-max(0.,z-22.)*.0085); c=mix(c,vec3(.50,.60,.66)*(.55+.45*so),hz*.38*(1.-cl)); if(cl>.01) c=mix(c,cielo(v),cl); }
  /* Agua pulverizada: nubes que nacen al pie y se las lleva el aire */
  for(int j=0;j<2;j++){ vec4 m=j==0?uQ[0]:uQ[1]; vec2 e=(uv-m.xy)*vec2(AS,1.)/m.z; if(j==1) e*=1.9; float n=fbm(e*.34+vec2(-uT*.10,-uT*.26)),k=fbm(e*.85+n*2.+vec2(-uT*.16,-uT*.42)); float s=exp(-pow((e.x+n*2.-1.)/(6.4+max(0.,e.y)*.55),2.))*S(-1.6,.6,e.y)*exp(-max(0.,e.y)*.21)*S(.22,.72,n*.5+k*.55); s*=S(20.,44.,z)*(1.-ag*.35); c=mix(c,vec3(.86,.90,.90)*(.45+.62*so),min(.88,s*1.15)); }
  /* Rayos de sol, que las hojas dejan pasar a ratos */
  { vec2 e=(uv-vec2(-.12,1.22))*vec2(AS,1.); float an=atan(e.x,-e.y),r=length(e); float h=fb3(vec2(an*8.+uT*.020,uT*.045))*fb3(vec2(an*21.-uT*.03,3.)); c+=vec3(1.,.88,.62)*S(.16,.50,h)*S(2.0,.3,r)*.17*(.4+.6*so)*S(6.,30.,z)*(1.-cl); }
  /* Pájaros lejanos */
  if(uv.y>.5){ for(int i=0;i<7;i++){ float k=float(i); vec4 h=h4(vec2(k,19.)); float t=fract(uT*.011+.12*floor(k/4.)+.42)*1.5-.25; vec2 o=vec2(t+(h.x-.5)*.10,.80+.05*sin(t*6.+k)+(h.y-.5)*.07); vec2 e=(uv-o)*vec2(AS,1.)/(.0075+.004*h.z); if(abs(e.x)<1.2){ float al=sin(uT*(6.5+2.*h.w)+k*2.)*.55*S(-.5,.4,sin(uT*.5+k)); float y=e.y-abs(e.x)*al+.25*e.x*e.x; c=mix(c,vec3(.05,.06,.07),S(.17,.05,abs(y))*S(1.1,.85,abs(e.x))*.85*S(20.,50.,z)); } } }
  c+=vec3(1.,.95,.75)*(motas(uv,12.,.015,2.,1100.)+motas(uv,21.,.02,7.,800.)*.6)*.22*so*S(.5,.1,uv.y); return pow(max(c,0.),vec3(1.16))*1.08; }`
  }
};
