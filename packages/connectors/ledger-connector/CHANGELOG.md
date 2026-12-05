# @reef-knot/ledger-connector

## 5.4.0

- Add `ledgerLiveInjectedConnector()` for Ledger Live dApp Browser v3. It detects a top-level provider marked with `isLedgerLive` through the EIP-6963 announcement for `com.ledger` or through `window.ethereum`. Use `isLedgerLiveInjected()` to check availability or `getLedgerLiveInjectedProvider()` to retrieve the provider.
- The injected connector tracks account changes after a connection retry. It rejects unsupported wallet methods with error code `4200`, allowing viem's `sendCalls` to fall back to `eth_sendTransaction` when `experimental_fallback` is enabled.
- The existing `ledgerLiveConnector()` starts loading its provider as soon as it detects the Ledger Live iframe, reducing the wait at connection time.

## 5.3.0

- Reject Ledger HID transactions for a chain other than the configured chain, including when the RPC returns a different chain ID.
- Use bundler module resolution for TypeScript checks to support dependencies with package exports.
- Add tests for transaction chain checks and include connector tests in TypeScript checks.

## 5.2.0

- Updated @ledgerhq/hw-app-eth to 7.8.12, @ledgerhq/hw-transport to 6.35.7, @ledgerhq/hw-transport-webhid to 6.36.0, @ledgerhq/iframe-provider to 0.4.3
- Rewrote using connector without @ethers packages
- Fix chain switch and race condition during transaction build on ledger HID connector
- Add `forceClearSign` option to `ledgerHIDConnector`: reject contract calls the device cannot clear sign

## 5.1.0

- Update viem to 2.51.3, wagmi to 3.6.21
- Update peerDependencies requirements: viem >=2.50, wagmi >=3.6

## 5.0.0

- Build using node 24, yarn 3.8.7
- Replace rollup bundler with tsdown based on rolldown, all packages are rebuild
- Update dependencies: wagmi 3.3.4 (BREAKING), viem 2.44.4, typescript 5.7.3, tslib 2.8.1, turbo 2.7.5

## 4.3.0

### Minor Changes

- Update viem to v2.23 and wagmi to v2.14, so the @coinbase/wallet-sdk would be updated too, which fixes a dependabot issue

## 4.2.0

### Minor Changes

- add chainChange to ledger hardware connector

## 4.1.4

### Patch Changes

- accbcde: viem and wagmi versions updated with flexible declarations

## 4.1.3

### Patch Changes

- 3bfcb7c: Fix Ledger reconnection: after explicit disconnect and after page reloading

## 4.1.2

### Patch Changes

- Fix: onAccountsChanged, onChainChanged methods for ledgerLiveConnector

## 4.1.1

### Patch Changes

- Fix: wrap IFrameEthereumProvider in LedgerIFrameProvider with the "request" method, which is required for useWalletClient wagmi hook

## 4.1.0

### Minor Changes

- ad07297: Minor update of ledger libs

## 4.0.1

### Patch Changes

- Wagmi version updated

## 4.0.0

### Major Changes

- Wagmi version updated and corresponding changes applied

## 3.0.0

### Major Changes

- 1046886: Rework: use wagmi for Ledger Live connector instead of web3-react

## 2.0.1

### Patch Changes

- Fix getProvider in LedgerHIDConnector; update ledgerhq packages;

## 2.0.0

### Major Changes

- Rework: use wagmi for hid connector instead of web3-react

## 1.1.1

### Patch Changes

- Update ledgerhq/hw-app-eth. Needed to bump `crypto-js` to 4.2.0 to fix dependabot security alert.

## 1.1.0

### Minor Changes

- Rework direct Ledger hardware connection UI

## 1.0.1

### Patch Changes

- Fix ledgerService import

## 1.0.0

### Major Changes

- Move ledger connectors to reef-knot
