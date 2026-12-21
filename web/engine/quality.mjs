// All scene consumers share the same immutable snapshot. Budgets are estimates,
// never a claim about available physical VRAM.
export const tiers=['PERF','MEDIUM','HIGH','ULTRA'];
export const modes=['AUTO',...tiers.slice().reverse()];
export function platform(nav){
  const ua=nav.userAgent||'';
  return /iPhone|iPad|iPod/.test(ua)||(/Mac/.test(ua)&&nav.maxTouchPoints>1)?'ios':
    /Android/.test(ua)?'android':'desktop';
}
export function scoreDevice(info){
  const {meanMs,sdMs,dpr,width,height,renderer,memory,platform:os}=info;
  const cost=meanMs+.6*sdMs;
  const load=Math.max(1,width*height*dpr*dpr/2073600);
  let score=100-18*Math.log2(1+cost/.5)-6*Math.log2(load);
  if(memory&&memory<=4)score-=12;
  if(os!=='desktop')score-=12;
  if(/SwiftShader|llvmpipe|Software Rasterizer|WARP/i.test(renderer))score=10;
  if(!Number.isFinite(score))score=30;
  score=Math.max(0,Math.min(100,Math.round(score)));
  return {score,tier:score>=76?'ULTRA':score>=55?'HIGH':score>=32?'MEDIUM':'PERF'};
}
export function profile(tier,os='desktop',stage=0){
  const i=tiers.indexOf(tier);
  if(i<0)throw Error('Invalid tier '+tier);
  const ios=os==='ios',mobile=os!=='desktop',rate=stage>=2?2:1;
  const select=(a,b,c,d)=>[a,b,c,d][i];
  const post=stage>=3?0:i;
  const scale=stage===0?1:mobile?.78:.83;
  return Object.freeze({
    tier,stage,os,scale, target:mobile&&i===0?30:60,
    pixels:Math.min(select(810000,1440000,2100000,8294400),ios?1600000:mobile?2100000:Infinity),
    dpr:mobile?1.5:2,
    samples:mobile||i<2?0:4,
    shadow:Math.min(select(512,1024,2048,3072),ios?1024:mobile?1536:Infinity),
    shadowRate:select(3,2,1,1)*rate, mirrorRate:select(4,2,1,1)*rate,
    mirror:Math.min(select(0,640,1104,1920),ios?640:mobile?848:Infinity),
    fog:[.2,.25,.33334,.5][post]*(mobile?.8:1),
    steps:Math.min([8,14,24,42][post],mobile?18:42),
    taps:Math.min([0,6,13,22][post],mobile?7:22),
    ssr:post>=2&&!mobile,contact:post>=2&&!mobile,
    bloom:mobile?(post>=2?1:0):[0,1,3,5][post],
    lod:select(.57,.77,1,1.3)*(stage>=4?.74:1)*(mobile?.88:1),
    rain:select(.24,.5,.82,1)*(mobile?.68:1),
    texture:Math.min(select(512,1024,2048,4096),mobile?1024:Infinity),
    streamMiB:Math.min(select(24,48,96,192),ios?40:mobile?64:Infinity),
    jobs:mobile?1:3
  });
}
export class AdaptiveQuality {
  constructor(info,mode='AUTO'){
    this.info=info;
    Object.assign(this,scoreDevice(info));
    this.automatic=this.tier;
    this.set(mode);
  }
  set(mode){
    if(!modes.includes(mode))throw Error('Unknown mode '+mode);
    this.mode=mode;
    this.tier=mode==='AUTO'?this.automatic:mode;
    this.stage=0;
    this.commit();
  }
  reset(){this.samples=[];this.elapsed=this.slow=this.fast=0}
  commit(){
    this.current=profile(this.tier,this.info.platform,this.stage);
    this.reset();
    this.onChange?.(this.current);
  }
  // Rolling two-second frame interval, plus sustained pressure / headroom.
  sample(ms,gpuMs=null){
    if(this.mode!=='AUTO'||!Number.isFinite(ms)||ms<=0)return;
    ms=Math.min(250,ms);
    this.samples.push(ms);this.elapsed+=ms;
    while(this.elapsed-this.samples[0]>=2000)this.elapsed-=this.samples.shift();
    if(this.elapsed<2000)return;
    const budget=1000/this.current.target,avg=this.elapsed/this.samples.length;
    this.slow=avg>budget*1.18||(gpuMs!=null&&gpuMs>budget*1.1)?this.slow+ms:0;
    // Chrome can pace a healthy 60 Hz surface at ~17.7 ms. Leave a gap
    // to the 1.18 overload threshold and still require sustained GPU slack.
    this.fast=avg<budget*1.09&&(gpuMs==null||gpuMs<budget*.82)?this.fast+ms:0;
    const i=tiers.indexOf(this.tier);
    if(this.slow>=2200){
      if(this.stage<4)this.stage++;
      else if(i>0){this.tier=tiers[i-1];this.stage=0}
      else return;
    }else if(this.fast>=10500){
      if(this.stage>0)this.stage--;
      else if(i<tiers.indexOf(this.automatic))this.tier=tiers[i+1];
      else return;
    }else return;
    this.commit();
  }
}
export function dimensions(p,w,h,dpr,max){
  w=Math.max(1,Math.floor(w)||1);h=Math.max(1,Math.floor(h)||1);
  const ratio=Math.min(max/w,max/h,p.dpr,Math.max(.5,dpr||1),Math.sqrt(p.pixels/(w*h)))*p.scale;
  return {width:Math.max(1,Math.floor(w*ratio)),height:Math.max(1,Math.floor(h*ratio)),ratio};
}
