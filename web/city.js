import {partition,createCache} from './sectors.js'
import {lightField,cascades} from './lightfield.js'
import {streamedMap} from './engine/textures.mjs'
import * as T from 'three'
import * as shader from './shaders.js'

const {abs,min,max,round,floor,exp}=Math
const axes=[[1,0],[0,-1],[-1,0],[0,1]]
const palette=[0x906e5d,0x738296,0xad947c,0x706778,0x914d39,0x647579]
const V=T.Vector3
// Two meshes per fixture. No unpacking of the native floating point buffers at run time.
async function loadKits(){
    const r=await fetch('city/fixtures.bin')
    if(!r.ok)throw Error('Cannot load wall parts')
    const data=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    let offset=0
    function take(C,n){
        const a=new C(data,offset,n)
        offset+=a.byteLength
        return a
    }
    return Array.from({length:54},()=>{
        const [nv,ni]=take(Uint32Array,2)
        const g=new T.BufferGeometry()
        g.setAttribute('position',new T.BufferAttribute(take(Int16Array,nv*3),3))
        g.setAttribute('direction',new T.BufferAttribute(take(Int8Array,nv*4),4))
        g.setAttribute('albedo',new T.BufferAttribute(take(Uint8Array,nv*4),4))
        g.setAttribute('uv',new T.BufferAttribute(take(Int16Array,nv*2),2))
        g.setIndex(new T.BufferAttribute(take(Uint16Array,ni),1))
        return g
    })
}

function stream(scene,geometry,material,capacity,order){
    const mesh=new T.InstancedMesh(geometry,material,capacity)
    mesh.count=0
    mesh.renderOrder=order
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
    return mesh
}
function flush(mesh){
    mesh.visible=mesh.count!==0
    if(!mesh.visible)return
    for(let attr of [mesh.instanceMatrix,mesh.instanceColor,mesh.geometry.attributes.physical]){
        if(!attr)continue
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,mesh.count*attr.itemSize)
        attr.needsUpdate=true
    }
}
function lights(scene,uniforms){
    const g=new T.BufferGeometry()
    for(let [name,n] of [['position',3],['hue',3],['radius',1]])
        g.setAttribute(name,new T.BufferAttribute(new Float32Array(1800*n),n).setUsage(T.DynamicDrawUsage))
    const sparks=new T.Points(g,new T.ShaderMaterial({
        uniforms,vertexShader:shader.sparkVS,fragmentShader:shader.sparkFS,
        transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false
    }))
    sparks.frustumCulled=false
    sparks.renderOrder=10
    scene.add(sparks)
    let count=0
    return {
        clear(){count=0},
        add(x,y,z,c,r){
            if(count>=1800)return
            g.attributes.position.setXYZ(count,x,y,z)
            g.attributes.hue.setXYZ(count,...c)
            g.attributes.radius.setX(count++,r)
        },
        flush(){
            g.setDrawRange(0,count)
            for(let a of Object.values(g.attributes)){
                a.clearUpdateRanges()
                a.addUpdateRange(0,count*a.itemSize);a.needsUpdate=true
            }
        }
    }
}
const amber=[1,.58,.18],red=[1,.07,.013],cream=[1,.8,.47],blue=[.25,.63,1]
const radii=[10,7,9,5,4,6,11,6,3]
const bodyRanges=[92,76,70,75,72,98,166,125,155]
const fineRanges=[31,24,27,36,41,32,45,35,22]

