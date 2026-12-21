import {chromium} from 'playwright-core'
import fs from 'node:fs'
const [id='test',mode='AUTO',kind='bench']=process.argv.slice(2)
const mobile=['ios','android'].includes(kind)
const dir='qa/'+id
fs.mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome',args:['--enable-gpu']})
try{
const page=await browser.newPage({viewport:mobile?{width:844,height:390}:{width:1920,height:1080},...(mobile?{hasTouch:true,isMobile:true,deviceScaleFactor:3,userAgent:kind==='ios'?'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15':'Mozilla/5.0 (Linux; Android 15) Chrome/134.0 Mobile'}:{})})
let errors=[]
page.on('pageerror',e=>errors.push(String(e)))
page.on('console',msg=>{if(['error','warning'].includes(msg.type())){console.log(msg.text().slice(0,2000));if(msg.type()==='error'&&!msg.text().includes('404'))errors.push(msg.text())}})
page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))errors.push(r.url())})
await page.addInitScript(mode=>localStorage.setItem('b90-quality',mode),mode)
if(kind==='loss')await page.addInitScript(()=>{
    if(window.GPUAdapter){
        const request=GPUAdapter.prototype.requestDevice
        GPUAdapter.prototype.requestDevice=async function(...args){
            const device=await request.apply(this,args)
            device.destroy()
            return device
        }
    }
    window.Worker=undefined
})
const start=Date.now()
await page.goto('http://127.0.0.1:18766/play/'+(kind==='bench'?'after?bench':kind==='cpu'?'?gpu=off':''),{waitUntil:'domcontentloaded'})
await page.locator('#load').waitFor({state:'hidden',timeout:30000})
console.log(browser.version(),'load',Date.now()-start)
await page.locator('#launch').waitFor()
if(kind!=='bench'){
 await page.locator('#launch').getByText('Start flight',{exact:true}).waitFor()
 await page.locator('.titleArt img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())))
 if(!await page.evaluate(()=>document.documentElement.lang==='en'&&document.querySelectorAll('.titleArt img').length===2))throw Error('English RTX menu missing')
 await page.screenshot({path:dir+'/menu.png'})
 await page.click('#manual')
 await page.locator('dialog').waitFor()
 await page.keyboard.press('Escape')
 await page.locator('dialog').waitFor({state:'hidden'})
 if(await page.locator('footer').isVisible())throw Error('help started flight')
 await page.locator('#launch').focus()
}
if(mobile)await page.tap('#launch')
else await page.keyboard.press('Enter')
await page.locator('#titleScreen').waitFor({state:'hidden'})

const snap=async name=>{await page.waitForTimeout(650);await page.screenshot({path:dir+'/'+name+'.png'})}
const info=async()=>page.evaluate(()=>{let c=document.querySelector('canvas'),gl=c.getContext('webgl2');return [c.width,c.height,gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),document.querySelector('#telemetry')?.textContent]})
if(kind==='bench'){
 await page.waitForFunction(()=>document.querySelector('#metrics')?.textContent,undefined,{timeout:18000})
 console.log(await page.locator('#metrics').textContent(),await info())
}else{
 if(kind==='stress'||kind==='loss'){
    await page.click('#graphics')
    for(const q of ['PERF','MEDIUM','HIGH','ULTRA','AUTO']){
        await page.getByRole('button',{name:q,exact:true}).and(page.locator('#tiers button')).click()
        await page.waitForFunction(q=>document.querySelector('#graphics').textContent.startsWith(q),q)
        await page.waitForTimeout(340)
    }
    await page.check('#motion');await page.check('#dof')
    await snap('panel')
    await page.click('#graphics')
    await page.evaluate(()=>{
        const gl=document.querySelector('canvas').getContext('webgl2')
        const ext=gl.getExtension('WEBGL_lose_context')
        ext.loseContext()
        setTimeout(()=>ext.restoreContext(),800)
    })
    await page.waitForFunction(()=>!document.querySelector('#load').hidden)
    await page.waitForFunction(()=>document.querySelector('#load').hidden)
    await page.waitForTimeout(900)
    await page.setViewportSize({width:1120,height:680})
    await snap('restored')
    await page.keyboard.press('Escape')
    await page.locator('dialog').waitFor()
    await page.click('#resume')
    await page.keyboard.down('Shift');await page.waitForTimeout(4200);await page.keyboard.up('Shift')
    await snap('through')
    await page.keyboard.press('r')
 }
 if(mobile){
    const b=await page.locator('[data-k=e]').boundingBox()
    const cdp=await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+10,y:b.y+10}]})
    await page.waitForFunction(()=>Number(document.querySelector('#alt').textContent)>302)
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await page.tap('#reset')
    await page.waitForFunction(()=>Number(document.querySelector('#alt').textContent)===300)
 }
 await snap('night')
 await page.click('#light');await snap('day')
 if(!mobile){
 await page.mouse.move(960,530);await page.mouse.down({button:'right'});await page.mouse.move(735,510,{steps:10});await page.mouse.up({button:'right'});await snap('side')
 await page.keyboard.press('r');await page.keyboard.down('w');await page.keyboard.down('e');await page.keyboard.down('Shift');await snap('flight')
 await page.keyboard.up('e');await page.keyboard.up('Shift');await page.keyboard.up('w')
 if(Number(await page.locator('#alt').textContent())<=300)throw Error('ascent')
 }
 await page.click('#help')
 await page.click('#hangar')
 await page.locator('#titleScreen').waitFor()
 await page.click('#launch')
 await page.locator('footer').waitFor()
 if(await page.locator('#alt').textContent()!=='300')throw Error('launch altitude')
 console.log(await info())
}
if(errors.length)throw Error(errors.join('\n').slice(0,800))
}finally{await browser.close()}
