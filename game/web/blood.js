// The browser side of the game. Every rule, chart, menu and drawing decision is in Blood (ring.wasm).
// This file only does what WebAssembly cannot reach itself: sound, touch, storage, network and the GPU.
'use strict'
const $=id=>document.getElementById(id), box=document.querySelector('#rl main'), panel=$('rl'), cv=$('cv')
const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches

// ---------- Shaders ----------
// 1. SMOKE: last frame's light, pulled round the ring and faded, with the Blood sparks added on top. Small and soft, so cheap.
// 2. BLOOM: the smoke, shrunk and blurred.
// 3. SOFT: the background, and a glass ring that bends the smoke behind it, still small.
// 4. FINAL: the only full-sharpness pass. It stretches SOFT over the screen and adds the crisp edges.
const HEAD=`#version 300 es
precision highp float;
uniform vec4 D[22]; // everything here comes from Blood, once a frame
#define uRes D[0].xy
#define uC (D[0].zw+D[1].xy)
#define uShake D[1].zw
#define uR D[2].x
#define uT D[2].y
#define uHeat D[2].z
#define uTop D[2].w
#define uShow D[3].x
#define uZone D[3].y
#define uPulse D[3].z
#define uHurt D[3].w
#define uScale D[4].x
#define uPinch D[4].y // how far a pair squeezes the ring, and along which line
#define uAxis D[4].w
#define uDrive D[4].z
#define uBeat D[5].y
#define uCalm D[5].z
#define uDt D[5].w
#define uA D[6].xyz
#define uB vec3(D[6].w,D[7].xy)
#define uL vec3(D[7].zw,D[8].x)
#define uD D[8].yzw
#define uX D[9].xyz
#define uW1 vec3(D[9].w,D[10].xy)
#define uW2 vec3(D[10].zw,D[11].x)
#define uW(i) D[12+(i)]
#define uRad D[20].x // the ring's wall: its middle and half its thickness
#define uHalf D[20].y
#define uSpace D[20].z // what fills the space around it: 0 nothing, 1 beam, 2 sky, 3 eclipse, 4 well, 5 swell
#define uAim D[20].w
#define uTo D[21].xy
#define uPhase D[21].z
#define uBurst D[21].w
const float TAU=6.2831853;
`
const FULL='#version 300 es\nout vec2 uv;void main(){uv=vec2(gl_VertexID==1?2:0,gl_VertexID==2?2:0);gl_Position=vec4(uv*2.-1.,0,1);}'
const SMOKE=HEAD+`in vec2 uv;out vec4 o;uniform sampler2D uTex;
void main(){
  vec2 p=vec2(uv.x,1.-uv.y)*uRes,c=(p-uC)/uR;float r=length(c)+.001,k=uDt/16.7;vec2 n=c/r;
  // Drift: round the ring, a little outward, with slow curls.
  vec2 v=vec2(-n.y,n.x)*(.010+.016*uDrive)*smoothstep(3.,1.2,r)+n*(.0035+.006*uDrive);
  v+=.0045*vec2(sin(c.y*5.+uT*.7)+sin(c.y*11.-uT),cos(c.x*5.-uT*.6)+cos(c.x*10.+uT*.9))*uCalm;
  vec3 add=vec3(0.);
  for(int i=0;i<8;i++){vec4 w=uW(i);if(w.w<=0.||w.z>.7)continue; // a hit shoves the smoke and lights its edge
    vec2 q=(p-w.xy)/uR;float l=length(q)+.001,front=.25+2.6*(1.-exp(-w.z*3.2)),x=(l-front)/(.07+.35*w.z),e=exp(-x*x)*min(w.w,1.6)*exp(-w.z*5.5)*uCalm;
    v+=q/l*e*.07;add+=mix(uD,uL,.12)*e*.03;}
  vec2 s=(p-v*uR*k)/uRes;s.y=1.-s.y;
  vec3 was=texture(uTex,s).rgb*step(0.,s.x)*step(s.x,1.)*step(0.,s.y)*step(s.y,1.);
  o=vec4(max(was*pow(.945,k)-.0028*k,0.)+add*k,1.);
}`
const SPARK_V=HEAD+`layout(location=0) in vec3 a;uniform float uPx;out vec3 ink;
void main(){
  float f=float(gl_VertexID),h=fract(f*.754877),r=a.y;vec2 p=uC+vec2(cos(a.x),sin(a.x))*r*uR*uScale;
  gl_Position=vec4(p/uRes*vec2(2,-2)+vec2(-1,1),0,1);
  gl_PointSize=uPx*(h>.97?3.2:1.5)*(1.+a.z*.5);
  vec3 cool=mix(uB,uD,smoothstep(1.25,1.6,r)),c=mix(cool,uX,smoothstep(1.6,2.3,r)*.75);
  ink=mix(c,uL,clamp(a.z*.7,0.,1.))*(.11+.20*a.z+(h>.97?.40:0.))*(.55+.45*uDrive+.35*uBeat)*uShow;
}`
const SPARK_F=`#version 300 es
precision mediump float;in vec3 ink;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;o=vec4(ink*max(0.,1.-dot(q,q)),0.);}`
const BLUR=`#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D uTex;uniform vec2 uStep;
void main(){vec3 c=texture(uTex,uv).rgb*.227;
  c+=(texture(uTex,uv+uStep*1.385).rgb+texture(uTex,uv-uStep*1.385).rgb)*.316;
  c+=(texture(uTex,uv+uStep*3.231).rgb+texture(uTex,uv-uStep*3.231).rgb)*.0703;o=vec4(c,1.);}`
