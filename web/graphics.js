import {FramePacer,inspectGL,renderPlan} from './engine/frame-policy.mjs'
import * as T from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {AdaptiveQuality,dimensions,modes,platform} from './engine/quality.mjs'
import {openBackend} from './engine/backend.mjs'
import {pipeline} from './post.js'
import {coachwork} from './coachwork.js'

export async function graphics(scene,cam){
    const canvas=document.createElement('canvas')
    const backend=await openBackend(canvas,platform(navigator),{preferGPU:new URLSearchParams(location.search).get('gpu')!=='off'})
    const renderer=new T.WebGLRenderer({canvas,context:backend.gl,precision:backend.info.precision})
    renderer.info.autoReset=false
    renderer.toneMapping=T.ACESFilmicToneMapping
    renderer.toneMappingExposure=1.04
    document.body.prepend(canvas)
    let caps=inspectGL(backend.gl,backend.info),plan
    const hdr=caps.float
    const pacer=new FramePacer()
    let saved
    try{saved=localStorage.getItem('b90-quality')}catch{}
    const quality=new AdaptiveQuality(backend.info,modes.includes(saved)?saved:'AUTO')
    const $=s=>document.querySelector(s)
    const button=$('#graphics'),panel=$('#settings')
    button.onclick=()=>{panel.hidden=!panel.hidden;button.setAttribute('aria-expanded',String(!panel.hidden))}
    panel.querySelector('legend').textContent='Render quality'
    $('#motionLabel').textContent='Motion blur'
    $('#focusLabel').textContent='Depth of field'
    const motion=$('#motion'),dof=$('#dof')
    for(const mode of modes){
        const option=document.createElement('button')
        option.textContent=mode
        option.onclick=()=>{
            quality.set(mode)
            try{localStorage.setItem('b90-quality',mode)}catch{}
        }
        $('#tiers').append(option)
    }
    document.addEventListener('pointerdown',e=>{
        if(!panel.contains(e.target)&&e.target!==button&&!panel.hidden)button.click()
    })
    let post,paint,city,environment,invalid=true,lastW,lastH,lastDpr
    function env(){
        const gen=new T.PMREMGenerator(renderer),room=new RoomEnvironment()
        environment=gen.fromScene(room,.04)
        scene.environment=environment.texture
        gen.dispose();room.dispose()
    }
    env()
    let frames=0,elapsed=0,lastStamp=0
    function resize(){
        const p=quality.current
        const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight),dpr=devicePixelRatio||1
        if(!invalid&&w===lastW&&h===lastH&&lastDpr===dpr)return
        lastW=w;lastH=h;lastDpr=dpr
        const {width,height}=dimensions(p,w,h,dpr,caps.maxSize)
        plan=renderPlan(p,caps,width,height)
        if(width!==canvas.width||height!==canvas.height)renderer.setSize(width,height,false)
        cam.aspect=w/h;cam.updateProjectionMatrix()
        post.configure(width,height,plan)
        button.textContent=quality.mode==='AUTO'?'AUTO · '+p.tier:p.tier
        for(const b of $('#tiers').children)b.setAttribute('aria-pressed',String(b.textContent===quality.mode))
        invalid=false
    }
    quality.onChange=()=>{invalid=true;pacer.reset()}
    function resetClock(){
        frames=elapsed=lastStamp=0
        pacer.reset()
        quality.reset()
    }
    document.addEventListener('visibilitychange',resetClock)
    function attach(update,cab,blocks){
        city=update
        paint=coachwork(cab,blocks,city,hdr)
        post=pipeline(renderer,scene,cam,city,hdr)
        backend.watch(()=>{
            renderer.info.autoReset=false
            caps=inspectGL(backend.gl,backend.info)
            env();invalid=true;resetClock()
            $('#load').hidden=true
        },()=>{
            $('#progress').textContent='Restoring graphics…'
            $('#load').hidden=false
            paint.release();city.release();post.release();environment.dispose()
        })
        resize()
    }
    function draw(dt,night,cab){
        const p=plan
        renderer.info.reset();backend.timer.begin()
        try{
            city(dt,night,cab,renderer,p)
            paint.update(renderer,p,night,dt)
            post.render(cam.position.distanceTo(cab.position),motion.checked,dof.checked)
        }finally{backend.timer.end()}
    }
    function tick(now,paused,frame){
        if(backend.lost||document.hidden){if(lastStamp)resetClock();return}
        // Apply pending quality changes in the menu without rendering the hidden city.
        if(paused){if(lastStamp)resetClock();if(invalid)resize();return}
        const p=quality.current,interval=1000/p.target
        if(!pacer.accepts(now,p.os==='desktop'?0:p.target))return
        const ms=lastStamp?now-lastStamp:interval
        lastStamp=now
        resize()
        frame(Math.min(.06,Math.max(0,ms*.001)))
        elapsed+=ms;frames++
        if(elapsed>=600){
            const stats=city.stats(),gpu=backend.timer.ms
            $('#telemetry').textContent=[
                p.tier+' · '+p.os+' · '+canvas.width+'×'+canvas.height+' · '+(hdr?'HDR':'LDR'),
                (frames*1000/elapsed).toFixed(1)+' FPS · '+(elapsed/frames).toFixed(1)+' ms · GPU '+(gpu==null?'—':gpu.toFixed(2)+' ms'),
                'WebGL 2 · '+stats.bake+' GI · '+stats.source,
                stats.pages+' pages · data ~'+(stats.bytes/1048576).toFixed(1)+' MiB · LRU '+stats.evicted,
                'RT ~'+(post.bytes()/1048576).toFixed(1)+' MiB · '+(plan.samples?'MSAA 4×':'FXAA'),
                'Score '+quality.score+' · DRS '+Math.round(p.scale*100)+'% · '+p.stage+'/4'
            ].join('\n')
            frames=elapsed=0
        }
        quality.sample(ms,backend.timer.ms)
    }
    return {attach,draw,tick,renderer,backend,quality}
}
