// Run before a framework takes ownership of GL state. The tiny synchronous
// readback measures completed work (driver + GPU), never the JS submit time alone.
function microbench(gl){
  const program=gl.createProgram(),rt=gl.createFramebuffer(),color=gl.createTexture();
  const shaders=[],pixel=new Uint8Array(4),results=[];
  const old=gl.getParameter(gl.VIEWPORT);
  function attach(type,source){
    const shader=gl.createShader(type);shaders.push(shader);
    gl.shaderSource(shader,'#version 300 es\n'+source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
  }
  try{
    attach(gl.VERTEX_SHADER,'void main(){gl_Position=vec4(gl_VertexID==1?3.:-1., gl_VertexID==2?3.:-1.,0.,1.);}');
    attach(gl.FRAGMENT_SHADER,`precision highp float;
      uniform float seed;
      out vec4 result;
      void main(){
        vec3 v=vec3(gl_FragCoord.xy*.002,seed);
        for(int i=0;i<36;i++)v=fract(sin(v.yzx+v.zxy*1.39)*9.13);
        result=vec4(v,1.);
      }`);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const seed=gl.getUniformLocation(program,'seed');
    gl.bindTexture(gl.TEXTURE_2D,color);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,384,384);
    gl.bindFramebuffer(gl.FRAMEBUFFER,rt);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Microbench FBO');
    gl.viewport(0,0,384,384);
    const start=performance.now();
    for(let i=0;i<9;i++){
      const at=performance.now();
      gl.uniform1f(seed,i*.13);gl.drawArrays(gl.TRIANGLES,0,3);
      gl.readPixels(192,192,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      if(i>=2)results.push(performance.now()-at);
      if(results.length>=3&&performance.now()-start>140)break;
    }
  }finally{
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindTexture(gl.TEXTURE_2D,null);
    gl.viewport(...old);gl.useProgram(null);
    gl.deleteProgram(program);shaders.forEach(s=>gl.deleteShader(s));
    gl.deleteFramebuffer(rt);gl.deleteTexture(color);
  }
  const meanMs=results.reduce((a,b)=>a+b,0)/results.length;
  const sdMs=Math.sqrt(results.reduce((a,b)=>a+(b-meanMs)**2,0)/results.length);
  return {meanMs,sdMs,runs:results.length};
}
export class FrameTimer {
  constructor(gl){
    this.gl=gl;this.ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.queue=[];this.ms=null;this.tick=0;
  }
  begin(){
    const {gl,ext,queue}=this;
    if(!ext||gl.isContextLost())return;
    if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
      this.dispose();return;
    }
    while(queue.length&&gl.getQueryParameter(queue[0],gl.QUERY_RESULT_AVAILABLE)){
      const q=queue.shift(),ms=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;
      gl.deleteQuery(q);
      if(ms>0&&ms<1000)this.ms=this.ms==null?ms:this.ms*.85+ms*.15;
    }
    // Don't overlap an external profiler's active query on this context.
    if(++this.tick%5||queue.length>=4||gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY))return;
    this.active=gl.createQuery();
    if(this.active)gl.beginQuery(ext.TIME_ELAPSED_EXT,this.active);
  }
  end(){
    if(!this.active)return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.queue.push(this.active);this.active=null;
  }
  dispose(){
    this.end();this.queue.forEach(q=>this.gl.deleteQuery(q));this.queue=[];this.ms=null;
  }
}

async function preferredDevice(){
  if(!globalThis.isSecureContext||!navigator.gpu)return null;
  const adapter=await navigator.gpu.requestAdapter();
  if(!adapter||adapter.info?.isFallbackAdapter)return null;
  return {device:await adapter.requestDevice(),adapter:adapter.info?.description||adapter.info?.vendor||'WebGPU'};
}

// The preferred path can be chosen per pass. A compatible scene may supply
// a WebGPU renderer, while existing GLSL scenes can keep their GL presentation.
export async function openBackend(canvas,os,{preferGPU=true}={}){
  const gl=canvas.getContext('webgl2',{powerPreference:'high-performance',alpha:false,antialias:false});
  if(!gl)throw Error('WebGL 2를 사용할 수 없습니다. 브라우저의 하드웨어 가속을 확인하세요.');
  const gpu=preferGPU?preferredDevice().catch(()=>null):Promise.resolve(null);
  const ext=gl.getExtension('WEBGL_debug_renderer_info');
  const info={platform:os,width:innerWidth,height:innerHeight,dpr:devicePixelRatio||1,
    renderer:gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER),
    memory:navigator.deviceMemory||null,precision:gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision?'highp':'mediump'};
  try{Object.assign(info,microbench(gl))}catch{Object.assign(info,{meanMs:NaN,sdMs:NaN,runs:0})}
  let timeout;
  const picked=await Promise.race([gpu,new Promise(resolve=>{timeout=setTimeout(()=>resolve(null),1200)})]);
  clearTimeout(timeout);
  if(!picked)gpu.then(late=>late?.device.destroy());
  info.adapter=picked?.adapter||null;
  const backend={
    gl,info,device:picked?.device||null,timer:new FrameTimer(gl),lost:false,
    async execute({webgpu,webgl2}){
      const device=this.device;
      if(device&&webgpu){
        try{
          const result=await webgpu(device);
          if(device===this.device)return result;
        }catch(error){this.gpuError=String(error)}
      }
      return webgl2(gl);
    },
    // Attach after WebGLRenderer so its own restore listener runs first.
    watch(restore,release){
      const lost=e=>{e.preventDefault();this.lost=true;release?.()};
      const resumed=()=>{
        this.timer=new FrameTimer(gl);
        restore();
        this.lost=false;
      };
      canvas.addEventListener('webglcontextlost',lost);
      canvas.addEventListener('webglcontextrestored',resumed);
      return ()=>{
        canvas.removeEventListener('webglcontextlost',lost);
        canvas.removeEventListener('webglcontextrestored',resumed);
        this.timer.dispose();this.device?.destroy();
      };
    }
  };
  if(backend.device)backend.device.lost.then(event=>{
    backend.device=null;backend.gpuError=event.message||event.reason;
    backend.onDeviceLost?.(event);
  });
  return backend;
}
