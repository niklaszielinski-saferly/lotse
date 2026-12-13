// Wolken-GL: tausende weiche Punkte, Verläufe und Texturen in wenigen Durchgängen auf der Grafikkarte (WebGL2, Instancing).
// Übernommen von der Website (marke/site/gl). Ohne WebGL2 gibt create() null zurück, dann zeichnet der 2D-Weg.
export const WolkenGL=(()=>{
const oklch=(L,C,h)=>{const hr=h*Math.PI/180,a=C*Math.cos(hr),b=C*Math.sin(hr);
 const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.291485548*b)**3;
 const f=x=>{x=Math.max(0,Math.min(1,x));return x<=.0031308?12.92*x:1.055*Math.pow(x,1/2.4)-.055};
 return[f(4.0767416621*l-3.3077115913*m+.2309699292*s),f(-1.2684380046*l+2.6097574011*m-.3413193965*s),f(-.0041960863*l-.7034186147*m+1.707614701*s)]};
const VS=`#version 300 es
precision highp float;
layout(location=0) in vec2 aC;layout(location=1) in vec4 aP;layout(location=2) in vec4 aK;
uniform vec2 uRes;
out vec2 vL;out vec4 vK;flat out float vKind;out float vH;out vec2 vPos;
void main(){float ext=aP.z+(aP.w<1.5||aP.w>3.5?2.:0.);vec2 p=aP.xy+aC*ext;vL=aC*ext;vK=aK;vKind=aP.w;vH=aP.z;vPos=p;gl_Position=vec4(p.x/uRes.x*2.-1.,1.-p.y/uRes.y*2.,0,1);}`;
const FS=`#version 300 es
precision highp float;
in vec2 vL;in vec4 vK;flat in float vKind;in float vH;in vec2 vPos;
uniform float uDpr;uniform vec3 uClip;uniform vec3 uRing;out vec4 o;
float ov(float d,float h){return clamp(min(d+.5,h)-max(d-.5,-h),0.,1.);}
void main(){float k=vKind,a;
 if(k<.5){a=ov(vL.x*uDpr,vH*uDpr)*ov(vL.y*uDpr,vH*uDpr);}
 else if(k<1.5){a=clamp(vH*uDpr-length(vL)*uDpr+.5,0.,1.);}
 else if(k<2.5){a=max(0.,1.-length(vL)/vH);}
 else if(k<3.5){float t=length(vL)/vH;a=t<.5?mix(1.,.35,t*2.):max(0.,mix(.35,0.,(t-.5)*2.));}
 else if(k<4.5){a=ov((length(vL)-vH)*uDpr,.5*uDpr);float ty=clamp((vL.y/vH+1.)*.5,0.,1.);a*=ty<.55?mix(uRing.x,uRing.y,ty/.55):mix(uRing.y,uRing.z,(ty-.55)/.45);}
 else{a=ov((length(vL)-vH)*uDpr,.5*uDpr);float s=(atan(vL.y,vL.x)+3.14159265)*vH;a*=step(mod(s,5.),2.);}
 if(uClip.z>0.)a*=clamp((uClip.z-distance(vPos,uClip.xy))*uDpr+.5,0.,1.);
 a*=vK.a;o=vec4(vK.rgb*a,a);}`;
const TVS=`#version 300 es
precision highp float;
layout(location=0) in vec2 aC;uniform vec2 uRes;uniform vec4 uRect;uniform vec4 uUV;out vec2 vUV;out vec2 vPos;
void main(){vec2 t=aC*.5+.5;vec2 p=uRect.xy+t*uRect.zw;vPos=p;vUV=mix(uUV.xy,uUV.zw,t);gl_Position=vec4(p.x/uRes.x*2.-1.,1.-p.y/uRes.y*2.,0,1);}`;
const TFS=`#version 300 es
precision highp float;
in vec2 vUV;in vec2 vPos;uniform sampler2D uT;uniform float uA;uniform float uDpr;uniform vec3 uClip;out vec4 o;
void main(){float a=uA;if(uClip.z>0.)a*=clamp((uClip.z-distance(vPos,uClip.xy))*uDpr+.5,0.,1.);o=texture(uT,vUV)*a;}`;
const LVS=`#version 300 es
precision highp float;
layout(location=0) in vec2 aP;layout(location=1) in float aS;layout(location=2) in vec4 aK;uniform vec2 uRes;out float vS;out vec4 vK;
void main(){vS=aS;vK=aK;gl_Position=vec4(aP.x/uRes.x*2.-1.,1.-aP.y/uRes.y*2.,0,1);}`;
const LFS=`#version 300 es
precision highp float;
in float vS;in vec4 vK;uniform float uDpr;uniform float uE;out vec4 o;
void main(){float a=clamp(min(vS*uE+.5,.5*uDpr)-max(vS*uE-.5,-.5*uDpr),0.,1.)*vK.a;o=vec4(vK.rgb*a,a);}`;
function create(cv){
 let gl;try{gl=cv.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false,powerPreference:'high-performance'})}catch(e){gl=null}
 if(!gl)return null;
 const api={gl,W:1,H:1,dpr:1,ok:true,n:0,cap:4096,buf:new Float32Array(4096*8),ln:0,lcap:256,lbuf:new Float32Array(256*42)};
 let P,T,Lp,quad,inst,lb,vaoP,vaoT,vaoL,U={},texs=[];
 const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o};
 const prog=(v,f)=>{const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,v));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,f));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));return p};
 const un=(p,names)=>{const o={};for(const n of names)o[n]=gl.getUniformLocation(p,n);return o};
 function init(){
  P=prog(VS,FS);T=prog(TVS,TFS);Lp=prog(LVS,LFS);
  U.P=un(P,['uRes','uDpr','uClip','uRing']);U.T=un(T,['uRes','uRect','uUV','uT','uA','uDpr','uClip']);U.L=un(Lp,['uRes','uDpr','uE']);
  quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  inst=gl.createBuffer();
  vaoP=gl.createVertexArray();gl.bindVertexArray(vaoP);gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ARRAY_BUFFER,inst);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.FLOAT,false,32,0);gl.vertexAttribDivisor(1,1);
  gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,4,gl.FLOAT,false,32,16);gl.vertexAttribDivisor(2,1);
  vaoT=gl.createVertexArray();gl.bindVertexArray(vaoT);gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  lb=gl.createBuffer();vaoL=gl.createVertexArray();gl.bindVertexArray(vaoL);gl.bindBuffer(gl.ARRAY_BUFFER,lb);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,28,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,1,gl.FLOAT,false,28,8);gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,4,gl.FLOAT,false,28,12);
  gl.bindVertexArray(null);gl.enable(gl.BLEND);gl.disable(gl.DEPTH_TEST);
  for(const t of texs)t.up()}
 try{init()}catch(e){console.warn(e);return null}
 cv.addEventListener('webglcontextlost',e=>{e.preventDefault();api.ok=false});
 cv.addEventListener('webglcontextrestored',()=>{try{init();api.ok=true}catch(e){}});
 const blend=m=>{if(m==='add')gl.blendFuncSeparate(gl.ONE,gl.ONE,gl.ONE,gl.ONE);else if(m==='screen')gl.blendFuncSeparate(gl.ONE,gl.ONE_MINUS_SRC_COLOR,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);else gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)};
 const clipU=(loc,c)=>c?gl.uniform3f(loc,c[0],c[1],c[2]):gl.uniform3f(loc,0,0,-1);
 api.size=(W,H,dpr)=>{api.W=W;api.H=H;api.dpr=dpr;cv.width=Math.max(1,Math.round(W*dpr));cv.height=Math.max(1,Math.round(H*dpr));gl.viewport(0,0,cv.width,cv.height)};
 api.clear=()=>{gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)};
 /* Punkt: x,y Mitte, h halbe Größe bzw. Radius, k Art (0 Quadrat, 1 Kreis, 2 Verlauf, 3 Verlauf mit drei Stufen, 4 Rand, 5 gestrichelter Ring), Farbe 0..1, a Deckkraft */
 api.pt=(x,y,h,k,r,g,b,a)=>{if(a<=.002)return;if(api.n>=api.cap){const nb=new Float32Array(api.cap*16);nb.set(api.buf);api.buf=nb;api.cap*=2}
  const o=api.n++*8,B=api.buf;B[o]=x;B[o+1]=y;B[o+2]=h;B[o+3]=k;B[o+4]=r;B[o+5]=g;B[o+6]=b;B[o+7]=a};
 api.flush=(mode,clip,ring)=>{if(!api.n||!api.ok){api.n=0;return}gl.useProgram(P);gl.bindVertexArray(vaoP);gl.bindBuffer(gl.ARRAY_BUFFER,inst);gl.bufferData(gl.ARRAY_BUFFER,api.buf.subarray(0,api.n*8),gl.STREAM_DRAW);
  gl.uniform2f(U.P.uRes,api.W,api.H);gl.uniform1f(U.P.uDpr,api.dpr);clipU(U.P.uClip,clip);gl.uniform3f(U.P.uRing,...(ring||[1,1,1]));blend(mode);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,api.n);api.n=0};
 /* Linie, 1 CSS-Pixel breit, geglättet */
 api.line=(x1,y1,x2,y2,r,g,b,a)=>{if(a<=.002)return;const dx=x2-x1,dy=y2-y1,l=Math.hypot(dx,dy)||1,e=.5+1.5/api.dpr,nx=-dy/l*e,ny=dx/l*e;
  if(api.ln>=api.lcap){const nb=new Float32Array(api.lcap*84);nb.set(api.lbuf);api.lbuf=nb;api.lcap*=2}
  const v=[[x1+nx,y1+ny,e],[x1-nx,y1-ny,-e],[x2+nx,y2+ny,e],[x2+nx,y2+ny,e],[x1-nx,y1-ny,-e],[x2-nx,y2-ny,-e]];let o=api.ln++*42;
  for(const q of v){const B=api.lbuf;B[o]=q[0];B[o+1]=q[1];B[o+2]=q[2];B[o+3]=r;B[o+4]=g;B[o+5]=b;B[o+6]=a;o+=7}};
 api.flushLines=mode=>{if(!api.ln||!api.ok){api.ln=0;return}gl.useProgram(Lp);gl.bindVertexArray(vaoL);gl.bindBuffer(gl.ARRAY_BUFFER,lb);gl.bufferData(gl.ARRAY_BUFFER,api.lbuf.subarray(0,api.ln*42),gl.STREAM_DRAW);
  gl.uniform2f(U.L.uRes,api.W,api.H);gl.uniform1f(U.L.uDpr,api.dpr);gl.uniform1f(U.L.uE,api.dpr);blend(mode||'over');gl.drawArrays(gl.TRIANGLES,0,api.ln*6);api.ln=0};
 /* Textur aus einer 2D-Fläche (einmal gezeichnet) */
 api.tex=(src,mip)=>{const t={src,w:src.width,h:src.height,t:null,up(){t.t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t.t);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);if(mip){gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)}else gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)},
  drop(){if(t.t)gl.deleteTexture(t.t);const i=texs.indexOf(t);if(i>=0)texs.splice(i,1)}};t.up();texs.push(t);return t};
 api.quad=(t,x,y,w,h,a,mode,clip,uv)=>{if(a<=.002||!api.ok)return;gl.useProgram(T);gl.bindVertexArray(vaoT);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,t.t);
  gl.uniform1i(U.T.uT,0);gl.uniform2f(U.T.uRes,api.W,api.H);gl.uniform4f(U.T.uRect,x,y,w,h);uv?gl.uniform4f(U.T.uUV,uv[0],uv[1],uv[2],uv[3]):gl.uniform4f(U.T.uUV,0,0,1,1);
  gl.uniform1f(U.T.uA,a);gl.uniform1f(U.T.uDpr,api.dpr);clipU(U.T.uClip,clip);blend(mode||'over');gl.drawArrays(gl.TRIANGLE_STRIP,0,4)};
 return api}
const hex=h=>{const n=parseInt(h.slice(1),16);return[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255]};
return{create,oklch,hex}})();
