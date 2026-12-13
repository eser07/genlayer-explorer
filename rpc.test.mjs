import test from 'node:test'
import assert from 'node:assert/strict'
import {createClient, RPC, CHAIN_ID, GENESIS} from './rpc.mjs'

const hex = n => '0x' + n.toString(16)
const hash = n => '0x' + n.toString(16).padStart(64, '0')
const account = '0x' + 'ab'.repeat(20)
const heightHash = i => i === 0 ? GENESIS : hash(i)
const tx = n => ({
  hash:hash(n + 1000), blockNumber:hex(n), blockHash:heightHash(n), transactionIndex:'0x0',
  from:account, to:null, value:'0x20000000000001', input:'0x', nonce:'0x1', gas:'0x5208'
})
const block = (n, full) => ({
  hash:heightHash(n), parentHash:n === 0 ? hash(0) : heightHash(n-1), number:hex(n),
  timestamp:hex(n*10), gasUsed:n === 0 ? '0x0' : '0x5208', gasLimit:'0x10000',
  transactions:n === 0 ? [] : [full ? tx(n) : tx(n).hash]
})
const mined = tx(23)
const position = {
  transactionHash:mined.hash, blockHash:mined.blockHash,
  blockNumber:mined.blockNumber, transactionIndex:mined.transactionIndex
}
const receipt = {...position, status:'0x0', gasUsed:'0x5208', effectiveGasPrice:'0x1',
  logs:[{...position, address:account, topics:[hash(901)], data:'0x'}]}
const balance = '0x80000000000000000000000000000001'

function result({method, params:[key, full]}) {
  switch (method) {
    case 'eth_chainId': return hex(CHAIN_ID)
    case 'eth_getBlockByNumber': return key === '0xffff' ? null : block(key === 'latest' ? 23 : Number(key), full)
    case 'eth_getBlockByHash': return key === mined.blockHash ? block(23, full) : null
    case 'eth_getTransactionByHash': return key === mined.hash ? mined : null
    case 'eth_getTransactionReceipt': return key === mined.hash ? receipt : null
    case 'eth_getBalance': return balance
    case 'eth_getTransactionCount': return '0x2'
    case 'eth_getCode': return '0x6000'
    case 'eth_call': return hash(1)
    default: assert.fail('Unexpected RPC method ' + method)
  }
}

// Deliberately return each batch out of order. An optional transform can
// introduce a fault in a single response or in the batch envelope.
function mock(transform = rows => rows) {
  const calls = [], delays = []
  const fetchImpl = async (url, options) => {
    assert.equal(url, RPC)
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.equal(options.referrerPolicy, 'no-referrer')
    assert.ok(options.signal instanceof AbortSignal)
    const requests = JSON.parse(options.body)
    calls.push(requests)
    const rows = requests.map(req => ({id:req.id, jsonrpc:'2.0', result:result(req)}))
    const reply = transform(rows, requests, calls.length)
    return reply instanceof Response ? reply : Response.json(reply.reverse())
  }
  return {calls, delays, client:createClient({fetchImpl, sleep:ms => delays.push(ms)})}
}

test('latest checks identity, reconstructs out-of-order batches and links every parent', async () => {
  const {client, calls} = mock()
  const blocks = await client.latest(12)
  assert.deepEqual(blocks, Array.from({length:12}, (_, i) => block(23-i, true)))
  assert.deepEqual(calls.map(c => c.length), [3,5,5,1])
  assert.equal(calls[0][0].method, 'eth_chainId')
  assert.deepEqual(calls[0][1].params, ['0x0', false])
  assert.equal((await client.latest()).length, 6)
})

test('pages stop at genesis, including its zero timestamp, and unknown heights are empty', async () => {
  const {client} = mock()
  assert.deepEqual((await client.page('3')).map(b => b.number), ['0x3','0x2','0x1','0x0'])
  assert.deepEqual(await client.page(0), [block(0,true)])
  assert.deepEqual(await client.page(65535), [])
})

test('block lookups distinguish decimal heights, hashes, unknown blocks and unknown transactions', async () => {
  const {client} = mock()
  for (const id of [23, '23', mined.blockHash]) assert.deepEqual(await client.block(id), block(23,true))
  assert.equal(await client.block(hash(65535)), null)
  assert.equal(await client.block('65535'), null)
  assert.equal(await client.transaction(hash(65535)), null)
})

test('invalid identifiers and oversized reads never reach the endpoint', async () => {
  const {client, calls} = mock()
  for (const id of [null, false, '', '0x22', -1, 'latest', 1.2, Number.MAX_SAFE_INTEGER+1]) {
    await assert.rejects(client.block(id), {code:'input'})
  }
  await assert.rejects(client.address(hash(1)), {code:'input'})
  await assert.rejects(client.transaction(account), {code:'input'})
  await assert.rejects(client.latest(13), {code:'input'})
  await assert.rejects(client.page(1,0), {code:'input'})
  await assert.rejects(client.page(hash(1)), {code:'input'})
  assert.equal(calls.length,0)
})

test('either a different genesis or a different chain ID invalidates a lookup', async () => {
  for (const index of [0,1]) {
    const {client} = mock(rows => {
      rows[index].result = index === 0 ? '0x1' : {...rows[index].result, hash:hash(1)}
      return rows
    })
    await assert.rejects(client.latest(), {code:'identity'})
  }
})

