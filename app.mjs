import {createClient} from './rpc.mjs'
import {lookupConsensus, decodeConsensus} from './consensus.mjs'
import {validatorDirectory} from './validators.mjs'
import {samples, parseSearch, route, units, fee, system, activity, metrics, escape as e} from './model.mjs'

const $ = id => document.getElementById(id)
const client = createClient()
const tr = new URLSearchParams(location.search).get('lang')==='tr'
const t = (en,turkish) => tr ? turkish : en
const lang = t('en-US','tr-TR')
const fmt = v => v == null ? '—' : BigInt(v).toLocaleString(lang)
const round = n => n==null ? '—' : n.toLocaleString(lang,{maximumFractionDigits:2})
const gen = wei => wei==null?'—':units(wei,18,tr)+' GEN'
const date = sec => !Number(sec)?'—':new Date(1000*Number(sec)).toLocaleString(lang,{dateStyle:'medium',timeStyle:'medium',timeZone:'UTC'})+' UTC'
const labels = {home:t('Overview','Genel bakış'),blocks:t('Blocks','Bloklar'),transactions:t('Transactions','İşlemler'),validators:t('Validators','Doğrulayıcılar'),
 block:t('Block','Blok'),tx:t('L2 transaction','L2 işlemi'),gen:t('GenLayer transaction','GenLayer işlemi'),address:t('Address','Adres'),lookup:t('Search','Arama')}