// The space around the ring. Big and soft: from the corner of your eye, small things out here are invisible.
// Cool colours only, so nothing out here looks like a circle to tap.
const SPACE=`vec2 squeeze(vec2 d){if(abs(uPinch)<.0005)return d;float k=1.-uPinch,c=cos(uAxis),s=sin(uAxis);vec2 q=vec2(c*d.x+s*d.y,c*d.y-s*d.x)*vec2(1./k,sqrt(k));return vec2(c*q.x-s*q.y,s*q.x+c*q.y);}
vec3 space(vec2 c,float r){ // c and r in ring radiuses from the middle
  vec3 sky=vec3(.35,.80,1.),far=vec3(.50,.56,1.),o=vec3(0.);
  if(uSpace<1.5){for(int i=0;i<2;i++){float a=uTo[i];if(a>8.5)continue;float k=.16+.5*uAim;
      if(a>7.){float x=(r-1.555)/.26;o+=sky*k*.45*exp(-x*x*2.);continue;}
      float w=abs(mod(atan(c.y,c.x)-a+TAU*.5,TAU)-TAU*.5);float wide=abs(cos(a))>.9?1.75:1.;o+=sky*k*(1.-smoothstep(.10*wide,.52*wide,w))*smoothstep(1.05,1.2,r)*(1.-smoothstep(1.1,2.9,r));}}
  else if(uSpace<2.5){for(int i=0;i<2;i++){float a=uTo[i];if(a>8.5)continue;
      float l=length(c-vec2(a>7.?0.:sign(cos(a))*.904,-1.81))/1.52;o+=sky*(.12+.62*uAim)*pow(max(0.,1.-l),1.6);}}
  else if(uSpace<3.5){float at=mix(1.34,3.33,uPhase)+.2,x=(r-at)/.24;o+=far*uAim*exp(-x*x*1.6);
      x=(r-1.34-1.45*(1.-uBurst))/(.08+.3*uBurst);o+=vec3(.66,.70,1.)*uBurst*uBurst*.6*exp(-x*x);}
  else if(uSpace<4.5){for(int i=1;i<8;i++){float z=(float(i)-uPhase)/7.,k=1./(1.+2.3*z);
      float x=(length(c-vec2(0.,-.42)*(1.-k))-(uRad-uHalf)*k)/(.045*k+.006);o+=mix(uB,uL,.45)*exp(-x*x)*(.10+1.1*(1.-z))*smoothstep(0.,.12,z)*smoothstep(uRad-uHalf+.02,uRad-uHalf-.02,r);}}
  else{float R=uRad+uHalf;for(int i=1;i<5;i++){float f=float(i),k=clamp(uPhase*4.6-f+1.,0.,1.)+uBurst*.7*(5.-f)/4.;if(k<.02)continue;
      float x=(r-R*(1.+.12*f*min(1.,k)+.03*uBeat*k))/.075;o+=mix(uB,uL,.35)*exp(-x*x)*.62*min(1.,k)*(1.-.17*f);}}
  return o;
}
`
// The soft half of the picture, drawn small: the light behind the ring (uGlass 0) and the glass itself (uGlass 1), side by side in one texture.
const SOFT=HEAD+SPACE+`in vec2 uv;out vec4 o;uniform sampler2D uTex,uBloom;uniform float uGlass;
vec2 at(vec2 p){vec2 s=p/uRes;return vec2(s.x,1.-s.y);}
void main(){
  vec2 p=vec2(uv.x,1.-uv.y)*uRes-uShake,d=squeeze(p-uC);float R=uR*uScale,L=length(d),r=L/R;
  vec2 n=d/max(L,.001);
  if(uGlass<.5){
    vec3 bloom=texture(uBloom,at(p)).rgb,col=(mix(uW1,uW2,uv.y)*.42+uD*.055*exp(-r*r*.16)*(.7+.5*uBeat))*(1.-.55*smoothstep(.5,2.6,r));
    col+=texture(uTex,at(p)).rgb*(r<1.?.30:1.)+bloom*(r<1.?.35:.85);
    col*=1.-.33*smoothstep(1.62,1.25,r); // the ring shades what is right beside it
    if(uSpace>.5)col+=space(d/R,r)*uShow;
    col+=vec3(.5,.05,.12)*uHurt*smoothstep(.35,1.,length((p/uRes-.5)*vec2(1.2,1.)))*.6;
    o=vec4(col,1.);return;
  }
  float x=(r-uRad)/uHalf;if(abs(x)>1.15)discard;x=clamp(x,-1.,1.);
  float ax=abs(x),z=sqrt(1.-x*x),edge=1.-z;vec3 nrm=vec3(n*x,z);
  // Glass: look through it at the smoke from further out, more sharply toward the edges.
  vec2 bent=p+n*R*(.30*x*ax+.16*sign(x)*edge);
  vec3 thru=texture(uTex,at(bent+n*R*.32)).rgb*.55+texture(uBloom,at(bent)).rgb*.9;
  float th=atan(d.y,d.x),lit=0.;
  for(int i=0;i<8;i++){vec4 w=uW(i);if(w.w<=0.||w.z>.9)continue;vec2 v=w.xy-uC;float mid=1.-smoothstep(.2,.45,length(v)/uR),a=abs(mod(th-atan(v.y,v.x+.0001)+TAU*.5,TAU)-TAU*.5);
    float run=a-w.z*7.;lit+=min(w.w,1.6)*exp(-w.z*5.)*mix(exp(-a*a*2.2)+.6*exp(-run*run*14.),.5,mid);} // light runs both ways round from the hit
  vec3 g=mix(uA,uB,.22+.22*sin(th-uT*.6))*(.20+.30*z)+thru*(.30+1.1*edge);
  vec3 l1=normalize(vec3(-.42,-.72,.62)),l2=normalize(vec3(.5,.75,.45));
  float s1=pow(max(dot(reflect(-l1,nrm),vec3(0,0,1)),0.),60.),s2=pow(max(dot(reflect(-l2,nrm),vec3(0,0,1)),0.),24.);
  g+=uL*s1*.75+uD*s2*.35;
  o=vec4(g+mix(uD,uL,.55)*(1.-exp(-lit*.8))*(.32+.9*pow(edge,2.2)),1.);
}`
// The only pass at full sharpness: stretch the soft half over the screen, and draw what has an edge.
const FINAL=HEAD+SPACE+`in vec2 uv;out vec4 o;uniform sampler2D uTex;uniform float uDpr;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
void main(){
  vec2 d=squeeze(vec2(uv.x,1.-uv.y)*uRes-uShake-uC);float R=uR*uScale,L=length(d),ax=abs(L/R-uRad)/uHalf,px=1./(R*uDpr);
  vec3 col=texture(uTex,vec2(uv.x*.5,uv.y)).rgb;
  if(ax<1.03){
    float fres=pow(1.-sqrt(max(0.,1.-ax*ax)),2.2);
    vec3 g=texture(uTex,vec2(.5+uv.x*.5,uv.y)).rgb+mix(uD,uL,.25+.4*uPulse)*fres*(.55+.35*uBeat+.5*uDrive);
    col=mix(col,g,smoothstep(px*1.2,-px*1.2,(ax-1.)*uHalf)*uShow);
  }
  // A hairline halo inside, breathing with the beat.
  float h=abs(L-min(.56,uRad-uHalf-.065)*R);if(h<40.)col+=uD*uShow*(.5+.6*uBeat)*(smoothstep(1.4,.3,h)*.55+exp(-h*.16)*.10);
  col=col*(1.+col*.12)/(1.+col*.55); // roll off, so nothing clips to flat white
  col=max(mix(vec3(dot(col,vec3(.3,.59,.11))),col,1.28),0.); // keep the colour the soft light washes out
  o=vec4(col+(hash(gl_FragCoord.xy)-.5)/170.,1.);
}`
// Shapes are quads. Blood sends 12 numbers each: position, four shape numbers, kind, glow, colour.
const SHAPE_V=`#version 300 es
layout(location=0) in vec4 a;layout(location=1) in vec4 b;layout(location=2) in vec4 c;
uniform vec2 uRes;out vec2 q;flat out vec4 s;flat out vec2 k;flat out vec4 ink;
void main(){
  vec2 e=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.,p;s=vec4(a.zw,b.xy);k=b.zw;ink=c;
  if(k.x>3.5&&k.x<4.5){vec2 d=a.zw-a.xy;float l=length(d);vec2 u=l>.001?d/l:vec2(1,0),n=vec2(-u.y,u.x);float w=b.x*.5+1.;
    q=vec2(e.x*(l*.5+w),e.y*w);s.x=l*.5;p=(a.xy+a.zw)*.5+u*q.x+n*q.y;}
  else{vec2 r=vec2(k.x>.5&&k.x<1.5?max(s.x,s.y):k.x>5.5?s.x+s.y*3.:k.x>1.5&&k.x<3.5?s.x+s.y*.5:s.x)+1.;q=e*r;p=a.xy+q;}
  gl_Position=vec4(p/uRes*vec2(2,-2)+vec2(-1,1),0,1);}`