// A single reduced-resolution reflection pass for the visible wall nearest
// the taxi. The normal tower pass handles static buildings and sky.
function createMirror(scene,cam,blocks,uniforms){
    const mirror=new T.WebGLRenderTarget(1,1)
    let tick=0,lastNight
    const capture=new T.PerspectiveCamera()
    capture.layers.set(1)
    const plane=new T.Vector4(),prev=new T.Vector4(),vp=new T.Matrix4()
    uniforms.mirror={value:mirror.texture}
    uniforms.mirrorPlane={value:plane}
    uniforms.reflectedVP={value:vp}
    const look=new V(),n=new V(),target=new V()
    function reflectVehicles(renderer,focus,p){
        prev.copy(plane)
        plane.set(0,0,0,0)
        if(!p.mirror&&mirror.width>1)mirror.setSize(1,1)
        if(!p.mirror||cam.position.distanceToSquared(focus)>35*35)return
        const eye=cam.position
        cam.getWorldDirection(look)
        let best=.38
        // A reflected image is only visible when the ray to the virtual cab
        // crosses the finite rectangle of this particular elevation.
        const a=floor(eye.x/96),b=floor(eye.z/96)
        for(let i=max(-20,a-1);i<=min(19,a+1);i++)
        for(let j=max(-20,b-1);j<=min(19,b+1);j++){
            const t=blocks[(i+20)*40+j+20]
            for(const [x,z] of axes){
                n.set(x,0,z)
                const d=x*t.x+z*t.z+(x?t.w:t.d)*.5
                const offset=n.dot(focus)-d,reach=n.dot(eye)-d
                if(offset<1.4||offset>27||reach<.4||reach>37)continue
                target.copy(focus).addScaledVector(n,-2*offset).sub(eye)
                const along=(eye.x-t.x)*z-(eye.z-t.z)*x+(target.x*z-target.z*x)*reach/(reach+offset)
                if(abs(along)>(x?t.d:t.w)*.5+1||eye.y+target.y*reach/(reach+offset)>t.h)continue
                const score=look.dot(target.normalize())-.012*reach
                if(score>best){plane.set(x,0,z,d);best=score}
            }
        }
        if(!plane.x&&!plane.z)return
        const width=Math.min(1024,p.mirror)
        if(width===mirror.width&&prev.equals(plane)&&lastNight===uniforms.dusk.value&&++tick%p.mirrorRate)return
        mirror.setSize(width,Math.max(1,Math.min(1024,Math.round(width/cam.aspect))))
        lastNight=uniforms.dusk.value
        n.set(plane.x,0,plane.z)
        capture.position.copy(eye).addScaledVector(n,-2*(n.dot(eye)-plane.w))
        capture.up.copy(cam.up).reflect(n)
        capture.lookAt(look.reflect(n).add(capture.position))
        capture.projectionMatrix.copy(cam.projectionMatrix)
        capture.projectionMatrixInverse.copy(cam.projectionMatrixInverse)
        capture.updateMatrixWorld()
        vp.multiplyMatrices(capture.projectionMatrix,capture.matrixWorldInverse)
        const bg=scene.background,alpha=renderer.getClearAlpha()
        scene.background=null
        renderer.setClearAlpha(0)
        renderer.setRenderTarget(mirror)
        renderer.render(scene,capture)
        renderer.setRenderTarget(null)
        renderer.setClearAlpha(alpha)
        scene.background=bg
    }
    reflectVehicles.release=()=>{mirror.dispose();plane.setScalar(0)}
    return reflectVehicles
}

