import * as T from 'three'
import {bakeVolume} from './engine/volume.mjs'
import {cpuIrradiance} from './engine/irradiance.mjs'

// One voxel per 16 m in the centre, clamped to an unlit border at the perimeter.
export async function lightField(backend,blocks,bridges){
    const step=backend.info.platform==='desktop'?16:24
    const shape=[3840/step,Math.ceil(1000/step),3840/step],sources=[]
    function emit(x,y,z,r,c){
        sources.push((x+1920)/step,y/step,(z+1920)/step,r/step,...c,0)
    }
    for(const b of blocks){
        const warm=b.style%2===0
        for(let y=32+(b.index%6)*13;y<b.h;y+=96){
            const axis=(b.index+Math.floor(y/96))%4
            emit(b.x+[32,0,-32,0][axis],y,b.z+[0,32,0,-32][axis],59,
                 warm?[130,62,23]:[25,75,132])
        }
    }
    for(const b of bridges)emit(0,b.y,b.z,43,[210,90,26])
    const data=new Float32Array(sources)
    let source='CPU'
    const field=await backend.execute({
        webgpu:async device=>{
            const result=await bakeVolume(device,data,...shape)
            source='WebGPU'
            return result
        },
        webgl2:()=>{source='CPU';return cpuIrradiance(data,...shape)}
    })
    const volume=new T.Data3DTexture(field,...shape)
    volume.magFilter=volume.minFilter=T.LinearFilter
    volume.needsUpdate=true
    volume.name=source
    return {field:{value:volume},fieldStep:{value:step}}
}

export const fieldGLSL=`
uniform highp sampler3D field;
uniform float fieldStep;
vec3 cityIrradiance(vec3 pos){
    vec3 uv=((pos+vec3(1920.,0.,1920.))/fieldStep+.5)/vec3(textureSize(field,0));
    return textureLod(field,uv,0.).rgb*(1.-smoothstep(.94,1.,uv.y));
}
`

// A stable clipmap for the first city blocks and a wider cascade for the skyline.
// Off-camera buildings stay in the blocker scene even when facade pages retire.
export function cascades(scene,blocks,uniforms,trim,kits){
    const casters=new T.Scene()
    const body=new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide})
    const hull=new T.InstancedMesh(new T.BoxGeometry(),body,blocks.length)
    blocks.forEach((b,i)=>hull.setMatrixAt(i,b.matrix))
    casters.add(hull)
    const packed=body.clone()
    packed.onBeforeCompile=s=>s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','vec3 transformed=position/1024.;')
    trim.layers.enable(3)
    for(const k of kits)k.layers.enable(4)
    const state=[64,240].map((radius,i)=>{
        const camera=new T.OrthographicCamera(-radius,radius,radius,-radius,1,2000)
        const vp=new T.Matrix4(),anchor=new T.Vector3(Infinity,0,0)
        uniforms['shade'+i]={value:null}
        uniforms['lightVP'+i]={value:vp}
        return {camera,vp,radius,anchor}
    })
    uniforms.cascadeCount={value:0}
    let oldNight,tick=0
    return {
        release(){
            for(const s of state){s.rt?.dispose();s.rt=null}
            uniforms.cascadeCount.value=0
        },
        update(renderer,eye,p,night,dirty){
            const count=p.tier==='PERF'?0:p.os==='desktop'&&p.contact?2:1
            uniforms.cascadeCount.value=count
            tick++
            for(const [i,s] of state.entries()){
                const {camera,vp,radius,anchor}=s
                const size=i?Math.floor(p.shadow/2):p.shadow
                if(s.rt&&(s.rt.width!==size||i>=count)){
                    s.rt.dispose();s.rt=null;uniforms['shade'+i].value=null
                }
                if(i>=count)continue
                s.pending||=dirty
                if(s.rt&&night===oldNight&&eye.distanceToSquared(anchor)<(radius*.14)**2&&
                    (!s.pending||tick%(p.shadowRate*(1+i))))continue
                if(!s.rt){
                    s.rt=new T.WebGLRenderTarget(size,size,{depthTexture:new T.DepthTexture(size,size)})
                    uniforms['shade'+i].value=s.rt.depthTexture
                }
                s.pending=false
                anchor.copy(eye)
                camera.position.copy(anchor).addScaledVector(uniforms.sunDir.value,1400)
                camera.lookAt(anchor)
                camera.updateMatrixWorld()
                // Snap the light-space origin to whole shadow texels.
                const v=new T.Vector3().applyMatrix4(camera.matrixWorldInverse)
                const pitch=2*radius/size
                camera.translateX(v.x-Math.round(v.x/pitch)*pitch)
                camera.translateY(v.y-Math.round(v.y/pitch)*pitch)
                camera.updateMatrixWorld()
                vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
                camera.layers.set(0)
                renderer.setRenderTarget(s.rt)
                renderer.render(casters,camera)
                const bg=scene.background
                scene.background=null
                renderer.autoClear=false
                try{
                    scene.overrideMaterial=body
                    camera.layers.set(3);renderer.render(scene,camera)
                    if(i===0&&p.os==='desktop'){
                        scene.overrideMaterial=packed
                        camera.layers.set(4);renderer.render(scene,camera)
                    }
                }finally{
                    renderer.autoClear=true;scene.background=bg;scene.overrideMaterial=null
                    renderer.setRenderTarget(null)
                }
            }
            oldNight=night
        }
    }
}

export const shadowGLSL=`
uniform mat4 lightVP0,lightVP1;
uniform sampler2D shade0,shade1;
uniform int cascadeCount;
float pcf(sampler2D atlas,vec3 uv,float bias){
    vec2 px=.62/vec2(textureSize(atlas,0));
    vec4 z=vec4(textureLod(atlas,uv.xy+px,0.).x,textureLod(atlas,uv.xy-px,0.).x,
                textureLod(atlas,uv.xy+vec2(px.x,-px.y),0.).x,textureLod(atlas,uv.xy+vec2(-px.x,px.y),0.).x);
    return dot(step(vec4(uv.z-bias),z),vec4(.25));
}
float shade(vec3 pos,vec3 n){
    if(cascadeCount==0)return 1.;
    vec3 a=(lightVP0*vec4(pos+.105*n,1.)).xyz*.5+.5;
    float blend=smoothstep(.416,.494,max(abs(a.x-.5),abs(a.y-.5)));
    float farShadow=1.;
    if(cascadeCount==2&&blend>0.){
        vec3 b=(lightVP1*vec4(pos+.45*n,1.)).xyz*.5+.5;
        float edge=smoothstep(.43,.495,max(abs(b.x-.5),abs(b.y-.5)));
        if(edge<1.)farShadow=mix(pcf(shade1,b,.00042),1.,edge);
    }
    if(blend>=1.)return farShadow;
    return mix(pcf(shade0,a,.00010),farShadow,blend);
}
`
