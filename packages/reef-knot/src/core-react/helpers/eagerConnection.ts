import type { Config } from 'wagmi';
import { connect, type ConnectReturnType } from 'wagmi/actions';
import type { WalletAdapterData } from '../../types';
import type { ReefKnotModalContextValue } from '../context/reefKnotModalContext';
import { checkTermsAccepted } from './checkTermsAccepted';

type OpenModalAsync = ReefKnotModalContextValue['openModalAsync'];

/** Auto-connect and the Connect button use this record to share an attempt and stop discovery. */
export type EagerConnection = {
  attempt?: Promise<ConnectReturnType | null>;
  stopDiscovery?: () => void;
};

/**
 * Hooks use the nearest WagmiProvider. Each config needs its own record.
 * Weak keys let JavaScript collect configs that the app releases.
 */
export type EagerConnections = WeakMap<Config, EagerConnection>;

export function getEagerConnection(
  connections: EagerConnections,
  config: Config,
) {
  let connection = connections.get(config);
  if (!connection) {
    connection = {};
    connections.set(config, connection);
  }
  return connection;
}

export type EagerConnectOptions = {
  onModalDismissed?: () => void;
  canStartConnection?: () => boolean;
};

/**
 * Connects the wallet that the detector selected. If the user already accepted the terms, it tries wagmi first.
 * The eager modal lets the user accept the terms or retry the same wallet after an error.
 */
async function connectWallet(
  config: Config,
  adapter: WalletAdapterData,
  openModalAsync: OpenModalAsync,
  { canStartConnection, onModalDismissed }: EagerConnectOptions,
) {
  // The modal returns only a connection flag. Keep the wagmi result even when a retry succeeds inside the modal.
  let result: ConnectReturnType | null = null;
  const tryConnection = async () => {
    result = await connect(config, { connector: adapter.createConnectorFn });
    return result;
  };

  let initialError: Error | undefined;
  if (checkTermsAccepted()) {
    try {
      return await tryConnection();
    } catch (error) {
      // Another connection or modal can start while wagmi waits. Check before showing the retry screen.
      if (canStartConnection && !canStartConnection()) return null;
      initialError = error as Error;
    }
  }
  const modal = await openModalAsync({
    type: 'eager',
    props: { tryConnection, initialError },
  });
  if (!modal.connected) onModalDismissed?.();
  return result;
}

/**
 * Returns the wagmi result on success.
 * With `undefined`, no adapter detected a wallet, so the caller can offer the picker.
 * With `null`, an adapter detected a wallet, but the connection did not complete. The caller skips the picker.
 */
export async function tryEagerConnect(
  config: Config,
  adapters: WalletAdapterData[],
  openModalAsync: OpenModalAsync,
  {
    connections,
    onAutoConnect,
    ...options
  }: EagerConnectOptions & {
    connections?: EagerConnections;
    onAutoConnect?: () => void;
  },
) {
  // A standalone call has no provider state to share.
  const connection: EagerConnection = connections
    ? getEagerConnection(connections, config)
    : {};
  if (connection.attempt) return connection.attempt;

  for (const adapter of adapters) {
    const detected = await adapter.detector?.();
    // A manual or automatic call can select a wallet while this detector runs.
    if (connection.attempt) return connection.attempt;
    if (!detected) continue;
    // A saved wallet can start reconnecting while the detector waits.
    if (options.canStartConnection && !options.canStartConnection())
      return null;

    // Stop listening as soon as we select a wallet. A later load event could otherwise reopen a dismissed modal.
    connection.stopDiscovery?.();
    connection.attempt = connectWallet(config, adapter, openModalAsync, options)
      .then((result) => {
        if (result) onAutoConnect?.();
        return result;
      })
      .finally(() => {
        // Remove the entry so a new click can retry.
        // Calls inside a detector keep this record and receive the same result.
        connections?.delete(config);
      });
    return connection.attempt;
  }
  return undefined;
}
