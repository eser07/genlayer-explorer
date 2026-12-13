# GenLayer Explorer

[Open the explorer](https://eser07.github.io/genlayer-explorer/) · [Türkçe](https://eser07.github.io/genlayer-explorer/?lang=tr) · [Clarke receipt](https://eser07.github.io/genlayer-explorer/#tx/0x60f9eaf9b78d67eeb834716aa17bc39edf4e3b89536395261b70fc783a5b6da2) · [Bradbury receipt](https://eser07.github.io/genlayer-explorer/#tx/0x6f58fd2514b2b21d451b9a0cf5fac6bd216da69d032b916ea799aeeca2708d75)

A read-only, bilingual block explorer for the shared GenLayer Testnet rollup. Use the **Clarke receipt** on the home page to follow a public L2 transaction into its GenLayer consensus record. No wallet, API key, installation or private node is required.

## Run locally

Serve this directory as static files with the correct JavaScript MIME type for `.mjs`. One option with Python 3 is

```sh
python -m http.server 8080 --bind 127.0.0.1
```

Open [English](http://127.0.0.1:8080/) or [Türkçe](http://127.0.0.1:8080/?lang=tr). On a static host, keep filenames and relative paths intact. The same directory can be served by GitHub Pages without a build step.

Alternatively, with Node 22 or newer, `node portable.mjs` creates a self-contained Turkish HTML file named `GenLayer-Explorer.html` in the parent directory. Add `--replace` to overwrite that generated file. It still requires an internet connection and a browser that permits public RPC reads from a local file. Use the static server if your browser blocks them.

## What to try

| Entry point | What it shows |
| --- | --- |
| Overview | Height, recent transaction count, system count, mean block interval and rollup throughput. The ten-block window refreshes every 30 seconds while visible. |
| Blocks | Page backwards ten blocks at a time. Inspect block hash, parent, time, gas, base fee, state root, size and transactions. |
| Transactions | Switch between all, system and non-system transactions. Open a receipt, check gas and fees, inspect raw logs and open a GenLayer ID to see its current lifecycle. |
| Addresses | Current balance, nonce and code size. Follow direct sender/recipient activity in pages of ten blocks. Links from historical transfers preserve their block window. This is a bounded scan, without internal traces or a full account index. |
| Validators | Look up an address across Clarke and Bradbury Phase 3. Compare selection, self-stake, delegation, threshold, ban and quarantine at the same block. Open a row's address to see its stake and required minimum from the loaded directory. |
| Search | Use a decimal block height, a 20-byte address or a 32-byte hash or ID with a 0x prefix. Ambiguous hashes are tried as L2 transactions, then blocks, then GenLayer IDs. Copy the page URL to share a lookup. |

The JSON button exports the underlying view without applying presentation filters. The homepage preview skips rollup system type `0x6a`. Block counts and TPS include it. For ascending timestamps t0 through tn, mean interval is (tn − t0) / n. TPS counts entries after the oldest block through the newest, divided by elapsed seconds. Both rates are unavailable when the span is zero. These are short-window observations. The last block may be older than the last successful RPC read.

## Reproduce two public examples

1. [Clarke block 1003340](https://scan.testnet-chain.genlayer.com/block/1003340) contains [this rollup receipt](https://scan.testnet-chain.genlayer.com/tx/0x60f9eaf9b78d67eeb834716aa17bc39edf4e3b89536395261b70fc783a5b6da2). The decoded `TransactionStatusUpdated` event goes from ACCEPTED to FINALIZED for `0x986b189dc25fc74fcf7be2ab954838955415a5e3930d4a231744c5b69dd2912e`. Click that ID to compare the latest stored status, projected status and last decision.
2. [Bradbury Phase 3 receipt](https://scan.testnet-chain.genlayer.com/tx/0x6f58fd2514b2b21d451b9a0cf5fac6bd216da69d032b916ea799aeeca2708d75) at block 1003347 links fee events to `0x5a2c02d676905b8d1129ee256f711f34baf0e064389b322cb0585a35e68b9509`.

Run the deterministic tests or reproduce both examples and the current validator directory with Node 22+.

```sh
node --test
node verify.mjs
```

The first command runs offline. The second contacts the public testnet and depends on historical data availability. Heights, current statuses and directory totals can change. This tool does not send transactions or access a wallet.

## Interpretation and sources

- [Network reference](https://docs.genlayer.com/developers/networks) and [rollup integration](https://docs.genlayer.com/understand-genlayer-protocol/core-concepts/rollup-integration). The browser reads chain 4221 from `https://rpc.testnet-chain.genlayer.com`. It verifies the pinned genesis hash, parent links within each page and receipt/block references. A single RPC provider remains a trust assumption. Requests expose the queried identifiers and ordinary connection metadata to the provider. No analytics or third-party scripts are included.
- [Clarke](https://github.com/genlayerlabs/genlayer-networks/tree/f1f0c92ab7503eb127c1b55d8e300359a08a9242/clarke) and [Bradbury Phase 3](https://github.com/genlayerlabs/genlayer-networks/tree/f1f0c92ab7503eb127c1b55d8e300359a08a9242/bradbury-phase-3) deployment books and ABIs define the proxy addresses, log signatures and views. The decoder matches 30 fixed-size events by contract role, topic and layout. Other logs remain available in the raw receipt. The L2 fee equals gas used times effective gas price in wei. It does not measure all consensus costs.
- [Protocol status numbers](https://github.com/genlayerlabs/genlayer-py/blob/f52177afeb1c4322163b8a19f4ec6ec98bcc8ac1/genlayer_py/types/transactions.py#L149-L164) and [finality](https://docs.genlayer.com/understand-genlayer-protocol/core-concepts/optimistic-democracy/finality). An L2 receipt records execution at a particular block. The GenLayer view reads `getTransactionLifecycle` from both deployments at a new, pinned head. Projected status is evaluated at its timestamp. The last decision can already be inactive.
- The validator list merges selectable, banned and raw quarantine entries by address per deployment. Addresses outside these lists are omitted. Restrictions can overlap. [Expired quarantine records](https://docs.genlayer.com/validators/network-keeper-roles#quarantine-gc) may remain stored, so effective quarantine uses `getUnavailableQuarantinedValidators(block.timestamp)` from the Staking proxies. The directory checks both registries, list totals and final block hash.

Independent community contribution by eser07, developed with AI assistance. The project builds on the author's [network monitor](https://github.com/eser07/genlayer-network-dashboard) for deployment references. Its primary workflow is transaction and consensus investigation.
