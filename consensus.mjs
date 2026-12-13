import {CHAIN_ID, GENESIS} from './rpc.mjs'

// genlayerlabs/genlayer-networks @ f1f0c92ab7503eb127c1b55d8e300359a08a9242
// clarke and bradbury-phase-3 / testnet_deployments.json and matching abi/.
// Only proxy addresses count. Implementations and arbitrary lookalikes are ignored.
const deployments = [
  {
    deployment: 'Clarke',
    main: '0xa44222e0bedab12329557499ae6e555b1c9d02ee',
    transactions: '0xd0fc10616646899d7a469d8de0fffad336d307bc',
    fees: '0xd072dce2439d46c1f972810c6593d744c919b48a',
    data: '0x16ef1e1ef400a7fe0e572445974b95da17370de9'
  },
  {
    deployment: 'Bradbury Phase 3',
    main: '0x0f4f0e05475723790e4a2ed0598370783c300926',
    transactions: '0x0d0bb0b33a0a781385e148286b0f12f6c085942e',
    fees: '0x8e8b6194020db1cbef9c6c9dcfee8fff1e5e33c3',
    data: '0x2247b85b7ca7fb1fea990b4afab4328d9c597f28'
  }
]

// ProtocolTransactionStatus ordinals from genlayerlabs/genlayer-py,
// genlayer_py/types/transactions.py, PROTOCOL_TRANSACTION_STATUS_NUMBER_TO_NAME.
// Readiness to finalize is a resolution verdict, not an additional status.
const statuses = [
  'UNINITIALIZED', 'PENDING', 'PROPOSING', 'COMMITTING', 'REVEALING',
  'ACCEPTED', 'UNDETERMINED', 'FINALIZED', 'CANCELED', 'APPEAL_REVEALING',
  'APPEAL_COMMITTING', 'VALIDATORS_TIMEOUT', 'LEADER_TIMEOUT', 'LEADER_REVEALING'
]

