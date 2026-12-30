// The scenes you fly past. Each one fills the screen and returns colour already
// multiplied by its own coverage, so it can sit in front of the star field.
import { NOISE } from './shaders'

const HEAD = /* glsl */ `
varying vec2 vUv;
uniform float uTan, uAspect, uTime, uFade;
${NOISE}
vec3 viewRay(){ return normalize(vec3((vUv*2.-1.)*vec2(uAspect,1.)*uTan,-1.)); }
float fbm(vec3 p,int n){ float a=.5,s=0.; for(int i=0;i<9;i++){ if(i>=n) break; s+=a*vnoise(p); p=p*2.03+vec3(17.1,3.7,9.2); a*=.5; } return s; }
`

// ---- Earth at sunrise. Radius 1; the air is about twice as thick as the real thing so it reads. ----

export const earthFrag = /* glsl */ `
${HEAD}
uniform vec3 uCenter, uSun;
uniform float uSpin, uAir;
const float RA=1.026, HR=.0029, HM=.0011;
const vec3 BR=vec3(16.8,39.,96.);
const float BM=26.;

vec2 sphere(vec3 o,vec3 d,float r){
  float b=dot(o,d), h=b*b-dot(o,o)+r*r;
  return h<0.?vec2(1e9,-1e9):vec2(-b-sqrt(h),-b+sqrt(h));
}

vec2 airTo(vec3 p,vec3 l){                      // how much air sunlight crosses to reach p
  float len=sphere(p,l,RA).y, st=len/6.;
  vec2 o=vec2(0.);
  for(int i=0;i<6;i++){ float h=length(p+l*st*(float(i)+.5))-1.; o+=exp(-max(h,0.)/vec2(HR,HM))*st; }
  return o;
}

void main(){
  vec3 d=viewRay(), o=-uCenter;
  vec2 air=sphere(o,d,RA), ground=sphere(o,d,1.);
  bool hit=ground.x>0.&&ground.x<1e8;
  float mu=dot(d,uSun);
  vec3 sum=vec3(0.), sumM=vec3(0.);
  vec2 depth=vec2(0.);
  float a=max(air.x,0.), b=hit?ground.x:air.y;
  if(air.y>0.&&b>a){
    float st=(b-a)/22.;
    for(int i=0;i<22;i++){
      vec3 p=o+d*(a+st*(float(i)+.5));
      float h=max(length(p)-1.,0.);
      vec2 dens=exp(-h/vec2(HR,HM))*st;
      depth+=dens;
      float cosUp=dot(p,uSun), low=length(p-uSun*cosUp);
      float seen=cosUp>0.?1.:smoothstep(.9985,1.0025,low);   // is the sun behind the planet from here?
      if(seen>0.){
        vec2 l=airTo(p,uSun);
        vec3 att=exp(-(BR*(l.x+depth.x)+BM*1.1*(l.y+depth.y)))*seen;
        sum+=att*dens.x; sumM+=att*dens.y;
      }
    }
  }
  float g=.78;
  float pr=.0597*(1.+mu*mu), pm=.1194*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
  vec3 col=(sum*BR*pr+sumM*BM*pm)*uAir;
  vec3 trans=exp(-(BR*depth.x+BM*1.1*depth.y));
  float alpha=1.-dot(trans,vec3(.333));

  if(hit){
    vec3 n=normalize(o+d*ground.x);
    float c=cos(uSpin), s=sin(uSpin);
    vec3 q=vec3(n.x,c*n.y-s*n.z,s*n.y+c*n.z);
    float ndl=dot(n,uSun), facing=abs(dot(n,d));
    float land=smoothstep(.485,.515,fbm(q*2.3+3.,8));
    float dry=fbm(q*5.+20.,5);
    vec3 w=vec3(vnoise(q*3.),vnoise(q*3.+9.),vnoise(q*3.+17.))-.5;
    float cloud=smoothstep(.5,.78,fbm(q*vec3(6.,9.5,6.)+w*2.8,8)+.12*(vnoise(q*2.2+31.)-.5));
    vec3 ground3=mix(vec3(.008,.028,.07),mix(vec3(.035,.07,.022),vec3(.22,.15,.08),smoothstep(.4,.62,dry)),land);
    vec3 red=exp(-BR*HR*.9/(max(ndl,0.)+.06));            // sunlight reddens near the day line
    float day=max(ndl,0.);
    vec3 surf=ground3*day;
    float spec=pow(max(dot(reflect(d,n),uSun),0.),90.)*(1.-land);
    surf+=vec3(.5)*spec*step(0.,ndl);
    surf=mix(surf,vec3(.82)*smoothstep(-.03,.6,ndl)*.95+vec3(.12)*day,cloud*.93);
    surf*=red*3.4;
    // cities on the night side
    float people=smoothstep(.5,.7,fbm(q*11.+40.,4))*land;
    vec3 tq=vec3(q.x*.8+q.y*.6,q.y*.8-q.x*.6,q.z)+.004*vec3(vnoise(q*190.),vnoise(q*190.+5.),vnoise(q*190.+11.));
    float web=1.-abs(2.*fbm(tq*70.,4)-.95)*3.2;                       // roads between towns
    float town=smoothstep(.5,.72,fbm(tq*120.,5))*.55+.5*max(web,0.)*fbm(tq*900.,2)+pow(vnoise(tq*1500.),6.)*2.4;
    vec3 lights=vec3(1.,.6,.25)*people*town*smoothstep(.04,-.1,ndl)*(1.-.8*cloud)*smoothstep(.02,.22,facing);
    surf+=lights*1.5+vec3(.0016,.0024,.0045)*(1.+5.*cloud);
    col+=surf*trans;
    alpha=1.;
  } else {
    float off=acos(clamp(mu,-1.,1.));
    col+=trans*(vec3(1.,.93,.82)*45.*smoothstep(.0125,.0095,off)+vec3(1.,.8,.55)*.0010/(off*off+.0006));
  }
  gl_FragColor=vec4(min(col,vec3(40.)),alpha)*uFade;
}
`

