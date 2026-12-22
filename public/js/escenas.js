/* Mesa: los fondos vivos del launcher.

   Seis escenas pintadas entera y únicamente con matemáticas (shaders de
   WebGL): ni una imagen que descargar, y se mueven sin repetirse. Cada
   campaña lleva la suya.

   Se pinta en dos pasos: la escena, a una resolución que se ajusta sola a lo
   que da el aparato, y encima una composición que cambia de una a otra
   quemando la anterior como un papel, y que hace el salto de «Jugar».

   Con la pestaña escondida no se pinta nada; con «reducir movimiento» se
   pinta un solo fotograma, quieto. Sin WebGL, el launcher enseña el dibujo de
   siempre (art/entrada.svg). */

const HEAD = `
precision highp float;
uniform vec2 uR; uniform float uT; uniform vec2 uM; uniform float uC; uniform float uE;
float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ float n=h2(p); return vec2(n,h2(p+n+7.7)); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*ns(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
float fb3(vec2 p){ float a=.5,s=0.; for(int i=0;i<3;i++){ s+=a*ns(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
float box(vec2 p, vec2 b){ vec2 d=abs(p)-b; return length(max(d,0.))+min(max(d.x,d.y),0.); }
float tri(vec2 p, float w, float h){ p.x=abs(p.x); return max(dot(p-vec2(w,0.),normalize(vec2(h,w))),-p.y); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 q=p-a,r=b-a; return length(q-r*clamp(dot(q,r)/dot(r,r),0.,1.)); }
float S(float a,float b,float x){ return smoothstep(a,b,x); }
float stars(vec2 p,float d){ vec2 g=p*d,i=floor(g),f=fract(g)-.5; vec2 r=h22(i); float k=step(.86,r.x);
  f-=(r-.5)*.7; return k*S(.09*r.y+.02,0.,length(f))*(.55+.45*sin(uT*(1.+r.y*3.)+r.x*60.)); }
/* Pavesas o luciérnagas: puntos que suben por capas */
float motes(vec2 p,float d,float sp,float sz){ p*=d; p.y-=uT*sp; vec2 i=floor(p),f=fract(p)-.5; vec2 r=h22(i);
  f+=vec2(sin(uT*(.6+r.x)+r.y*6.3)*.28,(r.y-.5)*.6); float l=length(f);
  return step(.62,r.x)*(S(sz,0.,l)+.25*S(sz*5.,0.,l))*(.5+.5*sin(uT*(1.5+r.y*2.)+r.x*40.)); }
`;

