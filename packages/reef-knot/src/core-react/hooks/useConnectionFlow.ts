import { useCallback } from 'react';
import { useAutoConnectCheck } from './useAutoConnectCheck';
import { useEagerConnect } from './useEagerConnect';
import { useReefKnotModal } from './useReefKnotModal';
import { useConnectionLifecycleStore } from '../connectionLifecycle';

/** Starts eager connection or wallet selection and returns the outcome of that flow. */
export const useConnectionFlow = () => {
  const { openModalAsync } = useReefKnotModal();
  const { checkIfShouldAutoConnect } = useAutoConnectCheck();
  const { eagerConnect } = useEagerConnect();
  const lifecycle = useConnectionLifecycleStore();

  const startConnection = useCallback(async () => {
    const endChecking = lifecycle?.startChecking();
    let eager: boolean;
    try {
      eager = await checkIfShouldAutoConnect();
    } catch (cause) {
      endChecking?.({ cause });
      throw cause;
    }
    if (eager) {
      const result = eagerConnect();
      endChecking?.();
      return { connected: !!(await result) };
    }
    endChecking?.();
    return openModalAsync({ type: 'wallet' });
  }, [checkIfShouldAutoConnect, eagerConnect, openModalAsync, lifecycle]);
  return { startConnection };
};
