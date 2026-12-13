import {CHAIN_ID, GENESIS, createClient} from './rpc.mjs'

// GenLayer networks f1f0c92ab7503eb127c1b55d8e300359a08a9242.
// StakingData.sol and interfaces/IGenLayerStaking.sol on each deployment.
const networks = [
  {network:'Clarke', data:'0x71363633a2e3a1f992999703a91190d623863859',
    staking:'0x711d111510af2bb35c3929b709677a1e9f8ffce2',
    registry:'0xa79da7c238905fd0f10298cd579b0733ad1b1d0e'},
  {network:'Bradbury Phase 3', data:'0x93c23bb63772868d536e7f4a46f8d947e0b9538c',
    staking:'0xce16862eaf10b97a0619bebb662991fb4a52e346',
    registry:'0x0192c6c9482251790965b7136352b26234d81d79'}
]
const pageSize = 20
const selectors = {
  addressManager:'3ab76e9f', getValidatorStats:'3e23a827',
  getSystemHealth:'31a6be8c', getUnavailableQuarantinedValidators:'40ae63f6',
  active:'7ee9bf3d', banned:'0e7ba9ac', quarantineRecords:'ffd41752'
}
const header = tag => ['eth_getBlockByNumber',[tag,false]]
const view = (to, tag, method, ...args) => ['eth_call',[{
  to, data:'0x' + selectors[method] + args.map(n=>BigInt(n).toString(16).padStart(64,'0')).join('')
},tag]]
const quantity = value => typeof value === 'string' && /^0x(?:0|[1-9a-f][a-f0-9]{0,15})$/i.test(value)

function check(condition, message = 'Invalid validator data', code = 'malformed') {
  if (!condition) throw Object.assign(new Error(message), {code})
}
function words(raw, size) {
  check(typeof raw === 'string' && /^0x[0-9a-f]+$/i.test(raw) && (raw.length-2)%64===0)
  check(size===undefined || raw.length===2+64*size)
  return raw.slice(2).match(/.{64}/g).map(w=>BigInt('0x'+w))
}
function address(word) {
  check(word>0n && word<2n**160n)
  return '0x' + word.toString(16).padStart(40,'0')
}
function array(raw, width, max) {
  const [offset, length, ...payload] = words(raw)
  check(offset===32n && length<=max && length*BigInt(width)===BigInt(payload.length))
  return Array.from({length:Number(length)}, (_,i)=>payload.slice(i*width,(i+1)*width))
}

async function deployment(batch, {network,data,staking}, {number:tag,timestamp}) {
  // StakingData.staking() returns the read model. Use the pinned Staking proxy
  // for the availability query and verify StakingData's registry separately.
  const [statsRaw, healthRaw, unavailable] = await batch([
    view(data,tag,'getValidatorStats'),view(data,tag,'getSystemHealth'),
    view(staking,tag,'getUnavailableQuarantinedValidators',timestamp)])
  const stats = words(statsRaw,14), health = words(healthRaw,14)
  const epoch = Number(health[1]), minimum = String(stats[12])
  check(Number.isSafeInteger(epoch) && stats[1]===health[3] && stats[5]===health[4]
    && stats[2]===health[7] && stats[3]===health[8], 'Inconsistent validator counts','inconsistent')
  const groups = [
    ['active', Number(stats[1]), Math.max(Number(stats[1]),Number(stats[5]))],
    ['banned', Number(stats[3]), Number(stats[3])],
    ['quarantineRecords', Number(stats[2]), Number(stats[2])]
  ]
  const pages = [], rows = new Map(), members = new Map()
  for (const [group,,limit] of groups) {
    check(limit <= 4096, 'Validator directory exceeds page budget')
    members.set(group,new Set())
    for(let start=0;start<limit;start+=pageSize) pages.push({group,start})
  }
  // Raw quarantine entries can outlive the restriction. Ask Staking which
  // addresses are unavailable for a transaction created at this block time.
  const excluded = new Set(array(unavailable,1,4096).map(([word])=>address(word)))
  for (let i=0; i<pages.length; i+=4) {
    const part=pages.slice(i,i+4)
    const replies=await batch(part.map(p=>view(data,tag,p.group,p.start,pageSize)))
    replies.forEach((raw,index)=>{
      const entries=members.get(part[index].group)
      for(const tuple of array(raw,15,pageSize)) {
        const addr=address(tuple[0])
        check(tuple[7]<=1n && tuple[8]<=1n)
        check(!entries.has(addr),'Repeated validator in page sequence','inconsistent')
        entries.add(addr)
        const row = {network,address:addr,self:String(tuple[1]),delegated:String(tuple[3]),
          minimum,epoch,selectable:tuple[7]===1n,banned:tuple[8]===1n,quarantined:excluded.has(addr)}
        const prior=rows.get(addr)
        check(!prior || (prior.self===row.self && prior.delegated===row.delegated &&
          prior.selectable===row.selectable && prior.banned===row.banned),
          'Conflicting validator records','inconsistent')
        rows.set(addr,row)
      }
    })
  }
  for(const [name,count] of groups) {
    check(members.get(name).size===count,'Incomplete validator list','inconsistent')
  }
  check([...excluded].every(id=>members.get('quarantineRecords').has(id)),
    'Incomplete quarantine records','inconsistent')
  return [...rows.values()]
}

/** Union of selectable, banned and listed quarantine records, scoped by deployment. */
export async function validatorDirectory(block, options) {
  check(quantity(block?.number) && typeof block.hash==='string' && /^0x[0-9a-f]{64}$/i.test(block.hash),
    'Invalid directory block','input')
  const {batch} = createClient(options)
  const tag=block.number, hash=block.hash.toLowerCase()
  const verify = h=>check(h?.number===tag && h.hash?.toLowerCase()===hash && quantity(h.timestamp),
    'Validator block changed','inconsistent')
  const [chain,genesis,anchor,...registries]=await batch([['eth_chainId',[]],header('0x0'),header(tag),
    ...networks.map(n=>view(n.data,tag,'addressManager'))])
  check(quantity(chain) && Number(chain)===CHAIN_ID && genesis?.number==='0x0' && genesis.hash===GENESIS,
    'Unexpected validator network','identity')
  verify(anchor)
  const rows=[]
  networks.forEach((n,i)=>check(address(words(registries[i],1)[0])===n.registry,
    'Unexpected validator registry','identity'))
  for(const network of networks) rows.push(...await deployment(batch,network,anchor))
  const [confirmed]=await batch([header(tag)])
  verify(confirmed)
  check(confirmed.timestamp===anchor.timestamp,'Validator block timestamp changed','inconsistent')
  return rows
}