const SCENES = {
  /* El castillo en el lago, con aurora, y un dragón que cruza la luna */
  castillo: `
float ridge(float x,float s,float a){ return (fbm(vec2(x*s,a*7.3))-.5)*2.; }
float castle(vec2 p){
  float d=box(p-vec2(0.,.03),vec2(.17,.05));
  d=min(d,box(p-vec2(0.,.1),vec2(.055,.13))); d=min(d,tri(p-vec2(0.,.225),.075,.13));
  d=min(d,box(p-vec2(-.105,.07),vec2(.03,.1))); d=min(d,tri(p-vec2(-.105,.165),.043,.09));
  d=min(d,box(p-vec2(.1,.09),vec2(.034,.13))); d=min(d,tri(p-vec2(.1,.215),.048,.11));
  d=min(d,box(p-vec2(.175,.04),vec2(.026,.08))); d=min(d,tri(p-vec2(.175,.115),.038,.075));
  d=min(d,box(p-vec2(-.185,.03),vec2(.024,.07))); d=min(d,tri(p-vec2(-.185,.095),.035,.07));
  d=min(d,box(p-vec2(.045,.19),vec2(.014,.06))); d=min(d,tri(p-vec2(.045,.248),.022,.06));
  float cr=step(.5,fract(p.x*42.))*.012; d=min(d,box(p-vec2(0.,.085+cr*.5),vec2(.165,.012+cr)));
  return d; }
float lights(vec2 p){ vec2 g=vec2(p.x*46.,p.y*30.),i=floor(g),f=fract(g)-.5; float r=h2(i+3.);
  float w=S(.22,.12,abs(f.x))*S(.34,.22,abs(f.y)); return w*step(.8,r)*(.7+.3*sin(uT*(2.+r*5.)+r*50.)); }
/* La silueta del dragón: cuerpo, cola, cuello y dos alas que baten */
float wing(vec2 q,float fl,float s){ vec2 el=vec2(.03,.085+.035*fl)*s, tp=vec2(-.1,.115+.1*fl)*s; float d=min(seg(q,vec2(0.),el)-.0035,seg(q,el,tp)-.0022);
  /* La membrana: del codo a la punta, y tres dedos hasta el cuerpo */
  vec2 a=el; for(int i=0;i<3;i++){ float f=float(i)+1.; vec2 b=mix(tp,vec2(-.075,-.004)*s,f/3.); vec2 pr=mix(tp,vec2(-.075,-.004)*s,(f-1.)/3.); vec2 md=mix(mix(pr,b,.5),el,.24);
    for(int j=0;j<2;j++){ vec2 u=j==0?pr:md, v=j==0?md:b; float s1=(q.x-a.x)*(u.y-a.y)-(q.y-a.y)*(u.x-a.x), s2=(q.x-u.x)*(v.y-u.y)-(q.y-u.y)*(v.x-u.x), s3=(q.x-v.x)*(a.y-v.y)-(q.y-v.y)*(a.x-v.x); float k=max(max(s1,s2),s3), k2=max(max(-s1,-s2),-s3); d=min(d,min(k,k2)*9.); } }
  float s1=(q.x)*(el.y)-(q.y)*(el.x), s2=(q.x-el.x)*(-.004*s-el.y)-(q.y-el.y)*(-.075*s-el.x), s3=(q.x+.075*s)*(.004*s)-(q.y+.004*s)*(.075*s); d=min(d,min(max(max(s1,s2),s3),max(max(-s1,-s2),-s3))*9.); return d; }
float dragon(vec2 p){
  float fl=sin(uT*2.7),d=9.; vec2 a=vec2(-.2,.012*sin(uT*2.1+3.)); for(int i=0;i<9;i++){ float f=float(i+1)/9.; float x=mix(-.2,.075,f); vec2 b=vec2(x,.016*sin(x*17.-uT*2.4)*(1.-f*.5)-.01*fl*S(.5,1.,f)+.03*S(.72,1.,f)); float w=.0012+.0155*exp(-pow((f-.66)*3.4,2.)); d=min(d,seg(p,a,b)-w); a=b; }
  d=min(d,seg(p,a,a+vec2(.032,-.004))-.0062); d=min(d,seg(p,a+vec2(.028,-.003),a+vec2(.05,-.011))-.0032); d=min(d,seg(p,a+vec2(.004,.004),a+vec2(-.02,.017))-.0016);
  vec2 t=vec2(-.2,.012*sin(uT*2.1+3.)); d=min(d,length((p-t)*vec2(.6,1.4))-.007);
  vec2 q=p-vec2(.012,.012-.008*fl); d=min(d,wing(q,fl,1.)); d=min(d,wing(q-vec2(.018,.002),fl*.9+.12,.74)); return d; }
vec3 sky(vec2 p,vec2 m){
  float y=p.y; vec3 c=mix(vec3(.05,.13,.2),vec3(.012,.02,.055),S(-.05,.62,y));
  c+=vec3(.34,.16,.08)*exp(-max(y+.02,0.)*9.)*.55;
  c+=stars(p+m*.01,26.)*.9*S(0.,.35,y)+stars(p+m*.014+4.,46.)*.5*S(0.,.3,y);
  float a=0.; vec2 q=vec2(p.x*1.15+m.x*.02,y);
  for(int i=0;i<3;i++){ float f=float(i); float w=q.x+.32*fb3(vec2(q.x*1.6+f*3.,uT*.045+f))+f*.11; float base=.2+.09*f+.1*sin(w*3.+uT*.12+f*2.);
    float r=.45+.55*ns(vec2(w*17.+f*9.,uT*.35)); a=S(base-.02,base+.015,y)*exp(-(y-base)*(5.2-f))*r;
    c+=a*mix(vec3(.08,.8,.52),vec3(.42,.24,.95),clamp((y-base)*2.7+f*.16,0.,1.))*.42; }
  vec2 mo=p-vec2(.26+m.x*.012,.31+m.y*.012); float l=length(mo);
  c+=vec3(.55,.6,.62)*exp(-l*5.)*.4; float di=S(.105,.101,l); vec3 mc=vec3(.94,.92,.83)*(.74+.26*fbm(mo*16.+2.)); c=mix(c,mc,di);
  float cl=fbm(vec2(p.x*2.2-uT*.015,y*6.)); c=mix(c,vec3(.04,.07,.11)+.1*exp(-l*4.),S(.52,.8,cl)*S(.5,.1,y)*.7);
  float per=mod(uT,34.)/34.; vec2 dp=p-vec2(mix(-1.15,1.6,per),.27+.045*sin(per*8.)+.07*per); c=mix(c,vec3(.012,.016,.028),S(.002,-.001,dragon(dp*.92)));
  return c; }
vec3 land(vec2 p,vec2 m){
  vec3 c=sky(p,m); float y=p.y;
  float r1=.14+.13*ridge(p.x+m.x*.02,1.5,1.); vec3 k1=mix(vec3(.07,.12,.17),vec3(.12,.15,.17),S(-.1,.2,y)); c=mix(c,k1,S(.003,-.003,y-r1));
  float r2=.055+.12*ridge(p.x+m.x*.04+5.,2.3,2.); c=mix(c,vec3(.032,.062,.09)+.045*S(.12,-.05,y),S(.003,-.003,y-r2));
  float fog=fbm(vec2(p.x*2.4+uT*.03,y*7.)); c+=vec3(.1,.17,.2)*S(.35,.9,fog)*exp(-abs(y-.015)*17.)*.9;
  vec2 q=(p-vec2(-.06+m.x*.03,.03))*1.02; float hill=.03*exp(-q.x*q.x*16.)-.012+.018*ridge(q.x,7.,4.);
  float cd=castle(q-vec2(0.,.03)); float e=S(.002,-.002,cd); c=mix(c,vec3(.014,.024,.036)+vec3(.05,.07,.08)*S(.02,.24,q.y)*S(0.,-.02,cd)*.5,e);
  c+=e*lights(q)*vec3(1.,.62,.22)*S(-.004,-.012,cd)*1.25; c+=vec3(.5,.26,.08)*exp(-max(cd,0.)*24.)*.09;
  c=mix(c,vec3(.01,.02,.028),S(.002,-.002,q.y-hill));
  float r3=-.03+.05*ridge(p.x+m.x*.09+11.,3.4,3.)+.014*abs(ridge(p.x+m.x*.09,34.,8.)); float sd=S(.12,.75,abs(p.x-.02)); c=mix(c,vec3(.006,.013,.02),S(.002,-.002,y-r3*sd-.05*sd+.03));
  return c; }
void mainImage(out vec3 c,vec2 p){
  p.y+=.06; float sh=-.045; vec2 m=uM;
  if(p.y>sh) c=land(p,m);
  else { float d=sh-p.y; float w=(fb3(vec2(p.x*7.,d*42.+uT*.7))-.5)*(.012+d*.14); vec2 q=vec2(p.x+w,sh+d*1.05+abs(w)*.6);
    c=land(q,m)*mix(vec3(.62,.74,.82),vec3(.2,.27,.34),S(0.,.42,d)); c+=vec3(.5,.55,.55)*S(.66,.8,ns(vec2(p.x*26.,d*130.-uT*1.4)))*S(.22,.0,abs(p.x-.3))*.16*S(.45,.02,d);
    c+=vec3(.07,.11,.13)*exp(-d*30.); }
  c+=vec3(1.,.6,.2)*motes(p+m*.05,7.,.12,.045)*.34*S(.35,-.35,p.y);
}`,

  /* El ojo del dragón. Sigue al ratón, y a veces parpadea */
  dragon: `
vec3 vor(vec2 p){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.,id=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 r=g+h22(i+g)*.62+.19-f; float d=dot(r,r); if(d<a){ b=a; a=d; id=h2(i+g);} else if(d<b) b=d; } return vec3(sqrt(a),sqrt(b)-sqrt(a),id); }
void mainImage(out vec3 c,vec2 p){
  vec2 m=uM; p+=m*.012; p.y-=.045;
  float br=1.+.006*sin(uT*.9); p*=br; p*=1.02-uE*.35;
  vec2 e=p; e=rot(-.13)*e;
  float bl=pow(max(0.,1.-abs(mod(uT+3.,8.3)-4.)*5.5),.6); float open=mix(1.,.03,bl);
  float ax=e.x/.47; float lidU=.235*pow(max(0.,1.-ax*ax),.8)*open+.03*e.x; float lidD=-.17*pow(max(0.,1.-ax*ax),.95)*open+.03*e.x;
  float inside=min(lidU-e.y,e.y-lidD); float in1=S(0.,.006,inside)*S(1.,.985,abs(ax));
  /* Escamas: crecen lejos del ojo y se pliegan alrededor */
  float rr=length(e*vec2(.8,1.25)); float an=atan(e.y*1.25,e.x*.8);
  vec2 sp=vec2(an*4.8,log(rr+.05)*7.2); sp+=.25*vec2(ns(e*5.),ns(e*5.+9.)); vec3 v=vor(sp); vec3 v2=vor(e*13.+3.);
  float bump=S(0.,.34,v.y); float hgt=bump*(.7+.3*v.z)+.25*fbm(e*24.);
  vec2 L=normalize(vec2(-.5,.85)); vec2 eps=vec2(.02,0.); float hx=S(0.,.34,vor(sp+eps*6.).y)-bump, hy=S(0.,.34,vor(sp+eps.yx*6.).y)-bump;
  float lit=.5+1.1*dot(vec2(hx,-hy),L); lit=clamp(lit,0.,1.6);
  vec3 sc=mix(vec3(.045,.018,.018),vec3(.34,.075,.045),v.z*.65+.25*fbm(e*3.)); sc=mix(sc,vec3(.42,.17,.06),S(.72,1.,v.z)*.6);
  c=sc*(.13+.75*lit)*(.35+.65*bump); c*=.55+.45*v2.x*1.4;
  float glow=.72+.18*sin(uT*1.7)+.1*sin(uT*4.3);
  c+=vec3(1.,.36,.06)*exp(-max(-inside,0.)*10.)*.2*glow*(1.-in1)*bump;
  c+=vec3(.9,.25,.04)*(1.-bump)*exp(-rr*3.2)*.42*glow;
  /* El párpado: un reborde grueso alrededor */
  float rim=S(.055,.0,abs(inside+.028)); c=mix(c,vec3(.085,.026,.02)*(.6+1.5*S(-.05,-.005,inside))*(0.7+.6*fbm(vec2(an*9.,rr*30.))),rim*(1.-in1)*.9);
  c+=vec3(.7,.34,.16)*S(.01,.0,abs(inside+.045))*S(-.1,.2,e.y)*.28*(1.-in1);
  c*=mix(1.,.25,S(.42,1.15,rr));
  /* El iris */
  vec2 look=vec2(m.x*.075,m.y*.035)+.012*vec2(ns(vec2(uT*.5,1.))-.5,ns(vec2(uT*.5,8.))-.5); vec2 q=e-look-vec2(0.,.03); float r=length(q),a=atan(q.y,q.x);
  float ir=.186; vec3 ey=mix(vec3(.62,.2,.04),vec3(.12,.03,.01),S(.1,.5,length(e*vec2(.8,1.4))));
  ey+=.09*fbm(e*22.)*vec3(1.,.3,.1);
  float fil=fbm(vec2(a*9.+.9*sin(r*32.),r*9.-uT*.14)); float fi2=ns(vec2(a*34.,r*22.+uT*.1));
  vec3 iris=mix(vec3(1.,.82,.22),vec3(.93,.29,.03),S(.03,.15,r+.05*fil)); iris*=.5+1.05*fil+.35*fi2; iris=mix(iris,vec3(.2,.03,.01),S(.155,ir,r));
  iris+=vec3(1.,.86,.32)*exp(-abs(r-.07-.02*fil)*32.)*.75; iris*=glow+.1; float ii=S(ir,ir-.008,r); ey=mix(ey,iris,ii);
  float dil=.02+.012*sin(uT*.7)+.03*uE; float pu=abs(q.x)/(dil*(1.-pow(min(1.,abs(q.y)/.168),2.2))+.0004); float pp=S(1.12,.88,pu)*S(.17,.16,abs(q.y));
  ey+=vec3(1.,.6,.1)*exp(-max(pu-1.,0.)*1.6)*ii*.32; ey=mix(ey,vec3(.012,.004,.004),pp);
  ey*=S(-.005,.075,inside)*.75+.25; ey*=.62+.38*S(.2,-.15,e.y-lidU+.1);
  vec2 hl=q-vec2(-.066,.082); ey+=vec3(1.,.95,.85)*S(.026,.012,length(hl*vec2(1.,1.35)))*.9; ey+=vec3(.7,.8,1.)*S(.014,.004,length(q-vec2(.074,-.07)))*.35;
  ey+=vec3(.5,.62,.8)*S(.6,.9,fbm(vec2(q.x*7.,q.y*16.)))*S(.02,.14,e.y)*.12;
  c=mix(c,ey,in1);
  float smoke=fbm(vec2(p.x*2.,p.y*2.6-uT*.12)); c+=vec3(.24,.075,.03)*S(.45,.95,smoke)*S(.25,-.55,p.y)*.65;
  c+=vec3(1.,.45,.12)*(motes(p,6.,.42,.05)+.7*motes(p+3.,10.,.6,.06))*.95;
}`,

  /* El bosque de noche: troncos en capas, niebla, luna y luciérnagas */
  bosque: `
float trunks(vec2 p,float d,float s,out float edge){ float x=p.x*d+s; float i=floor(x),f=fract(x)-.5; float r=h1(i+s*3.7),r2=h1(i+s*9.1); float w=(.07+.15*r)*(1.+.55*exp(-(p.y+.36)*8.)); float bend=.09*sin(p.y*(2.+r2*2.)+r*6.3)+(r2-.5)*.5; float k=abs(f-bend*.6)-w*(1.-.24*p.y); k+=.012*(ns(vec2(f*40.,p.y*22.+i*7.))-.5); edge=(f-bend*.6)/w;
  float br=1.; for(int j=0;j<3;j++){ float fj=float(j); float yy=.05+.17*fj+.13*h1(i*3.+fj+s); float sd=h1(i+fj*5.+s)>.5?1.:-1.; vec2 a=vec2(bend*.6,yy),b=a+vec2(sd*(.3+.2*r),.12+.14*r2); br=min(br,seg(vec2(f,p.y),a,b)-.016*(1.-.6*S(a.x,b.x,f))); }
  float cx=(i+.5-s)/d; float on=step(.2,r2)*step(.11+.3/d,abs(cx-.1)); return min(k/d,br/d*.9)*on+(1.-on); }
void mainImage(out vec3 c,vec2 p){
  vec2 m=uM; p.y+=.02; p*=1.-uE*.2; float y=p.y;
  vec2 mo=p-vec2(.12+m.x*.01,.24+m.y*.01); float l=length(mo);
  c=mix(vec3(.05,.17,.18),vec3(.012,.035,.062),S(-.2,.55,y)); c+=vec3(.42,.7,.62)*exp(-l*3.3)*.62; c=mix(c,vec3(.93,.98,.9)*(.84+.16*fbm(mo*18.)),S(.082,.078,l)); c+=stars(p,30.)*S(.2,.5,y)*.5;
  /* Rayos de luna entre los árboles */
  float a=atan(mo.x,-mo.y); float ray=S(.42,.85,fb3(vec2(a*6.5,uT*.05))+.22*fb3(vec2(a*19.,uT*.08+4.)));
  float ed; vec3 fogC=vec3(.12,.31,.3);
  for(int i=0;i<5;i++){ float f=float(i); float dep=f/4.; vec2 q=p+m*(.006+.034*dep); q.x+=uT*.0016*(1.+f); float d=trunks(q,mix(7.5,2.1,dep),f*13.7+2.,ed);
    float k=S(.004,-.002,d); vec3 tc=mix(vec3(.06,.18,.18),vec3(.005,.013,.016),pow(dep,.62)); float rl=S(.55,1.,ed*sign(.12-q.x)); tc+=vec3(.2,.42,.36)*rl*(1.-dep*.45)*.3*S(-.3,.2,y);
    c=mix(c,tc,k);
    float gr=-.24-.05*f+.035*fbm(vec2(q.x*(5.-f*.5)+f*7.,1.))+.02*ns(vec2(q.x*60.,f)); vec3 gc=mix(vec3(.045,.12,.1),vec3(.006,.014,.013),dep); c=mix(c,gc,S(.004,-.004,y-gr));
    float fg=fbm(vec2(q.x*2.1+uT*(.02+.012*f)+f*4.,y*4.5+f)); c=mix(c,fogC*(1.05-.45*dep),S(.38,.95,fg)*exp(-abs(y+.13+.035*f)*5.2)*(.62-.34*dep)); }
  c+=vec3(.36,.62,.52)*ray*exp(-l*1.35)*S(.42,-.2,y)*.23;
  /* Setas que brillan y un fuego fatuo que alumbra lo que tiene cerca */
  for(int i=0;i<7;i++){ float f=float(i); vec2 q=p+m*.03-vec2(-.78+f*.27+.07*h1(f+3.),-.355-.045*h1(f)); float s=.55+.7*h1(f+8.); q/=s; float cap=max(length(q*vec2(1.,1.5)-vec2(0.,.034))-.026,-q.y+.02); float st=box(q-vec2(0.,.006),vec2(.0045,.02)); float pl=.6+.4*sin(uT*1.1+f*2.); c=mix(c,vec3(.24,.92,.8)*(.42+.5*S(.02,.06,q.y))*pl,S(.002,-.001,cap)); c=mix(c,vec3(.2,.5,.45)*pl,S(.002,-.001,st)); c+=vec3(.08,.6,.52)*exp(-length(q-vec2(0.,.03))*17.)*.3*pl; }
  vec2 w=vec2(-.25+.34*sin(uT*.17),-.06+.09*sin(uT*.31+1.)); float wl=length(p-w); c+=vec3(.45,1.,.86)*(S(.012,.002,wl)+exp(-wl*13.)*.42+exp(-wl*3.6)*.13)*(.8+.2*sin(uT*5.));
  c+=vec3(.86,1.,.42)*(motes(p+m*.05,5.,.06,.035)+.8*motes(p+m*.03+7.,9.,.05,.04))*.8*S(.42,.05,y);
}`,

  /* El faro en la tormenta: oleaje en capas, un barco y rayos */
  tormenta: `
float wave(float x,float f){ float t=uT*(.42+.13*f); return .05*(1.+f*.42)*sin(x*(4.6-f*.62)+t*1.5+f*2.1)+.021*(1.+f*.3)*sin(x*(11.-f)-t*2.1+f)+.013*fb3(vec2(x*9.+t*1.7,f*3.+t*.4)); }
float bolt(vec2 p,float s){ float d=9.; float x=(h1(s)-.5)*1.1; float yy=.62; for(int i=0;i<9;i++){ float f=float(i); float nx=x+(h1(s+f*1.7)-.5)*.17; float ny=yy-.075; d=min(d,seg(p,vec2(x,yy),vec2(nx,ny))); if(i==4){ d=min(d,seg(p,vec2(nx,ny),vec2(nx+(h1(s+2.)-.5)*.3,ny-.13))+.002);} x=nx; yy=ny; } return d; }
float ship(vec2 p){ float hull=max(max(abs(p.x)-(.105+p.y*.5),p.y-.012-.32*p.x*p.x*sign(p.x+.02)),-p.y-.034); float d=hull; d=min(d,seg(p,vec2(0.,0.),vec2(0.,.2))-.0026); d=min(d,seg(p,vec2(-.056,0.),vec2(-.056,.15))-.0022); d=min(d,seg(p,vec2(.09,.02),vec2(.165,.058))-.002);
  float bl=.014; vec2 a=p-vec2(.0,.115); float s1=max(abs(a.y)-.052,abs(a.x-bl*(1.-pow(a.y/.052,2.)))-.004-.034*S(.06,-.06,a.y)*step(0.,1.)); d=min(d,max(abs(a.y)-.05,max(-a.x-.004,a.x-.047*(1.-.35*(a.y+.05)/.1)-bl*(1.-pow(a.y/.05,2.)))));
  a=p-vec2(-.056,.085); d=min(d,max(abs(a.y)-.04,max(-a.x-.003,a.x-.034-bl*(1.-pow(a.y/.04,2.))))); a=p-vec2(.03,.02); d=min(d,max(max(-a.x+.02,-a.y+.01),dot(a,normalize(vec2(1.,.62)))-.09)); return d; }
void mainImage(out vec3 c,vec2 p){
  vec2 m=uM; p.y+=.02; p*=1.-uE*.18; float y=p.y; float t=uT;
  float cyc=floor(t/4.3),ph=fract(t/4.3)*4.3; float hit=step(.42,h1(cyc+2.)); float fl=hit*(exp(-ph*7.)+.75*exp(-abs(ph-.23)*16.)+.3*exp(-abs(ph-.42)*20.));
  float cl=fbm(vec2(p.x*1.7+t*.03+m.x*.02,y*3.2-t*.012)); float c2=fbm(vec2(p.x*3.6-t*.045,y*6.+cl*2.2));
  c=mix(vec3(.105,.155,.185),vec3(.018,.028,.045),S(-.05,.5,y)); c=mix(c,vec3(.14,.18,.21)*(.35+c2),S(.3,.85,cl)*.85); c*=.5+.9*c2; c+=vec3(.42,.27,.12)*exp(-abs(y-.005)*15.)*.2;
  float bx=(h1(cyc)-.5)*1.1; c+=vec3(.55,.66,1.)*fl*(.32+.95*S(.25,.8,c2))*exp(-abs(p.x-bx)*1.5)*S(-.1,.45,y)*1.05; float bd=bolt(p,cyc); c+=vec3(.8,.87,1.)*(S(.0036,.0005,bd)*1.6+exp(-bd*46.)*.7)*fl*step(-.0,y);
  /* El faro, a la derecha, sobre su roca */
  vec2 lh=vec2(.52+m.x*.02,.0); vec2 q=p-lh; float an=t*.72; float be=cos(an); vec2 lp=q-vec2(0.,.232); float ang=atan(lp.y,abs(lp.x)); float side=sign(lp.x)*be; float beam=S(.0,1.,side)*exp(-abs(ang)*(17.-9.*abs(be)))*exp(-length(lp)*.95); beam+=exp(-length(lp)*9.)*pow(max(0.,sin(an)*.5+.5),6.)*1.6; c+=vec3(1.,.8,.46)*beam*(.42+.6*c2)*1.05;
  float tw=max(abs(q.x)-(.027-.045*(q.y-.02)*.5),max(-q.y-.05,q.y-.205)); float st=step(.5,fract(q.y*11.)); vec3 tc=mix(vec3(.13,.14,.155),vec3(.3,.07,.055),st)*(.4+.5*S(.03,-.03,q.x)); tc+=fl*.3; c=mix(c,tc,S(.002,-.002,tw)); c=mix(c,vec3(.035,.04,.05),S(.002,-.002,min(box(q-vec2(0.,.208),vec2(.031,.005)),min(tri(q-vec2(0.,.25),.027,.03),box(q-vec2(0.,.228),vec2(.018,.02))))));
  c+=vec3(1.,.86,.55)*(S(.013,.006,length((q-vec2(0.,.23))*vec2(.85,1.)))*1.3+exp(-length(lp)*24.)*.7); float rk=-.012+.055*exp(-q.x*q.x*70.)+.03*fbm(vec2(q.x*13.,4.))-abs(q.x)*.17; c=mix(c,vec3(.018,.024,.031)+fl*.06,S(.003,-.003,y-rk));
  /* Olas, de lejos a cerca; el barco, entre dos de ellas */
  for(int i=0;i<6;i++){ float f=float(i); float x=p.x+m.x*(.01+.012*f)+f*1.3; float hy=-.015-.012*f*f-.034*f+wave(x,f); float d=hy-y;
    if(i==3){ float sx=-.27+m.x*.03+.02*sin(t*.2); vec2 sp=vec2(sx,-.196+wave(sx+m.x*.046+3.9,3.)); vec2 s=rot(.12*sin(t*.9+.6))*(p-sp); s/=1.12; float sd=ship(s-vec2(0.,.028)); vec3 sc=vec3(.016,.02,.026)+vec3(.09,.1,.11)*S(0.,.16,s.y)*.75+fl*vec3(.2,.24,.3)*S(0.,.1,s.y); c=mix(c,sc,S(.002,-.0015,sd)); vec2 ln=s-vec2(-.09,.056); c+=vec3(1.,.62,.2)*(S(.006,.002,length(ln))+exp(-length(ln)*26.)*.5)*(.8+.2*sin(t*7.)); }
    vec3 wc=mix(vec3(.075,.125,.15),vec3(.01,.026,.037),f/5.); wc+=vec3(.13,.21,.23)*exp(-max(d,0.)*(27.-f*2.))*(.75-.07*f); float fm=S(.5,.9,fb3(vec2(x*(17.-f),d*52.-t*.9+f*5.)))*exp(-max(d,0.)*30.); wc+=vec3(.62,.72,.74)*fm*(.3+.08*f); wc+=vec3(1.,.75,.4)*S(.7,.95,ns(vec2(x*30.,d*190.+t*2.)))*exp(-abs(p.x-lh.x)*7.)*.16*max(0.,1.-f*.24); wc*=.8+.4*fbm(vec2(x*13.+f*3.,d*30.-t*.5)); wc+=vec3(.4,.5,.7)*fl*(.16+.6*fm); c=mix(c,wc,S(-.0015,.0015,d)); }
  /* Lluvia en dos planos */
  for(int i=0;i<2;i++){ float f=float(i); vec2 r=rot(.16)*p*vec2(38.-f*13.,2.7-f*.7); r.y+=t*(6.5+f*2.2)+h1(floor(r.x)+f*31.)*9.; float k=h2(floor(r)+f); vec2 g=fract(r); c+=vec3(.55,.65,.74)*step(.55,k)*S(.09,.0,abs(g.x-.5))*S(0.,.2,g.y)*S(.5,.2,g.y)*(.085+.06*f)*(1.+2.*fl); }
}`,

  /* La cripta: un corredor de arcos con antorchas que no se acaba */
  cripta: `
float map(vec3 p){ float z=mod(p.z,3.2)-1.6; vec2 q=vec2(abs(p.x),p.y);
  float arch=length(vec2(q.x,max(q.y-.35,0.)))-1.22; float wall=-arch; float in2=length(vec2(q.x,max(q.y-.35,0.)))-.98; float rib=max(-in2,abs(z)-.2); rib=min(rib,max(-in2+.07,abs(z)-.29));
  float d=min(wall,rib); float col=length(vec2(q.x-1.07,z))-.17; d=min(d,col); d=min(d,max(length(vec2(q.x-1.07,z))-.25,abs(p.y+.78)-.13)); d=min(d,max(length(vec2(q.x-1.07,z))-.24,abs(p.y-.3)-.06)); d=min(d,p.y+.9);
  return d; }
vec3 tor(float k,float s){ return vec3(s*.86,.16,k*3.2); }
void mainImage(out vec3 c,vec2 p){
  vec2 m=uM; float zc=uT*.24+uE*uE*7.; vec3 ro=vec3(m.x*.16+.05*sin(uT*.31),-.1+m.y*.05+.018*sin(uT*1.5),zc); vec3 rd=normalize(vec3(p.x*1.15-m.x*.04,p.y*1.15+.03,1.)); rd.xy=rot(.012*sin(uT*.4))*rd.xy;
  float t=.05; float hit=0.; for(int i=0;i<64;i++){ float d=map(ro+rd*t); if(d<.004*t){ hit=1.; break; } t+=d*.92; if(t>20.) break; }
  vec3 q=ro+rd*t; c=vec3(0.); vec3 fogc=vec3(.035,.1,.075);
  if(hit>.5){ vec2 e=vec2(.006,0.); vec3 n=normalize(vec3(map(q+e.xyy)-map(q-e.xyy),map(q+e.yxy)-map(q-e.yxy),map(q+e.yyx)-map(q-e.yyx)));
    vec2 uv=abs(n.y)>.6?q.xz*vec2(1.6,1.6):abs(n.z)>.6?q.xy*2.2:vec2(q.z*1.7,(abs(q.x)>1.?q.y:atan(q.x,q.y))*2.6); vec2 b=uv; b.x+=.5*mod(floor(b.y),2.); vec2 g=fract(b)-.5; float mort=S(.5,.42,max(abs(g.x),abs(g.y))); float id=h2(floor(b)); float gr=fbm(uv*5.)+.4*ns(uv*26.);
    vec3 al=mix(vec3(.3,.28,.25),vec3(.2,.24,.22),id)*(.42+.7*gr)*(.42+.58*mort); al=mix(al,vec3(.1,.17,.08),S(.52,.85,fbm(uv*1.7+7.))*.6*S(.3,-.8,q.y)); float wet=abs(n.y)>.6?S(.42,.62,fbm(q.xz*1.1)):0.;
    vec3 li=vec3(.012,.03,.03); float k0=floor(q.z/3.2+.5);
    for(int i=-1;i<=1;i++) for(int s=0;s<2;s++){ float k=k0+float(i); float sd=s==0?1.:-1.; vec3 lp=tor(k,sd); float fk=.75+.25*ns(vec2(uT*7.,k*7.+sd*3.))+.12*sin(uT*13.+k); vec3 L=lp-q; float d2=dot(L,L); L/=sqrt(d2); float df=max(dot(n,L),0.); li+=vec3(1.,.5,.17)*fk*(df*.9+.1)/(.3+d2*1.7)*1.05; vec3 H=normalize(L-rd); li+=vec3(1.,.55,.2)*wet*pow(max(dot(n,H),0.),40.)*fk*3./(.5+d2); }
    float ao=clamp(map(q+n*.16)/.16,0.,1.); c=al*li*(.35+.65*ao); c=mix(c,fogc,1.-exp(-t*t*.0125)); } else c=fogc;
  /* La luz verde del fondo, y las llamas por delante de todo */
  vec2 far=p-vec2(-m.x*.02,-.02); c+=vec3(.14,.72,.42)*(exp(-length(far*vec2(1.,.72))*12.)*(.7+.15*sin(uT*1.3))+exp(-length(far)*4.)*.09);
  float k0=ceil((zc+.35)/3.2); for(int i=0;i<4;i++) for(int s=0;s<2;s++){ vec3 lp=tor(k0+float(i),s==0?1.:-1.)-ro; if(lp.z<.3) continue; vec2 sp=(lp.xy/lp.z-vec2(-m.x*.04,.03))/1.15; float sc=1./lp.z; vec2 f=(p-sp)/sc; float fk=ns(vec2(uT*7.,(k0+float(i))*7.+(s==0?3.:-3.))); float y=f.y+.05; float w=.085*(1.-S(-.02,.34,y))*S(-.09,.03,y); float fx=f.x+.055*(fb3(vec2(f.x*4.+float(i)*9.+float(s)*5.,y*6.-uT*3.1))-.5)*S(0.,.25,y)*4.; float fm=S(w+.012,w*.25,abs(fx))*S(.4,.02,y)*S(-.09,-.02,y); float vis=1./(1.+lp.z*.16); c+=(vec3(1.,.42,.08)*fm*1.3+vec3(1.,.85,.42)*fm*fm*S(.17,.0,y)*1.2+vec3(1.,.42,.12)*exp(-length(f)*5.)*(.4+.2*fk))*vis; float ha=box(f-vec2(0.,-.17),vec2(.018,.1)); c=mix(c,vec3(.03,.024,.02),S(.006,-.004,ha)*.9); }
  float fg=fbm(vec2(p.x*2.5-uT*.05,p.y*5.+uT*.03)); c+=vec3(.06,.15,.115)*S(.4,.9,fg)*S(-.02,-.42,p.y)*.75; c+=vec3(1.,.62,.28)*motes(p+m*.05,8.,.1,.035)*.35;
}`,

  /* El portal: aros de runas, un remolino y piedras que flotan */
  portal: `
float rune(vec2 g,float r){ g=(g-.5)*vec2(1.35,1.35); float d=1.; float a=h1(r*17.3),b=h1(r*31.7),e=h1(r*47.1); d=min(d,seg(g,vec2(-.0+(a-.5)*.4,-.38),vec2((a-.5)*.4,.38))); if(b>.3) d=min(d,seg(g,vec2((a-.5)*.4,.38),vec2(.27*sign(b-.65),.12))); if(e>.35) d=min(d,seg(g,vec2((a-.5)*.4,.0),vec2(.27*sign(e-.7),-.24+.3*b))); if(a>.55) d=min(d,abs(length(g-vec2(0.,.1*b))-.15)); return S(.075,.025,d); }
float ring(vec2 p,float r,float w,float n,float sp,float sd){ float l=length(p); float a=atan(p.y,p.x)/6.2832+uT*sp; float x=a*n; vec2 g=vec2(fract(x),(l-r+w*.5)/w); float in1=step(0.,g.y)*step(g.y,1.); float id=floor(mod(x,n))+sd*19.; float pl=.42+.58*S(.55,1.,sin(uT*.9+id*2.4)); float v=rune(g,id+1.)*in1*pl; v+=S(.0032,.0006,abs(l-r-w*.62))*.75+S(.0026,.0005,abs(l-r+w*.62))*.6; return v; }
float rockf(vec2 p,float s){ float d=-1.; for(int i=0;i<7;i++){ float f=float(i); float a=f*.8976+.55*h1(s*3.+f); d=max(d,dot(p,vec2(cos(a),sin(a)))-(.026+.03*h1(s+f*5.3))); } return d+.0025*(ns(p*160.+s)-.5); }
void mainImage(out vec3 c,vec2 p){
  vec2 m=uM; p.y-=.035; p*=1.-uE*.42; vec2 q=p-m*.012; float l=length(q),a=atan(q.y,q.x);
  float nb=fbm(p*1.7+vec2(uT*.018,0.)+fbm(p*2.6)*.7); c=mix(vec3(.014,.012,.04),vec3(.09,.04,.19),S(.3,.85,nb)); c+=vec3(.02,.12,.17)*S(.5,.95,fbm(p*2.1+9.-uT*.012)); c+=stars(p+m*.008,24.)*.8+stars(p+m*.014+3.,43.)*.6;
  /* Haces que salen del centro */
  float ry=fb3(vec2(a*4.5,uT*.13))*fb3(vec2(a*11.+4.,-uT*.2)); c+=vec3(.36,.24,.95)*ry*exp(-l*2.2)*1.35;
  /* El remolino: coordenadas que se retuercen hacia dentro */
  float R=.235; float tw=a+2.6*log(l+.02)+uT*.42; vec2 v=vec2(cos(tw),sin(tw))*l; float f1=fbm(v*8.+uT*.09),f2=fbm(v*16.-uT*.16+f1*2.); float sw=pow(.5+.5*sin(tw*3.+f1*5.),1.7); vec3 vc=mix(vec3(.045,.02,.15),vec3(.2,.32,.98),sw*S(0.,.22,l)); vc=mix(vc,vec3(.5,.92,1.),S(.5,.85,f2)*sw*.8); vc+=vec3(.95,.98,1.)*exp(-l*17.)*(.95+.12*sin(uT*2.1)); vc+=vec3(.6,.3,1.)*f2*f1*1.05;
  float edge=R+.011*(fb3(vec2(a*5.,uT*.5))-.5)*2.; float inn=S(edge+.004,edge-.012,l); c=mix(c,vc,inn); c+=vec3(.52,.78,1.)*exp(-abs(l-edge)*62.)*1.15+vec3(.42,.3,1.)*exp(-abs(l-edge)*11.)*.55;
  /* Arcos eléctricos por el borde */
  float el=abs(l-edge-.03*(fb3(vec2(a*8.,uT*2.6))-.5)*2.); c+=vec3(.8,.94,1.)*S(.0036,.0,el)*S(.45,.8,ns(vec2(a*2.6,uT*1.7)))*.95;
  /* Los aros de runas, el de fuera inclinado como un astrolabio */
  c+=vec3(1.,.77,.36)*ring(q,.302,.042,30.,.011,1.)*1.05; c+=vec3(.6,.55,1.)*ring(q,.366,.03,46.,-.0075,2.)*.72; vec2 q3=rot(.42)*q; q3.y*=1.95+.25*sin(uT*.23); float fr=S(-.03,.03,l-edge); c+=vec3(.95,.72,.4)*ring(q3,.468,.036,38.,.013,3.)*.58*max(fr,step(q3.y,0.)); vec2 q4=rot(-.55)*q; q4.y*=2.35+.3*sin(uT*.19+2.); c+=vec3(.42,.7,1.)*ring(q4,.545,.03,52.,-.009,4.)*.42*max(fr,step(q4.y,0.));
  /* Piedras a la deriva, alumbradas desde el portal */
  for(int i=0;i<11;i++){ float f=float(i); float an=f*2.399+uT*.016*(1.+h1(f)); float rr=.43+.42*h1(f+4.); vec2 o=vec2(cos(an)*rr*1.32,sin(an)*rr*.66+.02*sin(uT*.6+f*2.)); float s=.5+1.15*h1(f+9.); vec2 k=rot(uT*.07*(h1(f)-.5)+f)*(q+m*.03*s-o)/s; float d=rockf(k,f); float e=S(.0025,-.0025,d); vec2 dir=normalize(-o); float lt=S(-.03,.05,dot(rot(-(uT*.07*(h1(f)-.5)+f))*k,dir)); vec3 rc=vec3(.032,.028,.06)*(.7+fbm(k*32.))+vec3(.32,.42,.95)*lt*(.25+.75*fbm(k*24.+f))*.62; c=mix(c,rc,e); c+=vec3(.4,.5,1.)*S(.005,.0,abs(d))*lt*.24; }
  c+=vec3(.7,.8,1.)*(motes(p+m*.04,8.,.05,.04)+motes(p+5.,13.,.09,.045))*.55; float fl=fbm(vec2(p.x*2.+uT*.04,p.y*3.)); c+=vec3(.16,.09,.36)*S(.4,.95,fl)*S(-.1,-.5,p.y)*.8;
}`
};
export const SCENE_NAMES = Object.keys(SCENES);

