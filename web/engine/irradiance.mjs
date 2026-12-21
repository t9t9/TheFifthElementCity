// CPU companion to the irradiance kernel in volume.mjs. Touch only a lamp's bounding voxels.
export function cpuIrradiance(src,w,h,d){
 const out=new Uint8ClampedArray(w*h*d*4)
 for(let i=0;i<src.length;i+=8){
   const [x,y,z,r]=src.subarray(i,i+4)
   for(let k=Math.max(0,Math.ceil(z-r));k<=Math.min(d-1,z+r);k++)
   for(let j=Math.max(0,Math.ceil(y-r));j<=Math.min(h-1,y+r);j++)
   for(let a=Math.max(0,Math.ceil(x-r));a<=Math.min(w-1,x+r);a++){
     const f=Math.max(0,1-((a-x)**2+(j-y)**2+(k-z)**2)/(r*r))
     const b=4*(a+w*(j+h*k))
     for(let c=0;c<3;c++)out[b+c]+=Math.floor(src[i+4+c]*f*f*f)
   }
 }
 return new Uint8Array(out.buffer)
}
