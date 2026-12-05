import type { Store } from 'mipd';

// Wait after the page `load` event. Some wallets inject their provider in a `load` listener.
const WAIT_AFTER_LOAD_MS = 1000;
// One injection can fire several events. Call `onChange` once for them.
const DEBOUNCE_MS = 50;

type WatchLateProvidersArgs = {
  providersStore: Pick<Store, 'subscribe'>;
  onChange: () => void;
  onStop?: () => void;
};

// Calls `onChange` when a wallet can inject its provider after the app starts.
// For example, Ledger Live dApp Browser v3 injects the provider on the `load` event.
// The watch stops after the page loads. The returned function also stops it.
export const watchLateProviders = ({
  providersStore,
  onChange,
  onStop,
}: WatchLateProvidersArgs): (() => void) => {
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let stopTimer: ReturnType<typeof setTimeout> | undefined;
  let isStopped = false;

  const trigger = () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = undefined;
      onChange();
    }, DEBOUNCE_MS);
  };
  const onLoad = () => {
    trigger();
    clearTimeout(stopTimer);
    stopTimer = setTimeout(() => stop(true), WAIT_AFTER_LOAD_MS);
  };

  const unsubscribe = providersStore.subscribe(trigger);
  window.addEventListener('ethereum#initialized', trigger);
  window.addEventListener('load', onLoad);

  function stop(flushPendingChange = false) {
    if (isStopped) return;
    isStopped = true;
    unsubscribe();
    window.removeEventListener('ethereum#initialized', trigger);
    window.removeEventListener('load', onLoad);
    clearTimeout(debounceTimer);
    clearTimeout(stopTimer);
    // Notify before onStop so it can preserve a pending retry.
    if (flushPendingChange && debounceTimer !== undefined) onChange();
    onStop?.();
  }

  // The page can load before the watch starts. Then the `load` event does not fire again.
  if (document.readyState === 'complete') onLoad();

  return () => stop();
};
