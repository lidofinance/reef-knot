import { useCallback } from 'react';
import { useConfig } from 'wagmi';
import { useReefKnotContext } from './useReefKnotContext';
import { useReefKnotModal } from './useReefKnotModal';

import { connect } from 'wagmi/actions';
import { checkTermsAccepted } from '../helpers/checkTermsAccepted';
import { useConnectionLifecycleStore } from '../connectionLifecycle';
import { toConnectionError } from '../helpers/getConnectionErrorMessage';

import type { WalletAdapterData } from '../../types/index';
import type { Config } from 'wagmi';
import type { ConnectReturnType } from 'wagmi/actions';
import type { ReefKnotModalContextValue } from '../context/reefKnotModalContext';

type EagerOptions = {
  /** `auto` comes from useAutoConnect. `manual` comes from a user action. */
  source: 'auto' | 'manual';
  /** Abort stops the flow. useAutoConnect aborts it on unmount. */
  signal?: AbortSignal;
  /** False keeps `autoConnection` unchanged. The public useAutoConnect hook does not own it. */
  updateAutoConnection?: boolean;
};

type EagerProgress = {
  /** Without options, the flow runs as `manual`. */
  options?: EagerOptions;
  lifecycle: ReturnType<typeof useConnectionLifecycleStore>;
};

/** Returns the first adapter whose detector finds its wallet. Detectors run one by one. */
async function detectEagerWallet(
  adapters: WalletAdapterData[],
  signal?: AbortSignal,
) {
  for (const adapter of adapters) {
    if (signal?.aborted) return undefined;
    if (await adapter.detector?.()) return adapter;
  }
  return undefined;
}

/**
 * Connects to a wallet that the dApp can use only through eager connection
 * (for example, a dApp browser or an iframe host).
 * Returns null if no wallet is found, the flow is aborted, or the user does not connect.
 * Without `progress`, the function does not write to the lifecycle store.
 */
async function runEagerConnection(
  config: Config,
  adapters: WalletAdapterData[],
  openModalAsync: ReefKnotModalContextValue['openModalAsync'],
  progress?: EagerProgress,
): Promise<ConnectReturnType | null> {
  const { lifecycle, options } = progress ?? {};
  const {
    source = 'manual',
    signal,
    updateAutoConnection = true,
  } = options ?? {};

  // Only the internal auto-connect flow may change `autoConnection`.
  const ownsAutoConnection = source === 'auto' && updateAutoConnection;

  // Step 1: find the wallet.
  // The auto flow has its own `autoConnection` status, so only a manual flow shows "checking".
  const endChecking =
    source === 'manual' ? lifecycle?.startChecking() : undefined;

  let isTermsAccepted: boolean;
  let adapter: WalletAdapterData | undefined;
  try {
    isTermsAccepted = checkTermsAccepted();
    adapter = await detectEagerWallet(adapters, signal);
  } catch (cause) {
    endChecking?.({ cause });
    throw cause;
  }
  endChecking?.();

  if (!adapter || signal?.aborted) return null;

  const { walletId, createConnectorFn } = adapter;

  // The modal can also call `tryConnection`. This variable keeps the result of the last call.
  let connectionResult: ConnectReturnType | null = null;

  const tryConnection = async () => {
    connectionResult = await connect(config, { connector: createConnectorFn });
    return connectionResult;
  };

  // Open the eager modal. The promise resolves when the modal closes.
  const awaitUser = (initialError?: Error) => {
    if (ownsAutoConnection) {
      lifecycle?.setAutoConnection({ status: 'awaiting-user', walletId });
    }
    return openModalAsync({
      type: 'eager',
      props: { tryConnection, initialError, walletId, source },
    });
  };

  // Step 2a: the user did not accept the terms yet.
  // For legal reasons, the user must accept them in the modal before we connect.
  if (!isTermsAccepted) {
    await awaitUser();
    return connectionResult;
  }

  // Step 2b: the terms are accepted. Connect without the modal.
  if (ownsAutoConnection) {
    lifecycle?.setAutoConnection({ status: 'connecting', walletId });
  }
  // Store listeners run synchronously and can abort the signal.
  if (signal?.aborted) return null;

  // No modal is open, so the attempt does not belong to a screen.
  const attemptId = lifecycle?.startAttempt(
    { source, walletId },
    { stage: 'connecting', scopedToScreen: false },
  );
  const cancelAttempt = () => lifecycle?.finishAttempt(attemptId, 'cancelled');

  if (signal?.aborted) {
    cancelAttempt();
    return null;
  }

  // If the flow aborts during `connect`, mark the attempt as cancelled at once.
  // A later finishAttempt or failAttempt call for the same id does nothing.
  signal?.addEventListener('abort', cancelAttempt, { once: true });
  try {
    await tryConnection();
    lifecycle?.finishAttempt(attemptId, 'connected');
  } catch (error) {
    lifecycle?.failAttempt(attemptId, error);
    // Show the error in the modal. The user can try again from there.
    if (!signal?.aborted) await awaitUser(toConnectionError(error));
  } finally {
    signal?.removeEventListener('abort', cancelAttempt);
  }

  return connectionResult;
}

/** Public API. Runs the eager flow without the lifecycle store and without abort support. */
export const connectEagerly = (
  config: Config,
  adapters: WalletAdapterData[],
  openModalAsync: ReefKnotModalContextValue['openModalAsync'],
) => runEagerConnection(config, adapters, openModalAsync);

export const useEagerConnect = () => {
  const config = useConfig();
  const { openModalAsync } = useReefKnotModal();
  const { walletDataList, onAutoConnect } = useReefKnotContext();
  const lifecycle = useConnectionLifecycleStore();

  const eagerConnect = useCallback(
    async (options?: EagerOptions) => {
      // Other wallets connect through the wallet modal or wagmi reconnect.
      const autoConnectOnlyAdapters = walletDataList.filter(
        ({ autoConnectOnly }) => autoConnectOnly,
      );

      const connectionResult = await runEagerConnection(
        config,
        autoConnectOnlyAdapters,
        openModalAsync,
        { lifecycle, options },
      );

      // Call it for both sources. Consumers already count manual eager connections.
      if (connectionResult && onAutoConnect) {
        onAutoConnect();
      }

      return connectionResult;
    },
    [openModalAsync, walletDataList, config, onAutoConnect, lifecycle],
  );

  return { eagerConnect };
};
