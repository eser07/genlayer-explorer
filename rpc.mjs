// GenLayer's public testnet rollup. No wallet provider, signing or RPC overrides.
export const RPC = 'https://rpc.testnet-chain.genlayer.com'
export const CHAIN_ID = 4221
export const GENESIS = '0x17d89764d4f4f963158fc4c5e8f2cb670c2837740b35f37081c12860c3df97e4'

const hex = n => '0x' + n.toString(16)
const matches = pattern => value => typeof value === 'string' && pattern.test(value)
const hash = matches(/^0x[0-9a-f]{64}$/i)
const address = matches(/^0x[0-9a-f]{40}$/i)
const data = matches(/^0x(?:[0-9a-f]{2})*$/i)
const quantity = matches(/^0x(?:0|[1-9a-f][0-9a-f]{0,63})$/i)
const same = (a,b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase()
const byNumber = (height, full = false) => ['eth_getBlockByNumber', [height, full]]
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

function fail(code, message) {
  throw Object.assign(new Error(message), { code })
}
function requireMatch(ok) {
  if (!ok) fail('inconsistent', 'Conflicting block or transaction references')
}
function requireShape(ok) {
  if (!ok) fail('malformed', 'Malformed RPC result')
}
function blockQuery(id) {
  if (hash(id)) return ['eth_getBlockByHash', [id.toLowerCase(), true]]
  const numeric = typeof id === 'number' || matches(/^\d{1,16}$/)(id)
  if (!numeric || !Number.isSafeInteger(Number(id)) || Number(id) < 0) fail('input', 'Invalid block')
  return byNumber(hex(Number(id)), true)
}

// The two protocol views share this transport. Limit their batched reads to the
// published Clarke and Bradbury Phase 3 ABIs and explicit block heights.
const stakingData = ['0x71363633a2e3a1f992999703a91190d623863859', '0x93c23bb63772868d536e7f4a46f8d947e0b9538c']
const staking = ['0x711d111510af2bb35c3929b709677a1e9f8ffce2', '0xce16862eaf10b97a0619bebb662991fb4a52e346']
const consensus = ['0x16ef1e1ef400a7fe0e572445974b95da17370de9', '0x2247b85b7ca7fb1fea990b4afab4328d9c597f28']

function allowedView([target, tag]) {
  if (!quantity(tag) || !address(target?.to) || !data(target.data) || Object.keys(target).length !== 2) return false
  const to = target.to.toLowerCase()
  const input = target.data.toLowerCase()
  if (consensus.includes(to)) return /^0xf6a4465c[0-9a-f]{128}$/.test(input)
  if (staking.includes(to)) return /^0x40ae63f6[0-9a-f]{64}$/.test(input)
  return stakingData.includes(to) && (/^0x(3ab76e9f|3e23a827|31a6be8c)$/.test(input)
    || /^0x(7ee9bf3d|0e7ba9ac|ffd41752)[0-9a-f]{128}$/.test(input))
}

function allowedRead(call) {
  if (!Array.isArray(call) || call.length !== 2 || !Array.isArray(call[1])) return false
  const [method, params] = call
  if (method === 'eth_chainId') return !params.length
  if (params.length !== 2) return false
  if (method === 'eth_getBlockByNumber') return params[1] === false && (params[0] === 'latest' || quantity(params[0]))
  return method === 'eth_call' && allowedView(params)
}

// JSON-RPC batches can arrive in any order. Explicit null is meaningful for lookups.
function unpack(rows, count) {
  requireShape(Array.isArray(rows) && rows.length === count)
  const result = new Map()
  for (const row of rows) {
    requireShape(row?.jsonrpc === '2.0' && Number.isInteger(row.id)
      && row.id > 0 && row.id <= count && !result.has(row.id))
    if ('error' in row) {
      requireShape(!('result' in row) && Number.isInteger(row.error?.code))
      if ([-32017, -32005, 429].includes(row.error.code)) fail('rate', 'RPC rate limit')
      fail('rpc', 'RPC error ' + row.error.code)
    }
    requireShape(row.result !== undefined)
    result.set(row.id, row.result)
  }
  return Array.from({length:count}, (_, i) => result.get(i + 1))
}

function checkTx(tx) {
  requireShape(hash(tx?.hash) && address(tx.from) && (tx.to === null || address(tx.to))
    && quantity(tx.value) && quantity(tx.gas) && quantity(tx.nonce) && data(tx.input))
  for (const key of ['type','gasPrice','maxFeePerGas','maxPriorityFeePerGas','chainId']) {
    if (tx[key] != null) requireShape(quantity(tx[key]))
  }
  if (tx.chainId != null) requireMatch(BigInt(tx.chainId) === BigInt(CHAIN_ID))
}

function checkBlock(block, expected, full) {
  requireShape(hash(block?.hash) && hash(block.parentHash) && quantity(block.number)
    && Number.isSafeInteger(Number(block.number)) && quantity(block.timestamp)
    && Number(block.timestamp) <= 8640000000000
    && quantity(block.gasUsed) && quantity(block.gasLimit) && Array.isArray(block.transactions))
  for (const key of ['baseFeePerGas','size','l1BlockNumber']) {
    if (block[key] != null) requireShape(quantity(block[key]))
  }
  if (expected !== 'latest') requireMatch(same(hash(expected) ? block.hash : block.number, expected))
  if (block.number === '0x0') requireMatch(same(block.hash, GENESIS))
  const seen = new Set()
  block.transactions.forEach((entry, i) => {
    if (full) {
      checkTx(entry)
      requireMatch(same(entry.blockHash, block.hash) && same(entry.blockNumber, block.number)
        && same(entry.transactionIndex, hex(i)))
    } else requireShape(hash(entry))
    const key = (full ? entry.hash : entry).toLowerCase()
    requireMatch(!seen.has(key))
    seen.add(key)
  })
  return block
}

function checkReceipt(receipt, tx) {
  requireMatch(receipt && same(receipt.transactionHash, tx.hash) && same(receipt.blockHash, tx.blockHash)
    && same(receipt.blockNumber, tx.blockNumber) && same(receipt.transactionIndex, tx.transactionIndex))
  if ('from' in receipt) requireMatch(same(receipt.from, tx.from))
  if ('to' in receipt) requireMatch(receipt.to === tx.to || same(receipt.to, tx.to))
  requireShape(['0x0','0x1'].includes(receipt.status) && quantity(receipt.gasUsed)
    && (receipt.effectiveGasPrice == null || quantity(receipt.effectiveGasPrice))
    && (receipt.contractAddress == null || address(receipt.contractAddress)) && Array.isArray(receipt.logs))
  for (const key of ['cumulativeGasUsed','gasUsedForL1','l1BlockNumber']) {
    if (receipt[key] != null) requireShape(quantity(receipt[key]))
  }
  for (const log of receipt.logs) {
    requireShape(address(log?.address) && data(log.data) && Array.isArray(log.topics) && log.topics.every(hash))
    requireMatch(!log.removed && same(log.transactionHash, tx.hash) && same(log.blockHash, tx.blockHash)
      && same(log.blockNumber, tx.blockNumber) && same(log.transactionIndex, tx.transactionIndex))
  }
}

export function createClient({fetchImpl = globalThis.fetch, timeoutMs = 12000, sleep = pause} = {}) {
  async function batch(calls) {
    if (!calls.length || calls.length > 5) fail('input', 'Invalid batch size')
    const body = JSON.stringify(calls.map(([method, params], i) => ({jsonrpc:'2.0', id:i + 1, method, params})))
    for (let attempt = 0; ; attempt++) {
      const signal = AbortSignal.timeout(timeoutMs)
      try {
        const res = await fetchImpl(RPC, {
          method:'POST', headers:{'Content-Type':'application/json'}, body, signal,
          credentials:'omit', redirect:'error', referrerPolicy:'no-referrer'
        })
        if (res.status === 429) fail('rate', 'RPC rate limit')
        if (res.status >= 500) fail('network', 'HTTP ' + res.status)
        if (!res.ok) fail('rpc', 'HTTP ' + res.status)
        return unpack(await res.json(), calls.length)
      } catch (error) {
        if (signal.aborted || ['TimeoutError','AbortError'].includes(error.name)) fail('timeout', 'RPC timeout')
        if (error instanceof SyntaxError) fail('malformed', 'Invalid JSON')
        const code = error instanceof TypeError ? 'network' : error.code
        if (!['network', 'rate'].includes(code)) throw error
        if (attempt === 2) fail(code, code === 'rate' ? 'RPC rate limit' : 'RPC unavailable')
        await sleep(attempt === 0 ? 750 : 1800)
      }
    }
  }

  // Include the chain identity with the first batch of every independent lookup.
  async function anchored(...requests) {
    const [chain, genesis, ...results] = await batch([['eth_chainId', []], byNumber('0x0'), ...requests])
    if (!same(chain, hex(CHAIN_ID)) || genesis?.number !== '0x0' || !same(genesis.hash, GENESIS)) {
      fail('identity', 'Unexpected testnet chain or genesis')
    }
    return results
  }

  async function readPage(tag, count) {
    if (!Number.isInteger(count) || count < 1 || count > 12) fail('input', 'Invalid page size')
    const [tip] = await anchored(byNumber(tag, true))
    if (tip === null && tag !== 'latest') return []
    const blocks = [checkBlock(tip, tag, true)]
    const total = Math.min(count, Number(tip.number) + 1)
    while (blocks.length < total) {
      const next = Number(tip.number) - blocks.length
      const tags = Array.from({length:Math.min(5, total - blocks.length)}, (_, i) => hex(next - i))
      const previous = await batch(tags.map(height => byNumber(height, true)))
      previous.forEach((block, i) => {
        requireMatch(block && same(blocks.at(-1).parentHash, block.hash))
        blocks.push(checkBlock(block, tags[i], true))
      })
    }
    return blocks
  }

  return {
    async batch(calls) {
      if (!Array.isArray(calls) || !calls.every(allowedRead)) fail('input', 'Unsupported protocol read')
      return batch(calls)
    },

    latest(count = 6) {
      return readPage('latest', count)
    },

    async page(height, count = 8) {
      if (hash(height)) fail('input', 'Invalid height')
      return readPage(blockQuery(height)[1][0], count)
    },

    async block(id) {
      const query = blockQuery(id)
      const [block] = await anchored(query)
      return block === null ? null : checkBlock(block, query[1][0], true)
    },

    async transaction(id) {
      if (!hash(id)) fail('input', 'Invalid transaction hash')
      const args = [id.toLowerCase()]
      const [tx, receipt] = await anchored(['eth_getTransactionByHash', args], ['eth_getTransactionReceipt', args])
      if (tx === null) {
        requireMatch(receipt === null)
        return null
      }
      checkTx(tx)
      requireMatch(same(tx.hash, id))
      if (tx.blockNumber === null) {
        requireMatch(tx.blockHash === null && tx.transactionIndex === null && receipt === null)
        return {tx, receipt, block:null}
      }
      requireShape(hash(tx.blockHash) && quantity(tx.blockNumber) && quantity(tx.transactionIndex))
      checkReceipt(receipt, tx)
      const [block] = await batch([byNumber(tx.blockNumber)])
      requireMatch(block && same(block.hash, tx.blockHash))
      checkBlock(block, tx.blockNumber, false)
      requireMatch(same(block.transactions[Number(tx.transactionIndex)], tx.hash))
      return {tx, receipt, block}
    },

    async address(id) {
      if (!address(id)) fail('input', 'Invalid address')
      const [tip] = await anchored(byNumber('latest'))
      checkBlock(tip, 'latest', false)
      const params = [id.toLowerCase(), tip.number]
      const [balance, nonce, code, confirmed] = await batch([
        ['eth_getBalance', params], ['eth_getTransactionCount', params], ['eth_getCode', params],
        byNumber(tip.number)
      ])
      requireMatch(same(confirmed?.hash, tip.hash) && same(confirmed?.number, tip.number))
      requireShape(quantity(balance) && quantity(nonce) && data(code))
      return {balance, nonce, code, block:tip.number}
    }
  }
}
