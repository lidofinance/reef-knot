# Ledger connectors for wagmi

## Ledger WebHID connector

A connector for [wagmi](https://wagmi.sh/) based on `@ledgerhq/hw-transport-webhid`

## Ledger Live injected connector

A connector for the Ledger Live dApp Browser v3. Ledger Live opens the dApp in a webview and injects an EIP-1193 provider with `isLedgerLive: true`.

- `ledgerLiveInjectedConnector(providersStore?)` is a wagmi `injected` connector. It finds the provider in the EIP-6963 store (rdns `com.ledger`) or in `window.ethereum`.
- `isLedgerLiveInjected(providersStore?)` is `true` only on a top-level page with the Ledger Live provider.
- The connector rejects methods that Ledger Live does not support (EIP-5792, `wallet_watchAsset`, wallet permissions) with the error code `4200`. Without this, Ledger Live sends them to the RPC node. If the node does not reply, the request waits up to 240 seconds.

## Ledger Live iframe connector (deprecated)

A connector for [wagmi](https://wagmi.sh/) based on `@ledgerhq/iframe-provider`, for the Ledger Live dApp Browser v1/v2.
Ledger deprecated this dApp Browser. Use the injected connector for new integrations.

If the dApp is in the Ledger Live iframe, the connector starts to load the provider code when it is created. This makes the auto connection faster on slow networks.

### Arguments

The connector has the same options as [IFrameEthereumProvider](https://github.com/LedgerHQ/iframe-provider#usage).
