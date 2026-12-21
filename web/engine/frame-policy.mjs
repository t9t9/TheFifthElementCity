// Frame deadlines use the display clock. Never feed skipped callbacks to
// the quality controller. Reset at focus changes and long interruptions.
export class FramePacer {
  reset(){this.next=0;this.hz=0}
  constructor(){this.reset()}
  accepts(now,hz){
    if(!hz){this.reset();return true}
    const step=1000/hz
    if(this.hz!==hz||now-this.next>=step*2){this.next=now;this.hz=hz}
    if(now+1<this.next)return false
    this.next+=step
    if(this.next<now)this.next=now+step
    return true
  }
}

// Keep adaptive decisions separate from the capabilities of the actual
// framebuffer. Only enable temporal HDR history on full desktop ULTRA.
export function renderPlan(q,caps,width,height){
  const desktop=q.os==='desktop',ultra=desktop&&q.tier==='ULTRA'&&q.stage<3
  const temporal=ultra&&caps.float&&caps.highp
  const reduced=q.os==='ios'||(q.os==='android'&&(!caps.highp||caps.limited))
  const compact=q.os!=='desktop'||q.tier==='PERF'
  return {
    ...q,temporal,
    samples:desktop&&caps.msaa&&q.samples&&width*height<=4200000?4:0,
    shadow:Math.min(q.shadow,caps.maxSize,reduced?1024:4096),
    ssr:q.ssr&&caps.highp,contact:q.contact&&caps.highp,
    mirror:Math.min(q.mirror,caps.maxSize,reduced?640:4096),
    fog:reduced?Math.min(q.fog,.265):q.fog,
    steps:reduced?Math.min(q.steps,14):q.steps,
    hz:desktop?0:q.target,
    propMiB:compact?(q.os==='ios'?15:20):q.tier==='ULTRA'?72:42,
    propPixels:compact?384:q.tier==='MEDIUM'?512:768,
    propDistance:compact?22:q.tier==='ULTRA'?38:31,
    compressed:!!(caps.astc||caps.bc7||caps.etc2),
    pcss:ultra,ambientSamples:q.taps>=20?6:q.taps>=10?4:0,
    indirect:ultra
  }
}
export function inspectGL(gl,info){
  const ext=k=>Boolean(gl.getExtension(k))
  const supports=(f,n)=>gl.getInternalformatParameter(gl.RENDERBUFFER,f,gl.SAMPLES)?.includes(n)
  const fp=ext('EXT_color_buffer_float')
  return {
    float:fp,highp:info.precision==='highp',limited:!!info.memory&&info.memory<=4,
    msaa:!!(fp&&supports(gl.RGBA16F,4)&&supports(gl.RGBA8,4)&&supports(gl.DEPTH_COMPONENT24,4)),
    astc:ext('WEBGL_compressed_texture_astc'),bc7:ext('EXT_texture_compression_bptc'),
    etc2:ext('WEBGL_compressed_texture_etc'),
    maxSize:Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
  }
}
export function attachmentBytes(d,fp){
  const color=(fp?8:4)+(d.mrt?4:0)
  return d.w*d.h*(color+(d.depth?4:0))*(1+(d.samples||0))
}
