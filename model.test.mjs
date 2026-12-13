import test from 'node:test'
import assert from 'node:assert/strict'
import {parseSearch,route,fee,units,metrics,activity,escape,system} from './model.mjs'

const addr='0x'+'cd'.repeat(20),hash='0x'+'a3'.repeat(32)
test('recognise blocks, addresses and ambiguous hashes',()=>{
  assert.equal(parseSearch(' #01003 '),'block/1003')
  assert.equal(parseSearch(addr.toUpperCase()),'address/'+addr)
  assert.equal(parseSearch(hash),'lookup/'+hash)
  for(const id of ['-1','1e3','1.4','9007199254740992','',hash+'3','0x','abc','javascript:alert(1)']) assert.equal(parseSearch(id),null)
})
test('reject extra paths, malformed hashes and unsafe HTML',()=>{
  assert.equal(route('#transactions/0').id,'0')
  assert.equal(route('#block/'+hash).id,hash)
  assert.equal(route('#address/'+addr+'/105').page,'105')
  for(const path of ['#address/','#/2','#gen/'+addr,'#tx/'+hash+'/3','#home/','#block/</a>','#blocks/-1']) assert.equal(route(path),null)
  assert.equal(escape('<script>"&'), '&lt;script&gt;&quot;&amp;')
})
test('retain full wei precision including tiny and large fees',()=>{
  assert.equal(units('0x1'),'0.000000000000000001')
  assert.equal(units(12345678901234567890123n,18,true),'12.345,678901234567890123')
  assert.equal(units(fee({gasUsed:'0x5208',effectiveGasPrice:'0x3b9aca00'})),'0.000021')
  assert.equal(fee(null),null)
  assert.equal(units(0n),'0')
})
test('compute TPS for a half-open time span, label system entries and avoid zero division',()=>{
  const b=[{timestamp:'0xa',transactions:[{type:'0x6a'},{to:addr}]},{timestamp:'0x5',transactions:[{from:addr}]}]
  assert.deepEqual(metrics(b),{count:3,systemCount:1,interval:5,tps:0.4})
  assert.equal(activity(b,addr).length,2)
  assert.ok(system(activity(b)[1].tx))
  assert.equal(metrics([b[0],b[0]]).tps,null)
  assert.equal(metrics([b[0]]).interval,null)
})