const SHAPE_F=`#version 300 es
precision highp float;in vec2 q;flat in vec4 s;flat in vec2 k;flat in vec4 ink;uniform float uDpr;out vec4 o;
float edge(float d){return clamp(.5-d*uDpr,0.,1.);}
void main(){float l=length(q),a=0.;vec3 col=ink.rgb;
  if(k.x<.5){float d=l/s.x;a=d<.25?mix(1.,.627,d/.25):d<.6?mix(.627,.141,(d-.25)/.35):mix(.141,0.,min(1.,(d-.6)/.4));}
  else if(k.x<1.5){a=s.x==s.y?edge(l-s.x):edge((length(q/s.xy)-1.)*min(s.x,s.y));}
  else if(k.x<2.5)a=edge(abs(l-s.x)-s.y*.5);
  else if(k.x<3.5){float t=mod((atan(q.y,q.x)-s.z)*sign(s.w)+12.5663706,6.2831853),w=abs(s.w),g=abs(l-s.x);
    if(t>w){float c0=min(t-w,6.2831853-t);g=t-w<6.2831853-t?length(q-s.x*vec2(cos(s.z+s.w),sin(s.z+s.w))):length(q-s.x*vec2(cos(s.z),sin(s.z)));}
    a=edge(g-s.y*.5);}
  else if(k.x<4.5){vec2 d=vec2(max(abs(q.x)-s.x,0.),q.y);a=edge(length(d)-s.z*.5);}
  else if(k.x<5.5){vec2 b=q/s.x;float z=sqrt(max(0.,1.-dot(b,b)));vec3 n=vec3(b,z);float d=max(dot(n,vec3(-.38,-.55,.74)),0.);col=col*(.62+.42*d)+col*pow(1.-z,3.)*.35+vec3(1.,.92,.8)*.20*pow(d,14.);a=edge(l-s.x);}
  else{float d=(l-s.x)/s.y;a=exp(-d*d*2.);}
  a*=ink.a;o=vec4(col*a,k.y>.5?0.:a);}`