// ---- Two suns circling each other, joined by a stream of gas ----

export const binaryFrag = /* glsl */ `
${HEAD}
uniform vec3 uA, uB;

vec4 sun(vec3 d,vec3 c,float r,vec3 hot,vec3 cool,float power,float cells,float seed){
  float b=dot(c,d);
  if(b<=0.) return vec4(0.);
  float d2=dot(c,c)-b*b, edge=sqrt(d2)/r;
  vec3 col=vec3(0.);
  float body=1.-smoothstep(.992,1.004,edge);
  if(edge<1.004){
    vec3 n=normalize(d*(b-sqrt(max(r*r-d2,0.)))-c);
    float mu=max(dot(-d,n),0.);
    float ca=cos(uTime*.05+seed), sa=sin(uTime*.05+seed);
    vec3 q=vec3(ca*n.x+sa*n.z,n.y,ca*n.z-sa*n.x);
    vec3 flow=vec3(vnoise(q*3.+uTime*.05),vnoise(q*3.+7.-uTime*.04),vnoise(q*3.+13.))-.5;
    float grain=1.-abs(2.*fbm(q*cells+flow*2.2+uTime*.07,5)-.95)*2.;
    float big=fbm(q*3.2+flow+seed*3.,4);
    float spots=smoothstep(.62,.72,fbm(q*4.5+seed*9.,3));
    float heat=clamp(.42+.38*grain+.9*(big-.45),0.,1.)*(1.-.6*spots);
    col=mix(cool,hot,heat)*power*(.35+.95*heat*heat)*(.22+.78*pow(mu,.6));
  }
  // corona: streamers that thin out with distance
  vec3 e=normalize(d*b-c);
  float out1=max(edge-1.,0.);
  float rays=.45+1.1*fbm(e*3.4+vec3(seed)+uTime*.035,4)+.35*vnoise(e*17.-uTime*.05);
  float cor=(.55*exp(-out1*6.)+.16/(1.+out1*out1*7.))*rays*smoothstep(9.,0.,out1);
  col+=(1.-body)*mix(cool,hot,.55)*cor*power*.5;
  return vec4(col,body);
}

void main(){
  vec3 d=viewRay();
  vec4 a=sun(d,uA,1.65,vec3(1.,.5,.13),vec3(.95,.17,.02),2.3,13.,1.);
  vec4 b=sun(d,uB,.72,vec3(.74,.86,1.),vec3(.2,.38,1.),1.7,16.,4.);
  // gas pulled from the large star, bending as it falls onto the small one
  vec3 ab=uB-uA, side=normalize(cross(ab,vec3(.1,1.,.2)))*length(ab)*.3;
  vec3 stream=vec3(0.);
  for(int i=0;i<26;i++){
    float t=(float(i)+.5)/26.;
    vec3 p=uA+ab*(.2+.78*t)+side*sin(t*3.14)*t;
    float along=dot(p,d);
    if(along<.1) continue;
    float w=mix(.55,.07,sqrt(t)), dist=length(p-d*along);
    float n=.35+1.1*vnoise(vec3(t*14.-uTime*.9,(p-d*along).xy*3.));
    stream+=mix(vec3(1.,.36,.08),vec3(.85,.82,1.),t*t)*exp(-dist*dist/(w*w))*n*.11;
  }
  bool aFront=dot(uA,uA)<dot(uB,uB);
  vec4 n=aFront?a:b, f=aFront?b:a;
  vec3 col=n.rgb+f.rgb*(1.-n.a)+stream*(1.-.85*n.a);
  float alpha=max(n.a,f.a);
  gl_FragColor=vec4(min(col,vec3(30.)),alpha)*uFade;
}
`

// ---- Pulsar: a dead star the size of a city, sweeping two beams around ----

