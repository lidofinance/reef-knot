# Headless connection API and Lido UI skins

`reef-knot` provides React connection state and actions without a UI kit or CSS dependency. Install one UI skin for a ready-made interface, or build a custom interface with the same public hooks.

A UI skin supplies the visual components for the connection screens. Wallet adapters describe individual wallets, their icons, detection and connectors.

| Package                     | UI dependencies                                    |
| --------------------------- | -------------------------------------------------- |
| `reef-knot`                 | None; React, wagmi, viem and React Query are peers |
| `@reef-knot/ui-lido-legacy` | lido-ui v3 and styled-components 5                 |
| `@reef-knot/ui-lido`        | lido-app-ui (React 18)                             |

The `@reef-knot/ui-lido` UI skin supports `@lidofinance/lido-app-ui` versions `^1.16.0`. The demo and skin tests use 1.16.0. The modal container uses the skin's own markup and classes, with App UI buttons and tokens. TokenSelector labels also use the skin's own classes; styles do not match the kit's generated CSS-module class names. Its React and React DOM peers match the UI kit: React 18. One application uses one UI skin.

## Ready-made UI

Install the App UI skin and its UI dependencies:

```sh
yarn add reef-knot@^9 @reef-knot/ui-lido @lidofinance/lido-app-ui@^1.16.0 @inline-svg-unique-id/react@^1.2.3
```

Use React and React DOM 18. App UI 1.16.0 requires `@inline-svg-unique-id/react` as a peer dependency. Also install Reef Knot's connection peers: `wagmi@>=3.7`, `viem@>=2.56` and `@tanstack/react-query@^5.51.1`. Use compatible v9 prereleases until the stable packages are published.

Providers and `useConnectionFlow()` stay in `reef-knot`. Import `ReefKnotWalletsModal` from your UI skin and mount it inside `ReefKnotProvider`.

```tsx
import {
  getDefaultConfig,
  getDefaultWalletsModalConfig,
  useConnectionFlow,
} from 'reef-knot';
import { ReefKnotWalletsModal } from '@reef-knot/ui-lido';
```

Load both stylesheets in the application's global stylesheet entry (for Next.js Pages Router, `_app.tsx`):

```tsx
import '@lidofinance/lido-app-ui/index.css';
import '@reef-knot/ui-lido/styles.css';
```

```tsx
<ReefKnotWalletsModal config={walletsModalConfig} theme="dark" />
```

Pass the current application theme to the UI skin. It applies `data-lido-theme` inside its portal and inherits the page's App UI CSS variables; a separate light palette is not generated for the modal.

Start the connection flow from your connect button:

```tsx
const { startConnection } = useConnectionFlow();
const result = await startConnection(); // { connected: boolean }
```

The promise resolves when eager connection finishes or the picker is closed. The deprecated `useConnect().connect()` API remains available with the same behavior and result.

## Wallet connection lifecycle

Use `useWalletConnectionLifecycle()` inside `ReefKnotProvider` to render wallet status anywhere in your app. Use `isWalletResolving` for the initial loading state, `autoConnection` for the current step of the automatic connection, `sessionStatus` for the live wagmi session, and `isBusy` to disable the Connect button while work runs. For setup, all status values, and examples of manual connection and events, see the [wallet connection lifecycle guide](wallet-connection-lifecycle.md).

## Custom UI

Mount `ReefKnotUIProvider` inside `ReefKnotProvider`, with the modal configuration. It owns discovery, search, errors and connection actions. Multiple hook consumers share this owner; mounting separate owners for the same UI is unnecessary.

```tsx
<ReefKnotUIProvider config={walletsModalConfig}>
  <YourWalletPicker />
</ReefKnotUIProvider>
```

Hooks read the provider configuration. Their optional `config` argument must be the same object passed to the provider.

| API                                      | Returned state and actions                                                                                             |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `useConnectionFlow()`                    | `startConnection()` starts eager connection or opens the picker                                                        |
| `useReefKnotModal()`                     | Current screen, stack, `openModal()`, `openModalAsync()`, `closeModal(result)`, `goBack()` and `forceCloseAllModals()` |
| `useWalletPicker(config?)`               | Sorted wallets, search, expansion, discovery, errors and list actions                                                  |
| `useWalletConnection(walletId, config?)` | Wallet data, visibility, disabled/loading/error and `connect()`                                                        |
| `useTerms(config?)`                      | Consent, links and `setChecked(boolean)`                                                                               |
| `useEagerConnectScreen(config?)`         | Retry action, loading and mapped error message                                                                         |
| `useEIP6963Picker(config?)`              | Announced providers, loading, error and `select(provider)`                                                             |
| `useLedgerFlow()`                        | Device screen, accounts, pagination, derivation paths, retry and account selection                                     |

Render `ReefKnotLedgerProvider` only while displaying the Ledger flow, inside `ReefKnotUIProvider`. Its `isActive` prop defaults to true. It owns the transport and account discovery; view components never receive the transport itself.

