// Sparse lists of local emitters for 8x4x8 bricks. A single dispatch bakes
// RGB irradiance. The sole readback is at world build, never per frame.
export function clusters(lights,nx,ny,nz){
  const w=Math.ceil(nx/8),h=Math.ceil(ny/4),d=Math.ceil(nz/8);
  const lists=Array.from({length:w*h*d},()=>[]);
  for(let i=0;i<lights.length;i+=8){
    const x=lights[i],y=lights[i+1],z=lights[i+2],r=lights[i+3];
    for(let k=Math.max(0,Math.floor((z-r)/8));k<d&&k*8<=z+r;k++)
      for(let j=Math.max(0,Math.floor((y-r)/4));j<h&&j*4<=y+r;j++)
        for(let a=Math.max(0,Math.floor((x-r)/8));a<w&&a*8<=x+r;a++)
          lists[a+w*(j+h*k)].push(i/8);
  }
  const table=new Uint32Array(lists.length+1+lists.reduce((n,l)=>n+l.length,0));
  let at=lists.length+1;
  lists.forEach((list,i)=>{table[i]=at;table.set(list,at);at+=list.length});
  table[lists.length]=at;
  return table;
}

export async function bakeVolume(device,lights,nx,ny,nz,kernel="irradiance"){
  const table=clusters(lights,nx,ny,nz),bytes=nx*ny*nz*4;
  if([lights.byteLength,table.byteLength,bytes].some(n=>n>device.limits.maxStorageBufferBindingSize))
    throw Error('Light grid exceeds adapter storage limit');
  const code=`
    struct Light { center:vec4f, rgb:vec4f }
    @group(0) @binding(0) var<storage, read> lights:array<Light>;
    @group(0) @binding(1) var<storage, read> bins:array<u32>;
    @group(0) @binding(2) var<storage, read_write> image:array<u32>;
    override W:u32;
    override H:u32;
    override D:u32;
    @compute @workgroup_size(8,4,4)
    fn main(@builtin(global_invocation_id) p:vec3u){
      if(p.x>=W||p.y>=H||p.z>=D){return;}
      let b=p/vec3u(8,4,8);
      let cell=b.x+(W+7u)/8u*(b.y+(H+3u)/4u*b.z);
      var rgb=vec3f(0);
      for(var i=bins[cell];i<bins[cell+1u];i++){
        let l=lights[bins[i]];
        let v=vec3f(p)-l.center.xyz;
        ${kernel==="haze"?`
        let r2=dot(v*v,vec3f(1.,1.62,1.));
        rgb+=floor(l.rgb.xyz*max(0.,1.-r2/(l.center.w*l.center.w))/(2.+r2*.47));`:`
        let f=max(0.,1.-dot(v,v)/(l.center.w*l.center.w));
        rgb+=floor(l.rgb.xyz*(f*f*f));`}
      }
      image[p.x+W*(p.y+H*p.z)]=pack4x8unorm(vec4f(rgb/255.,0.));
    }`;
  const buffers=[],U=GPUBufferUsage;
  const buffer=(size,usage,data)=>{
    const b=device.createBuffer({size,usage,mappedAtCreation:!!data});
    buffers.push(b);
    if(data){
      new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength));
      b.unmap();
    }
    return b;
  };
  device.pushErrorScope('validation');
  try{
    const pipeline=await device.createComputePipelineAsync({layout:'auto',
      compute:{module:device.createShaderModule({code}),entryPoint:'main',constants:{W:nx,H:ny,D:nz}}});
    const out=buffer(bytes,U.STORAGE|U.COPY_SRC),stage=buffer(bytes,U.MAP_READ|U.COPY_DST);
    const storage=[buffer(lights.byteLength,U.STORAGE,lights),buffer(table.byteLength,U.STORAGE,table),out];
    const bindings=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:storage.map((buffer,binding)=>({binding,resource:{buffer}}))});
    const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
    pass.setPipeline(pipeline);pass.setBindGroup(0,bindings);
    pass.dispatchWorkgroups(Math.ceil(nx/8),Math.ceil(ny/4),Math.ceil(nz/4));
    pass.end();encoder.copyBufferToBuffer(out,0,stage,0,bytes);
    device.queue.submit([encoder.finish()]);
    await stage.mapAsync(GPUMapMode.READ);
    const data=new Uint8Array(stage.getMappedRange()).slice();
    stage.unmap();
    return data;
  }finally{
    buffers.forEach(b=>b.destroy());
    const error=await device.popErrorScope();
    if(error)throw Error(error.message);
  }
}
