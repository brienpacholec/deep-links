// Every level of the zoom, from the cosmic web down to one sun.
import { NOISE } from './shaders'

const FBM = /* glsl */ `
float fbm(vec3 p,int n){ float a=.5,s=0.; for(int i=0;i<9;i++){ if(i>=n) break; s+=a*vnoise(p); p=p*2.03+vec3(17.1,3.7,9.2); a*=.5; } return s; }
`
/** How tightly the spiral arms wind. The stars and the glowing disk must agree on it. */
export const WIND = 2.6
/** How fast falling things wind round the black hole. */
export const SPIRAL = 1.15
const ARM = /* glsl */ `float armPhase(vec2 p,float r){ return 2.*(atan(p.y,p.x)-${WIND.toFixed(2)}*log(max(r,.02)/.12)); }`

const SPRITE = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main(){
  float d=length(gl_PointCoord-.5)*2.;
  gl_FragColor=vec4(vColor*exp(-d*d*4.5)*(1.-smoothstep(.75,1.,d))*vAlpha,1.);
}
`
export const spriteFrag = SPRITE

// ---- Cosmic web. Each point stands for a crowd of galaxies. ----

export const webVert = /* glsl */ `
attribute float aDensity;
uniform float uPx, uScale, uRatio, uFade, uReveal;
varying vec3 vColor;
varying float vAlpha;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.);
  float z=max(-mv.z,.0001), r=length(position);
  gl_Position=projectionMatrix*mv;
  float s=mix(.0036,.0088,aDensity)*uScale*uPx/z;          // small on purpose: big soft points hide the threads and are slow
  float px=clamp(s,1.3*uRatio,8.*uRatio);
  gl_PointSize=px;
  vec3 thin=vec3(.13,.13,.46), mid=vec3(.62,.26,.62), knot=vec3(1.,.74,.46);
  vColor=mix(mix(thin,mid,smoothstep(.12,.55,aDensity)),knot,smoothstep(.5,.95,aDensity));
  float seen=smoothstep(0.,.35,uReveal*2.6-r);                       // the search spreads outward
  vAlpha=(.3+1.1*aDensity*aDensity)*min(1.,s*s/(px*px))*(1.-smoothstep(1.45,2.1,r))*smoothstep(.12,.5,z)*seen*uFade*step(0.,-mv.z);
}
`

// ---- Distant galaxies, painted on cards that face the camera. No two are alike: every one has its own recipe. ----
// 0 elliptical, 1 spiral, 2 barred spiral, 3 lenticular, 4 ring, 5 irregular, 6 edge-on, 7 merging pair

export const discsVert = /* glsl */ `
attribute vec3 iPos, iTint;
attribute vec4 iShape;        // size, tilt, angle, kind
attribute vec4 iForm;         // seed, winding (negative turns the other way), arms, bulge
uniform float uScale;
varying vec2 vP;
varying vec3 vTint;
varying vec4 vShape, vForm;
void main(){
  vec4 mv=modelViewMatrix*vec4(iPos,1.);
  mv.xy+=position.xy*iShape.x*uScale;
  vP=position.xy; vTint=iTint; vShape=iShape; vForm=iForm;
  gl_Position=projectionMatrix*mv;
}
`
export const discsFrag = /* glsl */ `
varying vec2 vP;
varying vec3 vTint;
varying vec4 vShape, vForm;
uniform float uFade;
${NOISE}
${FBM}
void main(){
  float reach=length(vP);
  float detail=1.-smoothstep(.02,.07,fwidth(vP.x));              // tiny ones skip the fine texture, which would only shimmer
  if(reach>1.) discard;
  float c=cos(vShape.z), s=sin(vShape.z), kind=vShape.w+.1, seed=vForm.x, bulge=vForm.w;
  vec2 u=vec2(c*vP.x+s*vP.y,c*vP.y-s*vP.x), q=vec2(u.x,u.y/vShape.y);
  float r=length(q), ball=length(vec2(u.x,u.y/mix(vShape.y,1.,.6)));   // the bulge is a ball, so tilting flattens it less
  vec3 old=vec3(1.,.76,.48), pink=vec3(1.,.27,.42), col=vec3(0.);
  if(kind<.5){
    col=vTint*(exp(-7.*pow(r,mix(.62,.45,bulge)))*8.+exp(-r*7.)*.25);
    gl_FragColor=vec4(col*(1.-smoothstep(.6,1.,r))*uFade,1.);
    return;
  }
  float n=fbm(vec3(q*4.5,seed),4), fine=detail>0.?mix(.47,fbm(vec3(q*14.,seed+5.),5),detail):.47;
  float knots=detail>0.?smoothstep(.58,.74,fbm(vec3(q*20.,seed+9.),4))*detail:0.;
  float nucleus=exp(-ball*mix(34.,11.,bulge))*mix(1.6,2.3,bulge);
  float edge=1.-smoothstep(.62,1.,r+(n-.5)*.3);
  if(kind<2.5){                                                   // spiral, with or without a bar
    float bar=step(1.5,kind), turn=atan(q.y,q.x)-vForm.y*log(max(r,.03)/.27);
    float ph=vForm.z*turn+(n-.5)*(1.+vForm.z*1.1);
    float arm=pow(.5+.5*cos(ph),mix(3.2,1.5,clamp((vForm.z-2.)/3.,0.,1.)))*mix(1.,smoothstep(.2,.3,r),bar);
    float lane=pow(.5+.5*cos(ph+sign(vForm.y)*1.1),4.)*smoothstep(.36,.6,fine)*smoothstep(.06,.2,r);
    col=mix(vTint,old,exp(-r*4.6))*exp(-r*3.3)*(.1+1.75*arm*(.12+1.25*fine));
    col+=pink*knots*arm*exp(-r*2.)*1.1+vec3(.6,.78,1.)*knots*arm*exp(-r*1.6)*.35;
    col+=bar*old*exp(-pow(abs(q.y)/.05,1.5))*(1.-smoothstep(.2,.33,abs(q.x)))*.75;
    col*=1.-.8*lane;
    col+=old*nucleus;
  } else if(kind<3.5){                                            // lenticular: a disc that has run out of gas, no arms
    float shelf=1.-smoothstep(.5,.72,r);
    col=old*(exp(-r*4.2)*.5+shelf*.05+exp(-pow((r-.46)/.06,2.))*.07)+old*nucleus*1.15;
    col*=1.-.55*exp(-pow((r-.24)/.03,2.))*smoothstep(.3,.6,fine);
  } else if(kind<4.5){                                            // ring: something punched through the middle
    float w=(r-.6+(n-.5)*.16)/.075;
    col=vTint*exp(-w*w)*(.15+1.5*fine)*.85+pink*knots*exp(-w*w)*1.3;
    col+=mix(old,vTint,.4)*exp(-r*5.)*.16+old*exp(-length(q-vec2(.09,.05))*17.)*1.7;
  } else if(kind<5.5){                                            // irregular: small, ragged, full of new stars
    vec2 bent=q+(vec2(vnoise(vec3(q*2.2,seed)),vnoise(vec3(q*2.2,seed+3.)))-.5)*.8;
    float body=exp(-length(bent*vec2(1.,1.5))*3.4)*smoothstep(.3,.62,n+.12);
    col=vTint*body*(.25+1.7*fine)*1.15+pink*knots*body*3.+old*exp(-length(bent*vec2(1.,2.6))*8.)*.35;
  } else if(kind<6.5){                                            // edge-on: a thin line with a dark lane of dust
    float y=u.y-.07*sin(u.x*2.2+seed)*u.x*u.x, x=abs(u.x), rag=(vnoise(vec3(u.x*9.,u.y*5.,seed))-.5)*.009*detail;
    r=reach; edge=1.-smoothstep(.72,.98,x);
    col=mix(vTint,old,exp(-x*3.4))*exp(-abs(y)/(.02+.018*exp(-x*3.)))*exp(-x*2.5)*1.15;
    col+=old*exp(-length(u*vec2(1.,mix(1.9,1.25,bulge)))*mix(17.,9.,bulge))*1.2;
    col*=1.-(.5+.6*fine)*exp(-pow((y+rag)/(.007+.012*fine),2.))*(1.-smoothstep(.3,.7,x));
  } else {                                                        // merging pair: two hearts and long torn tails
    float ph=2.*(atan(q.y,q.x)-vForm.y*log(max(r,.03)/.2))+(n-.5)*2.2;
    float tail=pow(.5+.5*cos(ph),5.)*smoothstep(.08,.3,r)*(.35+.65*smoothstep(-.5,.5,q.x));
    col=mix(vTint,old,.35)*tail*exp(-r*1.9)*(.2+1.2*fine)*.9+pink*knots*tail*.7;
    col+=old*(exp(-length(q-vec2(.1,.03))*15.)*1.7+exp(-length((q+vec2(.12,.05))*vec2(1.,1.5))*19.)*1.4);
    col+=vTint*exp(-r*5.5)*(.1+.9*fine*fine)*.6;
  }
  gl_FragColor=vec4(max(col,0.)*edge*(1.-smoothstep(.85,1.,reach))*uFade,1.);
}
`

// ---- The galaxy you fly into: a glowing disk with dust lanes, and real stars on top ----

export const diskVert = /* glsl */ `
varying vec2 vP;
void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
`
export const diskFrag = /* glsl */ `
varying vec2 vP;
uniform float uGlow, uFiltered;
${NOISE}
${FBM}
${ARM}
void main(){
  float r=length(vP);
  if(r>1.15) discard;
  float n=fbm(vec3(vP*5.,1.),6), fine=fbm(vec3(vP*19.,7.),5);
  float ph=armPhase(vP,r)+(n-.5)*2.6;
  float arm=pow(.5+.5*cos(ph),2.3);
  float lane=pow(.5+.5*cos(ph+1.15),4.)*smoothstep(.36,.62,fbm(vec3(vP*11.,3.),6))*smoothstep(.05,.18,r);
  float wisps=smoothstep(.5,.68,fine)*.5;
  vec3 blue=vec3(.42,.6,1.), warm=vec3(1.,.72,.42);
  vec3 col=mix(blue,warm,exp(-r*4.6))*exp(-r*3.7)*(.16+1.25*arm*(.35+fine));
  col+=warm*(exp(-r*r*120.)*1.5+exp(-r*13.)*.8);
  col+=vec3(1.,.24,.38)*smoothstep(.6,.78,fbm(vec3(vP*24.,13.),4))*arm*exp(-r*2.6)*.9;       // star nurseries
  float dust=clamp(lane+wisps*arm*.5,0.,1.);
  col*=1.-.86*dust;
  float edge=1.-smoothstep(.62,1.08,r+(n-.5)*.35);
  col*=edge*.62*mix(1.,.035,uFiltered);
  float alpha=edge*clamp(dust*.6+exp(-r*5.)*.5,0.,.85);
  gl_FragColor=vec4(col,alpha)*uGlow;
}
`

export const starsVert = /* glsl */ `
attribute float aSeed, aTint, aPass;
uniform float uPx, uScale, uRatio, uFade;
uniform vec3 uOn;               // the three filters
varying vec3 vColor;
varying float vAlpha;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.);
  float z=max(-mv.z,.0001);
  gl_Position=projectionMatrix*mv;
  vec3 has=vec3(mod(aPass,2.),mod(floor(aPass/2.),2.),floor(aPass/4.));
  vec3 ok=mix(vec3(1.),has,smoothstep(vec3(aSeed*.45),vec3(aSeed*.45+.55),uOn));    // they go dark one after another
  float pass=ok.x*ok.y*ok.z;
  float picky=(uOn.x+uOn.y+uOn.z)/3., found=picky*pass;
  float s=.0042*(.45+2.6*pow(fract(aSeed*17.),9.))*(1.+2.2*found*found)*uScale*uPx/z;
  float px=clamp(s,1.25*uRatio,15.*uRatio);
  gl_PointSize=px;
  vec3 tint=aTint<1.?mix(vec3(1.,.72,.45),vec3(.62,.77,1.),aTint):vec3(1.,.38,.5);
  vColor=mix(tint,vec3(1.,.55,.2)*2.4,found*found);
  float flux=min(1.,s*s/(px*px));
  vAlpha=mix(flux*.95,max(flux,.55),found*found)*mix(.012,1.,pass)*uFade*smoothstep(.002,.03,z)*step(0.,-mv.z);
}
`

// ---- Far background: galaxies too distant to have a shape ----

export const deepVert = /* glsl */ `
attribute vec2 aLook;
uniform float uRatio, uFade;
varying vec3 vColor;
varying float vAlpha;
void main(){
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  gl_PointSize=(1.3+2.6*pow(aLook.x,8.))*uRatio;
  vColor=mix(vec3(1.,.68,.45),vec3(.6,.74,1.),aLook.y);
  vAlpha=uFade*(.12+.6*pow(aLook.x,5.));
}
`

// ---- The last sun. It swells, falls in on itself, and leaves the black hole behind. ----

export const sunFrag = /* glsl */ `
varying vec2 vUv;
uniform float uTan, uAspect, uTime, uFade, uRadius, uHeat, uBurst, uHole, uDark;
uniform vec3 uCenter;
${NOISE}
${FBM}
void main(){
  vec3 d=normalize(vec3((vUv*2.-1.)*vec2(uAspect,1.)*uTan,-1.));
  vec3 hot=mix(vec3(1.,.56,.18),vec3(.8,.9,1.),uHeat), cool=mix(vec3(.95,.2,.025),vec3(.35,.55,1.),uHeat);
  float power=mix(2.3,7.,uHeat);
  float b=dot(uCenter,d), d2=max(dot(uCenter,uCenter)-b*b,0.), r=max(uRadius,.0001), edge=sqrt(d2)/r;
  float body=1.-smoothstep(.99,1.004,edge);
  vec3 col=vec3(0.);
  if(b>0.&&uRadius>.001){
    if(edge<1.004){
      vec3 n=normalize(d*(b-sqrt(max(r*r-d2,0.)))-uCenter);
      float mu=max(dot(-d,n),0.), ca=cos(uTime*.05), sa=sin(uTime*.05);
      vec3 q=vec3(ca*n.x+sa*n.z,n.y,ca*n.z-sa*n.x);
      vec3 flow=vec3(vnoise(q*3.+uTime*.05),vnoise(q*3.+7.-uTime*.04),vnoise(q*3.+13.))-.5;
      float grain=1.-abs(2.*fbm(q*13.+flow*2.2+uTime*.07,5)-.95)*2.;
      float heat=clamp(.42+.38*grain+.9*(fbm(q*3.2+flow+3.,4)-.45),0.,1.)*(1.-.6*smoothstep(.62,.72,fbm(q*4.5+9.,3)));
      col=mix(cool,hot,heat)*power*(.35+.95*heat*heat)*(.22+.78*pow(mu,.6));
    }
    vec3 e=normalize(d*b-uCenter);
    float o=max(edge-1.,0.);
    float rays=.45+1.1*fbm(e*3.4+uTime*.035,4)+.35*vnoise(e*17.-uTime*.05);
    col+=(1.-body)*mix(cool,hot,.55)*(.55*exp(-o*6.)+.16/(1.+o*o*7.))*rays*smoothstep(9.,0.,o)*power*.5;
  }
  if(b>0.&&uBurst>0.&&uBurst<1.){                                        // one soft shell of light, never a strobe
    vec3 e=normalize(d*b-uCenter);
    float a=sqrt(d2)/length(uCenter), n=fbm(e*5.,5), torn=fbm(e*19.+a*7.,5);
    float gap=a-uBurst*.9*(.86+.28*n);                            // ragged edge, not a circle
    float threads=pow(max(1.-abs(2.*torn-.95),0.),6.);
    float shell=exp(-pow(gap/(.006+.012*uBurst),2.))*(.25+threads)+step(gap,0.)*exp(gap*16.)*threads*.4;
    col+=(vec3(.7,.82,1.)*shell*.6+vec3(1.,.8,.6)*.0015/(a*a+.0015)*pow(1.-uHole,2.)*2.)*pow(1.-uBurst,2.)*smoothstep(0.,.08,uBurst)*(uDark>0.?smoothstep(uDark*.93,uDark*1.04,a):1.);   // nothing shines out of the hole
  }
  gl_FragColor=vec4(min(col,vec3(30.)),uRadius>.001?body:0.)*uFade;
}
`

export const overFrag = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uTex;
void main(){ gl_FragColor=texture2D(uTex,vUv); }
`