const shapes = {
 search:'M16 16l5 5M18 10A8 8 0 1 0 2 10a8 8 0 1 0 16 0',
 block:'M12 2 3 7v10l9 5 9-5V7L12 2zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
 tx:'M3 7h17l-4-4m5 14H4l4 4',
 pulse:'M2 12h4l4-9 4 18 4-9h4',clock:'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M12 7v5l3 2',
 copy:'M9 8h11v13H9zM15 5V3H4v13h2',
 refresh:'M21 4v6h-6M3 20v-6h6M4 9a8.6 8.6 0 0 1 16-1l1 2M3 14l1 2a8.6 8.6 0 0 0 16-1',
 arrow:'M4 12h16m-6-6 6 6-6 6',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
 layers:'M2 7l10-5 10 5-10 5L2 7ZM2 12l10 5 10-5M2 17l10 5 10-5'
}
const icon = k => `<svg width="19" height="19" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${shapes[k]}"/></svg>`
const link = (path,html,cls='') => `<a class="${cls}" href="#${e(path)}">${html}</a>`
const tag = (s,cls='') => `<span class="tag ${cls}">${e(s)}</span>`
const short = id => id.slice(0,8)+'…'+id.slice(-5)
const windowAt = n => n==null ? "" : "/"+Number(n)
const addr = (id,n) => id ? link('address/'+id.toLowerCase()+windowAt(n),e(short(id)),'mono') : t('Contract creation','Sözleşme oluşturma')
const blockLink = height => link('block/'+Number(height),'#'+fmt(height),'mono')
const copy = value => `<button class="copy" data-copy="${e(value)}" title="${t('Copy','Kopyala')}" aria-label="${t('Copy','Kopyala')}">${icon('copy')}</button>`
const full = (id,kind,n) => id ? `<span class="full mono">${kind?link(kind+'/'+id.toLowerCase()+windowAt(n),e(id)):e(id)}${copy(id)}</span>`:'—'
const scan = (type,id) => `<a class="soft" href="https://scan.testnet-chain.genlayer.com/${type}/${e(id)}" target="_blank" rel="noopener noreferrer">Blockscout ↗</a>`
const age = sec => {
  if (!Number(sec)) return '—'
  const n = Math.max(0,Math.floor(Date.now()/1000-Number(sec)))
  const a = n<60?[n,'s','sn']:n<3600?[Math.floor(n/60),'m','dk']:n<86400?[Math.floor(n/3600),'h','sa']:[Math.floor(n/86400),'d','g']
  return `<time title="${date(sec)}">${a[0]}${t(a[1]+' ago',' '+a[2]+' önce')}</time>`
}
const panel = (title,body,right='',extra='') => `<section class="panel ${extra}"><div class="cap spread"><h2>${title}</h2>${right}</div>${body}</section>`
const rows = details => '<dl>'+details.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')+'</dl>'
const empty = text => `<p class="empty">${text}</p>`
const table = (headers,body) => `<div class="scroll" tabindex="0"><table><thead><tr>${headers.map(x=>'<th>'+x+'</th>').join('')}</tr></thead><tbody>${body.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`
const note = text => `<p class="hint">${text}</p>`
const raw = (title,obj) => `<details><summary>${title}</summary><pre>${e(JSON.stringify(obj,null,2))}</pre></details>`
const numTx = n => fmt(n)+t(n===1?' tx':' tx',' işlem')
const txType = tx => system(tx)? t('System','Sistem'):!tx.to?t('Deploy','Kurulum'):tx.input==='0x'?t('Transfer','Transfer'):t('Contract call','Sözleşme çağrısı')
let record, current, request=0, busy=false, toastTimer, activeFilter='all', cachedDirectory
function toast(text) {
  $('notice').textContent = text
  clearTimeout(toastTimer)
  toastTimer = setTimeout(()=>$('notice').textContent='',2500)
}
function setup() {
  document.documentElement.lang=t('en','tr')
  if(location.hostname!=='eser07.github.io') $('source')?.remove()
  $('language').textContent=t('TR','EN')
  $('language').title=t('Türkçe','English')
  $('language').onclick=()=>location.search='?lang='+t('tr','en')
  $('network').textContent=t('ROLLUP  /  CHAIN 4221','ROLLUP  /  ZİNCİR 4221')
  $('glass').innerHTML=icon('search')
  $('query').placeholder=t('Block, transaction hash, GenLayer ID or address','Blok, işlem hash’i, GenLayer kimliği veya adres')
  $('query').setAttribute('aria-label',$('query').placeholder)
  const phone=matchMedia('(max-width:540px)')
  function sizePrompt(){ $('query').placeholder=phone.matches?t('Block, hash, ID or address','Blok, hash, kimlik veya adres'):$('query').getAttribute('aria-label') }
  phone.onchange=sizePrompt
  sizePrompt()
  $('go').innerHTML=`<span>${t('Search','Ara')}</span>${icon('arrow')}`
  $('go').setAttribute('aria-label',t('Search','Ara'))
  $('examples').innerHTML=t('Try','Örnek')+' '+Object.entries(samples).map(([k,id])=>link('tx/'+id,k+' '+t('receipt','makbuzu')+' ↗')).join(' ')+link('block/1003340',t('Block','Blok')+' #1003340')
  $('foot').textContent=t('Independent testnet explorer · Read-only · Public RPC','Bağımsız test ağı gezgini · Salt okunur · Herkese açık RPC')
  $('docs').textContent=t('Network docs','Ağ belgeleri')+' ↗'
  $('search').onsubmit=ev=>{
    ev.preventDefault()
    const target=parseSearch($('query').value)
    if(!target) {
      warn(t('Use a decimal block height, a 0x address (40 hex digits), or a 0x hash or ID (64 hex digits).','Blok numarası, 0x ile başlayan 40 haneli adres veya 64 haneli hash ya da kimlik girin.'))
      $('query').focus()
      return
    }
    $('query').value=''
    if(location.hash==='#'+target) load()
    else location.hash=target
  }
  document.addEventListener('click',async ev=>{
    const b=ev.target.closest('button')
    if(!b) return
    if (b.dataset.copy) {
      try { await navigator.clipboard.writeText(b.dataset.copy); toast(t('Copied','Kopyalandı')) }
      catch { toast(t('Clipboard unavailable. Select the text to copy.','Panoya erişilemedi. Metni seçip kopyalayın.')) }
    }
    if(b.dataset.filter && current) {
      activeFilter=b.dataset.filter
      render()
    }
    if(b.id==='reload'||b.id==='retry') load(true)
    if(b.id==='download' && record) {
      const url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}))
      const a=document.createElement('a')
      a.href=url; a.download='genlayer-'+current.kind+'.json'; a.click()
      setTimeout(()=>URL.revokeObjectURL(url),1000)
    }
  })
}
function warn(s) {
  $('warning').textContent=s
  $('warning').hidden=!s
}
function nav(kind) {
  const section=({block:'blocks',tx:'transactions',gen:'transactions',lookup:'transactions'})[kind]||kind
  $('nav').innerHTML=['home','blocks','transactions','validators'].map(k=>link(k,labels[k],k===section?'active':'')).join('')
  $('hero').classList.toggle('compact',kind!=='home')
}
function stat(k,label,value,sub) {
  return `<div class="stat"><span class="symbol">${icon(k)}</span><div><span>${label}</span><b>${value}</b><small>${sub}</small></div></div>`
}
function home(blocks) {
  const {count,systemCount,interval,tps}=metrics(blocks)
  const n=blocks.length, recent=t('Last '+n+' blocks','Son '+n+' blok')
  const stats=stat('block',t('Latest block','Son blok'),blockLink(blocks[0].number),age(blocks[0].timestamp))+
    stat('tx',labels.transactions,fmt(count),fmt(systemCount)+t(' system · ',' sistem · ')+recent)+
    stat('clock',t('Avg. block time','Ort. blok süresi'),round(interval)+t(' s',' sn'),recent)+
    stat('pulse',t('L2 throughput','L2 işlem hızı'),round(tps)+' TPS',t('Includes system tx','Sistem işlemleri dahil'))
  const all = k=>link(k,t('View all','Tümü')+icon('arrow'),'more')
  const blist=blocks.slice(0,6).map(b=>`<div class="entry"><span class="symbol">${icon('block')}</span><div class="stack">${blockLink(b.number)}<small>${age(b.timestamp)}</small></div><div class="end"><b>${numTx(b.transactions.length)}</b><small>${fmt(b.gasUsed)} gas</small></div></div>`).join('')
  const txlist=activity(blocks).filter(({tx})=>!system(tx)).slice(0,6).map(({tx,block})=>`<div class="entry"><span class="symbol">${icon('tx')}</span><div class="stack">${link('tx/'+tx.hash,e(short(tx.hash)),'mono')}<small>${addr(tx.from,block.number)} → ${addr(tx.to,block.number)}</small></div><div class="end">${tag(txType(tx),tx.input==='0x'?'blue':'')}<small>${age(block.timestamp)}</small></div></div>`).join('')
  return `<section class="stats">${stats}</section><div class="pair">${panel(t('Latest blocks','Son bloklar'),blist,all('blocks'))}${panel(t('Latest transactions','Son işlemler'),txlist||empty(t('Only system transactions in this window.','Bu aralıkta yalnızca sistem işlemleri var.')),all('transactions'))}</div>${note(t('The latest transactions preview excludes system type 0x6a. Open Transactions to see every entry.','Son işlemler önizlemesi 0x6a sistem işlemlerini dışarıda bırakır. Tüm kayıtlar için İşlemler’i açın.'))}`
}
function pager(blocks,path,anchored) {
  const h=Number(blocks[0].number),low=Number(blocks.at(-1).number)
  const newest=path.replace(/\/$/,'')
  return `<div class="pager">${low>0?link(path+(low-1),'← '+t('Older','Önceki'),'soft'):''}<small>${fmt(low)} – ${fmt(h)}</small>${anchored?link(newest,t('Latest','En yeni')+' ↑','soft'):''}</div>`
}
function filters(values) {
  return '<div class="filters">'+Object.entries(values).map(([k,s])=>`<button data-filter="${k}" aria-pressed="${k===activeFilter}">${s}</button>`).join('')+'</div>'
}
function historyList(blocks,address) {
  const all=activity(blocks,address)
  const list=all.filter(({tx})=>activeFilter==='all'||system(tx)===(activeFilter==='system'))
  return panel(labels.transactions+' · '+fmt(list.length),list.length?table([t('L2 hash','L2 hash’i'),labels.block,t('Type','Tür'),t('From','Gönderen'),t('To','Alıcı'),t('Value','Tutar'),t('Time','Zaman')],
  list.map(({tx,block})=>[link('tx/'+tx.hash,e(short(tx.hash)),'mono'),blockLink(block.number),tag(txType(tx),system(tx)?'gray':''),addr(tx.from,block.number),addr(tx.to,block.number),gen(tx.value),age(block.timestamp)])):
  empty(t('No matching transactions in these blocks. Try an earlier range.','Bu bloklarda eşleşme yok. Önceki aralığı deneyin.')),
  filters({all:t('All','Tümü'),normal:t('Non-system','Sistem dışı'),system:t('System','Sistem')}))
}
function blockTable(blocks) {
  return panel(labels.blocks,table([labels.block,t('Block hash','Blok hash’i'),'UTC',labels.transactions,t('Gas used','Kullanılan gas'),t('Size','Boyut')],
    blocks.map(b=>[blockLink(b.number),link('block/'+b.hash,e(short(b.hash)),'mono'),date(b.timestamp),fmt(b.transactions.length),fmt(b.gasUsed),fmt(b.size)+' B'])))
}
function blockView(b) {
  const height=Number(b.number)
  return panel(labels.block+' #'+fmt(height),rows([
    [t('Timestamp','Zaman'),date(b.timestamp)],['Hash',full(b.hash)],[t('Parent','Üst blok'),height?full(b.parentHash,'block'):'—'],
    [labels.transactions,numTx(b.transactions.length)],[t('Gas used','Kullanılan gas'),fmt(b.gasUsed)],[t('Gas limit','Gas sınırı'),fmt(b.gasLimit)],
    [t('Base fee','Taban ücret'),units(b.baseFeePerGas,9,tr)+' Gwei'],[t('Size','Boyut'),fmt(b.size)+' B'],[t('State root','Durum kökü'),full(b.stateRoot)]
  ]),scan('block',height))+
  `<div class="pager">${height?link('block/'+(height-1),'← '+fmt(height-1),'soft'):''}${link('blocks',labels.blocks,'soft')}${link('block/'+(height+1),fmt(height+1)+' →','soft')}</div>`+historyList([b])
}
function txView({tx,receipt:r,block:b,events}) {
  const status=!r?tag(t('Pending','Bekliyor'),'gray'):Number(r.status)===1?tag(t('Success','Başarılı')):Number(r.status)===0?tag(t('Reverted','Geri alındı'),'red'):tag('—','gray')
  const intro=panel(t('Rollup receipt','Rollup makbuzu'),rows([
    [t('L2 status','L2 durumu'),status+' '+tag(txType(tx),'gray')],['Hash',full(tx.hash)],
    [labels.block,b?blockLink(b.number)+' · '+date(b.timestamp):'—'],
    [t('From','Gönderen'),full(tx.from,'address',b?.number)],[t('To','Alıcı'),tx.to?full(tx.to,'address',b?.number):t('Contract creation','Sözleşme oluşturma')],
    ...(r?.contractAddress?[[t('New contract','Yeni sözleşme'),full(r.contractAddress,'address')]]:[]),
    [t('Value','Tutar'),gen(tx.value)],[t('L2 fee','L2 ücreti'),gen(fee(r))],
    [t('Gas used / limit','Gas kullanımı / sınırı'),fmt(r?.gasUsed)+' / '+fmt(tx.gas)],
    [t('Effective gas price','Gerçekleşen gas fiyatı'),r?.effectiveGasPrice==null?'—':units(r.effectiveGasPrice,9,tr)+' Gwei'],
    ['Nonce',fmt(tx.nonce)],[t('Input prefix','Girdi öneki'),tx.input?.length>=10?e(tx.input.slice(0,10)):'—']
  ]),scan('tx',tx.hash))
  const content=events.map(x=>`<div class="event"><div class="spread"><b>${e(x.event)}</b>${tag(x.deployment,'blue')}</div>
  <p>Log #${x.logIndex} ${x.previousStatus?e(x.previousStatus)+' → ':''}${x.status?tag(x.status):''}</p>
  <small>${t('GenLayer ID · Open lifecycle','GenLayer kimliği · İşlem sürecini aç')}</small>${full(x.txId,'gen')}</div>`).join('')
  const decoded=r?panel(t('GenLayer events','GenLayer olayları'),note(t('These events belong to this receipt. Open an ID to check its latest consensus state.','Olaylar bu makbuza aittir. Güncel konsensüs durumunu görmek için kimliğe tıklayın.'))+
    (content||empty(t('No supported consensus events in this receipt.','Bu makbuzda desteklenen konsensüs olayı yok.'))),tag(events.length+' / '+r.logs.length+' logs','gray')):''
  return intro+decoded+panel(t('Raw data','Ham veri'),raw(t('Transaction input','İşlem girdisi'),tx.input)+(r?raw(t('Receipt and logs','Makbuz ve olaylar'),r):''))
}
function lifecycle(list) {
  return list.map(o=>panel(e(o.deployment),rows([
    [t('GenLayer ID','GenLayer kimliği'),full(o.txId)],[t('Read at','Okunan blok'),blockLink(o.block)],
    [t('Stored status','Kayıtlı durum'),tag(o.status??'—')],[t('Projected status','Öngörülen durum'),tag(o.projectedStatus??'—','blue')],
    [t('Latest decision','Son karar'),o.decisionId==null?'—':'#'+e(o.decisionId)+' · '+e(o.decisionStatus??'—')+' · '+(o.decisionActive?t('active','etkin'):t('inactive','etkin değil'))],
    [t('Decision recorded','Karar zamanı'),date(o.decisionAt)],[t('Appeal deadline','İtiraz süresi sonu'),date(o.appealDeadline)],
    [t('Result hash','Sonuç hash’i'),full(o.resultHash)]
  ])+note(t('The projection is evaluated at the block timestamp. It can differ from the status already stored on-chain.','Öngörü blok zamanına göre hesaplanır. Zincire kaydedilmiş durumdan farklı olabilir.')))).join('')
}
function statusTags(v){
  return [v.selectable?tag(t('Selectable','Seçilebilir')):tag(t('Not selectable','Seçilemiyor'),'gray'),v.banned?tag(t('Banned','Yasaklı'),'red'):'',v.quarantined?tag(t('Quarantined','Karantinada'),'red'):''].join(' ')
}
function validators({head,entries}) {
  const rowset=entries.filter(v=>activeFilter==='all'||(activeFilter==='off'?!v.selectable:v.network===activeFilter))
  const counts=['Clarke','Bradbury Phase 3'].map(n=>{
    const l=entries.filter(v=>v.network===n)
    return e(n)+' · '+l.filter(v=>v.selectable).length+'/'+l.length+' '+t('selectable','seçilebilir')
  })
  return panel(t('Validator directory','Doğrulayıcı dizini'),
    note(counts.join(' &nbsp; | &nbsp; ')+' &nbsp; · &nbsp; '+blockLink(head.number))+
    `<div class="find"><input type="search" id="find" placeholder="${t('Filter by address','Adrese göre filtrele')}" aria-label="${t('Filter validators','Doğrulayıcı ara')}"><span id="found">${rowset.length}</span></div>`+
    table([labels.address,t('Deployment','Ağ'),t('Epoch','Dönem'),t('Selection','Seçim'),t('Self-stake','Öz stake'),t('Delegated','Delegasyon')],
      rowset.map(v=>[`<span data-id="${e(v.address)}">${addr(v.address)}${copy(v.address)}</span>`,e(v.network),fmt(v.epoch),statusTags(v),gen(v.self)+(BigInt(v.self)<BigInt(v.minimum)?'<br>'+tag(t('Below minimum','Eşiğin altında'),'red'):''),gen(v.delegated)])),
    filters({all:t('All','Tümü'),Clarke:'Clarke','Bradbury Phase 3':'Bradbury',off:t('Unavailable','Seçilemiyor')}))+
    note(t('Unique addresses per deployment across the selectable, ban and quarantine lists. Effective quarantine is checked at the block timestamp. Restrictions can overlap.','Her ağdaki seçim, yasak ve karantina listeleri adres bazında birleştirilir. Etkin karantina blok zamanında kontrol edilir. Kısıtlamalar çakışabilir.'))
}
function addressView({id,info,blocks}) {
  const vrows=cachedDirectory?.entries.filter(v=>v.address===id)||[]
  return panel(labels.address,rows([
    [labels.address,full(id)],[t('Balance','Bakiye'),gen(info.balance)],['Nonce',fmt(info.nonce)],
    [t('Code','Kod'),fmt((info.code.length-2)/2)+' B'],[t('State at','Durum bloğu'),blockLink(info.block)],
    ...vrows.map(v=>[e(v.network)+' · '+blockLink(cachedDirectory.head.number),statusTags(v)+' · '+t('Self-stake','Öz stake')+' '+gen(v.self)+' / '+gen(v.minimum)])
  ]),scan('address',id))+note(t('Direct from/to matches in the displayed block window. Use Older to scan earlier blocks.','Gösterilen blok aralığında doğrudan gelen ve giden işlemler. Daha eski bloklar için Önceki’yi seçin.'))+
  (blocks.length?historyList(blocks,id)+pager(blocks,'address/'+id+'/',current.page!==undefined):empty(t('Range unavailable','Blok aralığı bulunamadı')))
}
async function read(r) {
  const {id,kind,page}=r
  if (kind==='home') return client.latest(10)
  if (['blocks','transactions'].includes(kind)) {
    const blocks=id===undefined?await client.latest(10):await client.page(id,10)
    return blocks.length?blocks:null
  }
  if (kind==='validators') {
    const [head]=await client.latest(1)
    const entries=await validatorDirectory(head)
    return {head,entries}
  }
  if (kind==='address') {
    const info=await client.address(id)
    return {id,info,blocks:await client.page(page??Number(info.block),10)}
  }
  if (kind==='lookup'||kind==='tx') {
    const found=await client.transaction(id)
    if (found) {
      r.kind='tx'
      return {...found,events:found.receipt?decodeConsensus(found.receipt):[]}
    }
    if (kind==='tx') return null
  }
  if (kind==='lookup'||kind==='block') {
    const found=await client.block(id)
    if(found) {r.kind='block';return found}
    if(kind==='block') return null
  }
  const list=await lookupConsensus(client,id)
  if (!list.length) return null
  r.kind='gen'
  return list
}
function render() {
  const {kind,id}=current
  nav(kind)
  const screens={
    home:()=>home(record),
    block:()=>blockView(record),
    tx:()=>txView(record),
    gen:()=>lifecycle(record),
    address:()=>addressView(record),
    validators:()=>validators(record),
    blocks:()=>blockTable(record)+pager(record,'blocks/',id!==undefined),
    transactions:()=>historyList(record)+pager(record,'transactions/',id!==undefined)
  }
  $('screen').innerHTML=screens[kind]()
  if($('find')) $('find').oninput=ev=>{
    const query=ev.target.value.trim().toLowerCase()
    let count=0
    for(const item of document.querySelectorAll('[data-id]')) {
      const match=item.dataset.id.includes(query)
      item.closest('tr').hidden=!match
      if(match) count++
    }
    $('found').textContent=fmt(count)
  }
}
function toolsBar(kind,status,hasData) {
  $('bar').innerHTML=`<div class="crumb">${kind==='home'?'<b>'+t('Network activity','Ağ etkinliği')+'</b>':link('home',labels.home)+' / <b>'+labels[kind]+'</b>'}</div><div class="controls"><small>${status}</small>${hasData?' <button id="download" title="'+t('Download JSON','JSON indir')+'">'+icon('download')+' JSON</button>':''}<button id="reload" title="${t('Refresh','Yenile')}" aria-label="${t('Refresh','Yenile')}" ${busy?'disabled':''}>${icon('refresh')}</button></div>`
}
async function load(refresh=false) {
  const ticket=++request
  const input=route(location.hash)
  const kind=input?.kind??'lookup'
  if(!refresh) {
    scrollTo(0,0)
    activeFilter='all'
    current=record=null
    nav(kind)
  }
  busy=true
  warn('')
  $('screen').setAttribute('aria-busy','true')
  const waiting=t('Reading testnet…','Test ağı okunuyor…')
  toolsBar(kind,waiting,false)
  if(!record) $('screen').innerHTML=`<div class="waiting" role="status"><span></span>${waiting}</div>`
  try {
    const result=input?await read(input):null
    if(ticket!==request) return
    if(!result) throw Object.assign(Error(),{code:input?'missing':'input'})
    current=input
    record=result
    if(input.kind==='validators') cachedDirectory=record
    if(kind==='lookup') history.replaceState(null,'','#'+input.kind+'/'+input.id)
    document.title=labels[input.kind]+' · GenLayer Explorer'
    render()
    busy=false
    const live=input.kind==='home'
    const stale=live&&Date.now()/1000-Number(record[0].timestamp)>600
    const tm=new Date().toLocaleTimeString(lang,{hour12:false})
    const state=live&&!stale?t('Live','Canlı'):t('Read','Okundu')
    toolsBar(input.kind,state+' · '+tm,true)
    if(stale) warn(t('The latest block is more than 10 minutes old.','En yeni blok 10 dakikadan eski.'))
  } catch(error) {
    if(ticket!==request) return
    busy=false
    const text=({
      missing:t('No matching result on this testnet.','Bu test ağında eşleşen kayıt bulunamadı.'),
      input:t('Invalid search or link.','Geçersiz arama veya bağlantı.'),
      inconsistent:t('The block or receipt changed. Refresh to recheck.','Blok veya makbuz değişti. Yenileyerek tekrar kontrol edin.'),
      identity:t('Network identity mismatch. Data rejected.','Ağ kimliği uyuşmuyor. Veri reddedildi.'),
      rate:t('Public RPC rate limit reached. Retry shortly.','RPC sorgu sınırına ulaşıldı. Biraz sonra tekrar deneyin.'),
      malformed:t('The public RPC returned invalid data.','Herkese açık RPC geçersiz veri döndürdü.')
    })[error.code]??t('The testnet read failed. Try again.','Test ağı okunamadı. Tekrar deneyin.')
    toolsBar(current?.kind??kind,'',false)
    if(record&&refresh) warn(text+' '+t('Showing the previous read.','Önceki sonuç gösteriliyor.'))
    else {
      record=current=null
      $('screen').innerHTML=`<div class="empty panel" role="alert"><p>${text}</p><button id="retry" class="soft">${t('Retry','Yeniden dene')}</button> ${link('home',labels.home,'outline')}</div>`
    }
  } finally {
    if(ticket===request) $('screen').setAttribute('aria-busy','false')
  }
}
setup()
window.addEventListener('hashchange',()=>load())
load()
setInterval(()=>{
  if (!document.hidden && !busy && current?.kind==='home' && !document.getSelection()?.toString()) load(true)
},30000)
