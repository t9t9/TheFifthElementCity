import {attachmentBytes} from './engine/frame-policy.mjs'
import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'
import {RenderGraph} from './engine/graph.mjs'
import {fieldGLSL,shadowGLSL} from './lightfield.js'

const vs=`varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`
const common=`
varying vec2 st;
uniform sampler2D colorTex,zTex;
uniform vec2 px;
uniform float dusk;
uniform mat4 invVP;
float depth(vec2 p){
    float z=texture2D(zTex,p).r;
    return .13*3100./(3100.-z*(3100.-.13));
}
vec3 reconstruct(vec2 p){
    vec4 q=invVP*vec4(p*2.-1.,texture2D(zTex,p).r*2.-1.,1.);
    return q.xyz/q.w;
}
`
// A single lower-resolution integration. Existing height extinction stays on the
// surfaces. Only in-scattering and the occlusion term are added here.
const air=common+fieldGLSL+shadowGLSL+`
uniform vec3 eye,sunDir;
uniform int steps,taps;
void main(){
    vec3 delta=reconstruct(st)-eye;
    vec3 ray=normalize(delta);
    float path=min(265.,length(delta));
    float forward=pow(max(0.,dot(ray,sunDir)),6.);
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    vec3 sum=vec3(0.);
    for(int i=0;i<42;i++){
        if(i>=steps)break;
        float d=(float(i)+.22+.56*jitter)*path/float(steps);
        vec3 p=eye+d*ray;
        vec3 radiance=cityIrradiance(p)*mix(.26,.59,dusk);
        if(cascadeCount>0&&dusk<.5)
            radiance+=vec3(1.,.67,.36)*shade(p,vec3(0.))*(.29+1.34*forward);
        sum+=radiance*exp(-.007*d);
    }
    float z=depth(st),ao=0.;
    if(z<105.&&taps>0){
        vec2 dir=vec2(.8,.6);
        float radius=clamp(1.15/z,px.y*4.,.06);
        for(int i=0;i<22;i++){
            if(i>=taps)break;
            dir=mat2(-.737,.676,-.676,-.737)*dir;
            vec2 offset=dir*vec2(px.x/px.y,1.)*radius*((float(i)+.5)/float(taps));
            float a=z-depth(st+offset),b=z-depth(st-offset);
            // Opposing depths cancel on a flat surface viewed at an angle.
            float concave=smoothstep(.035,.48,a+b);
            ao+=concave*(1.-smoothstep(.56,2.6,max(abs(a),abs(b))));
        }
        ao=ao/float(taps)*(1.-smoothstep(50.,105.,z));
    }
    gl_FragColor=vec4(sum*(.00285*path/float(steps)),ao);
}`
const down=`
uniform sampler2D colorTex;
uniform float threshold;
varying vec2 st;
void main(){
    vec2 p=.68/vec2(textureSize(colorTex,0));
    vec3 c=(texture2D(colorTex,st+p).rgb+texture2D(colorTex,st-p).rgb+
        texture2D(colorTex,st+vec2(p.x,-p.y)).rgb+texture2D(colorTex,st+vec2(-p.x,p.y)).rgb)*.25;
    float l=max(c.r,max(c.g,c.b));
    gl_FragColor=vec4(min(vec3(5.),c)*(threshold>0.?smoothstep(threshold*.57,threshold*1.36,l):1.),1.);
}`
const lens=common+`
uniform sampler2D airTex,glow0,glow1,glow2,glow3,glow4;
uniform int levels;
uniform bool fxaa,volume,dof,motion;
uniform mat4 prevVP;
uniform float focus;
vec3 sampleScene(vec2 p){return texture2D(colorTex,p).rgb;}
float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec3 filterEdge(vec3 center){
    float n=luma(sampleScene(st+vec2(0.,px.y))),s=luma(sampleScene(st-vec2(0.,px.y)));
    float e=luma(sampleScene(st+vec2(px.x,0.))),w=luma(sampleScene(st-vec2(px.x,0.)));
    float low=min(min(n,s),min(e,w)),high=max(max(n,s),max(e,w));
    if(high-low<max(.016,high*.18))return center;
    vec2 dir=vec2(s-n,e-w);
    dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+.031*(n+s+e+w)+.001),-6.,6.)*px;
    vec3 a=.5*(sampleScene(st+dir/6.)+sampleScene(st-dir/6.));
    vec3 b=.5*a+.25*(sampleScene(st+dir*.5)+sampleScene(st-dir*.5));
    return mix(center,luma(b)<low||luma(b)>high?a:b,.78);
}
void main(){
    vec3 c=sampleScene(st);
    if(fxaa)c=filterEdge(c);
    if(motion||dof){
        float z=depth(st);
        vec4 prev=prevVP*vec4(reconstruct(st),1.);
        vec2 velocity=motion?clamp(st-.5-.5*prev.xy/max(prev.w,.001),-.03,.03)*.47:vec2(0.);
        float coc=dof?3.3*smoothstep(.18,.86,abs(z-focus)/max(z,.1)):0.;
        if(z>focus+2.&&(coc>.1||length(velocity)>px.x)){
            vec2 axis=vec2(.8,.6);
            float weight=1.;
            for(int i=0;i<10;i++){
                axis=mat2(-.737,.676,-.676,-.737)*axis;
                vec2 q=st+velocity*(float(i)*.1-.45)+axis*px*coc*sqrt(float(i)*.1);
                float w=step(focus+1.,depth(q));
                c+=min(sampleScene(q),vec3(2.8))*w;
                weight+=w;
            }
            c/=weight;
        }
    }
    if(volume){
        vec4 scatter=texture2D(airTex,st);
        float mask=smoothstep(1.,6.,depth(st));
        c=c*(1.-scatter.a*.48)+scatter.rgb*mask;
    }
    vec3 glow=vec3(0.);
    if(levels>0)glow+=texture2D(glow0,st).rgb*.105;
    if(levels>1)glow+=texture2D(glow1,st).rgb*.115;
    if(levels>2)glow+=texture2D(glow2,st).rgb*.16;
    if(levels>3)glow+=texture2D(glow3,st).rgb*.14;
    if(levels>4)glow+=texture2D(glow4,st).rgb*.12;
    c+=glow*mix(.55,.83,dusk);
    c*=mix(vec3(1.07,1.,.95),vec3(.97,1.,1.055),dusk);
    c*=1.-.34*dot(st-.5,st-.5);
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`

