import type { Config } from 'wagmi';
import type { Store } from 'mipd';
import { watchLateProviders } from './watchLateProviders';

type StartLateEagerConnectArgs = {
  config: Pick<Config, 'state' | 'subscribe'>;
  providersStore: Pick<Store, 'subscribe'>;
  isModalOpen: () => boolean;
  checkIfShouldAutoConnect: () => Promise<boolean>;
  eagerConnect: () => Promise<unknown>;
};

// Some wallets inject the provider on the page `load` event, after the app mounts.
// For example, Ledger Live dApp Browser v3. The first eager connection does not find them.
// This watch tries the eager connection one more time when a provider appears.
export const startLateEagerConnect = ({
  config,
  providersStore,
  isModalOpen,
  checkIfShouldAutoConnect,
  eagerConnect,
}: StartLateEagerConnectArgs) => {
  let isStopped = false;
  let discoveryExpired = false;
  let isBusy = false;
  // A request came during another attempt. Try again after it.
  let retryAfterBusy = false;
  // Wait for the current connection to fail before trying again.
  let retryWhenDisconnected = false;

  // Do not interrupt a connection in progress or a modal that the user opened.
  const canConnect = () =>
    config.state.status === 'disconnected' && !isModalOpen();

  const runBusy = async (fn: () => Promise<void>) => {
    isBusy = true;
    try {
      await fn();
    } finally {
      isBusy = false;
      stopIfDiscoveryFinished();
    }
    if (retryAfterBusy) {
      retryAfterBusy = false;
      requestLateConnection();
    }
  };

  const tryLateConnection = () =>
    runBusy(async () => {
      try {
        if (!(await checkIfShouldAutoConnect()) || isStopped) return;
        // A connection can start while the detectors run.
        if (!canConnect()) {
          retryWhenDisconnected = true;
          return;
        }
        // Try only once. Do not open the modal again if the user closes it.
        stop();
        await eagerConnect();
      } catch {
        // The eager modal shows connection errors. The user can still connect from the wallet modal.
      }
    });

  // Run a late connection now, or postpone it until the current attempt ends or the wallet disconnects.
  function requestLateConnection() {
    if (isStopped) return;
    if (config.state.status === 'connected') {
      stop();
      return;
    }
    if (isBusy) {
      retryAfterBusy = true;
      return;
    }
    if (!canConnect()) {
      retryWhenDisconnected = true;
      stopIfDiscoveryFinished();
      return;
    }
    void tryLateConnection();
  }

  const stopWatch = watchLateProviders({
    providersStore,
    onChange: requestLateConnection,
    onStop: () => {
      discoveryExpired = true;
      stopIfDiscoveryFinished();
    },
  });

  const unsubscribeStatus = config.subscribe(
    (state) => state.status,
    (status) => {
      if (status === 'connected') {
        stop();
        return;
      }
      if (status !== 'disconnected' || !retryWhenDisconnected) return;
      retryWhenDisconnected = false;
      requestLateConnection();
    },
  );

  function stopIfDiscoveryFinished() {
    if (!discoveryExpired || isBusy || retryAfterBusy) return;
    if (retryWhenDisconnected && config.state.status !== 'disconnected') return;
    stop();
  }

  function stop() {
    if (isStopped) return;
    isStopped = true;
    stopWatch();
    unsubscribeStatus();
  }

  // Run the first eager connection as a busy attempt, so that requests wait for it.
  const runFirstAttempt = async <T>(connect: () => Promise<T>) => {
    let result: T | undefined;
    await runBusy(async () => {
      result = await connect();
      if (result) {
        stop();
        return;
      }
      // A wallet was found, but the user did not connect it. Do not ask again.
      // Skip the check if a provider appeared during the attempt.
      if (!retryAfterBusy && (await checkIfShouldAutoConnect())) stop();
    });
    return result;
  };

  return { runFirstAttempt, stop };
};
