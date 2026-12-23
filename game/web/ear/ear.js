// Finds the beats and the first beat of each bar, off the main thread. Beat This! by CPJKU, MIT licence.
const TAU=Math.PI*2,unzip=async f=>{const r=await fetch(f);if(!r.ok)throw Error('beat tracker '+r.status);return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())}
function logMel(x){ // same recipe the model was trained on: 22050 Hz, 1024 window, 441 hop, 128 slaney mels from 30 to 11000 Hz
  const N=1024,H=441,M=128,F=Math.floor(x.length/H)+1,out=new Float32Array(F*M),win=Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(TAU*i/N)),K=N/2+1
  const st=Math.log(6.4)/27,h2m=f=>f<1000?f*3/200:15+Math.log(f/1000)/st,m2h=m=>m<15?m*200/3:1000*Math.exp((m-15)*st),a=h2m(30),b=h2m(11000),pt=Array.from({length:M+2},(_,i)=>m2h(a+(b-a)*i/(M+1))),fb=[]
  for(let m=0;m<M;m++){const w=[];for(let k=0;k<K;k++){const f=k*11025/(K-1),v=Math.max(0,Math.min((f-pt[m])/(pt[m+1]-pt[m]),(pt[m+2]-f)/(pt[m+2]-pt[m+1])));if(v>0)w.push([k,v])}fb.push(w)}
  const rev=new Uint16Array(N);for(let i=0;i<N;i++){let q=0;for(let j=0;j<10;j++)q|=(i>>j&1)<<(9-j);rev[i]=q}
  const c=Float64Array.from({length:N/2},(_,i)=>Math.cos(TAU*i/N)),s=Float64Array.from({length:N/2},(_,i)=>-Math.sin(TAU*i/N)),re=new Float64Array(N),im=new Float64Array(N),mag=new Float64Array(K),L=x.length
  for(let f=0;f<F;f++){
    for(let i=0;i<N;i++){let p=f*H-N/2+i;if(p<0)p=-p;if(p>=L)p=2*L-2-p;re[rev[i]]=(x[p]||0)*win[i]}im.fill(0)
    for(let z=2;z<=N;z*=2){const h=z/2,d=N/z;for(let i=0;i<N;i+=z)for(let j=0;j<h;j++){const wr=c[j*d],wi=s[j*d],u=i+j,v=u+h,tr=re[v]*wr-im[v]*wi,ti=re[v]*wi+im[v]*wr;re[v]=re[u]-tr;im[v]=im[u]-ti;re[u]+=tr;im[u]+=ti}}
    for(let k=0;k<K;k++)mag[k]=Math.hypot(re[k],im[k])/32
    for(let m=0;m<M;m++){let v=0;for(const [k,w] of fb[m])v+=mag[k]*w;out[f*M+m]=Math.log1p(1000*v)}}
  return{F,out}
}
onmessage=async e=>{try{
  const d=e.data,[code,model]=await Promise.all([unzip('ort.bin'),unzip('model.bin')])
  importScripts('ort.js');ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths={mjs:new URL('ort.mjs',location).href,wasm:URL.createObjectURL(new Blob([code],{type:'application/wasm'}))}
  const ses=await ort.InferenceSession.create(model,{executionProviders:['wasm']}),{F,out}=logMel(d.x),C=1500,E=6,beat=new Float32Array(F).fill(-1000),down=new Float32Array(F).fill(-1000),starts=[]
  for(let q=-E;q<F-E;q+=C-2*E)starts.push(q);if(F>C-2*E)starts[starts.length-1]=F-(C-E)
  for(const q of starts.reverse()){const x=new Float32Array(C*128);for(let i=0;i<C;i++){const p=q+i;if(p>=0&&p<F)x.set(out.subarray(p*128,p*128+128),i*128)}
    const res=await ses.run({[ses.inputNames[0]]:new ort.Tensor('float32',x,[1,C,128])}),bt=res.beat.data,db=res.downbeat.data
    for(let i=E;i<C-E;i++){const p=q+i;if(p>=0&&p<F){beat[p]=bt[i];down[p]=db[i]}}}
  const peaks=a=>{const o=[];for(let i=0;i<F;i++){if(a[i]<=0)continue;let top=true;for(let j=Math.max(0,i-3);j<=Math.min(F-1,i+3);j++)if(a[j]>a[i]||(a[j]===a[i]&&j<i)){top=false;break}if(top){const l=a[i-1]??a[i],r=a[i+1]??a[i],k=l-2*a[i]+r;o.push((i+(k<0?Math.max(-.5,Math.min(.5,.5*(l-r)/k)):0))/50)}}return o}
  postMessage({beats:peaks(beat),downs:peaks(down)})
}catch(x){postMessage({error:String(x&&x.message||x)})}}
