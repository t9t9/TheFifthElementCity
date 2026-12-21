import {fieldGLSL,shadowGLSL} from './lightfield.js'
// Shared world-space lighting for the city, the metalwork and the horizon.
const atmosphere = `
uniform float dusk,detailScale;
uniform vec3 sunDir,head,forwardDir;
float noise2(vec2 p){
    vec3 a=fract(p.xyx*vec3(.1051,.103,.137));
    a+=dot(a,a.yxz+19.13);
    return fract((a.x+a.y)*a.z);
}
float sat(float x){return clamp(x,0.,1.);}
vec3 skyHue(vec3 d){
    float y=sqrt(sat(d.y));
    float facing=max(dot(d,sunDir),0.);
    vec3 horizon=mix(vec3(.96,1.,1.2),vec3(.094,.137,.235),dusk);
    vec3 zenith=mix(vec3(.088,.28,.56),vec3(.005,.015,.053),dusk);
    vec3 color=mix(horizon,zenith,smoothstep(.02,1.,y));
    color+=vec3(1.,.64,.33)*(pow(facing,6.)*.57+pow(facing,96.)*1.57+pow(facing,1200.)*6.5+pow(facing,9000.)*13.)*(1.-.97*dusk);
    return color*mix(.15,1.,smoothstep(-.56,.04,d.y));
}
`
const lighting=atmosphere+fieldGLSL+shadowGLSL+`
uniform sampler2D iron,stone;
uniform vec3 bridge;
varying vec3 wp,wn;
vec3 haze(vec3 rgb,vec3 dir,float dist){
    float altitude=smoothstep(75.,825.,mix(cameraPosition.y,wp.y,.46));
    float ground=1.-smoothstep(0.,180.,wp.y);
    float density=mix(.00255,.00063,altitude)*(1.+.28*dusk);
    float thickness=density*dist*(1.+ground*1.6)*smoothstep(0.,65.,dist);
    vec3 mist=mix(vec3(.196,.259,.345),vec3(.021,.047,.096),dusk);
    float ray=pow(max(dot(dir,sunDir),0.),9.);
    mist+=vec3(.52,.31,.19)*ray*(1.-.92*dusk);
    mist=mix(mist,skyHue(dir),smoothstep(280.,2050.,dist)*(.5+.48*altitude));
    return mix(rgb,mist,1.-exp(-thickness));
}
float openness(float y){return .13+.87*smoothstep(90.,690.,y);}
vec3 bounce(vec3 n){
    float top=.68+.32*n.y;
    vec3 ambient=mix(vec3(.55,.67,.88),vec3(.235,.32,.5),dusk)*openness(wp.y)*top;
    vec3 beam=wp-head;
    float r=length(beam);
    float cone=dot(beam,forwardDir)/max(.01,r);
    ambient+=vec3(1.,.69,.36)*smoothstep(.81,.94,cone)*max(dot(-beam,n),0.)/(.25+r)*3.*pow(max(0.,1.-r*.036),2.);
    vec3 spill=cityIrradiance(wp+n*2.);
    // Strip lights along the skybridge soffit, integrated as a finite emitter.
    float gap=length(vec3(max(abs(wp.x)-18.,0.),wp.y-bridge.y,wp.z-bridge.z));
    ambient+=vec3(.9,.42,.14)*max(0.,dot(n,normalize(bridge-wp+vec3(.0001))))*
        pow(max(0.,1.-gap/24.),2.);
    return ambient+spill*(.15+.48*dusk);
}
vec3 sunlight(float level){
    return mix(vec3(2.3,1.65,1.12),vec3(.109,.16,.28),dusk)*level;
}
`
const end = `
    gl_FragColor=vec4(haze(rgb,view,dist),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`
export const skyVS=`
varying vec3 ray;
void main(){
 ray=position;
 gl_Position=(projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.)).xyww;
}`
export const skyFS=atmosphere+`
varying vec3 ray;
void main(){
 gl_FragColor=vec4(skyHue(normalize(ray)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`
