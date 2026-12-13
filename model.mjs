export const samples = {
  Clarke: '0x60f9eaf9b78d67eeb834716aa17bc39edf4e3b89536395261b70fc783a5b6da2',
  Bradbury: '0x6f58fd2514b2b21d451b9a0cf5fac6bd216da69d032b916ea799aeeca2708d75'
}
export function parseSearch(value) {
  const id = value.trim().toLowerCase().replace(/^#/, '')
  if (/^\d{1,16}$/.test(id) && Number.isSafeInteger(+id)) return 'block/'+Number(id)
  if (/^0x[0-9a-f]{40}$/.test(id)) return 'address/'+id
  if (/^0x[0-9a-f]{64}$/.test(id)) return 'lookup/'+id
  return null
}
export function route(hash) {
  const [kind, id, page, ...extra] = hash.replace(/^#/, '').split('/')
  if (extra.length) return null
  const height = k => k !== undefined && parseSearch(k) === 'block/'+k
  const valid = id && parseSearch(id)
  if ((kind==='' || kind==='home' || kind==='validators') && id===undefined) return {kind:kind||'home'}
  if (['blocks','transactions'].includes(kind) && page===undefined && (id===undefined || height(id))) return {kind, id}
  if (kind==='address' && valid==='address/'+id && (page===undefined || height(page))) return {kind,id,page}
  if (page!==undefined) return null
  if (kind==='block' && height(id)) return {kind,id}
  if (['lookup','block','tx','gen'].includes(kind) && valid==='lookup/'+id) return {kind,id}
  return null
}
export function units(value, places=18, tr=false) {
  if (value==null) return '—'
  const amount = BigInt(value)
  const scale = 10n**BigInt(places)
  const whole = (amount/scale).toLocaleString(tr?'tr-TR':'en-US')
  const part = (amount%scale).toString().padStart(places,'0').replace(/0+$/,'')
  return whole + (part ? (tr?',':'.') + part : '')
}
export function fee(receipt) {
  if (receipt?.gasUsed == null || receipt.effectiveGasPrice == null) return null
  return BigInt(receipt.gasUsed)*BigInt(receipt.effectiveGasPrice)
}
export const system = tx => Number(tx.type) === 106
export function activity(blocks, addr) {
  const list = []
  for (const block of blocks) {
    for (const tx of [...block.transactions].reverse()) {
      if (!addr || [tx.from,tx.to].some(x=>x?.toLowerCase()===addr.toLowerCase())) list.push({tx,block})
    }
  }
  return list
}
export function metrics(blocks) {
  const count = blocks.reduce((a,b)=>a+b.transactions.length,0)
  const elapsed=Number(blocks[0].timestamp)-Number(blocks.at(-1).timestamp)
  const systemCount=blocks.flatMap(b=>b.transactions).filter(system).length
  return {count,systemCount,interval:elapsed>0?elapsed/(blocks.length-1):null,
    tps:elapsed>0?(count-blocks.at(-1).transactions.length)/elapsed:null}
}
export function escape(value) {
  return String(value).replace(/[<>&"']/g,x=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[x]))
}