// ---------- Drawing ----------
const STRIDE=12,MOST=4000,SPARKS=6144
let gl,ring,W=1,H=1,D=1,quality=1
function program(v,f){
  const p=gl.createProgram()
  for(const [type,src] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);gl.attachShader(p,s)
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)&&!gl.isContextLost())throw Error(gl.getShaderInfoLog(s))}
  gl.linkProgram(p);const at={};return {p,u:n=>at[n]??=gl.getUniformLocation(p,n)}
}
function surface(){
  const tex=gl.createTexture(),frame=gl.createFramebuffer();gl.bindTexture(gl.TEXTURE_2D,tex)
  for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v)
  return {tex,frame,w:0,h:0}
}
function fitSurface(s,w,h){
  if(s.w===w&&s.h===h)return
  s.w=w;s.h=h;gl.bindTexture(gl.TEXTURE_2D,s.tex)
  if(ring.deep)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,w,h,0,gl.RGBA,gl.HALF_FLOAT,null);else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
  gl.bindFramebuffer(gl.FRAMEBUFFER,s.frame);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,s.tex,0)
  gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT)
}
function openGpu(){
  gl=cv.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'high-performance'})
  if(!gl)throw Error('This browser has no WebGL 2')
  const deep=!!(gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float'))
  const list=gl.createVertexArray(),buffer=gl.createBuffer(),cloud=gl.createVertexArray(),sparks=gl.createBuffer()
  gl.bindVertexArray(list);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,MOST*STRIDE*4,gl.DYNAMIC_DRAW)
  for(let i=0;i<3;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,STRIDE*4,i*16);gl.vertexAttribDivisor(i,1)}
  gl.bindVertexArray(cloud);gl.bindBuffer(gl.ARRAY_BUFFER,sparks);gl.bufferData(gl.ARRAY_BUFFER,SPARKS*12,gl.DYNAMIC_DRAW)
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,12,0)
  ring={deep,smoke:program(FULL,SMOKE),spark:program(SPARK_V,SPARK_F),blur:program(FULL,BLUR),soft:program(FULL,SOFT),final:program(FULL,FINAL),shapes:program(SHAPE_V,SHAPE_F),
    light:[surface(),surface()],glow:[surface(),surface()],half:surface(),plain:gl.createVertexArray(),list,buffer,cloud,sparks,turn:0}
}
function draw(scene,shapes,count,swarm,sparks){
  const g=ring,k=Math.min(1,Math.sqrt(4.4e5/(W*H))),lw=Math.round(W*k),lh=Math.round(H*k),bw=lw>>2,bh=lh>>2
  for(const s of g.light)fitSurface(s,lw,lh)
  for(const s of g.glow)fitSurface(s,bw,bh)
  fitSurface(g.half,W*2,H)
  const from=g.light[g.turn],to=g.light[g.turn^=1]
  const pass=(q,out,w,h,tex)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,out);gl.viewport(0,0,w,h);gl.useProgram(q.p);gl.bindTexture(gl.TEXTURE_2D,tex)}
  gl.disable(gl.BLEND);gl.activeTexture(gl.TEXTURE0);gl.bindVertexArray(g.plain)
  pass(g.smoke,to.frame,lw,lh,from.tex);gl.uniform4fv(g.smoke.u('D'),scene);gl.drawArrays(gl.TRIANGLES,0,3)
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.bindVertexArray(g.cloud);gl.bindBuffer(gl.ARRAY_BUFFER,g.sparks);gl.bufferSubData(gl.ARRAY_BUFFER,0,swarm)
  gl.useProgram(g.spark.p);gl.uniform4fv(g.spark.u('D'),scene);gl.uniform1f(g.spark.u('uPx'),lw/W*Math.max(1,scene[8]/150));gl.drawArrays(gl.POINTS,0,sparks)
  gl.disable(gl.BLEND);gl.bindVertexArray(g.plain)
  pass(g.blur,g.glow[0].frame,bw,bh,to.tex);gl.uniform2f(g.blur.u('uStep'),1/bw,0);gl.drawArrays(gl.TRIANGLES,0,3)
  pass(g.blur,g.glow[1].frame,bw,bh,g.glow[0].tex);gl.uniform2f(g.blur.u('uStep'),0,1/bh);gl.drawArrays(gl.TRIANGLES,0,3)
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,g.glow[1].tex);gl.activeTexture(gl.TEXTURE0)
  pass(g.soft,g.half.frame,W,H,to.tex);gl.uniform4fv(g.soft.u('D'),scene);gl.uniform1i(g.soft.u('uBloom'),1);gl.uniform1f(g.soft.u('uGlass'),0);gl.drawArrays(gl.TRIANGLES,0,3)
  // The glass only covers a square round the ring.
  const R=Math.ceil(scene[8]*scene[16]*1.36),cx=scene[2]+scene[6],cy=H-scene[3]-scene[7]
  gl.viewport(W,0,W,H);gl.enable(gl.SCISSOR_TEST);gl.scissor(W+Math.max(0,Math.floor(cx-R)),Math.max(0,Math.floor(cy-R)),2*R,2*R);gl.uniform1f(g.soft.u('uGlass'),1);gl.drawArrays(gl.TRIANGLES,0,3);gl.disable(gl.SCISSOR_TEST)
  pass(g.final,null,cv.width,cv.height,g.half.tex);gl.uniform4fv(g.final.u('D'),scene);gl.uniform1f(g.final.u('uDpr'),D);gl.drawArrays(gl.TRIANGLES,0,3)
  if(!count)return
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  gl.bindVertexArray(g.list);gl.bindBuffer(gl.ARRAY_BUFFER,g.buffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,shapes)
  gl.useProgram(g.shapes.p);gl.uniform2f(g.shapes.u('uRes'),W,H);gl.uniform1f(g.shapes.u('uDpr'),D);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,count)
}
/** Full sharpness unless the phone cannot keep up. Two slow stretches in a row lower it one step. */
let lastAt=0,slow=0,seen=0
function pace(now){
  const gap=now-lastAt;lastAt=now;if(gap>100)return
  seen++;if(gap>21)slow++
  if(seen<120)return
  if(slow>24&&quality>.55){quality-=.15;fit()}
  seen=slow=0
}
cv.addEventListener('webglcontextlost',e=>{e.preventDefault();ring=null})
cv.addEventListener('webglcontextrestored',openGpu)

