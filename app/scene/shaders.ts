export const NOISE = /* glsl */ `
float hash1(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 hash3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float vnoise(vec3 x){
  vec3 i=floor(x), f=fract(x); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(hash1(i),hash1(i+vec3(1,0,0)),f.x),mix(hash1(i+vec3(0,1,0)),hash1(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash1(i+vec3(0,0,1)),hash1(i+vec3(1,0,1)),f.x),mix(hash1(i+vec3(0,1,1)),hash1(i+vec3(1,1,1)),f.x),f.y),f.z);
}
`

export const fullscreenVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }
`

// ---- The Milky Way, drawn once into a cube map at start up ----

export const skyVert = /* glsl */ `
varying vec3 vDir;
void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
`

export const skyFrag = /* glsl */ `
varying vec3 vDir;
${NOISE}
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<7;i++){ s+=a*vnoise(p); p=p*2.03+vec3(17.1,3.7,9.2); a*=.5; } return s; }
void main(){
  vec3 d=normalize(vDir);
  vec3 pole=normalize(vec3(.42,.8,-.35));
  float lat=dot(d,pole);
  vec3 core=normalize(cross(pole,vec3(.3,.1,1.)));
  float bulge=pow(max(dot(d,core),0.),5.);
  vec3 q=d*3.+vec3(4.);
  vec3 w=vec3(fbm(q),fbm(q+5.2),fbm(q+9.7))-.5;
  float n=fbm(d*4.+w*2.2);
  float band=exp(-pow(lat+.05*(n-.5),2.)*mix(42.,14.,bulge));
  float dust=smoothstep(.42,.68,fbm(d*7.+w*3.+20.))*exp(-lat*lat*160.);
  float grain=fbm(d*42.);
  vec3 warm=vec3(1.,.72,.48), cool=vec3(.42,.56,.95);
  vec3 c=mix(cool,warm,clamp(bulge*1.3+.25*n,0.,1.))*band*(.35+1.1*n)*(.55+.9*grain)*.075*(1.+2.2*bulge);
  c*=1.-.88*dust;
  float hii=smoothstep(.63,.82,fbm(d*6.+w*2.+40.))*band;      // red hydrogen clouds
  c+=vec3(.95,.2,.26)*hii*.05;
  c+=vec3(.25,.4,.8)*pow(fbm(d*2.4+w+60.),4.)*.035;
  gl_FragColor=vec4(c,1.);
}
`

// ---- The black hole. Units: the event horizon has radius 1. ----
// Each pixel follows one light ray backwards through curved space (Schwarzschild geodesic).

export const holeFrag = /* glsl */ `
varying vec2 vUv;
uniform samplerCube uSky;
uniform vec3 uCam;
uniform mat3 uBasis;
uniform float uTan, uAspect, uTime, uPix, uReveal, uDisk, uMass, uGas;
uniform float uBowl, uTurn, uLapse, uClose;    // the fall: how wide the view bends, how far it has rolled over backwards, how squeezed the outside is
      // uGas: how much of the disk exists yet
${NOISE}

vec3 blackbody(float k){
  float t=clamp(k,1000.,30000.)/100.;
  vec3 c;
  c.r=t<=66.?1.:1.2929*pow(t-60.,-.1332);
  c.g=t<=66.?.39008*log(t)-.63184:1.12989*pow(t-60.,-.0755);
  c.b=t>=66.?1.:(t<=19.?0.:.54321*log(t-10.)-1.19625);
  c=clamp(c,0.,1.);
  return c*c;
}

vec3 stars(vec3 d,float scale,float density,float gain){
  vec3 p=d*scale, id=floor(p), h=hash3(id);
  if(h.x>density) return vec3(0.);
  vec3 h2=hash3(id+71.3);
  vec3 s=id+.25+.5*h2;
  if(abs(length(s)-scale)>.25) return vec3(0.);
  float dd=length(d-normalize(s))/max(uPix*(1.+1.7*uBowl)/max(uLapse,.2),.0006);
  float mag=pow(hash1(id+9.1),7.);
  return blackbody(mix(3200.,13000.,h.y*h.y))*exp(-dd*dd*1.1)*(.12+4.*mag)*gain;
}

