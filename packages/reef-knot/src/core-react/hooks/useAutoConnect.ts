import { useEffect } from 'react';
import { useConfig, useConnection, useReconnect } from 'wagmi';
import { injected } from 'wagmi/connectors';
import type { WalletAdapterData } from '@reef-knot/wallets-helpers';
import { useEagerConnect } from './useEagerConnect';
import { checkTermsAccepted } from '../helpers/checkTermsAccepted';
import { useReefKnotContext } from './useReefKnotContext';
import { LS_KEY_RECONNECT_WALLET_ID } from '../constants';
import { withCallback } from '../helpers/withCallback';
import { providersStore, type EIP6963ProviderDetail } from '../eip6963';
import { useConnectionLifecycleStore } from '../connectionLifecycle';

// Some wallets may announce themselves late, for example after a cold browser start.
const PROVIDER_WAIT_TIMEOUT_MS = 1000;

// Resolves with the announced wallet, or with `undefined` after the timeout.
const waitForProvider = (
  rdns: string,
  signal: AbortSignal,
  onWaiting: () => void,
) =>
  new Promise<EIP6963ProviderDetail | undefined>((resolve) => {
    const find = (providers: readonly EIP6963ProviderDetail[]) =>
      providers.find((p) => p.info.rdns === rdns);
    const found = find(providersStore.getProviders());
    if (found) {
      resolve(found);
      return;
    }
    let unsubscribe = () => {};
    const finish = (detail?: EIP6963ProviderDetail) => {
      clearTimeout(timer);
      unsubscribe();
      signal.removeEventListener('abort', abort);
      resolve(detail);
    };
    const abort = () => finish();
    const timer = setTimeout(abort, PROVIDER_WAIT_TIMEOUT_MS);
    signal.addEventListener('abort', abort, { once: true });
    unsubscribe = providersStore.subscribe((providers) => {
      const detail = find(providers);
      if (detail) finish(detail);
    });
    onWaiting();
  });

// Returns the rdns to wait for, if the wallet reads its provider from EIP-6963.
const getAnnouncedRdns = (walletId: string, walletData?: WalletAdapterData) => {
  // Wallets outside `walletDataList` are saved by their rdns.
  if (!walletData) return walletId;
  // MetaMask and Coinbase also have an rdns, but their SDK connectors do not need an announcement.
  return walletData.type === injected.type ? walletData.rdns : undefined;
};

export const useAutoConnect = (autoConnectEnabled: boolean) => {
  useAutoConnectRun(autoConnectEnabled, false);
};

export const useAutoConnectRun = (
  autoConnectEnabled: boolean,
  trackLifecycle: boolean,
) => {
  const config = useConfig();
  const { mutateAsync: reconnectAsync } = useReconnect();
  const { isConnected } = useConnection();
  const { eagerConnect } = useEagerConnect();
  const { walletDataList, onReconnect } = useReefKnotContext();
  const lifecycleStore = useConnectionLifecycleStore();
  const lifecycle = trackLifecycle ? lifecycleStore : null;

  useEffect(() => {
    if (!autoConnectEnabled) {
      lifecycle?.setAutoConnection({ status: 'disabled' });
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    // Disconnect clears wagmi's key, so both keys must exist before reconnecting.
    const readSavedWallet = async () => {
      const [recentConnectorId, walletId] = await Promise.all([
        config.storage?.getItem('recentConnectorId'),
        config.storage?.getItem(LS_KEY_RECONNECT_WALLET_ID),
      ]);
      if (!recentConnectorId || typeof walletId !== 'string' || !walletId)
        return null;
      return { walletId, recentConnectorId };
    };

    const tryReconnect = async () => {
      if (isConnected || signal.aborted) return;

      // Try to eagerly connect wallets that are meant to be used only with auto-connection.
      // For example, wallets with dApp browsers, or using iframes to open dApps.
      const connectResult = await eagerConnect({
        source: 'auto',
        signal,
        updateAutoConnection: trackLifecycle,
      });
      if (signal.aborted) return;

      // If still not connected and there were no errors and the terms of service are accepted,
      // call the default wagmi autoConnect method, which attempts to connect to the last used connector.
      if (!connectResult && checkTermsAccepted()) {
        lifecycle?.setAutoConnection({ status: 'checking' });
        // Wait for all EIP-6963 wallets to load their code and fire "eip6963:announceProvider" event
        // Without the delay, this code can be called from a browser's cache faster than wallet extension code
        await new Promise((resolve) => setTimeout(resolve, 100));
        if (signal.aborted) return;

        // Read both keys after the delay, so a connection made meanwhile is not mixed with an older one.
        const savedWallet = await readSavedWallet();
        if (signal.aborted || !savedWallet) return;

        const walletData = walletDataList.find(
          (data) => data.walletId === savedWallet.walletId,
        );
        const rdns = getAnnouncedRdns(savedWallet.walletId, walletData);
        const eip6963Provider = rdns
          ? await waitForProvider(rdns, signal, () =>
              lifecycle?.setAutoConnection({
                status: 'waiting-for-provider',
                walletId: savedWallet.walletId,
              }),
            )
          : undefined;
        if (signal.aborted) return;

        // A new connection may have started while we waited.
        const currentWallet = await readSavedWallet();
        if (
          signal.aborted ||
          !currentWallet ||
          currentWallet.walletId !== savedWallet.walletId ||
          currentWallet.recentConnectorId !== savedWallet.recentConnectorId
        )
          return;
        // The keys change only after a manual connection succeeds. Do not overwrite one in progress.
        if (
          config.state.status === 'connecting' ||
          config.state.status === 'connected' ||
          lifecycle
            ?.getSnapshot()
            .attempts.some((attempt) => attempt.source === 'manual')
        )
          return;

        let createConnectorFn = walletData?.createConnectorFn;
        if (!createConnectorFn && eip6963Provider) {
          createConnectorFn = injected({
            target: {
              id: eip6963Provider.info.rdns,
              name: eip6963Provider.info.name,
              provider: () => eip6963Provider.provider,
            },
          });
        }
        if (!createConnectorFn) return;

        lifecycle?.setAutoConnection({
          status: 'reconnecting',
          walletId: savedWallet.walletId,
        });
        if (signal.aborted) return;
        const reconnectWithCallback = withCallback(reconnectAsync, onReconnect);
        await reconnectWithCallback({ connectors: [createConnectorFn] });
      }
    };

    // Start after Strict Mode has checked the effect cleanup.
    void Promise.resolve().then(async () => {
      if (signal.aborted) return;
      if (lifecycle?.getSnapshot().autoConnection.status === 'disabled')
        lifecycle.setAutoConnection({ status: 'checking' });
      try {
        await tryReconnect();
      } catch (error) {
        if (signal.aborted) return;
        // Without the store, nothing reports the error. Keep it as an unhandled rejection.
        if (!lifecycle) throw error;
        if (config.state.status !== 'connected') {
          lifecycle.failAutoConnection(error);
          return;
        }
      }
      if (signal.aborted) return;
      lifecycle?.setAutoConnection({
        status: 'settled',
        outcome:
          config.state.status === 'connected' ? 'connected' : 'not-connected',
      });
    });
    return () => controller.abort();

    // Run once when auto-connect is enabled.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoConnectEnabled]);
};