export async function createCity(scene,cam,blocks,bridges,rand,backend,initial){
    const uniforms={bridge:{value:new V()},dusk:{value:1},detailScale:{value:1},sunDir:{value:new V()},head:{value:new V()},forwardDir:{value:new V()},scale:{value:720}}
    let dirty=true
    const cache=createCache(()=>{dirty=true}),requests=[]
    const maps=['brick','deco','rooms','desks','signs','iron','stone'].map(name=>{
        const map=new T.Texture()
        map.flipY=false
        map.colorSpace=name==='stone'?T.NoColorSpace:T.SRGBColorSpace
        map.wrapS=map.wrapT=T.RepeatWrapping
        map.anisotropy=backend.gl.getExtension('EXT_texture_filter_anisotropic')?4:1
        uniforms[name]={value:map}
        return streamedMap(map,'city/'+name+'.webp')
    })
    const resizeMaps=p=>Promise.all(maps.map(map=>map.resize(p.texture)))
    const ready=Promise.all([loadKits(),resizeMaps(initial)])
    const grid=new T.DataTexture(new Float32Array(40*40*4),40,40,T.RGBAFormat,T.FloatType)
    uniforms.grid={value:grid}
    const reflectVehicles=createMirror(scene,cam,blocks,uniforms)
    const mat=(vertexShader,fragmentShader,defines={})=>new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,defines})
    const sky=new T.Mesh(new T.BoxGeometry(2,2,2),mat(shader.skyVS,shader.skyFS))
    sky.material.side=T.BackSide;sky.material.depthWrite=false
    sky.frustumCulled=false;sky.renderOrder=5;scene.add(sky)
    const walls=mat(shader.towerVS,shader.towerFS)
    const metal=mat(shader.fixtureVS,shader.fixtureFS)
    const enamel=mat(shader.fixtureVS,shader.fixtureFS,{KIT:1})
    const towers=stream(scene,new T.BoxGeometry(),walls,1600,2)
    const box=new T.BoxGeometry()
    const physical=new T.InstancedBufferAttribute(new Float32Array(26000*2),2).setUsage(T.DynamicDrawUsage)
    box.setAttribute('physical',physical)
    const trim=stream(scene,box,metal,26000,0)
    const glow=lights(scene,uniforms)
    const frame=new T.Matrix4(),color=new T.Color()
    const sphere=new T.Sphere(),frustum=new T.Frustum(),clip=new T.Matrix4()
    const eye=cam.position
    function inView(x,y,z,r){
        sphere.center.set(x,y,z);sphere.radius=r
        return frustum.intersectsSphere(sphere)
    }
    function part(x,y,z,w,h,d,c,material=0,strength=0,slope=0){
        if(trim.count>=26000)return
        const k=trim.count++
        if(slope)frame.makeRotationZ(slope).scale(size.set(w,h,d))
        else frame.makeScale(w,h,d)
        frame.setPosition(x,y,z)
        trim.setMatrixAt(k,frame)
        color.setRGB(((c>>16)&255)/255,((c>>8)&255)/255,(c&255)/255)
        trim.setColorAt(k,color)
        physical.setXY(k,material,strength)
    }
    const size=new V()
    for(let a=-20;a<20;a++)for(let b=-20;b<20;b++){
        const x=a*96+48,z=b*96+48,w=58+rand()*10,d=58+rand()*10
        const h=round((220+rand()*500+220*exp(-(x*x+z*z)/220000))/24)*24
        const style=floor(rand()*6),c=palette[style],antenna=rand()<.4
        const matrix=new T.Matrix4().makeScale(w,h,d).setPosition(x,h/2,z)
        const index=blocks.length
        const roof=[]
        // The silhouette stays the same across LODs. Only service details retire.
        const steps=1+((index*7+style*31)%4)
        let y=h+2
        for(let i=0;i<steps;i++){
            const ratio=.76-i*.16,level=4+((index+style*13+i*5)%9)
            roof.push({x,z,w:w*ratio,d:d*ratio,y:y+level*.5,h:level})
            y+=level
        }
        const mast=antenna?15+(index*11)%46:0
        blocks.push({x,z,w,d,h,style,c,roof,top:y,mast,matrix,index,tint:new T.Color(c)})
        grid.image.data.set([w,h,d,style],((b+20)*40+a+20)*4)
    }
    grid.needsUpdate=true
    for(let z=-920;z<940;z+=96){
        let y=z===-56?287:round(90+rand()*270)
        for(let alt of [y,y+162])bridges.push({z,y:alt+2})
    }
    const sectors=partition(blocks)
    Object.assign(uniforms,await lightField(backend,blocks,bridges))
    const [geometry]=await ready
    const kits=geometry.map(g=>stream(scene,g,enamel,96,1))
    const shadows=cascades(scene,blocks,uniforms,trim,kits)
    const ground=new T.Mesh(new T.PlaneGeometry(6400,6400),new T.MeshLambertMaterial({color:0x202328}))
    ground.rotation.x=-Math.PI/2;scene.add(ground)

    function bridge({z,y}){
        const dist=eye.distanceTo(size.set(0,y,z))
        if(dist>720||!inView(0,y,z,24))return
        const glass=(z+920)%288===0
        for(let s of [-1,1]){
            part(0,y+s*1.89,z,42,.48,5,0x3b3835,18)
            if(dist<235)part(0,y+s*1.6,z,42,.12,5.28,0x947252,2)
        }
        if(glass)part(0,y,z,42,3.3,4.5,0x493628,13)
        for(let j=-18;j<=18;j+=3){
            if(dist<340){
                for(let s of [-1,1]){
                    part(j,y,z+s*2.38,.24,glass?3.4:4.63,.21,0x463936,18,0,glass?0:(j%2?.698:-.698))
                    if(!glass&&dist<120)part(j,y,z+s*2.36,.085,4.63,.14,0xa17a55,2,0,j%2?-.698:.698)
                }
            }
            if(dist<280){
                part(j,y-2.15,z,.22,.18,5.25,0xffb673,6,3)
                glow.add(j,y-2.18,z+Math.sign(eye.z-z)*2.65,amber,1.79)
            }
        }
    }
    let quality=1
    function elevation(b,side){
        const [nx,nz]=axes[side]
        const {x,z,w,h,d,c,index}=b
        const ox=x+nx*w*.5,oz=z+nz*d*.5
        const reach=(eye.x-ox)*nx+(eye.z-oz)*nz
        if(reach< -3.6||reach>183)return
        const width=nx?d:w,span=width*.5
        const lateral=(eye.x-ox)*nz-(eye.z-oz)*nx
        const dist=Math.hypot(reach,max(abs(lateral)-span,0),max(eye.y-h,0))
        if(dist>181||!inView(ox,min(h,eye.y),oz,190))return
        const seed=(index*13+side*37)%113
        const bays=round(width/3.7),sx=width/bays
        const floors=round(h/4.28),sy=h/floors
        const id=floor(ox*nx+oz*nz+.5)
        const brick=id*.177-floor(id*.177)>.5
        const period=brick?4:7
        function slab(u,y,depth,breadth,height,thick,col,kind=0,power=0){
            part(ox+nz*u+nx*depth,y,oz-nx*u+nz*depth,nx?thick:breadth,height,nx?breadth:thick,col,kind,power)
        }
        function spark(u,y,depth,col,r){
            glow.add(ox+nz*u+nx*depth,y,oz-nx*u+nz*depth,col,r)
        }
        function fitting(type,v,u,y,scaleX=1,scaleY=1,scaleZ=1){
            const radius=radii[type]
            const cy=y+(type===0||type===2?8.56:type===1?5:0)
            if(cy>h-radius+.4||cy<0)return
            const du=lateral-u
            const r2=du*du+(cy-eye.y)**2+reach*reach
            const maxD=bodyRanges[type]*quality
            if(r2>maxD*maxD)return
            const px=ox+nz*u,pz=oz-nx*u
            if(!inView(px+nx,cy,pz+nz,radius+2))return
            const slot=type*6+v*2
            frame.set(nz*scaleX,0,nx*scaleZ,px, 0,scaleY,0,y, -nx*scaleX,0,nz*scaleZ,pz, 0,0,0,1)
            const fine=fineRanges[type]*quality
            for(let j=slot;j<=slot+(r2<fine*fine?1:0);j++){
                const mesh=kits[j]
                if(mesh.count<96)mesh.setMatrixAt(mesh.count++,frame)
            }
            const hue=[amber,cream,red][v]
            if(type===8)spark(u,y+.33,2.85,hue,4.3)
            if(type===0)for(let k=0;k<4;k+=2)spark(u+(v===2?3.53:-3.53)*scaleX,y+(1.22+4.28*k)*scaleY,2.68,hue,3.5)
            if(type===3)for(let s of [-1,1])spark(u+s*2.024,y+1.8,2.11,red,1.63)
            if(type===6)for(let s of [-1,1])spark(u+s*4.284*scaleX,y+8.51*scaleY,1.56,red,2.45)
            if(type===7)spark(u,y,2.22,v===2?blue:amber,2.1)
        }
        // Cornice, pilasters and deep metal reveals are registered to the shader's bay grid.
        const bottom=max(0,floor((eye.y-174)/sy)),top=min(floors,round((eye.y+174)/sy))
        for(let j=0;j<=bays;j++){
            const u=j*sx-span
            if(abs(u-lateral)>155)continue
            const major=j===0||j===bays||j%3===0
            if(major||(!brick&&dist<76*quality)){
                const depth=major?.6:.22
                slab(u,h/2,depth/2,major?.58:.26,h,depth,c)
                if(major&&dist<87*quality)slab(u,h/2,depth,.27,h,.13,0x685548,2)
            }
        }
        for(let j=bottom;j<=top;j++){
            const y=j*sy
            if(!inView(ox,y,oz,span+3))continue
            if(j%period===0){
                slab(0,y,.26,width+.65,.45,.81,c)
                slab(0,y+.24,.31,width+.79,.11,.92,0x937355,2)
                if(dist<81)slab(0,y-.34,.24,width+.38,.15,.65,0x383437,18)
            }else if(abs(y-eye.y)<66&&dist<78)slab(0,y,.08,width,.12,.31,c)
            if(j%4===0)for(let s of [-1,1]){
                const u=s*(span-1.02)
                slab(u,y+.32,.74,.23,.26,.62,0xf32c0a,6,5)
                spark(u,y+.34,1.12,red,2.3)
            }
        }
        for(let first=floor(bottom/16)*16;first<=top&&first<floors;first+=16){
            const low=first*sy,high=min(h,low+16*sy)
            const dy=max(0,low-eye.y,eye.y-high)
            const range=Math.hypot(dist,dy)
            if(range>190||!inView(ox,(low+high)*.5,oz,55))continue
            const id=index*1024+side*256+first
            const lod=range<65*quality?1:0
            requests.push({id,lod,distance:range,estimate:lod?70000:1024,
                ox,oz,nx,nz,seed,bays,sx,sy,span,brick,first,floors,c,bridges:nx&&abs(ox)<24?bridges:[]})
            const page=cache.items.get(id)?.resource
            if(!page)continue
            const {pieces,fixtures}=page
            for(let i=0;i<fixtures.length;i+=7)
                fitting(fixtures[i],fixtures[i+1],fixtures[i+2],fixtures[i+3],fixtures[i+4],fixtures[i+5],fixtures[i+6])
            for(let i=0;i<pieces.length;i+=8){
                const u=pieces[i],y=pieces[i+1]
                if((u-lateral)**2+(y-eye.y)**2+reach*reach>(44*quality)**2||!inView(ox+nz*u,y,oz-nx*u,3))continue
                slab(u,y,pieces[i+2],pieces[i+3],pieces[i+4],pieces[i+5],pieces[i+6],pieces[i+7])
            }
        }
    }

    const anchor=new V(Infinity,0,0),oldRotation=new T.Quaternion()
    let lastAspect=0, lastFov=0,profile=initial,waited=0
    const nearest=[]
    function rescan(){
        anchor.copy(eye);oldRotation.copy(cam.quaternion)
        lastAspect=cam.aspect;lastFov=cam.fov
        cam.updateMatrixWorld()
        clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
        frustum.setFromProjectionMatrix(clip)
        // Include a perimeter for turns and high-speed flight between scans.
        for(const p of frustum.planes)p.constant+=7
        glow.clear();trim.count=0;towers.count=0
        for(const mesh of kits)mesh.count=0
        nearest.length=0
        requests.length=0
        for(const group of sectors.groups){
          // The guard band includes orbit drift between scans.
          if(!frustum.intersectsBox(group.bounds))continue
          for(let b of group.blocks){
            const {x,z,top,mast}=b
            const dx=x-eye.x,dz=z-eye.z
            const r2=dx*dx+dz*dz
            if(r2>2600**2)continue
            const turnMargin=.066*Math.sqrt(r2+(eye.y-top)**2)
            let visible=true
            for(const plane of frustum.planes){
                const {x:a,y:c,z:d}=plane.normal
                if(a*x+d*z+max(c*(top+mast),0)+plane.constant+40*(abs(a)+abs(d))+turnMargin<0){visible=false;break}
            }
            if(!visible)continue
            b.range=r2
            nearest.push(b)
          }
        }
        nearest.sort((a,b)=>a.range-b.range)
        sectors.filter(nearest,eye)
        for(let b of nearest){
            const {x,z,w,h,d,c,range,roof,top,mast}=b
            towers.setMatrixAt(towers.count,b.matrix)
            towers.setColorAt(towers.count++,b.tint)
            if(range<1490**2&&inView(x,h+42,z,86)){
                part(x,h+1,z,w+1.2,2.2,d+1.2,0x49433d)
                for(let r of roof){
                    part(x,r.y,z,r.w,r.h,r.d,0x4c4846,14)
                    if(range<520**2)part(x,r.y+r.h*.5,z,r.w+.6,.49,r.d+.6,0x433c36,2)
                }
                if(mast){
                    part(x,top+mast*.5,z,.65,mast,.65,0x35343a,18)
                    part(x,top+mast,z,.65,1,.65,0xff210a,6,5)
                    glow.add(x,top+mast,z,red,6)
                    if(range<510**2)for(let j=0;j<3;j++)
                        part(x,top+mast*(.12+j*.19),z,3.7-j,.86,3.7-j,0x443d39,18)
                }
                if(range<310**2){
                    for(let k=-1;k<2;k++){
                        part(x+10*k,h+3.15,z+d*.435,5,2.1,4,0x72634f,18)
                        part(x+10*k,h+4.28,z+d*.435,4,.3,3.5,0x16191c,18)
                    }
                    for(let s of [-1,1]){
                        part(x+s*(w*.5-.6),h+2,z,.6,1.5,d,c)
                        part(x,h+2,z+s*(d*.5-.6),w,1.5,.6,c)
                    }
                }
            }
            if(range<226**2&&eye.y<h+179)for(let side=0;side<4;side++)elevation(b,side)
        }
        cache.concurrency=profile.jobs
        cache.budget=profile.streamMiB*1048576*.25
        cache.update(requests)
        for(let b of bridges)bridge(b)
        for(let mesh of kits)flush(mesh)
        flush(trim);flush(towers);glow.flush()
    }
    function update(dt,night,cab,renderer,p){
        uniforms.dusk.value=+night
        uniforms.sunDir.value.set(...(night?[-.55,.42,-.75]:[.16,.86,-.46])).normalize()
        let closest=Infinity
        for(const b of bridges){
            const r=(b.z-eye.z)**2+(b.y-eye.y)**2
            if(r<closest){closest=r;uniforms.bridge.value.set(0,b.y-2.3,b.z)}
        }
        uniforms.head.value.copy(cab.position)
        uniforms.forwardDir.value.set(0,0,-1).applyQuaternion(cab.quaternion)
        uniforms.scale.value=renderer.domElement.height*.86
        if(profile.texture!==p.texture)resizeMaps(p).catch(console.warn)
        if(profile!==p){profile=p;lastAspect=0}
        const footprint=renderer.domElement.height/(1800*Math.tan(cam.fov*Math.PI/360))
        const target=min(1.25,p.lod*Math.max(.85,Math.min(1.12,Math.sqrt(footprint))))
        if(abs(quality-target)>.035){quality=target;lastAspect=0}
        uniforms.detailScale.value+=.07*(quality-uniforms.detailScale.value)
        waited+=dt
        const changed=eye.distanceToSquared(anchor)>3.5**2||abs(oldRotation.dot(cam.quaternion))<.99965||
           lastAspect!==cam.aspect||abs(lastFov-cam.fov)>2||dirty&&(waited>.045||!cache.busy)
        if(changed){dirty=false;waited=0;rescan()}
        shadows.update(renderer,eye,p,night,changed)
        reflectVehicles(renderer,cab.position,p)
    }
    update.release=()=>{shadows.release();reflectVehicles.release();dirty=true}
    update.stats=()=>({source:cache.source(),pages:cache.items.size,evicted:cache.evicted,
        bytes:cache.bytes+maps.reduce((s,m)=>s+m.bytes,0),bake:uniforms.field.value.name})
    update.uniforms=uniforms
    update.sky=sky
    return update
}