// ---------- Sound ----------
let resting=0
/** The sound engine warms a phone even in silence, so it sleeps when nothing has played for a moment. */
function rest(ms){clearTimeout(resting);resting=setTimeout(()=>{if(!source&&audio?.state==='running')audio.suspend().catch(()=>{})},ms)}
let audio,trim,level,source,buffer,held='',origin=0,offset=0,hush
const spectrum=new Uint8Array(512)
function wake(){
  rest(30000) // cancels a sleep that is already on its way
  try{
    if(navigator.audioSession)navigator.audioSession.type='playback'
    if(!audio){
      audio=new (window.AudioContext||webkitAudioContext)({latencyHint:'playback'})
      trim=audio.createGain();trim.gain.value=.6*.85
      level=audio.createAnalyser();level.fftSize=1024;level.smoothingTimeConstant=.6
      trim.connect(audio.destination);trim.connect(level)
    }
    if(audio.state!=='running')audio.resume().catch(()=>{})
    // iPhones mute Web Audio with the silent switch unless a media element plays too, so loop a silent clip.
    if(!hush){const n=1600,b=new Uint8Array(44+n).fill(128),v=new DataView(b.buffer),s=(at,t)=>[...t].forEach((c,i)=>b[at+i]=c.charCodeAt(0))
      s(0,'RIFF');v.setUint32(4,36+n,true);s(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);v.setUint32(28,8000,true);v.setUint16(32,1,true);v.setUint16(34,8,true);s(36,'data');v.setUint32(40,n,true)
      hush=new Audio(URL.createObjectURL(new Blob([b],{type:'audio/wav'})));hush.loop=true}
    hush.play().catch(()=>{})
  }catch{}
}
/** The song second the player is hearing at a moment on the page clock, or -1 when nothing sounds. */
function heard(at){
  if(!source||audio.state!=='running')return -1
  return offset+audio.currentTime-Math.min(1,Math.max(0,(performance.now()-at)/1000))-origin-(audio.outputLatency||audio.baseLatency||0)
}
function start(at){
  silence();$('word').textContent='';origin=audio.currentTime+.05;offset=at
  const node=audio.createBufferSource(),gain=audio.createGain(),end=origin+buffer.duration-at
  node.buffer=buffer;node.connect(gain).connect(trim)
  gain.gain.setValueAtTime(0,origin);gain.gain.linearRampToValueAtTime(1,origin+.025)
  gain.gain.setValueAtTime(1,Math.max(origin+.025,end-.055));gain.gain.linearRampToValueAtTime(0,Math.max(origin+.03,end))
  node.start(origin,at);source={node,gain};run()
}
function silence(){
  if(!source)return
  const {node,gain}=source,t=audio.currentTime;source=null
  gain.gain.cancelScheduledValues(t);gain.gain.setTargetAtTime(0,t,.004)
  try{node.stop(t+.04)}catch{}
  setTimeout(()=>gain.disconnect(),120);hush?.pause();rest(1500)
}
const limit=(p,ms)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(Error('took too long')),ms))])
async function load(file){
  wake()
  try{
    if(!audio)throw Error('no audio')
    if(held!==file){
      buffer=null;held=''
      const r=file==='own'?{ok:true,arrayBuffer:async()=>{const f=mine||await shelf('get');if(!f)throw Error('add your song again');return(mine=f).arrayBuffer()}}:await limit(fetch(file+'.'+document.documentElement.dataset.audio),60000);if(!r.ok)throw Error('error '+r.status)
      buffer=await limit(audio.decodeAudioData(await limit(r.arrayBuffer(),60000)),20000);held=file
    }
    if(audio.state!=='running')await limit(audio.resume(),5000)
    clearTimeout(resting);send({on:'loaded'});rest(4000)
  }catch(e){send({on:'failed',v:String(e.message||e).slice(0,80)})}
}

// ---------- Your own song ----------
// The file stays on this device. A beat tracker listens to it here, then Blood works out the rest.
let mine=null
/** One shelf in the browser's database, holding one song file. */
const shelf=(how,...a)=>new Promise((ok,no)=>{const o=indexedDB.open('ring-blood',1);o.onupgradeneeded=()=>o.result.createObjectStore('songs');o.onerror=()=>no(o.error)
  o.onsuccess=()=>{const t=o.result.transaction('songs',how==='get'?'readonly':'readwrite'),q=t.objectStore('songs')[how](...a,'own');t.oncomplete=()=>{o.result.close();ok(q.result)};t.onerror=t.onabort=()=>{o.result.close();no(t.error)}}})
let picked=null
function pick(){
  const i=document.createElement('input');i.type='file';i.accept='audio/*,.mp3,.m4a,.wav,.flac,.ogg'
  i.onchange=()=>{if(i.files[0]){picked=i.files[0];send({on:'listening',v:picked.name.replace(/\.[^.]+$/,'')})}};i.click()
}
/** Beats and bar starts from the tracker, or none when it cannot run or takes too long. */
const track=x=>new Promise(ok=>{let w;const none={beats:[],downs:[]},done=v=>{clearTimeout(late);w?.terminate();ok(v)},late=setTimeout(()=>done(none),90000)
  try{w=new Worker('ear/ear.js');w.onmessage=e=>{if(e.data.error)console.warn('ring:',e.data.error);done(e.data.beats?e.data:none)};w.onerror=()=>done(none);w.postMessage({x},[x.buffer])}catch{done(none)}})