const FOOT = `
void main(){ vec2 p=(gl_FragCoord.xy-.5*uR)/min(uR.y,uR.x*1.15); p.x-=uC; vec3 c; mainImage(c,p); gl_FragColor=vec4(pow(max(c,0.),vec3(.92)),1.); }`;

/* La composición: disolución con borde en ascuas, viñeta, grano y el salto */
const MIX = `
precision highp float; uniform sampler2D uA,uB; uniform vec2 uR; uniform float uK,uT,uE,uC,uDim;
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*ns(p); p=p*2.03+3.1; a*=.5; } return s; }
void main(){ vec2 uv=gl_FragCoord.xy/uR; vec2 p=(gl_FragCoord.xy-.5*uR)/uR.y; vec2 o=vec2(uC,0.);
  vec3 c; if(uE>.001){ vec2 d=(p-o)*uE*.05; vec3 s=vec3(0.); for(int i=0;i<8;i++){ float f=float(i)/8.; s+=texture2D(uA,uv-d*f).rgb; } c=s/8.; } else c=texture2D(uA,uv).rgb;
  if(uK<1.){ vec3 b=texture2D(uB,uv).rgb; float n=fbm(p*3.4)*.62+fbm(p*13.)*.16+length(p-o)*.34; float k=uK*1.5-.12; float d=n-k; float burn=smoothstep(.0,.13,d); vec3 old=b*mix(.12,1.,burn); vec3 mx=mix(c,old,smoothstep(-.004,.004,d)); mx+=vec3(1.,.42,.1)*exp(-abs(d)*70.)*1.5+vec3(1.,.78,.4)*exp(-abs(d)*230.)*1.3; c=mx; }
  float v=length(p-o*.5); c*=1.-.42*smoothstep(.35,1.05,v); c*=uDim; c=mix(c,vec3(1.,.9,.68),smoothstep(.55,1.,uE)*.92*smoothstep(1.3,.0,length(p-o)-uE*.7));
  c+=(h2(gl_FragCoord.xy+fract(uT)*61.)-.5)*.018; gl_FragColor=vec4(c,1.); }`;

