import * as T from 'three'
import {ChunkManager,occluded} from './engine/stream.mjs'
import {makePage} from './page.mjs'

// The worker source is bundled with the game. CSP or worker errors use the same pure function.
export function createCache(notify){
    let worker,sequence=0
    const pending=new Map()
    function fallback(){
        worker?.terminate()
        worker=null
        for(const job of pending.values())job.finish()
        pending.clear()
    }
    try{
        const url=URL.createObjectURL(new Blob([PAGE_WORKER],{type:'text/javascript'}))
        try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
        worker.onerror=e=>{e.preventDefault();fallback()}
        worker.onmessage=({data})=>{
            pending.get(data.key)?.finish(data)
            pending.delete(data.key)
        }
    }catch{fallback()}
    const cache=new ChunkManager((req,signal)=>new Promise((resolve,reject)=>{
        const key=sequence++
        const abort=()=>{pending.delete(key);reject(signal.reason)}
        function finish(page){
            signal.removeEventListener('abort',abort)
            const {pieces,fixtures}=page??makePage(req)
            resolve({pieces,fixtures,bytes:pieces.byteLength+fixtures.byteLength,
                show(){if(!this.ready){this.ready=true;notify()}},dispose(){this.pieces=this.fixtures=null}})
        }
        if(signal.aborted)return abort()
        if(!worker)return finish()
        signal.addEventListener('abort',abort,{once:true})
        pending.set(key,{finish})
        worker.postMessage({key,req})
    }),{budget:6*1048576})
    cache.source=()=>worker?'Worker':'CPU'
    return cache
}

const box=(x,y,z,w,h,d)=>new T.Box3(new T.Vector3(x-w,y,z-d),new T.Vector3(x+w,h,z+d))
export function partition(blocks){
    const groups=new Map()
    for(const b of blocks){
        const {x,z,w,d,h,top,mast}=b
        const id=Math.floor(x/384)*10+Math.floor(z/384)
        if(!groups.has(id))groups.set(id,{bounds:new T.Box3(),blocks:[]})
        const group=groups.get(id)
        // Expand the target and shrink the blocker for cached scans between frames.
        b.bounds=box(x,-7,z,w/2+11,top+mast+9,d/2+11)
        b.solid=box(x,5,z,w/2-5,h-5,d/2-5)
        group.bounds.union(b.bounds);group.blocks.push(b)
    }
    const blockers=[]
    return {
        groups:[...groups.values()].map(g=>{g.bounds.expandByScalar(190);return g}),
        filter(items,eye){
            blockers.length=0
            let n=0
            for(const b of items){
                if(b.range>225**2&&blockers.some(s=>occluded(eye,b.bounds,s)))continue
                items[n++]=b
                if(blockers.length<5&&b.range<300**2&&b.h>eye.y-50)blockers.push(b.solid)
            }
            items.length=n
        }
    }
}