async function listen(){
  const file=picked
  try{
    if(file.size>1.5e8)throw Error('That file is too big. Try an MP3 or M4A.')
    const raw=await file.arrayBuffer(),id=[...new Uint8Array(await crypto.subtle.digest('SHA-256',raw))].slice(0,8).map(b=>b.toString(16).padStart(2,'0')).join('')
    let wave;try{wave=await new OfflineAudioContext(1,1,22050).decodeAudioData(raw)}catch{throw Error('This browser could not read that file. Try an MP3, M4A or WAV.')}
    if(wave.duration<20||wave.duration>900)throw Error('Pick a song between 20 seconds and 15 minutes long.')
    const x=wave.getChannelData(0).slice();if(wave.numberOfChannels>1){const r=wave.getChannelData(1);for(let i=0;i<x.length;i++)x[i]=(x[i]+r[i])/2}
    const low=new Float32Array(x.length>>1);for(let i=0;i<low.length;i++)low[i]=(x[2*i]+x[2*i+1])/2
    const {beats,downs}=await track(x),about=enc.encode(JSON.stringify({id:'own-'+id,name:file.name.replace(/\.[^.]+$/,'')})),kept=[]
    const put=a=>{const n=Math.max(16,a.byteLength),p=B.blood_alloc(n,16)>>>0;kept.push([p,n]);bytes(p,a.byteLength).set(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));return[p,a.length]}
    const args=[low,Float32Array.from(beats),Float32Array.from(downs),about].flatMap(put)
    B.ring_own(app,...args);for(const k of kept)B.blood_free(...k)
    obey()
  }catch(e){send({on:'unheard',v:String(e.message||e).slice(0,120)})}
}

// ---------- The bridge to Blood ----------
const enc=new TextEncoder(),dec=new TextDecoder()
let B,app,sheet,queue=[],busy=false
const bytes=(p,n)=>new Uint8Array(B.memory.buffer,p,n)
function send(o){
  if(!app)return
  queue.push({now:performance.now(),epoch:Date.now(),rid:[...crypto.getRandomValues(new Uint8Array(8))].map(b=>b.toString(16).padStart(2,'0')).join(''),...o})
  if(busy)return
  busy=true
  try{while(queue.length){const b=enc.encode(JSON.stringify(queue.shift())),p=B.blood_alloc(b.length,16)>>>0
    bytes(p,b.length).set(b);B.ring_event(app,p,b.length);B.blood_free(p,b.length);obey()}}finally{busy=false}
}
/** Carry out what the game asked for. */
function obey(){
  let n=B.ring_commands(app,sheet.out,sheet.cap)>>>0
  if(n>sheet.cap){B.blood_free(sheet.out,sheet.cap);sheet.cap=n*2;sheet.out=B.blood_alloc(sheet.cap,16)>>>0;n=B.ring_commands(app,sheet.out,sheet.cap)>>>0}
  if(n)for(const [name,...a] of JSON.parse(dec.decode(bytes(sheet.out,n))))DO[name]?.(...a)
}
const KEY=k=>'ring-blood-'+k
const recall=(...keys)=>{for(const k of keys){try{const v=localStorage.getItem(k);if(v)return v}catch{}}return ''}
let banner
const DO={
  view(html,keep){const y=panel.scrollTop;panel.hidden=false;box.innerHTML=html;panel.scrollTop=keep?y:0;if(html.includes('chToast'))$('chRing')?.classList.add('flash')},
  panel(kind){panel.hidden=true;for(const id of ['again','leave'])$(id).hidden=kind!=='quick'},
  pause(){audio?.suspend().catch(()=>{});hush?.pause()},resume(){wake()},reload(){location.reload()},
  html(id,v){const e=$(id);if(e)e.innerHTML=v},
  text(id,v){const e=$(id);if(e)e.textContent=v},
  outer(id,v){const e=$(id);if(e)e.outerHTML=v},
  near(id){$(id)?.scrollIntoView({block:'nearest'})},flash(name){box.querySelector('.'+name)?.classList.add('flash')},
  class(id,name,on){$(id)?.classList.toggle(name,!!on)},
  able(id,on){const e=$(id);if(e)e.disabled=!on},
  live(i){i=+i;for(const e of document.querySelectorAll('#chRing .chItem')){const a=+e.dataset.i;e.classList.toggle('live',i>=a&&i<=+(e.dataset.j??a))}},
  pick,listen,keepSong(){mine=picked;held='';shelf('put',mine).catch(()=>DO.text('labMessage','Added, but this browser could not keep the file for next time.'))},
  load,start:at=>start(+at),silence,
  store(k,v){try{localStorage.setItem(KEY(k),v)}catch{const e=$('labStatus');if(e)e.textContent='This device is out of storage'}},
  tier(colour,shine,progress){const s=$('top').style;s.setProperty('--tier',colour);s.setProperty('--shine',shine?colour:'transparent');$('streakTrack').style.setProperty('--progress',progress)},
  bump(big){if(!reduce)$('sNow').animate([{transform:`scale(${big?1.35:1.12})`},{transform:'scale(1)'}],big?320:140)},
  banner(text,big){const e=$('hitBanner'),t=$('top');e.textContent=text;e.classList.toggle('big',!!big)
    const s=new Float32Array(B.memory.buffer,sheet.scene,88);e.style.top=Math.max(t.offsetTop+t.offsetHeight+3,s[3]-s[8]*1.31-38)+'px'
    banner?.cancel();banner=e.animate(reduce?[{opacity:1},{opacity:0}]:[{opacity:1,transform:'scale(.78) translateY(5px)'},{opacity:1,transform:'scale(1.18)',offset:.16},{opacity:1,transform:'scale(1)',offset:.56},{opacity:0,transform:'translateY(-9px)'}],big?740:390)},
  // Questions wait for the current event to finish, so the screen behind is up to date.
  ask(kind,text,value,id){setTimeout(()=>{const v=kind==='prompt'?prompt(text,value):confirm(text);send({on:'answer',id,v:typeof v==='string'?v:'',none:v===null||v===false})})},
  after(ms,id){setTimeout(()=>send({on:'timer',id}),+ms)},
  get(url,id){reply(id,()=>fetch(url,{cache:'no-store'}))},
  post(url,body,id){reply(id,()=>fetch('/'+url,{method:'POST',headers:{'Content-Type':'application/json'},body}))},
  // Shared plays go to their own server, with nothing about this page or browser that it does not need.
  mail(path,body,id){reply(id,()=>fetch(document.documentElement.dataset.plays+path,{method:'POST',body,credentials:'omit',referrerPolicy:'no-referrer'}))},
  share(mix){const url=location.href.split('#')[0]+'#mix='+mix,e=$('labLink');if(e){e.hidden=false;e.value=url;e.select()}
    navigator.clipboard?.writeText(url).then(()=>DO.text('labMessage','Mix link copied.'),()=>DO.text('labMessage','Copy the link below.'))},
  unlink(){history.replaceState(null,'',location.pathname+location.search)},
  async save(name,text){const f=new File([text],name+'-'+new Date().toISOString().slice(0,10)+'.json',{type:'application/json'})
    if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[f]}))return navigator.share({files:[f]}).catch(()=>{})
    const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),9000)},
  word(text,colour,x,y,size){const e=$('word');e.textContent=text;e.style.cssText=`color:${colour};left:${x}px;top:${y}px;font-size:${size}px`},
  log(...a){console.warn('ring:',...a)}
}
async function reply(id,ask){let status=0,body='';try{const r=await limit(ask(),15000);status=r.status;if(r.ok)body=await r.text()}catch{}send({on:'reply',id,status,body})}