test('wrong heights and discontinuous or incomplete block pages fail closed', async () => {
  for (const replacement of [null, block(20,true), {...block(22,true),hash:hash(909)}]) {
    const {client} = mock((rows, _, index) => {
      if (index === 2) rows[0].result = replacement
      return rows
    })
    await assert.rejects(client.latest(), {code:'inconsistent'})
  }
  const {client} = mock(rows => {
    rows[2].result.number = '0x77'
    return rows
  })
  await assert.rejects(client.block(23), {code:'inconsistent'})
})

test('reverted receipts preserve status and large amounts, and membership is checked', async () => {
  assert.deepEqual(await mock().client.transaction(mined.hash), {tx:mined, receipt, block:block(23,false)})
  for (const broken of [null, {...receipt, transactionHash:hash(6)}, {...receipt, blockNumber:'0x99'},
    {...receipt, from:'0x'+'01'.repeat(20)}, {...receipt, to:account},
    {...receipt, logs:[{...receipt.logs[0], removed:true}]}]) {
    const {client} = mock(rows => {
      rows[3].result = broken
      return rows
    })
    await assert.rejects(client.transaction(mined.hash), {code:'inconsistent'})
  }
  const {client} = mock((rows, _, i) => {
    if (i === 2) rows[0].result.transactions = [hash(8)]
    return rows
  })
  await assert.rejects(client.transaction(mined.hash), {code:'inconsistent'})
})

test('pending transactions have no block or receipt, an orphan receipt is rejected', async () => {
  const pending = {...mined, blockNumber:null, blockHash:null, transactionIndex:null}
  const {client, calls} = mock(rows => {
    rows[2].result = pending
    rows[3].result = null
    return rows
  })
  assert.deepEqual(await client.transaction(mined.hash), {tx:pending, receipt:null, block:null})
  assert.equal(calls.length,1)
  const orphan = mock(rows => {
    rows[2].result = null
    return rows
  })
  await assert.rejects(orphan.client.transaction(mined.hash), {code:'inconsistent'})
})

test('address reads pin balance, nonce and code to one block and recheck its hash', async () => {
  const {client, calls} = mock()
  assert.deepEqual(await client.address(account), {balance, nonce:'0x2', code:'0x6000', block:hex(23)})
  assert.ok(calls[1].slice(0,3).every(req => req.params[1] === hex(23)))
  const changed = mock((rows, _, i) => {
    if (i === 2) rows[3].result.hash = hash(42)
    return rows
  })
  await assert.rejects(changed.client.address(account), {code:'inconsistent'})
})

test('partial batches, duplicate IDs, malformed responses and non-transient errors do not retry', async () => {
  for (const transform of [
    rows => rows.slice(1),
    rows => [rows[0], rows[0], rows[2]],
    rows => [rows[0], rows[1], {id:3,jsonrpc:'2.0'}],
    () => new Response('html')
  ]) {
    const {client,calls} = mock(transform)
    await assert.rejects(client.latest(), {code:'malformed'})
    assert.equal(calls.length,1)
  }
  const {client,calls} = mock(rows => [rows[0], rows[1], {id:3,jsonrpc:'2.0',error:{code:-32602}}])
  await assert.rejects(client.latest(), {code:'rpc'})
  assert.equal(calls.length,1)
})

test('transient errors retry with a bounded backoff, timeouts stop immediately', async () => {
  const {client,delays} = mock((rows, _, i) => {
    if (i === 1) return new Response('', {status:503})
    if (i === 2) return [rows[0], rows[1], {id:3,jsonrpc:'2.0',error:{code:-32017}}]
    return rows
  })
  assert.deepEqual(await client.block(23), block(23,true))
  assert.deepEqual(delays,[750,1800])
  const limited = mock(() => new Response('',{status:429}))
  await assert.rejects(limited.client.latest(), {code:'rate'})
  assert.equal(limited.calls.length,3)
  const expired = mock(() => { throw new DOMException('Timeout','TimeoutError') })
  await assert.rejects(expired.client.latest(), {code:'timeout'})
  assert.equal(expired.calls.length,1)
})

test('protocol batches are restricted to named view selectors on known deployments', async () => {
  const {client,calls} = mock()
  const to = '0x71363633a2e3a1f992999703a91190d623863859'
  const valid = ['eth_call', [{to, data:'0x3ab76e9f'},'0x17']]
  for (const query of [
    ['eth_sendTransaction', []],
    ['eth_call', [{to:account, data:'0x3ab76e9f'}, '0x17']],
    ['eth_call', [{to, data:'0xdeadbeef'}, '0x17']],
    ['eth_call', [{to, data:'0x3ab76e9f', value:'0x1'}, '0x17']],
    ['eth_call', [{to, data:'0x3ab76e9f'}, 'latest']]
  ]) await assert.rejects(client.batch([query]), {code:'input'})
  await assert.rejects(client.batch(Array(6).fill(valid)), {code:'input'})
  assert.equal(calls.length,0)
  assert.deepEqual(await client.batch([valid]), [hash(1)])
})
