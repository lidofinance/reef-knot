import type { Config } from 'wagmi';
import type { Store } from 'mipd';
import { getEagerConnection } from './eagerConnection';
import { watchLateProviders } from './watchLateProviders';

type StartLateEagerConnectArgs<T> = {
  config: Config;
  providersStore: Pick<Store, 'subscribe'>;
  isModalOpen: () => boolean;
  eagerConnect: (options: { canStartConnection: () => boolean }) => Promise<T>;
};

// Some wallets inject the provider on the page `load` event, after the app mounts.
// For example, Ledger Live dApp Browser v3. The first eager connection does not find them.
// This function tries the eager connection one more time when a provider appears.
export function startLateEagerConnect<T>({
  config,
  providersStore,
  isModalOpen,
  eagerConnect,
}: StartLateEagerConnectArgs<T>) {
  const connection = getEagerConnection(config);
  let cancelled = false;
  let checking = false;
  let retryRequested = false;
  let expired = false;

  function canStartConnection() {
    // An early click can open the picker before detection finishes. Closing it does not have to trigger a retry.
    if (cancelled || isModalOpen()) return false;
    if (config.state.status === 'disconnected') return true;
    retryRequested = true;
    return false;
  }

  async function check() {
    checking = true;
    try {
      return await eagerConnect({ canStartConnection });
    } finally {
      checking = false;
      resume();
    }
  }

  function resume() {
    if (connection.stopDiscovery !== stopDiscovery || checking) return;
    if (retryRequested && config.state.status === 'disconnected') {
      retryRequested = false;
      if (!isModalOpen()) {
        // A detector can fail before the eager modal opens.
        void check().catch((error: unknown) => {
          console.error('Late eager connection failed', error);
        });
        return;
      }
    }
    // A provider can arrive before the deadline while a saved wallet is still reconnecting.
    if (expired && !retryRequested) stopDiscovery();
  }

  const stopWatch = watchLateProviders({
    providersStore,
    onChange: () => {
      retryRequested = true;
      resume();
    },
    onStop: () => {
      expired = true;
      resume();
    },
  });
  const unsubscribe = config.subscribe(
    (state) => state.status,
    (status) => {
      if (status === 'connected') cancel();
      else if (status === 'disconnected') resume();
    },
  );

  function stopDiscovery() {
    if (connection.stopDiscovery !== stopDiscovery) return;
    delete connection.stopDiscovery;
    stopWatch();
    unsubscribe();
  }

  function cancel() {
    cancelled = true;
    stopDiscovery();
  }

  connection.stopDiscovery = stopDiscovery;
  return { firstAttempt: check(), stop: cancel };
}