// ---------- The flight recorder (open the page with ?record) ----------
/** Everything since the page opened, packed small, for `replay` to play back. */
async function readTape(){
  const n=B.ring_tape(app,0,0)>>>0,p=B.blood_alloc(n,16)>>>0;B.ring_tape(app,p,n)
  const raw=bytes(p,n).slice();B.blood_free(p,n)
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
}
function offerTape(){
  const b=document.createElement('button');b.id='saveTape';b.textContent='Save recording'
  b.style.cssText='position:fixed;right:12px;bottom:calc(92px + env(safe-area-inset-bottom));z-index:9999;padding:12px 16px'
  // The share sheet needs a file ready at the moment of the tap, so a first tap packs it and a second one shares it.
  let ready
  b.onclick=async()=>{
    if(!ready){b.textContent='Packing…';ready=new File([await readTape()],'ring-'+new Date().toISOString().slice(0,19).replace(/:/g,'-')+'.tape',{type:'application/octet-stream'});b.textContent='Tap to send';return}
    const f=ready;ready=null;b.textContent='Save recording'
    if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[f]}))return navigator.share({files:[f]}).catch(()=>{})
    const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),9000)
  }
  new MutationObserver(()=>{b.hidden=panel.hidden}).observe(panel,{attributes:true,attributeFilter:['hidden']})
  document.body.append(b)
}

// ---------- One frame ----------
let going=false
function run(){if(!going){going=true;requestAnimationFrame(frame)}}
function frame(){
  if(!source){going=false;return}
  const now=performance.now()
  level.getByteFrequencyData(spectrum);bytes(sheet.sound,512).set(spectrum)
  pace(now)
  const n=B.ring_tick(app,now,heard(now),sheet.sound,512,sheet.scene,88,sheet.shapes,MOST*STRIDE)>>>0
  obey()
  if(n!==0xffffffff&&ring&&source){
    const m=B.ring_swarm(app,sheet.swarm,SPARKS*3),f=(at,k)=>new Float32Array(B.memory.buffer,at,k)
    draw(f(sheet.scene,88),f(sheet.shapes,n*STRIDE),n,f(sheet.swarm,m*3),m)
  }
  requestAnimationFrame(frame)
}