const VERT = "attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }";

/* start(canvas) -> { show(id), focus(x), launch(ms), pause(on), dim(v), destroy() }, o null sin WebGL */
export function createScenes(canvas, { still = false, onFail = () => {} } = {}) {
  let gl;
  try { gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false }); } catch { gl = null; }
  if (!gl) return null;
  const programs = new Map();
  let targets = [], quad = null, mixProg = null;

  function build(frag) {
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const vs = mk(gl.VERTEX_SHADER, VERT), fs = mk(gl.FRAGMENT_SHADER, frag), p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.bindAttribLocation(p, 0, "a"); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(p) || "shader");
    gl.deleteShader(vs); gl.deleteShader(fs);
    const u = {};
    for (const n of ["uR", "uT", "uM", "uC", "uE", "uA", "uB", "uK", "uDim"]) u[n] = gl.getUniformLocation(p, n);
    return { p, u };
  }
  const program = id => { if (!programs.has(id)) programs.set(id, build(HEAD + SCENES[id] + FOOT)); return programs.get(id); };
  function setup() {
    programs.clear();
    quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    mixProg = build(MIX);
    targets = [0, 1].map(() => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return { tex, fb: gl.createFramebuffer(), w: 0, h: 0 };
    });
  }

  let now = "", before = "", mixAt = 0, mixMs = 1500, t0 = performance.now(), clock = 11, last = 0;
  let scale = Math.min(1, 1100 / Math.max(700, innerWidth)), focusX = 0, focusTo = 0, dimTo = 1, dim = 1;
  let mx = 0, my = 0, tx = 0, ty = 0, launchAt = 0, launchMs = 0, raf = 0, paused = false, dead = false, slow = 0, quick = 0, frames = 0;

  function size() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5), w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return [w, h];
  }
  function target(t, w, h) {
    if (t.w === w && t.h === h) return;
    t.w = w; t.h = h;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, w, h, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
  }
  function scene(id, t, w, h, energy) {
    const { p, u } = program(id);
    target(t, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.viewport(0, 0, w, h);
    gl.useProgram(p);
    gl.uniform2f(u.uR, w, h); gl.uniform1f(u.uT, clock); gl.uniform2f(u.uM, mx, my); gl.uniform1f(u.uE, energy);
    gl.uniform1f(u.uC, focusX * w / Math.min(h, w * 1.15));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function paint(at) {
    const [W, H] = size();
    const css = Math.min(devicePixelRatio || 1, 1.5), w = Math.max(2, Math.round(W / css * scale)), h = Math.max(2, Math.round(H / css * scale));
    let k = mixAt ? Math.min(1, (at - mixAt) / mixMs) : 1;
    if (still) k = 1;
    const e = launchAt ? Math.min(1, (at - launchAt) / launchMs) : 0, energy = e * e * (3 - 2 * e);
    scene(now, targets[0], w, h, energy);
    if (k < 1 && before) scene(before, targets[1], w, h, 0);
    else { mixAt = 0; before = ""; k = 1; }
    const { p, u } = mixProg;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, targets[0].tex); gl.uniform1i(u.uA, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, (k < 1 ? targets[1] : targets[0]).tex); gl.uniform1i(u.uB, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(u.uR, W, H); gl.uniform1f(u.uK, k); gl.uniform1f(u.uT, clock); gl.uniform1f(u.uE, energy); gl.uniform1f(u.uC, focusX * W / H); gl.uniform1f(u.uDim, dim);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /* La resolución se adapta: si cuesta, baja; si sobra, sube. A 30 imágenes
     por segundo como mucho cuando no hay cambio ni salto: basta para un fondo
     y ahorra batería. */
  function tick(at) {
    raf = 0;
    if (dead || paused || document.hidden || !now) return;
    const busy = mixAt || launchAt;
    if (!busy && at - last < 30) { raf = requestAnimationFrame(tick); return; }
    const gap = at - last;
    last = at;
    const dt = Math.min(.1, gap / 1000);
    clock += dt;
    const ease = 1 - Math.exp(-dt * 4);
    mx += (tx - mx) * ease; my += (ty - my) * ease; focusX += (focusTo - focusX) * ease; dim += (dimTo - dim) * ease;
    try { paint(at); } catch (e) { fail(e); return; }
    if (++frames > 6 && gap < 1000 && !busy) {
      if (gap > 48) { quick = 0; if (++slow > 5 && scale > .22) { scale = Math.max(.22, scale * .75); slow = 0; } }
      else if (gap < 37) { slow = 0; if (++quick > 240 && scale < 1) { scale = Math.min(1, scale * 1.12); quick = -900; } }
    }
    raf = requestAnimationFrame(tick);
  }
  const wake = () => {
    if (dead || !now) return;
    if (still || paused) { clearTimeout(wake.t); wake.t = setTimeout(() => { if (dead) return; focusX = focusTo; dim = dimTo; mixAt = 0; before = ""; try { paint(performance.now()); } catch (e) { fail(e); } }, 30); return; }
    if (!raf && !document.hidden) { last = performance.now() - 33; raf = requestAnimationFrame(tick); }
  };
  function fail(e) { if (dead) return; dead = true; console.warn("Escena:", e && e.message); onFail(e); }

  const move = e => { if (e.pointerType === "touch") return; tx = (e.clientX / innerWidth - .5) * 2; ty = -(e.clientY / innerHeight - .5) * 2; };
  const lost = e => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; };
  const back = () => { try { setup(); wake(); } catch (e) { fail(e); } };
  addEventListener("pointermove", move, { passive: true });
  addEventListener("resize", wake);
  document.addEventListener("visibilitychange", wake);
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", back);
  try { setup(); } catch (e) { dead = true; console.warn("Escena:", e.message); return null; }

  return {
    show(id, { instant = false } = {}) {
      if (dead || !SCENES[id] || id === now) return;
      try { program(id); } catch (e) { return fail(e); }
      before = instant || still ? "" : now;
      now = id;
      mixAt = before ? performance.now() : 0;
      wake();
    },
    /* Dónde está el centro de la escena, en fracción del ancho (0 es el medio) */
    focus(x) { focusTo = x; if (!frames) focusX = x; wake(); },
    dim(v) { dimTo = v; wake(); },
    launch(ms = 1500) { if (still || paused || dead) return; launchAt = performance.now(); launchMs = ms; wake(); },
    pause(on) { paused = on; if (!on) wake(); },
    /* Para las pruebas y las capturas */
    freeze(t) { clock = t; scale = 1; paused = true; mixAt = 0; before = ""; focusX = focusTo; dim = dimTo; paint(performance.now()); },
    get scale() { return scale; },
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", move);
      removeEventListener("resize", wake);
      document.removeEventListener("visibilitychange", wake);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", back);
      const x = gl.getExtension("WEBGL_lose_context");
      if (x) x.loseContext();
    }
  };
}