Connection actions enforce consent and serialize requests. They own reconnect persistence, callback delivery and completion of nested screens. Failed manual actions leave the screen open and expose an `error`; callers should render it and allow retry. Deeplink/install actions open the wallet and do not report a successful connection.

When replacing a wallet, connection actions await the previous wallet's disconnect and storage cleanup. Before persisting the reconnect ID or reporting success, they verify that the selected connector instance is still active. `useDisconnect()` also exposes an optional `disconnectAsync()` for callers that need to await disconnection; `disconnect()` remains available for ordinary disconnect buttons. Both disconnect every wallet that wagmi still holds, not only the current one, so an earlier wallet cannot become active again. Both actions are unavailable when disconnecting does not make sense, such as for auto-connect-only wallets.

For a custom dialog, reuse `useModalFocus`, `useEscape`, `useLockScroll` and `useModalClose`, or implement equivalent accessibility behavior. The API deliberately does not dictate DOM structure. `ReefKnotModalRenderer` is an optional composition helper; it requires a complete `ReefKnotUIComponents` map and has no default visuals.

The `apps/demo-react` playground has a **Wallet UI** selector: **Legacy**, **Lido App UI**, and **Custom**. It changes only the wallet dialog, using one wallet catalog and one connection configuration. Legacy is the default; selection resets on reload. Switching is disabled while a wallet screen or connection is active and preserves an already connected account.

The complete custom UI example is in `apps/demo-react/features/wallet-ui/custom-modal.tsx`. It uses public hooks for picker, Terms, eager, EIP-6963 and Ledger, native HTML controls and a CSS Module. Its dialog uses the public focus, Escape and scroll-lock hooks.

Run `yarn build-packages`, then `yarn workspace demo-react dev`. The existing theme switch applies to all three dialogs. This demo intentionally loads both UI kits for comparison; normal applications still choose one UI skin.

## Replace visual parts

Both UI skins accept `components?: Partial<ReefKnotUIComponents>`. Omitted components retain the UI skin defaults. Replace `ModalContainer`, `WalletButton`, `Terms`, `WalletPicker`, `EagerConnect`, `Requirements`, `ConnectionError`, `EIP6963Picker`, `LedgerConnection`, `LedgerAccounts` or `LedgerError`.

```tsx
<ReefKnotWalletsModal
  config={walletsModalConfig}
  theme="light"
  components={{ WalletButton: YourWalletCard }}
/>
```

The component receives prepared props such as `name`, `icon`, `disabled`, `isLoading` and `onConnect`. Screen props contain shared state/actions and prepared child parts. Standard screens honor child-part overrides. Replacing an entire screen gives the application ownership of its composition.

## Migrate a legacy integration

Version 9 removes visual exports from `reef-knot`. Follow the [8.x → 9 migration guide](migration-guide-8.x-to-9.md) for the full upgrade steps. Keep providers, hooks, configuration helpers and wallet catalogs imported from `reef-knot`; move the modal and UI primitives to `@reef-knot/ui-lido-legacy`.

```tsx
import { getDefaultConfig, getDefaultWalletsModalConfig } from 'reef-knot';
import { ReefKnotWalletsModal } from '@reef-knot/ui-lido-legacy';
```

Existing `darkThemeEnabled`, `buttonsFullWidth` and modal props remain supported. The `buttonComponentsByConnectorId` registry and wallet-specific `Connect*` components have been removed. Replace custom buttons with `components.WalletButton`: it receives prepared data and `onConnect`, while the core handles connection rules, loading, reconnect storage and callbacks.

The split does not migrate storage keys or invalidate Terms acceptance. Reconnect, provider selection and derivation paths retain their existing identities.

## Validation

Run `yarn check-packages` for package TypeScript, lint and scenario tests. The gate also checks the TypeScript of the headless/UI tests and build configurations.

Connection failures in the wallet picker and EIP-6963 picker replace the current
view with `components.ConnectionError`. Its props contain the original `error`, a prepared `errorMessage`, and an
`onBack` action. The message never contains error text from wallets or libraries.
Only a fixed set of errors gets a specific message: a pending wallet request,
an unsupported chain, a missing wallet, an unauthorized site and a disconnected wallet.
Errors that reef-knot throws with text for the user (`UserFacingError`, including
mapped Ledger errors) keep their message. All other errors show
"Connection error. Please try again." The original error stays available in
`error`, for example for logging. The pickers and the Ledger flow expose the same
safe text as `errorMessage`; custom interfaces should render it instead of
`error.message`. When the user rejects the request in the wallet, no error is
shown and the picker stays open.

The container receives `onBack` and `onClose`. Back dismisses the error and
returns to the previous list; search, expansion, consent and nested screens are
preserved. Close and Escape close all connection screens. The bundled skins show
Back in the header and do not add buttons to the error view. Custom interfaces can dismiss errors through
`useWalletPicker().dismissError()` or `useEIP6963Picker().dismissError()`.
Ledger retains its dedicated error screen, and eager connection retains its
inline error and retry action.