// ---- Planets and their orbits ----

// Anything behind the black hole's shadow is out of sight. The camera sits at the origin.
const SHADOW = /* glsl */ `
uniform vec3 uSun;
uniform float uShadow;
bool swallowed(vec3 v){ return dot(v,uSun)>dot(uSun,uSun)&&length(cross(normalize(v),uSun))<uShadow; }
`
export const planetVert = /* glsl */ `
varying vec3 vN, vView, vLocal;
void main(){ vLocal=position; vN=normalize(transpose(inverse(mat3(modelMatrix)))*normal); vec4 w=modelMatrix*vec4(position,1.); vView=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }
`
export const planetFrag = /* glsl */ `
varying vec3 vN, vView, vLocal;
uniform vec3 uColorA, uColorB, uAir;
uniform float uBands, uRough, uKind, uSeed, uFade, uTime, uSunlight, uHeat, uBreak;
${SHADOW}
${NOISE}
${FBM}
void main(){
  if(swallowed(vView)) discard;
  vec3 p=normalize(vLocal), n=normalize(vN);
  float crumble=fbm(p*5.+uSeed*2.,5);
  if(crumble<uBreak*.95) discard;                              // it comes apart in chunks, it does not fade
  float turn=uTime*.08+uSeed;
  p=vec3(cos(turn)*p.x+sin(turn)*p.z,p.y,cos(turn)*p.z-sin(turn)*p.x);
  float warp=fbm(p*3.+uSeed,5)-.5;
  float rock=smoothstep(.36,.62,fbm(p*3.4+uSeed*3.+warp,7)), band=.5+.5*sin(p.y*17.+warp*5.+fbm(vec3(p.x*2.,p.y*22.,p.z*2.),4)*4.);
  vec3 col=mix(uColorA,uColorB,mix(.5,mix(rock,band,uBands),uRough));
  float ice=smoothstep(.0,.05,abs(p.y)-.87+warp*.12);
  if(uKind>.5&&uKind<1.5){                                     // Earth: seas, green and dry land, ice, cloud
    float land=smoothstep(.5,.54,fbm(p*2.1+uSeed,6)+warp*.12);
    vec3 ground=mix(vec3(.05,.14,.035),vec3(.36,.26,.12),smoothstep(.42,.62,fbm(p*4.+3.,4)+.12-abs(p.y)*.3));
    col=mix(vec3(.008,.045,.16),ground,land);
    col=mix(col,vec3(.8,.86,.92),ice);
    col=mix(col,vec3(.9),smoothstep(.5,.68,fbm(vec3(p.x*3.,p.y*5.5,p.z*3.)+warp*1.6+uTime*.01,6))*.85);
  }
  if(uKind>1.5&&uKind<2.5) col=mix(col,vec3(.85,.8,.76),ice);    // Mars has caps too
  if(uKind>2.5){                                               // Jupiter's great red spot
    float spot=length(vec2(atan(p.z,p.x)-.6,(p.y+.36)*2.3));
    col=mix(col,vec3(.62,.17,.07),smoothstep(.3,.2,spot)*.85);
  }
  float day=dot(n,normalize(uSun-vView));
  float rim=pow(1.-max(dot(n,normalize(-vView)),0.),3.);
  col=col*(max(day,0.)*1.9*uSunlight+.012)+uAir*rim*smoothstep(-.25,.5,day)*1.1*uSunlight;
  // torn open: glowing cracks first, then the whole body
  float crack=pow(max(1.-abs(2.*fbm(p*4.+uSeed*5.,6)-.95)*3.,0.),3.);
  float facing=smoothstep(-.7,1.,day);
  col+=vec3(1.,.36,.08)*(crack*2.6*smoothstep(.1,.6,uHeat)+facing*1.5*smoothstep(.45,1.,uHeat)*(.5+crumble));
  col+=vec3(1.,.7,.35)*2.5*smoothstep(uBreak*.95+.07,uBreak*.95,crumble)*step(.001,uBreak);
  gl_FragColor=vec4(col,1.)*uFade;
}
`
export const ringVert = /* glsl */ `
uniform vec3 uSun;
varying vec3 vView, vLocal, vEye, vLight;
void main(){
  mat4 home=inverse(modelMatrix);                                 // in here the planet is always a ball of radius 1
  vLocal=position; vEye=(home*vec4(0.,0.,0.,1.)).xyz; vLight=(home*vec4(uSun,1.)).xyz;
  vec4 w=modelMatrix*vec4(position,1.); vView=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;
}
`
export const ringFrag = /* glsl */ `
varying vec3 vView, vLocal, vEye, vLight;
// does the planet stand between this bit of ring and something else?
bool blocked(vec3 to){
  vec3 d=to-vLocal; float l=length(d); d/=l;
  float b=dot(vLocal,d), h=b*b-dot(vLocal,vLocal)+1.;
  return h>0.&&-b-sqrt(h)>0.&&-b-sqrt(h)<l;
}
uniform float uFade, uSunlight, uBreak;
${SHADOW}
${NOISE}
void main(){
  if(swallowed(vView)) discard;
  if(blocked(vEye)&&uBreak<.5) discard;
  float r=length(vLocal.xy);
  if(vnoise(vec3(vLocal.xy*9.,4.))<uBreak*1.3) discard;
  float d=smoothstep(1.4,1.5,r)*(1.-smoothstep(2.25,2.35,r))*(.35+.65*vnoise(vec3(r*26.,1.,2.)))*(1.-.85*smoothstep(.03,.0,abs(r-1.98)));
  gl_FragColor=vec4(vec3(.85,.7,.5)*.7*d*mix(.25,1.,uSunlight)*(blocked(vLight)?.06:1.),d*.7)*uFade;
}
`
// What is pulled off a planet. It keeps falling along the same path, some ahead of the planet and most behind.
// SPIRAL and the path below match the planets in cosmos.ts.
export const debrisVert = /* glsl */ `
attribute vec4 aBit;             // place in the stream, three offsets
uniform float uFall, uOrbit, uAngle, uSize, uPx, uScale, uRatio, uFade;
varying vec3 vColor, vView;
varying float vAlpha;
void main(){
  float loose=smoothstep(.22,.8,uFall);
  float t=uFall-aBit.x*loose, left=clamp(1.-t,0.,1.);
  float r=uOrbit*pow(left,.8), a=uAngle+${SPIRAL.toFixed(3)}*(pow(left+.04,-.6)-pow(1.04,-.6));
  float wide=uSize*(.5+.5*loose)*(.2+.8*left);
  r+=aBit.y*wide;
  a+=aBit.z*wide/max(r,.05);
  vec4 w=modelMatrix*vec4(cos(a)*r,aBit.w*wide*.6,sin(a)*r,1.);
  vView=w.xyz;
  vec4 mv=viewMatrix*w;
  gl_Position=projectionMatrix*mv;
  float z=max(-mv.z,.001);
  gl_PointSize=clamp(.0026*uScale*uPx/z,1.1*uRatio,2.6*uRatio);
  float hot=1.-smoothstep(.06,.55,r);
  vColor=mix(vec3(1.,.42,.14),vec3(1.,.8,.55),hot);
  vAlpha=uFade*smoothstep(.2,.45,uFall)*step(t,1.)*smoothstep(.045,.09,r)*(.16+.3*hot)*smoothstep(.1,.25,z)*step(0.,-mv.z);
}
`
export const debrisFrag = /* glsl */ `
varying vec3 vColor, vView;
varying float vAlpha;
${SHADOW}
void main(){
  if(swallowed(vView)) discard;
  float d=length(gl_PointCoord-.5)*2.;
  gl_FragColor=vec4(vColor*exp(-d*d*4.5)*(1.-smoothstep(.75,1.,d))*vAlpha,1.);
}
`
export const orbitVert = /* glsl */ `
attribute float aAngle;
varying float vAngle;
void main(){ vAngle=aAngle; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
`
export const orbitFrag = /* glsl */ `
varying float vAngle;
uniform float uAngle, uFade;
void main(){
  float behind=fract((uAngle-vAngle)/6.28318);
  gl_FragColor=vec4(vec3(1.,.78,.56)*(.05+.5*pow(1.-behind,5.))*uFade,1.);
}
`
