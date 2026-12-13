// Optional live integration check. Connects only to the official public RPC.
import assert from 'node:assert/strict'
import {createClient} from './rpc.mjs'
import {samples,activity,metrics,fee} from './model.mjs'
import {decodeConsensus,lookupConsensus} from './consensus.mjs'
import {validatorDirectory} from './validators.mjs'

const client=createClient()
const references=[
  ['Clarke',samples.Clarke,1003340,'0x986b189dc25fc74fcf7be2ab954838955415a5e3930d4a231744c5b69dd2912e'],
  ['Bradbury Phase 3',samples.Bradbury,1003347,'0x5a2c02d676905b8d1129ee256f711f34baf0e064389b322cb0585a35e68b9509']
]
const blocks=await client.latest(10)
console.log('Latest height',Number(blocks[0].number),metrics(blocks))
for (const [deployment,hash,height,txId] of references) {
  const {tx,receipt,block}=await client.transaction(hash)
  assert.equal(Number(block.number),height)
  assert.ok(fee(receipt)>=0n)
  const full=await client.block(block.hash)
  assert.ok(activity([full],tx.from).some(x=>x.tx.hash===hash))
  const events=decodeConsensus(receipt).filter(e=>e.txId===txId&&e.deployment===deployment)
  assert.ok(events.length)
  if(deployment==='Clarke') assert.ok(events.some(x=>x.event==='TransactionStatusUpdated'&&x.previousStatus==='ACCEPTED'&&x.status==='FINALIZED'))
  const lifecycle=(await lookupConsensus(client,txId)).find(row=>row.deployment===deployment)
  assert.ok(lifecycle?.status)
  console.log(deployment, height, events.length, 'matched logs.', 'Stored status',lifecycle.status,'at block',lifecycle.block)
}
const entries=await validatorDirectory(blocks[0])
for(const [deployment] of references) {
  const group=entries.filter(v=>v.network===deployment)
  assert.ok(group.length)
  assert.equal(new Set(group.map(v=>v.address)).size,group.length)
  console.log(deployment,group.filter(v=>v.selectable).length,'of',group.length,'listed addresses selectable')
}
