import { useEffect, useSyncExternalStore } from 'react';
import {
  useConnectionLifecycleStore,
  type WalletConnectionLifecycleEvent,
} from '../connectionLifecycle';

function useLifecycle() {
  const lifecycle = useConnectionLifecycleStore();
  if (!lifecycle)
    throw new Error('Wallet lifecycle hooks require ReefKnotProvider.');
  return lifecycle;
}

/** Reads the current lifecycle for this ReefKnotProvider. */
export function useWalletConnectionLifecycle() {
  const lifecycle = useLifecycle();
  return useSyncExternalStore(
    lifecycle.subscribe,
    lifecycle.getSnapshot,
    lifecycle.getServerSnapshot,
  );
}

/** Subscribes to lifecycle changes after mount. Events do not replay. */
export function useWalletConnectionLifecycleEvents(
  listener: (event: WalletConnectionLifecycleEvent) => void,
): void {
  const lifecycle = useLifecycle();
  useEffect(() => lifecycle.subscribe(listener), [lifecycle, listener]);
}
