import test from 'node:test'
import assert from 'node:assert/strict'
import {GENESIS, RPC} from './rpc.mjs'
import {validatorDirectory} from './validators.mjs'

const block={number:'0x120000',hash:'0x'+'ad'.repeat(32)}
const encode=(...numbers)=>'0x'+numbers.map(n=>BigInt(n).toString(16).padStart(64,'0')).join('')
const minimum=42000n*10n**18n
const record=(id,active,banned)=>[id,minimum+3n,0,4n,0,0,0,active,banned,0,4,0,0,0,0]
const list=(...rows)=>encode(32,rows.length,...rows.flat())
function fixture(change={}) {
  let headers=0
  function respond({method,params}) {
    if(method==='eth_chainId') return '0x107d'
    if(method==='eth_getBlockByNumber') {
      if(params[0]==='0x0') return {number:'0x0',hash:GENESIS}
      assert.equal(params[0],block.number)
      return {...block,timestamp:'0x111',hash:++headers>1 && change.reorg?GENESIS:block.hash}
    }
    assert.equal(method,'eth_call')
    const [{to,data},tag]=params
    assert.equal(tag,block.number)
    const clarke=to.startsWith('0x7136')
    const key=data.slice(2,10)
    if(key in change) return change[key]
    switch(key) {
      case '3ab76e9f':return encode(clarke?'0xa79da7c238905fd0f10298cd579b0733ad1b1d0e':'0x0192c6c9482251790965b7136352b26234d81d79')
      case '3e23a827':return encode(5,1,2,1,0,3,0,0,0,0,0,0,minimum,1543)
      case '31a6be8c':return encode(1,clarke?4:19,0,1,3,0,0,2,1,0,0,0,0,0)
      case '40ae63f6':
        assert.equal(data.slice(10),encode(0x111).slice(2))
        return list(2)
      case '7ee9bf3d':return list(record(1,1,0))
      case '0e7ba9ac':return list(record(2,0,1))
      case 'ffd41752':return list(record(2,0,1),record(3,0,0))
      default:assert.fail('Unexpected read')
    }
  }
  return {fetchImpl:async (url,options)=>{
    assert.equal(url,RPC)
    const requests=JSON.parse(options.body)
    assert.ok(requests.length<=5)
    const replies=requests.map(r=>({id:r.id,jsonrpc:'2.0',result:respond(r)}))
    return {ok:true,status:200,json:async()=>replies.reverse()}
  }}
}
test('validator directory preserves wei and deduplicates per deployment, excluding expired quarantine',async()=>{
  const rows=await validatorDirectory(block,fixture())
  assert.equal(rows.length,6)
  assert.equal(rows[0].network,'Clarke')
  assert.equal(rows[3].network,'Bradbury Phase 3')
  assert.equal(rows[0].epoch,4)
  assert.equal(rows[3].epoch,19)
  assert.equal(rows[0].self,String(minimum+3n))
  assert.equal(rows[0].minimum,String(minimum))
  assert.equal(rows[0].delegated,'4')
  assert.equal(rows[0].address,rows[3].address)
  assert.equal(rows[0].selectable,true)
  assert.equal(rows[1].banned,true)
  assert.equal(rows[1].quarantined,true)
  assert.equal(rows[2].quarantined,false)
})
test('validator directory rejects registry mismatch and block changes',async()=>{
  await assert.rejects(validatorDirectory(block,fixture({'3ab76e9f':encode(1)})),{code:'identity'})
  await assert.rejects(validatorDirectory(block,fixture({reorg:true})),{code:'inconsistent'})
})
test('validator directory rejects incomplete, conflicting or malformed results',async()=>{
  for(const change of [{'ffd41752':list()},{'0e7ba9ac':list(record(2,0,0))},
    {'7ee9bf3d':list(record(1,2,0))},{'40ae63f6':encode(32,2,2)}]) {
    await assert.rejects(validatorDirectory(block,fixture(change)),/validator/i)
  }
})
