import * as T from 'three'
import {shadowGLSL,fieldGLSL} from './lightfield.js'

// Capture the whole neighbourhood, not the main camera's culled facade list.
// Two probes overlap during flight. The studio PMREM remains the rough lobe.
export function coachwork(cab,blocks,city,hdr){
    const scene=new T.Scene(),mat=new T.ShaderMaterial({
        uniforms:city.uniforms,
        vertexShader:`
        varying vec3 world,n;
        void main(){
            world=(instanceMatrix*vec4(position,1.)).xyz;
            n=normal;
            gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
        }`,
        fragmentShader:`
        varying vec3 world,n;
        uniform float dusk;
        uniform sampler2D rooms;
        void main(){
            vec2 st=vec2(dot(world,vec3(n.z,0.,-n.x))/3.7,world.y/4.28);
            vec2 p=fract(st);
            vec2 cell=floor(st);
            float seed=fract(sin(dot(cell,vec2(9.13,3.75)))*239.);
            float pane=step(.15,p.x)*step(p.x,.85)*step(.09,p.y)*step(p.y,.77);
            vec3 lit=textureLod(rooms,vec2(4.1+p.x*.8,floor(seed*8.)+1.-p.y)/vec2(6.,8.),3.).rgb;
            vec3 glass=mix(vec3(.012,.022,.043),lit*1.5,step(.49,seed));
            vec3 wall=mix(vec3(.24,.19,.15),vec3(.021,.031,.056),dusk);
            gl_FragColor=vec4(mix(wall,glass,pane),1.);
        }`
    })
    const bodies=new T.InstancedMesh(new T.BoxGeometry(),mat,blocks.length)
    blocks.forEach((b,i)=>bodies.setMatrixAt(i,b.matrix))
    scene.add(bodies,city.sky.clone())
    const shared={prevCity:{value:null},nextCity:{value:null},mixCity:{value:1},cityStrength:{value:0}}
    const done=new Map()
    cab.traverse(m=>{
        if(!m.isMesh||!m.material.isMeshStandardMaterial)return
        const src=m.material
        if(done.has(src)){m.material=done.get(src);return}
        if(/Ruby|Garnet|Rippled/.test(src.name)){
            src.emissive.setRGB(.74,.012,.002)
            return
        }
        if(!/enamel|glass|nickel|brightwork|titanium|Rolled gold/i.test(src.name))return
        const paint=new T.MeshPhysicalMaterial()
        T.MeshStandardMaterial.prototype.copy.call(paint,src)
        paint.defines={STANDARD:'',PHYSICAL:''}
        const glass=/glass/i.test(src.name)
        paint.clearcoat=glass?.90:.35
        paint.clearcoatRoughness=glass?.09:.23
        paint.onBeforeCompile=shader=>{
            Object.assign(shader.uniforms,shared,city.uniforms)
            shader.fragmentShader=shadowGLSL+fieldGLSL+'uniform samplerCube prevCity,nextCity; uniform float mixCity,cityStrength;\n'+
              shader.fragmentShader.replace('#include <aomap_fragment>',`
                #include <aomap_fragment>
                vec3 worldN=transformDirectionByInverseViewMatrix(normal,viewMatrix);
                vec3 worldP=cameraPosition-transpose(mat3(viewMatrix))*vViewPosition;
                float visibility=mix(.48,1.,shade(worldP,worldN));
                reflectedLight.directDiffuse*=visibility;
                reflectedLight.directSpecular*=visibility;
                reflectedLight.indirectDiffuse+=.24*diffuseColor.rgb*cityIrradiance(worldP);
              `).replace('#include <opaque_fragment>',`
                if(cityStrength>0.){
                    vec3 r=transformDirectionByInverseViewMatrix(reflect(-normalize(vViewPosition),normal),viewMatrix);
                    float grazing=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.);
                    float mip=roughnessFactor*3.;
                    vec3 local=mix(textureLod(prevCity,r,mip).rgb,textureLod(nextCity,r,mip).rgb,mixCity);
                    outgoingLight+=local*cityStrength*(.103+.53*grazing+.14*metalnessFactor);
                }
                #include <opaque_fragment>`)
        }
        done.set(src,paint)
        m.material=paint
    })
    let probes=[],index=0,night,tick=0
    const anchor=new T.Vector3()
    function release(){
        for(const probe of probes)probe.renderTarget.dispose()
        probes=[]
        shared.nextCity.value=shared.prevCity.value=null
        shared.cityStrength.value=0
    }
    function update(renderer,p,dark,dt){
        const size=p.ssr?(p.tier==='ULTRA'?128:64):0
        if(probes.length&&probes[0].renderTarget.width!==size)release()
        if(!size)return
        const init=!probes.length||night!==dark
        if(!probes.length){
            for(let i=0;i<2;i++)probes.push(new T.CubeCamera(.2,510,new T.WebGLCubeRenderTarget(size,{
                type:hdr?T.HalfFloatType:T.UnsignedByteType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter
            })))
        }
        shared.mixCity.value=Math.min(1,shared.mixCity.value+dt*10)
        if(!init&&(++tick%(4*p.mirrorRate)||shared.mixCity.value<1||anchor.distanceToSquared(cab.position)<25))return
        const probe=probes[index=1-index]
        probe.position.copy(cab.position)
        probe.update(renderer,scene)
        anchor.copy(cab.position)
        night=dark
        shared.prevCity.value=init?probe.renderTarget.texture:shared.nextCity.value
        shared.nextCity.value=probe.renderTarget.texture
        shared.mixCity.value=init?1:0
        shared.cityStrength.value=dark?.77:.52
    }
    return {release,update}
}
