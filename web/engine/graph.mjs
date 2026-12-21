// Single-writer DAG. A null descriptor denotes the final presentation pass.
// Equal descriptors can alias only AFTER the last reader has completed.
export class RenderGraph {
  constructor(create){
    this.create=create;
    this.nodes=new Map();
    this.pool=[];
  }
  pass(name,inputs,descriptor,run){
    if(this.nodes.has(name))throw Error('Duplicate pass '+name);
    this.nodes.set(name,{name,inputs,descriptor,run});
    return this;
  }
  compile(output,{reuse=false}={}){
    const ordered=[],pending=new Set(),done=new Set();
    const visit=name=>{
      if(done.has(name))return;
      if(pending.has(name))throw Error('Cycle at '+name);
      const node=this.nodes.get(name);
      if(!node)throw Error('Missing pass '+name);
      if(name!==output&&!node.descriptor)throw Error('Screen cannot be sampled');
      pending.add(name);node.inputs.forEach(visit);pending.delete(name);
      ordered.push(node);done.add(name);
    };
    visit(output);
    // Preserve compatible targets across quality changes. A new frame
    // never samples previous pool contents before its own first writer.
    const spare=reuse?this.pool.splice(0):[];
    if(!reuse)this.dispose();
    const last=new Map(),targets=new Map();
    ordered.forEach(({inputs},i)=>inputs.forEach(key=>last.set(key,i)));
    this.steps=ordered.map(({name,inputs,descriptor,run},i)=>{
      let out=null;
      if(descriptor){
        const key=JSON.stringify(descriptor);
        let slot=this.pool.find(s=>s.key===key&&s.until<i);
        if(!slot){
          const hit=spare.findIndex(s=>s.key===key);
          slot=hit<0?{key,descriptor,resource:this.create(descriptor)}:spare.splice(hit,1)[0];
          this.pool.push(slot);
        }
        slot.until=last.get(name)??i;out=slot.resource;
      }
      targets.set(name,out);
      return {name,run,out,args:inputs.map(k=>targets.get(k))};
    });
    for(const slot of spare)slot.resource.dispose();
    return this;
  }
  render(frame){for(const step of this.steps)step.run(step.out,step.args,frame)}
  dispose(){
    for(const slot of this.pool)slot.resource.dispose();
    this.pool.length=0;this.steps=[];
  }
}
