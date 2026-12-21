import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AdaptiveQuality,profile,dimensions,scoreDevice,platform} from './quality.mjs';
import {RenderGraph} from './graph.mjs';
import {ChunkManager,occluded} from './stream.mjs';
import {clusters} from './volume.mjs';
import {unpack} from './instances.mjs';
import {textureLoader} from './textures.mjs';

const fast={renderer:'gpu',memory:8,width:1920,height:1080,dpr:1,meanMs:.1,sdMs:0,platform:'desktop'};
test('score includes variance, DPR, platform, software and memory hints',()=>{
  assert.equal(scoreDevice(fast).tier,'ULTRA');
  assert.equal(scoreDevice({...fast,renderer:'SwiftShader'}).tier,'PERF');
  assert.equal(scoreDevice({...fast,meanMs:2,sdMs:1,dpr:2,memory:8}).tier,'MEDIUM');
  assert.equal(scoreDevice({...fast,meanMs:2,sdMs:1,dpr:2,memory:4}).tier,'PERF');
  assert.equal(platform({userAgent:'Macintosh',maxTouchPoints:5}),'ios');
  assert.equal(platform({userAgent:'Android'}),'android');
  assert.equal(platform({userAgent:'Macintosh'}),'desktop');
});
test('mobile budgets clamp DPR, rain, CSM, MSAA and bloom',()=>{
  const ios=profile('ULTRA','ios');
  assert.equal(ios.shadow,1024);assert.equal(ios.bloom,1);assert.equal(ios.samples,0);
  assert.ok(ios.rain<1);assert.ok(!ios.ssr);
  const {width,height}=dimensions(ios,1920,1080,3,4096);
  assert.ok(width*height<=ios.pixels);
  assert.equal(dimensions(ios,0,0,0,1).width,1);
  assert.equal(profile('PERF','android').target,30);
});
test('AUTO sustained pressure, ordered controls, cooldown, manual and return',()=>{
  const q=new AdaptiveQuality(fast);
  const feed=(n,ms,gpu)=>{for(let i=0;i<n;i++)q.sample(ms,gpu)};
  feed(80,30);assert.equal(q.stage,0);
  feed(65,30);assert.equal(q.stage,1);assert.ok(q.current.scale<1);
  feed(145,30);assert.equal(q.current.shadowRate,2);
  feed(145,30);assert.equal(q.current.bloom,0);
  feed(145,30);assert.ok(q.current.lod<1);
  feed(145,30);assert.equal(q.tier,'HIGH');
  feed(850,16,16);assert.equal(q.tier,'HIGH');
  feed(850,16,9);assert.equal(q.tier,'ULTRA');
  q.set('MEDIUM');feed(1000,50);assert.equal(q.tier,'MEDIUM');assert.equal(q.stage,0);
  q.set('AUTO');assert.equal(q.tier,'ULTRA');
});
test('AUTO recovers on a paced 56 Hz surface only after sustained headroom',()=>{
  const q=new AdaptiveQuality(fast);
  const feed=(n,ms,gpu)=>{for(let i=0;i<n;i++)q.sample(ms,gpu)};
  feed(145,30,20);assert.equal(q.stage,1);
  feed(800,18.6,7);assert.equal(q.stage,1);
  feed(800,17.7,15.1);assert.equal(q.stage,1);
  feed(450,17.7,7);assert.equal(q.stage,1);
  feed(200,17.7,7);assert.equal(q.stage,0);
});
test('DAG prunes, rejects invalid dependencies, reuses non-overlapping targets and disposes once',()=>{
  let n=0,freed=0;const calls=[];
  const g=new RenderGraph(()=>({id:++n,dispose(){freed++}}));
  const pass=(name,inputs)=>g.pass(name,inputs,{w:12},(out,refs)=>{
    assert.ok(!refs.includes(out));calls.push(name+out.id);
  });
  pass('c',['b']);pass('dead',[]);pass('b',['a']);pass('a',[]);
  g.pass('screen',['c'],null,()=>{}).compile('screen').render();
  assert.deepEqual(calls,['a1','b2','c1']);g.dispose();assert.equal(freed,2);
  pass('x',['y']);pass('y',['x']);
  assert.throws(()=>g.compile('x'),/Cycle/);
  assert.throws(()=>g.compile('missing'),/Missing/);
});
test('one occluder must cover the entire box and be in front',()=>{
  const eye={x:0,y:0,z:0};
  const box=(z,w)=>({min:{x:-w,y:-w,z},max:{x:w,y:w,z:z+1}});
  assert.ok(occluded(eye,box(8,1),box(2,2)));
  assert.ok(!occluded(eye,box(8,1),box(2,.1)));
  assert.ok(!occluded(eye,box(8,1),box(11,2)));
  assert.ok(!occluded(eye,box(8,1),box(-.5,2)));
});
test('worker record filtering and light brick boundaries',()=>{
  const a=new Float32Array(38);a[0]=.1;a[19]=4;
  assert.equal(unpack(a,0).colors.length,6);assert.equal(unpack(a,2).matrices.length,16);
  assert.throws(()=>unpack(a.slice(1),1));
  const t=clusters([8,1,1,1,1,0,0,0],16,4,8);
  assert.deepEqual(Array.from(t),[3,4,5,0,0]);
});
const wait=()=>new Promise(resolve=>setImmediate(resolve));
const req=(id,lod=0)=>({id,distance:1,lod,estimate:4});
test('chunk queue enforces concurrency and LRU, discards stale completions',async()=>{
  const released=[],pending=[];
  const cache=new ChunkManager(({id})=>new Promise(resolve=>{
    pending.push(()=>resolve({bytes:4,show(){},dispose(){released.push(id)}}));
  }),{budget:8,concurrency:1});
  cache.update([req('a'),req('b')]);await wait();
  assert.equal(pending.length,1);cache.update([req('b')]);pending.shift()();await wait();
  assert.deepEqual(released,['a']);pending.shift()();await wait();
  cache.update([req('c')]);await wait();pending.shift()();await wait();
  cache.update([req('d'),req('c')]);await wait();pending.shift()();await wait();
  assert.deepEqual(released,['a','b']);assert.equal(cache.bytes,8);
  cache.dispose();assert.equal(cache.bytes,0);
});
test('KTX2 transcoder capability failure uses fallback and respects cancellation',async()=>{
  const loader=textureLoader({},{makeKTX2(){throw Error('no codec')},transcoderPath:'/basis/'});
  const abort=new AbortController(),input={ktx2:'a.ktx2',fallback:()=>42};
  assert.equal(await loader.load(input,abort.signal),42);
  abort.abort();await assert.rejects(loader.load(input,abort.signal),{name:'AbortError'});
});