// ---------- Touch, keys and buttons ----------
const mouse=[0,0],touch=(kind,id,x,y,at)=>{B.ring_touch(app,kind,id,x,y,heard(at))}
cv.addEventListener('pointerdown',e=>{if(!e.button){e.preventDefault();touch(0,e.pointerId,e.clientX,e.clientY,e.timeStamp)}})
for(const [name,kind] of [['pointermove',1],['pointerup',2],['pointercancel',3]])cv.addEventListener(name,e=>{mouse[0]=e.clientX;mouse[1]=e.clientY;touch(kind,e.pointerId,e.clientX,e.clientY,e.timeStamp)})
for(const name of ['touchstart','touchmove'])cv.addEventListener(name,e=>e.preventDefault(),{passive:false})
$('stop').onclick=()=>send({on:'stop'});$('again').onclick=()=>send({on:'restart'});$('leave').onclick=()=>send({on:'leave'})
$('points').onclick=e=>{e.currentTarget.blur();send({on:'board'})}
const typing=()=>/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName||'')
addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey)return
  if(panel.hidden){const i=['KeyZ','KeyX'].indexOf(e.code);if(i>=0&&!e.repeat)touch(0,1e6+i,...mouse,e.timeStamp);if(e.code==='Escape')send({on:'stop'});const k={ArrowRight:1,ArrowLeft:-1}[e.code];if(k){e.preventDefault();send({on:'look',i:String(k)})}return}
  if(e.target.id==='rtPartNote'&&e.code==='Enter'){e.preventDefault();e.target.blur()}
  if(!$('chRing')||$('rate')||e.repeat||typing())return
  if(e.code==='Space'){e.preventDefault();document.activeElement?.blur()}
  if(/^(Space|Key[QEASDZC])$/.test(e.code))send({on:'key',from:'ch',id:e.code,t:heard(e.timeStamp)})
})
addEventListener('keyup',e=>{const i=['KeyZ','KeyX'].indexOf(e.code);if(i>=0&&panel.hidden)touch(2,1e6+i,...mouse,e.timeStamp)})
box.addEventListener('click',e=>{
  const b=e.target.closest('[data-act],[data-ch],[data-v],[data-pl],[data-rt],[data-sh],[data-qk]');if(!b||b.disabled)return
  if(b.tagName==='A')e.preventDefault()
  const d=b.dataset,from=d.act?'lab':d.ch?'ch':d.v?'v':d.pl?'pl':d.rt?'rt':d.sh?'sh':'qk',r=b.getBoundingClientRect()
  send({on:'click',from,act:d.act||d.ch||d.v||d.pl||d.rt||d.sh||d.qk,i:d.i||'',j:d.j||'',x:(e.clientX-r.left)/r.width})
})
const change=e=>{
  const q=e.target,d=q.dataset,slide=q.type==='range',v=q.type==='checkbox'?(q.checked?'1':''):q.value
  if(q.id==='rtPartNote'){if(e.type==='input')send({on:'input',from:'rt',v});return}
  if(q.id==='qkSong')return send({on:'change',from:'qk',act:'song',v})
  if(q.id==='labLink'||(e.type==='input'&&!slide))return
  if(d.cp){const o=q.parentElement.querySelector('output');if(o)o.textContent=v+(o.dataset.unit||'');send({on:e.type,from:'cp',act:d.cp,v})}
  else if(/^ch/.test(q.id))send({on:'change',from:'ch',id:q.id,v})
  else if(e.type==='input'||!slide)send({on:e.type,from:'lab',id:q.id,i:d.setting||'0',v:q.type==='checkbox'&&d.setting?(v||'0'):v})
}
box.addEventListener('input',change);box.addEventListener('change',change)
box.addEventListener('toggle',e=>{const i=e.target.dataset?.group;if(i)send({on:'toggle',from:'lab',i,v:e.target.open?'1':''})},true)
box.addEventListener('pointerdown',e=>{const p=e.target.closest('.chPad');if(p&&source)send({on:'down',from:'ch',i:p.dataset.i,t:heard(e.timeStamp)})})
function fit(){
  W=innerWidth;H=innerHeight;D=Math.max(.75,quality*Math.min(3,devicePixelRatio||1,Math.sqrt(4.2e6/(W*H))))
  cv.width=Math.round(W*D);cv.height=Math.round(H*D)
  const t=$('top'),b=$('bottom');send({on:'size',w:W,h:H,top:t.offsetTop+t.offsetHeight,bottom:b.offsetTop})
}
addEventListener('resize',fit)
document.addEventListener('visibilitychange',()=>{send({on:document.hidden?'hidden':'shown'});if(document.hidden)rest(150)})
addEventListener('pagehide',()=>send({on:'hidden'}))

;(async()=>{
  try{
    openGpu()
    B=(await WebAssembly.instantiateStreaming(fetch('ring.wasm'),{})).instance.exports
    B.__wasm_call_ctors?.()
    const room=n=>B.blood_alloc(n,16)>>>0
    sheet={cap:1<<18,out:room(1<<18),sound:room(512),scene:room(88*4),shapes:room(MOST*STRIDE*4),swarm:room(SPARKS*12)}
    const recording=new URLSearchParams(location.search).has('record')
    app=B[recording?'ring_new_recorded':'ring_new'](crypto.getRandomValues(new Uint32Array(1))[0])
    if(recording)offerTape()
    let link='';try{if(location.hash.startsWith('#mix='))link=decodeURIComponent(location.hash.slice(5))}catch{}
    fit()
    send({on:'init',page:new URLSearchParams(location.search).get('page')||'',nested:location.pathname.includes('/play/'),secure:location.protocol==='https:',calm:reduce,link,
      device:/iPhone|iPad|Android/.exec(navigator.userAgent)?.[0]||(navigator.maxTouchPoints>1?'iPad':'computer'),
      // The first visit starts from what the Lab already saved. The old saves are only read, never changed.
      small:matchMedia('(max-width:700px)').matches,rings:recall(KEY('rings')),quick:recall(KEY('quick'),'ring-quick-v1'),
      lab:recall(KEY('lab'),'ring-mechanics-v1'),editor:recall(KEY('editor'),'ring-choreo-v1'),menu:recall(KEY('menu'),'ring-v25-1'),log:recall(KEY('log')),scores:recall(KEY('scores')),look:recall(KEY('look')),own:recall(KEY('own')),share:recall(KEY('share')),plays:document.documentElement.dataset.plays})
    const check=()=>{if(!document.hidden&&panel.hidden===false)send({on:'check'})}
    check();setInterval(check,30000);document.addEventListener('visibilitychange',check)
  }catch(e){console.error(e);box.innerHTML='<h1>Ring could not open</h1><p></p><button onclick="location.reload()">Try again</button>';box.querySelector('p').textContent=String(e.message||e)}
})()
