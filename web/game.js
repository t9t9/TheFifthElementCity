import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {graphics} from './graphics.js'
import {createCity} from './city.js'
const $=s=>document.querySelector(s)
const V=T.Vector3, PI=Math.PI, {sin,cos,abs,round,min,max,floor}=Math, clamp=T.MathUtils.clamp, damp=T.MathUtils.damp
const scene=new T.Scene(), cam=new T.PerspectiveCamera(58,1,.13,3100), cab=new T.Group(), pos=cab.position, dialog=$('dialog')
let engine,renderer,night=true,seed=5344,rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
const sun=new T.DirectionalLight(0xffdebd,2.5),sky=new T.HemisphereLight(0xd6e8ff,0x928779,1.8)
sun.position.set(.16,.86,-.46)
const rim=new T.DirectionalLight(0xffc885,.9)
rim.position.set(.42,.74,.28);scene.add(rim)
scene.add(sun,sky,cab)
scene.fog=new T.FogExp2(0x8392a5,.00155)
scene.background=scene.fog.color
const title=$('#titleScreen'),launch=$('#launch')
$('#launch span').textContent='Start flight'
$('#manual span').textContent='Controls'
$('#hangar').textContent='Main menu'
$('#graphics').ariaLabel='Graphics settings'
function lighting(){
 rim.intensity=night?.54:.61
 scene.fog.color.set(night?0x364965:0x8597b7)
 sun.position.set(...(night?[-.55,.42,-.75]:[.16,.86,-.46]))
 sun.color.set(night?0xa6cfff:0xffdeba)
 sun.intensity=night?.53:1.75;sky.intensity=night?.37:.91
 scene.environmentIntensity=night?.23:.34
 title.classList.toggle('day',!night)
 $('#light').ariaLabel=night?'Switch to day':'Switch to night'
 $('#light').title=$('#light').ariaLabel
 $('#light').textContent=night?'☾':'☀'
}
const blocks=[],bridges=[],box=new T.BoxGeometry()
const cars=[],jets=[],lights=[]
function lamp(parent,x,y,z,color,w=.18){
 const m=new T.Mesh(box,new T.MeshBasicMaterial({color}))
 m.material.color.multiplyScalar(2.4)
 m.scale.set(w,.13,.08);m.position.set(x,y,z);parent.add(m);return m
}
async function fleet(){
 let res=await fetch('fleet.bin');if(!res.ok)throw Error('fleet')
 let bytes=await res.arrayBuffer(), view=new DataView(bytes), models=[],loader=new GLTFLoader()
 for(let i=0;i<bytes.byteLength;){
 const len=view.getUint32(i,true);i+=4
 let gltf=await loader.parseAsync(bytes.slice(i,i+len),'')
 models.push(gltf.scene);i+=len
 }
 cab.add(models[0])
 for(let s of [-1,1]){
 const jet=new T.Mesh(new T.ConeGeometry(.18,1,16),new T.MeshBasicMaterial({color:0xffaa44,transparent:true,opacity:.88,blending:T.AdditiveBlending}))
 jet.rotation.x=PI/2;jet.position.set(.454*s,-.771,3);cab.add(jet);jets.push(jet)
 }
 for(let i=0;i<130;i++){
 let police=i%19===0,boat=i%31===1,cross=i%4===3
 let model=models[boat?6:police?1:2+i%4].clone()
 const direction=i%2?-1:1
 let lane=(i<37?0:round(rand()*7-3.5)*96)+direction*(5+rand()*5)
 let y=i===0?301:i===1?296:i<25?270+rand()*60:90+rand()*530
 let t=i===0?-98:i===1?-44:rand()*1000-500
 model.rotation.y=(cross?PI/2:0)+(direction>0?PI:0)
 if(police)for(let s of [-1,1])lights.push(lamp(model,s*.51,1,0,s>0?0xff2136:0x2b9dff,.55))
 if(!boat)for(let s of [-1,1])lamp(model,s*.71,.04,direction>0?-2.35:2.3,direction>0?0xfff3cd:0xff3023,.22)
 scene.add(model);cars.push({model,lane,y,t,cross,police,boat,v:direction*(boat?3:police?29:12+rand()*11)})
 }
}
const keys=new Set(),vel=new V(),rot=new T.Euler(0,0,0,'YXZ'),delta=new V(),up=new V(0,1,0)
let yaw=0,pitch=0,bank=0,az=0,el=.16,zoom=9,time=0,drag,muted=true,ctx,motor,gain,lastFx=-5
const music=new Audio('between-the-towers.ogg')
music.loop=true;music.volume=.29
function sound(){
 if(!ctx){
 ctx=new AudioContext();motor=ctx.createOscillator();motor.type='triangle';gain=ctx.createGain();gain.gain.value=0
 motor.connect(gain).connect(ctx.destination);motor.start()
 }
 muted=false;ctx.resume();music.play().catch(()=>{});$('#audio').textContent='♫'
}
function silence(){muted=true;ctx?.suspend();music.pause();$('#audio').textContent='♫ ×'}
function reset(){
 pos.set(0,300,23);yaw=pitch=bank=az=0;el=.16;zoom=9;vel.set(0,0,0)
 $('#alt').textContent=300;$('#speed').textContent=0
}
function closeSettings(){
 if(!$('#settings').hidden)$('#graphics').click()
}
launch.onclick=()=>{
 if(title.hidden||dialog.open)return
 closeSettings()
 title.hidden=true
 document.body.classList.remove('standby')
 keys.clear();reset()
 cam.fov=56;cam.updateProjectionMatrix()
 if(!ctx||!muted)sound()
}
$('#hangar').onclick=()=>{
 dialog.close();closeSettings()
 ctx?.suspend();music.pause()
 keys.clear();drag=null;reset()
 title.hidden=false
 document.body.classList.add('standby')
 launch.focus({preventScroll:true})
}
function pause(){
 keys.clear();drag=null
 closeSettings()
 if(dialog.open){dialog.close();if(title.hidden&&!muted)sound()}
 else{
  $('#resume').textContent=title.hidden?'Resume':'Back'
  $('#hangar').hidden=!title.hidden
  dialog.showModal();ctx?.suspend();music.pause()
 }
}
$('#hint').textContent='WASD Fly    E/Q Altitude    Shift Boost    Right-drag Orbit'
$('#keys').textContent='W / S   Forward · Reverse      A / D   Turn\nE / Q   Up · Down    Shift   Boost\nSpace   Brake    T   Day / Night\nRight drag   Orbit    Wheel   Zoom\nC   Center view    R   Reset    M   Sound\nEsc / F1   Flight menu     Esc twice   Exit to home\n\nOn touch screens use + and − for altitude and drag to orbit.'
$('#leave').textContent='Exit'
$('#manual').onclick=$('#help').onclick=$('#resume').onclick=pause
$('#light').onclick=()=>{night=!night;lighting()}
$('#reset').onclick=reset
$('#audio').onclick=()=>muted?sound():silence()
addEventListener('keydown',e=>{
 const k=e.key.toLowerCase()
 if(!$('#load').hidden)return
 if(k==='escape'&&!$('#settings').hidden){e.preventDefault();closeSettings();$('#graphics').focus();return}
 const nativeSpace=!title.hidden||dialog.open||e.target.closest?.('#settings,#graphics')
 if(e.target.closest?.('button,a,input')&&(k==='enter'||(k===' '&&nativeSpace))){
  if(e.repeat)e.preventDefault()
  return
 }
 if(['f1','escape',' ','alt'].includes(k))e.preventDefault()
 if(e.repeat)return
 if(k==='escape'&&dialog.open&&title.hidden){location.href='../';return}
 if(k==='escape'||k==='f1'){pause();return}
 if(dialog.open)return
 if(!title.hidden){
  if(k==='enter'&&$('#settings').hidden)launch.click()
  if(k==='t')$('#light').click()
  return
 }
 if(k==='m'){$('#audio').click();return}
 keys.add(k)
 if(k==='r')reset()
 if(k==='t')$('#light').click()
 if(k==='c'){az=0;el=.16;zoom=9}
})
addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()))
addEventListener('blur',()=>{keys.clear();drag=null})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&title.hidden&&!dialog.open)pause()})
document.oncontextmenu=e=>e.preventDefault()
for(let b of document.querySelectorAll('[data-k]')){
 b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add(b.dataset.k);b.classList.add('on')}
 b.onlostpointercapture=()=>{keys.delete(b.dataset.k);b.classList.remove('on')}
}
function inside(p,pad){
 if(abs(p.x)<21+pad&&bridges.some(b=>abs(p.z-b.z)<2.5+pad&&abs(p.y-b.y)<2.6+pad))return true
 let a=floor(p.x/96)+20,b=floor(p.z/96)+20
 if(a<0||b<0||a>=40||b>=40)return true
 let tower=blocks[a*40+b]
 const dx=abs(tower.x-p.x),dz=abs(tower.z-p.z)
 if(dx>tower.w/2+pad+.6||dz>tower.d/2+pad+.6)return false
 if(p.y<tower.h+3+pad)return true
 if(p.y<tower.top+tower.mast+pad&&dx<pad+1&&dz<pad+1)return true
 return tower.roof.some(r=>p.y<r.y+r.h*.5+pad&&dx<r.w*.5+pad&&dz<r.d*.5+pad)
}
function fly(dt){
 const key=k=>+keys.has(k),turn=key('a')-key('d'),lift=key('e')-key('q'),brake=key(' '),boost=key('shift')&&!key('s')&&!brake
 let drive=boost?72:key('w')*32-key('s')*16
 if(!key('alt'))yaw+=turn*dt*1.34
 pitch=damp(pitch,brake?0:lift*(drive<0?-1:1)*.94,4,dt)
 bank=damp(bank,turn*.39,5,dt)
 cab.rotation.set(pitch,yaw,bank,'YXZ')
 delta.set(key('alt')?-turn*14:0,0,-drive).applyEuler(rot.set(pitch,yaw,0))
 if(!boost)delta.y=lift*21
 if(brake)delta.setScalar(0)
 vel.lerp(delta,1-Math.exp(-dt*(brake?9:2.7)))
 for(const k of ['y','x','z']){
 let prev=pos[k];pos[k]+=vel[k]*dt
 if(pos.y<5||pos.y>1440||inside(pos,3.1)){pos[k]=prev;vel[k]=0}
 }
 jets.forEach(j=>{j.visible=!!boost;j.scale.y=1.12+rand()*.62;j.position.z=2.49+j.scale.y/2})
 if(ctx&&!muted){
 motor.frequency.setTargetAtTime(48+vel.length()*1.7,ctx.currentTime,.04)
 gain.gain.setTargetAtTime(boost?.16:.045+vel.length()*.001,ctx.currentTime,.08)
 }
 const s=round(vel.length()*3.6)
 $('#speed').textContent=s;$('#alt').textContent=round(pos.y)
 follow(dt,boost)
}
function frame(dt){
 time+=dt
 fly(dt)
 for(let [i,c] of cars.entries()){
 const center=c.cross?pos.x:pos.z
 c.t+=dt*c.v
 if(abs(c.t-center)>525)c.t=center-Math.sign(c.t-center)*520
 const m=c.model
 m.position.set(c.cross?c.t:c.lane,c.y+sin(time+i)*.22,c.cross?c.lane:c.t)
 const distance=pos.distanceTo(m.position)
 m.visible=distance<440
 if(title.hidden&&distance<27&&!c.near&&!muted&&time-lastFx>2){
 let src=c.police?['patrol-wail','patrol-hi-lo','patrol-yelp'][floor(rand()*3)]:rand()<.26?'horn-'+floor(rand()*3):'traffic-'+i%2
 let audio=new Audio(src+'.ogg');audio.volume=.27;audio.play().catch(()=>{});lastFx=time
 }
 c.near=distance<27
 }
 lights.forEach((m,i)=>m.visible=(floor(time*7)+i)%2===0)
 scene.fog.density=.0033-.0024*T.MathUtils.smoothstep(cam.position.y,80,880)
 engine.draw(dt,night,cab)
}
function follow(dt,boost){
 const angle=clamp(el-pitch,-1.5,1.5)
 delta.set(sin(yaw+az)*cos(angle),sin(angle),cos(yaw+az)*cos(angle))
 cam.position.copy(pos)
 for(let i=1;i<=zoom;i+=.5){
 cam.position.copy(pos).addScaledVector(delta,i)
 if(inside(cam.position,.7)){cam.position.addScaledVector(delta,-.6);break}
 }
 cam.lookAt(pos.x,pos.y+.64,pos.z)
 cam.fov=damp(cam.fov,boost?69:56,4,dt);cam.updateProjectionMatrix()
}
async function init(){
 engine=await graphics(scene,cam)
 renderer=engine.renderer
 const canvas=renderer.domElement
 canvas.onpointerdown=e=>{if(!title.hidden)return;if(e.button===2||e.pointerType==='touch'){drag=e;canvas.setPointerCapture(e.pointerId)}}
 canvas.onpointermove=e=>{if(drag&&drag.pointerId===e.pointerId){az-=(e.clientX-drag.clientX)*.007;el=clamp(el+(e.clientY-drag.clientY)*.006,-1.4,1.4);drag=e}}
 canvas.onlostpointercapture=()=>drag=null
 canvas.onwheel=e=>{if(title.hidden)zoom=clamp(zoom*Math.exp(e.deltaY*.001),4.5,105)}
 lighting();reset();silence()
 $('#progress').textContent='Loading the fleet…'
 const [city]=await Promise.all([createCity(scene,cam,blocks,bridges,rand,engine.backend,engine.quality.current),fleet()])
 engine.attach(city,cab,blocks)
 for(const actor of [cab,sun,sky,rim,...cars.map(c=>c.model)])actor.traverse(node=>node.layers.enable(1))
 frame(.01)
 $('#load').hidden=true
 launch.disabled=false
 launch.focus({preventScroll:true,focusVisible:false})
 renderer.setAnimationLoop(now=>{engine.tick(now,dialog.open||!title.hidden,frame)})
}
init().catch(e=>{console.error(e);$('#progress').textContent='Load failed. Check WebGL 2 and your connection.'})