// Subset with a first indexed bytes32 txId and fixed-size arguments.
// keccak256(ABI event signature) -> [emitter, name, indexed args, data words].
const events = new Map([
  ['0x8da32500fbd0be8afe0905a3b7ea5f782f1d7d731e9fdaabea50d69f14e933ce', ['transactions', 'TransactionCreated', 3, 0]],
  ['0xc8a7adcd793ee2c31f7814aeef44437537b00ebc2e9ab3dec66d7561411b4d7b', ['transactions', 'TransactionStatusUpdated', 1, 2]],
  ['0x1ba9e19747ede8402f8dd2dfe2437a73eb9db62354036aaeebc051745c202ce7', ['transactions', 'TransactionTransitioned', 2, 7]],
  ['0xd4dc692eb8cf5b73eddecfaeff5007d8043cd1d6e61d856cfe971f863d707de6', ['transactions', 'DecisionDeactivated', 2, 3]],
  ['0xcf3c98fdcddd7dde32d2d19c8e0f6122a616f82012db4bde17c4c8f19be597b1', ['transactions', 'DecisionMaterialized', 3, 16]],
  ['0xdab9102861c7483a187584d6371d88316f005af507982ccf95c110879f3ed5a5', ['main', 'NewTransaction', 3, 0]],
  ['0x8620e7f03a280a3d2aa84bd41ba19524c2d7f1dbfa9d79cb81877b0f8c963f9b', ['main', 'CreatedTransaction', 1, 1]],
  ['0x1081f7638e5a02d916250da410b76a0821bdb2b09c574c0f237830409c37d0c8', ['main', 'TransactionActivated', 2, 0]],
  ['0x17aad8cee7fa654be58106f05c4040122273bad66e94979ffbb9f7ecccc68c5e', ['main', 'TransactionLeaderRevealed', 1, 0]],
  ['0x42dd93d103ec25ce3ac597cec3f3aa55b91b52ffa90a04f9e14545f4543e7c48', ['main', 'TransactionLeaderRotated', 2, 0]],
  ['0xb98cc84d56c2b022674167069cdec37b63dda2f205cae1c0e3ea4584cca0dcc5', ['main', 'TransactionLeaderReplaced', 3, 0]],
  ['0xe51a41760ba25c8a4ac33894d5eb8698cf110a90d4e6f764fa0579ec8767b466', ['main', 'TransactionLeaderTimeout', 1, 0]],
  ['0xc5dd23f5cc17858ca1e3d0f06cbcc78820753b0dd2fea89d03d0d842192c1531', ['main', 'VoteCommitted', 2, 1]],
  ['0xb61dd9b213508bbd8e6c89d7c254d830e0ed7e8cd5bd4163a167a47b12e46e81', ['main', 'AllVotesCommitted', 1, 1]],
  ['0x14d4bda97d7d28622aa0ad6e4d069bb9215b9e2346ecbdf2313b04121da0b68a', ['main', 'VoteRevealed', 2, 3]],
  ['0xf250caa116f9eac0e4e82d403f131ce0a520b6c232dbcbe270b3729b0aaca09e', ['main', 'TransactionAccepted', 1, 0]],
  ['0xb9f69df2250e1788b862d0715b1dad98b2a50311c017ebb71f6cd83de656b06d', ['main', 'TransactionUndetermined', 1, 0]],
  ['0x0a94f6cf3e473cb72e765b24d1365bfcbef8d31a73215bb27e50df39757f578a', ['main', 'TransactionCancelled', 2, 0]],
  ['0x24196ec40f90671b7144e716978686b4f3c7d6b00b23da3971ef2b52af27d87f', ['main', 'TransactionFinalized', 1, 0]],
  ['0xf5c9499466599a9c201c4b00cfd411510fccee310767d6b1c549cd651fdcac02', ['main', 'FeesRefunded', 2, 1]],
  ['0x206a81949fa2f9dad3979f1ad9e02868fb17baca136a76760ed851e8e659e49e', ['main', 'AppealBondReturned', 2, 1]],
  ['0xb9adb9860846c6726d973e93f6d5994ba6aa797233e2d15851d42e9c68a5dd72', ['main', 'ValidatorReplaced', 3, 1]],
  ['0x7ae5cef8e39eabf59904ce54b972096c9a1368e25c8ac7f0ccb61ca5d3687357', ['main', 'FinalizationEffectsDeferred', 3, 0]],
  ['0xfcd4925545581224af98ce36b42d51bb88917ea0c3fe675c27e1df1a22282555', ['main', 'InternalMessageProcessed', 3, 0]],
  ['0x6f494c1f6b042b6663e26cd9411c8d680a895c8b428c5b96fa69a5a4fc0da64d', ['fees', 'UnifiedBudgetRefund', 1, 5]],
  ['0x4549c5ea26b14cb8c12f098aff9e82b8085305128d3e8aae3dbb21b685ee83fe', ['fees', 'FeesCommitted', 1, 1]],
  ['0x67d0e404ded3c02d8c1ecf6234395f5e13d3687137ad025e08d1f9480ca2e98f', ['fees', 'FeesDeposited', 2, 1]],
  ['0xe519ffb17c5a35fd0b51a8e0170a6a38dee1e9cb83466607a9b04090eb479e15', ['fees', 'FeesDistributed', 1, 1]],
  ['0x8822816a36ec229198d2aaf4a1a40effe57433a4fbfa06c28ca54e5ba0355114', ['fees', 'ReceiptFeeFinalized', 3, 3]],
  ['0xa013a5578d6ee6541b4bfa9541e3d7d918ecfcb8a81030b3b1eb3f9aae20007d', ['fees', 'AppealBondResolved', 3, 3]],
])

const hash = value => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value)
const quantity = value => typeof value === 'string' && /^0x(0|[1-9a-f][0-9a-f]{0,15})$/i.test(value)
  && Number.isSafeInteger(Number(value))
const statusName = word => statuses[Number('0x' + word)] ?? null