export const pulsarFrag = /* glsl */ `
${HEAD}
uniform vec3 uCenter, uAxis;

void main(){
  vec3 d=viewRay();
  float b=dot(uCenter,d);
  vec3 col=vec3(0.);
  float alpha=0.;
  if(b>0.){
    float miss=sqrt(max(dot(uCenter,uCenter)-b*b,0.));
    vec3 rel=d*b-uCenter;

    // what is left of the star that exploded: thin glowing threads
    vec3 q=rel*.2;
    float r=length(q);
    vec3 w=vec3(fbm(q*2.+3.,4),fbm(q*2.+8.,4),fbm(q*2.+15.,4))-.5;
    float thread=pow(clamp(1.-abs(2.*fbm(q*3.2+w*2.6,6)-.95)*2.6,0.,1.),3.);
    float shell=smoothstep(1.55,.75,r+w.x*.7)*smoothstep(.05,.7,r);
    col+=mix(vec3(.1,.42,.62),vec3(.95,.24,.12),smoothstep(.45,1.15,r+w.y*.6))*(thread*.62+.05)*shell;
    col+=vec3(.12,.25,.6)*exp(-r*r*5.)*.35*(.5+fbm(q*7.-uTime*.1,4));

    // beams: closest point between this line of sight and the magnetic axis
    float a=dot(d,uAxis), den=max(1.-a*a,.012);
    float dw=-b, mw=-dot(uAxis,uCenter);
    float s=(mw-a*dw)/den, t=s*a-dw;
    if(t>0.){
      float dist=length(d*t-uCenter-uAxis*s), reach=abs(s);
      float width=.035+.105*reach;
      float core=exp(-pow(dist/width,2.)), inner=exp(-pow(dist/(width*.35),2.));
      float n=.75+.5*vnoise(vec3(reach*2.2-uTime*5.,dist*9./width,sign(s)*4.));
      float beam=(core*.55+inner*.8)*n*.34/(width+.12)/sqrt(den)*exp(-reach*.17)*smoothstep(.12,.5,reach);
      col+=mix(vec3(.62,.78,1.),vec3(.35,.5,1.),smoothstep(0.,9.,reach))*min(beam,6.);
    }

    // the star itself, brighter as a beam swings past us
    float flash=pow(abs(dot(normalize(uCenter),uAxis)),10.);
    float body=1.-smoothstep(.21,.225,miss);
    col=mix(col,vec3(.8,.9,1.)*(9.+5.*flash),body);
    col+=vec3(.6,.76,1.)*(1.-body)*(.05+.09*flash)/(miss*miss+.03);
    alpha=body;
  }
  gl_FragColor=vec4(min(col,vec3(30.)),alpha)*uFade;
}
`

export const overFrag = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uTex;
void main(){ gl_FragColor=texture2D(uTex,vUv); }
`

// ---- Magnetic field lines around the pulsar, with pulses running along them ----

export const fieldLineVert = /* glsl */ `
attribute vec2 aAlong;      // position on the loop, loop number
varying vec2 vAlong;
void main(){ vAlong=aAlong; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
`
export const fieldLineFrag = /* glsl */ `
varying vec2 vAlong;
uniform float uTime, uFade;
void main(){
  float pulse=pow(.5+.5*sin(vAlong.x*12.6-uTime*2.4+vAlong.y*2.4),8.);
  gl_FragColor=vec4(vec3(.32,.55,1.)*(.2+1.1*pulse)*uFade,1.);
}
`

// ---- Stars that spell the search ----

export const wordsVert = /* glsl */ `
attribute vec2 aFrom, aTo;
attribute float aSeed;
uniform float uGather, uMorph, uSize, uTime;
uniform vec3 uOffset;
varying vec3 vColor;
varying float vAlpha;
void main(){
  float m=smoothstep(aSeed*.45,aSeed*.45+.55,uMorph);
  float g=smoothstep(aSeed*.5,aSeed*.5+.5,uGather);
  g=g*g*(3.-2.*g);
  vec2 letter=mix(aFrom,aTo,m);
  letter+=vec2(sin(m*3.1416)*sin(aSeed*80.),sin(m*3.1416)*cos(aSeed*57.))*1.3;   // swirl while changing word
  vec3 p=mix(position,vec3(letter,(fract(aSeed*37.)-.5)*.5),g)+uOffset;
  gl_Position=projectionMatrix*vec4(p,1.);
  float near=max(-p.z,.05);
  float big=step(.965,fract(aSeed*91.));
  vColor=mix(vec3(.72,.83,1.),mix(vec3(1.,.66,.36),vec3(1.,.93,.84),fract(aSeed*13.)),g);
  float tw=.8+.2*sin(uTime*(1.+2.*fract(aSeed*7.))+aSeed*60.);
  gl_PointSize=clamp(uSize*(1.+2.4*big)*10./near,1.2,uSize*9.);
  vAlpha=(.35+.65*g)*tw*(1.+1.6*big)*smoothstep(.3,1.6,near)*step(0.,-p.z);
}
`
export const wordsFrag = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
uniform float uFade;
void main(){
  float d=length(gl_PointCoord-.5)*2.;
  gl_FragColor=vec4(vColor*exp(-d*d*5.)*.95*(1.-smoothstep(.8,1.,d))*vAlpha*uFade,1.);
}
`
