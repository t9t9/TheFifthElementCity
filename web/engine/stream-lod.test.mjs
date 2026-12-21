import test from 'node:test'
import assert from 'node:assert/strict'
import {ChunkManager} from './stream.mjs'

test('a stationary view receives the final LOD after a cancelled page settles',async()=>{
    const loaded=[],disposed=[]
    const cache=new ChunkManager(async req=>{
        loaded.push(req.lod)
        return {bytes:1,show(){},dispose(){disposed.push(req.lod)}}
    },{budget:4,concurrency:1})
    const request=lod=>cache.update([{id:7,distance:1,lod,estimate:1}])
    request(0)
    request(1)
    request(2)
    await new Promise(resolve=>setImmediate(resolve))
    assert.deepEqual(loaded,[0,2])
    assert.deepEqual(disposed,[0])
    assert.equal(cache.items.get(7).lod,2)
    assert.equal(cache.busy,0)
    cache.dispose()
})