// These are observations in this receipt. Never interpret L2 success as finality.
export function decodeConsensus(receipt) {
  if (!Array.isArray(receipt?.logs) || (receipt.status != null && receipt.status !== '0x1')) return []
  const rows = []
  for (const log of receipt.logs) {
    if (!log || log.removed || !quantity(log.logIndex) || typeof log.address !== 'string'
      || !Array.isArray(log.topics) || !hash(log.topics[0])) continue
    const event = events.get(log.topics[0].toLowerCase())
    if (!event) continue
    const [emitter, name, indexed, words] = event
    const network = deployments.find(net => net[emitter] === log.address.toLowerCase())
    if (!network || log.topics.length !== indexed + 1 || !log.topics.every(hash)
      || typeof log.data !== 'string' || log.data.length !== words * 64 + 2 || !/^0x[0-9a-f]*$/i.test(log.data)) continue
    const word = i => log.data.slice(2 + i * 64, 66 + i * 64)
    let previousStatus = null, status = null
    if (['TransactionStatusUpdated', 'TransactionTransitioned', 'DecisionMaterialized'].includes(name)) {
      if (BigInt('0x' + word(0)) > 255n || BigInt('0x' + word(1)) > 255n) continue
      previousStatus = statusName(word(0))
      status = statusName(word(1))
    } else if (['AllVotesCommitted', 'DecisionDeactivated'].includes(name)) {
      if (BigInt('0x' + word(0)) > 255n) continue
      status = statusName(word(0))
    } else {
      status = ({
        TransactionAccepted:'ACCEPTED', TransactionFinalized:'FINALIZED',
        TransactionCancelled:'CANCELED', TransactionUndetermined:'UNDETERMINED'
      })[name] ?? null
    }
    rows.push({
      deployment: network.deployment, event:name, txId:log.topics[1].toLowerCase(),
      previousStatus, status, logIndex:Number(log.logIndex)
    })
  }
  return rows.sort((a, b) => a.logIndex - b.logIndex)
}

function check(ok, code = 'malformed') {
  if (!ok) throw Object.assign(new Error('Invalid GenLayer lifecycle response'), {code})
}

// ConsensusData.getTransactionLifecycle(bytes32,uint256). The static tuple is
// [storedStatus, ResolutionPlan (24), DecisionRecord (19), active, generation].
function decodeLifecycle(raw, deployment, txId, head) {
  check(typeof raw === 'string' && raw.length === 2 + 46 * 64 && /^0x[0-9a-f]+$/i.test(raw))
  const words = raw.toLowerCase().slice(2).match(/.{64}/g)
  const num = i => BigInt('0x' + words[i])
  const flag = i => {
    check(num(i) <= 1n)
    return num(i) === 1n
  }
  const time = i => {
    check(num(i) <= 8640000000000n)
    return Number(num(i)) || null
  }
  // Reject non-canonical uint8 and bool words, but leave future ordinals unnamed.
  for (const i of [0, 2, 3, 4, 5, 7, 15, 28, 29, 31, 32, 39]) check(num(i) <= 255n)
  for (const i of [22, 23, 24]) flag(i)
  check('0x' + words[1] === txId && words[0] === words[2]
    && num(18) === BigInt(head.timestamp) && num(19) === BigInt(head.number), 'inconsistent')
  const exists = flag(25), decisionActive = flag(44)
  check(!decisionActive || exists, 'inconsistent')
  if (num(0) === 0n) {
    check(!exists && num(3) === 0n, 'inconsistent')
    return null
  }
  return {
    deployment, txId, block:Number(head.number),
    status:statusName(words[0]), projectedStatus:statusName(words[3]),
    decisionActive, decisionStatus:exists ? statusName(words[32]) : null,
    decisionId:exists ? num(26).toString() : null, decisionAt:exists ? time(42) : null,
    appealDeadline:exists ? time(43) : null,
    resultHash:exists ? '0x' + words[40] : null
  }
}

// Query both deployments. The shared chain alone does not identify the emitter.
export async function lookupConsensus(client, txId) {
  check(hash(txId), 'input')
  txId = txId.toLowerCase()
  const header = tag => ['eth_getBlockByNumber', [tag, false]]
  const [chain, genesis, head] = await client.batch([['eth_chainId', []], header('0x0'), header('latest')])
  check(quantity(chain) && Number(chain) === CHAIN_ID && genesis?.number === '0x0'
    && hash(genesis.hash) && genesis.hash.toLowerCase() === GENESIS, 'identity')
  check(hash(head?.hash) && quantity(head.number) && quantity(head.timestamp))
  const data = '0xf6a4465c' + txId.slice(2) + head.timestamp.slice(2).padStart(64, '0')
  const results = await client.batch(deployments.map(net => ['eth_call', [{to:net.data, data}, head.number]]))
  const [confirmed] = await client.batch([header(head.number)])
  check(confirmed?.hash === head.hash && confirmed.number === head.number
    && confirmed.timestamp === head.timestamp, 'inconsistent')
  return deployments.map((net, i) => decodeLifecycle(results[i], net.deployment, txId, head)).filter(Boolean)
}