export const towerVS=`
varying vec3 wp,wn;
varying vec4 face;
varying vec3 tint;
void main(){
    wp=(instanceMatrix*vec4(position,1.)).xyz;
    wn=normal;
    tint=instanceColor;
    vec3 size=vec3(instanceMatrix[0].x,instanceMatrix[1].y,instanceMatrix[2].z);
    float side=abs(wn.x);
    float w=mix(size.x,size.z,side);
    float id=floor((wp.x*wn.x+wp.z*wn.z)+.5);
    float bays=floor(w/3.7+.5), levels=floor(size.y/4.28+.5);
    face=vec4(uv*vec2(bays,levels),id,step(.5,fract(id*.177)));
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}
`
export const towerFS=lighting+`
varying vec4 face;
varying vec3 tint;
uniform sampler2D deco,brick,rooms,desks,grid,mirror;
uniform mat4 reflectedVP;
uniform vec4 mirrorPlane;
vec3 exterior(vec2 uv,float style,float level){
    vec3 result=vec3(0.);
    if(style>.5)result=textureLod(brick,uv/vec2(8.,5.),level).rgb;
    else result=textureLod(deco,uv/vec2(7.,5.),level).rgb;
    return result;
}
// Locate the first occupied lot along a reflected light ray. Intersect the
// actual roof, side and street faces, including those outside the screen.
float traceLots(vec3 p,vec3 d,out vec3 normal,out vec4 lot){
    normal=vec3(0.);
    lot=vec4(0.);
    vec3 inv=1./mix(d,vec3(.0001),lessThan(abs(d),vec3(.0001)));
    vec2 cell=floor(p.xz/96.);
    vec2 stepDir=sign(inv.xz);
    vec2 next=((cell+.5+.5*stepDir)*96.-p.xz)*inv.xz;
    vec2 stride=abs(inv.xz)*96.;
    for(int i=0;i<5;i++){
        if(any(greaterThan(abs(cell+.5),vec2(20.))))break;
        lot=texelFetch(grid,ivec2(cell)+ivec2(20),0);
        vec3 center=vec3(cell.x*96.+48.,lot.y*.5,cell.y*96.+48.);
        vec3 rel=(center-p)*inv;
        vec3 halfWidth=lot.xyz*.5*abs(inv);
        vec3 a=rel-halfWidth,b=rel+halfWidth;
        float t=max(max(a.x,a.y),a.z);
        if(t>0. && t<min(min(b.x,b.y),b.z)){
            normal=-sign(inv)*step(vec3(t),a);
            return t;
        }
        if(min(next.x,next.y)>350.)break;
        if(next.x<next.y){cell.x+=stepDir.x;next.x+=stride.x;}
        else {cell.y+=stepDir.y;next.y+=stride.y;}
    }
    return -1.;
}
float occupied(vec2 bay,float id){
    float x=bay.x+mod(id+bay.y*3.,4.);
    float order=floor(noise2(vec2(floor(x*.25),bay.y)+id*vec2(1.357,.864)+.731)*6.);
    float k=mod(x+order,4.);
    return order<4.?step(2.,k):mod(k,2.);
}
vec3 glassImage(vec3 d,float dist,float pixel){
    vec3 nh;vec4 lot;
    float t=traceLots(wp+wn*.08,d,nh,lot);
    vec3 sky=skyHue(d);
    if(t<0.)return sky*mix(.12,1.,smoothstep(-.07,.46,d.y)+.12);
    vec3 hit=wp+d*t;
    if(nh.y>.5)return vec3(.08,.091,.104);
    float id=floor(dot(hit,nh)+.5);
    float style=step(.5,fract(id*.177));
    float w=abs(nh.x)>.5?lot.z:lot.x;
    vec2 cell=vec2((dot(mod(hit,96.)-48.,vec3(nh.z,0.,-nh.x))/w+.5)*floor(w/3.7+.5),hit.y/lot.y*floor(lot.y/4.28+.5));
    float lod=clamp(log2(2.+pixel*(t+dist)/max(dist,1.)),1.,6.);
    vec3 wall=exterior(vec2(cell.x,-cell.y),style,lod);
    vec2 aperture=fract(cell)-vec2(.534,mix(.38,.44,style));
    float pane=1.-smoothstep(.305,.375,max(abs(aperture.x),abs(aperture.y)));
    float light=occupied(floor(cell),id);
    float room=floor(noise2(floor(cell).yx+id*1.397)*8.);
    vec2 faceUV=clamp(.5+aperture*vec2(1.13,-.70)+vec2(dot(d,vec3(nh.z,0.,-nh.x)), -d.y)*.24,.055,.945);
    vec3 suite=textureLod(rooms,(vec2(4.,room)+faceUV)/vec2(6.,8.),min(4.,lod+.6)).rgb;
    float frame=smoothstep(.004,.024,min(abs(aperture.x),abs(aperture.y-.078)));
    vec3 windows=mix(vec3(.009,.023,.043),suite*mix(.35,.85,noise2(floor(cell)))*frame,light);
    vec3 surface=mix(wall*(openness(hit.y)*(.97-.58*dusk)),windows,pane);
    return mix(surface,vec3(.123,.173,.24)*(1.-.73*dusk),smoothstep(40.,350.,t));
}
// Six cube faces for each of the eight offices. Match the Windows camera
// origin and intersect the desk plane independently of the room shell.
vec3 probe(vec3 q,float suite,float lod){
    vec3 a=abs(q);
    float side;
    vec2 uv;
    if(a.x>=a.y && a.x>=a.z){
        side=q.x>0.?0.:1.;uv=vec2(-sign(q.x)*q.z,-q.y)/a.x;
    }else if(a.y>=a.z){
        side=q.y>0.?2.:3.;uv=vec2(q.x,sign(q.y)*q.z)/a.y;
    }else{
        side=q.z>0.?4.:5.;uv=vec2(q.x*sign(q.z),-q.y)/a.z;
    }
    float seam=exp2(ceil(lod))*.51/256.;
    return textureLod(rooms,(vec2(side,suite)+clamp(uv*.5+.5,seam,1.-seam))/vec2(6.,8.),lod).rgb;
}
vec3 interior(vec2 aperture,vec3 d,float suite,float lod){
    vec3 p=vec3(aperture*vec2(1.325,1.46),0.);
    vec3 t=(vec3(2.75,1.66,5.5)-sign(d)*p)/max(abs(d),vec3(.00001));
    float back=min(t.x,min(t.y,t.z));
    vec3 room=probe(p+d*back-vec3(0.,0.,2.35),suite,lod);
    float desk=2.20/max(d.z,.001);
    if(desk<back){
        vec2 uv=(p.xy+d.xy*desk)/vec2(5.76,-3.84)+.5;
        vec4 prop=textureLod(desks,(vec2(mod(suite,4.),floor(suite*.25))+uv)/vec2(4.,2.),min(4.,lod+.75));
        room=mix(room,prop.rgb,prop.a);
    }
    return room;
}
void main(){
    float dist=length(wp-cameraPosition);
    vec3 view=(wp-cameraPosition)/max(.001,dist);
    vec2 st=face.xy;
    float id=floor(face.z+.5),style=step(.5,face.w);
    float incidence=clamp(-dot(view,wn),.001,1.);
    vec2 dx=fwidth(st);
    float pixel=clamp(max(dx.x,dx.y)*175.,.25,512.);
    float mip=max(0.,log2(pixel)-.65);
    vec2 bay=floor(st);
    vec2 local=fract(st)-vec2(.534,mix(.38,.44,style));
    vec2 edge=abs(local);
    vec2 aa=clamp(dx*.62,.001,.16);
    vec2 glass=1.-smoothstep(vec2(.352,.342)-aa,vec2(.352,.342)+aa,edge);
    float cover=glass.x*glass.y;
    float bars=max(1.-smoothstep(.004,.009+aa.x,edge.x),1.-smoothstep(.004,.009+aa.y,abs(local.y-.078)));
    cover*=1.-bars*(1.-smoothstep(70.,220.,dist));
    float clarity=1.-smoothstep(87.*detailScale,165.*detailScale,dist);
    float far=smoothstep(320.,980.,dist);
    float seed=noise2(bay+id*vec2(.89,1.19));
    vec3 rgb=vec3(.035,.038,.042);
    if(wn.y>.5){
        rgb=(.07+.05*textureLod(iron,wp.xz*.085,mip).r)*(bounce(wn)+sunlight(.7));
    }else if(far>.995){
        rgb=tint*(bounce(wn)+sunlight(max(0.,dot(wn,sunDir))))*.42+vec3(.018,.016,.014);
    }else if(abs(wn.y)<.1){
        vec3 right=vec3(wn.z,0.,-wn.x);
        vec3 tex=exterior(vec2(st.x,-st.y),style,mip);
        vec3 n=wn;
        if(dist<100.){
            vec2 grain=textureLod(stone,st*.64,mip+1.).rg-.5;
            n=normalize(wn+(right*grain.x+vec3(0.,grain.y,0.))*.69);
        }
        float sun=max(dot(n,sunDir),0.);
        if(sun>.001 && dist<365.*detailScale){
            vec3 ns;vec4 dummy;
            if(traceLots(wp+wn*.05,sunDir,ns,dummy)>0.)sun*=.055;
        }
        if(sun>.001 && dist<355.)sun*=mix(.12,1.,shade(wp,wn));
        float ao=(.47+.53*smoothstep(.015,.16,fract(st.x)))*(.56+.44*smoothstep(.015,.18,1.-fract(st.y)));
        vec3 base=tex*(.44+tint*2.55)*(bounce(wn)+sunlight(sun))*ao;
        float period=mix(7.,4.,style);
        float seam=mod(st.y,period);
        base*=mix(1.,.27,1.-smoothstep(.01,.22,period-seam));
        rgb=base;
        if(cover>.001){
            float lit=occupied(bay,id);
            float suite=floor(noise2(bay.yx+id*1.397)*8.);
            vec3 avg=suite==5.?vec3(.057,.123,.213):vec3(.22,.164,.114);
            vec3 room=avg;
            vec2 p=clamp(local/vec2(.352,.342),-.999,.999);
            if(lit>.5 && clarity>0.){
                float flip=seed>.5?-1.:1.;
                vec3 d=vec3(dot(view,right)*flip,view.y,incidence);
                float level=clamp(log2((dist+2.6)*.032/max(.45,incidence)),0.,4.);
                vec3 lookup=interior(p*vec2(flip,1.),d,suite,level);
                if(seed>.81){
                    float hem=1.-(seed-.81)*5.;
                    float slat=smoothstep(.13,.34,fract((p.y-hem)*26.));
                    lookup=mix(lookup,vec3(.085,.076,.067)*(.72+.42*slat),.87*smoothstep(hem-.012,hem+.012,p.y));
                }
                room=mix(avg,lookup*(1.-.58*smoothstep(.77,1.,max(abs(p.x),abs(p.y)))),clarity);
            }
            vec3 color=mix(vec3(.67,.85,1.1),vec3(1.,.77,.5),seed);
            room*=lit*(.41+.92*seed)*color;
            vec3 reflected=vec3(.022,.045,.076)*(.24+.68*seed);
            if(clarity>0.){
                vec3 bent=normalize(wn+(right*p.x+vec3(0.,p.y,0.))*.008+right*(seed-.5)*.016);
                vec3 ray=reflect(view,bent);
                reflected=mix(reflected,glassImage(ray,dist,pixel),clarity);
                if(dot(wn,mirrorPlane.xyz)>.999 && abs(dot(wp,wn)-mirrorPlane.w)<.01){
                    vec4 clip=reflectedVP*vec4(wp,1.);
                    vec2 coord=.5+.5*clip.xy/clip.w+p*.002;
                    vec4 vehicle=textureLod(mirror,coord,0.);
                    reflected=mix(reflected,vehicle.rgb,vehicle.a);
                }
            }
            float fresnel=pow(1.-incidence,4.);
            float coating=mix(.54,.205,lit)+.44*fresnel;
            vec3 result=room*(1.-fresnel*.88)+reflected*vec3(.76,.91,1.)*coating+vec3(.004,.009,.016)*(1.-lit);
            // Blue-green absorption in the laminate and a thin brass reveal.
            result*=mix(vec3(.84,.94,1.),vec3(1.),incidence);
            float reveal=1.-smoothstep(.003,.016+aa.x,abs(max(edge.x-.352,edge.y-.342)));
            result+=reveal*clarity*vec3(.073,.053,.038)*(.5+sun);
            rgb=mix(base,result,cover);
        }
        rgb=mix(rgb,base*.52+vec3(.018,.016,.014),far);
    }
`+end