vec3 sky(vec3 d){
  return textureLod(uSky,d,0.).rgb*(1.+1.4*uBowl) + stars(d,55.,.4,.8*(1.-.45*uBowl)) + stars(d.zxy,120.,.42,.32*(1.-.85*uBowl));   // a bent view packs the stars in, so show fewer
}

float gas(float r,float a){
  vec3 q=vec3(cos(a)*1.7,sin(a)*1.7,r*2.4);
  float n=.5*vnoise(q)+.27*vnoise(q*vec3(2.,2.,2.7)+7.)+.15*vnoise(q*vec3(4.,4.,7.)+3.)+.08*vnoise(q*vec3(8.,8.,17.)+1.);
  return n;
}

// Inner gas laps outer gas, which would wind the pattern into mush. Two copies restart in turn.
float disk(float r,float a){
  float w=2.6/pow(r,1.5), T=26.;
  float f1=fract(uTime/T), f2=fract(uTime/T+.5);
  float n1=gas(r,a+w*(f1-.5)*T), n2=gas(r+40.,a+w*(f2-.5)*T);
  float k=abs(f1*2.-1.);
  return mix(n1,n2,smoothstep(0.,1.,k));
}

void main(){
  vec2 ndc=vUv*2.-1.;
  // flat glass far away, a fishbowl as you fall in
  vec2 s=(ndc-vec2(0.,.34*uClose))*vec2(uAspect,1.)*uTan;          // it closes on the spot where the singularity appears
  float reach=max(length(s),1e-5), angle=mix(atan(reach),min(reach*2.7,3.1),uBowl);
  vec3 look=vec3(s/reach*sin(angle),-cos(angle));
  look.yz=mat2(cos(uTurn),sin(uTurn),-sin(uTurn),cos(uTurn))*look.yz;
  vec3 v=normalize(uBasis*look);
  if(uMass<=0.){                                                   // no hole yet: light flies straight, so there is nothing to follow
    gl_FragColor=vec4(min(sky(v)*uReveal,vec3(40.)),1.);
    return;
  }
  vec3 p=uCam;
  // Close to the horizon the dark wraps around you, and everything outside is squeezed into a window behind you.
  vec3 out_=normalize(uCam);
  float straight=dot(v,out_);
  v=normalize(straight*out_+(v-straight*out_)/uLapse);
  vec3 L=cross(p,v);
  float h2=dot(L,L);
  vec3 col=vec3(0.);
  float T=1.;
  bool lost=false;
  float jitter=hash1(vec3(gl_FragCoord.xy,fract(uTime)*91.));
  float front=mix(2.7,18.,uGas), some=smoothstep(0.,.25,uGas);         // it fills from the inside out

  for(int i=0;i<STEPS;i++){
    float r=length(p);
    if(r<uMass){ lost=true; break; }          // no mass, no hole: light passes straight through
    if(r>45.&&dot(p,v)>0.) break;
    if(T<.01) break;
    float dt=r*mix(.055,.13,smoothstep(2.5,18.,r));
    if(i==0) dt*=.5+.5*jitter;
    vec3 a0=-1.5*uMass*h2*p/pow(max(r,.01),5.);
    vec3 pn=p+v*dt+.5*a0*dt*dt;
    float rn=length(pn);
    vec3 a1=-1.5*uMass*h2*pn/pow(max(rn,.5*uMass+.01),5.);
    vec3 vn=v+.5*(a0+a1)*dt;

    if(p.y*pn.y<0.){
      vec3 hit=mix(p,pn,p.y/(p.y-pn.y));
      float rr=length(hit.xz);
      if(uGas>0.&&rr>2.7&&rr<min(front,15.)){
        float ang=atan(hit.z,hit.x);
        float n=disk(rr,ang);
        float edge=smoothstep(2.7,3.5,rr)*(1.-smoothstep(7.5,15.,rr))*some*(1.-smoothstep(front-3.5,front,rr));
        float dens=smoothstep(.27,.72,n)*edge;
        // Gas moving towards you is brighter and bluer, away from you dimmer and redder.
        float speed=sqrt(.5/(rr-1.));
        vec3 dir=normalize(vec3(-hit.z,0.,hit.x));
        float mu=dot(dir,-normalize(v))*speed;
        float g=sqrt(1.-speed*speed)/(1.-mu)*sqrt(1.-1./rr);
        float temp=6100.*pow(3./rr,.62)*mix(1.,g,.75);
        float heat=pow(3.1/rr,1.9)*pow(g,2.6);
        vec3 e=blackbody(temp)*heat*(.35+2.3*dens*n)*7.5;
        float alpha=clamp(dens*1.25+edge*.12,0.,.97);
        col+=T*alpha*e*uDisk*(1.+2.2*uBowl);
        T*=1.-alpha;
      }
    }
    // thin hot haze hugging the disk
    float rr=length(p.xz);
    float haze=exp(-abs(p.y)*(9./(1.+.16*rr)))*smoothstep(2.6,3.6,rr)*(1.-smoothstep(5.,13.,rr));
    col+=T*vec3(1.,.5,.2)*haze*min(dt,.5)*.045*uDisk*uGas;
    p=pn; v=vn;
  }
  if(!lost) col+=T*sky(normalize(v))*uReveal;
  col*=mix(vec3(1.),vec3(1.35,1.5,1.85),uBowl*(1.-.6*uLapse));       // light falling in after you turns bluer and brighter
  gl_FragColor=vec4(min(col,vec3(40.)),1.);
}
`

export const copyFrag = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uTex;
void main(){ gl_FragColor=vec4(texture2D(uTex,vUv).rgb,1.); }
`

