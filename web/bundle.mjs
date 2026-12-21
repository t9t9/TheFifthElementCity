import {build} from 'esbuild'
import fs from 'node:fs'
const worker=await build({stdin:{contents:`
import {makePage} from './page.mjs'
self.onmessage=({data:{key,req}})=>{
 const {pieces,fixtures}=makePage(req)
 self.postMessage({key,pieces,fixtures},[pieces.buffer,fixtures.buffer])
}`,resolveDir:process.cwd()},bundle:true,write:false,minify:true})
const production=process.argv[2]==='release'
const file='game'
const input=fs.readFileSync(file+'.js','utf8')
const tracking=`
let count=0, stats=[],start,tests=location.search.includes("bench")
if(tests){
 let panel=document.createElement("div")
 panel.id="metrics"
 panel.style="position:fixed;top:70px;right:14px;background:black;color:white;padding:6px;font:14px monospace"
 document.body.append(panel)
}
function trace(now){
 if(!tests)return
 if(count++===0) start=now
 const t=(now-start)/1000
 const step=Math.min(1,t/9)
 pos.set(0,300+Math.sin(step*Math.PI)*12,23-step*260)
 if(t>4.5&&night){night=false;lighting()}
 if(t>1&&t<=9)stats.push([now,renderer.info.render.triangles,renderer.info.render.calls])
 if(t>9&&stats.length>2) {
 let times=stats.slice(1).map((s,i)=>s[0]-stats[i][0]).sort((a,b)=>a-b)
 let text=[renderer.domElement.width+'x'+renderer.domElement.height, (times.length*1000/(stats.at(-1)[0]-stats[0][0])).toFixed(1)+' FPS',times[Math.floor(times.length*.95)].toFixed(1)+' ms P95',... [1,2].map(j=>Math.round(stats.reduce((a,b)=>a+b[j],0)/stats.length)), 'tris / calls'].join(' | ')
 document.querySelector('#metrics').textContent=text
 tests=false
 }
}
`
const src=production?input:input.replace('async function init()',tracking+'\nasync function init()').replace('now=>{', 'now=>{trace(now);')
await build({define:{PAGE_WORKER:JSON.stringify(worker.outputFiles[0].text)},stdin:{contents:src,resolveDir:process.cwd()},bundle:true,minify:production,outfile:production?'../play/flight.js':file+'.test.js'})
