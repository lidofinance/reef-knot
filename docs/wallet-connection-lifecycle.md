# Wallet connection lifecycle

`useWalletConnectionLifecycle()` tells your UI what Reef Knot is doing with the wallet. Use it anywhere inside `ReefKnotProvider`: in a header, on a page, next to the wallet modal, or in a custom wallet UI.

- [Quick start](#quick-start)
- [Set up the providers](#set-up-the-providers)
- [Concepts](#concepts)
- [Automatic connection](#automatic-connection)
- [Manual connection](#manual-connection)
- [Disconnection](#disconnection)
- [Events](#events)
- [Recipes](#recipes)
- [Migrate from a custom page-load tracker](#migrate-from-a-custom-page-load-tracker)
- [Server-side rendering](#server-side-rendering)
- [Reference](#reference)
- [Complete example](#complete-example)

| What the UI needs to know                   | What to read                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------ |
| Should I show a placeholder on page load?   | `isWalletResolving`                                                                  |
| What is automatic connection doing now?     | `autoConnection.status`                                                              |
| Is there a wallet session now?              | `sessionStatus`. Use wagmi's `useConnection()` for the account, chain and connector. |
| Should I disable the Connect button?        | `isBusy`                                                                             |
| What happens after the user clicks Connect? | `isCheckingWallets`, `screen`, `needsTerms`, `attempts` and `lastResult`             |
| Is Reef Knot disconnecting the wallet?      | `isDisconnecting` and `disconnectFailure`                                            |
| Did a change just happen?                   | `useWalletConnectionLifecycleEvents(listener)`                                       |

## Quick start

Most apps only need a placeholder while Reef Knot restores the wallet on page load:

```tsx
import { useWalletConnectionLifecycle } from 'reef-knot';

function WalletSlot() {
  const { isWalletResolving } = useWalletConnectionLifecycle();
  if (isWalletResolving) return <WalletSkeleton />;
  return <WalletButton />;
}
```

## Set up the providers

Set `autoConnect: true` in `getDefaultConfig()`. Reef Knot then finds embedded wallets and restores the saved wallet on page load. The option goes to `reefKnotConfig`.

Pass `reconnectOnMount={false}` to `WagmiProvider`. If you do not, wagmi and Reef Knot both try to reconnect. Then `sessionStatus` can show `reconnecting` while `autoConnection` shows a different step.

```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WagmiProvider } from 'wagmi';
import {
  ReefKnotProvider,
  WalletsListEthereum,
  getDefaultConfig,
  getDefaultWalletsModalConfig,
} from 'reef-knot';
import { ReefKnotWalletsModal } from '@reef-knot/ui-lido';

const { wagmiConfig, reefKnotConfig, walletsModalConfig } = getDefaultConfig({
  walletsList: WalletsListEthereum,
  autoConnect: true,
  // Chains, RPC and the other options: see the README.
  ...getDefaultWalletsModalConfig(),
});
const queryClient = new QueryClient();

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <WagmiProvider config={wagmiConfig} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        <ReefKnotProvider config={reefKnotConfig}>
          {children}
          <ReefKnotWalletsModal config={walletsModalConfig} theme="light" />
        </ReefKnotProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
```

The lifecycle hooks need only `ReefKnotProvider`. But the flow sometimes asks the user for input, for example consent. So also mount a wallet UI: the modal from `@reef-knot/ui-lido`, the modal from `@reef-knot/ui-lido-legacy`, or [a custom wallet UI](headless-ui.md#custom-ui).

## Concepts

| Term            | Meaning                                                                                                                                                                                  |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session         | The wagmi connection. `sessionStatus` mirrors it. It can change at any time, for example when the user disconnects in the wallet.                                                        |
| Auto connection | The flow that connects a wallet without a click on Connect. The `autoConnect` option turns it on. It runs once for each `ReefKnotProvider`, on page load. `autoConnection` describes it. |
| Saved wallet    | The wallet that the user connected last time. Reef Knot stores its id and tries to restore it on page load.                                                                              |
| Embedded wallet | A wallet that opens the app inside its own browser or in an iframe. Its adapter has `autoConnectOnly: true`. Reef Knot connects to it directly.                                          |
| Eager screen    | The `eager` screen. It asks for consent before Reef Knot connects to an embedded wallet. It also shows a retry if that connection fails.                                                 |
| Attempt         | One try to connect one wallet. It starts when Reef Knot or the user picks a wallet and ends with a result.                                                                               |

Two values have similar names:

- `autoConnection.status === 'reconnecting'` is a step of Reef Knot's automatic connection.
- `sessionStatus === 'reconnecting'` is the state of the wagmi session.

## Automatic connection

`autoConnection.status` tells you which step of the automatic flow runs now. If you only need a placeholder, read `isWalletResolving` instead.

| `autoConnection.status` | What happens                                                             | Example UI                                                     |
| ----------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------- |
| `disabled`              | The `autoConnect` option is off.                                         | Use `sessionStatus` to decide what to show.                    |
| `checking`              | Reef Knot looks for an embedded wallet or a saved wallet.                | “Checking for a wallet…”                                       |
| `waiting-for-provider`  | The saved browser wallet did not announce its provider (EIP-6963) yet.   | “Waiting for your wallet extension…”                           |
| `connecting`            | Reef Knot connects directly to an embedded wallet.                       | “Connecting to your wallet…”                                   |
| `reconnecting`          | Reef Knot asked wagmi to restore the saved wallet.                       | “Restoring your wallet session…”                               |
| `awaiting-user`         | The eager screen is open. It waits for consent or a retry from the user. | Point to the dialog. Use `needsTerms` to choose the text.      |
| `settled`               | The automatic flow is finished. Read `autoConnection.outcome`.           | Use `sessionStatus` to show the account or the Connect button. |

```mermaid
stateDiagram-v2
  state "waiting-for-provider" as waiting
  state "awaiting-user" as awaiting
  [*] --> checking
  checking --> connecting: embedded wallet, consent given
  checking --> awaiting: embedded wallet, no consent
  connecting --> awaiting: connection failed
  connecting --> settled: connected
  awaiting --> checking: closed without a connection, consent given
  awaiting --> settled: connected, or no consent
  checking --> waiting: saved wallet not announced
  checking --> reconnecting: saved wallet found
  waiting --> reconnecting
  waiting --> settled: wallet outside your list did not announce
  checking --> settled: nothing to restore
  reconnecting --> settled
```

An error can stop the flow at any step. Then `autoConnection` becomes `settled` with the outcome `failed`.

Typical paths:

- Saved browser wallet: `checking → waiting-for-provider → reconnecting → settled`. If the wallet announced itself already, Reef Knot skips `waiting-for-provider`.
- First visit, no embedded wallet: `checking → settled` with `not-connected`.

| `autoConnection.outcome` | Meaning                                                                                                                     |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `connected`              | A session was connected when the flow finished. This includes a session that was connected before the flow started.         |
| `not-connected`          | No session. This is normal on a first visit, when the extension is missing, or when the wallet does not authorize the site. |
| `failed`                 | An error stopped the flow, for example a wallet detector threw an exception. `autoConnection.failure` contains the error.   |

### `isWalletResolving`

`isWalletResolving` is true while the automatic connection works and no session is connected. It is false in these cases:

- `autoConnection.status` is `disabled`, `awaiting-user` or `settled`. During `awaiting-user`, the placeholder gives way to the eager screen.
- A session is connected.
- The user connects manually after the automatic connection.

It can become true again: if the user closes the eager screen without a connection, Reef Knot can go back to `checking` for the saved wallet.

### `autoConnection.walletId`

The steps `waiting-for-provider`, `connecting`, `reconnecting` and `awaiting-user` have a `walletId`. It is one of these values:

- the `walletId` of a wallet in your wallet list, for example `metaMask`;
- the rdns of a browser wallet that is not in your list, for example `io.rabby`.

To show a name, see [Show the wallet name](#show-the-wallet-name).

## Manual connection

1. Call `startConnection()` from `useConnectionFlow()`. First, Reef Knot checks for an embedded wallet. During this check, `isCheckingWallets` is true. If the check fails, the promise rejects and `checkFailure` contains the error.
2. Read `screen` for the top screen of the flow. See [Screens](#screens). `needsTerms` is true when the top screen is `wallet` or `eager` and the user did not give consent.
3. Read `attempts` after the user picks a wallet. An attempt is `preparing` first: Reef Knot checks the wallet or disconnects the previous wallet. Then it is `connecting`: the request goes to the wallet. The wallet can wait for the user to approve it.
4. Read `lastResult` when the attempt finishes. It contains the `attempt` and its `outcome`. A new check or a new attempt clears it.

`startConnection()` resolves to `{ connected: boolean }` when the whole flow ends. This can be later than `lastResult`. For example, after a rejection the picker stays open, so the user can try again.

If the user opens the picker and closes it without a choice, `screen` changes and the flow resolves with `connected: false`. There is no attempt and no `lastResult`.

| `lastResult.outcome` | Meaning and what the app can do                                                                                                     |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `connected`          | The wallet connected. Show the account from the session.                                                                            |
| `rejected`           | The user declined in the wallet. Let the user try again. `failure` contains the error.                                              |
| `failed`             | The connection failed. Show `lastResult.failure.errorMessage` and offer a retry.                                                    |
| `cancelled`          | The screen closed during the attempt. A request that the wallet received can still finish, so keep watching `sessionStatus`.        |
| `external`           | Reef Knot opened a wallet app or an install page. Keep showing the session status.                                                  |
| `skipped`            | No request went to the wallet, for example the wallet is not installed and has no install page. The user can choose another wallet. |

### Attempt fields

- `walletId` identifies the wallet in your list. For a browser wallet picked by its provider, `walletId` is `browserExtension` and `rdns` identifies the wallet. `walletId` can be missing.
- `source` is `manual` when the user started the attempt. It is `auto` when the attempt belongs to the automatic connection. A retry in the eager screen during the automatic connection also has `auto`.
- `id` is unique for each attempt.

`useAutoConnect()` is a rarely used hook for special cases. It runs the same automatic connection without the `autoConnect` option. But `autoConnection` describes only the flow that the provider option starts. So with the hook, `autoConnection` stays `disabled`. The attempts of the hook still have `source: 'auto'`, and `attempts`, `lastResult` and `isBusy` show them. Prefer the `autoConnect` option, so that `autoConnection` and `isWalletResolving` work.

For Ledger device and account selection, use `useLedgerFlow()`.

## Disconnection

`isDisconnecting` is true while Reef Knot disconnects a wallet. This includes the cleanup before it connects a different wallet. In that case, `attempts` is not empty at the same time.

If the disconnection fails, `disconnectFailure` contains the error. Use `useDisconnect().disconnect` for a button. Await `disconnectAsync` if your app must wait for the cleanup.

When the user disconnects in the wallet, only `sessionStatus` changes. `isDisconnecting` stays false.

## Events

`useWalletConnectionLifecycleEvents(listener)` calls the listener once for each change. Use it for toasts, analytics and other actions that must run once.

- The listener receives `{ previous, current }`.
- It gets every change, including short changes that React shows in one render.
- It gets only changes after the component mounts. Read `useWalletConnectionLifecycle()` for the first value.
- Events arrive in order, also when a listener changes the state.
- If a listener throws an error, Reef Knot logs it and calls the other listeners.

Pass a stable callback, for example with `useCallback`. A new function on each render subscribes again on each render. For app-wide effects, mount the listener once for each provider.

## Recipes

### Show the automatic connection step

```tsx
import {
  useWalletConnectionLifecycle,
  type WalletAutoConnection,
} from 'reef-knot';

const messages: Partial<Record<WalletAutoConnection['status'], string>> = {
  checking: 'Checking for your wallet…',
  'waiting-for-provider': 'Waiting for your wallet extension…',
  connecting: 'Connecting to your wallet…',
  reconnecting: 'Restoring your wallet session…',
};

function AutoConnectionStatus() {
  const { isWalletResolving, autoConnection } = useWalletConnectionLifecycle();
  if (!isWalletResolving) return null;
  return <p role="status">{messages[autoConnection.status]}</p>;
}
```

### Show the wallet name

`autoConnection.walletId` can be a wallet id from your list or the rdns of a browser wallet. Look in both places:

```tsx
import { useEIP6963Providers, useReefKnotContext } from 'reef-knot';

function useWalletName(walletId?: string) {
  const { walletDataList } = useReefKnotContext();
  const providers = useEIP6963Providers();
  if (!walletId) return undefined;
  return (
    walletDataList.find((wallet) => wallet.walletId === walletId)?.walletName ??
    providers.find((provider) => provider.info.rdns === walletId)?.info.name
  );
}
```

### Disable the Connect button while the wallet is busy

`isBusy` is true while one of these runs:

- the check for an embedded wallet (`isCheckingWallets`);
- a connection attempt (`attempts` is not empty);
- a Reef Knot disconnection (`isDisconnecting`);
- a wagmi connection or reconnection (`sessionStatus` is `connecting` or `reconnecting`).

```tsx
import { useConnectionFlow, useWalletConnectionLifecycle } from 'reef-knot';

function ConnectButton() {
  const { isBusy, screen, autoConnection, isWalletResolving } =
    useWalletConnectionLifecycle();
  const { startConnection } = useConnectionFlow();
  const disabled =
    isBusy ||
    isWalletResolving ||
    screen !== null ||
    autoConnection.status === 'awaiting-user';
  return (
    <button disabled={disabled} onClick={() => void startConnection()}>
      {isBusy ? 'Connecting…' : 'Connect wallet'}
    </button>
  );
}
```

`isBusy` does not cover these states, because they wait for the user or for the automatic connection:

- A screen is open (`screen !== null`). The user acts in the dialog.
- The eager screen waits (`autoConnection.status === 'awaiting-user'`).
- The automatic connection checks for a wallet, but wagmi has not started yet. Use `isWalletResolving` for this.

### Show a spinner on a wallet row

Match by `rdns` for a browser wallet and by `walletId` for other wallets:

```tsx
function useWalletRowState(walletId: string, rdns?: string) {
  const { attempts } = useWalletConnectionLifecycle();
  const attempt = attempts.find((entry) =>
    rdns ? entry.rdns === rdns : entry.walletId === walletId,
  );
  return {
    isPending: !!attempt,
    // The request is in the wallet. Ask the user to approve it there.
    waitsForApproval: attempt?.stage === 'connecting',
  };
}
```

### Show a toast when the user rejects the connection

```tsx
import { useCallback } from 'react';
import {
  useWalletConnectionLifecycleEvents,
  type WalletConnectionLifecycleEvent,
} from 'reef-knot';

function WalletToasts({ notify }: { notify: (message: string) => void }) {
  const onChange = useCallback(
    ({ previous, current }: WalletConnectionLifecycleEvent) => {
      const result = current.lastResult;
      if (result !== previous.lastResult && result?.outcome === 'rejected') {
        notify(result.failure.errorMessage);
      }
    },
    [notify],
  );

  useWalletConnectionLifecycleEvents(onChange);
  return null;
}
```

### Record analytics for the automatic connection

```tsx
const onChange = useCallback(
  ({ previous, current }: WalletConnectionLifecycleEvent) => {
    if (
      current.autoConnection.status === 'settled' &&
      previous.autoConnection.status !== 'settled'
    ) {
      track('wallet_auto_connection', {
        outcome: current.autoConnection.outcome,
      });
    }
    if (current.sessionStatus !== previous.sessionStatus) {
      track('wallet_session', { status: current.sessionStatus });
    }
  },
  [track],
);
useWalletConnectionLifecycleEvents(onChange);
```

### Show a disconnection error

```tsx
const { disconnectFailure } = useWalletConnectionLifecycle();
return disconnectFailure ? (
  <p role="alert">{disconnectFailure.errorMessage}</p>
) : null;
```

## Migrate from a custom page-load tracker

Some apps read the saved wallet from storage and use a timer to guess when reconnect ends. Replace this with `isWalletResolving`.

Before:

```tsx
const [isLoading, setLoading] = useState(
  () => !!localStorage.getItem(LS_KEY_RECONNECT_WALLET_ID),
);
useEffect(() => {
  const timer = setTimeout(() => setLoading(false), 2000);
  return () => clearTimeout(timer);
}, []);
```

After:

```tsx
const { isWalletResolving: isLoading } = useWalletConnectionLifecycle();
```

Reef Knot does not limit the total time of the automatic connection. If your design limits how long the placeholder shows, add that limit in the app. A wallet can still connect after the placeholder is gone, so always render from `sessionStatus`.

## Server-side rendering

On the server and during hydration, the hook returns the first state:

- `autoConnection.status` is `checking` when `autoConnect` is on, else `disabled`;
- `isWalletResolving` is the same as `autoConnect`;
- `sessionStatus` is `disconnected`;
- the other fields are empty.

The server and the first client render show the same UI, so hydration does not fail. After hydration, the hook returns the live state. For example, if wagmi already has a session, `isWalletResolving` becomes false.

## Reference

### Fields

| Field               | Type                                                                     | Set when                                                                   | Cleared when                                  |
| ------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------- | --------------------------------------------- |
| `autoConnection`    | `WalletAutoConnection`                                                   | Each step of the automatic connection                                      | Not cleared. It stays `settled` at the end.   |
| `isWalletResolving` | `boolean`                                                                | The automatic connection works and no session is connected                 | See [`isWalletResolving`](#iswalletresolving) |
| `sessionStatus`     | `'disconnected' \| 'connecting' \| 'reconnecting' \| 'connected'`        | The wagmi session changes                                                  | Not cleared. It mirrors wagmi.                |
| `screen`            | `'wallet' \| 'eip6963' \| 'eager' \| 'ledger' \| 'requirements' \| null` | A screen opens or closes                                                   | `null` when all screens are closed            |
| `needsTerms`        | `boolean`                                                                | The top screen is `wallet` or `eager` and consent is missing               | The user gives consent, or the screen changes |
| `isCheckingWallets` | `boolean`                                                                | `startConnection()` checks for an embedded wallet                          | The check ends                                |
| `checkFailure`      | `WalletConnectionFailure \| null`                                        | The check fails                                                            | The next check starts                         |
| `attempts`          | `readonly WalletConnectionAttempt[]`                                     | An attempt starts                                                          | The attempt ends                              |
| `lastResult`        | `WalletConnectionResult \| null`                                         | An attempt ends                                                            | A new check or a new attempt starts           |
| `isDisconnecting`   | `boolean`                                                                | Reef Knot starts to disconnect, also before it connects a different wallet | The disconnection ends                        |
| `disconnectFailure` | `WalletConnectionFailure \| null`                                        | The disconnection fails                                                    | The next disconnection starts                 |
| `isBusy`            | `boolean`                                                                | A check, an attempt, a disconnection or a wagmi (re)connection starts      | All of them end                               |

### Screens

| `screen`       | Shows                                                                     |
| -------------- | ------------------------------------------------------------------------- |
| `wallet`       | The wallet picker                                                         |
| `eip6963`      | Browser wallets that announced a provider and are not in your wallet list |
| `eager`        | Consent or a retry for an embedded wallet                                 |
| `ledger`       | The Ledger flow. Use `useLedgerFlow()` for its details.                   |
| `requirements` | Setup help, for example when no browser wallet is installed               |
| `null`         | No screen is open                                                         |

### Errors

`WalletConnectionFailure` has two fields:

- `errorMessage` is safe to show to the user. Reef Knot hides the text of unknown errors. The text is in English.
- `error` is the original error. Use it for logs and diagnostics. Do not show its text to the user.

`autoConnection.failure`, `checkFailure`, `disconnectFailure` and the `failure` of a `failed` or `rejected` result all have this shape.

### Types

All types are exported from `reef-knot`: `WalletConnectionLifecycle`, `WalletConnectionLifecycleEvent`, `WalletAutoConnection`, `WalletConnectionAttempt`, `WalletConnectionResult` and `WalletConnectionFailure`.

## Complete example

This header uses most of the fields. It shows the automatic connection step, the eager screen, the account, the Connect button and errors.

```tsx
import { useState } from 'react';
import { useConnection } from 'wagmi';
import {
  useConnectionFlow,
  useDisconnect,
  useWalletConnectionLifecycle,
} from 'reef-knot';

function WalletHeader() {
  const lifecycle = useWalletConnectionLifecycle();
  const { address } = useConnection();
  const { startConnection } = useConnectionFlow();
  const { disconnect } = useDisconnect();
  const [startFailed, setStartFailed] = useState(false);
  const { autoConnection, sessionStatus, screen, isWalletResolving } =
    lifecycle;

  // During a wallet switch, Reef Knot also disconnects. Show the connection, not this text.
  if (lifecycle.isDisconnecting && lifecycle.attempts.length === 0)
    return <p role="status">Disconnecting…</p>;

  if (isWalletResolving) {
    let message = 'Checking for your wallet…';
    if (autoConnection.status === 'waiting-for-provider')
      message = 'Waiting for your wallet extension…';
    if (autoConnection.status === 'reconnecting')
      message = 'Restoring your wallet session…';
    return <p role="status">{message}</p>;
  }

  if (autoConnection.status === 'awaiting-user' && screen === 'eager') {
    return (
      <p role="status">
        {lifecycle.needsTerms
          ? 'Review the terms in the connection dialog.'
          : 'Continue in the connection dialog.'}
      </p>
    );
  }

  if (sessionStatus === 'connected' && address) {
    return (
      <>
        <span>{address}</span>
        {disconnect && <button onClick={disconnect}>Disconnect</button>}
        {lifecycle.disconnectFailure && (
          <p role="alert">{lifecycle.disconnectFailure.errorMessage}</p>
        )}
      </>
    );
  }

  const busy = lifecycle.isBusy;

  const autoConnectionError =
    autoConnection.status === 'settled' && autoConnection.outcome === 'failed'
      ? autoConnection.failure.errorMessage
      : null;

  return (
    <>
      <button
        disabled={
          busy || screen !== null || autoConnection.status === 'awaiting-user'
        }
        onClick={() => {
          setStartFailed(false);
          void startConnection().catch(() => setStartFailed(true));
        }}
      >
        {busy ? 'Connecting…' : 'Connect wallet'}
      </button>
      {startFailed && (
        <p role="alert">
          {lifecycle.checkFailure?.errorMessage ??
            'Could not open the wallet flow.'}
        </p>
      )}
      {!startFailed && autoConnectionError && (
        <p role="status">{autoConnectionError}</p>
      )}
    </>
  );
}
```
