// load(request, signal) resolves to {bytes, show(bool), dispose()}. The owner
// keeps coarse collision / skyline proxies independent of visual residency.
export class ChunkManager {
  constructor(load,{budget,concurrency=2,onError=console.warn}){
    this.load=load;this.budget=budget;this.concurrency=concurrency;this.onError=onError;
    this.items=new Map();this.active=new Map();this.wanted=new Map();this.retry=new Map();
    this.bytes=0;this.frame=0;this.evicted=0;this.queue=[];this.busy=0;
  }
  remove(id){
    const item=this.items.get(id);
    if(!item)return;
    this.bytes-=item.resource.bytes;item.resource.dispose();this.items.delete(id);this.evicted++;
  }
  trim(){
    if(this.bytes<=this.budget)return;
    // Evict inactive LRU first. With an overcommitted working set favour nearer cells.
    const order=Array.from(this.items.keys()).sort((a,b)=>
      this.items.get(a).last-this.items.get(b).last||
      (this.wanted.get(b)?.distance||0)-(this.wanted.get(a)?.distance||0));
    for(const id of order){
      if(this.bytes<=this.budget)break;
      this.remove(id);
    }
  }
  update(requests){
    this.frame++;
    this.wanted=new Map();
    let reserved=0;
    for(const req of requests.sort((a,b)=>a.distance-b.distance)){
      if(reserved+req.estimate>this.budget)continue;
      this.wanted.set(req.id,req);reserved+=req.estimate;
    }
    for(const [id,job] of this.active){
      if(this.wanted.get(id)?.lod!==job.lod)job.abort.abort();
    }
    for(const [id,item] of this.items){
      const visible=this.wanted.has(id);
      if(visible)item.last=this.frame;
      else if(this.frame-item.last>180){this.remove(id);continue}
      item.resource.show(visible);
    }
    this.trim();
    this.queue=Array.from(this.wanted.values()).filter(r=>this.items.get(r.id)?.lod!==r.lod&&
      !this.active.has(r.id)&&(this.retry.get(r.id)||0)<=this.frame);
    this.pump();
  }
  install(req,resource){
    this.remove(req.id);
    this.items.set(req.id,{resource,lod:req.lod,last:this.frame});
    this.bytes+=resource.bytes;
    resource.show(true);
    this.trim();
  }
  pump(){
    while(this.busy<this.concurrency&&this.queue.length){
      const req=this.queue.shift(),abort=new AbortController();
      this.active.set(req.id,{abort,lod:req.lod});this.busy++;
      Promise.resolve().then(()=>this.load(req,abort.signal)).then(resource=>{
        if(abort.signal.aborted||this.wanted.get(req.id)?.lod!==req.lod)resource.dispose();
        else this.install(req,resource);
      }).catch(err=>{
        if(!abort.signal.aborted){this.retry.set(req.id,this.frame+120);this.onError(err)}
      }).finally(()=>{
        this.active.delete(req.id);this.busy--;
        // The last visibility update may have changed LOD while this job
        // was still active. A parked camera may never submit another update.
        const next=this.wanted.get(req.id);
        if(abort.signal.aborted&&next&&this.items.get(req.id)?.lod!==next.lod){
          this.queue.push(next);
          this.queue.sort((a,b)=>a.distance-b.distance);
        }
        this.pump();
      });
    }
  }
  dispose(){
    this.queue=[];this.wanted.clear();
    for(const job of this.active.values())job.abort.abort();
    for(const id of this.items.keys())this.remove(id);
    this.retry.clear();
  }
}

// Conservative box test. A single closed, convex occluder must intercept
// every corner ray before it reaches the target. Never combine silhouettes.
export function occluded(eye,box,solid){
  const axes=['x','y','z'];
  if(axes.every(a=>eye[a]>=solid.min[a]&&eye[a]<=solid.max[a]))return false;
  if(!axes.some(a=>box.max[a]<solid.min[a]||box.min[a]>solid.max[a]))return false;
  for(let n=0;n<8;n++){
    let near=0,far=1;
    for(let i=0;i<3;i++){
      const a=axes[i],v=(n&(1<<i)?box.max:box.min)[a]-eye[a];
      if(Math.abs(v)<1e-6){
        if(eye[a]<=solid.min[a]||eye[a]>=solid.max[a])return false;
        continue;
      }
      const t0=(solid.min[a]-eye[a])/v,t1=(solid.max[a]-eye[a])/v;
      near=Math.max(near,Math.min(t0,t1));far=Math.min(far,Math.max(t0,t1));
      if(near>=far)return false;
    }
  }
  return true;
}