// ---- Stars that streak past at warp ----

export const FIELD_LENGTH = 420

export const fieldVert = /* glsl */ `
attribute vec4 aInfo;            // spare, temperature, brightness, line end
uniform float uTravel, uStreak, uSize, uField, uTime;
uniform vec2 uShift, uLean;
varying vec3 vColor;
varying float vAlpha;
void main(){
  float z=mod(position.z-uTravel,${FIELD_LENGTH.toFixed(1)});
  #ifdef LINES
    float zz=z+aInfo.w*uStreak;
  #else
    float zz=z;
  #endif
  vec4 clip=projectionMatrix*vec4(position.xy+uLean,-max(zz,.2),1.);
  clip.xy+=uShift*clip.w;
  gl_Position=clip;
  vec3 warm=vec3(1.,.74,.5), cool=vec3(.66,.79,1.);
  vColor=mix(warm,cool,aInfo.y);
  float fade=smoothstep(${FIELD_LENGTH.toFixed(1)},${(FIELD_LENGTH * 0.6).toFixed(1)},z)*smoothstep(1.,9.,z);
  vAlpha=fade*uField;
  #ifdef LINES
    vAlpha*=(1.-aInfo.w)*smoothstep(.5,10.,uStreak)*.8;
  #else
    float tw=.85+.15*sin(uTime*(1.+3.*aInfo.y)+aInfo.z*90.);
    float size=uSize*(.35+1.5*pow(1.-aInfo.z,5.))*120./max(z,1.);
    gl_PointSize=clamp(size,1.4,uSize*9.);
    vAlpha*=min(size/1.4,1.)*tw;
  #endif
}
`

export const fieldFrag = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main(){
  #ifdef LINES
    float s=1.;
  #else
    float d=length(gl_PointCoord-.5)*2.;
    float s=exp(-d*d*7.)*1.6*(1.-smoothstep(.8,1.,d));
  #endif
  gl_FragColor=vec4(vColor*s*vAlpha,1.);
}
`

// ---- Last pass: power failure, the point of light at the end, film grain ----

export const finishFrag = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform float uFail, uPoint, uAspect, uTime, uBlack;
${NOISE}
void main(){
  vec2 q=vUv-.5;
  vec3 c=texture2D(tDiffuse,vUv).rgb;
  float lum=dot(c,vec3(.3,.6,.1));
  c=mix(c,vec3(lum*.55,lum*.05,lum*.03)+vec3(.045,.002,0.)*smoothstep(.2,.8,length(q)),uFail);
  c*=1.-uBlack;
  c*=1.-.35*smoothstep(.35,.95,length(q));
  vec2 s=q*vec2(uAspect,1.)-vec2(0.,.17);
  float d=length(s);
  c+=uPoint*(vec3(1.,.93,.84)*exp(-d*d*90000.)*1.4+vec3(1.,.62,.32)*(.0011/(d+.004))*smoothstep(.5,0.,d));
  c+=(hash1(vec3(gl_FragCoord.xy,fract(uTime)*57.))-.5)*.022;
  gl_FragColor=vec4(c,1.);
}
`
