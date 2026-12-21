// Optional KTX2Loader-compatible adapter. The caller bundles the loader and
// supplies a same-origin transcoder directory. Ordinary sources stay usable
// on CSP-restricted pages, file:// and unsupported transcoders.
export function textureLoader(renderer,{makeKTX2,transcoderPath}={}){
  let codec;
  return {
    async load({ktx2,fallback},signal){
      signal.throwIfAborted();
      if(ktx2&&makeKTX2&&transcoderPath){
        try{
          codec??=makeKTX2().setTranscoderPath(transcoderPath).detectSupport(renderer);
          let texture;
          if(codec.parse){
            const res=await fetch(ktx2,{signal,priority:'low'});
            if(!res.ok)throw Error('Texture status '+res.status);
            const data=await res.arrayBuffer();
            signal.throwIfAborted();
            texture=await new Promise((resolve,reject)=>codec.parse(data,resolve,reject));
          }else texture=await codec.loadAsync(ktx2);
          if(signal.aborted){texture.dispose();signal.throwIfAborted()}
          return texture;
        }catch(error){if(signal.aborted)throw error}
      }
      return fallback(signal);
    },
    dispose(){codec?.dispose()}
  };
}

// Keep texture identity for all material and shader references. Publish only
// the most recent decode. Dropping the prior GPU image also drops its mip chain.
export function streamedMap(map,url){
  let revision=0,limit=0,currentSize=0;
  return {
    get bytes(){return currentSize},
    async resize(max){
      if(limit===max)return;
      limit=max;
      const id=++revision,img=new Image();
      img.crossOrigin='anonymous';img.src=url;
      try{
        await img.decode();
        if(id!==revision)return;
        const ratio=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
        let source=img;
        if(ratio<1){
          source=document.createElement('canvas');
          source.width=Math.max(1,Math.round(img.naturalWidth*ratio));
          source.height=Math.max(1,Math.round(img.naturalHeight*ratio));
          const ctx=source.getContext('2d');
          ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,source.width,source.height);
        }
        if(map.image)map.dispose();
        map.image=source;map.generateMipmaps=true;map.needsUpdate=true;
        currentSize=Math.ceil(source.width*source.height*4*4/3);
      }catch(error){if(id===revision){limit=0;throw error}}
    },
    dispose(){revision++;limit=currentSize=0;map.dispose();map.image=null}
  };
}