export function pipeline(renderer,scene,camera,city,hdr){
    const uniforms={...city.uniforms,eye:{value:camera.position},px:{value:new T.Vector2()},
        invVP:{value:new T.Matrix4()},prevVP:{value:new T.Matrix4()}}
    for(const k of 'colorTex zTex airTex glow0 glow1 glow2 glow3 glow4 threshold steps taps levels fxaa volume motion dof focus'.split(' '))
        uniforms[k]={value:null}
    const screen=shader=>new FullScreenQuad(new T.ShaderMaterial({
        vertexShader:vs,fragmentShader:shader,uniforms,depthTest:false,depthWrite:false
    }))
    const fog=screen(air),bloom=screen(down),display=screen(lens)
    const graph=new RenderGraph(d=>new T.WebGLRenderTarget(d.w,d.h,{
        type:hdr?T.HalfFloatType:T.UnsignedByteType,samples:d.samples||0,
        depthBuffer:!!d.depth,depthTexture:d.depth?new T.DepthTexture(d.w,d.h):null
    }))
    function fullscreen(pass,out,input){
        uniforms.colorTex.value=input.texture
        renderer.setRenderTarget(out)
        pass.render(renderer)
    }
    let fresh=true
    function configure(w,h,p){
        graph.nodes.clear();fresh=true
        const samples=p.samples
        const volume=p.taps>0
        uniforms.px.value.set(1/w,1/h)
        uniforms.steps.value=p.steps;uniforms.taps.value=p.taps
        uniforms.levels.value=p.bloom;uniforms.fxaa.value=!samples;uniforms.volume.value=volume
        const size=r=>({w:Math.ceil(w*r),h:Math.ceil(h*r)})
        graph.pass('city',[],{w,h,depth:true,samples},target=>{
            renderer.setRenderTarget(target)
            renderer.render(scene,camera)
            uniforms.zTex.value=target.depthTexture
        })
        const inputs=['city']
        if(volume){
            graph.pass('scattering',['city'],size(p.fog),(out,[src])=>fullscreen(fog,out,src))
            inputs.push('scattering')
        }
        for(let i=0;i<p.bloom;i++){
            const id='glow'+i
            graph.pass(id,[i?'glow'+(i-1):'city'],size(2**(-1-i)),(out,[src])=>{
                uniforms.threshold.value=i?0:hdr?1.12:.78
                fullscreen(bloom,out,src)
            })
            inputs.push(id)
        }
        graph.pass('present',inputs,null,(_,sources)=>{
            uniforms.airTex.value=volume?sources[1].texture:null
            for(let i=0;i<5;i++)uniforms['glow'+i].value=sources[(volume?2:1)+i]?.texture??null
            fullscreen(display,null,sources[0])
        }).compile('present',{reuse:true})
    }
    const vp=new T.Matrix4(),last=new T.Vector3()
    function render(focus,motion,dof){
        camera.updateMatrixWorld()
        vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
        uniforms.invVP.value.copy(vp).invert()
        if(fresh||last.distanceToSquared(camera.position)>144)uniforms.prevVP.value.copy(vp)
        uniforms.focus.value=focus;uniforms.motion.value=motion;uniforms.dof.value=dof
        graph.render()
        last.copy(camera.position);uniforms.prevVP.value.copy(vp);fresh=false
    }
    const bytes=()=>graph.pool.reduce((n,s)=>n+attachmentBytes(s.descriptor,hdr),0)
    return {render,configure,bytes,release:()=>graph.dispose()}
}
