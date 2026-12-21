import test from 'node:test'
import assert from 'node:assert/strict'
import {makePage} from './page.mjs'

const req={ox:17,oz:48,nx:-1,nz:0,seed:47,bays:16,sx:3.75,sy:4.28,
    span:30,brick:true,first:0,floors:19,c:0xff3311,bridges:[],lod:1}
test('facade level switches retain equipment and only add window trim',()=>{
    const coarse=makePage({...req,lod:0}),fine=makePage(req)
    assert.deepEqual(coarse.fixtures,fine.fixtures)
    assert.equal(coarse.pieces.length,0)
    assert.equal(fine.pieces.length,16*16*6*8)
    assert.ok(fine.fixtures.length>0)
    assert.ok(fine.fixtures.every(Number.isFinite))
    assert.ok(fine.pieces.every(Number.isFinite))
})
test('a partial page stops at the roof and stays within its streaming estimate',()=>{
    const end=makePage({...req,first:16})
    assert.equal(end.pieces.length,3*16*6*8)
    for(let i=1;i<end.pieces.length;i+=8)assert.ok(end.pieces[i]>16*req.sy&&end.pieces[i]<19*req.sy)
    for(let seed=0;seed<113;seed++){
        const {pieces,fixtures}=makePage({...req,bays:18,seed})
        assert.ok(fixtures.byteLength<=1024)
        assert.ok(fixtures.byteLength+pieces.byteLength<=70000)
    }
})
