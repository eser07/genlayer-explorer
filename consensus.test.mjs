import assert from 'node:assert/strict'
import test from 'node:test'
import {decodeConsensus, lookupConsensus} from './consensus.mjs'
import {GENESIS} from './rpc.mjs'

const hash = digit => '0x' + digit.repeat(64)
const word = value => BigInt(value).toString(16).padStart(64, '0')
const encode = (...values) => '0x' + values.map(word).join('')

// Receipt excerpts on testnet 4221. Clarke block 1003340, log indices 3,10
// 0x60f9eaf9b78d67eeb834716aa17bc39edf4e3b89536395261b70fc783a5b6da2
const txId = '0x986b189dc25fc74fcf7be2ab954838955415a5e3930d4a231744c5b69dd2912e'
const update = {
  address: '0xd0fc10616646899d7a469d8de0fffad336d307bc',
  topics: ['0xc8a7adcd793ee2c31f7814aeef44437537b00ebc2e9ab3dec66d7561411b4d7b', txId],
  data: encode(5, 7), logIndex: '0x3'
}
const final = {
  address: '0xa44222e0bedab12329557499ae6e555b1c9d02ee',
  topics: ['0x24196ec40f90671b7144e716978686b4f3c7d6b00b23da3971ef2b52af27d87f', txId],
  data: '0x', logIndex: '0xa'
}

test('Clarke receipt binds each event to its own contract and orders numeric log indices', () => {
  assert.deepEqual(decodeConsensus({logs:[final, update]}), [
    {deployment:'Clarke', event:'TransactionStatusUpdated', txId, logIndex:3,
      previousStatus:'ACCEPTED', status:'FINALIZED'},
    {deployment:'Clarke', event:'TransactionFinalized', txId, logIndex:10,
      previousStatus:null, status:'FINALIZED'}
  ])
})

test('Bradbury fee event links a GL ID without inferring finality', () => {
  // Block 1003347, 0x6f58fd2514b2b21d451b9a0cf5fac6bd216da69d032b916ea799aeeca2708d75
  const id = '0x5a2c02d676905b8d1129ee256f711f34baf0e064389b322cb0585a35e68b9509'
  const refund = {
    address: '0x8E8B6194020dB1CbEf9C6c9dcFeE8FfF1e5E33c3',
    topics: ['0x6f494c1f6b042b6663e26cd9411c8d680a895c8b428c5b96fa69a5a4fc0da64d', id],
    data: encode(2999997520540000000n, 2000000000000000000n, 999997520540000000n, 500000000, 2478960000000),
    logIndex:'0x6'
  }
  assert.deepEqual(decodeConsensus({status:'0x1', logs:[refund]}), [
    {deployment:'Bradbury Phase 3', event:'UnifiedBudgetRefund', txId:id, logIndex:6,
      previousStatus:null, status:null}
  ])
})

test('malformed, removed, failed or untrusted events are ignored', () => {
  assert.deepEqual(decodeConsensus(null), [])
  assert.deepEqual(decodeConsensus({status:'0x0', logs:[final]}), [])
  assert.deepEqual(decodeConsensus({logs:[{...update, data:encode(5, 256)}]}), [])
  const bad = [
    {address:update.address}, {address:'0x' + 'f'.repeat(40)}, {topics:[hash('1'), txId]},
    {topics:[final.topics[0], '0x12']}, {topics:[...final.topics, hash('0')]},
    {removed:true}, {data:encode(0)}, {logIndex:'0xx'}
  ]
  assert.deepEqual(decodeConsensus({logs:[null, ...bad.map(change => ({...final, ...change}))]}), [])
})

test('protocol ordinals distinguish leader reveal from unknown statuses', () => {
  const [row] = decodeConsensus({logs:[{...update, data:encode(13, 99)}]})
  assert.equal(row.previousStatus, 'LEADER_REVEALING')
  assert.equal(row.status, null)
})

const genesis = {hash:GENESIS, number:'0x0'}
const head = {hash:hash('a'), number:'0xf4f4c', timestamp:'0x6b1dd22b'}
const lifecycle = (changes = {}) => encode(...Object.assign(Array(46).fill(0), {
  1:txId, 18:head.timestamp, 19:head.number, ...changes
}))
const decision = {
  0:7, 2:7, 3:7, 25:1, 26:9007199254740993n, 32:5, 40:hash('b'),
  42:1797114644, 43:1797116444, 44:0
}

function mock({chain = '0x107d', origin = genesis, tip = head, end = head,
  results = [lifecycle(decision), lifecycle()]} = {}) {
  const responses = [[chain, origin, tip], results, [end]]
  return {calls:[], async batch(commands) {
    this.calls.push(commands)
    return responses.shift()
  }}
}

test('lookup reads two deployments at one timestamp, checks head and preserves decision precision', async () => {
  const client = mock()
  assert.deepEqual(await lookupConsensus(client, txId), [{
    deployment:'Clarke', txId, block:1003340, status:'FINALIZED', projectedStatus:'FINALIZED',
    decisionStatus:'ACCEPTED', decisionActive:false, decisionAt:1797114644, appealDeadline:1797116444,
    resultHash:hash('b'), decisionId:'9007199254740993'
  }])
  const data = '0xf6a4465c' + txId.slice(2) + word(head.timestamp)
  assert.deepEqual(client.calls[1], [
    ['eth_call', [{to:'0x16ef1e1ef400a7fe0e572445974b95da17370de9', data}, head.number]],
    ['eth_call', [{to:'0x2247b85b7ca7fb1fea990b4afab4328d9c597f28', data}, head.number]]
  ])
  assert.deepEqual(client.calls[2], [['eth_getBlockByNumber', [head.number, false]]])
})

test('uninitialized IDs are skipped, same ID on two deployments stays distinct', async () => {
  const missing = lifecycle()
  const pending = lifecycle({0:1, 2:1, 3:2})
  assert.deepEqual(await lookupConsensus(mock({results:[missing, missing]}), txId), [])
  const rows = await lookupConsensus(mock({results:[lifecycle(decision), pending]}), txId)
  assert.deepEqual(rows.map(row => row.deployment), ['Clarke', 'Bradbury Phase 3'])
  assert.equal(rows[1].status, 'PENDING')
  assert.equal(rows[1].projectedStatus, 'PROPOSING')
  assert.equal(rows[1].decisionId, null)
  assert.equal(rows[1].resultHash, null)
})

test('rejects wrong chains, reorgs, mismatched snapshots, malformed or conflicting lifecycle data', async () => {
  const client = mock()
  await assert.rejects(lookupConsensus(client, '0x12'), {code:'input'})
  assert.equal(client.calls.length, 0)
  await assert.rejects(lookupConsensus(mock({origin:{...genesis, hash:hash('c')}}), txId), {code:'identity'})
  await assert.rejects(lookupConsensus(mock({chain:'0x1'}), txId), {code:'identity'})
  await assert.rejects(lookupConsensus(mock({end:{...head, hash:hash('c')}}), txId), {code:'inconsistent'})
  for (const bad of ['0x00', lifecycle({1:hash('1')}), lifecycle({2:1}), lifecycle({18:0}),
    lifecycle({19:0}), lifecycle({44:1}), lifecycle({25:2}), lifecycle({3:256}), lifecycle({22:2})]) {
    await assert.rejects(lookupConsensus(mock({results:[bad, lifecycle()]}), txId))
  }
})