export const fixtureVS=`
varying vec3 wp,wn,paint;
varying vec2 tex;
varying float materialID,strength,nearWall;
#ifdef KIT
attribute vec4 direction,albedo;
#else
attribute vec2 physical;
#endif
void main(){
    #ifdef KIT
    vec3 p=position/1024.;
    vec3 n=direction.xyz/127.;
    paint=albedo.rgb/255.;
    materialID=direction.w;
    strength=albedo.w;
    tex=uv/1024.;
    nearWall=p.z;
    #else
    vec3 p=position;
    vec3 n=normal;
    paint=instanceColor;
    materialID=physical.x;
    strength=physical.y;
    tex=uv;
    nearWall=1.;
    #endif
    wp=(instanceMatrix*vec4(p,1.)).xyz;
    mat3 axes=mat3(instanceMatrix);
    wn=normalize(axes*(n/vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]))));
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`
export const fixtureFS=lighting+`
varying vec3 paint;
varying vec2 tex;
varying float materialID,strength,nearWall;
uniform sampler2D signs;
void main(){
    float dist=length(wp-cameraPosition);
    vec3 view=(wp-cameraPosition)/max(.001,dist);
    vec3 n=normalize(wn);
    float id=floor(materialID+.5);
    vec3 base=paint*paint;
    float facing=max(dot(n,sunDir),0.);
    float exposure=smoothstep(280.,685.,wp.y);
    float occlusion=mix(.43,1.,smoothstep(0.,1.6,nearWall));
    vec3 rust=texture(iron,tex*.41+(wp.xy+wp.zy)*.16).rgb;
    float direct=dist<345.?shade(wp,n):1.;
    vec3 light=bounce(n)+sunlight(facing*mix(.075,.58+.42*exposure,direct));
    vec3 rgb=mix(base*(.73+rust*1.43),rust,.12)*light*occlusion;
    if(id==6.){
        rgb=base*(1.8+strength*1.25);
    }else if(id==12.){
        vec2 ad=vec2((floor(strength+.5)+.014+.969*tex.x)/3.,tex.y*.983+.007);
        rgb=textureLod(signs,ad,clamp(log2(max(1.,dist*.072)),0.,5.)).rgb*(.63+.41*dusk);
    }else if(id==14. && abs(n.y)<.5){
        vec2 bay=vec2((wp.x+wp.z)*.6,wp.y*.4);
        vec2 pane=abs(fract(bay)-.5);
        float stripe=1.-smoothstep(.32,.46,max(pane.x,pane.y));
        rgb*=.9-.58*stripe;
        rgb+=stripe*step(.63,noise2(floor(bay)))*vec3(.195,.113,.064);
    }else if(id==13.){
        vec2 p=vec2(fract(wp.x/3.),tex.y);
        float mullion=smoothstep(.009,.03,min(abs(p.x-.5),abs(p.y-.78)));
        vec3 warm=textureLod(signs,vec2(.7)+vec2(wp.x*.005,p.y*.16),4.).rgb;
        rgb=(warm*.4+vec3(.15,.069,.024))*(.17+.83*mullion)*(.47+.53*sqrt(p.y));
        rgb+=vec3(.75,.61,.31)*smoothstep(.96,.99,p.y);
    }else{
        vec3 reflection=reflect(view,n);
        float rim=pow(max(0.,1.+dot(view,n)),3.);
        float glint=pow(max(0.,dot(reflection,sunDir)),34.);
        float wet=id==0.?.019:(id==2.||id==3.?.39:.12);
        vec3 edge=vec3(1.4,.72,.34)*pow(max(0.,dot(reflection,vec3(-.27,.52,-.81))),16.);
        float rough=clamp(.28+rust.r*.43,.28,.81);
        float specular=pow(max(0.,dot(reflection,sunDir)),2./(rough*rough));
        rgb+=wet*occlusion*((glint+specular)*direct*sunlight(.94)+
            rim*vec3(.12,.18,.27)+edge+.17*skyHue(reflection)+.32*cityIrradiance(wp));
        #ifdef KIT
        float radius=length(vec2(mod(wp.y+2.7,8.56)-4.28,nearWall-2.65));
        rgb+=base*vec3(.67,.22,.051)*max(0.,1.-radius*.57);
        #endif
    }
`+end
export const sparkVS=`
attribute vec3 hue;
attribute float radius;
varying vec3 light;
uniform float scale;
void main(){
    vec4 mv=viewMatrix*vec4(position,1.);
    mv.z+=.23;
    gl_Position=projectionMatrix*mv;
    gl_PointSize=clamp(radius*scale/max(1.,-mv.z),3.,135.);
    light=1.16*hue*min(1.,190./max(1.,-mv.z));
}`
export const sparkFS=`
varying vec3 light;
void main(){
 vec2 d=2.*gl_PointCoord-1.;
 float f=length(d);
 float bloom=pow(max(0.,1.-f),3.);
 float streak=max(0.,1.-abs(d.y)*25.)*bloom;
 gl_FragColor=vec4(light*(bloom*.8+streak*.5+2.*exp(-f*f*170.)),1.);
}`
